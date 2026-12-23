import assert from 'node:assert/strict';
import { test } from 'node:test';
import { soonDay } from '../client/src/lib/day-words';

test('a day that is near is said in words, else by weekday and date', () => {
  const day = new Date(2026, 11, 24, 12);
  assert.deepEqual([-1, 0, 1, 5].map((left) => soonDay(day, left)), ['today', 'today', 'tomorrow', 'Thu 24 Dec']);
});
