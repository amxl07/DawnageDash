// Migration 20 (a first workout starts the program), on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/first-workout-start.mjs
// Every workout is saved as the apps save it: by the client or their coach, with their own permissions and the live guard on users.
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
const migration = read('sqlmigrationfiles/2026-12-26_20_first_workout_starts_program.sql');
const rollback = read('sqlmigrationfiles/rollback/2026-12-26_20_first_workout_starts_program.rollback.sql');
pg.types.setTypeParser(1082, (day) => day);   // a date as its text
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
await q(`create table public.coach_client_history (
  id uuid primary key default gen_random_uuid(), coach_id uuid not null references public.users (id) on delete cascade,
  client_id uuid not null references public.users (id) on delete cascade, event_type varchar(20) not null, package_type text,
  package_duration integer, reason text, created_at timestamptz default now())`);
await q('alter table public.coach_client_history enable row level security');
/** One statement of a migration, as the file has it. */
const part = (file, pattern) => { const found = read(file).match(pattern); assert.ok(found, `${file} has ${pattern}`); return found[0]; };
await q(part('sqlmigrationfiles/2026-11-29_14_drop_users_coach_note.sql', /^create or replace function public\.guard_users_privileged_columns\(\)[\s\S]*?^\$function\$;$/m));
await q(part('sqlmigrationfiles/2026-11-22_01_block_role_escalation.sql', /^create trigger guard_users_privileged_columns[\s\S]*?;$/m));

// ---------------------------------------------------------------- people, days and workouts
const today = (await q(`select (now() at time zone 'UTC')::date as day`)).rows[0].day;
const day = (offset) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 864e5).toISOString().slice(0, 10);
const [coach, other] = [randomUUID(), randomUUID()];
await q(`insert into public.users (id, role) values ($1, 'coach'), ($2, 'coach')`, [coach, other]);
/** A client; `assigned`: the days on which a coach took them on. */
async function client({ role = 'client', by = coach, months = 3, start = null, assigned = [[coach, -30]] } = {}) {
  const id = randomUUID();
  await q('insert into public.users (id, role, coach_id, package_duration, package_start_date) values ($1, $2, $3, $4, $5)', [id, role, by, months, start]);
  for (const [who, offset, event = 'assigned'] of assigned) {
    await q('insert into public.coach_client_history (coach_id, client_id, event_type, created_at) values ($1, $2, $3, $4)', [who, id, event, `${day(offset)}T12:00:00Z`]);
  }
  return id;
}
// Outside a transaction nobody is signed in. Without this the setting would be empty text there, which the stub can't read.
await q(`select set_config('request.jwt.claims', '{}', false)`);
/** Work of a signed-in person, with their permissions. */
async function as(user, work) {
  await q('begin');
  try {
    await q('set local role authenticated');
    await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: user, role: 'authenticated' })]);
    const out = await work();
    await q('commit');
    return out;
  } catch (error) { await q('rollback'); throw error; }
}
let saved = 0;
/** Saves a workout as this person and gives its id. A workout must never be refused. */
async function workout(user, offset, by = user) {
  const id = randomUUID();
  await as(by, () => q(`insert into public.workout_logs (id, user_id, date, title) values ($1, $2, $3, 'Workout')`, [id, user, day(offset)]));
  assert.equal((await q('select count(*)::int as n from public.workout_logs where id = $1', [id])).rows[0].n, 1, 'the workout is saved');
  saved += 1;
  return id;
}
const start = async (user) => (await q('select package_start_date from public.users where id = $1', [user])).rows[0].package_start_date;

await db.query(migration);

