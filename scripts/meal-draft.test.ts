import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ashaMeals } from './fixtures/meal-plan-asha';
import { draftsEqual } from '../client/src/lib/nutrition/draft';
import type { MealPlanDraft } from '../client/src/lib/nutrition/types';

const draft = (): MealPlanDraft => ({
  dietType: 'Eggetarian', targets: { calories: 1600, protein: 120, carbs: null, fats: null }, meals: ashaMeals(),
});
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

test('draftsEqual: identical drafts are equal', () => {
  assert.equal(draftsEqual(draft(), clone(draft())), true);
});

test('draftsEqual: ignores item key order', () => {
  const a = draft();
  const b = clone(a);
  b.meals[0].items = b.meals[0].items.map((it) => Object.fromEntries(Object.entries(it).reverse()) as typeof it);
  assert.equal(draftsEqual(a, b), true);
});

test('draftsEqual: 1 and 1.0 are equal, a tiny float difference is equal, a real one is not', () => {
  const a = draft();
  const b = clone(a);
  b.targets.protein = 120.0;
  assert.equal(draftsEqual(a, b), true);
  b.meals[0].items[0].quantity += 1e-12;
  assert.equal(draftsEqual(a, b), true);
  b.meals[0].items[0].quantity += 0.5;
  assert.equal(draftsEqual(a, b), false);
});

test('draftsEqual: undefined and a missing optional key are equal', () => {
  const a = draft();
  const b = clone(a);
  (a.meals[0].items[0] as { locked?: boolean }).locked = undefined;
  assert.equal(draftsEqual(a, b), true);
  (b.meals[0].items[0] as { locked?: boolean }).locked = true;
  assert.equal(draftsEqual(a, b), false);
});

test('draftsEqual: item order, a null target, a title and the diet all matter', () => {
  const a = draft();
  const swapped = clone(a);
  swapped.meals[0].items.reverse();
  assert.equal(draftsEqual(a, swapped), false);
  const t = clone(a); t.targets.protein = null;
  assert.equal(draftsEqual(a, t), false);
  const title = clone(a); title.meals[1].title += ' x';
  assert.equal(draftsEqual(a, title), false);
  const diet = clone(a); diet.dietType = 'Vegetarian';
  assert.equal(draftsEqual(a, diet), false);
});

test('draftsEqual: null equals null only', () => {
  assert.equal(draftsEqual(null, null), true);
  assert.equal(draftsEqual(null, draft()), false);
  assert.equal(draftsEqual(draft(), null), false);
});
