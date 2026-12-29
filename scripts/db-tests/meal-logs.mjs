// Migration 24 (logged meals, the coach's replies and the photos), on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/meal-logs.mjs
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
const migration = read('sqlmigrationfiles/2026-12-28_24_meal_logs.sql');
const rollbackFile = readIfThere('sqlmigrationfiles/rollback/2026-12-28_24_meal_logs.rollback.sql');
const runbook = readIfThere('docs/review/2026-12-28-migration-24-meal-logs-runbook.md');
pg.types.setTypeParser(1082, (day) => day);   // a date as its text
const db = new pg.Client({ connectionString: url });
await db.connect();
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
await q(`revoke execute on function public.is_admin(), public.is_coach(), public.is_coach_of(uuid), public.progress_photo_can_read(text) from public, anon;
  grant execute on function public.is_admin(), public.is_coach(), public.is_coach_of(uuid), public.progress_photo_can_read(text) to authenticated`);
// pg_cron and pg_net aren't installed here: these keep what is scheduled, one job per name, and what would be sent.
await q(`create schema cron;
  create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
  create function cron.schedule(text, text, text) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command) values ($1, $2, $3)
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
  create function cron.unschedule(bigint) returns boolean language sql as $$ delete from cron.job where jobid = $1 returning true $$;
  create schema net;
  create table net.sent (id bigserial primary key, url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{"Content-Type": "application/json"}', timeout_milliseconds integer default 5000)
    returns bigint language sql as $$ insert into net.sent (url, body, headers) values (url, body, headers) returning id $$;
  select cron.schedule('housekeeping', '15 3 * * *', 'select 1')`);

// ---------------------------------------------------------------- people
const person = async (role, name, coach = null) => {
  const id = randomUUID();
  await q('insert into public.users (id, role, full_name, coach_id) values ($1, $2, $3, $4)', [id, role, name, coach]);
  return id;
};
await q(`select set_config('request.jwt.claims', '{}', false)`);
const [coach, other, admin] = [await person('coach', 'Coach One'), await person('coach', 'Coach Two'), await person('admin', 'Admin')];
const today = (await rows(`select (now() at time zone 'UTC')::date as day`))[0].day;
const day = (offset) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 864e5).toISOString().slice(0, 10);

/** Work of a signed-in person (null: nobody; 'service': a server function), with their permissions. `keep: false` undoes it afterwards. */
async function as(user, work, { keep = true } = {}) {
  const role = user === 'service' ? 'service_role' : user ? 'authenticated' : 'anon';
  await q('begin');
  try {
    await q(`set local role ${role}`);
    await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(role === 'authenticated' ? { sub: user, role } : { role })]);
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

// ---------------------------------------------------------------- meals, as the phone sends them
const food = (change = {}) => ({
  food_id: randomUUID(), food_name: 'Rice, white, cooked', quantity: 150, unit: 'g', unit_plural: 'g', unit_base_amount: 1, unit_step: 5,
  base: { serving_size: 100, serving_unit: 'g', calories: 130, protein: 2.7, carbs: 28, fats: 0.3 }, ...change,
});
const typed = (change = {}) => ({ typed: true, name: 'Chicken curry', calories: 320, protein: 24, carbs: null, fats: null, ...change });
const planned = (change = {}) => ({
  description: 'Rice and dal', calories: 500, protein: 20, carbs: 80, fats: 9, items: [food()], day: { meals: 5, calories: 1800, protein: 120 }, ...change,
});
const photoOf = (user, name = 'lunch_1766912345678.webp', on = today) => `${user}/${on}/${name}`;
const COLUMNS = ['id', 'user_id', 'date', 'meal_type', 'status', 'planned', 'items', 'calories', 'protein', 'carbs', 'fats', 'photo', 'note'];
const LOG = `insert into public.meal_logs (${COLUMNS.join(', ')}) values (${COLUMNS.map((_, i) => `$${i + 1}`).join(', ')})`;
const json = (value) => (value === null || value === undefined ? null : JSON.stringify(value));
const row = (user, over = {}) => ({ id: randomUUID(), user_id: user, date: today, meal_type: 'Lunch', status: 'as_planned', planned: planned(), items: null, calories: 500, protein: 20, carbs: 80, fats: 9, photo: null, note: null, ...over });
const values = (log) => COLUMNS.map((name) => (name === 'planned' || name === 'items' ? json(log[name]) : log[name]));
/** Something else than planned, without a plan: only what is given. */
const OTHER = { status: 'other', planned: null, calories: null, protein: null, carbs: null, fats: null };
const SKIPPED = { status: 'skipped', calories: null, protein: null, carbs: null, fats: null };
async function logMeal(user, over = {}, by = user) {
  const log = row(user, over);
  await as(by, () => q(LOG, values(log)));
  return log.id;
}
const correct = (user, id, set, params = []) => as(user, async () => (await q(`update public.meal_logs set ${set} where id = $1`, [id, ...params])).rowCount);
const mealOf = async (id) => (await rows('select * from public.meal_logs where id = $1', [id]))[0];
/** The like and the words are one row. */
const ANSWER = `insert into public.meal_replies (meal_log_id, client_id, coach_id, liked, body) values ($1, $2, $3, $4, $5)
  on conflict (meal_log_id) do update set client_id = excluded.client_id, coach_id = excluded.coach_id, liked = excluded.liked, body = excluded.body`;
const answer = (log, user, { liked = false, body = 'Well done', by = coach } = {}) => as(by, () => q(ANSWER, [log, user, by, liked, body]));
const alerts = (user) => rows('select kind, title, body, data, dedupe_key from public.notifications where user_id = $1 order by created_at, dedupe_key', [user]);
const upload = (user, name, bucket = 'meal_photos') => as(user, () => q('insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3, $4)', [bucket, name, user, user]));
const fresh = () => q('delete from public.meal_logs; delete from public.notifications; delete from storage.objects');

await q('begin'); await q(migration); await q('commit');

