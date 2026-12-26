import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rosterInputs, rosterState, takenOn, withPending, type RosterRows } from '../client/src/lib/roster-reads';

const client = (id: string, full_name: string, extra = {}) => ({
  id, full_name, email: null, phone_number: null, avatar_url: null, created_at: '2026-12-01T10:00:00Z', package_type: null,
  package_duration: null, package_start_date: null, profile_data: null, active_meal_plan: null, active_workout_plan: null, taken_on: null, coach_note: null, ...extra,
});
const rows = (extra: Partial<RosterRows> = {}): RosterRows => ({ clients: [], checkIns: [], weekly: [], measurements: [], photos: [], workouts: [], reviews: [], ...extra });
const read = (data: unknown, error: Error | null = null) => ({ data, error });
const all = (value: RosterRows) => ({
  clients: read(value.clients), checkIns: read(value.checkIns), weekly: read(value.weekly),
  measurements: read(value.measurements), photos: read(value.photos), workouts: read(value.workouts), reviews: read(value.reviews),
});
const NAMES = ['clients', 'checkIns', 'weekly', 'measurements', 'photos', 'workouts', 'reviews'] as const;

test('while any read is missing, the roster is loading and nothing is shown', () => {
  for (const name of NAMES) {
    const state = rosterState('coach', { ...all(rows()), [name]: read(undefined) }, null);
    assert.deepEqual([state.isLoading, state.error, state.shown], [true, null, null], name);
  }
});

test('a roster without its workouts isn’t shown', () => {
  // Who trained and didn't check in would read as finished.
  const some = all(rows({ clients: [client('a', 'Asha')] }));
  assert.deepEqual(rosterState('coach', { ...some, workouts: read(undefined) }, null), { shown: null, isLoading: true, error: null });
  const failed = new Error('offline');
  assert.deepEqual(rosterState('coach', { ...some, workouts: read(undefined, failed) }, null), { shown: null, isLoading: false, error: failed });
});

test('a coach with no clients isn’t loading', () => {
  const state = rosterState('coach', all(rows()), null);
  assert.deepEqual([state.isLoading, state.error, state.shown?.rows.clients], [false, null, []]);
});

test('any read that never succeeded is an error, never an empty list', () => {
  for (const name of NAMES) {
    const failed = new Error(`${name} failed`);
    const state = rosterState('coach', { ...all(rows()), [name]: read(undefined, failed) }, null);
    assert.deepEqual([state.isLoading, state.error, state.shown], [false, failed, null], name);
  }
});

test('a re-read that fails keeps what was read, also when the list of clients has changed', () => {
  const first = rosterState('coach', all(rows({ clients: [client('a', 'Asha')] })), null);
  // The same rows, still there after a failed re-read.
  const kept = rosterState('coach', { ...all(first.shown!.rows), photos: read([], new Error('offline')) }, first.shown);
  assert.deepEqual([kept.isLoading, kept.error, kept.shown?.rows.clients.length], [false, null, 1]);
  // A client was claimed: their check-ins are a new read, which fails.
  const claimed = { ...all(rows({ clients: [client('a', 'Asha'), client('b', 'Bilal')] })), checkIns: read(undefined, new Error('offline')) };
  const state = rosterState('coach', claimed, first.shown);
  assert.deepEqual([state.isLoading, state.error], [false, null]);
  assert.equal(state.shown, first.shown);
});

test('another coach’s roster is never shown', () => {
  const first = rosterState('coach', all(rows({ clients: [client('a', 'Asha')] })), null);
  const state = rosterState('other', { ...all(rows()), clients: read(undefined) }, first.shown);
  assert.deepEqual([state.isLoading, state.shown], [true, null]);
});

test('each client gets their own rows, the note and the reviews, in order of name', () => {
  const today = new Date(2026, 11, 19);
  const inputs = rosterInputs(rows({
    clients: [client('2', 'Zoya'), client('1', 'Asha', { coach_note: 'Vegetarian' })],
    checkIns: [{ user_id: '1', date: '2026-12-19' }, { user_id: '2', date: '2026-12-18' }],
    weekly: [{ id: 'w1', user_id: '1', created_at: '2026-12-17T10:00:00Z' }],
    measurements: [{ user_id: '2', date: '2026-12-10' }],
    photos: [{ user_id: '2', date: '2026-12-11' }],
    reviews: [{ weekly_check_in_id: 'w1', client_id: '1' }],
  }), today);
  assert.deepEqual(inputs.map((i) => [i.client.full_name, i.note, i.checkIns.map((c) => c.date), i.weekly.length, i.measurements.length, i.photos.length]), [
    ['Asha', 'Vegetarian', ['2026-12-19'], 1, 0, 0],
    ['Zoya', null, ['2026-12-18'], 0, 1, 1],
  ]);
  assert.ok(inputs.every((i) => i.today === today && i.reviewedIds.has('w1')));
});

test('each client gets their workouts and the day they were taken on', () => {
  const history = [
    { client_id: '1', created_at: '2026-03-02T09:00:00+00:00' },
    { client_id: '2', created_at: null },
    { client_id: '1', created_at: '2026-12-10T23:30:00.5+05:30' },   // taken on again: the newest counts, wherever it stands
    { client_id: '1', created_at: '2026-12-10T17:00:00+00:00' },
  ];
  const taken = takenOn(history);
  assert.deepEqual([...taken], [['1', '2026-12-10T23:30:00.5+05:30']]);
  const inputs = rosterInputs(rows({
    clients: [client('1', 'Asha', { taken_on: taken.get('1') }), client('2', 'Zoya')],
    workouts: [{ user_id: '2', date: '2026-12-18' }, { user_id: '1', date: '2026-12-19' }, { user_id: '2', date: '2026-12-16' }],
  }), new Date(2026, 11, 19));
  assert.deepEqual(inputs.map((i) => [i.client.full_name, i.client.taken_on, i.workouts.map((w) => w.date)]), [
    ['Asha', '2026-12-10T23:30:00.5+05:30', ['2026-12-19']],
    ['Zoya', null, ['2026-12-18', '2026-12-16']],
  ]);
});

test('a mark on its way counts as made: that client’s check-ins up to it, and nothing once it is gone', () => {
  const week = (id: string, user_id: string, created_at: string) => ({ id, user_id, created_at, joint_pain: null, missed_sessions: null, recovery_issues: null, training_progress: null });
  const before = rows({
    weekly: [week('a', 'c1', '2026-12-01T10:00:00.000100+00:00'), week('b', 'c1', '2026-12-08T10:00:00+00:00'), week('x', 'c2', '2026-12-01T10:00:00+00:00')],
    reviews: [{ weekly_check_in_id: 'old', client_id: 'c2' }],
  });
  assert.equal(withPending(before, []), before);
  const during = withPending(before, [{ clientId: 'c1', upTo: '2026-12-01T10:00:00.000100+00:00' }]);
  assert.deepEqual(during.reviews.map((r) => r.weekly_check_in_id), ['old', 'a']);
  assert.equal(during.weekly, before.weekly);
});
