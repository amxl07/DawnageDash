// Migration 22 (running plans, logged runs and replies), on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/running-plans.mjs
// Every write is made as the signed-in person who would make it, with their own permissions and the live guard on users.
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
const migration = read('sqlmigrationfiles/2026-12-27_22_running_plans.sql');
const rollbackFile = read('sqlmigrationfiles/rollback/2026-12-27_22_running_plans.rollback.sql');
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
await q(`create table public.coach_client_history (
  id uuid primary key default gen_random_uuid(), coach_id uuid not null references public.users (id) on delete cascade,
  client_id uuid not null references public.users (id) on delete cascade, event_type varchar(20) not null, created_at timestamptz default now())`);
await q('create publication supabase_realtime');
/** One statement of a migration, as the file has it. */
const part = (file, pattern) => { const found = read(`sqlmigrationfiles/${file}`).match(pattern); assert.ok(found, `${file} has ${pattern}`); return found[0]; };
await q(part('2026-11-29_14_drop_users_coach_note.sql', /^create or replace function public\.guard_users_privileged_columns\(\)[\s\S]*?^\$function\$;$/m));
await q(part('2026-11-22_01_block_role_escalation.sql', /^create trigger guard_users_privileged_columns[\s\S]*?;$/m));
await q(part('2026-11-29_16_notifications_and_jobs.sql', /^create table if not exists public\.notifications[\s\S]*?^\);$/m));
await q(part('2026-11-29_16_notifications_and_jobs.sql', /^create or replace function public\.notify_client_plan_updated\(\)[\s\S]*?^\$function\$;$/m));
await q(part('2026-12-26_20_first_workout_starts_program.sql', /^create or replace function public\.start_program_on_first_workout\(\)[\s\S]*?^\$\$;$/m));

// ---------------------------------------------------------------- people, plans and runs
const today = (await rows(`select (now() at time zone 'UTC')::date as day`))[0].day;
const day = (offset, from = today) => new Date(Date.parse(`${from}T00:00:00Z`) + offset * 864e5).toISOString().slice(0, 10);
/** The Monday of the week before last. */
const monday = day(-((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7) - 14);
const [coach, other, admin] = [randomUUID(), randomUUID(), randomUUID()];
await q(`insert into public.users (id, role, full_name) values ($1, 'coach', 'Coach One'), ($2, 'coach', 'Coach Two'), ($3, 'admin', 'Admin')`, [coach, other, admin]);
async function client({ by = coach, name = 'Test Runner', start = day(-20), months = 3 } = {}) {
  const id = randomUUID();
  await q(`insert into public.users (id, role, full_name, coach_id, package_duration, package_start_date) values ($1, 'client', $2, $3, $4, $5)`, [id, name, by, months, start]);
  return id;
}
const run = (weekday, change = {}) => ({ id: randomUUID(), day: weekday, type: 'Zone 2', minutes: 25, km: null, intensity: null, effort: 4, note: null, ...change });
const week = (...runs) => ({ note: null, runs });
/** `count` weeks with a run on Tuesday and one on Thursday. */
const weeksOf = (count) => Array.from({ length: count }, () => week(run(2), run(4)));

// Outside a transaction nobody is signed in. Without this the setting would be empty text there, which the stub can't read.
await q(`select set_config('request.jwt.claims', '{}', false)`);
/** Work of a signed-in person (null: nobody), with their permissions. `keep: false` undoes it afterwards. */
async function as(user, work, { keep = true } = {}) {
  await q('begin');
  try {
    await q(`set local role ${user ? 'authenticated' : 'anon'}`);
    await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(user ? { sub: user, role: 'authenticated' } : { role: 'anon' })]);
    const out = await work();
    await q(keep ? 'commit' : 'rollback');
    return out;
  } catch (error) { await q('rollback'); throw error; }
}
const activePlan = async (user) => (await rows(`select id from public.running_plans where user_id = $1 and status = 'active'`, [user]))[0]?.id ?? null;
/** Publishes a plan as the dashboard does, and gives its row. `replaces`: the plan the coach sees as the active one. */
const publish = async (user, weeks, { by = coach, from = monday, replaces } = {}) => {
  const seen = replaces === undefined ? await activePlan(user) : replaces;
  return as(by, async () => (await rows('select * from public.start_running_plan($1, $2, $3, $4)', [user, from, JSON.stringify(weeks), seen]))[0]);
};
/** Changes a plan as the dashboard does: only the revision it was read at. Gives how many rows changed. */
const change = (plan, weeks, { by = coach, revision = plan.revision } = {}) =>
  as(by, async () => (await q('update public.running_plans set weeks = $1 where id = $2 and revision = $3', [JSON.stringify(weeks), plan.id, revision])).rowCount);
const LOG = `insert into public.run_logs (id, user_id, plan_id, run_id, week_number, planned, date, distance_km, duration_seconds, average_heart_rate, effort, pain, pain_where, notes)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`;
/** What the phone sends for a run. */
const logRow = (plan, planned, over = {}) => ({ id: randomUUID(), user_id: plan.user_id, plan_id: plan.id, run_id: planned.id, week_number: 1, planned, date: day(-1),
  distance_km: 4, duration_seconds: 1620, average_heart_rate: 141, effort: 5, pain: 'none', pain_where: null, notes: 'Felt fine', ...over });
