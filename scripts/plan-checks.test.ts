import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountDoubt } from '../client/src/lib/nutrition/amount-check';
import { dayNutrients } from '../client/src/lib/nutrition/compute';
import { planNotes } from '../client/src/lib/nutrition/assign';
import { doubtId, planDoubts, plansToCheck, toAsk } from '../client/src/lib/nutrition/plan-checks';
import { toPointer, toSaveMeals } from '../client/src/lib/nutrition/plan-io';
import { replaceSummary, scalePreview } from '../client/src/lib/nutrition/summary';
import { targetsWarning } from '../client/src/lib/nutrition/targets';
import type { Food, Meal, MealItem, MealPlanDraft, Targets } from '../client/src/lib/nutrition/types';
import { itemFromFood, unitOptions } from '../client/src/lib/nutrition/units';
import { mostUsedFoods } from '../client/src/lib/nutrition/usage';
import { allFoods, ashaMeals, foods } from './fixtures/meal-plan-asha';

// Mistakes that a plan can hold without anything on screen saying so. They are questions, never blockers (spec §10.7).

const plain = (name: string, extra: Partial<Food> = {}): Food => ({ ...foods.rice, id: name, name, aliases: [], portions: [], ...extra });
const item = (f: Food, quantity: number, unit = f.serving_unit): MealItem => itemFromFood(f, unitOptions(f).find((u) => u.id === unit)!, quantity);
const eggs = plain('Eggs', { calories: 143, protein: 12.6, carbs: 0.7, fats: 9.5, diet_tag: 'egg' });
const targets = (calories: number): Targets => ({ calories, protein: null, carbs: null, fats: null });
const plan = (meals: Meal[], extra: Partial<MealPlanDraft> = {}): MealPlanDraft => ({ dietType: 'Eggetarian', targets: targets(1750), meals, ...extra });
const asha = (change: (meals: Meal[]) => void = () => {}, extra: Partial<MealPlanDraft> = {}) => { const meals = ashaMeals(); change(meals); return plan(meals, extra); };
const about = (list: Food[] = allFoods, allergies: string | null = null) => ({ byId: new Map(list.map((f) => [f.id, f])), allergies });
const texts = (p: MealPlanDraft, ctx = about()) => planDoubts(p, ctx).map((d) => d.text);

test('an amount with almost no food in it is a doubt', () => {
  const little: [MealItem, boolean][] = [
    [item(eggs, 2), true], [item(plain('Dates', { calories: 107 }), 3), true], [item(foods.milk, 1), true],
    [item(foods.almonds, 5), false],        // 29 kcal: five grams of almonds is a real amount
    [item(foods.egg, 2, 'egg'), false], [item(foods.almonds, 1, 'almond'), false], [item(foods.bread, 0.07, 'slice'), true],
    [item(eggs, 12), false], [item(plain('Fine Salt', { calories: 0 }), 2), false], [item(plain('Turmeric Powder'), 1), false],
    [item(plain('Green tea', { calories: 0 }), 2), false], [item(plain('Green tea', { calories: 1, serving_unit: 'ml' }), 2), true],
    [item(plain('Cornetto', { serving_size: 72, serving_unit: 'g(1cone)', calories: 250 }), 1), true],
    [item(plain('Cornetto', { serving_size: 72, serving_unit: 'g(1cone)', calories: 250 }), 72), false],
    [item(plain('Laddu', { serving_size: 1, serving_unit: 'pcs', calories: 18 }), 1), false],
  ];
  for (const [i, doubt] of little) assert.equal(amountDoubt(i), doubt ? 'little' : null, `${i.food_name} ${i.quantity} ${i.unit}`);
});

test('and so is one that nobody eats in a day', () => {
  const much: [MealItem, number | null, boolean][] = [
    [item(foods.rice, 2000), null, true], [item(foods.rice, 250), null, false], [item(foods.rice, 320), 1200, true], [item(foods.rice, 320), 4000, false],
    [item(foods.egg, 40, 'egg'), 2000, true], [item(plain('Cucumber', { calories: 15 }), 3600), null, true],
    [item(plain('Water', { calories: 0, serving_unit: 'ml' }), 3000), null, false], [item(foods.milk, 1000), null, false],
    [item(plain('Ghee', { calories: 900 }), 100), null, true], [item(plain('Fine Salt', { calories: 0 }), 100), null, true], [item(plain('Ghee', { calories: 900 }), 15), null, false],
  ];
  for (const [i, target, doubt] of much) assert.equal(amountDoubt(i, target), doubt ? 'much' : null, `${i.food_name} ${i.quantity} ${i.unit}`);
});

