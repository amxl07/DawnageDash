// SQL tests for migration 17 (workout details), on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/workout-details.mjs
// Loads the Supabase stub, inserts a pre-existing log, applies the migration (so its backfill runs), then
// runs each test inside a transaction that is rolled back. Ends by checking the rollback file.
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

const db = new pg.Client({ connectionString: url });
await db.connect();
const id = { A: randomUUID(), B: randomUUID(), C1: randomUUID(), C2: randomUUID(), ADM: randomUUID() };
const q = (sql, params) => db.query(sql, params);

await q(read('scripts/db-tests/local-supabase-stub.sql'));
await q(`insert into public.users (id, role, coach_id) values ($1,'client',$3), ($2,'client',$4), ($3,'coach',null), ($4,'coach',null), ($5,'admin',null)`,
  [id.A, id.B, id.C1, id.C2, id.ADM]);

const legacy = (exercises) => JSON.stringify(exercises.map(([name, sets]) => ({
  exercise: name, sets: sets.map(([weight, reps], index) => ({ setNumber: index + 1, reps: String(reps), weight: String(weight), rpe: '' })),
})));
const v2 = (exercises, extra = {}) => JSON.stringify({
  version: 2, planDayNumber: 1, ...extra,
  exercises: exercises.map((exercise) => ({
    name: exercise.name, tracking: exercise.tracking ?? 'weight-reps',
    sets: exercise.sets.map((set, index) => ({ setNumber: index + 1, reps: '', weight: '', rpe: '', completed: true, kind: 'work', ...set })),
  })),
});

// A log that exists before the migration: the backfill must derive it.
const preExisting = randomUUID();
await q(`insert into public.workout_logs (id, user_id, date, title, content) values ($1, $2, '2026-11-01', 'Old', $3)`,
  [preExisting, id.A, legacy([['Back Squat', [[80, 5], [80, 5]]]])]);

await q(read('sqlmigrationfiles/2026-12-02_17_workout_details.sql'));

const log = async (user, date, content, title = 'Workout') =>
  (await q(`insert into public.workout_logs (user_id, date, title, content) values ($1, $2, $3, $4) returning id`, [user, date, title, content])).rows[0].id;
const setsOf = async (logId) =>
  (await q(`select exercise_key, tracking, set_kind, reps, weight_kg::float as weight, duration_seconds, effort, completed, completed_at, is_best_yet
            from public.workout_log_sets where log_id = $1 order by exercise_order, set_number`, [logId])).rows;
const bestOf = async (user, key) =>
  (await q(`select to_char(l.date, 'YYYY-MM-DD') as date, s.weight_kg::float as weight, s.reps, s.duration_seconds as duration, s.set_kind, s.is_best_yet as best
            from public.workout_log_sets s join public.workout_logs l on l.id = s.log_id
            where s.user_id = $1 and s.exercise_key = $2 order by l.date, s.exercise_order, s.set_number`, [user, key])).rows;
const summary = async (logId) =>
  (await q(`select completed_sets, total_volume_kg::float as volume, plan_day_number, to_char(started_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as started,
            duration_seconds, session_effort from public.workout_logs where id = $1`, [logId])).rows[0];

async function as(user, work) {
  await q('set local role authenticated');
  await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: user, role: 'authenticated' })]);
  try { return await work(); } finally { await q('reset role'); }
}
async function denied(work) {
  await q('savepoint attempt');
  try { await work(); } catch (error) { await q('rollback to savepoint attempt'); return error.message; }
  await q('release savepoint attempt');
  return null;
}

let failed = 0;
async function test(name, work) {
  await q('begin');
  try { await work(); console.log(`ok - ${name}`); }
  catch (error) { failed += 1; console.log(`not ok - ${name}\n  ${String(error.stack).split('\n').slice(0, 4).join('\n  ')}`); }
  finally { await q('rollback'); }
}

