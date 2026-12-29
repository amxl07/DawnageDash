import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayFacts, eatenAmounts, isTyped, LOGGED_MEALS, standingOfMeal, type EatenFood, type MealLog, type PlannedMeal, type TypedFood } from '../shared/meal-log';
import type { MealItem } from '../shared/nutrition/types';

const rice = (quantity = 150, over: Partial<MealItem['base']> = {}): MealItem => ({
  food_id: 'rice', food_name: 'Rice, white, cooked', quantity, unit: 'g', unit_base_amount: 1,
  base: { serving_size: 100, serving_unit: 'g', calories: 130, protein: 2.7, carbs: 28, fats: 0.3, ...over },
});
const typed = (over: Partial<TypedFood> = {}): TypedFood => ({ typed: true, name: 'Chicken curry', calories: 320, protein: 24, carbs: 12, fats: 18, ...over });
const planned = (over: Partial<PlannedMeal> = {}): PlannedMeal => ({ description: 'Rice and dal', calories: 500, protein: 20, carbs: 80, fats: 9, items: null, day: { meals: 5, calories: 1800, protein: 120 }, ...over });
let made = 0;
const log = (over: Partial<MealLog> = {}): MealLog => ({
  id: `log-${++made}`, user_id: 'client', date: '2026-12-28', meal_type: 'Lunch', status: 'as_planned', planned: planned(), items: null,
  calories: 500, protein: 20, carbs: 80, fats: 9, photo: null, photo_removed_at: null, note: null, created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:00:00Z', ...over,
});
/** Something else than planned: this many calories. */
const other = (calories: number | null, over: Partial<MealLog> = {}) => log({ status: 'other', items: [typed()], calories, ...over });
const skipped = (over: Partial<MealLog> = {}) => log({ status: 'skipped', calories: null, protein: null, carbs: null, fats: null, ...over });
const NOTHING = { calories: null, protein: null, carbs: null, fats: null };