// ---------------------------------------------------------------- the shape
await test('the shape', async () => {
  const user = await person('client', 'Test Eater', coach);
  const meals = ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra'];
  const good = {
    'as planned': {}, 'planned as text, without numbers': { planned: planned({ description: 'x'.repeat(5000), calories: null, protein: null, carbs: null, fats: null, items: null, day: { meals: 1, calories: null, protein: null } }), calories: null },
    'planned without a word': { planned: planned({ description: null }) },
    skipped: SKIPPED, 'skipped without a plan': { ...SKIPPED, planned: null }, 'skipped with 0 kcal': { ...SKIPPED, calories: 0 },
    'listed foods': { ...OTHER, items: [food(), food({ unit: 'cup', unit_plural: 'cups', unit_base_amount: 158, unit_grams: 158, unit_step: 0.5, quantity: 0.01, locked: true })], calories: 400.5 },
    'a food as an older plan has it': { ...OTHER, items: [food({ unit_plural: undefined, unit_grams: null, unit_step: undefined })] },
    'the largest amount': { ...OTHER, items: [food({ quantity: 9999, food_name: 'x'.repeat(200) })] },
    'a typed food': { ...OTHER, items: [typed()], calories: 320 }, 'the limits of a typed food': { ...OTHER, items: [typed({ name: 'x', calories: 0, protein: 0, carbs: 1000, fats: 1000 }), typed({ name: 'x'.repeat(80), calories: 5000 })] },
    '40 foods': { ...OTHER, items: Array.from({ length: 40 }, () => typed()) },
    'only a photo': { ...OTHER, photo: photoOf(user) }, 'something else than planned': { ...OTHER, planned: planned(), items: [typed()] },
    'the largest numbers': { ...OTHER, items: [typed()], calories: 20000, protein: 2000, carbs: 2000, fats: 2000, note: 'x'.repeat(500), photo: `${user}/${'x'.repeat(163)}` },
  };
  for (const [what, over] of Object.entries(good)) assert.equal(await reach(user, LOG, values(row(user, over))), 1, what);
  for (const meal_type of meals) assert.equal(await reach(user, LOG, values(row(user, { ...OTHER, meal_type, items: [typed()] }))), 1, meal_type);

  const item = (change) => ({ ...OTHER, items: [food(change)] });
  const base = (change) => item({ base: { ...food().base, ...change } });
  const own = (change) => ({ ...OTHER, items: [typed(change)] });
  const plan = (change) => ({ planned: planned(change) });
  const { food_id: _food, ...noFoodId } = food();
  const { name: _name, ...noName } = typed();
  const { protein: _protein, ...noProtein } = typed();
  const { day: _day, ...noDay } = planned();
  const { description: _description, ...noDescription } = planned();
  const bad = {
    'as planned without a plan': { planned: null }, 'as planned with other foods': { items: [food()] }, 'skipped with foods': { ...SKIPPED, items: [typed()] }, 'skipped with calories': { ...SKIPPED, calories: 1 },
    'something else with nothing': OTHER, 'something else with only a note': { ...OTHER, note: 'Lunch out' },
    'Extra as planned': { meal_type: 'Extra' }, 'Extra skipped': { ...SKIPPED, meal_type: 'Extra', planned: null }, 'Extra with a plan': { ...OTHER, meal_type: 'Extra', planned: planned(), items: [typed()] },
    'another meal': { meal_type: 'Brunch' }, 'another status': { status: 'eaten' }, 'a day that never ends': { date: 'infinity' },
    'no foods': { ...OTHER, items: [] }, '41 foods': { ...OTHER, items: Array.from({ length: 41 }, () => typed()) }, 'foods as an object': { ...OTHER, items: { 0: typed() } }, 'foods as text': { ...OTHER, items: 'rice' },
    'a food as text': { ...OTHER, items: ['rice'] }, 'a food as null': { ...OTHER, items: [null] }, 'a food as a list': { ...OTHER, items: [[]] }, 'an empty food': { ...OTHER, items: [{}] },
    'quantity 0': item({ quantity: 0 }), 'quantity 10,000': item({ quantity: 10000 }), 'quantity as text': item({ quantity: '150' }), 'no quantity': item({ quantity: undefined }),
    'a listed food without its id': { ...OTHER, items: [noFoodId] }, 'a listed food without a name': item({ food_name: ' ' }), 'a listed name of 201': item({ food_name: 'x'.repeat(201) }), 'a unit as a number': item({ unit: 5 }), 'a unit of 0 g': item({ unit_base_amount: 0 }),
    'a plural as an object': item({ unit_plural: {} }), 'a weight as text': item({ unit_grams: '30' }), 'a step as text': item({ unit_step: 'one' }),
    'no values': item({ base: null }), 'values as a list': item({ base: [] }), 'a serving of 0': base({ serving_size: 0 }), 'a serving without its unit': base({ serving_unit: null }), 'negative calories': base({ calories: -1 }), 'fat as text': base({ fats: '3' }), 'no carbs': base({ carbs: undefined }),
    'a food far too long': item({ more: 'x'.repeat(3000) }),
    'a typed food without a name': { ...OTHER, items: [noName] }, 'a blank typed name': own({ name: ' \n' }), 'a typed name of 81': own({ name: 'x'.repeat(81) }), 'a typed food of 5,001 kcal': own({ calories: 5001 }), 'a typed food without calories': own({ calories: null }), 'typed calories below 0': own({ calories: -1 }),
    'typed protein of 1,001': own({ protein: 1001 }), 'typed fat as text': own({ fats: '3' }), 'a typed food that doesn\'t say whether it has protein': { ...OTHER, items: [noProtein] }, 'a typed food far too long': own({ more: 'x'.repeat(3000) }),
    'a plan as a list': { planned: [] }, 'a plan as text': { planned: 'rice' }, 'an empty plan': { planned: {} }, 'a plan without its day': { planned: noDay }, 'a plan that leaves its text out': { planned: noDescription }, 'a plan with a text of 5,001': plan({ description: 'x'.repeat(5001) }), 'a plan with a number as text': plan({ calories: '500' }),
    'a plan of 20,001 kcal': plan({ calories: 20001 }), 'a plan below 0': plan({ protein: -1 }), 'a plan with a bad food': plan({ items: [food({ quantity: 0 })] }), 'a plan with no foods in its list': plan({ items: [] }),
    'a day of 0 meals': plan({ day: { meals: 0, calories: null, protein: null } }), 'a day of 6 meals': plan({ day: { meals: 6, calories: null, protein: null } }), 'a day of 2.5 meals': plan({ day: { meals: 2.5, calories: null, protein: null } }), 'a day with calories as text': plan({ day: { meals: 5, calories: '1800', protein: null } }), 'a day below 0': plan({ day: { meals: 5, calories: -5, protein: null } }), 'a day as a number': plan({ day: 5 }),
    'a plan far too long': plan({ more: 'x'.repeat(2000) }),
    'a photo in somebody else\'s folder': { photo: photoOf(other) }, 'a photo in no folder': { photo: 'lunch.webp' }, 'an empty photo': { photo: '' }, 'a photo\'s address of 201': { photo: `${user}/${'x'.repeat(164)}` },
    'a note of 501': { note: 'x'.repeat(501) }, 'calories below 0': { calories: -0.1 }, 'calories above 20,000': { calories: 20001 }, 'calories that are no number': { calories: 'NaN' }, 'protein above 2,000': { protein: 2001 }, 'carbs below 0': { carbs: -1 }, 'fat above 2,000': { fats: 2000.1 },
  };
  for (const [what, over] of Object.entries(bad)) await refused(logMeal(user, over), '23514', what);
  assert.equal((await rows('select count(*)::int as n from public.meal_logs where user_id = $1', [user]))[0].n, 0);

  // False, never an error, for anything else, also for a number nobody can count with.
  for (const value of ['5', '"x"', 'true', '{}', '[]', '[1e400]', '[{"typed": true, "name": "x", "calories": 1e400, "protein": null, "carbs": null, "fats": null}]', '{"day": {"meals": 1e400}}', 'null']) {
    assert.deepEqual(await rows('select public.meal_items_ok($1::jsonb) as items, public.meal_planned_ok($1::jsonb) as planned', [value]), [{ items: false, planned: false }], value);
  }
  assert.deepEqual(await rows('select public.meal_items_ok(null) as items, public.meal_planned_ok(null) as planned'), [{ items: true, planned: true }], 'nothing at all');

  await logMeal(user);
  await refused(logMeal(user), '23505', 'a second lunch on one day');
  await logMeal(user, { date: day(-1) });
});