// ---------------------------------------------------------------- the rule
await test('a first workout starts the program', async () => {
  const user = await client();
  await workout(user, 0);
  assert.equal(await start(user), day(0));
});
await test('a workout saved late counts from its own day', async () => {
  const user = await client();
  await workout(user, -3);
  assert.equal(await start(user), day(-3));
});
await test('an old workout starts it no earlier than the coach', async () => {
  const user = await client({ assigned: [[coach, -2]] });
  await workout(user, -20);
  assert.equal(await start(user), day(-3));
  // Taken on twice by the same coach: the latest time counts, and an "unassigned" row never does.
  const again = await client({ assigned: [[coach, -60], [coach, -40, 'unassigned'], [coach, -10], [coach, -1, 'unassigned']] });
  await workout(again, -50);
  assert.equal(await start(again), day(-11));
});
await test('only the current coach counts', async () => {
  const user = await client({ assigned: [[coach, -30], [other, -1]] });
  await workout(user, -10);
  assert.equal(await start(user), day(-10));
});
await test('a claim without a history row', async () => {
  const user = await client({ assigned: [] });
  await workout(user, -20);
  assert.equal(await start(user), day(-20));
});
await test('a workout dated ahead', async () => {
  const user = await client();
  await workout(user, 7);
  assert.equal(await start(user), day(1));
});
await test('a start date is never changed', async () => {
  for (const date of [day(-90), day(5)]) {
    const user = await client({ start: date });
    await workout(user, 0);
    assert.equal(await start(user), date);
  }
});
await test('a second workout changes nothing', async () => {
  const user = await client();
  for (const offset of [-3, 0, -5]) await workout(user, offset);
  assert.equal(await start(user), day(-3));
});
await test('no coach, or no package', async () => {
  for (const kind of [{ by: null }, { months: null }, { months: 0 }, { role: 'coach' }]) {
    const user = await client(kind);
    await workout(user, 0);
    assert.equal(await start(user), null, JSON.stringify(kind));
  }
});
await test('a coach logs it for the client', async () => {
  const user = await client();
  await workout(user, 0, coach);
  assert.equal(await start(user), day(0));
  assert.equal(await start(coach), null, 'and nothing happens to the coach');
});
await test('with the guard in place', async () => {
  // All of the above ran with it. Here it still refuses what a client may not do themselves.
  assert.ok(saved >= 17, `${saved} workouts`);
  const user = await client();
  await workout(user, 0);
  for (const change of [`package_duration = 12`, `package_start_date = '2020-01-01'`, 'coach_id = null']) {
    await assert.rejects(as(user, () => q(`update public.users set ${change} where id = $1`, [user])), /Only your coach can change coaching details/, change);
  }
  assert.equal(await start(user), day(0));
});
await test('editing or deleting the first workout changes nothing', async () => {
  const user = await client();
  const first = await workout(user, -3);
  await as(user, () => q('update public.workout_logs set date = $2, title = $3 where id = $1', [first, day(-9), 'Edited']));
  assert.equal(await start(user), day(-3));
  await as(user, () => q('delete from public.workout_logs where id = $1', [first]));
  assert.equal(await start(user), day(-3));
  // Someone who trained before the migration: only a new workout counts, also when the app sends the old one again.
  await q('alter table public.workout_logs disable trigger workout_logs_start_program');
  const early = await client();
  const old = await workout(early, -8);
  await q('alter table public.workout_logs enable trigger workout_logs_start_program');
  await as(early, () => q(`insert into public.workout_logs (id, user_id, date, title) values ($1, $2, $3, 'Sent again') on conflict (id) do update set title = excluded.title`, [old, early, day(-8)]));
  assert.equal(await start(early), null);
});
await test('nobody can call the function', async () => {
  for (const role of ['authenticated', 'anon']) {
    await q('begin');
    await q(`set local role ${role}`);
    await assert.rejects(q('select public.start_program_on_first_workout()'), /permission denied for function/, role);
    await q('rollback');
  }
});
await test('running it twice is harmless, and the way back removes it', async () => {
  await db.query(migration);
  assert.equal((await q(`select count(*)::int as n from pg_trigger where tgname = 'workout_logs_start_program'`)).rows[0].n, 1);
  const user = await client();
  await workout(user, -2);
  assert.equal(await start(user), day(-2));
  await db.query(rollback);
  await db.query(rollback);
  assert.equal(await start(user), day(-2), 'a date that was set stays');
  const later = await client();
  await workout(later, 0);
  assert.equal(await start(later), null);
  assert.equal((await q(`select to_regprocedure('public.start_program_on_first_workout()') as f`)).rows[0].f, null);
});