await test('legacy arrays become sets, completed when reps and weight are filled', async () => {
  const logId = await log(id.A, '2026-12-01', legacy([['Bench  Press', [[60, 8], ['', '']]]]));
  const rows = await setsOf(logId);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => [row.exercise_key, row.tracking, row.set_kind, row.weight, row.reps, row.completed]),
    [['bench press', 'weight-reps', 'work', 60, 8, true], ['bench press', 'weight-reps', 'work', null, null, false]]);
});

await test('version 2 counts only completed sets and keeps effort and completedAt', async () => {
  const logId = await log(id.A, '2026-12-01', v2([{ name: 'Back squat', sets: [
    { reps: '5', weight: '100', effort: 'hard', completedAt: '2026-12-02T06:10:00.000Z' },
    { reps: '5', weight: '100', completed: false },
    { reps: '5', weight: '100', completed: 'true' },
  ] }]));
  const rows = await setsOf(logId);
  assert.deepEqual(rows.map((row) => [row.completed, row.effort]), [[true, 'hard'], [false, null], [false, null]]);
  assert.equal(rows[0].completed_at.toISOString(), '2026-12-02T06:10:00.000Z');
});

await test("summary columns match the app's volume and set count", async () => {
  const logId = await log(id.A, '2026-12-01', v2([{ name: 'Back squat', sets: [
    { reps: '10', weight: '40', kind: 'warmup' }, { reps: '5', weight: '100' }, { reps: '5', weight: '100', completed: false }, { reps: '8', weight: '' },
  ] }]));
  assert.deepEqual(await summary(logId), { completed_sets: 3, volume: 900, plan_day_number: 1, started: null, duration_seconds: null, session_effort: null });
  const legacyId = await log(id.A, '2026-12-02', legacy([['Row', [[50, 10], [50, 10]]]]));
  assert.equal((await summary(legacyId)).volume, 1000);
});

await test('session details come from content and are never invented', async () => {
  const logId = await log(id.A, '2026-12-01', v2([{ name: 'Row', sets: [{ reps: '8', weight: '40' }] }],
    { planDayNumber: 3, startedAt: '2026-12-01T06:00:00.000Z', finishedAt: '2026-12-01T06:52:14.000Z', durationSeconds: 3134, sessionEffort: 8 }));
  assert.deepEqual(await summary(logId), { completed_sets: 1, volume: 320, plan_day_number: 3, started: '2026-12-01T06:00:00', duration_seconds: 3134, session_effort: 8 });
  const plain = await log(id.A, '2026-12-02', legacy([['Row', [[40, 8]]]]));
  assert.deepEqual(await summary(plain), { completed_sets: 1, volume: 320, plan_day_number: null, started: null, duration_seconds: null, session_effort: null });
  await q(`update public.workout_logs set session_effort = 9, completed_sets = 99 where id = $1`, [plain]);
  assert.deepEqual(await summary(plain), { completed_sets: 1, volume: 320, plan_day_number: null, started: null, duration_seconds: null, session_effort: null });
});

await test('replaying the same content leaves one copy of each set', async () => {
  const first = await log(id.A, '2026-12-01', legacy([['Deadlift', [[120, 5]]]]));
  const second = await log(id.A, '2026-12-03', legacy([['Deadlift', [[130, 5], [130, 5]]]]));
  const before = await bestOf(id.A, 'deadlift');
  await q(`update public.workout_logs set content = content where id = $1`, [second]);
  await q(`update public.workout_logs set content = content where id = $1`, [second]);
  assert.equal((await setsOf(second)).length, 2);
  assert.deepEqual(await bestOf(id.A, 'deadlift'), before);
  assert.equal((await setsOf(first)).length, 1);
});

