// Migration 25 (coach profiles, checked certificates and their files), on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/coach-profiles.mjs
// Every write is made as the signed-in person who would make it, with their own permissions and the live guard on users.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const root = path.resolve(import.meta.dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const readIfThere = (file) => (fs.existsSync(path.join(root, file)) ? read(file) : '');
const url = process.env.LOCAL_DATABASE_URL;
if (!url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error('LOCAL_DATABASE_URL must point at a throwaway local database (use with-local-pg.sh).');
  process.exit(2);
}
const migration = read('sqlmigrationfiles/2026-12-28_25_coach_profiles.sql');
const rollbackFile = readIfThere('sqlmigrationfiles/rollback/2026-12-28_25_coach_profiles.rollback.sql');
const runbook = readIfThere('docs/review/2026-12-28-migration-25-runbook.md');
pg.types.setTypeParser(1082, (day) => day);   // a date as its text
const db = new pg.Client({ connectionString: url });
const second = new pg.Client({ connectionString: url });
await db.connect();
await second.connect();
const q = (sql, params) => db.query(sql, params);
const rows = async (sql, params) => (await q(sql, params)).rows;

let failed = 0;
async function test(name, work) {
  try { await work(); console.log(`ok - ${name}`); } catch (error) {
    failed += 1;
    console.log(`not ok - ${name}\n  ${String(error.stack).split('\n').slice(0, 8).join('\n  ')}`);
  }
}
/** The work is refused with this error code. */
const refused = (work, code, what) => assert.rejects(work, (error) => { assert.equal(error.code, code, `${what}: ${error.code} ${error.message}`); return true; }, `${what} should be refused`);

// ---------------------------------------------------------------- what the stub lacks, as live
await q(read('scripts/db-tests/local-supabase-stub.sql'));
await q(`alter table public.users add column full_name text, add column package_type text, add column package_duration integer, add column package_start_date date,
  add column training_note text, add column nutrition_note text, add column cardio_note text, add column steps_note text,
  add column supplements_note text, add column supplements_data jsonb, add column active_workout_plan text`);
/** One statement of a migration, as the file has it. */
const part = (file, pattern) => { const found = read(`sqlmigrationfiles/${file}`).match(pattern); assert.ok(found, `${file} has ${pattern}`); return found[0]; };
await q(part('2026-11-29_14_drop_users_coach_note.sql', /^create or replace function public\.guard_users_privileged_columns\(\)[\s\S]*?^\$function\$;$/m));
await q(part('2026-11-22_01_block_role_escalation.sql', /^create trigger guard_users_privileged_columns[\s\S]*?;$/m));
await q(part('2026-11-29_16_notifications_and_jobs.sql', /^create table if not exists public\.notifications[\s\S]*?^\);$/m));
// The rules of the other bucket: they stand beside the new ones, for the same table.
await q(part('2026-11-22_07_private_progress_photos.sql', /^create or replace function public\.progress_photo_can_read[\s\S]*?^\$\$;$/m));
await q(part('2026-11-22_07_private_progress_photos.sql', /^create policy "Progress photos: owner, coach, admin read"[\s\S]*$/m));
// Since migration 12 a new function isn't open to people who aren't signed in.
await q('revoke execute on function public.is_admin(), public.is_coach(), public.is_coach_of(uuid) from public, anon; grant execute on function public.is_admin(), public.is_coach(), public.is_coach_of(uuid) to authenticated');

// ---------------------------------------------------------------- people
const person = async (role, name, coach = null) => {
  const id = randomUUID();
  await q('insert into public.users (id, role, full_name, coach_id) values ($1, $2, $3, $4)', [id, role, name, coach]);
  return id;
};
for (const each of [db, second]) await each.query(`select set_config('request.jwt.claims', '{}', false)`);
const [coach, other] = [await person('coach', 'Coach One'), await person('coach', 'Coach Two')];
const [admin, admin2] = [await person('admin', 'Admin One'), await person('admin', 'Admin Two')];
const [client, othersClient, alone] = [await person('client', 'Client One', coach), await person('client', 'Client Two', other), await person('client', 'Client Three')];
const PEOPLE = { coach, 'another coach': other, admin, client, "another coach's client": othersClient, 'a client without a coach': alone, nobody: null };

const signIn = async (on, user) => {
  await on.query(`set local role ${user ? 'authenticated' : 'anon'}`);
  await on.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(user ? { sub: user, role: 'authenticated' } : { role: 'anon' })]);
};
/** Work of a signed-in person (null: nobody), with their permissions. `keep: false` undoes it afterwards. */
async function as(user, work, { keep = true } = {}) {
  await q('begin');
  try {
    await signIn(db, user);
    const out = await work();
    await q(keep ? 'commit' : 'rollback');
    return out;
  } catch (error) { await q('rollback'); throw error; }
}
/** How many rows this gives or changes for this person; 0 also when they may not even ask. Undone afterwards. */
const reach = async (user, sql, params) => {
  try { return await as(user, async () => (await q(sql, params)).rowCount, { keep: false }); } catch (error) {
    if (error.code === '42501') return 0;
    throw error;
  }
};

