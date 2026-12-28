import type { PlannedRun, RunLog, RunningPlan } from '../../../../shared/running-plan';

/** A fictional client's running plan, for tests. Weeks start on Monday 30 November 2026; every week has a Tuesday and a Thursday run. */
export const CLIENT = '11111111-1111-4111-8111-111111111111';
export const PLAN = '22222222-2222-4222-8222-222222222222';
export const FIRST_MONDAY = '2026-11-30';

/** The id of a planned run; `place` counts from 1 in its week. */
export const runId = (week: number, place: number) => `33333333-3333-4333-8333-3333333${String(week).padStart(2, '0')}${String(place).padStart(3, '0')}`;
export const logId = (week: number, place: number) => `44444444-4444-4444-8444-4444444${String(week).padStart(2, '0')}${String(place).padStart(3, '0')}`;

export const plannedRun = (week: number, place: number, change: Partial<PlannedRun> = {}): PlannedRun => ({
  id: runId(week, place), day: place === 1 ? 2 : 4, type: 'Zone 2', minutes: 25, km: null, intensity: 'Heart rate 130–145 bpm', effort: 4, note: null, ...change,
});

export const plan = (change: Partial<RunningPlan> = {}): RunningPlan => ({
  id: PLAN, user_id: CLIENT, first_monday: FIRST_MONDAY, status: 'active', ended_on: null, revision: 1,
  created_at: '2026-11-28T09:00:00Z', updated_at: '2026-11-28T09:00:00Z',
  weeks: Array.from({ length: 8 }, (_, i) => ({ note: null, runs: [plannedRun(i + 1, 1), plannedRun(i + 1, 2)] })),
  ...change,
});

/** 4.1 km in 27:10 on the planned day, as hard as planned. */
export const log = (week: number, place: number, change: Partial<RunLog> = {}): RunLog => ({
  id: logId(week, place), user_id: CLIENT, plan_id: PLAN, run_id: runId(week, place), week_number: week, planned: plannedRun(week, place),
  date: new Date(Date.UTC(2026, 10, 30) + ((week - 1) * 7 + (place === 1 ? 1 : 3)) * 86_400_000).toISOString().slice(0, 10),
  distance_km: 4.1, duration_seconds: 1630, average_heart_rate: 138, effort: 4, pain: 'none', pain_where: null, notes: null,
  created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z', ...change,
});
