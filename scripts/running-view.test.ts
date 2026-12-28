/** The words of the coach's Running view: its addresses, dates, times and pain. */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { RunLog, RunningPlan } from '../shared/running-plan';
import { RUNNING_LIVE, dayText, painText, planDates, planStands, runningPath, timeText, weekDates, weeksShown } from '../client/src/lib/running';

const plan = (over: Partial<RunningPlan> = {}): RunningPlan => ({
  id: 'p', user_id: 'c', first_monday: '2026-12-07', weeks: Array.from({ length: 8 }, () => ({ note: null, runs: [] })),
  status: 'active', ended_on: null, revision: 1, created_at: '', updated_at: '', ...over,
});
const log = (over: Partial<RunLog>): RunLog => ({ id: 'l', plan_id: 'p', run_id: 'r', week_number: 1, ...over }) as RunLog;

test('clients can see a running plan, so the switch is on every Training tab', () => {
  assert.equal(RUNNING_LIVE, true);
});

test('the address of the Running view, and of one run', () => {
  assert.equal(runningPath('c-1'), '/clients/c-1/training?view=running');
  assert.equal(runningPath('c-1', 'r-1'), '/clients/c-1/training?view=running&run=r-1');
});

test('the days of a week: the month once when it is the same', () => {
  assert.equal(weekDates('2026-12-28', 1), '28 Dec – 3 Jan');
  assert.equal(weekDates('2026-12-28', 3), '11–17 Jan');
});

test('the days of a plan: a year only when it isn’t this one', () => {
  assert.equal(planDates(plan({ first_monday: '2026-10-05' }), '2026-12-19'), '5 Oct – 29 Nov');
  assert.equal(planDates(plan(), '2026-12-19'), '7 Dec – 31 Jan 2027');
  assert.equal(planDates(plan(), '2027-01-02'), '7 Dec 2026 – 31 Jan');
  assert.equal(planDates(plan({ first_monday: '2025-03-03' }), '2026-12-19'), '3 Mar – 27 Apr 2025');
});

test('where a plan stands', () => {
  assert.equal(planStands(plan(), '2026-12-19'), 'Week 2 of 8');
  assert.equal(planStands(plan({ first_monday: '2026-12-28' }), '2026-12-19'), 'Starts Mon 28 Dec');
  assert.equal(planStands(plan({ first_monday: '2026-10-05' }), '2026-12-19'), 'Plan complete');
  assert.equal(planStands(plan({ status: 'ended', ended_on: '2026-12-18' }), '2026-12-19'), 'Ended 18 Dec');
  assert.equal(planStands(plan({ first_monday: '2025-09-01', status: 'ended', ended_on: '2025-10-02' }), '2026-12-19'), 'Ended 2 Oct 2025');
});

test('a day, a time and the pain, as they are read', () => {
  assert.equal(dayText('2026-12-15'), 'Tue 15 Dec');
  assert.equal(timeText(1620), '27:00');
  assert.equal(timeText(59 * 60 + 5), '59:05');
  assert.equal(timeText(3600 + 5 * 60 + 9), '1:05:09');
  assert.equal(painText(log({ pain: 'none', pain_where: null })), null);
  assert.equal(painText(log({ pain: 'moderate', pain_where: 'Left shin' })), 'Moderate · Left shin');
  assert.equal(painText(log({ pain: 'severe', pain_where: ' ' })), 'Severe');
  assert.equal(painText(log({ pain: 'mild', pain_where: 'IT band' })), 'Mild · IT band');
});

test('a week the plan no longer has is shown when a run is logged in it', () => {
  const two = plan({ weeks: [{ note: null, runs: [] }, { note: null, runs: [] }] });
  assert.equal(weeksShown(two, []).length, 2);
  assert.equal(weeksShown(two, [log({ week_number: 4 })]).length, 4);
  assert.equal(weeksShown(two, [log({ week_number: 4, plan_id: 'another' })]).length, 2);
});