// ---------------------------------------------------------------- profiles, certificates and files, as the dashboard sends them
const file = (owner, kind = 'certificate') => `${owner}/${kind}-${randomUUID()}.jpg`;
const values = (row) => Object.values(row).map((value) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? JSON.stringify(value) : value));
const insertInto = (table, row) => q(`insert into public.${table} (${Object.keys(row).join(', ')}) values (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')}) returning *`, values(row));
/** Changes the row at the revision it was read at. Gives how many rows changed. */
const change = async (table, key, id, revision, row) => (await q(`update public.${table} set ${Object.keys(row).map((name, i) => `${name} = $${i + 3}`).join(', ')} where ${key} = $1 and revision = $2`, [id, revision, ...values(row)])).rowCount;
const profileOf = async (id) => (await rows('select * from public.coach_profiles where coach_id = $1', [id]))[0];
const certificateOf = async (id) => (await rows('select * from public.coach_certificates where id = $1', [id]))[0];
const upload = (user, name, bucket = 'coach_media') => as(user, () => q('insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3, $4)', [bucket, name, user, user]));
const addCertificate = async (by, row = {}, owner = by) => as(by, async () => (await insertInto('coach_certificates', { coach_id: owner, name: 'Personal Trainer', ...row })).rows[0]);
const check = (by, certificate, { checked = true, revision = certificate.revision } = {}) => as(by, async () => (await rows('select * from public.check_certificate($1, $2, $3)', [certificate.id, checked, revision]))[0]);
const alerts = async () => rows('select user_id, kind, title, data, push_status from public.notifications order by created_at, title, user_id');
const fresh = () => q('delete from public.coach_certificates; delete from public.coach_profiles; delete from public.notifications; delete from storage.objects');
const photo = (owner) => ({ photo: file(owner, 'photo'), photo_small: file(owner, 'small'), face_x: 0.5, face_y: 0.25 });
const FULL = {
  title: 'Strength coach', coaching_since: 2020, clients_coached: 140, reply_hours: 4, specialties: ['Fat loss', 'Strength'], about: 'Simple plans.\n\nSteady progress.',
  approach: ['Plans built around your week'], languages: ['English', 'മലയാളം'], availability: 'Mon to Sat', whatsapp: '+15550100123', with_dawnage_since: '2026-03-01',
};

await q('begin'); await q(migration); await q('commit');