const insertLog = (row) => q(LOG, Object.values({ ...row, planned: JSON.stringify(row.planned) }));
async function logRun(plan, planned, over = {}, by = plan.user_id) {
  const row = logRow(plan, planned, over);
  await as(by, () => insertLog(row));
  return row.id;
}
const reply = (log, user, body = 'Well done', by = coach) =>
  as(by, () => q('insert into public.run_replies (run_log_id, client_id, coach_id, body) values ($1, $2, $3, $4)', [log, user, by, body]));
const planOf = async (id) => (await rows('select * from public.running_plans where id = $1', [id]))[0];
const alerts = (user) => rows('select kind, title, body, data, dedupe_key from public.notifications where user_id = $1 order by created_at, dedupe_key', [user]);

await db.query(migration);

// ---------------------------------------------------------------- the plan
await test('the shape', async () => {
  const user = await client();
  const plan = await publish(user, weeksOf(8));
  assert.deepEqual([plan.status, plan.revision, plan.weeks.length, plan.ended_on, plan.created_by, plan.first_monday], ['active', 1, 8, null, coach, monday]);
  const one = (change) => [week(run(2, change))];
  const { id: _id, ...noId } = run(2);
  const { note: _note, ...noNote } = run(2);
  const same = run(2);
  const bad = {
    'no weeks': [], '25 weeks': weeksOf(25), 'no run at all': [week(), week()], 'two runs on one day': [week(run(2), run(2))],
    'the same id twice in a week': [week(same, { ...same, day: 4 })], 'the same id twice in the plan': [week(same), week({ ...same })],
    'day 0': one({ day: 0 }), 'day 8': one({ day: 8 }), 'half a day': one({ day: 2.5 }), 'a day as text': one({ day: '2' }),
    'a blank type': one({ type: '  \n' }), 'an empty type': one({ type: '' }), 'a type of 41': one({ type: 'x'.repeat(41) }), 'no type': one({ type: null }),
    'both minutes and km': one({ km: 5 }), 'neither': one({ minutes: null }), '0 minutes': one({ minutes: 0 }), '601 minutes': one({ minutes: 601 }), 'half a minute': one({ minutes: 25.5 }),
    '0.05 km': one({ minutes: null, km: 0.05 }), '100.1 km': one({ minutes: null, km: 100.1 }), 'km as text': one({ minutes: null, km: '5' }),
    'effort 11': one({ effort: 11 }), 'effort 0': one({ effort: 0 }), 'half an effort': one({ effort: 4.5 }),
    'an intensity of 101': one({ intensity: 'x'.repeat(101) }), 'a run note of 501': one({ note: 'x'.repeat(501) }), 'an intensity as a number': one({ intensity: 5 }),
    'a week note of 501': [{ note: 'x'.repeat(501), runs: [run(2)] }], 'a week without its note': [{ runs: [run(2)] }], 'a week without runs': [week(run(2)), { note: null }],
    'runs as an object': [{ note: null, runs: { 0: run(2) } }], 'a week as text': ['week'], 'a run as text': [week('run')], 'eight runs': [week(...[1, 2, 3, 4, 5, 6, 7, 7].map((d) => run(d)))],
    'a run without an id': [week(noId)], 'an id that is no uuid': one({ id: 'run-1' }), 'an id in capitals': one({ id: randomUUID().toUpperCase() }), 'a run without its note': [week(noNote)],
    'something far too long': one({ more: 'x'.repeat(6000) }), 'weeks as an object': { 0: week(run(2)) }, 'weeks as text': 'weeks', 'weeks as null': null, 'a huge number': one({ day: 1e300 }),
  };
  for (const [what, weeks] of Object.entries(bad)) {
    const [{ ok }] = await rows('select public.running_weeks_ok($1::jsonb) as ok', [JSON.stringify(weeks)]);
    assert.equal(ok, false, what);
    await refused(publish(user, weeks), '23514', what);
  }
  assert.equal((await rows('select public.running_weeks_ok(null) as ok'))[0].ok, false, 'nothing at all');
  const good = {
    '24 weeks': weeksOf(24), 'seven runs in a week': [week(...[1, 2, 3, 4, 5, 6, 7].map((d) => run(d)))], 'a week without a run': [week(run(1)), week()],
    'the limits': [{ note: 'x'.repeat(500), runs: [run(1, { type: 'x'.repeat(40), minutes: 600, intensity: 'x'.repeat(100), effort: 10, note: 'x'.repeat(500) }), run(7, { minutes: null, km: 0.1, effort: 1 }), run(6, { minutes: null, km: 100, effort: null }), run(5, { minutes: 1 })] }],
  };
  for (const [what, weeks] of Object.entries(good)) assert.equal((await rows('select public.running_weeks_ok($1::jsonb) as ok', [JSON.stringify(weeks)]))[0].ok, true, what);
});

await test('first_monday must be a Monday', async () => {
  const user = await client();
  for (const offset of [1, 6]) await refused(publish(user, weeksOf(1), { from: day(offset, monday) }), '23514', day(offset, monday));
  await refused(publish(user, weeksOf(1), { from: 'infinity' }), '23514', 'no day at all');
  assert.equal((await publish(user, weeksOf(1), { from: day(7, monday) })).first_monday, day(7, monday));
});