// ---------------------------------------------------------------- docs/review/2026-12-26-migration-20-runbook.md, step by step
await test('the runbook: every query of it, in order', async () => {
  const boxes = Object.fromEntries([...read('docs/review/2026-12-26-migration-20-runbook.md').matchAll(/<!-- run: ([\w-]+) -->\s*```sql\n([\s\S]*?)```/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(boxes), ['backup', 'look', 'look-again', 'dates-before', 'is-on', 'dates-after', 'look-after', 'is-off']);
  /** Runs a box or a file as the SQL editor does and gives the rows of its last statement. */
  const run = async (sql) => { const out = await db.query(sql); return (Array.isArray(out) ? out.at(-1) : out).rows; };
  const [, part1, part2] = read('docs/review/start-dates.sql').split(/^-- ===== Part \d.*$/m);
  const fix = part2.match(/^\/\*$([\s\S]*?)^\*\/$/m)[1];

  // The migration isn't there yet (the test above removed it). `alone` has no coach, and `aloneFirst` trained long before they had one.
  await q(`delete from public.users where role = 'client'`);
  const [early, aloneFirst, onlyAlone, alone, dated, idle, between] = [await client({ assigned: [[coach, -9]] }), await client({ assigned: [[coach, -5]] }), await client({ assigned: [[coach, -5]] }),
    await client({ by: null, assigned: [] }), await client({ start: day(-20) }), await client(), await client()];
  for (const [user, offset] of [[early, -8], [early, -2], [aloneFirst, -60], [aloneFirst, -3], [onlyAlone, -60], [alone, -4], [dated, -30]]) await workout(user, offset);

  // 1 Backup and 2 Look first
  const backup = await run(boxes.backup);
  assert.deepEqual(Object.keys(backup[0]), ['id', 'package_start_date', 'all_rows']);
  assert.equal(Number(backup[0].all_rows), backup.length);
  assert.deepEqual(backup.filter((r) => r.package_start_date), [{ id: dated, package_start_date: day(-20), all_rows: String(backup.length) }]);
  assert.deepEqual(await run(boxes.look), [{ trained_without_a_start_date: '2' }]);

  // 3 Those who trained before, while the migration isn't there: after it, their next workout would start them on that day
  const [look] = await run(part1);
  assert.deepEqual([look.clients, look.with_a_coach, look.over_with_a_coach], ['3', '2', '0']);
  assert.deepEqual(await run(fix), [{ rows_changed: 3 }]);
  assert.deepEqual(await run(boxes['look-again']), [{ trained_without_a_start_date: '0' }]);
  const filled = [day(-8), day(-3), null, day(-4), day(-20)];
  const five = async () => { const out = []; for (const user of [early, aloneFirst, onlyAlone, alone, dated]) out.push(await start(user)); return out; };
  assert.deepEqual(await five(), filled);
  const before = await run(boxes['dates-before']);
  assert.equal(before[0].with_a_start_date, '4');
  assert.deepEqual(await run(boxes['is-on']), [], 'not there yet');
  await workout(between, -1);   // someone trains just before the migration

  // 4 Apply and 5 Check
  await run(migration);
  assert.deepEqual(await run(boxes['is-on']), [{ trigger: 'workout_logs_start_program', is_on: true, closed_to_the_apps: true }]);
  assert.deepEqual(await run(boxes['dates-after']), before);
  assert.deepEqual(await run(boxes['look-after']), [{ trained_without_a_start_date: '1' }], 'it notices who trained in between');
  assert.deepEqual(await run(fix), [{ rows_changed: 1 }]);
  assert.deepEqual(await run(boxes['look-after']), [{ trained_without_a_start_date: '0' }]);
  assert.equal(await start(between), day(-1));
  await q('alter table public.workout_logs disable trigger workout_logs_start_program');
  assert.equal((await run(boxes['is-on']))[0].is_on, false, 'it notices a trigger that is off');
  await q('alter table public.workout_logs enable trigger workout_logs_start_program');
  await q('grant execute on function public.start_program_on_first_workout() to authenticated');
  assert.equal((await run(boxes['is-on']))[0].closed_to_the_apps, false, 'and a function that the apps can call');
  await run(migration);
  assert.equal((await run(boxes['is-on']))[0].closed_to_the_apps, true);

  // From now on: who had trained keeps their day, and a first workout starts the others
  for (const user of [early, aloneFirst, onlyAlone, alone, dated, idle]) await workout(user, 0);
  assert.deepEqual(await five(), [day(-8), day(-3), day(0), day(-4), day(-20)]);
  assert.equal(await start(idle), day(0));

  // 6 The way back
  const dates = async () => (await q('select id, package_start_date from public.users order by id')).rows;
  const kept = await dates();
  await run(rollback);
  assert.deepEqual(await run(boxes['is-off']), [{ removed: true }]);
  assert.deepEqual(await dates(), kept, 'dates that were set stay');
});

await db.end();
if (failed > 0) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