// ---------------------------------------------------------------- who
await test('who reads and writes what', async () => {
  await fresh();
  const pictures = photo(coach);
  const [named, unnamed] = [file(coach), file(coach)];
  for (const name of [pictures.photo, pictures.photo_small, named, unnamed]) await upload(coach, name);
  await as(coach, () => insertInto('coach_profiles', { coach_id: coach, ...FULL, ...pictures }));
  const certificate = await addCertificate(coach, { picture: named });
  const reads = { coach: true, 'another coach': false, admin: true, client: true, "another coach's client": false, 'a client without a coach': false, nobody: false };
  for (const [who, user] of Object.entries(PEOPLE)) {
    const writes = who === 'coach' || who === 'admin';
    const n = (yes) => (yes ? 1 : 0);
    assert.equal(await reach(user, 'select 1 from public.coach_profiles'), n(reads[who]), `${who} reads the profile`);
    assert.equal(await reach(user, 'select 1 from public.coach_certificates'), n(reads[who]), `${who} reads the certificate`);
    assert.equal(await reach(user, `update public.coach_profiles set title = 'x'`), n(writes), `${who} changes the profile`);
    assert.equal(await reach(user, `update public.coach_certificates set name = 'x'`), n(writes), `${who} changes the certificate`);
    assert.equal(await reach(user, 'delete from public.coach_certificates'), n(writes), `${who} removes the certificate`);
    assert.equal(await reach(user, 'delete from public.coach_profiles'), 0, `${who} deletes the profile`);
    assert.equal(await reach(user, `insert into public.coach_certificates (coach_id, name) values ($1, 'x')`, [coach]), n(writes), `${who} adds a certificate`);
    assert.equal(await reach(user, 'insert into public.coach_profiles (coach_id) values ($1)', [other]), n(who === 'admin' || who === 'another coach'), `${who} makes the other coach's profile`);
    for (const name of [pictures.photo, pictures.photo_small, named]) {
      assert.equal(await reach(user, 'select 1 from storage.objects where name = $1', [name]), n(reads[who]), `${who} reads a file that is shown`);
      assert.equal(await reach(user, 'delete from storage.objects where name = $1', [name]), 0, `${who} deletes a file that is shown`);
    }
    assert.equal(await reach(user, 'select 1 from storage.objects where name = $1', [unnamed]), n(writes), `${who} reads a file that nothing names`);
    assert.equal(await reach(user, 'delete from storage.objects where name = $1', [unnamed]), n(writes), `${who} deletes a file that nothing names`);
    assert.equal(await reach(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', ['coach_media', file(coach)]), n(writes), `${who} uploads into the coach's folder`);
    // The seal: only an admin, and only through the function.
    assert.equal(await reach(user, 'select * from public.check_certificate($1, true, $2)', [certificate.id, certificate.revision]), n(who === 'admin'), `${who} checks the certificate`);
    for (const column of ['checked_at = now()', 'checked_by = coach_id', 'revision = 9', 'coach_id = coach_id', 'id = id']) {
      assert.equal(await reach(user, `update public.coach_certificates set ${column}`), 0, `${who} sets ${column}`);
    }
    for (const column of ['coach_id = coach_id', 'revision = 9', 'updated_by = coach_id', 'updated_at = now()']) assert.equal(await reach(user, `update public.coach_profiles set ${column}`), 0, `${who} sets ${column}`);
  }
  // A client makes no profile, no certificate and no file of their own, and can't take another coach.
  for (const user of [client, alone]) {
    assert.equal(await reach(user, 'insert into public.coach_profiles (coach_id) values ($1)', [user]), 0);
    assert.equal(await reach(user, `insert into public.coach_certificates (coach_id, name) values ($1, 'x')`, [user]), 0);
    assert.equal(await reach(user, `insert into storage.objects (bucket_id, name) values ('coach_media', $1)`, [file(user)]), 0);
    assert.equal(await reach(user, 'update public.users set coach_id = $1 where id = $2', [other, user]), 0);
  }
  // A coach writes only in their own folder, and only names the bucket is for.
  for (const name of [file(other), `${coach}/certificate-1.jpg`, file(coach).replace('.jpg', '.png'), file(coach, 'passport'), `${coach}/../${other}/photo-${randomUUID()}.jpg`, `${file(coach)}/x.jpg`]) {
    assert.equal(await reach(coach, `insert into storage.objects (bucket_id, name) values ('coach_media', $1)`, [name]), 0, name);
  }
  // Another coach's client who is moved to this coach sees this profile, and the old client no longer does.
  await q('update public.users set coach_id = $1 where id = $2', [coach, othersClient]);
  await q('update public.users set coach_id = $1 where id = $2', [other, client]);
  assert.deepEqual([await reach(othersClient, 'select 1 from public.coach_profiles'), await reach(client, 'select 1 from public.coach_profiles')], [1, 0]);
  assert.deepEqual([await reach(othersClient, 'select 1 from storage.objects where name = $1', [named]), await reach(client, 'select 1 from storage.objects where name = $1', [named])], [1, 0]);
  await q('update public.users set coach_id = $1 where id = $2', [other, othersClient]);
  await q('update public.users set coach_id = $1 where id = $2', [coach, client]);
});

await test('strangers can call none of its functions, and nobody those of the triggers', async () => {
  const found = await rows(`select p.oid::regprocedure::text as name, p.prorettype = 'trigger'::regtype as is_trigger, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as signed_in
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '(^profile_(text|lines|achievements|picture)_ok|coach_profile|coach_certificate|notify_admins_certificate|check_certificate|my_coach_id|coach_media|may_edit_coach)' order by 1`);
  assert.equal(found.length, 11);
  for (const { name, is_trigger, anon, signed_in } of found) assert.deepEqual([anon, signed_in], [false, !is_trigger], name);
});

// ---------------------------------------------------------------- the shape
await test('the shape', async () => {
  await fresh();
  const save = (row) => as(coach, () => insertInto('coach_profiles', { coach_id: coach, ...row }), { keep: false });
  const emoji = '👩🏽‍💻';   // four characters for the database, seven for a browser
  const item = (over) => JSON.stringify([{ year: 2024, text: 'x', ...over }]);
  const good = {
    'nothing at all': {}, everything: { ...FULL, ...photo(coach), achievements: JSON.stringify([{ year: 2024, text: 'State champion' }, { year: null, text: 'First coach of the club' }]) },
    'a title of 60': { title: 'x'.repeat(60) }, 'a title of 60 with emoji': { title: emoji.repeat(15) }, 'an about of 1,000': { about: 'x'.repeat(1000) }, 'an availability of 60': { availability: 'x'.repeat(60) },
    'eight specialties of 30': { specialties: Array(8).fill('x'.repeat(30)) }, 'five lines of 80': { approach: Array(5).fill('x'.repeat(80)) }, 'eight languages of 30': { languages: Array(8).fill('x'.repeat(30)) },
    'ten achievements of 100': { achievements: JSON.stringify(Array(10).fill({ year: 1950, text: 'x'.repeat(100) })) },
    '1950': { coaching_since: 1950 }, '99,999 clients': { clients_coached: 99999 }, 'two days': { reply_hours: 48 }, 'the shortest number': { whatsapp: '+12345678' }, 'the longest number': { whatsapp: '+123456789012345' },
    'a face in the corner': { ...photo(coach), face_x: 0, face_y: 1 },
  };
  for (const [what, row] of Object.entries(good)) await assert.doesNotReject(save(row), what);
  const bad = {
    'an empty title': { title: '' }, 'a blank title': { title: '   ' }, 'a space before': { title: ' x' }, 'a space after': { title: 'x ' }, 'a line break after': { about: 'x\n' }, 'a tab before': { availability: '\tx' },
    'a title of 61': { title: 'x'.repeat(61) }, 'an about of 1,001': { about: 'x'.repeat(1001) }, 'an availability of 61': { availability: 'x'.repeat(61) },
    'nine specialties': { specialties: Array(9).fill('x') }, 'a specialty of 31': { specialties: ['x'.repeat(31)] }, 'an empty specialty': { specialties: ['x', ''] }, 'a specialty that is null': { specialties: ['x', null] },
    'six lines': { approach: Array(6).fill('x') }, 'a line of 81': { approach: ['x'.repeat(81)] }, 'nine languages': { languages: Array(9).fill('x') }, 'a language of 31': { languages: ['x'.repeat(31)] },
    'a list in a list': { specialties: [['a', 'b'], ['c', 'd']] }, 'a list in a list of one': { languages: [['a']] },
    'eleven achievements': { achievements: JSON.stringify(Array(11).fill({ year: null, text: 'x' })) }, 'an achievement of 101': { achievements: item({ text: 'x'.repeat(101) }) },
    'a year as text': { achievements: item({ year: '2024' }) }, 'half a year': { achievements: item({ year: 2024.5 }) }, 'the year 1949': { achievements: item({ year: 1949 }) }, 'the year 2100': { achievements: item({ year: 2100 }) },
    'one more field': { achievements: item({ more: 1 }) }, 'no year at all': { achievements: JSON.stringify([{ text: 'x' }]) }, 'no text': { achievements: JSON.stringify([{ year: 2024 }]) }, 'a blank achievement': { achievements: item({ text: ' ' }) },
    'an achievement as text': { achievements: '["x"]' }, 'a list in the achievements': { achievements: '[[]]' }, 'achievements as an object': { achievements: '{}' }, 'achievements as null': { achievements: 'null' }, 'a text that is a number': { achievements: item({ text: 5 }) },
    'coaching since 1949': { coaching_since: 1949 }, '0 clients': { clients_coached: 0 }, '100,000 clients': { clients_coached: 100000 }, 'three hours': { reply_hours: 3 }, '0 hours': { reply_hours: 0 },
    'a number without "+"': { whatsapp: '15550100123' }, 'a number with spaces': { whatsapp: '+1 555 010 0123' }, 'a number that is too short': { whatsapp: '+1234567' }, 'a number that is too long': { whatsapp: '+1234567890123456' }, 'a number that starts with 0': { whatsapp: '+05550100123' }, 'a number with a line break': { whatsapp: '+15550100123\n' },
    'the 2nd of a month': { with_dawnage_since: '2026-03-02' }, 'a month in 1999': { with_dawnage_since: '1999-12-01' },
    'a photo in the folder of somebody else': { ...photo(coach), photo: file(other, 'photo') }, 'a small one in the folder of somebody else': { ...photo(coach), photo_small: file(other, 'small') },
    'a photo under the name of a small one': { ...photo(coach), photo: file(coach, 'small') }, 'a photo that is a png': { ...photo(coach), photo: file(coach, 'photo').replace('jpg', 'png') }, 'a photo with a line break': { ...photo(coach), photo: `${file(coach, 'photo')}\n` },
    'a photo without its small one': { ...photo(coach), photo_small: null }, 'a photo without its face': { ...photo(coach), face_x: null, face_y: null }, 'a face without a photo': { face_x: 0.5, face_y: 0.5 }, 'a face outside': { ...photo(coach), face_x: 1.2 },
  };
  for (const [what, row] of Object.entries(bad)) await refused(save(row), '23514', what);
  for (const list of ['specialties', 'approach', 'languages', 'achievements']) await refused(save({ [list]: null }), '23502', `${list}: null`);
  const add = (row) => as(coach, () => insertInto('coach_certificates', { coach_id: coach, name: 'x', ...row }), { keep: false });
  for (const row of [{}, { name: 'x'.repeat(100), issuer: 'x'.repeat(100), year: 2099, credential_id: 'x'.repeat(60), picture: file(coach) }]) await add(row);
  const badCertificates = {
    'a blank name': { name: ' ' }, 'a name of 101': { name: 'x'.repeat(101) }, 'an empty issuer': { issuer: '' }, 'an issuer of 101': { issuer: 'x'.repeat(101) }, 'an id of 61': { credential_id: 'x'.repeat(61) }, 'a space after the id': { credential_id: 'x ' },
    'the year 1949': { year: 1949 }, 'the year 2100': { year: 2100 }, 'a picture of somebody else': { picture: file(other) }, 'a photo as the picture': { picture: file(coach, 'photo') }, 'an address as the picture': { picture: 'https://example.invalid/x.jpg' },
  };
  for (const [what, row] of Object.entries(badCertificates)) await refused(add(row), '23514', what);
  await refused(add({ name: null }), '23502', 'no name');
});

// ---------------------------------------------------------------- two people, one row
await test('an old revision changes nothing', async () => {
  await fresh();
  await as(coach, () => insertInto('coach_profiles', { coach_id: coach, title: 'First' }));
  const seen = await profileOf(coach);
  assert.deepEqual([seen.revision, seen.updated_by], [1, coach]);
  assert.equal(await as(admin, () => change('coach_profiles', 'coach_id', coach, seen.revision, { title: 'Second' })), 1);
  assert.equal(await as(coach, () => change('coach_profiles', 'coach_id', coach, seen.revision, { title: 'Third' })), 0);
  const now = await profileOf(coach);
  assert.deepEqual([now.title, now.revision, now.updated_by], ['Second', 2, admin]);
  await refused(as(coach, () => insertInto('coach_profiles', { coach_id: coach, title: 'Fourth' })), '23505', 'a second row');
  const certificate = await addCertificate(coach);
  assert.equal(certificate.revision, 1);
  assert.equal(await as(admin, () => change('coach_certificates', 'id', certificate.id, 1, { issuer: 'Somebody' })), 1);
  assert.equal(await as(coach, () => change('coach_certificates', 'id', certificate.id, 1, { issuer: 'Somebody else' })), 0);
  const after = await certificateOf(certificate.id);
  assert.deepEqual([after.issuer, after.revision], ['Somebody', 2]);
});

// ---------------------------------------------------------------- the seal
const FIVE = { name: 'Another name', issuer: 'Another issuer', year: 2021, credential_id: 'ID-2', picture: () => file(coach) };
await test('the seal', async () => {
  await fresh();
  const start = { name: 'Personal Trainer', issuer: 'Fitness Board', year: 2019, credential_id: 'ID-1', picture: file(coach) };
  const certificate = await addCertificate(coach, start);
  assert.deepEqual([certificate.checked_at, certificate.checked_by], [null, null]);
  // The coach: not by insert, not by update, not through the function.
  await refused(addCertificate(coach, { checked_at: new Date().toISOString() }), '42501', 'adding a checked one');
  await refused(addCertificate(coach, { checked_by: admin }), '42501', 'adding one that names an admin');
  await refused(as(coach, () => q('update public.coach_certificates set checked_at = now() where id = $1', [certificate.id])), '42501', 'an update');
  await refused(check(coach, certificate), '42501', 'the function, as the coach');
  await refused(as(admin, () => q('update public.coach_certificates set checked_at = now() where id = $1', [certificate.id])), '42501', 'an update, as an admin');
  // An admin, for the version they looked at.
  const checked = await check(admin, certificate);
  assert.deepEqual([checked.checked_by, checked.revision, checked.checked_at !== null], [admin, 1, true]);
  // The same values again keep it; so does another admin who looks at the same version.
  assert.equal(await as(coach, () => change('coach_certificates', 'id', certificate.id, 1, start)), 1);
  assert.deepEqual([(await certificateOf(certificate.id)).checked_by, (await certificateOf(certificate.id)).revision], [admin, 1]);
  // Each of the five fields takes it away, whoever changes it.
  let row = checked;
  for (const by of [coach, admin]) {
    for (const [field, value] of [...Object.entries(FIVE), ...Object.keys(start).filter((name) => name !== 'name').map((name) => [name, null])]) {
      row = await certificateOf(certificate.id);
      row = await check(admin2, row);
      assert.ok(row.checked_at, `checked before ${field}`);
      const next = typeof value === 'function' ? value() : value;
      await as(by, () => change('coach_certificates', 'id', row.id, row.revision, { [field]: field === 'name' ? `${next} ${randomUUID()}` : next }));
      const after = await certificateOf(row.id);
      assert.deepEqual([after.checked_at, after.checked_by, after.revision], [null, null, row.revision + 1], `${field} by ${by === coach ? 'the coach' : 'an admin'}`);
      await as(by, () => change('coach_certificates', 'id', row.id, after.revision, start));
    }
  }
  // Not for an older version, not for one that is gone; and it can be taken away again.
  const newest = await certificateOf(certificate.id);
  await refused(check(admin, newest, { revision: newest.revision - 1 }), '55000', 'an older version');
  await refused(check(admin, newest, { revision: null }), '55000', 'no version');
  await refused(check(admin, { id: randomUUID(), revision: 1 }), '55000', 'one that is gone');
  assert.equal((await certificateOf(certificate.id)).checked_at, null);
  await check(admin, newest);
  const taken = await check(admin2, newest, { checked: false });
  assert.deepEqual([taken.checked_at, taken.checked_by, taken.revision], [null, null, newest.revision]);
});

await test('the coach changes it while the admin presses', async () => {
  await fresh();
  const certificate = await addCertificate(coach);
  await second.query('begin');
  await signIn(second, coach);
  await second.query(`update public.coach_certificates set name = 'Something else' where id = $1 and revision = 1`, [certificate.id]);
  const pressed = check(admin, certificate).then(() => 'checked', (error) => error.code);
  await new Promise((done) => setTimeout(done, 200));   // it waits for the coach's change
  await second.query('commit');
  assert.equal(await pressed, '55000');
  const now = await certificateOf(certificate.id);
  assert.deepEqual([now.name, now.checked_at], ['Something else', null]);
});

await test('the picture under the seal', async () => {
  await fresh();
  const [shown, spare, later] = [file(coach), file(coach), file(coach)];
  await upload(coach, shown);
  await upload(coach, spare);
  const certificate = await addCertificate(coach, { picture: shown });
  await check(admin, certificate);
  for (const user of [coach, admin]) {
    assert.equal(await reach(user, 'delete from storage.objects where name = $1', [shown]), 0, 'deleted');
    assert.equal(await reach(user, 'update storage.objects set name = $2 where name = $1', [shown, later]), 0, 'renamed');
    assert.equal(await reach(user, 'update storage.objects set name = $2 where name = $1', [spare, later]), 0, 'a spare one renamed');
    assert.equal(await reach(user, `update storage.objects set bucket_id = 'progress_photos' where name = $1`, [shown]), 0, 'moved away');
    assert.equal(await reach(user, `update storage.objects set metadata = '{}' where name = $1`, [shown]), 0, 'replaced');
    // As Storage replaces a file: an insert that becomes an update.
    await refused(as(user, () => q(`insert into storage.objects (bucket_id, name) values ('coach_media', $1) on conflict (bucket_id, name) do update set updated_at = now()`, [shown])), '42501', 'uploaded over');
  }
  // A name that a certificate has already, and no file yet: nobody can put one there afterwards.
  const empty = await addCertificate(coach, { picture: later });
  await check(admin, empty);
  for (const user of [coach, admin]) await refused(upload(user, later), '42501', 'uploaded afterwards');
  // Once nothing names it, it can go.
  await as(coach, () => change('coach_certificates', 'id', certificate.id, 1, { picture: spare }));
  assert.equal(await reach(coach, 'delete from storage.objects where name = $1', [shown]), 1);
  assert.equal((await certificateOf(certificate.id)).checked_at, null);
  // The same for the photo of a profile.
  const pictures = photo(coach);
  await upload(coach, pictures.photo);
  await upload(coach, pictures.photo_small);
  await as(coach, () => insertInto('coach_profiles', { coach_id: coach, ...pictures }));
  for (const name of [pictures.photo, pictures.photo_small]) assert.equal(await reach(coach, 'delete from storage.objects where name = $1', [name]), 0);
  assert.equal(await as(coach, () => change('coach_profiles', 'coach_id', coach, 1, { photo: null, photo_small: null, face_x: null, face_y: null })), 1);
  for (const name of [pictures.photo, pictures.photo_small]) assert.equal(await reach(coach, 'delete from storage.objects where name = $1', [name]), 1);
});

// ---------------------------------------------------------------- alerts
await test('alerts', async () => {
  await fresh();
  const both = [admin, admin2].sort();
  const first = await addCertificate(coach);
  assert.deepEqual((await alerts()).map(({ user_id, ...rest }) => rest), both.map(() => ({ kind: 'certificate', title: 'Coach One added a certificate', data: { url: `/admin/coaches/${coach}/profile`, coach_id: coach }, push_status: 'skipped' })));
  assert.deepEqual((await alerts()).map((alert) => alert.user_id).sort(), both);
  const again = await addCertificate(coach, { name: 'A second one' });
  assert.equal((await alerts()).length, 2, 'one a day');
  await addCertificate(other);
  assert.equal((await alerts()).length, 4, 'another coach');
  // Changing one that nobody has checked tells nobody. A checked one: once for each change.
  await as(coach, () => change('coach_certificates', 'id', again.id, 1, { year: 2020 }));
  assert.equal((await alerts()).length, 4);
  await check(admin, first);
  assert.equal((await alerts()).length, 4, 'a check tells nobody');
  await as(coach, () => change('coach_certificates', 'id', first.id, 1, { year: 2020 }));
  await as(coach, () => change('coach_certificates', 'id', first.id, 2, { year: 2021 }));
  assert.equal((await alerts()).filter((alert) => alert.title === 'Coach One changed a checked certificate').length, 2);
  await check(admin, await certificateOf(first.id));
  await as(coach, () => change('coach_certificates', 'id', first.id, 3, { year: 2022 }));
  assert.equal((await alerts()).filter((alert) => alert.title === 'Coach One changed a checked certificate').length, 4);
  // What an admin adds, changes or takes back tells nobody.
  await fresh();
  const theirs = await addCertificate(admin, {}, coach);
  await check(admin2, theirs);
  await check(admin2, theirs, { checked: false });
  await check(admin2, theirs);
  await as(admin, () => change('coach_certificates', 'id', theirs.id, 1, { year: 2020 }));
  assert.deepEqual(await alerts(), []);
  // A coach without a name.
  const nameless = await person('coach', '  ');
  await addCertificate(nameless);
  assert.equal((await alerts())[0].title, 'A coach added a certificate');
});

// ---------------------------------------------------------------- at most twelve
await test('at most 12, also when two are added at the same moment', async () => {
  await fresh();
  await refused(as(coach, () => q(`insert into public.coach_certificates (coach_id, name) select $1, 'No ' || n from generate_series(1, 13) n`, [coach])), '23514', '13 at once');
  await as(coach, () => q(`insert into public.coach_certificates (coach_id, name) select $1, 'No ' || n from generate_series(1, 11) n`, [coach]));
  await second.query('begin');
  await signIn(second, admin);
  await second.query(`insert into public.coach_certificates (coach_id, name) values ($1, 'The twelfth')`, [coach]);
  const thirteenth = addCertificate(coach, { name: 'The thirteenth' }).then(() => 'added', (error) => error.code);
  await new Promise((done) => setTimeout(done, 200));
  await second.query('commit');
  assert.equal(await thirteenth, '23514');
  assert.equal((await rows('select 1 from public.coach_certificates where coach_id = $1', [coach])).length, 12);
  await addCertificate(other);   // another coach has their own twelve
  const [one] = await rows('select id from public.coach_certificates where coach_id = $1 limit 1', [coach]);
  await as(coach, () => q('delete from public.coach_certificates where id = $1', [one.id]));
  await addCertificate(coach, { name: 'Room again' });
});

// ---------------------------------------------------------------- accounts that go
await test('deleting the coach takes the profile with it', async () => {
  await fresh();
  const leaving = await person('coach', 'Coach Three');
  const theirs = await person('client', 'Client Four', leaving);
  await as(leaving, () => insertInto('coach_profiles', { coach_id: leaving, title: 'x' }));
  await addCertificate(leaving);
  await q('update public.users set coach_id = null where id = $1', [theirs]);
  await q('delete from public.users where id = $1', [leaving]);
  assert.deepEqual([await rows('select 1 from public.coach_profiles where coach_id = $1', [leaving]), await rows('select 1 from public.coach_certificates where coach_id = $1', [leaving])], [[], []]);
});

await test('deleting the admin who checked keeps the seal, and tells nobody', async () => {
  await fresh();
  const leaving = await person('admin', 'Admin Three');
  const certificate = await addCertificate(coach);
  await check(leaving, certificate);
  await q('delete from public.notifications');
  await q('delete from public.users where id = $1', [leaving]);
  const after = await certificateOf(certificate.id);
  assert.deepEqual([after.checked_at !== null, after.checked_by, after.revision], [true, null, 1]);
  assert.deepEqual(await alerts(), []);
});

await test('deleting the admin who saved a profile last is no change of the profile', async () => {
  await fresh();
  const leaving = await person('admin', 'Admin Four');
  await as(leaving, () => insertInto('coach_profiles', { coach_id: coach, title: 'x' }));
  const before = await profileOf(coach);
  // Signed in as the one who goes: what is written then must not name them again.
  await q('begin');
  await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: leaving, role: 'authenticated' })]);
  await q('delete from public.users where id = $1', [leaving]);
  await q('commit');
  assert.deepEqual(await profileOf(coach), { ...before, updated_by: null });
});

// ---------------------------------------------------------------- the file itself, and docs/review/2026-12-28-migration-25-runbook.md
const boxes = Object.fromEntries([...runbook.matchAll(/<!-- run: ([\w-]+) -->\s*```sql\n([\s\S]*?)```/g)].map((m) => [m[1], m[2]]));
/** Runs a box or a file as the SQL editor does and gives the rows of its last statement. */
const box = async (sql) => { assert.ok(sql, 'the box is there'); const out = await db.query(sql); return (Array.isArray(out) ? out.at(-1) : out).rows; };
const inOne = async (sql) => { await q('begin'); try { await db.query(sql); await q('commit'); } catch (error) { await q('rollback'); throw error; } };
const FOUR = [['DELETE', 'delete: the coach, admin'], ['INSERT', 'insert: the coach, admin'], ['SELECT', 'read: the coach, their clients, admin'], ['UPDATE', 'update: the coach, admin']];
const EXPECTED = {
  tables: [{ table: 'coach_certificates', row_security: true }, { table: 'coach_profiles', row_security: true }],
  policies: [
    ...FOUR.map((rule) => ['coach_certificates', ...rule]), ...FOUR.slice(1).map((rule) => ['coach_profiles', ...rule]),
    ['objects', 'DELETE', 'Coach media: delete what no profile shows'], ['objects', 'INSERT', 'Coach media: upload'], ['objects', 'SELECT', 'Coach media: read'],
  ].map(([table, does, rule]) => ({ table, does, rule })),
  triggers: [['coach_certificates', 'coach_certificate_guard'], ['coach_certificates', 'notify_admins_certificate'], ['coach_profiles', 'coach_profile_touch']]
    .map(([table, trigger]) => ({ table, trigger, is_on: true, closed_to_the_apps: true })),
  'the-rest': [{ seal_only_by_function: true, closed_to_strangers: true, bucket_is_private: true, bucket_limits: true, files_have_row_security: true }],
};
const checks = async () => { for (const [name, expected] of Object.entries(EXPECTED)) assert.deepEqual(await box(boxes[name]), expected, name); };
const everything = async (schema = 'public') => (await rows(`select (select jsonb_agg(p order by coach_id) from ${schema}.coach_profiles p) as profiles, (select jsonb_agg(c order by id) from ${schema}.coach_certificates c) as certificates`))[0];
const others = async () => (await rows(`select (select count(*)::int from public.users) as users, (select count(*)::int from public.notifications) as notifications, (select jsonb_agg(o order by name) from storage.objects o) as files, (select jsonb_agg(b order by id) from storage.buckets b) as buckets,
  (select count(*)::int from pg_policies where schemaname = 'storage' and policyname like 'Progress photos%') as photo_rules`))[0];

await test('a second run is harmless', async () => {
  await fresh();
  const pictures = photo(coach);
  await upload(coach, pictures.photo);
  await as(coach, () => insertInto('coach_profiles', { coach_id: coach, ...FULL, ...pictures }));
  await check(admin, await addCertificate(coach));
  const before = [await everything(), await others()];
  await inOne(migration);
  assert.deepEqual([await everything(), await others()], before);
  await checks();
  const n = (await alerts()).length;
  await addCertificate(other);
  assert.equal((await alerts()).length, n + 2, 'still one alert each');
});

await test('the rollback, twice, and what was written can be put back', async () => {
  const [before, rest] = [await everything(), await others()];
  assert.ok(before.profiles.length > 0 && before.certificates.some((certificate) => certificate.checked_at));
  for (let time = 0; time < 2; time += 1) {
    assert.ok(rollbackFile, 'the rollback is there');
    await inOne(rollbackFile);
    assert.deepEqual(await box(boxes['is-off']), [{ removed: true }]);
  }
  assert.deepEqual(await rows(`select proname from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '(profile_|certificate|coach_media|my_coach|may_edit)'`), []);
  assert.deepEqual(await others(), rest, 'files, alerts and the other bucket stay');
  for (const user of [coach, client, admin]) assert.equal(await reach(user, `select 1 from storage.objects where bucket_id = 'coach_media'`), 0, 'nobody reads the files meanwhile');
  assert.deepEqual(await everything('rollback_25'), before, 'a private copy');
  for (const role of ['authenticated', 'anon']) assert.equal((await rows(`select has_schema_privilege($1, 'rollback_25', 'usage') as may`, [role]))[0].may, false, role);
  // Applied again: the lines of the rollback's head put it all back, with the seals, and tell nobody.
  await inOne(migration);
  const restore = rollbackFile.split('-- RESTORE').at(1).split('-- (end of restore)')[0].split('\n').slice(1).map((line) => line.replace(/^-- ?/, '')).join('\n');
  await inOne(restore);
  assert.deepEqual(await everything(), before);
  assert.deepEqual(await others(), rest);
  await checks();
  // Nothing was written: nothing is kept either.
  await q('drop schema rollback_25 cascade');
  await fresh();
  await inOne(rollbackFile);
  assert.equal((await rows(`select to_regnamespace('rollback_25') is null as gone`))[0].gone, true);
});

await test('the runbook: every query of it, in order', async () => {
  assert.deepEqual(Object.keys(boxes), ['look', 'tables', 'policies', 'triggers', 'the-rest', 'leftovers', 'is-off']);
  assert.deepEqual(await box(boxes.look), [{ already_there: false, needs_are_met: true }]);
  await inOne(migration);
  assert.deepEqual(await box(boxes.look), [{ already_there: true, needs_are_met: true }]);
  await checks();
  // Files that nothing names, older than a day.
  const [shown, forgotten, justNow] = [file(coach), file(coach), file(coach)];
  for (const name of [shown, forgotten, justNow]) await upload(coach, name);
  await addCertificate(coach, { picture: shown });
  await q(`update storage.objects set created_at = now() - interval '2 days' where name = any($1)`, [[shown, forgotten]]);
  assert.deepEqual((await box(boxes.leftovers)).map((row) => row.file), [forgotten]);
  // The checks notice what is wrong.
  await q('alter table public.coach_profiles disable row level security');
  await q('alter table public.coach_certificates disable trigger notify_admins_certificate');
  await q('grant update (checked_at) on public.coach_certificates to authenticated');
  await q('grant execute on function public.check_certificate(uuid, boolean, integer) to anon');
  await q(`update storage.buckets set public = true, file_size_limit = null where id = 'coach_media'`);
  assert.equal((await box(boxes.tables))[1].row_security, false);
  assert.equal((await box(boxes.triggers))[1].is_on, false);
  assert.deepEqual(await box(boxes['the-rest']), [{ seal_only_by_function: false, closed_to_strangers: false, bucket_is_private: false, bucket_limits: false, files_have_row_security: true }]);
  await inOne(rollbackFile);
  assert.deepEqual(await box(boxes['is-off']), [{ removed: true }]);
});

await db.end();
await second.end();
if (failed > 0) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