await test('a new plan ends the old one, or nothing happens', async () => {
  const user = await client();
  const first = await publish(user, weeksOf(8));
  const second = await publish(user, weeksOf(4));
  const states = async () => (await rows('select id, status, ended_on, revision, weeks from public.running_plans where user_id = $1 order by created_at', [user])).map((p) => [p.id, p.status, p.ended_on, p.revision, p.weeks.length]);
  const after = [[first.id, 'ended', today, 2, 8], [second.id, 'active', null, 1, 4]];
  assert.deepEqual(await states(), after);
  await refused(publish(user, []), '23514', 'a bad second plan');
  await refused(publish(user, weeksOf(2), { from: day(1, monday) }), '23514', 'a plan from a Tuesday');
  assert.deepEqual(await states(), after, 'the plan before it is still there, unchanged');
  await refused(as(coach, () => q('insert into public.running_plans (user_id, first_monday, weeks) values ($1, $2, $3)', [user, monday, JSON.stringify(weeksOf(1))])), '23505', 'a second active plan');
});

await test('a new plan only ends the plan the coach saw', async () => {
  const user = await client();
  const theirs = await publish(user, weeksOf(3), { by: admin, replaces: null });
  await refused(publish(user, weeksOf(8), { replaces: null }), '55000', 'a coach who saw no plan');
  await refused(publish(user, weeksOf(8), { replaces: randomUUID() }), '55000', 'a coach who saw another plan');
  assert.deepEqual([await activePlan(user), (await planOf(theirs.id)).revision], [theirs.id, 1], 'it is still there, unchanged');
  // The answer got lost, and the same plan is sent again.
  const mine = weeksOf(8);
  const made = await publish(user, mine, { replaces: theirs.id });
  await refused(publish(user, mine, { replaces: theirs.id }), '55000', 'the same plan again');
  assert.equal(await activePlan(user), made.id);
  assert.equal((await rows('select count(*)::int as n from public.running_plans where user_id = $1', [user]))[0].n, 2);
  // Ended meanwhile: nothing is overwritten, so nothing is in the way.
  await as(admin, () => q(`update public.running_plans set status = 'ended' where id = $1`, [made.id]));
  assert.ok((await publish(user, weeksOf(1), { replaces: made.id })).id);
});

await test('two people publish at the same moment', async () => {
  const second = new pg.Client({ connectionString: url });
  await second.connect();
  try {
    for (const had of [false, true]) {
      const user = await client();
      const replaces = had ? (await publish(user, weeksOf(1))).id : null;
      const claims = JSON.stringify({ sub: admin, role: 'authenticated' });
      await second.query('begin');
      await second.query('set local role authenticated');
      await second.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
      const { rows: [theirs] } = await second.query('select * from public.start_running_plan($1, $2, $3, $4)', [user, monday, JSON.stringify(weeksOf(2)), replaces]);
      const mine = refused(publish(user, weeksOf(3), { replaces }), '55000', 'the second of the two');   // waits for the first
      await new Promise((resolve) => { setTimeout(resolve, 200); });
      await second.query('commit');
      await mine;
      assert.equal(await activePlan(user), theirs.id);
    }
  } finally { await second.end(); }
});

await test('a logged run can\'t be changed', async () => {
  const user = await client();
  const weeks = weeksOf(3);
  const plan = await publish(user, weeks);
  const [logged, free] = weeks[0].runs;
  await logRun(plan, logged);
  const edited = (edit) => { const copy = structuredClone(weeks); edit(copy); return copy; };
  await refused(change(plan, edited((w) => { w[0].runs.shift(); })), '55000', 'removing it');
  await refused(change(plan, edited((w) => { w[0].runs[0].minutes = 40; })), '55000', 'changing its minutes');
  await refused(change(plan, edited((w) => { w[0].runs[0].note = 'Slower'; })), '55000', 'changing its note');
  await refused(change(plan, edited((w) => { w[1].runs = [w[0].runs.shift()]; })), '55000', 'moving it to another week');
  await refused(change(plan, edited((w) => { w.unshift(week(run(3))); })), '55000', 'a week put in before it');
  await refused(as(coach, () => q('update public.running_plans set first_monday = $1 where id = $2', [day(7, monday), plan.id])), '55000', 'another first Monday');
  assert.equal((await planOf(plan.id)).revision, 1);
  assert.equal(await change(plan, edited((w) => { w[0].runs[1].minutes = 30; w[0].note = 'Easy week'; w[2].runs = []; w[0].runs.reverse(); })), 1, 'another run of that week');
  const now = await planOf(plan.id);
  assert.equal(now.revision, 2);
  assert.ok(now.updated_at > plan.updated_at);
  assert.equal(now.weeks[0].runs.find((r) => r.id === free.id).minutes, 30);
  // Without a log the first Monday is free.
  const early = await publish(await client(), weeksOf(1));
  assert.equal(await as(coach, async () => (await q('update public.running_plans set first_monday = $1 where id = $2', [day(7, monday), early.id])).rowCount), 1);
});

