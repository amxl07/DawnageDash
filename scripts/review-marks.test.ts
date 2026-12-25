import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { keepMarked, markedIds, markFailureWords } from '../client/src/lib/review-marks';

test('a mark that failed: refused by the server says who may, anything else says to check the connection', () => {
  assert.deepEqual(markFailureWords({ code: '42501', message: 'x' }, 'Asha Rao'), { title: "Asha Rao's weekly check-in", description: "Only Asha's coach or an admin can mark this reviewed." });
  const connection = "Couldn't mark it reviewed. Check your connection and try again.";
  for (const error of [{ code: '', message: 'TypeError: Failed to fetch' }, { code: '22023' }, { code: '08006' }, new Error('no'), null]) {
    assert.equal(markFailureWords(error, 'Asha Rao').description, connection, JSON.stringify(error));
  }
  assert.deepEqual(markFailureWords({ code: '42501' }, null), { title: 'Weekly check-in', description: 'Only their coach or an admin can mark this reviewed.' });
});

test('a mark that lands after sign-out leaves the emptied cache alone', () => {
  const cache = new QueryClient();
  keepMarked(cache, 'c1', ['w1']);
  assert.equal(cache.getQueryData(['client-weekly-reviews', 'c1']), undefined);
  assert.equal(cache.getQueryCache().getAll().length, 0);
  cache.setQueryData(['client-weekly-reviews', 'c1'], [{ weekly_check_in_id: 'w0' }]);
  cache.setQueryData(['coach-client-reviews', ['c1']], []);
  keepMarked(cache, 'c1', ['w1']);
  assert.deepEqual(cache.getQueryData(['client-weekly-reviews', 'c1']), [{ weekly_check_in_id: 'w0' }, { weekly_check_in_id: 'w1' }]);
  assert.deepEqual(cache.getQueryData(['coach-client-reviews', ['c1']]), [{ weekly_check_in_id: 'w1', client_id: 'c1' }]);
});

test('the check-ins a mark covers, from the client’s own list and from the roster’s, up to the time it was made for', () => {
  const at = (micros: string) => `2026-12-17T14:10:00.${micros}+00:00`;
  const row = (id: string, user_id: string, micros: string) => ({ id, user_id, created_at: at(micros) });
  const cache = new QueryClient();
  assert.deepEqual(markedIds(cache, 'c1', at('000200')), []);
  cache.setQueryData(['coach-client-weekly', ['c1', 'c2']], [row('a', 'c1', '000100'), row('b', 'c1', '000200'), row('c', 'c1', '000300'), row('x', 'c2', '000100')]);
  assert.deepEqual(markedIds(cache, 'c1', at('000200')), ['a', 'b']);
  cache.setQueryData(['clientWeeklyCheckIns', 'c1'], [row('b', 'c1', '000200'), row('z', 'c1', '000050')]);
  assert.deepEqual(markedIds(cache, 'c1', at('000200')).sort(), ['a', 'b', 'z']);
});
