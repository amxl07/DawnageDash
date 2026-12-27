// Migration 22 (the dashboard reports its own problems), on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/app-problems.mjs
// Every call is what the dashboard sends, with that person's own permissions. The bell's table and its rules are migration 16's own.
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
const migration = read('sqlmigrationfiles/2026-12-27_22_app_problems.sql');
const rollback = read('sqlmigrationfiles/rollback/2026-12-27_22_app_problems.rollback.sql');
const db = new pg.Client({ connectionString: url });
const second = new pg.Client({ connectionString: url });
await db.connect();
await second.connect();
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
await q('alter table public.users add column full_name text');
const bell = read('sqlmigrationfiles/2026-11-29_16_notifications_and_jobs.sql');
await q('create publication supabase_realtime');
await q(bell.slice(bell.indexOf('create table if not exists public.notifications'), bell.indexOf('-- Expo push tokens')));
// pg_cron isn't installed here: this keeps what is scheduled, one job per name, as the real one does.
await q(`create schema cron;
  create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
  create function cron.schedule(text, text, text) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command) values ($1, $2, $3)
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
  create function cron.unschedule(bigint) returns boolean language sql as $$ delete from cron.job where jobid = $1 returning true $$;
  select cron.schedule('housekeeping', '15 3 * * *', 'select 1');`);

// ---------------------------------------------------------------- people, and what the dashboard sends
const [coach, other, admin, admin2, client, nameless] = Array.from({ length: 6 }, () => randomUUID());
await q(`insert into public.users (id, role, full_name) values ($1, 'coach', 'Coach One'), ($2, 'coach', 'Coach Two'), ($3, 'admin', 'Admin One'),
  ($4, 'admin', 'Admin Two'), ($5, 'client', 'Client One'), ($6, 'coach', '')`, [coach, other, admin, admin2, client, nameless]);
for (const each of [db, second]) await each.query(`select set_config('request.jwt.claims', '{}', false)`);
const signIn = async (on, user) => {
  await on.query(`set local role ${user ? 'authenticated' : 'anon'}`);
  await on.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(user ? { sub: user, role: 'authenticated' } : { role: 'anon' })]);
};
/** Work of a signed-in person (null: nobody), with their permissions. Kept, as each request of the dashboard is. */
async function as(user, work) {
  await q('begin');
  try {
    await signIn(db, user);
    const out = await work();
    await q('commit');
    return out;
  } catch (error) { await q('rollback'); throw error; }
}
const PAGE = { kind: 'page', page: '/clients/:id/nutrition', path: `/clients/${client}/nutrition`, message: "Cannot read properties of undefined (reading 'map')", detail: 'at Meals', version: 'abc1234' };
const send = (on, problem) => on.query('select public.report_problem(p_kind => $1, p_page => $2, p_path => $3, p_message => $4, p_detail => $5, p_version => $6)',
  [problem.kind, problem.page, problem.path, problem.message, problem.detail, problem.version]);
const report = (who, change = {}) => as(who, () => send(db, { ...PAGE, ...change }));
const rows = async () => (await q(`select kind, page, path, message, detail, version, times, people, fixed_at, last_at >= first_at as in_order, last_at > now() - interval '1 minute' as now
  from public.app_problems order by first_at`)).rows;
const alerts = async () => (await q(`select user_id, kind, title, body, data->>'url' as url, push_status from public.notifications order by created_at, user_id`)).rows;
const fresh = () => q('delete from public.app_problems; delete from public.notifications');
const REFUSED = { code: '42501' };
const both = [admin, admin2].sort();

await q('begin'); await q(migration); await q('commit');

await test('a coach’s problem is one row, with who, where and when; an admin’s too', async () => {
  await fresh();
  await report(coach);
  assert.deepEqual(await rows(), [{ ...PAGE, times: 1, people: [coach], fixed_at: null, in_order: true, now: true }]);
  await report(admin, { page: '/admin/clients', path: '/admin/clients' });
  assert.deepEqual((await rows()).map((row) => [row.page, row.people]), [[PAGE.page, [coach]], ['/admin/clients', [admin]]]);
});

await test('the same problem again is counted, the latest person first and what they saw last', async () => {
  await fresh();
  await report(coach);
  await report(other, { path: `/clients/${other}/nutrition`, detail: 'at Meals, line 2', version: 'def5678' });
  await report(coach); await report(other, { version: 'def5678' });
  const [row, ...more] = await rows();
  assert.equal(more.length, 0);
  assert.deepEqual([row.times, row.people, row.path, row.version], [4, [other, coach], PAGE.path, 'def5678']);
  // Another number in the message is still the same problem; another page, kind or message isn't.
  await fresh();
  await report(coach, { message: 'Row 17 of 40 is missing' });
  await report(coach, { message: 'Row 3 of 9 is missing' });
  assert.deepEqual((await rows()).map((each) => each.times), [2]);
  await report(coach, { message: 'Row 3 of 9 is missing', page: '/coach/today' });
  await report(coach, { message: 'Row 3 of 9 is missing', kind: 'script' });
  await report(coach, { message: 'Row 3 of 9 is wrong' });
  assert.deepEqual((await rows()).map((each) => each.times), [2, 1, 1, 1]);
});

