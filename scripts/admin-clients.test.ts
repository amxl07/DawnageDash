import assert from 'node:assert/strict';
import test from 'node:test';
import { clientStatus, lastCheckInWords, packageWords, splitByCoach, withoutCoachWords } from '../client/src/lib/admin-clients';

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

const COACHED = { coach_id: 'x' };

test('status: unassigned, quiet after more than 14 days or with nothing, else active', () => {
  assert.equal(clientStatus({ coach_id: null }, '2026-12-19', NOW).label, 'Unassigned');
  assert.equal(clientStatus(COACHED, '2026-12-05', NOW).label, 'Active');
  assert.equal(clientStatus(COACHED, '2026-12-04', NOW).label, 'Quiet for 14 days');
  assert.equal(clientStatus(COACHED, null, NOW).label, 'Quiet for 14 days');
  assert.equal(clientStatus(COACHED, null, NOW).tone, 'warning');
});

test('status: someone who finished the program is completed only without a coach', () => {
  assert.deepEqual(clientStatus(FINISHED, '2026-12-19', NOW), { tone: 'neutral', label: 'Completed' });
  assert.equal(clientStatus(STOPPED, null, NOW).label, 'Completed');
  assert.equal(clientStatus({ ...FINISHED, coach_id: 'x' }, '2026-12-19', NOW).label, 'Active');
});

test('without any check-in, someone who joined 14 days ago or less is not “quiet”', () => {
  const joined = (created_at: string | null) => ({ coach_id: 'x', created_at });
  assert.deepEqual(clientStatus(joined('2026-12-05T23:00:00'), null, NOW), { tone: 'neutral', label: 'No check-ins yet' });
  assert.deepEqual(clientStatus(joined('2026-12-04T01:00:00'), null, NOW), { tone: 'warning', label: 'Quiet for 14 days' });
  assert.equal(clientStatus(joined(null), null, NOW).label, 'Quiet for 14 days');
  assert.equal(clientStatus(joined('2026-12-18T09:00:00'), '2026-12-04', NOW).label, 'Quiet for 14 days');
  assert.equal(clientStatus({ coach_id: null, created_at: '2026-12-18T09:00:00' }, null, NOW).label, 'Unassigned');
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