test('the whole example plan has nothing to check', () => {
  assert.deepEqual(texts(asha()), []);
});

test('a doubtful amount says where it is and what is odd about it', () => {
  const p = asha((m) => { m[0].items[0] = item(eggs, 2); m[4].items.push(item(foods.rice, 2000)); m[2].items.push(item(plain('Ghee', { calories: 0, protein: 0, carbs: 0, fats: 0 }), 100)); });
  const doubts = planDoubts(p, about([...allFoods, eggs])).filter((d) => d.where);
  assert.deepEqual(doubts.map((d) => [d.text, d.where]), [
    ['Breakfast · Eggs: 2 g is only 3 kcal.', { key: 'breakfast', index: 0 }],
    ['Lunch · Ghee: 100 g is a lot.', { key: 'lunch', index: 4 }],
    ['Dinner · Rice, raw: 2000 g is 7,100 kcal.', { key: 'dinner', index: 3 }],
  ]);
  assert.ok(doubts.every((d) => d.ask));
});

test('food that goes against the diet or an allergy is asked about before it goes out', () => {
  const p = asha((m) => { m[2].items.push(item(foods.chicken, 100)); m[3].items.push(item(foods.peanutButter, 20)); });
  assert.deepEqual(texts(p, about(allFoods, 'Peanuts')), ['Lunch · Chicken breast, raw: not eggetarian.', 'Evening snack · Peanut butter: check allergy: peanuts.']);
  const written = asha((m) => { m[1] = { key: 'mid_morning_snack', title: '', items: [], legacy: { description: 'Peanut chikki (1 pc)', calories: 150, protein: 3, carbs: 15, fats: 8 } }; });
  assert.deepEqual(texts(written, about(allFoods, 'Peanuts')), ['Mid-morning snack · Peanut chikki (1 pc): check allergy: peanuts.']);
  // Without the food list, the names still count.
  assert.deepEqual(texts(p, about([], 'Peanuts')).length, 2);
});

test('a plan without food, or with a day far from its target', () => {
  const none = ashaMeals().map((m) => ({ ...m, title: '', items: [] }));
  assert.deepEqual(texts(plan(none)), ['There are no foods in this plan.']);
  const half = asha((m) => { m[2].items = []; m[4].items = []; });
  const kcal = Math.round(dayNutrients(half.meals).calories);
  assert.deepEqual(texts(half), [`The day is ${kcal} kcal, ${(1750 - kcal).toLocaleString('en-US')} under the target of 1,750.`]);
  assert.deepEqual(texts(asha(undefined, { targets: targets(1300) })), ['The day is 1,626 kcal, 326 over the target of 1,300.']);
  // A written meal that never listed its calories: the total isn't known, so it can't be far from anything.
  const unknown = { ...half, meals: half.meals.map((m) => (m.key === 'lunch' ? { ...m, items: [], legacy: { description: 'Rice and curry', calories: null, protein: null, carbs: null, fats: null } } : m)) };
  assert.deepEqual(texts(unknown), []);
});

test('a target nobody can mean', () => {
  assert.deepEqual(texts(asha(undefined, { targets: targets(175) }))[0], 'The target is 175 kcal, which is very low for a whole day.');
  assert.equal(targetsWarning(targets(17500)), '17,500 kcal is very high for a whole day.');
  assert.equal(targetsWarning(targets(1750)), null);
  assert.equal(targetsWarning({ calories: 1750, protein: 130, carbs: 200, fats: 50 }), null);   // 1,770
  assert.equal(targetsWarning({ calories: 1750, protein: 130, carbs: 300, fats: 80 }), 'The protein, carbs and fat add up to about 2440 kcal, not 1750.');
  assert.equal(targetsWarning({ calories: 1750, protein: 130, carbs: null, fats: 50 }), null);   // one is open, so it can still fit
  assert.equal(targetsWarning({ calories: 1200, protein: 350, carbs: null, fats: null }), 'The protein alone comes to about 1400 kcal, more than 1200.');
});

test('values that do not add up are said, and not asked about: only the food list can put them right', () => {
  const odd = plain('Rice cooked', { verified: false, calories: 130, protein: 2.7, carbs: 164, fats: 0.3 });
  const odd2 = plain('Besan', { verified: false, calories: 532, protein: 22, carbs: 575, fats: 7 });
  const p = asha((m) => { m[2].items[0] = item(odd, 180); m[4].items.push(item(odd2, 20), item(odd, 50)); });
  const doubts = planDoubts(p, about([...allFoods, odd, odd2]));
  assert.deepEqual(doubts.map((d) => [d.text, d.ask]), [["Rice cooked and Besan have values that don't add up, so the totals may be wrong.", false]]);
  assert.deepEqual(texts(p, about([...allFoods, { ...odd, verified: true }, { ...odd2, verified: true }])), []);
});