await test('an old revision changes nothing', async () => {
  const plan = await publish(await client(), weeksOf(2));
  const [mine, theirs] = [weeksOf(3), weeksOf(4)];
  assert.equal(await change(plan, theirs), 1);
  assert.equal(await change(plan, mine), 0);
  assert.equal((await planOf(plan.id)).weeks.length, 4);
  assert.equal(await change(plan, mine, { revision: 2 }), 1);
  // Who writes can't choose the revision, the client or the day it was made.
  const elsewhere = await client();
  await as(coach, () => q(`update public.running_plans set revision = 1, created_at = '2020-01-01', user_id = $1, created_by = $2 where id = $3`, [elsewhere, other, plan.id]));
  const now = await planOf(plan.id);
  assert.deepEqual([now.revision, now.user_id, now.created_by, +now.created_at], [4, plan.user_id, coach, +plan.created_at]);
});

await test('an ended plan can\'t be changed', async () => {
  const plan = await publish(await client(), weeksOf(2));
  assert.equal(await as(coach, async () => (await q(`update public.running_plans set status = 'ended', ended_on = '2020-01-01' where id = $1 and revision = 1`, [plan.id])).rowCount), 1);
  assert.equal((await planOf(plan.id)).ended_on, today, 'it ends today, whatever was sent');
  await refused(change(plan, weeksOf(2), { revision: 2 }), '55000', 'its weeks');
  for (const set of [`status = 'active'`, `first_monday = first_monday + 7`, `ended_on = null`, `ended_on = '2020-01-01'`]) {
    await refused(as(admin, () => q(`update public.running_plans set ${set} where id = $1`, [plan.id])), '55000', set);
  }
  assert.equal((await planOf(plan.id)).revision, 2);
});

// ---------------------------------------------------------------- the runs
await test('a run that left the plan', async () => {
  const user = await client();
  const weeks = weeksOf(2);
  const plan = await publish(user, weeks);
  const gone = weeks[0].runs[1];
  await change(plan, [week(weeks[0].runs[0]), weeks[1]]);
  const id = await logRun(plan, gone);
  const [log] = await rows('select planned, run_id from public.run_logs where id = $1', [id]);
  assert.deepEqual(log, { planned: gone, run_id: gone.id });
  assert.equal(await change(plan, [week(weeks[0].runs[0]), week(run(1))], { revision: 2 }), 1, 'and the plan can still be changed');
  // Also in a plan that has ended: the phone was offline.
  await as(coach, () => q(`update public.running_plans set status = 'ended' where id = $1`, [plan.id]));
  await logRun(plan, weeks[0].runs[0]);
});

await test('sent twice', async () => {
  const plan = await publish(await client(), weeksOf(1));
  const [planned] = plan.weeks[0].runs;
  const id = await logRun(plan, planned);
  await refused(logRun(plan, planned, { id }), '23505', 'the same log again');
  await refused(logRun(plan, planned), '23505', 'another log of the same run');
  assert.equal((await rows('select count(*)::int as n from public.run_logs where plan_id = $1', [plan.id]))[0].n, 1);
});

await test('limits', async () => {
  const user = await client();
  const plan = await publish(user, weeksOf(1));
  const [planned, second] = plan.weeks[0].runs;
  const bad = { distance_km: [0.05, 101], duration_seconds: [59, 36001], average_heart_rate: [39, 231], effort: [0, 11], pain: ['bad'], pain_where: ['x'.repeat(201)], notes: ['x'.repeat(2001)], week_number: [0, 25], date: ['infinity', '-infinity'],
    // What was planned is a run as a plan has it, and the one that is logged: both apps read its day, and nobody can mend it later.
    planned: [['a list'], {}, { ...planned, day: 8 }, { ...planned, day: undefined }, { ...planned, minutes: null }, { ...planned, id: second.id }, { ...planned, id: undefined }, { ...planned, more: 'x'.repeat(6000) }] };
  for (const [column, values] of Object.entries(bad)) for (const value of values) await refused(logRun(plan, planned, { [column]: value }), '23514', `${column} ${String(value).slice(0, 10)}`);
  await logRun(plan, planned, { distance_km: 0.1, duration_seconds: 60, average_heart_rate: 40, effort: 1, pain: 'severe', pain_where: 'x'.repeat(200), notes: 'x'.repeat(2000) });
  const last = await logRun(plan, second, { distance_km: 100, duration_seconds: 36000, average_heart_rate: null, effort: 10, notes: null });
  await refused(as(user, () => q('update public.run_logs set distance_km = 0 where id = $1', [last])), '23514', 'a correction');
  await refused(as(user, () => q(`update public.run_logs set date = 'infinity' where id = $1`, [last])), '23514', 'a correction of the day');
  for (const body of ['   ', '', 'x'.repeat(2001)]) await refused(reply(last, user, body), '23514', 'a reply');
});

