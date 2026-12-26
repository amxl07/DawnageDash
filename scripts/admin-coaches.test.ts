import assert from 'node:assert/strict';
import test from 'node:test';
import { format, subDays } from 'date-fns';
import { calculateCoachMetrics, coachTotals, type CoachFacts } from '../client/src/lib/admin-coaches';
import { wholeShares } from '../client/src/lib/admin-overview';
import type { Standing } from '../client/src/lib/admin-standings';

const coach = (over: Partial<CoachFacts> = {}): CoachFacts => ({
  totalClients: 2, avgCompliance: 60, clientsNeedingAttention: 1, expiringPackages: 1, avgWorkoutRate: 50, hasWorkouts: true,
  avgSatisfaction: 80, retention: { hasData: true, rate: 90 }, ...over,
});

test('shares are whole and add up to 100; with nothing counted they are 0', () => {
  assert.deepEqual(wholeShares([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(wholeShares([0, 0]), [0, 0]);
});

test('the totals are the averages of the coaches’ numbers', () => {
  const totals = coachTotals([coach(), coach({ avgCompliance: 71, avgWorkoutRate: 100, avgSatisfaction: 90, retention: { hasData: true, rate: 100 } })]);
  assert.deepEqual(totals, { compliance: 66, retention: 95, needingAttention: 2, workoutRate: 75, satisfaction: 85, expiring: 2 });
});

test('what there is nothing to work out from is null, not 0', () => {
  const none = coach({ totalClients: 0, avgCompliance: null, clientsNeedingAttention: 0, expiringPackages: 0, avgWorkoutRate: 0, hasWorkouts: false, avgSatisfaction: null, retention: { hasData: false, rate: 0 } });
  assert.deepEqual(coachTotals([none]), { compliance: null, retention: null, needingAttention: 0, workoutRate: null, satisfaction: null, expiring: 0 });
});

test('a coach whose clients did no workout counts as 0; one with no workout days does not count', () => {
  assert.equal(coachTotals([coach({ avgWorkoutRate: 0 }), coach({ avgWorkoutRate: 100 })]).workoutRate, 50);
  assert.equal(coachTotals([coach({ avgWorkoutRate: 0, hasWorkouts: false }), coach({ avgWorkoutRate: 100 })]).workoutRate, 100);
});

/** The numbers are about now, so the rows are too: these days ago. */
const ago = (days: number) => format(subDays(new Date(), days), 'yyyy-MM-dd');
const daily = (id: string, days: number, status = 'done') => Array.from({ length: days }, (_, n) => ({ user_id: id, date: ago(n), workout_status: status }));
const standing = (stage: Standing['stage']): Standing => ({ stage, takenOn: null, lastSign: null });
/** Trains every day: measured and photographed today, so nothing of theirs needs attention. */
const TRAINS = { id: 'trains', coach_id: 'riya', package_type: 'elite', package_start_date: ago(20), package_duration: 3 };
/** Finished long ago, and still on the coach's list. */
const GONE = { id: 'gone', coach_id: 'riya', package_type: 'standard', package_start_date: ago(200), package_duration: 3 };
const OTHER = { id: 'other', coach_id: 'dev', package_type: 'basic', package_start_date: ago(5), package_duration: 1 };
const metricsOf = (coachId: string, clients: object[], stages: Record<string, Standing['stage']>, more: { checkIns?: object[]; weekly?: Record<string, object[]> } = {}) => calculateCoachMetrics(
  coachId, clients, { trains: daily('trains', 30), ...(more.checkIns ? { gone: more.checkIns } : {}) }, more.weekly ?? {}, { trains: [{ date: ago(0) }] }, { trains: [{ date: ago(0) }] },
  new Map(Object.entries(stages).map(([id, stage]) => [id, standing(stage)])),
);

test('only current clients are averaged', () => {
  const metrics = metricsOf('riya', [TRAINS, GONE, OTHER], { trains: 'current', gone: 'finished', other: 'current' });
  assert.deepEqual([metrics.totalClients, metrics.currentClients], [2, 1]);
  assert.deepEqual([metrics.avgCompliance, metrics.avgAttentionScore, metrics.avgAttentionLevel, metrics.clientsNeedingAttention], [100, 0, 'low', 0]);
  // The same client as a current one: this is what they would add.
  const both = metricsOf('riya', [TRAINS, GONE], { trains: 'current', gone: 'current' });
  assert.deepEqual([both.currentClients, both.avgCompliance, both.clientsNeedingAttention], [2, 50, 1]);
});

test('a coach without current clients', () => {
  const satisfied = { gone: [{ created_at: `${ago(40)}T10:00:00Z`, training_progress: 'Yes', enjoying_meals: 'No' }] };
  const rows = [{ user_id: 'gone', date: ago(30), workout_status: 'done' }, { user_id: 'gone', date: ago(31), workout_status: 'missed' }];
  const ENDS_SOON = { ...GONE, package_start_date: ago(80), package_duration: 3 };
  const was = metricsOf('riya', [ENDS_SOON], { gone: 'current' }, { checkIns: rows, weekly: satisfied });
  for (const stage of ['finished', 'not_started'] as const) {
    const metrics = metricsOf('riya', [ENDS_SOON], { gone: stage }, { checkIns: rows, weekly: satisfied });
    assert.deepEqual([metrics.totalClients, metrics.currentClients], [1, 0]);
    assert.deepEqual([metrics.avgCompliance, metrics.avgAttentionScore, metrics.avgAttentionLevel, metrics.clientsNeedingAttention], [null, null, null, 0]);
    for (const key of ['activePackages', 'avgSatisfaction', 'expiringPackages', 'avgWorkoutRate', 'lastClientCheckIn'] as const) assert.deepEqual(metrics[key], was[key], key);
  }
  assert.deepEqual([was.activePackages.standard, was.avgSatisfaction, was.expiringPackages, was.avgWorkoutRate, was.lastClientCheckIn], [1, 50, 1, 50, ago(30)]);
});

test('a coach without any client has no compliance or attention either', () => {
  const metrics = metricsOf('new', [TRAINS], { trains: 'current' });
  assert.deepEqual([metrics.totalClients, metrics.currentClients, metrics.avgCompliance, metrics.avgAttentionScore, metrics.avgAttentionLevel], [0, 0, null, null, null]);
});

test('such a coach doesn’t count in the totals', () => {
  assert.equal(coachTotals([coach({ avgCompliance: 60 }), coach({ avgCompliance: null, clientsNeedingAttention: 0 })]).compliance, 60);
  assert.equal(coachTotals([coach({ avgCompliance: null })]).compliance, null);
});
