// A save that never gets an answer ends after its time limit (T11-24).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TimedOut, withinTime } from '../client/src/lib/time-limit';

test('work that ends in time gives its answer, or its own error', async () => {
  assert.equal(await withinTime(1000, async () => 'saved'), 'saved');
  await assert.rejects(withinTime(1000, async () => { throw new Error('refused'); }), /refused/);
});

test('work that never answers is aborted and ends as TimedOut, even when it ignores the abort', async () => {
  let signal: AbortSignal | null = null;
  await assert.rejects(withinTime(10, (s) => { signal = s; return new Promise(() => {}); }), TimedOut);
  assert.equal(signal!.aborted, true);
});

test('an abort that makes the work fail first still ends as TimedOut', async () => {
  await assert.rejects(withinTime(10, (s) => new Promise((_, reject) => { s.addEventListener('abort', () => reject(new Error('aborted'))); })), TimedOut);
});

test('work that ends in time is never aborted later', async () => {
  let signal: AbortSignal | null = null;
  await withinTime(10, async (s) => { signal = s; });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(signal!.aborted, false);
});