await test('junk values never fail a save', async () => {
  const logId = await log(id.A, '2026-12-01', v2([{ name: 'Curl', sets: [
    { reps: '8-10', weight: '60kg', completedAt: '2026-13-45', effort: 'very hard' },
    { reps: '1e309', weight: '1e309' },
    { reps: '10000', weight: '999999.99' }, { reps: '10000', weight: '999999.99' },
  ] }], { durationSeconds: 99999999, sessionEffort: 11, startedAt: 'soon' }));
  const rows = await setsOf(logId);
  assert.deepEqual(rows.slice(0, 2).map((row) => [row.reps, row.weight, row.effort, row.completed_at]), [[null, null, null, null], [null, null, null, null]]);
  const derived = await summary(logId);
  assert.equal(derived.duration_seconds, null);
  assert.equal(derived.session_effort, null);
  assert.equal(derived.started, null);
  for (const content of ['Ran 5 km easy.', '{"version":2,', '[1, "x", null]', '{"version":2,"exercises":{}}', null]) {
    const textId = await log(id.A, '2026-12-02', content);
    assert.equal((await setsOf(textId)).length, 0);
    assert.equal((await summary(textId)).completed_sets, 0);
  }
});

await test('best yet: heavier, same weight more reps, first session never, warm-ups ignored, timed by duration', async () => {
  await log(id.A, '2026-12-01', legacy([['Squat', [[100, 5]]]]));
  await log(id.A, '2026-12-02', v2([{ name: 'Squat', sets: [{ weight: '100', reps: '5' }, { weight: '100', reps: '6' }, { weight: '105', reps: '1' }] }]));
  await log(id.A, '2026-12-03', v2([{ name: 'Squat', sets: [{ weight: '200', reps: '1', kind: 'warmup' }, { weight: '104', reps: '10' }, { weight: '110', reps: '1', completed: false }] }]));
  assert.deepEqual((await bestOf(id.A, 'squat')).map((row) => row.best), [false, false, true, true, false, false, false]);
  await log(id.A, '2026-12-01', v2([{ name: 'Plank', tracking: 'duration', sets: [{ duration: '60' }] }]));
  await log(id.A, '2026-12-02', v2([{ name: 'Plank', tracking: 'duration', sets: [{ duration: '65' }, { duration: '60' }] }]));
  assert.deepEqual((await bestOf(id.A, 'plank')).map((row) => row.best), [false, true, false]);
  await log(id.A, '2026-12-01', legacy([['Pull Up', [['', 8]]]]));
  assert.deepEqual((await bestOf(id.A, 'pull up')).map((row) => row.best), [false]);
});

await test('deleting the earlier best hands best yet to the next record', async () => {
  await log(id.A, '2026-12-01', legacy([['Press', [[50, 5]]]]));
  const peak = await log(id.A, '2026-12-02', legacy([['Press', [[60, 5]]]]));
  await log(id.A, '2026-12-03', legacy([['Press', [[55, 5]]]]));
  assert.deepEqual((await bestOf(id.A, 'press')).map((row) => row.best), [false, true, false]);
  await q(`update public.workout_logs set content = $2 where id = $1`, [peak, legacy([['Press', [[45, 5]]]])]);
  assert.deepEqual((await bestOf(id.A, 'press')).map((row) => row.best), [false, false, true]);
  await q(`delete from public.workout_logs where id = $1`, [peak]);
  assert.deepEqual((await bestOf(id.A, 'press')).map((row) => [row.date, row.best]), [['2026-12-01', false], ['2026-12-03', true]]);
});

await test('moving a log to another date or client recomputes both', async () => {
  await log(id.A, '2026-12-01', legacy([['Lunge', [[20, 10]]]]));
  const moved = await log(id.A, '2026-12-02', legacy([['Lunge', [[30, 10]]]]));
  await log(id.A, '2026-12-03', legacy([['Lunge', [[25, 10]]]]));
  await q(`update public.workout_logs set date = '2026-12-05' where id = $1`, [moved]);
  assert.deepEqual((await bestOf(id.A, 'lunge')).map((row) => [row.date, row.best]), [['2026-12-01', false], ['2026-12-03', true], ['2026-12-05', true]]);
  await q(`update public.workout_logs set user_id = $2 where id = $1`, [moved, id.B]);
  assert.deepEqual((await bestOf(id.A, 'lunge')).map((row) => row.best), [false, true]);
  assert.deepEqual((await bestOf(id.B, 'lunge')).map((row) => row.best), [false]);
});

