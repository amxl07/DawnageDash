// What is kept of a client's plan on a device, for whom, and what it started from (T11-23, T12-21).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ashaMeals } from './fixtures/meal-plan-asha';
import { clearStored, keptByOthers, loadStored, readStored, settleStored, writeStored } from '../client/src/lib/meal-draft-store';
import type { MealPlanDraft } from '../client/src/lib/nutrition/types';
import { movedOn, newerThan, publishedOver } from '../client/src/lib/plan-base';

const plan = (rice: number): MealPlanDraft => {
  const meals = ashaMeals();
  meals[2].items[0].quantity = rice;
  return { dietType: 'Eggetarian', targets: { calories: 1750, protein: 110, carbs: null, fats: null }, meals };
};
const rice = (coach = 'riya') => readStored('priya', coach)?.plan.meals[2].items[0].quantity;
const [T0, T1] = ['2026-12-12T06:30:00', '2026-12-19T04:40:00'];
const KEY = 'dawnage-meal-draft:priya:riya';
const OLD = 'dawnage-meal-draft:priya';
let data: Map<string, string>;
beforeEach(() => {
  data = new Map();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => Array.from(data.keys())[i] ?? null, get length() { return data.size; },
  };
});
const quietly = <T,>(work: () => T): T => { const { warn } = console; console.warn = () => {}; try { return work(); } finally { console.warn = warn; } };

test('a draft is kept with what it started from, for the coach who made it', () => {
  assert.equal(writeStored('priya', 'riya', plan(90), T0), true);
  assert.deepEqual([rice(), readStored('priya', 'riya')?.from], [90, T0]);
  assert.ok(!Number.isNaN(Date.parse(readStored('priya', 'riya')!.at!)));
  assert.equal(readStored('priya', 'dev'), null);
  assert.equal(readStored('asha', 'riya'), null);
  assert.ok(keptByOthers('priya', 'dev'));
  assert.equal(keptByOthers('priya', 'riya'), null);
  assert.equal(keptByOthers('pri', 'dev'), null);
  clearStored('priya', 'dev');                                       // nothing of theirs is touched
  writeStored('priya', 'dev', plan(70), null);
  clearStored('priya', 'dev');
  assert.equal(rice(), 90);
  writeStored('priya', 'riya', plan(90), undefined);                 // not known stays not known
  assert.equal(readStored('priya', 'riya')?.from, undefined);
  writeStored('priya', 'riya', plan(90), null);                      // and "had no plan" stays that
  assert.equal(readStored('priya', 'riya')?.from, null);
});

test('a finished publish removes the kept draft only when that is the plan it published; newer edits go on from there', () => {
  writeStored('priya', 'riya', plan(90), T0);
  settleStored('priya', 'riya', plan(80), T0, T1);
  assert.deepEqual([rice(), readStored('priya', 'riya')?.from], [90, T1]);
  settleStored('priya', 'riya', plan(70), T0, '2026-12-20T00:00:00');   // it didn't start from that one
  assert.equal(readStored('priya', 'riya')?.from, T1);
  settleStored('priya', 'riya', plan(90), T1, '2026-12-20T00:00:00');
  assert.equal(readStored('priya', 'riya'), null);
});

test('what another tab wrote is not this one’s to remove or to move on', () => {
  writeStored('priya', 'riya', plan(80), T0);
  const theirs = JSON.stringify({ plan: plan(70), from: T0, at: '2026-12-19T04:41:00.000Z' });
  data.set(KEY, theirs);
  settleStored('priya', 'riya', plan(80), T0, T1);
  clearStored('priya', 'riya');
  assert.equal(data.get(KEY), theirs);
  assert.equal(loadStored('priya', 'riya')?.plan.meals[2].items[0].quantity, 70);   // until the editor goes on with it
  clearStored('priya', 'riya');
  assert.equal(data.size, 0);
});

test('a draft of the old kind: read by whoever opens the client, and theirs once they change it', () => {
  data.set(OLD, JSON.stringify(plan(80)));
  assert.deepEqual([rice(), rice('dev')], [80, 80]);
  assert.equal(readStored('priya', 'riya')?.from, undefined);
  assert.equal(newerThan(undefined, T0), true);
  clearStored('priya', 'riya');                                      // only read, never loaded into the editor
  assert.equal(data.size, 1);
  loadStored('priya', 'riya');
  assert.equal(data.has(OLD), true);
  writeStored('priya', 'riya', plan(85), undefined);
  assert.deepEqual(Array.from(data.keys()), [KEY]);
  // One that an old tab wrote later was never on screen here, so it stays.
  data.set(OLD, JSON.stringify(plan(60)));
  writeStored('priya', 'riya', plan(95), undefined);
  clearStored('priya', 'riya');
  assert.deepEqual(Array.from(data.keys()), [OLD]);
  loadStored('priya', 'riya');
  clearStored('priya', 'riya');
  assert.equal(data.size, 0);
});

test('data that can’t be read is ignored and stays as it is', () => {
  for (const bad of ['not a draft', '{"plan":{}}', JSON.stringify({ plan: plan(80), from: 5, at: T0 }), JSON.stringify({ plan: plan(80), from: T0, at: 'soon' }), JSON.stringify({ plan: plan(80), from: T0 })]) {
    data.set(KEY, bad);
    quietly(() => { assert.equal(loadStored('priya', 'riya'), null); settleStored('priya', 'riya', plan(90), T0, T1); });
    clearStored('priya', 'riya');
    assert.equal(data.get(KEY), bad);
    assert.equal(quietly(() => keptByOthers('priya', 'dev')), null);
  }
  writeStored('priya', 'riya', plan(80), T0);
  assert.equal(rice(), 80);
});

test('newer: another publish than the one the changes started from, whatever way its time is written', () => {
  assert.equal(newerThan(T0, T0), false);
  assert.equal(newerThan('2026-12-12T06:30:00+00:00', '2026-12-12T06:30:00Z'), false);
  assert.equal(newerThan(T0, T1), true);
  assert.equal(newerThan(null, T1), true);
  assert.equal(newerThan(T0, null), false);                          // nothing there to replace
  assert.equal(newerThan(undefined, null), false);
});

test('the coach’s own publish moves the starting point along, only for what it replaced', () => {
  publishedOver('priya', T0, T1);
  assert.equal(movedOn('priya', T0), T1);
  assert.equal(movedOn('priya', T1), T1);
  assert.equal(movedOn('priya', '2026-12-01T00:00:00'), '2026-12-01T00:00:00');
  assert.equal(movedOn('priya', undefined), undefined);
  assert.equal(movedOn('asha', T0), T0);
});
