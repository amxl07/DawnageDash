import assert from 'node:assert/strict';
import test from 'node:test';
import { wholeShares } from '../client/src/lib/admin-overview';
import { coachTotals, type CoachFacts } from '../client/src/lib/admin-coaches';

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
  const none = coach({ totalClients: 0, avgCompliance: 0, clientsNeedingAttention: 0, expiringPackages: 0, avgWorkoutRate: 0, hasWorkouts: false, avgSatisfaction: null, retention: { hasData: false, rate: 0 } });
  assert.deepEqual(coachTotals([none]), { compliance: null, retention: null, needingAttention: 0, workoutRate: null, satisfaction: null, expiring: 0 });
});

test('a coach whose clients did no workout counts as 0; one with no workout days does not count', () => {
  assert.equal(coachTotals([coach({ avgWorkoutRate: 0 }), coach({ avgWorkoutRate: 100 })]).workoutRate, 50);
  assert.equal(coachTotals([coach({ avgWorkoutRate: 0, hasWorkouts: false }), coach({ avgWorkoutRate: 100 })]).workoutRate, 100);
});