await test('the planned copy stays', async () => {
  const user = await person('client', 'Test Eater', coach);
  const id = await logMeal(user);
  await correct(user, id, 'planned = $2', [json(planned({ calories: 900 }))]);
  assert.equal((await mealOf(id)).planned.calories, 500, 'another plan');
  await correct(user, id, `planned = null, status = 'other', items = $2`, [json([typed()])]);
  assert.deepEqual([(await mealOf(id)).planned.calories, (await mealOf(id)).status], [500, 'other'], 'no plan');
  const bare = await logMeal(user, { ...OTHER, meal_type: 'Dinner', items: [typed()] });
  await correct(user, bare, 'planned = $2', [json(planned({ calories: 700 }))]);
  assert.equal((await mealOf(bare)).planned.calories, 700, 'from nothing it can be set');
  await correct(user, bare, 'planned = $2', [json(planned({ calories: 800 }))]);
  assert.equal((await mealOf(bare)).planned.calories, 700);
});

await test('sent twice', async () => {
  const user = await person('client', 'Test Eater', coach);
  const id = await logMeal(user);
  await refused(logMeal(user, { id }), '23505', 'the same meal again');
  await refused(logMeal(user, { id, meal_type: 'Dinner' }), '23505', 'its id for another meal');
  assert.equal((await rows('select count(*)::int as n from public.meal_logs where user_id = $1', [user]))[0].n, 1);
});

await test('limits', async () => {
  const user = await person('client', 'Test Eater', coach);
  const id = await logMeal(user);
  for (const [set, value] of [['calories', 20001], ['protein', -1], ['note', 'x'.repeat(501)], ['photo', photoOf(other)], ['items', json([typed()])], ['status', 'other'], ['status', 'eaten']]) await refused(correct(user, id, `${set} = $2`, [value]), '23514', `a correction of ${set}`);
  for (const body of ['', '   ', 'x'.repeat(1001)]) await refused(answer(id, user, { body }), '23514', 'the words of a reply');
  await refused(answer(id, user, { body: null }), '23514', 'neither a like nor words');
  await answer(id, user, { body: 'x'.repeat(1000) });
  // Numbers are kept to one decimal, and the times are the server's own, whatever was sent.
  await correct(user, id, 'calories = 500.26, protein = 20.04');
  const meal = await mealOf(id);
  assert.deepEqual([meal.calories, meal.protein], ['500.3', '20.0']);
  const forged = row(user, { meal_type: 'Dinner' });
  await as(user, () => q(`insert into public.meal_logs (${COLUMNS.join(', ')}, created_at, updated_at, photo_removed_at) values (${COLUMNS.map((_, i) => `$${i + 1}`).join(', ')}, 'infinity', 'infinity', now())`, values(forged)));
  const [times] = await rows(`select created_at <= now() and created_at > now() - interval '1 minute' as made, updated_at <= now() and updated_at > now() - interval '1 minute' as changed, photo_removed_at from public.meal_logs where id = $1`, [forged.id]);
  assert.deepEqual(times, { made: true, changed: true, photo_removed_at: null });
});