// ---------------------------------------------------------------- who
await test('who may do what', async () => {
  const [me, them] = [await client(), await client({ by: other })];
  const plan = await publish(me, weeksOf(2));
  const theirs = await publish(them, weeksOf(1), { by: other });
  const log = await logRun(plan, plan.weeks[0].runs[0]);
  const unanswered = await logRun(plan, plan.weeks[0].runs[1]);
  const theirLog = await logRun(theirs, theirs.weeks[0].runs[0]);
  await reply(log, me);
  const people = { client: me, 'another client': them, 'their coach': coach, 'another coach': other, admin, anon: null };
  /** Whether this person may: rows came back or changed. Nothing is kept. */
  const may = async (user, sql, params = []) => {
    try { return (await as(user, () => q(sql, params), { keep: false })).rowCount > 0; } catch (error) { assert.equal(error.code, '42501', `${sql.slice(0, 60)}: ${error.message}`); return false; }
  };
  const newLog = (user) => { const row = logRow(plan, plan.weeks[1].runs[0], { user_id: user ?? me }); return [LOG, Object.values({ ...row, planned: JSON.stringify(row.planned) })]; };
  const table = {
    running_plans: {
      read: ['client their-coach admin', () => ['select 1 from public.running_plans where id = $1', [plan.id]]],
      insert: ['their-coach admin', () => [`insert into public.running_plans (user_id, first_monday, weeks, status) values ($1, $2, $3, 'ended')`, [me, monday, JSON.stringify(weeksOf(1))]]],
      update: ['their-coach admin', () => [`update public.running_plans set status = 'ended' where id = $1`, [plan.id]]],
      delete: ['', () => ['delete from public.running_plans where id = $1', [plan.id]]],
    },
    run_logs: {
      read: ['client their-coach admin', () => ['select 1 from public.run_logs where id = $1', [log]]],
      insert: ['client', () => newLog(me)],
      update: ['client', () => [`update public.run_logs set notes = 'Corrected' where id = $1`, [log]]],
      delete: ['', () => ['delete from public.run_logs where id = $1', [log]]],
    },
    run_replies: {
      read: ['client their-coach admin', () => ['select 1 from public.run_replies where run_log_id = $1', [log]]],
      insert: ['their-coach', (who) => ['insert into public.run_replies (run_log_id, client_id, coach_id, body) values ($1, $2, $3, $4)', [unanswered, me, who ?? coach, 'x']]],
      update: ['their-coach', () => [`update public.run_replies set body = 'Edited' where run_log_id = $1`, [log]]],
      delete: ['their-coach', () => ['delete from public.run_replies where run_log_id = $1', [log]]],
    },
  };
  for (const [name, does] of Object.entries(table)) for (const [what, [who, sql]] of Object.entries(does)) for (const [person, user] of Object.entries(people)) {
    assert.equal(await may(user, ...sql(user)), who.split(' ').includes(person.replaceAll(' ', '-')), `${person}: ${what} ${name}`);
  }
  // A log is the client's own, for a plan of their own, and what was planned stays as they saw it.
  assert.equal(await may(them, ...newLog(them)), false, 'a log for somebody else\'s plan');
  for (const set of [`planned = '{}'`, 'plan_id = plan_id', 'run_id = gen_random_uuid()', 'user_id = user_id', 'week_number = 2', `created_at = now()`]) {
    assert.equal(await may(me, `update public.run_logs set ${set} where id = $1`, [log]), false, `rewriting ${set}`);
  }
  // A reply is the coach's own, for a run of that client.
  const say = (values) => may(coach, 'insert into public.run_replies (run_log_id, client_id, coach_id, body) values ($1, $2, $3, $4)', values);
  assert.equal(await say([unanswered, me, other, 'x']), false, 'in another coach\'s name');
  assert.equal(await say([theirLog, me, coach, 'x']), false, 'under a run of another client');
  assert.equal(await say([theirLog, them, coach, 'x']), false, 'to a client who isn\'t theirs');
  assert.equal(await may(coach, 'update public.run_replies set coach_id = $1 where run_log_id = $2', [other, log]), false, 'passing it to another coach');
  assert.equal(await may(coach, 'insert into public.running_plans (user_id, first_monday, weeks, status, created_by) values ($1, $2, $3, $4, $5)', [me, monday, JSON.stringify(weeksOf(1)), 'ended', other]), false, 'a plan in another coach\'s name');
  // The dashboard saves a reply as an upsert.
  assert.equal(await may(coach, `insert into public.run_replies (run_log_id, client_id, coach_id, body) values ($1, $2, $3, 'Again')
    on conflict (run_log_id) do update set client_id = excluded.client_id, coach_id = excluded.coach_id, body = excluded.body`, [log, me, coach]), true, 'saving a reply again');
  // Publishing: their coach and an admin. Everyone else is refused, not only left without an effect.
  for (const [person, user] of Object.entries(people)) {
    const start = () => as(user, () => q('select * from public.start_running_plan($1, $2, $3, $4)', [me, monday, JSON.stringify(weeksOf(1)), plan.id]), { keep: false });
    if (['their coach', 'admin'].includes(person)) assert.equal((await start()).rowCount, 1, person); else await refused(start(), '42501', `${person} publishes`);
  }
  await refused(publish(null, weeksOf(1)), '42501', 'a plan for nobody');
  const stranger = randomUUID();
  await refused(publish(me, weeksOf(1), { by: stranger }), '42501', 'someone without a row, for whom is_admin() is null');
});

