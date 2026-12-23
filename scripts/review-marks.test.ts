import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { keepMarked, markFailureWords } from '../client/src/lib/review-marks';

test('a mark that failed: refused by the server says who may, anything else says to check the connection', () => {
  assert.deepEqual(markFailureWords({ code: '42501', message: 'x' }, 'Asha Rao'), { title: "Asha's weekly check-in", description: "Only Asha's coach or an admin can mark this reviewed." });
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
