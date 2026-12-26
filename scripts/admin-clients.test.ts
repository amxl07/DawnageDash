import assert from 'node:assert/strict';
import test from 'node:test';
import { clientStatus, lastCheckInWords, packageWords, splitByCoach, withoutCoachWords } from '../client/src/lib/admin-clients';
import { standingsOf, type Standing } from '../client/src/lib/admin-standings';

const NOW = new Date(2026, 11, 19, 10, 15);

const TODAY = '2026-12-19';
const FINISHED = { coach_id: null, package_start_date: '2026-06-02', package_duration: 3 };
const STOPPED = { coach_id: null, package_start_date: '2026-12-01', package_duration: 3 };

test('who waits for a coach, who finished, and who has one, each group keeping its order', () => {
  const rows = [
    { client: { id: 'a', coach_id: 'x' } }, { client: { id: 'b', coach_id: null } }, { client: { id: 'c', ...FINISHED } },
    { client: { id: 'd', coach_id: null, package_start_date: '2026-12-28', package_duration: 3 } }, { client: { id: 'e', ...STOPPED } }, { client: { id: 'f', ...FINISHED, coach_id: 'x' } },
  ];
  const { waiting, finished, withCoach } = splitByCoach(rows, TODAY);
  assert.deepEqual(waiting.map((r) => r.client.id), ['b', 'd']);
  assert.deepEqual(finished.map((r) => r.client.id), ['c', 'e']);
  assert.deepEqual(withCoach.map((r) => r.client.id), ['a', 'f']);
});

test('how many have no coach, in words, without a part that is 0', () => {
  const waits = { coach_id: null };
  assert.equal(withoutCoachWords([waits, waits, FINISHED, { coach_id: 'x' }], TODAY), '2 waiting · 1 completed');
  assert.equal(withoutCoachWords([waits], TODAY), '1 waiting');
  assert.equal(withoutCoachWords([STOPPED], TODAY), '1 completed');
  assert.equal(withoutCoachWords([{ coach_id: 'x' }], TODAY), null);
});

const COACHED = { coach_id: 'x', created_at: '2026-01-10T09:00:00' };
/** A current client, unless it says otherwise. */
const standing = (over: Partial<Standing> = {}): Standing => ({ stage: 'current', takenOn: null, lastSign: null, ...over });
const signed = (lastSign: string | null) => standing({ lastSign });

test('status: without a coach, “Unassigned” or “Completed”, whatever they sent', () => {
  assert.deepEqual(clientStatus({ coach_id: null }, undefined, NOW), { tone: 'neutral', label: 'Unassigned' });
  assert.deepEqual(clientStatus(FINISHED, undefined, NOW), { tone: 'neutral', label: 'Completed' });
  assert.equal(clientStatus(STOPPED, undefined, NOW).label, 'Completed');
  assert.equal(clientStatus({ coach_id: null, created_at: '2026-12-18T09:00:00' }, undefined, NOW).label, 'Unassigned');
});

test('status: with a coach and no program now, it says which', () => {
  assert.deepEqual(clientStatus(COACHED, standing({ stage: 'not_started' }), NOW), { tone: 'neutral', label: 'Not started' });
  assert.deepEqual(clientStatus({ ...FINISHED, coach_id: 'x' }, standing({ stage: 'finished', lastSign: '2026-11-20' }), NOW), { tone: 'neutral', label: 'Finished' });
});

test('status: heard from 14 days ago or less is active, the 14th day too; after that they are quiet', () => {
  assert.deepEqual(clientStatus(COACHED, signed('2026-12-19'), NOW), { tone: 'success', label: 'Active' });
  assert.equal(clientStatus(COACHED, signed('2026-12-05'), NOW).label, 'Active');
  assert.deepEqual(clientStatus(COACHED, signed('2026-12-04'), NOW), { tone: 'warning', label: 'Quiet for 14 days' });
  assert.equal(clientStatus(COACHED, signed(null), NOW).label, 'Quiet for 14 days');
  // Someone whose package is over but who still sends something is current.
  assert.equal(clientStatus({ ...FINISHED, coach_id: 'x' }, signed('2026-12-19'), NOW).label, 'Active');
});

test('who logs workouts isn’t quiet', () => {
  const client = { id: 'c', ...COACHED, package_start_date: '2026-11-01', package_duration: 3 };
  const trains = standingsOf({ clients: [client], history: [], weekly: [], checkIns: [{ user_id: 'c', date: '2026-11-29' }], workouts: [{ user_id: 'c', date: '2026-12-16' }] }, NOW);
  assert.equal(clientStatus(client, trains.get('c'), NOW).label, 'Active');
});

test('without any sign, someone who joined 14 days ago or less is not “quiet”', () => {
  const joined = (created_at: string | null) => ({ coach_id: 'x', created_at });
  assert.deepEqual(clientStatus(joined('2026-12-05T23:00:00'), standing(), NOW), { tone: 'neutral', label: 'No check-ins yet' });
  assert.deepEqual(clientStatus(joined('2026-12-04T01:00:00'), standing(), NOW), { tone: 'warning', label: 'Quiet for 14 days' });
  assert.equal(clientStatus(joined(null), standing(), NOW).label, 'Quiet for 14 days');
  assert.equal(clientStatus(joined('2026-12-18T09:00:00'), signed('2026-12-04'), NOW).label, 'Quiet for 14 days');
});

test('new to this coach', () => {
  const long = { coach_id: 'x', created_at: '2026-06-02T09:00:00' };
  assert.deepEqual(clientStatus(long, standing({ takenOn: '2026-12-18T11:00:00' }), NOW), { tone: 'neutral', label: 'No check-ins yet' });
  assert.equal(clientStatus(long, standing({ takenOn: '2026-12-05T23:00:00' }), NOW).label, 'No check-ins yet');
  assert.equal(clientStatus(long, standing({ takenOn: '2026-12-04T01:00:00' }), NOW).label, 'Quiet for 14 days');
});

test('the last check-in is a day in words; only 60 days are read, so none is not “never”', () => {
  assert.equal(lastCheckInWords('2026-12-17'), 'Thu 17 Dec');
  assert.equal(lastCheckInWords(null), 'None in 60 days');
});

test('a client without a package is not called Standard', () => {
  assert.equal(packageWords('premium'), 'Elite');
  assert.equal(packageWords('intermediate'), 'Standard');
  assert.equal(packageWords('basic'), 'Beginner');
  assert.equal(packageWords(null), 'No package');
});