await test('another coach', async () => {
  const user = await client();
  const plan = await publish(user, weeksOf(1));
  const log = await logRun(plan, plan.weeks[0].runs[0]);
  await reply(log, user, 'From the first coach');
  await q('update public.users set coach_id = $1 where id = $2', [other, user]);
  const sees = (who) => as(who, async () => [
    (await q('select 1 from public.running_plans where user_id = $1', [user])).rowCount, (await q('select 1 from public.run_logs where user_id = $1', [user])).rowCount,
    (await rows('select body from public.run_replies where client_id = $1', [user])).map((r) => r.body).join()]);
  assert.deepEqual(await sees(other), [1, 1, 'From the first coach']);
  assert.deepEqual(await sees(coach), [0, 0, '']);
  // The new coach goes on from there, in their own name.
  await as(other, () => q(`insert into public.run_replies (run_log_id, client_id, coach_id, body) values ($1, $2, $3, 'From the second')
    on conflict (run_log_id) do update set client_id = excluded.client_id, coach_id = excluded.coach_id, body = excluded.body`, [log, user, other]));
  assert.deepEqual(await rows('select coach_id, body from public.run_replies where run_log_id = $1', [log]), [{ coach_id: other, body: 'From the second' }]);
  assert.equal(await change(plan, [...plan.weeks, week(run(1))], { by: other }), 1);
});

await test('times are kept', async () => {
  const user = await client();
  const plan = await publish(user, weeksOf(1));
  const log = await logRun(plan, plan.weeks[0].runs[0]);
  await reply(log, user);
  const stamps = async () => (await rows('select l.created_at as l1, l.updated_at as l2, r.created_at as r1, r.updated_at as r2 from public.run_logs l join public.run_replies r on r.run_log_id = l.id where l.id = $1', [log]))[0];
  const before = await stamps();
  await as(user, () => q(`update public.run_logs set notes = 'x' where id = $1`, [log]));
  await as(coach, () => q(`update public.run_replies set body = 'x', updated_at = '2020-01-01' where run_log_id = $1`, [log]));
  const after = await stamps();
  assert.deepEqual([+after.l1, +after.r1], [+before.l1, +before.r1]);
  assert.ok(after.l2 > before.l2 && after.r2 > before.r2);
});

// ---------------------------------------------------------------- what follows from a run
await test('alerts', async () => {
  const before = (await alerts(coach)).length;
  const user = await client({ name: 'Mira Test' });
  const plan = await publish(user, weeksOf(2));
  const [first, second] = plan.weeks[0].runs;
  const log = await logRun(plan, first);
  const hurt = await logRun(plan, second, { pain: 'moderate', pain_where: 'Left knee' });
  const link = (planned) => `/clients/${user}/training?view=running&run=${planned.id}`;
  const mine = async () => (await alerts(coach)).slice(before);
  assert.deepEqual(await mine(), [
    { kind: 'run_logged', title: 'Mira Test logged a run', body: '', data: { client_id: user, run_log_id: log, url: link(first) }, dedupe_key: `run:${log}` },
    { kind: 'run_logged', title: 'Mira Test reported pain on a run (moderate)', body: '', data: { client_id: user, run_log_id: hurt, url: link(second) }, dedupe_key: `run:${hurt}` },
  ]);
  const correct = (id, set) => as(user, () => q(`update public.run_logs set ${set} where id = $1`, [id]));
  await correct(log, `notes = 'Later'`);
  await correct(hurt, `pain = 'severe'`);
  assert.equal((await mine()).length, 2, 'a correction says nothing');
  await correct(log, `pain = 'mild'`);
  assert.deepEqual((await mine()).at(-1), { kind: 'run_logged', title: 'Mira Test reported pain on a run (mild)', body: '', data: { client_id: user, run_log_id: log, url: link(first) }, dedupe_key: `run-pain:${log}` });
  await correct(log, `pain = 'none'`);
  await correct(log, `pain = 'mild'`);
  assert.equal((await mine()).length, 3, 'pain added again is no news');

  // The client hears of the plan and of the first reply, once.
  await reply(log, user);
  await as(coach, () => q(`update public.run_replies set body = 'Edited' where run_log_id = $1`, [log]));
  const [plans, replies] = [(await alerts(user)).filter((a) => a.kind === 'plan_updated'), (await alerts(user)).filter((a) => a.kind === 'run_reply')];
  assert.deepEqual(replies, [{ kind: 'run_reply', title: 'Your coach replied about your run', body: '', data: { url: '/plans', view: 'running', run_log_id: log }, dedupe_key: `run-reply:${log}` }]);
  assert.equal(plans.length, 1);
  const quiet = await client();
  const theirPlan = await publish(quiet, weeksOf(1));
  await q('delete from public.notifications where user_id = $1', [quiet]);
  await as(coach, () => q(`update public.running_plans set status = 'ended' where id = $1`, [theirPlan.id]));
  assert.deepEqual(await alerts(quiet), [], 'ending a plan is no new plan');

  // Without a name, and without a coach.
  const unnamed = await client({ name: '' });
  await logRun(await publish(unnamed, weeksOf(1)), run(2));
  assert.equal((await alerts(coach)).at(-1).title, 'A client logged a run');
  const total = (await rows('select count(*)::int as n from public.notifications'))[0].n;
  const alone = await client({ by: null });
  await logRun(await publish(alone, weeksOf(1), { by: admin }), run(2));
  assert.equal((await rows(`select count(*)::int as n from public.notifications where kind = 'run_logged'`))[0].n, (await rows(`select count(*)::int as n from public.notifications where kind = 'run_logged' and user_id = any($1)`, [[coach, other]]))[0].n);
  assert.equal((await rows('select count(*)::int as n from public.notifications'))[0].n, total + 1, 'only the new client\'s own "plan updated"');
});