await test('the owner and the assigned coach read sets; an admin reads all; another client sees no sets, directly or through the views', async () => {
  const logA = await as(id.A, () => log(id.A, '2026-12-01', legacy([['Row', [[40, 8]]]])));
  await log(id.B, '2026-12-01', legacy([['Row', [[50, 8]]]]));
  const count = async (user, sql) => as(user, async () => Number((await q(sql)).rows[0].n));
  const tables = ['public.workout_log_sets', 'public.workout_session_summary', 'public.exercise_best_over_time'];
  for (const table of tables) {
    const mine = `select count(*) as n from ${table} where user_id = '${id.A}'`;
    assert.equal(await count(id.A, mine) > 0, true, `${table}: owner`);
    assert.equal(await count(id.C1, mine) > 0, true, `${table}: assigned coach`);
    assert.equal(await count(id.C2, mine), 0, `${table}: other coach`);
    assert.equal(await count(id.B, mine), 0, `${table}: other client`);
    assert.equal(await count(id.ADM, `select count(*) as n from ${table}`) >= 2, true, `${table}: admin`);
  }
  assert.equal((await setsOf(logA)).length, 1, 'a client save goes through the trigger');
});

await test('nobody can insert, update or delete sets directly', async () => {
  const logId = await log(id.A, '2026-12-01', legacy([['Row', [[40, 8]]]]));
  for (const user of [id.A, id.C1, id.ADM]) {
    await as(user, async () => {
      assert.match(await denied(() => q(`insert into public.workout_log_sets (log_id, user_id, log_date, exercise_name, exercise_key, exercise_order, set_number, set_kind, tracking, completed)
        values ($1, $2, '2026-12-01', 'X', 'x', 9, 1, 'work', 'weight-reps', true)`, [logId, id.A])) ?? '', /permission denied/);
      assert.match(await denied(() => q(`update public.workout_log_sets set is_best_yet = true`)) ?? '', /permission denied/);
      assert.match(await denied(() => q(`delete from public.workout_log_sets`)) ?? '', /permission denied/);
      assert.match(await denied(() => q(`select public.recompute_best_yet($1, '{row}')`, [id.A])) ?? '', /permission denied/);
    });
  }
});

await test('backfill derives every existing log once', async () => {
  assert.equal((await setsOf(preExisting)).length, 2);
  assert.deepEqual(await summary(preExisting), { completed_sets: 2, volume: 800, plan_day_number: null, started: null, duration_seconds: null, session_effort: null });
});

await test('rollback removes everything the migration added', async () => {
  await q(read('sqlmigrationfiles/rollback/2026-12-02_17_workout_details.rollback.sql'));
  const leftovers = (await q(`
    select 'table' as kind, table_name as name from information_schema.tables where table_schema = 'public' and table_name in ('workout_log_sets', 'workout_session_summary', 'exercise_best_over_time')
    union all select 'column', column_name from information_schema.columns where table_schema = 'public' and table_name = 'workout_logs'
      and column_name in ('started_at', 'finished_at', 'duration_seconds', 'session_effort', 'completed_sets', 'total_volume_kg', 'plan_day_number')
    union all select 'function', proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
      and proname in ('workout_number', 'workout_timestamptz', 'workout_sets_from_content', 'workout_session_from_content', 'workout_logs_derive', 'recompute_best_yet', 'workout_logs_sets_sync', 'workout_logs_sets_remove')
    union all select 'trigger', tgname from pg_trigger where tgrelid = 'public.workout_logs'::regclass and not tgisinternal`)).rows;
  assert.deepEqual(leftovers, []);
  assert.equal((await q(`select count(*)::int as n from public.workout_logs where id = $1 and content is not null`, [preExisting])).rows[0].n, 1);
});

await db.end();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