await test('times are kept', async () => {
  const user = await person('client', 'Test Eater', coach);
  const id = await logMeal(user);
  await answer(id, user);
  const stamps = async () => (await rows('select l.created_at as l1, l.updated_at as l2, r.created_at as r1, r.updated_at as r2 from public.meal_logs l join public.meal_replies r on r.meal_log_id = l.id where l.id = $1', [id]))[0];
  const before = await stamps();
  await correct(user, id, `note = 'x'`);
  await as(coach, () => q(`update public.meal_replies set body = 'x', updated_at = '2020-01-01' where meal_log_id = $1`, [id]));
  const after = await stamps();
  assert.deepEqual([+after.l1, +after.r1], [+before.l1, +before.r1]);
  assert.ok(after.l2 > before.l2 && after.r2 > before.r2);
});

// ---------------------------------------------------------------- who
await test('who may do what', async () => {
  await fresh();
  const [me, them] = [await person('client', 'Client One', coach), await person('client', 'Client Two', other)];
  const file = photoOf(me);
  await upload(me, file);
  const [log, unanswered] = [await logMeal(me, { photo: file }), await logMeal(me, { meal_type: 'Dinner' })];
  const theirLog = await logMeal(them);
  await answer(log, me);
  const people = { client: me, 'another client': them, 'their coach': coach, 'another coach': other, admin, anon: null };
  const table = {
    meal_logs: {
      read: ['client their-coach admin', () => ['select 1 from public.meal_logs where id = $1', [log]]],
      insert: ['client', () => [LOG, values(row(me, { meal_type: 'Breakfast' }))]],
      update: ['client', () => [`update public.meal_logs set note = 'Corrected' where id = $1`, [log]]],
      delete: ['client', () => ['delete from public.meal_logs where id = $1', [unanswered]]],
    },
    meal_replies: {
      read: ['client their-coach admin', () => ['select 1 from public.meal_replies where meal_log_id = $1', [log]]],
      insert: ['their-coach', (who) => ['insert into public.meal_replies (meal_log_id, client_id, coach_id, liked) values ($1, $2, $3, true)', [unanswered, me, who ?? coach]]],
      update: ['their-coach', () => [`update public.meal_replies set body = 'Edited' where meal_log_id = $1`, [log]]],
      delete: ['their-coach', () => ['delete from public.meal_replies where meal_log_id = $1', [log]]],
    },
    'the photos': {
      read: ['client their-coach admin', () => [`select 1 from storage.objects where bucket_id = 'meal_photos' and name = $1`, [file]]],
      insert: ['client', () => [`insert into storage.objects (bucket_id, name) values ('meal_photos', $1)`, [photoOf(me, 'dinner_1766912345679.jpg')]]],
      update: ['', () => [`update storage.objects set updated_at = now() where bucket_id = 'meal_photos' and name = $1`, [file]]],
      delete: ['client', () => [`delete from storage.objects where bucket_id = 'meal_photos' and name = $1`, [file]]],
    },
  };
  for (const [name, does] of Object.entries(table)) for (const [what, [who, sql]] of Object.entries(does)) for (const [person, user] of Object.entries(people)) {
    assert.equal(await reach(user, ...sql(user)), who.split(' ').includes(person.replaceAll(' ', '-')) ? 1 : 0, `${person}: ${what} ${name}`);
  }
  // A correction changes what was eaten, never whose meal it was, or which.
  for (const set of ['id = gen_random_uuid()', 'user_id = user_id', 'date = date - 1', `meal_type = 'Dinner'`, 'created_at = now()', 'updated_at = now()', 'photo_removed_at = now()']) assert.equal(await reach(me, `update public.meal_logs set ${set} where id = $1`, [log]), 0, `rewriting ${set}`);
  for (const column of ['status', 'planned', 'items', 'calories', 'protein', 'carbs', 'fats', 'photo', 'note']) assert.equal(await reach(me, `update public.meal_logs set ${column} = ${column} where id = $1`, [log]), 1, `correcting ${column}`);
  assert.equal(await reach(me, LOG, values(row(them, { meal_type: 'Dinner' }))), 0, 'a meal in somebody else\'s name');
  // A reply is the coach's own, for a meal of that client.
  const say = (...params) => reach(coach, ANSWER, params);
  assert.equal(await say(unanswered, me, other, true, 'x'), 0, 'in another coach\'s name');
  assert.equal(await say(theirLog, me, coach, true, 'x'), 0, 'under a meal of another client');
  assert.equal(await say(theirLog, them, coach, true, 'x'), 0, 'to a client who isn\'t theirs');
  assert.equal(await say(log, me, coach, true, 'Again'), 1, 'saving a reply again');
  assert.equal(await reach(coach, 'update public.meal_replies set coach_id = $1 where meal_log_id = $2', [other, log]), 0, 'passing it to another coach');
  assert.equal(await reach(admin, ANSWER, [unanswered, me, admin, true, null]), 0, 'an admin reads, and doesn\'t answer');
  // Photos go into the client's own folder, one level for each day, as "Delete my account" empties it.
  for (const name of [photoOf(them), `${me}/lunch_1.webp`, `${me}/${today}/more/lunch_1.webp`, `${me}/../${them}/lunch_1.webp`, `${me}/${today}/lunch_1.png`, `${me}/${today}/lunch.webp`, 'lunch_1.webp']) assert.equal(await reach(me, `insert into storage.objects (bucket_id, name) values ('meal_photos', $1)`, [name]), 0, name);
  for (const meal of ['breakfast', 'mid_morning_snack', 'evening_snack', 'extra']) assert.equal(await reach(me, `insert into storage.objects (bucket_id, name) values ('meal_photos', $1)`, [photoOf(me, `${meal}_1766912345678.jpg`)]), 1, meal);
  // As Storage replaces a file: an insert that becomes an update.
  await refused(as(me, () => q(`insert into storage.objects (bucket_id, name) values ('meal_photos', $1) on conflict (bucket_id, name) do update set updated_at = now()`, [file])), '42501', 'uploaded over');
  assert.equal(await reach(me, `update storage.objects set bucket_id = 'progress_photos' where name = $1`, [file]), 0, 'moved to the other bucket');
  // The other bucket is as it was.
  const front = `${me}/${today}/front_1.jpg`;
  await upload(me, front, 'progress_photos');
  assert.deepEqual([await reach(coach, 'select 1 from storage.objects where name = $1', [front]), await reach(other, 'select 1 from storage.objects where name = $1', [front])], [1, 0]);
});

