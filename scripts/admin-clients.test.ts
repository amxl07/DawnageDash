import assert from 'node:assert/strict';
import test from 'node:test';
import { clientStatus, lastCheckInWords, packageWords, splitByCoach } from '../client/src/lib/admin-clients';

const NOW = new Date(2026, 11, 19, 10, 15);

test('clients without a coach come first, each group keeping its order', () => {
  const rows = ['a', 'b', 'c', 'd'].map((id) => ({ client: { id, coach_id: id === 'b' || id === 'd' ? null : 'x' } }));
  const { without, withCoach } = splitByCoach(rows);
  assert.deepEqual(without.map((r) => r.client.id), ['b', 'd']);
  assert.deepEqual(withCoach.map((r) => r.client.id), ['a', 'c']);
});

test('status: unassigned, quiet after more than 14 days or with nothing, else active', () => {
  assert.equal(clientStatus(null, '2026-12-19', NOW).label, 'Unassigned');
  assert.equal(clientStatus('x', '2026-12-05', NOW).label, 'Active');
  assert.equal(clientStatus('x', '2026-12-04', NOW).label, 'Quiet for 14 days');
  assert.equal(clientStatus('x', null, NOW).label, 'Quiet for 14 days');
  assert.equal(clientStatus('x', null, NOW).tone, 'warning');
});

test('without any check-in, someone who joined 14 days ago or less is not “quiet”', () => {
  assert.deepEqual(clientStatus('x', null, NOW, '2026-12-05T23:00:00'), { tone: 'neutral', label: 'No check-ins yet' });
  assert.deepEqual(clientStatus('x', null, NOW, '2026-12-04T01:00:00'), { tone: 'warning', label: 'Quiet for 14 days' });
  assert.equal(clientStatus('x', null, NOW, null).label, 'Quiet for 14 days');
  assert.equal(clientStatus('x', '2026-12-04', NOW, '2026-12-18T09:00:00').label, 'Quiet for 14 days');
  assert.equal(clientStatus(null, null, NOW, '2026-12-18T09:00:00').label, 'Unassigned');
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
