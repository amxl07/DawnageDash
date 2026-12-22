// One publish at a time per client, and what a finished publish may do to the draft kept on the device (T11-23).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ashaMeals } from './fixtures/meal-plan-asha';
import { clearStoredIfSame, readStored, writeStored } from '../client/src/lib/meal-draft-store';
import { createPublishRuns, type PublishResult } from '../client/src/lib/publish-runs';
import type { MealPlanDraft } from '../client/src/lib/nutrition/types';

const plan = (rice: number): MealPlanDraft => {
  const meals = ashaMeals();
  meals[2].items[0].quantity = rice;
  return { dietType: 'Eggetarian', targets: { calories: 1750, protein: 110, carbs: null, fats: null }, meals };
};
const held = () => {
  let release = () => {};
  let fail = (_e: Error) => {};
  const gate = new Promise<void>((resolve, reject) => { release = resolve; fail = reject; });
  return { gate, release: () => release(), fail: (e: Error) => fail(e) };
};
const tick = () => new Promise((resolve) => setTimeout(resolve));

test('a second publish for the same client is sent only after the first has landed', async () => {
  const runs = createPublishRuns();
  const [first, second, other] = [held(), held(), held()];
  const log: string[] = [];
  const send = (name: string, gate: Promise<void>) => async () => { log.push(`${name} sent`); await gate; log.push(`${name} landed`); };
  const a = runs.publish('priya', plan(80), send('80', first.gate));
  const b = runs.publish('priya', plan(90), send('90', second.gate));
  const c = runs.publish('asha', plan(60), send('asha', other.gate));
  await tick();
  assert.deepEqual(log, ['80 sent', 'asha sent']);                 // another client doesn't wait
  assert.equal(runs.current('priya')?.plan.meals[2].items[0].quantity, 80);
  first.release();
  assert.deepEqual(await a, { ok: true });
  await tick();
  assert.deepEqual(log, ['80 sent', 'asha sent', '80 landed', '90 sent']);
  assert.equal(runs.current('priya')?.plan.meals[2].items[0].quantity, 90);
  second.release();
  other.release();
  await Promise.all([b, c]);
  assert.equal(runs.current('priya'), null);
});

test('three publishes go out one after the other, in the order they were asked for', async () => {
  const runs = createPublishRuns();
  let now = 0;
  const order: number[] = [];
  await Promise.all([1, 2, 3].map((n) => runs.publish('priya', plan(n), async () => { now += 1; assert.equal(now, 1); order.push(n); await tick(); now -= 1; })));
  assert.deepEqual(order, [1, 2, 3]);
});

test('a publish that fails says so, and does not hold up the next one', async () => {
  const runs = createPublishRuns();
  const broken = held();
  const a = runs.publish('priya', plan(80), () => broken.gate);
  const waiting = runs.current('priya')!.done;
  const b = runs.publish('priya', plan(90), async () => {});
  const error = new Error('dropped');
  broken.fail(error);
  assert.deepEqual(await a, { ok: false, error });
  assert.deepEqual(await waiting, { ok: false, error });           // whoever waits for it hears the same, and it never throws
  assert.deepEqual(await b, { ok: true });
});

test('an editor hears when a publish starts and how it ended, also one it didn’t start', async () => {
  const runs = createPublishRuns();
  const first = held();
  const heard: (PublishResult | 'started')[] = [];
  const a = runs.publish('priya', plan(80), () => first.gate);
  assert.equal(runs.watched('priya'), false);
  const stop = runs.watch('priya', (ended) => heard.push(ended ?? 'started'));   // came back while it runs
  assert.equal(runs.watched('priya'), true);
  assert.equal(runs.watched('asha'), false);
  first.release();
  await a;
  await runs.publish('priya', plan(90), async () => {});
  assert.deepEqual(heard, [{ ok: true }, 'started', { ok: true }]);
  stop();
  assert.equal(runs.watched('priya'), false);
});

test('a finished publish clears the stored draft only when that is the plan it published', () => {
  const data = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); },
  };
  assert.equal(writeStored('priya', plan(90)), true);
  clearStoredIfSame('priya', plan(80));
  assert.equal(readStored('priya')?.meals[2].items[0].quantity, 90);   // newer edits stay
  clearStoredIfSame('priya', plan(90));
  assert.equal(readStored('priya'), null);
  data.set('dawnage-meal-draft:priya', 'not a draft');
  const warn = console.warn;
  console.warn = () => {};
  clearStoredIfSame('priya', plan(90));
  console.warn = warn;
  assert.equal(data.get('dawnage-meal-draft:priya'), 'not a draft');   // unreadable: left as it is
});