await test('nobody calls the functions they aren\'t for', async () => {
  const found = await rows(`select p.proname as name, p.prorettype = 'trigger'::regtype as is_trigger, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as signed_in
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ 'meal_(planned|items)_ok|recent_meals|meal_photos|meal_log|meal_reply|coach_meal' order by 1`);
  const open = ['meal_items_ok', 'meal_planned_ok', 'recent_meals'];
  assert.deepEqual(found.filter((each) => !each.is_trigger).map((each) => each.name), ['meal_items_ok', 'meal_photos_to_remove', 'meal_planned_ok', 'recent_meals']);
  assert.ok(found.filter((each) => each.is_trigger).length >= 3);
  for (const { name, anon, signed_in } of found) assert.deepEqual([anon, signed_in], [false, open.includes(name)], name);
});

await test('another coach', async () => {
  await fresh();
  const user = await person('client', 'Client One', coach);
  const file = photoOf(user);
  await upload(user, file);
  const log = await logMeal(user, { photo: file });
  await answer(log, user, { liked: true, body: 'From the first coach' });
  await q('update public.users set coach_id = $1 where id = $2', [other, user]);
  const sees = (who) => as(who, async () => [
    (await q('select 1 from public.meal_logs where user_id = $1', [user])).rowCount, (await q('select 1 from storage.objects where name = $1', [file])).rowCount,
    (await rows('select body from public.meal_replies where client_id = $1', [user])).map((each) => each.body).join(),
    (await q('select * from public.recent_meals($1, $2)', [[user], day(-14)])).rowCount]);
  assert.deepEqual(await sees(other), [1, 1, 'From the first coach', 1]);
  assert.deepEqual(await sees(coach), [0, 0, '', 0]);
  assert.equal(await reach(coach, 'delete from public.meal_replies where meal_log_id = $1', [log]), 0);
  // The new coach goes on from there, in their own name.
  await answer(log, user, { body: 'From the second', by: other });
  assert.deepEqual(await rows('select coach_id, body from public.meal_replies where meal_log_id = $1', [log]), [{ coach_id: other, body: 'From the second' }]);
});

await test('taken back', async () => {
  const user = await person('client', 'Client One', coach);
  const [free, answered] = [await logMeal(user), await logMeal(user, { meal_type: 'Dinner' })];
  await answer(answered, user);
  const remove = (id) => as(user, async () => (await q('delete from public.meal_logs where id = $1', [id])).rowCount);
  assert.deepEqual([await remove(free), await remove(answered)], [1, 0]);
  assert.equal((await rows('select body from public.meal_replies where meal_log_id = $1', [answered]))[0].body, 'Well done');
  await as(coach, () => q('delete from public.meal_replies where meal_log_id = $1', [answered]));
  assert.equal(await remove(answered), 1, 'once the coach took the reply away');
});

// ---------------------------------------------------------------- what follows from a meal
await test('alerts', async () => {
  await fresh();
  const user = await person('client', 'Mira Test', coach);
  const forDay = (of, who = user, name = 'Mira Test') => ({ kind: 'meals_logged', title: `${name} logged meals`, body: '', data: { client_id: who, url: `/clients/${who}/nutrition?day=${of}` }, dedupe_key: `meals:${who}:${of}` });
  const plain = await logMeal(user, { meal_type: 'Breakfast' });
  await logMeal(user, { ...SKIPPED, meal_type: 'Evening Snack' });
  await logMeal(user, { meal_type: 'Mid Morning Snack', note: '  ' });
  assert.deepEqual(await alerts(coach), [], 'as planned, skipped and a blank note say nothing');
  for (const [i, meal_type] of ['Lunch', 'Dinner', 'Extra'].entries()) await logMeal(user, { ...OTHER, meal_type, photo: photoOf(user, `lunch_${i}.webp`) });
  assert.deepEqual(await alerts(coach), [forDay(today)], 'three photos, one alert');
  await correct(user, plain, `note = 'Two rotis'`);
  assert.equal((await alerts(coach)).length, 1);
  // Another day is another alert: something else, a note, and a note that comes later.
  await logMeal(user, { ...OTHER, items: [typed()], date: day(-1) });
  const later = await logMeal(user, { date: day(-2) });
  assert.equal((await alerts(coach)).length, 2);
  await correct(user, later, `note = 'Only half of it'`);
  assert.deepEqual((await alerts(coach)).slice(1), [forDay(day(-1)), forDay(day(-2))]);
  // Old news is none. A client east of Greenwich is a day ahead when they have breakfast early.
  await logMeal(user, { ...OTHER, items: [typed()], date: day(-3) });
  await logMeal(user, { ...OTHER, items: [typed()], date: day(-7) });
  assert.equal((await alerts(coach)).length, 3, 'a meal of last week');
  await logMeal(user, { ...OTHER, items: [typed()], date: day(1) });
  assert.deepEqual((await alerts(coach)).at(-1), forDay(day(1)));
  // Without a name, and without a coach.
  const unnamed = await person('client', ' ', coach);
  await logMeal(unnamed, { note: 'x' });
  assert.deepEqual((await alerts(coach)).at(-1), forDay(today, unnamed, 'A client'));
  const alone = await person('client', 'Alone');
  const count = async () => (await rows('select count(*)::int as n from public.notifications'))[0].n;
  const before = await count();
  await logMeal(alone, { note: 'x' });
  assert.equal(await count(), before);

  // The client hears of words, once, and never of a like.
  const reply = (id, meal, of = today) => ({ kind: 'meal_reply', title: `Your coach replied about ${meal}`, body: '', data: { url: '/nutrition', day: of, meal_log_id: id }, dedupe_key: `meal-reply:${id}` });
  await answer(plain, user, { liked: true, body: null });
  assert.deepEqual(await alerts(user), [], 'a like says nothing');
  await answer(plain, user, { liked: true, body: 'Good choice' });
  assert.deepEqual(await alerts(user), [reply(plain, 'your breakfast')], 'words added to a like');
  await answer(plain, user, { liked: false, body: 'Good choice!' });
  await answer(plain, user, { liked: true, body: null });
  await answer(plain, user, { liked: true, body: 'Again' });
  assert.equal((await alerts(user)).length, 1, 'an edit, and words that come back, are no news');
  const names = { 'Mid Morning Snack': 'your mid-morning snack', Lunch: 'your lunch', 'Evening Snack': 'your evening snack', Dinner: 'your dinner', Extra: 'a meal' };
  for (const [meal_type, meal] of Object.entries(names)) {
    const [{ id }] = await rows('select id from public.meal_logs where user_id = $1 and date = $2 and meal_type = $3', [user, today, meal_type]);
    await answer(id, user);
    assert.deepEqual((await alerts(user)).at(-1), reply(id, meal));
  }
});

