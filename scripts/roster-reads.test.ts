import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rosterInputs, rosterState, withPending, type RosterRows } from '../client/src/lib/roster-reads';

const client = (id: string, full_name: string, extra = {}) => ({
  id, full_name, email: null, phone_number: null, avatar_url: null, created_at: '2026-12-01T10:00:00Z', package_type: null,
  package_duration: null, package_start_date: null, profile_data: null, active_meal_plan: null, active_workout_plan: null, coach_note: null, ...extra,
});
const rows = (extra: Partial<RosterRows> = {}): RosterRows => ({ clients: [], checkIns: [], weekly: [], measurements: [], photos: [], reviews: [], ...extra });
const read = (data: unknown, error: Error | null = null) => ({ data, error });
const all = (value: RosterRows) => ({
  clients: read(value.clients), checkIns: read(value.checkIns), weekly: read(value.weekly),
  measurements: read(value.measurements), photos: read(value.photos), reviews: read(value.reviews),
});
const NAMES = ['clients', 'checkIns', 'weekly', 'measurements', 'photos', 'reviews'] as const;

test('while any read is missing, the roster is loading and nothing is shown', () => {
  for (const name of NAMES) {
    const state = rosterState('coach', { ...all(rows()), [name]: read(undefined) }, null);
    assert.deepEqual([state.isLoading, state.error, state.shown], [true, null, null], name);
  }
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