test('what the coach has confirmed is not asked again, a new doubt is', () => {
  const ctx = about([...allFoods, eggs]);
  const doubts = planDoubts(asha((m) => { m[0].items[0] = item(eggs, 2); }), ctx);
  const confirmed = new Set(doubts.map(doubtId));
  assert.equal(toAsk(doubts, new Set()).length, 1);
  assert.deepEqual(toAsk(doubts, confirmed), []);
  assert.equal(toAsk(planDoubts(asha((m) => { m[0].items[0] = item(eggs, 3); }), ctx), confirmed).length, 1);
  assert.deepEqual(toAsk(planDoubts(asha((m) => { m[1].items.push(item(eggs, 2)); m[0].items[0] = item(foods.egg, 2, 'egg'); }), ctx), confirmed), [], 'the same amount in another meal');
  // Kept in the browser, so it doesn't say what the client is allergic to.
  const allergic = planDoubts(asha((m) => { m[3].items.push(item(foods.peanutButter, 20)); }), about(allFoods, 'Peanuts'));
  assert.doesNotMatch(allergic.map(doubtId).join(), /peanut/i);
});

test('an amount that looks wrong is said when a plan goes to other clients', () => {
  assert.deepEqual(planNotes(asha((m) => { m[0].items[0] = item(eggs, 2); })), ['Check the amount. Breakfast · Eggs: 2 g is only 3 kcal.']);
  assert.deepEqual(planNotes(asha()), []);
});

test('an amount that looks wrong is never offered as the usual one', () => {
  const row = (quantity: number) => ({ meal_type: 'Breakfast', items: [{ ...item(foods.egg, 2), quantity }] });
  const [first] = mostUsedFoods([row(2), row(2), row(2), row(100)], 'breakfast', allFoods, 'Eggetarian');
  assert.deepEqual([first.food.id, first.quantity, first.unit.id], ['f-egg', 100, 'g']);
  const [only] = mostUsedFoods([row(2)], 'breakfast', allFoods, 'Eggetarian');
  assert.deepEqual([only.quantity, only.unit.id], [100, 'g']);
});

test('scaling and replacing point at an amount that they make doubtful', () => {
  const meals: Meal[] = [{ key: 'lunch', title: '', items: [item(foods.rice, 100), item(plain('Cucumber', { calories: 15, protein: 0.7, carbs: 3.6, fats: 0.1 }), 1000)] }];
  assert.deepEqual(scalePreview(meals, 1400, null).changes.map((c) => [c.name, c.check]), [['Rice, raw', false], ['Cucumber', true]]);
  assert.equal(replaceSummary(item(foods.rice, 150), item(plain('Cucumber', { calories: 15 }), 3550)).check, 'Check the amount: 3550 g is a lot.');
  assert.equal(replaceSummary(item(foods.rice, 100), item(foods.dal, 225)).check, null);
});

test("clients' plans with an amount that looks wrong are listed, from the plan their app shows", () => {
  const row = (user_id: string, meals: Meal[], calories = 1750, extra: object = {}) => toSaveMeals(plan(meals, { targets: targets(calories) })).map((m) => ({
    user_id, meal_type: m.meal_type, day_of_week: 'Daily', description: m.description, calories: m.calories, protein: m.protein, carbs: m.carbs, fats: m.fats,
    items: m.items, calories_target: calories, diet_type: 'Eggetarian', updated_at: '2026-12-01T00:00:00Z', ...extra,
  }));
  const user = (id: string, name: string | null, calories = 1750) => ({ id, full_name: name, email: `${id}@example.com`, active_meal_plan: toPointer(plan([], { targets: targets(calories) })) });
  const wrong = ashaMeals(); wrong[0].items[0] = item(eggs, 2);
  const rows = [...row('b', wrong), ...row('a', ashaMeals()), ...row('c', wrong, 1500), ...row('c', ashaMeals()), ...row('d', ashaMeals(), 175)];
  assert.deepEqual(plansToCheck([user('b', 'Bina'), user('a', 'Asha'), user('c', 'Chitra'), user('d', null, 175), { ...user('e', 'Esha'), active_meal_plan: null }], rows as never), [
    { id: 'b', name: 'Bina', doubts: ['Breakfast · Eggs: 2 g is only 3 kcal.'] },
    { id: 'd', name: 'd@example.com', doubts: ['The target is 175 kcal, which is very low for a whole day.'] },
  ], "Chitra's old plan for 1,500 kcal isn't the one she sees");
});