// ---------------------------------------------------------------- the statements of the dashboard (useAnswerMeal)
await test('a like and words, each on its own', async () => {
  const user = await person('client', 'Test Eater', coach);
  const other = await person('coach');
  const log = await logMeal(user, { note: 'x' });
  const put = (column, value, by = coach) => as(by, () => q(`insert into public.meal_replies (meal_log_id, client_id, coach_id, ${column}) values ($1, $2, $3, $4)
    on conflict (meal_log_id) do update set meal_log_id = excluded.meal_log_id, client_id = excluded.client_id, coach_id = excluded.coach_id, ${column} = excluded.${column} returning *`, [log, user, by, value]));
  /** The row goes when this is all there is; otherwise only this part of it. How many rows each of the two changed. */
  const takeAway = (column, by = coach) => as(by, async () => {
    const gone = (await q(`delete from public.meal_replies where meal_log_id = $1 and ${column === 'liked' ? 'body is null' : 'liked is false'} returning meal_log_id`, [log])).rowCount;
    if (gone) return [gone, 0];
    return [0, (await q(`update public.meal_replies set ${column} = $2, coach_id = $3 where meal_log_id = $1 returning *`, [log, column === 'liked' ? false : null, by])).rowCount];
  });
  const now = async () => (await rows('select liked, body from public.meal_replies where meal_log_id = $1', [log]))[0];

  await put('liked', true);
  assert.deepEqual(await now(), { liked: true, body: null });
  await put('body', 'Good choice');
  assert.deepEqual(await now(), { liked: true, body: 'Good choice' }, 'words keep the like');
  assert.deepEqual(await takeAway('body'), [0, 1]);
  assert.deepEqual(await now(), { liked: true, body: null }, 'the like stays');
  assert.deepEqual(await takeAway('liked'), [1, 0]);
  assert.equal(await now(), undefined, 'the row goes with the last');
  await put('body', 'Good choice');
  await put('liked', true);
  assert.deepEqual(await now(), { liked: true, body: 'Good choice' }, 'a like keeps the words');
  assert.deepEqual(await takeAway('liked'), [0, 1]);
  assert.deepEqual(await now(), { liked: false, body: 'Good choice' });
  assert.deepEqual(await takeAway('body', other), [0, 0], 'another coach changes nothing, and is not told why');
  assert.deepEqual(await takeAway('body'), [1, 0]);
  assert.deepEqual(await takeAway('body'), [0, 0], 'nothing was there');
});

await test('recent_meals', async () => {
  await fresh();
  const [one, two, quiet, theirs] = [await person('client', 'One', coach), await person('client', 'Two', coach), await person('client', 'Quiet', coach), await person('client', 'Theirs', other)];
  for (const offset of [-1, -3]) for (const meal_type of ['Lunch', 'Dinner']) await logMeal(one, { meal_type, date: day(offset) });
  await logMeal(two, { ...SKIPPED, date: day(-14) });
  await logMeal(quiet, { date: day(-15) });
  await logMeal(theirs);
  const ask = (who, since = day(-14), clients = [one, two, quiet, theirs]) => as(who, () => rows('select user_id, date from public.recent_meals($1, $2) order by date desc', [clients, since]));
  assert.deepEqual(await ask(coach), [{ user_id: one, date: day(-1) }, { user_id: two, date: day(-14) }]);
  assert.deepEqual(await ask(other), [{ user_id: theirs, date: today }]);
  assert.deepEqual((await ask(admin)).length, 3);
  assert.deepEqual(await ask(admin, day(-14), [two]), [{ user_id: two, date: day(-14) }]);
  assert.deepEqual(await ask(admin, day(-14), []), []);
  await refused(ask(null), '42501', 'somebody who isn\'t signed in');
});

