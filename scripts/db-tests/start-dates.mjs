// Tests docs/review/start-dates.sql on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/start-dates.mjs
// Runs each part exactly as the file has it, against a client of each kind.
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
pg.types.setTypeParser(1082, (day) => day);   // a date as its text
const db = new pg.Client({ connectionString: url });
await db.connect();
const q = (sql, params) => db.query(sql, params);

const file = read('docs/review/start-dates.sql');
const [, look, fix, back] = file.split(/^-- ===== Part \d.*$/m);
/** What the owner copies: the lines between the marks. */
const inside = (part) => { const found = part.match(/^\/\*$([\s\S]*?)^\*\/$/m); assert.ok(found, 'the part is between /* and */'); return found[1]; };
/** Runs a script as the SQL editor does and gives the rows of its last statement. */
const last = async (sql) => { const res = await db.query(sql); return (Array.isArray(res) ? res.at(-1) : res).rows; };

await q(read('scripts/db-tests/local-supabase-stub.sql'));
await q('alter table public.users add column package_duration integer, add column package_start_date date');
await q('create table public.coach_client_history (id uuid primary key default gen_random_uuid(), coach_id uuid not null, client_id uuid not null, event_type varchar(20) not null, created_at timestamptz default now())');
const id = Object.fromEntries(['coach', 'due', 'dueWithCoach', 'overWithCoach', 'hasStart', 'noPackage', 'zero', 'noLogs', 'aCoach', 'otherCoach', 'aloneFirst', 'dayBefore', 'onlyAlone', 'overAlone', 'ahead'].map((name) => [name, randomUUID()]));
const user = (name, role, months, start, coach = null) => q('insert into public.users (id, role, coach_id, package_duration, package_start_date) values ($1, $2, $3, $4, $5)', [id[name], role, coach, months, start]);
await user('coach', 'coach', null, null);
await user('due', 'client', 3, null);
await user('dueWithCoach', 'client', 1200, null, id.coach);   // so long that it isn't over whenever this test runs
await user('overWithCoach', 'client', 1, null, id.coach);
await user('hasStart', 'client', 3, '2026-05-01');
await user('noPackage', 'client', null, null);
await user('zero', 'client', 0, null);
await user('noLogs', 'client', 3, null);
await user('aCoach', 'coach', 3, null);
// Those who trained alone before their coach took them on. Days near today are counted from it, in UTC as the file does.
await user('otherCoach', 'coach', null, null);
await user('aloneFirst', 'client', 1200, null, id.coach);
await user('dayBefore', 'client', 1200, null, id.coach);
await user('onlyAlone', 'client', 1200, null, id.coach);
await user('overAlone', 'client', 1, null, id.coach);
await user('ahead', 'client', 1200, null, id.coach);
const near = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const assigned = (name, day, who = 'coach', event = 'assigned') => q('insert into public.coach_client_history (coach_id, client_id, event_type, created_at) values ($1, $2, $3, $4)', [id[who], id[name], event, `${day}T12:00:00Z`]);
for (const name of ['aloneFirst', 'dayBefore', 'onlyAlone']) await assigned(name, '2026-06-10');
await assigned('overAlone', near(-5));
await assigned('dueWithCoach', '2026-12-01', 'otherCoach');         // another coach's row doesn't count
await assigned('dueWithCoach', '2026-12-01', 'coach', 'unassigned');   // and neither does the end of the coaching
const logs = { due: ['2026-03-09', '2026-03-02', '2026-04-01'], dueWithCoach: ['2026-10-05'], overWithCoach: ['2026-04-10'], hasStart: ['2026-04-01'], noPackage: ['2026-02-01'], zero: ['2026-02-01'], aCoach: ['2026-01-01'],
  aloneFirst: ['2026-03-01', '2026-06-20'], dayBefore: ['2026-06-09'], onlyAlone: ['2026-03-01'], overAlone: ['2026-03-01', near(-2)], ahead: ['2999-01-01'] };
for (const [name, days] of Object.entries(logs)) for (const day of days) await q(`insert into public.workout_logs (user_id, date, title) values ($1, $2, 'Workout')`, [id[name], day]);

const starts = async () => Object.fromEntries((await q('select id, package_start_date from public.users')).rows.map((r) => [Object.keys(id).find((name) => id[name] === r.id), r.package_start_date]));
const before = await starts();
let done = 0;
const test = async (name, run) => { await run(); done += 1; console.log(`ok - ${name}`); };

await test('the file run as it is only looks', async () => {
  await db.query(file);
  assert.deepEqual(await starts(), before);
});
await test('looking: how many, how many have a coach, whose package would be over at once, and the oldest and newest day, without a name or an id', async () => {
  const rows = await last(look);
  assert.deepEqual(rows, [{ clients: '7', with_a_coach: '6', over_with_a_coach: '1', over_without_a_coach: '1', oldest_day: '2026-03-02', newest_day: near(1) }]);
});
await test('the fix changes only those clients, to the day of their first workout', async () => {
  assert.deepEqual(await last(inside(fix)), [{ rows_changed: 7 }]);
  const now = await starts();
  assert.deepEqual([now.due, now.dueWithCoach, now.overWithCoach], ['2026-03-02', '2026-10-05', '2026-04-10']);
  assert.deepEqual(Object.keys(now).filter((name) => now[name] !== before[name]).sort(), ['ahead', 'aloneFirst', 'dayBefore', 'due', 'dueWithCoach', 'overAlone', 'overWithCoach']);
});
await test('a client with a coach: only workouts from the day before that coach took them on count, as with migration 20', async () => {
  const now = await starts();
  assert.deepEqual([now.aloneFirst, now.dayBefore, now.overAlone], ['2026-06-20', '2026-06-09', near(-2)]);
  assert.equal(now.onlyAlone, null, 'who trained only before that starts with their next workout');
  assert.equal(now.ahead, near(1), 'a workout dated ahead: tomorrow at the latest');
});
await test('a second run changes nothing more, and says 0', async () => {
  const now = await starts();
  assert.deepEqual(await last(inside(fix)), [{ rows_changed: 0 }]);
  assert.deepEqual(await starts(), now);
  assert.equal((await last(look))[0].clients, '0');
});
await test('nobody can read the kept ids through the API', async () => {
  for (const role of ['anon', 'authenticated']) {
    await q('begin');
    await q(`set local role ${role}`);
    await assert.rejects(q('select * from rollback_start_dates.filled'), /permission denied/);
    await q('rollback');
  }
});
await test('the way back leaves someone alone whose start date has changed since', async () => {
  await q(`update public.users set package_start_date = '2026-12-20' where id = $1`, [id.dueWithCoach]);
  assert.deepEqual(await last(inside(back)), [{ rows_put_back: 6 }]);
  assert.deepEqual(await starts(), { ...before, dueWithCoach: '2026-12-20' });
});
await test('after the way back the fix can run again', async () => {
  assert.deepEqual(await last(inside(fix)), [{ rows_changed: 6 }]);
  assert.equal((await starts()).due, '2026-03-02');
  assert.deepEqual(await last(inside(back)), [{ rows_put_back: 6 }]);
  assert.deepEqual(await starts(), { ...before, dueWithCoach: '2026-12-20' });
});
await test('a table that is in use is waited for 5 seconds, not longer', async () => {
  assert.match(inside(fix), /set local lock_timeout = '5s';/);
  assert.match(inside(back), /set local lock_timeout = '5s';/);
});
console.log(`${done} checks passed`);
await db.end();