await test('at most 50 people are kept', async () => {
  await fresh();
  await report(coach);
  await q('update public.app_problems set people = (select array_agg(gen_random_uuid()) from generate_series(1, 50))');
  await report(other);
  const [{ people }] = await rows();
  assert.deepEqual([people.length, people[0]], [50, other]);
});

await test('a new problem tells every admin once, in the bell only', async () => {
  await fresh();
  await report(coach);
  await report(other);
  const told = { kind: 'problem', title: 'Something went wrong for Coach One', body: 'Open Problems to see where.', url: '/admin/problems', push_status: 'skipped' };
  assert.deepEqual(await alerts(), both.map((user_id) => ({ user_id, ...told })));
  // Someone without a name.
  await fresh();
  await report(nameless);
  assert.equal((await alerts())[0].title, 'Something went wrong for a coach');
});

await test('after "Mark as fixed" it opens again and tells again, once', async () => {
  await fresh();
  await report(coach);
  assert.equal(await as(admin, async () => (await q(`update public.app_problems set fixed_at = 'now'`)).rowCount), 1);
  await q('delete from public.notifications');
  await report(other); await report(other);
  const [row] = await rows();
  assert.deepEqual([row.fixed_at, row.times], [null, 3]);
  assert.deepEqual((await alerts()).map((each) => [each.user_id, each.title]), both.map((id) => [id, 'A fixed problem is back, for Coach Two']));
});

await test('two at the same moment: one row, both counted, one alert for each admin', async () => {
  for (const [what, before] of [['new', async () => {}], ['fixed', async () => { await report(coach); await q('update public.app_problems set fixed_at = now(); delete from public.notifications'); }]]) {
    await fresh();
    await before();
    const start = (await rows())[0]?.times ?? 0;
    await q('begin'); await second.query('begin');
    await signIn(db, coach); await signIn(second, other);
    await send(db, PAGE);
    const waiting = send(second, PAGE);          // the first isn't finished, so this one waits for it
    await new Promise((resolve) => setTimeout(resolve, 150));
    await q('commit');
    await waiting;
    await second.query('commit');
    assert.deepEqual((await rows()).map((row) => [row.times, row.people, row.fixed_at]), [[start + 2, [other, coach], null]], what);
    assert.deepEqual((await alerts()).map((each) => each.user_id), both, what);
  }
});

await test('a client and somebody who isn’t signed in write nothing', async () => {
  await fresh();
  await report(client);
  await assert.rejects(report(null), REFUSED);
  assert.deepEqual([await rows(), await alerts()], [[], []]);
});

await test('only admins read, and they change nothing but "fixed"', async () => {
  await fresh();
  await report(coach);
  const seen = (who) => as(who, async () => (await q('select * from public.app_problems')).rowCount);
  assert.deepEqual([await seen(admin), await seen(coach), await seen(client)], [1, 0, 0]);
  await assert.rejects(seen(null), REFUSED);
  assert.equal(await as(coach, async () => (await q('update public.app_problems set fixed_at = now()')).rowCount), 0);
  for (const sql of [`update public.app_problems set message = 'x'`, 'delete from public.app_problems', `insert into public.app_problems (fingerprint, kind, page, path, message) values ('x', 'page', '/', '/', 'x')`]) {
    for (const who of [admin, coach]) await assert.rejects(as(who, () => q(sql)), REFUSED, sql);
  }
  // "Open again".
  assert.equal(await as(admin, async () => (await q('update public.app_problems set fixed_at = now()')).rowCount), 1);
  assert.equal(await as(admin, async () => (await q('update public.app_problems set fixed_at = null')).rowCount), 1);
});

await test('long texts are cut, missing ones are said, and an unknown kind is refused', async () => {
  await fresh();
  await report(coach, { page: 'p'.repeat(999), path: 'q'.repeat(999), message: 'm'.repeat(9999), detail: 'd'.repeat(9999), version: 'v'.repeat(999) });
  const [row] = await rows();
  assert.deepEqual([row.page, row.path, row.message, row.detail, row.version].map((text) => text.length), [200, 300, 500, 4000, 40]);
  await fresh();
  await report(coach, { page: null, path: null, message: '  ', detail: null, version: null });
  const [bare] = await rows();
  assert.deepEqual([bare.page, bare.path, bare.message, bare.detail, bare.version], ['', '', 'No message', null, null]);
  for (const kind of ['other', null]) await assert.rejects(report(coach, { kind }), { code: '22023' });
  assert.equal((await rows()).length, 1);
});