// ---------------------------------------------------------------- the photos
await test('a deleted photo', async () => {
  await fresh();
  const user = await person('client', 'Client One', coach);
  const names = Object.fromEntries(['old', 'edge', 'shared', 'forgotten', 'justNow', 'twoDays'].map((key, i) => [key, photoOf(user, `lunch_${i}.webp`, key === 'old' ? day(-61) : day(-60))]));
  for (const name of Object.values(names)) await upload(user, name);
  await upload(user, `${user}/${day(-90)}/front_1.jpg`, 'progress_photos');
  const age = (name, interval) => q(`update storage.objects set created_at = now() - $2::interval where name = $1`, [name, interval]);
  await age(names.old, '61 days'); await age(names.edge, '60 days'); await age(names.shared, '61 days'); await age(names.forgotten, '3 days'); await age(names.twoDays, '47 hours');
  await age(`${user}/${day(-90)}/front_1.jpg`, '90 days');
  const old = await logMeal(user, { photo: names.old, date: day(-61) });
  const edge = await logMeal(user, { photo: names.edge, date: day(-60) });
  await logMeal(user, { photo: names.shared, date: day(-70) });
  await logMeal(user, { photo: names.shared, date: day(-5) });
  const due = (limit = 500) => as('service', async () => (await rows('select name from public.meal_photos_to_remove($1)', [limit])).map((each) => each.name));
  assert.deepEqual(await due(), [names.old, names.forgotten], 'the oldest first; not one that a newer meal has too');
  assert.deepEqual(await due(1), [names.old]);
  for (const who of [user, coach, admin, null]) await refused(as(who, () => q('select * from public.meal_photos_to_remove(500)')), '42501', 'anybody but the server');

  // What the server function does then: the files are gone, and it says so on their meals. The meals still read.
  await as('service', async () => {
    await q('delete from storage.objects where name = any($1)', [await rows('select name from public.meal_photos_to_remove(500)').then((found) => found.map((each) => each.name))]);
    assert.equal((await q('update public.meal_logs set photo_removed_at = now() where photo = any($1)', [[names.old, names.forgotten]])).rowCount, 1);
  });
  assert.deepEqual(await due(), []);
  const kept = await mealOf(old);
  assert.deepEqual([kept.photo, kept.calories, kept.planned.calories, kept.photo_removed_at !== null], [names.old, '500.0', 500, true]);
  assert.equal((await mealOf(edge)).photo_removed_at, null);
  assert.equal(await reach(user, 'update public.meal_logs set photo_removed_at = null where id = $1', [old]), 0);
  await correct(user, old, `note = 'x'`);
  assert.ok((await mealOf(old)).photo_removed_at, 'a note doesn\'t bring it back');
  await correct(user, old, 'photo = $2', [photoOf(user, 'lunch_99.webp')]);
  assert.equal((await mealOf(old)).photo_removed_at, null, 'another photo is there');
});

await test('the bucket', async () => {
  const [bucket] = await rows(`select public, file_size_limit::int as most, allowed_mime_types as types from storage.buckets where id = 'meal_photos'`);
  assert.deepEqual(bucket, { public: false, most: 1048576, types: ['image/jpeg', 'image/webp'] });
});

await test('deleting the client, and deleting the coach', async () => {
  const count = async (user) => (await rows('select (select count(*)::int from public.meal_logs where user_id = $1) as logs, (select count(*)::int from public.meal_replies where client_id = $1) as replies', [user]))[0];
  const leaving = await person('coach', 'Coach Three');
  const [gone, stays] = [await person('client', 'Gone', coach), await person('client', 'Stays', leaving)];
  const theirs = await logMeal(gone);
  await answer(theirs, gone);
  await q('delete from public.users where id = $1', [gone]);
  assert.deepEqual(await count(gone), { logs: 0, replies: 0 });
  const log = await logMeal(stays);
  await answer(log, stays, { liked: true, by: leaving });
  const heard = (await alerts(stays)).length;
  await q('delete from public.users where id = $1', [leaving]);
  assert.deepEqual(await rows('select coach_id, liked, body from public.meal_replies where meal_log_id = $1', [log]), [{ coach_id: null, liked: true, body: 'Well done' }]);
  assert.equal((await alerts(stays)).length, heard);
});

// ---------------------------------------------------------------- the file itself, and docs/review/2026-12-28-migration-24-meal-logs-runbook.md
const boxes = Object.fromEntries([...runbook.matchAll(/<!-- run: ([\w-]+) -->\s*```sql\n([\s\S]*?)```/g)].map((m) => [m[1], m[2]]));
/** Runs a box or a file as the SQL editor does and gives the rows of its last statement. */
const box = async (sql) => { assert.ok(sql, 'the box is there'); const out = await db.query(sql); return (Array.isArray(out) ? out.at(-1) : out).rows; };
const inOne = async (sql) => { await q('begin'); try { await db.query(sql); await q('commit'); } catch (error) { await q('rollback'); throw error; } };
const EXPECTED = {
  tables: [{ table: 'meal_logs', row_security: true }, { table: 'meal_replies', row_security: true }],
  policies: [
    ['meal_logs', 'DELETE', 'delete: owner, without a reply'], ['meal_logs', 'INSERT', 'insert: owner'], ['meal_logs', 'SELECT', 'read: owner, coach, admin'], ['meal_logs', 'UPDATE', 'update: owner'],
    ['meal_replies', 'DELETE', 'delete: coach'], ['meal_replies', 'INSERT', 'insert: coach, as themselves'], ['meal_replies', 'SELECT', 'read: owner, coach, admin'], ['meal_replies', 'UPDATE', 'update: coach, as themselves'],
    ['objects', 'DELETE', 'Meal photos: owner deletes own files'], ['objects', 'INSERT', 'Meal photos: owner uploads to own folder'], ['objects', 'SELECT', 'Meal photos: owner, coach, admin read'],
  ].map(([table, does, rule]) => ({ table, does, rule })),
  triggers: [['meal_logs', 'meal_logs_guard'], ['meal_logs', 'notify_coach_meal'], ['meal_replies', 'meal_replies_touch'], ['meal_replies', 'notify_client_meal_reply']]
    .map(([table, trigger]) => ({ table, trigger, is_on: true, closed_to_the_apps: true })),
  'the-rest': [{ closed_to_strangers: true, cleaning_only_by_the_server: true, cleaning_sees_the_files: true, bucket_is_private: true, bucket_limits: true, files_have_row_security: true }],
};
const checks = async () => { for (const [name, expected] of Object.entries(EXPECTED)) assert.deepEqual(await box(boxes[name]), expected, name); };
const everything = async (schema = 'public') => (await rows(`select (select jsonb_agg(l order by id) from ${schema}.meal_logs l) as logs, (select jsonb_agg(r order by meal_log_id) from ${schema}.meal_replies r) as replies`))[0];
const others = async () => (await rows(`select (select count(*)::int from public.users) as users, (select count(*)::int from public.notifications) as notifications, (select jsonb_agg(o order by name) from storage.objects o) as files, (select jsonb_agg(b order by id) from storage.buckets b) as buckets,
  (select count(*)::int from pg_policies where schemaname = 'storage' and policyname like 'Progress photos%') as photo_rules, (select jsonb_agg(jobname) from cron.job where jobname = 'housekeeping') as jobs`))[0];

