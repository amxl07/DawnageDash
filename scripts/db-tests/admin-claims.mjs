// Migration 21 (an admin's claim for a coach is written down), on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/admin-claims.mjs
// Every write is what the dashboard sends (useClaimClient, useClientChanges), with that person's own permissions and the live rules.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const root = path.resolve(import.meta.dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const url = process.env.LOCAL_DATABASE_URL;
if (!url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error('LOCAL_DATABASE_URL must point at a throwaway local database (use with-local-pg.sh).');
  process.exit(2);
}
const migration = read('sqlmigrationfiles/2026-12-26_21_admin_claims_history.sql');
const rollback = read('sqlmigrationfiles/rollback/2026-12-26_21_admin_claims_history.rollback.sql');
const db = new pg.Client({ connectionString: url });
await db.connect();
const q = (sql, params) => db.query(sql, params);

let failed = 0;
async function test(name, work) {
  try { await work(); console.log(`ok - ${name}`); } catch (error) {
    failed += 1;
    console.log(`not ok - ${name}\n  ${String(error.stack).split('\n').slice(0, 8).join('\n  ')}`);
  }
}

// ---------------------------------------------------------------- what the stub lacks, as live
await q(read('scripts/db-tests/local-supabase-stub.sql'));
await q(`alter table public.users add column package_type text, add column package_duration integer, add column package_start_date date,
  add column training_note text, add column nutrition_note text, add column cardio_note text, add column steps_note text,
  add column supplements_note text, add column supplements_data jsonb, add column active_workout_plan text`);
await q(read('sqlmigrationfiles/create_coach_client_history.sql'));
/** The statements of a migration that match, as the file has them. */
const parts = (file, pattern, count) => { const found = read(file).match(pattern) ?? []; assert.equal(found.length, count, `${file} has ${pattern}`); return found.join('\n'); };
await q(`drop policy "Coaches can view own history" on public.coach_client_history; drop policy "Coaches can insert own history" on public.coach_client_history;
  drop policy "Admins can view all history" on public.coach_client_history;`);
await q(parts('sqlmigrationfiles/2026-11-29_15_consolidate_policies.sql', /^create policy "[^"]+" on public\.coach_client_history[\s\S]*?;$/gm, 2));
await q(parts('sqlmigrationfiles/2026-11-29_14_drop_users_coach_note.sql', /^create or replace function public\.guard_users_privileged_columns\(\)[\s\S]*?^\$function\$;$/gm, 1));
await q(parts('sqlmigrationfiles/2026-11-22_01_block_role_escalation.sql', /^create trigger guard_users_privileged_columns[\s\S]*?;$/gm, 1));

// ---------------------------------------------------------------- people, and what the dashboard sends
const [coach, other, admin] = [randomUUID(), randomUUID(), randomUUID()];
await q(`insert into public.users (id, role) values ($1, 'coach'), ($2, 'coach'), ($3, 'admin')`, [coach, other, admin]);
const client = async (by = null) => {
  const id = randomUUID();
  await q(`insert into public.users (id, role, coach_id) values ($1, 'client', $2)`, [id, by]);
  return id;
};
// Outside a transaction nobody is signed in. Without this the setting would be empty text there, which the stub can't read.
await q(`select set_config('request.jwt.claims', '{}', false)`);
/** Work of a signed-in person (null: nobody), with their permissions. Kept, as each request of the dashboard is. */
async function as(user, work) {
  await q('begin');
  try {
    await q(`set local role ${user ? 'authenticated' : 'anon'}`);
    await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(user ? { sub: user, role: 'authenticated' } : { role: 'anon' })]);
    const out = await work();
    await q('commit');
    return out;
  } catch (error) { await q('rollback'); throw error; }
}
const claim = (who, forCoach, id) => as(who, async () => (await q(`update public.users set coach_id = $1, package_type = 'standard', package_duration = 3
  where id = $2 and coach_id is null`, [forCoach, id])).rowCount);
const release = (who, fromCoach, id) => as(who, async () => (await q('update public.users set coach_id = null where id = $1 and coach_id = $2', [id, fromCoach])).rowCount);
const writeDown = (who, forCoach, id, event = 'assigned') => as(who, async () => (await q(`insert into public.coach_client_history
  (coach_id, client_id, event_type, package_type, package_duration) values ($1, $2, $3, 'standard', 3)`, [forCoach, id, event])).rowCount);
const history = async (id) => (await q(`select coach_id, event_type, created_at > now() - interval '1 minute' as now from public.coach_client_history where client_id = $1 order by created_at`, [id])).rows;
const REFUSED = { code: '42501' };
const rule = async () => (await q(`select policyname, permissive, roles::text, with_check from pg_policies where tablename = 'coach_client_history' and cmd = 'INSERT'`)).rows;
const before = await rule();

await test('before the migration: an admin claims a client for a coach, and the day of the claim is refused', async () => {
  const id = await client();
  assert.equal(await claim(admin, coach, id), 1);
  await assert.rejects(writeDown(admin, coach, id), REFUSED);
  assert.deepEqual(await history(id), []);
});

await q('begin'); await q(migration); await q('commit');

