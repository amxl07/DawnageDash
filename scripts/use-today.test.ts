import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepSameDay } from '../client/src/hooks/useToday';

test('later on the same day, today stays the same object, so nothing is rebuilt', () => {
  const morning = new Date(2026, 11, 19, 0, 0, 5);
  assert.equal(keepSameDay(morning, new Date(2026, 11, 19, 23, 59, 59)), morning);
});

test('on a new day, today moves on', () => {
  const night = new Date(2026, 11, 19, 23, 59, 59);
  const after = new Date(2026, 11, 20, 0, 0, 1);
  assert.equal(keepSameDay(night, after), after);
});

test('the same day of another month is another day', () => {
  const then = new Date(2026, 10, 19, 12);
  const now = new Date(2026, 11, 19, 12);
  assert.equal(keepSameDay(then, now), now);
});
