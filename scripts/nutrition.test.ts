import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allFoods, ashaMeals, foods } from './fixtures/meal-plan-asha';
import { dayNutrients, foodChanged, itemNutrients, mealNutrients, roundNutrients } from '../client/src/lib/nutrition/compute';
import { convertQuantity, isMassUnit, itemFromFood, roundToStep, stepFor, unitOptions } from '../client/src/lib/nutrition/units';
import { replaceFood, scaleMeal, scalePlan } from '../client/src/lib/nutrition/scale';
import { targetBand } from '../client/src/lib/nutrition/targets';
import { defaultMealTitle, itemLine, mealDescription } from '../client/src/lib/nutrition/describe';
import { parseFoodQuery, searchFoods, type FoodMatch } from '../client/src/lib/nutrition/search';
import { allergyWarning, dietWarning } from '../client/src/lib/nutrition/guards';
import { splitLegacyDescription, suggestFood } from '../client/src/lib/nutrition/legacy';
import { MEAL_KEYS, MEAL_TYPES } from '../client/src/lib/nutrition/types';

const top = (m: FoodMatch[]) => [m[0].food.name, m[0].unit.id, m[0].quantity];

test('day totals match the canvas plan', () => {
  assert.deepEqual(roundNutrients(dayNutrients(ashaMeals())), { calories: 1626, protein: 97.2, carbs: 238.4, fats: 34.7 });
  assert.equal(roundNutrients(mealNutrients(ashaMeals()[0])).calories, 404);
});
test('itemNutrients uses the item snapshot, not the current food', () => {
  const item = ashaMeals()[2].items[0];               // rice 60 g
  const changed = { ...foods.rice, calories: 999 };
  assert.equal(Math.round(itemNutrients(item).calories), 213);
  assert.equal(foodChanged(item, changed), true);
  assert.equal(foodChanged(item, foods.rice), false);
});
test('stepFor follows the gram steps', () => {
  assert.equal(stepFor('mass', 40, 1), 5); assert.equal(stepFor('mass', 50, -1), 5);
  assert.equal(stepFor('mass', 60, 1), 10); assert.equal(stepFor('mass', 200, 1), 25); assert.equal(stepFor(0.5, 2, 1), 0.5);
});
test('stepFor boundaries', () => {
  assert.equal(stepFor('mass', 200, -1), 10);
  assert.equal(stepFor('mass', 199, 1), 10);
  assert.equal(stepFor('mass', 50, 1), 10);
  assert.equal(stepFor('mass', 49, 1), 5);
  assert.equal(stepFor('mass', 201, -1), 25);
});
test('roundToStep never returns zero and avoids float noise', () => {
  assert.equal(roundToStep(0.2, 5), 5);
  assert.equal(roundToStep(0, 0.5), 0.5);
  assert.equal(roundToStep(0.3, 0.1), 0.3);
  assert.equal(roundToStep(0.1 + 0.2, 0.1), 0.3);
  assert.equal(roundToStep(1.3, 0.5), 1.5);
  assert.equal(roundToStep(64.6, 5), 65);
});
test('convertQuantity round trip stays within a step', () => {
  const milk = ashaMeals()[0].items[2];               // 200 ml
  const glass = unitOptions(foods.milk).find(u => u.id === 'glass')!;
  const ml = unitOptions(foods.milk)[0];
  assert.equal(convertQuantity(milk, glass).quantity, 1);
  assert.equal(convertQuantity(convertQuantity(milk, glass), ml).quantity, 200);
});
test('convertQuantity g to katori', () => {
  const dalOptions = unitOptions(foods.dal);
  const grams = itemFromFood(foods.dal, dalOptions[0], 150);
  const katori = convertQuantity(grams, dalOptions.find(u => u.id === 'katori')!);
  assert.equal(katori.quantity, 1);
  assert.equal(katori.unit, 'katori');
  assert.equal(katori.unit_base_amount, 150);
  assert.equal(Math.round(itemNutrients(katori).calories), Math.round(itemNutrients(grams).calories));
});
test('unit options put the base unit first', () => {
  const o = unitOptions(foods.egg);
  assert.deepEqual(o.map(u => [u.id, u.step]), [['g', 'mass'], ['egg', 1]]);
  assert.equal(isMassUnit('ml'), true); assert.equal(isMassUnit('katori'), false);
});
test('scalePlan reaches the target with sensible rounding', () => {
  const { meals, changes } = scalePlan(ashaMeals(), 1750);
  assert.equal(Math.round(dayNutrients(meals).calories), 1746);
  assert.deepEqual(changes.map(c => [c.food_name, c.from, c.to]),
    [['Low fat milk', 200, 270], ['Almonds', 10, 11], ['Rice, raw', 60, 80]]);
});
test('scalePlan leaves locked items and legacy meals alone', () => {
  const meals = ashaMeals();
  meals[2].items[0] = { ...meals[2].items[0], locked: true };
  const legacy = { description: 'Poha, tea', calories: 300, protein: 8, carbs: 50, fats: 6 };
  meals[3] = { ...meals[3], items: [], legacy };
  const { meals: out, changes } = scalePlan(meals, 1750);
  assert.equal(out[2].items[0].quantity, 60);
  assert.equal(changes.some(c => c.food_name === 'Rice, raw'), false);
  assert.deepEqual(out[3].legacy, legacy);
  assert.deepEqual(roundNutrients(mealNutrients(out[3])), { calories: 300, protein: 8, carbs: 50, fats: 6 });
  assert.equal(changes.some(c => c.key === 'evening_snack'), false);
  assert.equal(meals[2].items[0].quantity, 60);       // input not mutated
});
test('scaleMeal scales one meal', () => {
  const b = ashaMeals()[0];
  const { meal, changes } = scaleMeal(b, 500);
  assert.ok(Math.abs(mealNutrients(meal).calories - 500) < 30);
  assert.ok(changes.length > 0);
  assert.equal(b.items[2].quantity, 200);
});
test('replaceFood keeps calories close', () => {
  const paneer = itemFromFood(foods.lowFatPaneer, unitOptions(foods.lowFatPaneer)[0], 100);   // 170 kcal
  assert.equal(replaceFood(paneer, foods.tofu, unitOptions(foods.tofu)[0]).quantity, 110);   // 168 kcal
});
test('targetBand bands', () => {
  assert.deepEqual(targetBand(1626, 1750), { status: 'near', difference: -124 });
  assert.equal(targetBand(97.2, 110).status, 'off'); assert.equal(targetBand(1796, 1750).status, 'on');
});
test('item lines for the phone app', () => {
  const [b, , , , d] = ashaMeals();
  assert.equal(itemLine(b.items[0]), 'Whole egg — 2 eggs (100 g)');
  assert.equal(itemLine(b.items[2]), 'Low fat milk — 200 ml');
  assert.equal(itemLine(d.items[0]), 'Roti (wheat flour) — 2 roti (60 g)');
  assert.equal(mealDescription(b).split('\n')[0], 'Eggs on toast with milk');
});
test('item line uses the singular for one and trims trailing zeros', () => {
  const egg = itemFromFood(foods.egg, unitOptions(foods.egg)[1], 1);
  assert.equal(itemLine(egg), 'Whole egg — 1 egg (50 g)');
  assert.equal(itemLine({ ...egg, quantity: 1.5 }), 'Whole egg — 1.5 eggs (75 g)');
});
test('defaultMealTitle', () => {
  const [, , lunch] = ashaMeals();
  assert.equal(defaultMealTitle(lunch.items), 'Rice, raw and Masoor dal, cooked');
  assert.equal(defaultMealTitle([lunch.items[2]]), 'Curd');
  assert.equal(defaultMealTitle([lunch.items[2], ashaMeals()[4].items[0]]), 'Curd and Roti');
});
test('search understands quantities and units', () => {
  assert.deepEqual(top(searchFoods(allFoods, '2 roti', 'Eggetarian')), ['Roti (wheat flour)', 'roti', 2]);
  assert.deepEqual(top(searchFoods(allFoods, 'paneer 100', 'Eggetarian')), ['Low fat paneer', 'g', 100]);
  assert.deepEqual(top(searchFoods(allFoods, '1.5 scoop whey', 'Eggetarian')), ['Whey protein', 'scoop', 1.5]);
  assert.equal(searchFoods(allFoods, 'chicken', 'Vegetarian').length, 0);
  assert.equal(searchFoods(allFoods, 'chicken', 'Vegetarian', { showAll: true })[0].dietWarning, 'Not vegetarian');
  assert.equal(top(searchFoods(allFoods, 'dahi', 'Vegetarian'))[0], 'Curd (dahi)');
});
test('parseFoodQuery handles a number glued to a unit', () => {
  assert.deepEqual(parseFoodQuery('paneer 100g'), { quantity: 100, unitWord: 'g', words: ['paneer'] });
  assert.deepEqual(parseFoodQuery('paneer 100 g'), { quantity: 100, unitWord: 'g', words: ['paneer'] });
  assert.deepEqual(parseFoodQuery('2 roti'), { quantity: 2, unitWord: null, words: ['roti'] });
  assert.equal(top(searchFoods(allFoods, 'paneer 100g', 'Vegetarian'))[1], 'g');
});
test('search hides hidden foods and respects usage ties', () => {
  const hidden = allFoods.map(f => (f === foods.lowFatPaneer ? { ...f, hidden: true } : f));
  assert.equal(top(searchFoods(hidden, 'paneer', 'Vegetarian'))[0], 'Full fat paneer');
  assert.equal(top(searchFoods(allFoods, 'paneer', 'Vegetarian', { usage: { 'f-paneer-ff': 5 } }))[0], 'Full fat paneer');
  assert.equal(searchFoods(allFoods, 'paneer', 'Vegetarian', { limit: 1 }).length, 1);
});
test('allergyWarning reads sentences and ignores none', () => {
  assert.equal(allergyWarning(foods.peanutButter, 'Allergic to peanuts and prawns'), 'Check allergy: peanuts');
  assert.equal(allergyWarning(foods.peanutButter, 'None'), null);
  assert.equal(allergyWarning(foods.peanutButter, null), null);
});
test('allergyWarning ignores "no known allergies"', () => {
  assert.equal(allergyWarning(foods.peanutButter, 'No known allergies'), null);
  assert.equal(allergyWarning(foods.almonds, 'nil'), null);
  assert.equal(allergyWarning({ name: 'Prawn curry', aliases: [] }, 'Allergic to peanuts and prawns'), 'Check allergy: prawns');
});
test('dietWarning by diet', () => {
  assert.equal(dietWarning(foods.egg, 'Vegetarian'), 'Not vegetarian');
  assert.equal(dietWarning(foods.egg, 'Eggetarian'), null);
  assert.equal(dietWarning(foods.chicken, 'Eggetarian'), 'Not eggetarian');
  assert.equal(dietWarning(foods.chicken, 'Non-Vegetarian'), null);
  assert.equal(dietWarning(foods.tofu, 'Vegetarian'), null);
});
test('legacy text splits and only exact matches are suggested', () => {
  const parts = splitLegacyDescription('Banana (100 g), Almond (10 pcs), Vegetables');
  assert.deepEqual(parts.map(p => [p.name, p.quantity, p.unit]), [['Banana', 100, 'g'], ['Almond', 10, 'pcs'], ['Vegetables', null, null]]);
  assert.equal(suggestFood(parts[1], allFoods)?.name, 'Almonds');
  assert.equal(suggestFood({ ...parts[1], name: 'Almond Butter Toast' }, allFoods), null);
  assert.equal(suggestFood(parts[2], allFoods), null);   // "Vegetables" is only part of "Mixed vegetables"
});
test('splitLegacyDescription splits on newlines', () => {
  const parts = splitLegacyDescription('Eggs (2 pcs)\nToast\n\nMilk (200 ml)');
  assert.deepEqual(parts.map(p => [p.name, p.quantity, p.unit]), [['Eggs', 2, 'pcs'], ['Toast', null, null], ['Milk', 200, 'ml']]);
});
test('meal types', () => {
  assert.deepEqual(MEAL_KEYS.map(k => MEAL_TYPES[k]), ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner']);
});