await test('a second run is harmless', async () => {
  await fresh();
  const user = await person('client', 'Client One', coach);
  await upload(user, photoOf(user));
  await answer(await logMeal(user, { photo: photoOf(user) }), user, { liked: true });
  const before = [await everything(), await others()];
  await inOne(migration);
  assert.deepEqual([await everything(), await others()], before);
  await checks();
  const n = (await alerts(coach)).length;
  await logMeal(user, { date: day(-1), note: 'x' });
  assert.equal((await alerts(coach)).length, n + 1, 'still one alert');
});

await test('the rollback, twice, and what was logged can be put back', async () => {
  const [before, rest] = [await everything(), await others()];
  assert.ok(before.logs.length > 0 && before.replies.length > 0);
  await box(boxes.schedule);
  for (let time = 0; time < 2; time += 1) {
    assert.ok(rollbackFile, 'the rollback is there');
    await inOne(rollbackFile);
    assert.deepEqual(await box(boxes['is-off']), [{ removed: true }]);
  }
  assert.deepEqual(await rows(`select proname from pg_proc where pronamespace = 'public'::regnamespace and proname ~ 'meal_(planned|items)_ok|recent_meals|meal_photos|meal_log|meal_repl|coach_meal'`), []);
  assert.deepEqual(await others(), rest, 'files, alerts, the other bucket and the other jobs stay');
  assert.deepEqual(await rows('select jobname from cron.job'), [{ jobname: 'housekeeping' }]);
  for (const user of [coach, admin]) assert.equal(await reach(user, `select 1 from storage.objects where bucket_id = 'meal_photos'`), 0, 'nobody sees the photos meanwhile');
  assert.deepEqual(await everything('rollback_24'), before, 'a private copy');
  for (const role of ['authenticated', 'anon']) assert.equal((await rows(`select has_schema_privilege($1, 'rollback_24', 'usage') as may`, [role]))[0].may, false, role);
  // Applied again: the lines of the rollback's head put it all back, with their times, and tell nobody.
  await inOne(migration);
  const restore = rollbackFile.split('-- RESTORE').at(1).split('-- (end of restore)')[0].split('\n').slice(1).map((line) => line.replace(/^-- ?/, '')).join('\n');
  await inOne(restore);
  assert.deepEqual(await everything(), before);
  assert.deepEqual(await others(), rest);
  await checks();
  // Nothing was logged: nothing is kept either.
  await q('drop schema rollback_24 cascade');
  await fresh();
  await inOne(rollbackFile);
  assert.equal((await rows(`select to_regnamespace('rollback_24') is null as gone`))[0].gone, true);
});

await test('the runbook: every query of it, in order', async () => {
  assert.deepEqual(Object.keys(boxes), ['look', 'tables', 'policies', 'triggers', 'the-rest', 'schedule', 'is-scheduled', 'last-nights', 'is-off']);
  assert.deepEqual(await box(boxes.look), [{ already_there: false, needs_are_met: true }]);
  await inOne(migration);
  assert.deepEqual(await box(boxes.look), [{ already_there: true, needs_are_met: true }]);
  await checks();
  // The cleaning: scheduled once, also when the query is run twice, and it asks the project's own function.
  for (let time = 0; time < 2; time += 1) await box(boxes.schedule);
  assert.deepEqual(await box(boxes['is-scheduled']), [{ schedule: '45 3 * * *', asks_this_project: false }], 'the placeholder is still in it');
  await box(boxes.schedule.replaceAll('YOUR-PROJECT', 'abcdefghijklmnopqrst'));
  assert.deepEqual(await box(boxes['is-scheduled']), [{ schedule: '45 3 * * *', asks_this_project: true }]);
  const [{ command }] = await rows(`select command from cron.job where jobname = 'clean-meal-photos'`);
  await q(command);
  assert.deepEqual(await rows('select url, body, headers from net.sent'), [{ url: 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/clean-meal-photos', body: {}, headers: { 'Content-Type': 'application/json' } }]);
  // How it went: files that should be gone by now.
  const user = await person('client', 'Client One', coach);
  await upload(user, photoOf(user, 'lunch_1.webp', day(-63)));
  await logMeal(user, { photo: photoOf(user, 'lunch_1.webp', day(-63)), date: day(-63) });
  assert.deepEqual(await box(boxes['last-nights']), [{ photos_that_should_be_gone: 1 }]);
  await q('delete from storage.objects');
  assert.deepEqual(await box(boxes['last-nights']), [{ photos_that_should_be_gone: 0 }]);
  // The checks notice what is wrong.
  await q('alter table public.meal_logs disable row level security');
  await q('alter table public.meal_logs disable trigger notify_coach_meal');
  await q('grant select on public.meal_replies to anon');
  await q('grant execute on function public.meal_photos_to_remove(integer) to authenticated');
  await q(`update storage.buckets set public = true, file_size_limit = null where id = 'meal_photos'`);
  assert.equal((await box(boxes.tables))[0].row_security, false);
  assert.equal((await box(boxes.triggers))[1].is_on, false);
  assert.deepEqual(await box(boxes['the-rest']), [{ closed_to_strangers: false, cleaning_only_by_the_server: false, cleaning_sees_the_files: true, bucket_is_private: false, bucket_limits: false, files_have_row_security: true }]);
  await inOne(rollbackFile);
  assert.deepEqual(await box(boxes['is-off']), [{ removed: true }]);
});

await db.end();
if (failed > 0) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