await test('the first run starts the program', async () => {
  const user = await client({ start: null });
  const plan = await publish(user, weeksOf(1));
  await logRun(plan, plan.weeks[0].runs[0], { date: day(-3) });
  const start = async () => (await rows('select package_start_date from public.users where id = $1', [user]))[0].package_start_date;
  assert.equal(await start(), day(-3));
  await logRun(plan, plan.weeks[0].runs[1], { date: day(0) });
  assert.equal(await start(), day(-3));
});

await test('deleting the client, and deleting the coach', async () => {
  const count = async (user) => (await rows(`select (select count(*)::int from public.running_plans where user_id = $1) as plans, (select count(*)::int from public.run_logs where user_id = $1) as logs,
    (select count(*)::int from public.run_replies where client_id = $1) as replies`, [user]))[0];
  const make = async (by) => {
    const user = await client({ by });
    const ended = await publish(user, weeksOf(1), { by });
    const log = await logRun(ended, ended.weeks[0].runs[0]);
    await reply(log, user, 'x', by);
    const active = await publish(user, weeksOf(1), { by });
    return { user, plans: [ended.id, active.id], log };
  };
  const gone = await make(coach);
  assert.deepEqual(await count(gone.user), { plans: 2, logs: 1, replies: 1 });
  await q('delete from public.users where id = $1', [gone.user]);
  assert.deepEqual(await count(gone.user), { plans: 0, logs: 0, replies: 0 });

  const leaving = randomUUID();
  await q(`insert into public.users (id, role) values ($1, 'coach')`, [leaving]);
  const kept = await make(leaving);
  await q('delete from public.users where id = $1', [leaving]);
  assert.deepEqual(await count(kept.user), { plans: 2, logs: 1, replies: 1 });
  assert.deepEqual(await rows('select status, created_by, ended_on from public.running_plans where user_id = $1 order by status', [kept.user]), [{ status: 'active', created_by: null, ended_on: null }, { status: 'ended', created_by: null, ended_on: today }]);
  assert.deepEqual(await rows('select coach_id, body from public.run_replies where run_log_id = $1', [kept.log]), [{ coach_id: null, body: 'x' }]);
});

await test('nobody can call the trigger functions', async () => {
  const functions = (await rows(`select distinct t.tgfoid::regprocedure::text as name from pg_trigger t where not t.tgisinternal and t.tgrelid::regclass::text in ('running_plans', 'run_logs', 'run_replies')`)).map((r) => r.name);
  assert.ok(functions.length >= 5, functions.join());
  for (const name of functions.filter((f) => !/notify_client_plan_updated|start_program/.test(f))) for (const role of ['authenticated', 'anon']) {
    assert.equal((await rows('select has_function_privilege($1, $2, $3) as may', [role, name, 'execute']))[0].may, false, `${role} ${name}`);
  }
  for (const name of ['public.start_running_plan(uuid, date, jsonb, uuid)']) {
    assert.deepEqual((await rows(`select has_function_privilege('authenticated', $1, 'execute') as signed_in, has_function_privilege('anon', $1, 'execute') as anon`, [name]))[0], { signed_in: true, anon: false });
  }
});

// ---------------------------------------------------------------- the file itself, and docs/review/2026-12-27-migration-22-running-plans-runbook.md
const boxes = Object.fromEntries([...read('docs/review/2026-12-27-migration-22-running-plans-runbook.md').matchAll(/<!-- run: ([\w-]+) -->\s*```sql\n([\s\S]*?)```/g)].map((m) => [m[1], m[2]]));
/** Runs a box or a file as the SQL editor does and gives the rows of its last statement. */
const box = async (sql) => { const out = await db.query(sql); return (Array.isArray(out) ? out.at(-1) : out).rows; };
const inOne = async (sql) => { await q('begin'); try { await db.query(sql); await q('commit'); } catch (error) { await q('rollback'); throw error; } };
const EXPECTED = {
  tables: [{ table: 'run_logs', row_security: true }, { table: 'run_replies', row_security: true }, { table: 'running_plans', row_security: true }],
  policies: [
    ['run_logs', 'INSERT', 'insert: owner, for their own plan'], ['run_logs', 'SELECT', 'read: owner, coach, admin'], ['run_logs', 'UPDATE', 'update: owner'],
    ['run_replies', 'DELETE', 'delete: coach'], ['run_replies', 'INSERT', 'insert: coach, as themselves'], ['run_replies', 'SELECT', 'read: owner, coach, admin'], ['run_replies', 'UPDATE', 'update: coach, as themselves'],
    ['running_plans', 'INSERT', 'insert: coach, admin, as themselves'], ['running_plans', 'SELECT', 'read: owner, coach, admin'], ['running_plans', 'UPDATE', 'update: coach, admin'],
  ].map(([table, does, rule]) => ({ table, does, rule })),
  triggers: [
    ['run_logs', 'notify_coach_run'], ['run_logs', 'run_logs_start_program'], ['run_logs', 'run_logs_touch'],
    ['run_replies', 'notify_client_run_reply'], ['run_replies', 'run_replies_touch'],
    ['running_plans', 'notify_client_plan_updated'], ['running_plans', 'running_plans_guard'],
  ].map(([table, trigger]) => ({ table, trigger, is_on: true, closed_to_the_apps: true })),
};
const checks = async () => {
  assert.deepEqual(await box(boxes.tables), EXPECTED.tables);
  assert.deepEqual(await box(boxes.policies), EXPECTED.policies);
  assert.deepEqual(await box(boxes.triggers), EXPECTED.triggers);
  assert.deepEqual(await box(boxes['the-rest']), [{ published: true, signed_in_can_publish: true, closed_to_strangers: true }]);
};
// As migrations 16 and 20 leave them. The stub's functions are open to everyone, as Supabase makes them.
await q('revoke execute on function public.notify_client_plan_updated(), public.start_program_on_first_workout() from public, anon, authenticated');

