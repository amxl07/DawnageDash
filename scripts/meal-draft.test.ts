import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ashaMeals } from './fixtures/meal-plan-asha';
import { draftsEqual, samePlan } from '../client/src/lib/nutrition/draft';
import { fromRows, parsePointer, toPointer, toSaveMeals } from '../client/src/lib/nutrition/plan-io';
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

const roundTrip = (d: MealPlanDraft) => {
  const rows = toSaveMeals(d).map((m) => ({ ...m, day_of_week: 'Daily', calories_target: Math.round(d.targets.calories), diet_type: d.dietType }));
  return fromRows(JSON.parse(JSON.stringify(rows)), parsePointer(JSON.parse(toPointer(d)))!);
};

test('samePlan: a published draft equals what it reads back as, even when draftsEqual says otherwise', () => {
  const untitled = draft(); untitled.meals[0].title = '';
  assert.equal(draftsEqual(untitled, roundTrip(untitled)), false);
  assert.equal(samePlan(untitled, roundTrip(untitled)), true);
  const spaced = draft(); spaced.meals[1].title += ' ';
  assert.equal(samePlan(spaced, roundTrip(spaced)), true);
  const frac = draft(); frac.targets.calories = 1600.4;
  assert.equal(samePlan(frac, roundTrip(frac)), true);
  const emptyMeal = draft(); emptyMeal.meals[3] = { key: 'evening_snack', title: '', items: [] };
  assert.equal(samePlan(emptyMeal, roundTrip(emptyMeal)), true);
});

test('samePlan: a real edit is not the same plan; nulls', () => {
  const a = draft(); const b = clone(a);
  b.meals[0].items[0].quantity += 1;
  assert.equal(samePlan(a, b), false);
  const t = clone(a); t.targets.protein = 130;
  assert.equal(samePlan(a, t), false);
  assert.equal(samePlan(null, null), true);
  assert.equal(samePlan(null, a), false);
});