await test('an admin claims a client for a coach: the claim and its day are both saved', async () => {
  const id = await client();
  assert.equal(await claim(admin, coach, id), 1);
  assert.equal(await writeDown(admin, coach, id), 1);
  assert.deepEqual(await history(id), [{ coach_id: coach, event_type: 'assigned', now: true }]);
});
await test('an admin takes a client off a coach’s list: that is written down too', async () => {
  const id = await client(coach);
  assert.equal(await release(admin, coach, id), 1);
  assert.equal(await writeDown(admin, coach, id, 'unassigned'), 1);
  assert.deepEqual(await history(id), [{ coach_id: coach, event_type: 'unassigned', now: true }]);
});
await test('a coach claims for themselves, as before', async () => {
  const id = await client();
  assert.equal(await claim(coach, coach, id), 1);
  assert.equal(await writeDown(coach, coach, id), 1);
  assert.deepEqual(await history(id), [{ coach_id: coach, event_type: 'assigned', now: true }]);
});
await test('nobody else writes for a coach: not another coach, not a client, not someone who isn’t signed in', async () => {
  const id = await client(coach);
  for (const who of [other, id, null]) await assert.rejects(writeDown(who, coach, id), REFUSED);
  assert.deepEqual(await history(id), []);
});
await test('who reads the history hasn’t changed, and nobody edits or deletes it, an admin neither', async () => {
  const id = await client(coach);
  await writeDown(admin, coach, id);
  const seen = (who) => as(who, async () => (await q('select 1 from public.coach_client_history where client_id = $1', [id])).rowCount);
  assert.deepEqual([await seen(coach), await seen(admin), await seen(other), await seen(id)], [1, 1, 0, 0]);
  for (const who of [admin, coach, id]) {
    assert.equal(await as(who, async () => (await q(`update public.coach_client_history set event_type = 'x' where client_id = $1`, [id])).rowCount), 0);
    assert.equal(await as(who, async () => (await q('delete from public.coach_client_history where client_id = $1', [id])).rowCount), 0);
  }
  assert.equal((await history(id)).length, 1);
});
await test('a second run changes nothing, and there is one rule for new rows', async () => {
  const now = await rule();
  assert.equal(now.length, 1);
  await q('begin'); await q(migration); await q('commit');
  assert.deepEqual(await rule(), now);
});
await test('the way back brings the old rule back, also when it runs twice, and what was written down stays', async () => {
  const id = await client(coach);
  await writeDown(admin, coach, id);
  for (let i = 0; i < 2; i += 1) { await q('begin'); await q(rollback); await q('commit'); }
  assert.deepEqual(await rule(), before);
  await assert.rejects(writeDown(admin, coach, id), REFUSED);
  assert.equal(await writeDown(coach, coach, id), 1);
  assert.equal((await history(id)).length, 2);
});

await test('the runbook: every query of it, in order', async () => {
  const runbook = read('docs/review/2026-12-26-migration-21-runbook.md');
  const boxes = Object.fromEntries([...runbook.matchAll(/<!-- run: ([\w-]+) -->\s*```sql\n([\s\S]*?)```/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(boxes), ['rule-before', 'rule-after', 'older', 'rule-back']);
  /** Runs a box or a file as the SQL editor does and gives the rows of its last statement. */
  const run = async (sql) => { const out = await db.query(sql); return (Array.isArray(out) ? out.at(-1) : out).rows; };
  assert.deepEqual(await run(boxes['rule-before']), [{ rule: 'insert: as yourself', admins_can: false }]);
  await run(migration);
  assert.deepEqual(await run(boxes['rule-after']), [{ rule: 'insert: as yourself, admin', admins_can: true }]);

  // Whom older claims and removals left out: only these three, not the people for whom the last row says what is so.
  await q(`delete from public.users where role = 'client'`);
  const [fine, neverWritten, gone, moved, back] = [await client(coach), await client(coach), await client(), await client(coach), await client(coach)];
  await client();                                        // nobody's, and never was
  const event = (who, id, type, days) => q(`insert into public.coach_client_history (coach_id, client_id, event_type, created_at) values ($1, $2, $3, now() - make_interval(days => $4))`, [who, id, type, days]);
  await event(coach, fine, 'assigned', 9);
  await event(coach, gone, 'assigned', 9);               // an admin took them off the list
  await event(other, moved, 'assigned', 9); await event(other, moved, 'unassigned', 5);   // then an admin claimed them for this coach
  await event(coach, back, 'assigned', 9); await event(coach, back, 'unassigned', 5); await event(coach, back, 'assigned', 2);
  assert.deepEqual(await run(boxes.older), [{ claim_missing: '2', of_those_without_a_start_date: '2', removal_missing: '1' }]);
  await q(`update public.users set package_start_date = '2026-12-01' where id = $1`, [neverWritten]);
  assert.deepEqual(await run(boxes.older), [{ claim_missing: '2', of_those_without_a_start_date: '1', removal_missing: '1' }]);

  await run(rollback);
  assert.deepEqual(await run(boxes['rule-back']), [{ rule: 'insert: as yourself', admins_can: false }]);
});

await db.end();
if (failed > 0) { console.log(`${failed} failed`); process.exitCode = 1; } else console.log('all passed');