await test('a second run of the migration is harmless', async () => {
  const everything = async () => rows(`select (select jsonb_agg(p order by id) from public.running_plans p) as plans, (select jsonb_agg(l order by id) from public.run_logs l) as logs, (select jsonb_agg(r order by run_log_id) from public.run_replies r) as replies`);
  const before = await everything();
  await inOne(migration);
  assert.deepEqual(await everything(), before);
  await checks();
  const user = await client();
  const plan = await publish(user, weeksOf(1));
  const n = (await alerts(coach)).length;
  await logRun(plan, plan.weeks[0].runs[0]);
  assert.equal((await alerts(coach)).length, n + 1, 'still one alert');
});

await test('the rollback removes it all, twice, and what was logged can be put back', async () => {
  const counts = async (schema) => (await rows(`select (select count(*)::int from ${schema}.running_plans) as plans, (select count(*)::int from ${schema}.run_logs) as logs, (select count(*)::int from ${schema}.run_replies) as replies`))[0];
  const before = await counts('public');
  assert.ok(before.logs > 0 && before.replies > 0);
  const others = async () => (await rows(`select (select count(*)::int from public.users) as users, (select count(*)::int from public.notifications) as notifications`))[0];
  const rest = await others();
  await inOne(rollbackFile);
  assert.deepEqual(await box(boxes['is-off']), [{ removed: true }]);
  await inOne(rollbackFile);
  assert.deepEqual(await box(boxes['is-off']), [{ removed: true }]);
  assert.deepEqual(await rows(`select proname from pg_proc where pronamespace = 'public'::regnamespace and proname ~ 'run'`), []);
  assert.ok((await rows(`select to_regprocedure('public.notify_client_plan_updated()') is not null and to_regprocedure('public.start_program_on_first_workout()') is not null as ok`))[0].ok, 'the older functions stay');
  assert.deepEqual(await others(), rest);
  assert.deepEqual(await counts('rollback_22'), before, 'a private copy');
  for (const role of ['authenticated', 'anon']) assert.equal((await rows(`select has_schema_privilege($1, 'rollback_22', 'usage') as may`, [role]))[0].may, false, role);
  // Applied again: the lines of the rollback's head put it all back, and send nothing.
  await inOne(migration);
  await checks();
  const restore = rollbackFile.split('-- RESTORE').at(1).split('-- (end of restore)')[0].split('\n').slice(1).map((line) => line.replace(/^-- ?/, '')).join('\n');
  await inOne(restore);
  assert.deepEqual(await counts('public'), before);
  assert.deepEqual(await others(), rest);
  await checks();
  // Nothing was logged: nothing is kept either.
  await q('drop schema rollback_22 cascade');
  await q('delete from public.running_plans');
  await inOne(rollbackFile);
  assert.equal((await rows(`select to_regnamespace('rollback_22') is null as gone`))[0].gone, true);
});

await test('the runbook: every query of it, in order', async () => {
  assert.deepEqual(Object.keys(boxes), ['look', 'tables', 'policies', 'triggers', 'the-rest', 'is-off']);
  assert.deepEqual(await box(boxes.look), [{ already_there: false, needs_are_met: true }]);
  await inOne(migration);
  assert.deepEqual(await box(boxes.look), [{ already_there: true, needs_are_met: true }]);
  await checks();
  // The checks notice what is wrong.
  await q('alter table public.run_logs disable row level security');
  await q('alter table public.run_logs disable trigger notify_coach_run');
  await q('alter publication supabase_realtime drop table public.run_logs');
  assert.equal((await box(boxes.tables))[0].row_security, false);
  assert.equal((await box(boxes.triggers))[0].is_on, false);
  assert.equal((await box(boxes['the-rest']))[0].published, false);
  await inOne(rollbackFile);
  assert.deepEqual(await box(boxes['is-off']), [{ removed: true }]);
});

await db.end();
if (failed > 0) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