test('the meals in the order of the day, Extra last', () => {
  assert.deepEqual(LOGGED_MEALS, ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra']);
});

test('eatenAmounts: a food of the list by its amount', () => {
  assert.deepEqual(eatenAmounts([rice(150)]), { calories: 195, protein: 4.1, carbs: 42, fats: 0.5 });
});

test('eatenAmounts: foods add up and are rounded once, at the end', () => {
  // Each alone is 0.14 g of protein, which rounds to 0.1. Three of them are 0.42 g, not 0.3.
  const little = rice(100, { calories: 33.34, protein: 0.14, carbs: 0, fats: 0 });
  assert.deepEqual(eatenAmounts([little, little, little]), { calories: 100, protein: 0.4, carbs: 0, fats: 0 });
  assert.deepEqual(eatenAmounts([rice(150), typed()]), { calories: 515, protein: 28.1, carbs: 54, fats: 18.5 });
});

test('eatenAmounts: a macro nobody gave is unknown for the whole meal, and its calories are not', () => {
  assert.deepEqual(eatenAmounts([rice(150), typed({ protein: null })]), { calories: 515, protein: null, carbs: 54, fats: 18.5 });
  assert.deepEqual(eatenAmounts([typed({ protein: null, carbs: null, fats: null })]), { ...NOTHING, calories: 320 });
  assert.equal(eatenAmounts([typed({ protein: 0 })]).protein, 0, 'none is not unknown');
  assert.deepEqual(eatenAmounts([]), NOTHING);
});

test('isTyped', () => {
  assert.deepEqual([rice(), typed()].map((food: EatenFood) => isTyped(food)), [false, true]);
});

test('standingOfMeal: within a tenth of the planned calories is close, both ends included', () => {
  for (const [calories, standing] of [[450, 'close'], [500, 'close'], [550, 'close'], [449, 'different'], [551, 'different'], [449.9, 'different'], [550.1, 'different']] as const) assert.equal(standingOfMeal(other(calories)), standing, String(calories));
  // A tenth of 333 is 33.3, which computers write as 33.300000000000004.
  for (const [calories, standing] of [[299.7, 'close'], [366.3, 'close'], [299.6, 'different'], [366.4, 'different']] as const) assert.equal(standingOfMeal(other(calories, { planned: planned({ calories: 333 }) })), standing, String(calories));
  assert.equal(standingOfMeal(other(500, { planned: planned({ calories: null }) })), 'different', 'a plan without calories');
});

test('standingOfMeal: the others', () => {
  assert.equal(standingOfMeal(log()), 'as_planned');
  assert.equal(standingOfMeal(log({ calories: null, planned: planned({ calories: null }) })), 'as_planned', 'also when the plan gave no numbers');
  assert.equal(standingOfMeal(skipped()), 'skipped');
  assert.equal(standingOfMeal(skipped({ planned: null })), 'skipped');
  assert.equal(standingOfMeal(other(null, { items: null, photo: 'x' })), 'no_numbers', 'only a photo');
  assert.equal(standingOfMeal(other(null, { items: null, photo: 'x', planned: null })), 'no_numbers');
  assert.equal(standingOfMeal(other(400, { planned: null })), 'no_plan');
  assert.equal(standingOfMeal(other(400, { meal_type: 'Extra', planned: null })), 'extra');
  assert.equal(standingOfMeal(other(null, { meal_type: 'Extra', planned: null })), 'extra');
});

test('dayFacts: the meals of the plan, and an Extra that only counts in the amounts', () => {
  const facts = dayFacts([
    log({ meal_type: 'Breakfast', calories: 400, protein: 20 }), other(520, { protein: 30.4 }), skipped({ meal_type: 'Evening Snack' }),
    other(800, { meal_type: 'Dinner', protein: 41.3 }), other(120, { meal_type: 'Extra', planned: null, protein: 0.4 }),
  ]);
  assert.deepEqual(facts, { logged: 4, onPlan: 2, meals: 5, calories: 1840, protein: 92.1, target: { calories: 1800, protein: 120 }, withoutCalories: 0, withoutProtein: 0 });
  assert.equal(dayFacts([log({ meal_type: 'Breakfast' }), log(), other(480, { meal_type: 'Dinner' }), other(900, { meal_type: 'Extra', planned: null })]).onPlan, 3, '3 of 5');
});

test('dayFacts: a meal without numbers counts as one, and adds nothing', () => {
  const facts = dayFacts([log(), other(null, { meal_type: 'Dinner', items: null, photo: 'x', ...NOTHING }), other(300, { meal_type: 'Breakfast', protein: null })]);
  assert.deepEqual([facts.calories, facts.protein, facts.withoutCalories, facts.withoutProtein], [800, 20, 1, 2]);
  // A plan written as text may have no numbers, and an Extra may be only a photo. A skipped meal has none to give.
  assert.equal(dayFacts([log({ ...NOTHING }), other(null, { meal_type: 'Extra', planned: null, ...NOTHING }), skipped({ meal_type: 'Dinner' })]).withoutCalories, 2);
});

test('dayFacts: the plan changed during the day, and the newest copy says what the day is measured by', () => {
  const before = planned({ day: { meals: 5, calories: 1800, protein: 120 } });
  const after = planned({ calories: 700, day: { meals: 4, calories: 2100, protein: 140 } });
  const breakfast = log({ meal_type: 'Breakfast', planned: before, created_at: '2026-12-28T04:00:00+00:00', updated_at: '2026-12-28T18:00:00+00:00' });
  const lunch = log({ planned: after, created_at: '2026-12-28T08:00:00.5+00:00' });
  const dinner = other(300, { meal_type: 'Dinner', planned: null, created_at: '2026-12-28T15:00:00+00:00' });
  for (const logs of [[breakfast, lunch, dinner], [dinner, lunch, breakfast]]) {
    const facts = dayFacts(logs);
    assert.deepEqual([facts.meals, facts.target], [4, { calories: 2100, protein: 140 }]);
  }
});

test('dayFacts: no plan, and no meal', () => {
  const none = { calories: null, protein: null };
  assert.deepEqual(dayFacts([other(300, { planned: null, protein: 20 })]), { logged: 1, onPlan: 0, meals: null, calories: 300, protein: 20, target: none, withoutCalories: 0, withoutProtein: 0 });
  assert.deepEqual(dayFacts([]), { logged: 0, onPlan: 0, meals: null, calories: 0, protein: 0, target: none, withoutCalories: 0, withoutProtein: 0 });
});

test('dayFacts and standingOfMeal: numbers that arrive as text', () => {
  const text = (value: unknown) => value as number;
  const lunch = other(text('449.9'), { protein: text('20.5'), planned: planned({ calories: text('500'), day: { meals: text('5'), calories: text('1800'), protein: null } }) });
  assert.equal(standingOfMeal(lunch), 'different');
  assert.equal(standingOfMeal({ ...lunch, calories: text('450.0') }), 'close');
  assert.deepEqual(dayFacts([lunch, log({ meal_type: 'Dinner', planned: lunch.planned, calories: text('500.0'), protein: text('20.0') })]), {
    logged: 2, onPlan: 1, meals: 5, calories: 949.9, protein: 40.5, target: { calories: 1800, protein: null }, withoutCalories: 0, withoutProtein: 0,
  });
});
