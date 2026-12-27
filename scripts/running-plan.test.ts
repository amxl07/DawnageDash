import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  copyWeek, paceIsOdd, paceText, planProblems, runDate, runState, targetText, weekFacts, weekNow, weekRange,
  type PlannedRun, type RunLog, type RunningPlan, type RunWeek,
} from '../shared/running-plan';

let made = 0;
const newId = () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`;
const run = (day: number, over: Partial<PlannedRun> = {}): PlannedRun => ({ id: newId(), day, type: 'Zone 2', minutes: 25, km: null, intensity: null, effort: 4, note: null, ...over });
const week = (...runs: PlannedRun[]): RunWeek => ({ note: null, runs });
const plan = (over: Partial<RunningPlan> = {}): RunningPlan => ({
  id: 'plan', user_id: 'client', first_monday: '2026-12-28', weeks: Array.from({ length: 8 }, () => week(run(2), run(4))),
  status: 'active', ended_on: null, revision: 1, created_at: '2026-12-27T10:00:00Z', updated_at: '2026-12-27T10:00:00Z', ...over,
});
const log = (over: Partial<RunLog> = {}): RunLog => ({
  id: newId(), user_id: 'client', plan_id: 'plan', run_id: newId(), week_number: 1, planned: run(2), date: '2026-12-29', distance_km: 4, duration_seconds: 1620,
  average_heart_rate: null, effort: 5, pain: 'none', pain_where: null, notes: null, created_at: '2026-12-29T10:00:00Z', updated_at: '2026-12-29T10:00:00Z', ...over,
});

test('a run’s date and a week’s days', () => {
  assert.equal(runDate('2026-12-28', 1, 2), '2026-12-29');
  assert.equal(runDate('2026-12-28', 2, 7), '2027-01-10');
  assert.deepEqual(weekRange('2026-12-28', 1), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(weekRange('2026-02-23', 1), { from: '2026-02-23', to: '2026-03-01' });
});

test('weekNow: before, during and after', () => {
  const days = { '2026-12-01': 0, '2026-12-27': 0, '2026-12-28': 1, '2027-01-03': 1, '2027-01-04': 2, '2027-02-21': 8, '2027-02-22': 9, '2027-12-01': 9 };
  for (const [today, now] of Object.entries(days)) assert.equal(weekNow(plan(), today), now, today);
});

test('runState', () => {
  const p = plan();
  const [tuesday] = p.weeks[0].runs;
  const states = (at: RunningPlan, days: string[], logged = false) => days.map((today) => runState(at, 1, tuesday, logged, today));
  // The week is Mon 28 Dec to Sun 3 Jan. A run not done on its day can still be done until the Sunday is over.
  assert.deepEqual(states(p, ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2027-01-03', '2027-01-04']), ['planned', 'planned', 'today', 'planned', 'planned', 'missed']);
  assert.deepEqual(states(p, ['2026-12-27', '2026-12-29', '2027-01-04'], true), ['done', 'done', 'done']);
  // Ended on the Sunday: the week wasn't over. Ended on the Monday: it was.
  const ended = (ended_on: string) => plan({ weeks: p.weeks, status: 'ended', ended_on });
  assert.deepEqual(states(ended('2026-12-29'), ['2026-12-29', '2027-03-01']), ['stopped', 'stopped']);
  assert.deepEqual(states(ended('2027-01-03'), ['2027-01-03', '2027-03-01']), ['stopped', 'stopped']);
  assert.deepEqual(states(ended('2027-01-04'), ['2027-01-04', '2027-03-01']), ['missed', 'missed']);
  assert.deepEqual(states(ended('2026-12-29'), ['2027-03-01'], true), ['done']);
});

test('targetText', () => {
  assert.deepEqual([{ minutes: 25, km: null }, { minutes: null, km: 5 }, { minutes: null, km: 7.5 }].map(targetText), ['25 min', '5 km', '7.5 km']);
});

test('pace', () => {
  assert.equal(paceText(4, 1620), '6:45 /km');
  assert.equal(paceText(1, 419.6), '7:00 /km');
  assert.equal(paceText(1, 305), '5:05 /km');
  for (const [km, seconds] of [[0, 100], [-1, 100], [4, 0], [4, -5], [NaN, 100]]) assert.equal(paceText(km, seconds), null, `${km} km in ${seconds} s`);
  assert.deepEqual([179, 180, 720, 721].map((seconds) => paceIsOdd(1, seconds)), [true, false, false, true]);
  // What is shown and what is asked about agree: this one is shown as 3:00.
  assert.equal(paceIsOdd(1, 179.6), false);
  assert.equal(paceIsOdd(0, 100), false, 'no pace, nothing to ask');
});

test('weekFacts counts and averages, also numbers that come as text', () => {
  const [a, b, c] = [run(1), run(3), run(5)];
  const logs = [log({ run_id: a.id, distance_km: '5.20' as unknown as number, effort: 5, pain: 'mild' }), log({ run_id: b.id, distance_km: '4.05' as unknown as number, effort: 4 })];
  assert.deepEqual(weekFacts(week(a, b, c), logs), { planned: 3, done: 2, km: 9.3, averageEffort: 4.5, pain: 1 });
  assert.deepEqual(weekFacts(week(a), []), { planned: 1, done: 0, km: 0, averageEffort: null, pain: 0 });
  assert.equal(weekFacts(week(a, b), [log({ run_id: a.id, effort: 4 }), log({ run_id: b.id, effort: 5 }), log({ effort: 5 })]).averageEffort, 4.7);
  // A run that left the plan after it was logged still is one of the week's runs.
  assert.deepEqual(weekFacts(week(a), [log({ distance_km: 3 })]), { planned: 2, done: 1, km: 3, averageEffort: 5, pain: 0 });
});

test('copyWeek keeps logged runs', () => {
  const [tuesday, thursday] = [run(2, { minutes: 30 }), run(4, { type: 'Long' })];
  const [logged, friday] = [run(2, { minutes: 20 }), run(5)];
  const weeks = [week(tuesday, thursday), week(run(1), run(6)), { note: 'Easy week', runs: [logged, friday] }];
  const before = structuredClone(weeks);
  const copied = copyWeek(weeks, 1, new Set([logged.id]), newId);
  assert.deepEqual(weeks, before, 'what it is given stays');
  assert.deepEqual(copied[0], weeks[0]);
  assert.deepEqual(copied[1].runs.map(({ id: _id, ...rest }) => rest), weeks[0].runs.map(({ id: _id, ...rest }) => rest));
  assert.equal(copied[2].note, 'Easy week');
  assert.deepEqual(copied[2].runs[0], logged);
  assert.deepEqual(copied[2].runs.map((r) => [r.day, r.type, r.minutes]), [[2, 'Zone 2', 20], [4, 'Long', 25]]);
  const ids = copied.flatMap((w) => w.runs.map((r) => r.id));
  assert.equal(new Set(ids).size, 6);
  // From a week in the middle: the weeks before it stay as they are, and its own logged run is copied like the others.
  const later = copyWeek(weeks, 2, new Set([weeks[1].runs[0].id]), newId);
  assert.deepEqual(later.slice(0, 2), weeks.slice(0, 2));
  assert.deepEqual(later[2].runs.map((r) => r.day), [1, 6]);
  assert.ok(!later[2].runs.some((r) => weeks[1].runs.some((o) => o.id === r.id)));
  assert.deepEqual(copyWeek(weeks, 3, new Set(), newId), weeks, 'the last week has none after it');
});

test('copyWeek: a run stays the same run when a copy takes its place', () => {
  // A client who is offline logs it by its old id: it must still be a run of the plan.
  const weeks = [week(run(2, { minutes: 30 }), run(4)), week(run(2), run(6))];
  const [, second] = copyWeek(weeks, 1, new Set(), newId);
  assert.deepEqual(second.runs[0], { ...weeks[0].runs[0], id: weeks[1].runs[0].id });
  assert.ok(![...weeks[0].runs, ...weeks[1].runs].some((r) => r.id === second.runs[1].id), 'a run on a new day has a new id');
  // Two runs on one day, which can't be published yet, still get different ids.
  const twice = copyWeek([week(run(2), run(2)), week(run(2))], 1, new Set(), newId)[1].runs.map((r) => r.id);
  assert.equal(new Set(twice).size, 2);
});

test('planProblems: the rules of the database, in words', () => {
  assert.deepEqual(planProblems(plan().weeks), []);
  assert.deepEqual(planProblems([week(...[7, 1, 2, 3, 4, 5, 6].map((day) => run(day))), week()]), []);
  assert.deepEqual(planProblems([{ note: 'x'.repeat(500), runs: [run(1, { type: 'x'.repeat(40), minutes: 600, intensity: 'x'.repeat(100), effort: 10, note: 'x'.repeat(500) }), run(2, { minutes: null, km: 0.1, effort: null }), run(3, { minutes: null, km: 100, effort: 1 })] }]), []);
  const only = (weeks: RunWeek[]) => { const found = planProblems(weeks); assert.equal(found.length, 1, JSON.stringify(found)); assert.ok(found[0].message); return [found[0].week, found[0].runId, found[0].field]; };
  assert.deepEqual(only([]), [1, null, 'plan']);
  assert.deepEqual(only(Array.from({ length: 25 }, () => week(run(1)))), [25, null, 'plan']);
  assert.deepEqual(only([week(), week()]), [1, null, 'plan']);
  const bad: [Partial<PlannedRun>, string][] = [
    [{ day: 0 }, 'day'], [{ day: 8 }, 'day'], [{ day: 1.5 }, 'day'],
    [{ type: '' }, 'type'], [{ type: ' \n ' }, 'type'], [{ type: 'x'.repeat(41) }, 'type'],
    [{ km: 5 }, 'amount'], [{ minutes: null }, 'amount'], [{ minutes: 0 }, 'amount'], [{ minutes: 601 }, 'amount'], [{ minutes: 25.5 }, 'amount'], [{ minutes: NaN }, 'amount'],
    [{ minutes: null, km: 0.05 }, 'amount'], [{ minutes: null, km: 101 }, 'amount'],
    [{ effort: 0 }, 'effort'], [{ effort: 11 }, 'effort'], [{ effort: 4.5 }, 'effort'],
    [{ intensity: 'x'.repeat(101) }, 'intensity'], [{ note: 'x'.repeat(501) }, 'note'],
  ];
  for (const [over, field] of bad) { const r = run(3, over); assert.deepEqual(only([week(run(1)), week(r)]), [2, r.id, field], JSON.stringify(over).slice(0, 60)); }
  const second = run(2);
  assert.deepEqual(only([week(run(2), second)]), [1, second.id, 'day']);
  assert.match(planProblems([week(run(2), second)])[0].message, /Tuesday/);
  assert.deepEqual(only([week(run(1)), { note: 'x'.repeat(501), runs: [] }]), [2, null, 'note']);
  // Several at once come in the order of the page.
  const messy = run(4, { type: '', minutes: null });
  assert.deepEqual(planProblems([week(messy), week(run(2, { effort: 11 }))]).map((p) => [p.week, p.field]), [[1, 'type'], [1, 'amount'], [2, 'effort']]);
});