await test('at 500 open entries a new problem is left out, and a known one still counts; a fixed one makes room, the one fixed first', async () => {
  await fresh();
  await report(coach);
  await q(`insert into public.app_problems (fingerprint, kind, page, path, message) select 'n' || n, 'page', '/', '/', 'x' from generate_series(1, 499) n`);
  await q('delete from public.notifications');
  await report(coach, { message: 'A new one' });
  await report(other);
  assert.deepEqual((await q('select count(*)::int as n, max(times) as times from public.app_problems')).rows, [{ n: 500, times: 2 }]);
  assert.deepEqual(await alerts(), []);
  await q(`update public.app_problems set fixed_at = now() - interval '1 day' where fingerprint = 'n7'; update public.app_problems set fixed_at = now() - interval '9 days' where fingerprint = 'n8'`);
  await report(coach, { message: 'A new one' });
  assert.deepEqual((await q(`select count(*)::int as n, count(*) filter (where fingerprint = 'n7')::int as later, count(*) filter (where fingerprint = 'n8')::int as first,
    count(*) filter (where message = 'A new one')::int as new from public.app_problems`)).rows, [{ n: 500, later: 1, first: 0, new: 1 }]);
  assert.equal((await alerts()).length, 2);
});

await test('every night what last happened more than 90 days ago goes, and the other nightly job stays', async () => {
  await fresh();
  await report(coach); await report(coach, { message: 'Older' });
  await q(`update public.app_problems set last_at = now() - interval '89 days', first_at = now() - interval '200 days' where message <> 'Older'`);
  await q(`update public.app_problems set last_at = now() - interval '91 days' where message = 'Older'`);
  const jobs = (await q('select jobname, schedule, command from cron.job order by jobid')).rows;
  assert.deepEqual(jobs.map((job) => [job.jobname, job.schedule]), [['housekeeping', '15 3 * * *'], ['app-problems-housekeeping', '20 3 * * *']]);
  await q(jobs[1].command);
  assert.deepEqual((await rows()).map((row) => row.message), [PAGE.message]);
});

const shape = async () => JSON.stringify([
  (await q(`select column_name, data_type, column_default, is_nullable from information_schema.columns where table_name = 'app_problems' order by ordinal_position`)).rows,
  (await q(`select policyname, cmd, roles::text, qual, with_check from pg_policies where tablename = 'app_problems' order by policyname`)).rows,
  (await q(`select relacl::text, relrowsecurity from pg_class where relname = 'app_problems'`)).rows,
  (await q(`select attname, attacl::text from pg_attribute where attrelid = to_regclass('public.app_problems') and attacl is not null`)).rows,
  (await q(`select proname, proacl::text, prosecdef, prosrc from pg_proc where proname = 'report_problem'`)).rows,
  (await q('select jobname, schedule, command from cron.job order by jobname')).rows,
]);
await test('a second run changes nothing and keeps what was reported', async () => {
  await fresh();
  await report(coach);
  const before = await shape();
  await q('begin'); await q(migration); await q('commit');
  assert.equal(await shape(), before);
  assert.equal((await rows()).length, 1);
});

await test('the runbook: every query of it, in order', async () => {
  const runbook = read('docs/review/2026-12-27-migration-22-runbook.md');
  const boxes = Object.fromEntries([...runbook.matchAll(/<!-- run: ([\w-]+) -->\s*```sql\n([\s\S]*?)```/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(boxes), ['before', 'after', 'back']);
  /** Runs a box or a file as the SQL editor does and gives the rows of its last statement. */
  const run = async (sql) => { const out = await db.query(sql); return (Array.isArray(out) ? out.at(-1) : out).rows; };
  const alertsOf = async () => (await q(`select count(*)::int as n from public.notifications where kind = 'problem'`)).rows[0].n;
  await fresh();
  await report(coach);
  assert.equal(await alertsOf(), 2);
  for (let i = 0; i < 2; i += 1) await run(rollback);     // twice is harmless
  assert.deepEqual(await run(boxes.back), [{ table_is_there: false, function_is_there: false, clean_up_is_planned: false }]);
  assert.equal(await alertsOf(), 0, 'an alert would lead to a page that has nothing to show');
  assert.deepEqual((await q('select jobname from cron.job')).rows, [{ jobname: 'housekeeping' }]);
  assert.deepEqual(await run(boxes.before), [{ table_is_there: false, function_is_there: false }]);
  await run(migration);
  assert.deepEqual(await run(boxes.after), [{ table_is_there: true, rules_are_on: true, function_is_there: true, only_signed_in: true, clean_up_is_planned: true }]);
  await report(coach);
  assert.equal((await rows()).length, 1);
});

await second.end();
await db.end();
if (failed > 0) { console.log(`${failed} failed`); process.exitCode = 1; } else console.log('all passed');
