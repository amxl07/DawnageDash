import { resolveWorkoutEntry } from './workout-entry';
const ready = { explicitLogId: null, records: [], recordsFailed: false, draft: null, draftFailed: false, planReady: true, hasAssignedPlan: true };
it('refuses an explicit missing log even with another record and a plan', () => {
  expect(resolveWorkoutEntry({ ...ready, explicitLogId: 'requested', records: [{ id: 'other' }] })).toEqual({ kind: 'error', reason: 'missing-log' });
});
it('waits for the plan before seeding a new session', () => {
  expect(resolveWorkoutEntry({ ...ready, planReady: false })).toEqual({ kind: 'loading' });
});
it('requires a choice for multiple same-date rows', () => {
  expect(resolveWorkoutEntry({ ...ready, records: [{ id: 'a' }, { id: 'b' }] })).toEqual({ kind: 'choose-log', ids: ['a', 'b'] });
});
it('does not confuse unreadable storage with an absent draft', () => {
  expect(resolveWorkoutEntry({ ...ready, draftFailed: true })).toEqual({ kind: 'error', reason: 'draft-unreadable' });
});
it('keeps unresolved and failed remote inputs explicit', () => {
  expect(resolveWorkoutEntry({ ...ready, records: undefined })).toEqual({ kind: 'loading' });
  expect(resolveWorkoutEntry({ ...ready, records: undefined, recordsFailed: true })).toEqual({ kind: 'error', reason: 'unavailable' });
});
it('restores matching edits before a plan and never restores an unrelated explicit draft', () => {
  const draft = { workoutTitle: 'Local', exercises: [], savedAt: 1, selectedPlanId: '1', existingLogId: 'a' };
  expect(resolveWorkoutEntry({ ...ready, explicitLogId: 'a', records: [{ id: 'a' }], draft, planReady: false })).toEqual({ kind: 'ready', source: 'draft' });
  expect(resolveWorkoutEntry({ ...ready, explicitLogId: 'b', records: [{ id: 'b' }], draft })).toEqual({ kind: 'ready', source: 'server' });
});

describe('starting without signal (the gym-ready pack)', () => {
  const offline = { ...ready, records: undefined, recordsFailed: true };
  it('starts from the plan when the pack shows the day has no workout yet', () => {
    expect(resolveWorkoutEntry({ ...offline, packRecords: [] })).toEqual({ kind: 'ready', source: 'plan' });
    expect(resolveWorkoutEntry({ ...offline, packRecords: [], hasAssignedPlan: false })).toEqual({ kind: 'ready', source: 'blank' });
  });
  it('asks for a connection when the pack knows the day already has a workout', () => {
    expect(resolveWorkoutEntry({ ...offline, packRecords: [{ id: 'saved' }] })).toEqual({ kind: 'error', reason: 'needs-connection' });
  });
  it('still opens an unfinished draft from an earlier offline start', () => {
    const draft = { workoutTitle: 'Day 3', exercises: [], savedAt: 1, selectedPlanId: '3', existingLogId: null, unverifiedDate: true };
    expect(resolveWorkoutEntry({ ...offline, packRecords: [], draft })).toEqual({ kind: 'ready', source: 'draft' });
  });
  it('stays unavailable when the pack does not cover the day', () => {
    expect(resolveWorkoutEntry({ ...offline, packRecords: undefined })).toEqual({ kind: 'error', reason: 'unavailable' });
  });
  it('asks before an offline-started draft joins a same-day row that appeared since', () => {
    const draft = { workoutTitle: 'Day 3', exercises: [], savedAt: 1, selectedPlanId: '3', existingLogId: null, unverifiedDate: true };
    expect(resolveWorkoutEntry({ ...ready, records: [{ id: 'coach-row' }], draft })).toEqual({ kind: 'choose-log', ids: ['coach-row'], reason: 'offline-conflict' });
  });
});
