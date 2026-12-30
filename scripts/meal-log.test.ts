import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cookingOil, dayFacts, eatenAmounts, isTyped, LOGGED_MEALS, planFoods, plannedAmounts, plannedCopy, standingOfMeal, type DayPlan, type EatenFood, type MealLog, type PlannedMeal, type TypedFood } from '../shared/meal-log';
import { itemLine } from '../shared/nutrition/describe';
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

test('cookingOil: a spoon of it, as a food that a logged meal may hold', () => {
  assert.deepEqual(eatenAmounts([cookingOil('tsp', 1)]), { calories: 39.8, protein: 0, carbs: 0, fats: 4.5 });
  assert.deepEqual(eatenAmounts([cookingOil('tbsp', 1)]), { calories: 120.2, protein: 0, carbs: 0, fats: 13.6 });
  assert.deepEqual(eatenAmounts([rice(150), cookingOil('tbsp', 2.5)]), { calories: 495.6, protein: 4.1, carbs: 42, fats: 34.5 });
  assert.deepEqual([itemLine(cookingOil('tsp', 1)), itemLine(cookingOil('tbsp', 2.5))], ['Cooking oil — 1 tsp (4.5 g)', 'Cooking oil — 2.5 tbsp (34 g)']);
  assert.equal(cookingOil('tsp', 1).food_id, 'cooking-oil');
  assert.deepEqual(planFoods([cookingOil('tbsp', 2)]), [cookingOil('tbsp', 2)], 'the shape that the database takes');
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

// ---------------------------------------------------------------- the plan, as a logged meal keeps it

/** A food as the dashboard writes it into a plan; the same as in scripts/db-tests/meal-logs.mjs, which asks the database. */
const food = (change: Record<string, unknown> = {}) => ({
  food_id: 'rice', food_name: 'Rice, white, cooked', quantity: 150, unit: 'g', unit_plural: 'g', unit_base_amount: 1, unit_step: 5,
  base: { serving_size: 100, serving_unit: 'g', calories: 130, protein: 2.7, carbs: 28, fats: 0.3 }, ...change,
});
const base = (change: Record<string, unknown>) => food({ base: { ...food().base, ...change } });
const without = (key: string) => Object.fromEntries(Object.entries(food()).filter(([name]) => name !== key));

test('planFoods: the foods the database takes stay as they are', () => {
  const good = {
    'foods of the list': [food(), food({ unit: 'cup', unit_plural: 'cups', unit_base_amount: 158, unit_grams: 158, unit_step: 0.5, quantity: 0.01, locked: true })],
    'a food as an older plan has it': [food({ unit_plural: undefined, unit_grams: null, unit_step: undefined })],
    'the largest amount': [food({ quantity: 9999, food_name: 'x'.repeat(200) })],
    'a name of 200 letters that take two places each': [food({ food_name: '🍚'.repeat(200) })],
    'no calories at all': [base({ calories: 0, protein: 0, carbs: 0, fats: 0 })],
    '40 foods': Array.from({ length: 40 }, () => food()),
  };
  for (const [what, foods] of Object.entries(good)) assert.equal(planFoods(foods), foods, what);
});

test('planFoods: null for anything the database refuses', () => {
  const bad = {
    'nothing': null, 'left out': undefined, 'no foods': [], '41 foods': Array.from({ length: 41 }, () => food()), 'foods as an object': { 0: food() }, 'foods as text': 'rice', 'foods as written JSON': JSON.stringify([food()]),
    'a food as text': ['rice'], 'a food as null': [null], 'a food as a list': [[]], 'an empty food': [{}], 'one bad food among good ones': [food(), food({ quantity: 0 })],
    'quantity 0': [food({ quantity: 0 })], 'quantity 10,000': [food({ quantity: 10000 })], 'quantity as text': [food({ quantity: '150' })], 'no quantity': [without('quantity')], 'a quantity nobody can count with': [food({ quantity: Number.NaN })],
    'without its id': [without('food_id')], 'without a name': [food({ food_name: ' ' })], 'a name of 201': [food({ food_name: 'x'.repeat(201) })], 'a unit as a number': [food({ unit: 5 })], 'a unit of 0 g': [food({ unit_base_amount: 0 })],
    'a plural as an object': [food({ unit_plural: {} })], 'a weight as text': [food({ unit_grams: '30' })], 'a step as text': [food({ unit_step: 'one' })],
    'no values': [food({ base: null })], 'values as a list': [food({ base: [] })], 'a serving of 0': [base({ serving_size: 0 })], 'a serving without its unit': [base({ serving_unit: null })], 'negative calories': [base({ calories: -1 })], 'fat as text': [base({ fats: '3' })], 'no carbs': [base({ carbs: undefined })],
    'a food far too long': [food({ more: 'x'.repeat(3000) })],
    // A plan has no typed foods, and the database would look at this one as if it were.
    'a food of the list that says it is typed': [food({ typed: true })],
  };
  for (const [what, foods] of Object.entries(bad)) assert.equal(planFoods(foods), null, what);
});

test('planFoods: a food may be 3,000 letters long, counted as the database writes it', () => {
  const written = '{"food_id": "rice", "food_name": "Rice, white, cooked", "quantity": 150, "unit": "g", "unit_plural": "g", "unit_base_amount": 1, "unit_step": 5, "base": {"serving_size": 100, "serving_unit": "g", "calories": 130, "protein": 2.7, "carbs": 28, "fats": 0.3}, "more": ""}';
  assert.deepEqual(JSON.parse(written), food({ more: '' }));
  const { length } = written;
  assert.notEqual(planFoods([food({ more: 'x'.repeat(3000 - length) })]), null);
  assert.equal(planFoods([food({ more: 'x'.repeat(3001 - length) })]), null);
});

const planOf = (change: Partial<DayPlan> = {}): DayPlan => ({
  target: 1800,
  meals: [
    { meal_type: 'Breakfast', description: 'Oats with milk', calories: 400, protein: 20.1, carbs: 50, fats: 9, items: null },
    { meal_type: 'Lunch', description: 'Rice and dal', calories: 500, protein: 24.2, carbs: 80, fats: 9, items: [rice()] },
    { meal_type: 'Dinner', description: null, calories: 600, protein: 30, carbs: 60, fats: 20, items: null },
  ], ...change,
});
/** The plan with another lunch. */
const lunchOf = (change: Partial<DayPlan['meals'][number]>) => planOf({ meals: planOf().meals.map((meal) => (meal.meal_type === 'Lunch' ? { ...meal, ...change } : meal)) });

test('plannedCopy: a text plan, and a plan of foods', () => {
  const day = { meals: 3, calories: 1800, protein: 74.3 };   // and not 74.30000000000001
  assert.deepEqual(plannedCopy(planOf(), 'Breakfast'), { description: 'Oats with milk', calories: 400, protein: 20.1, carbs: 50, fats: 9, items: null, day });
  assert.deepEqual(plannedCopy(planOf(), 'Lunch'), { description: 'Rice and dal', calories: 500, protein: 24.2, carbs: 80, fats: 9, items: [rice()], day });
  assert.equal(plannedCopy(planOf(), 'Dinner')?.description, null);
});

test('plannedCopy: null for a meal that isn’t in the plan', () => {
  assert.deepEqual([plannedCopy(planOf(), 'Evening Snack'), plannedCopy(planOf(), 'Extra'), plannedCopy(planOf({ meals: [] }), 'Lunch')], [null, null, null]);
});

test('plannedCopy: a target of 0 is none, and so is one the database refuses', () => {
  for (const [target, kept] of [[0, null], [-100, null], [null, null], [Number.NaN, null], [100_001, null], [1, 1], [100_000, 100_000]] as const) assert.equal(plannedCopy(planOf({ target }), 'Lunch')?.day.calories, kept, String(target));
});

test('plannedCopy: a missing protein makes the day’s protein unknown, not less', () => {
  for (const protein of [null, Number.NaN, -1, 20_001]) assert.equal(plannedCopy(lunchOf({ protein }), 'Breakfast')?.day.protein, null, String(protein));
  assert.equal(plannedCopy(lunchOf({ protein: 0 }), 'Breakfast')?.day.protein, 50.1, 'none is not unknown');
});

test('plannedCopy: whatever the plan says, the copy is one the database takes', () => {
  const strange = plannedCopy(lunchOf({ description: `${'x'.repeat(4999)}🍚🍚`, calories: 20_001, protein: -1, carbs: Number.NaN, fats: 20_000, items: [{ ...rice(), quantity: 0 }] }), 'Lunch')!;
  assert.deepEqual({ ...strange, description: null }, { description: null, calories: null, protein: null, carbs: null, fats: 20_000, items: null, day: { meals: 3, calories: 1800, protein: null } });
  // 5,000 letters, and the last one is whole: half of one is a text the database can't read.
  assert.equal(strange.description, `${'x'.repeat(4999)}🍚`);
  const text = plannedCopy(lunchOf({ calories: '500' as unknown as number }), 'Lunch')!;
  assert.equal(text.calories, 500, 'a number that arrived as text');
});

test('plannedAmounts: the plan’s numbers, as the log’s own columns take them', () => {
  assert.deepEqual(plannedAmounts(planned()), { calories: 500, protein: 20, carbs: 80, fats: 9 });
  assert.deepEqual(plannedAmounts(planned({ calories: 20_000, protein: 2000, carbs: 2000.1, fats: null })), { calories: 20_000, protein: 2000, carbs: null, fats: null });
});
