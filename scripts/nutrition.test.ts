import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allFoods, ashaMeals, foods } from './fixtures/meal-plan-asha';
import { dayNutrients, foodChanged, itemNutrients, mealNutrients, roundNutrients } from '../client/src/lib/nutrition/compute';
import { convertQuantity, isMassUnit, itemFromFood, roundToStep, stepFor, unitOptions } from '../client/src/lib/nutrition/units';
import { replaceFood, scaleMeal, scalePlan } from '../client/src/lib/nutrition/scale';
import { targetBand } from '../client/src/lib/nutrition/targets';
import { defaultMealTitle, itemLine, mealDescription } from '../client/src/lib/nutrition/describe';
import { parseFoodQuery, searchFoods, type FoodMatch } from '../client/src/lib/nutrition/search';
import { foodFromRow } from '../client/src/lib/nutrition/food-row';
import { foodCredit, sourceLabel } from '../client/src/lib/nutrition/food-source';
import { allergyWarning, dietWarning } from '../client/src/lib/nutrition/guards';
import { splitLegacyDescription, suggestFood } from '../client/src/lib/nutrition/legacy';
import { MEAL_KEYS, MEAL_TYPES } from '../client/src/lib/nutrition/types';
import { fromRows, fromTemplateContent, parsePointer, toPointer, toSaveMeals, toTemplateContent, type MealPlanRow } from '../client/src/lib/nutrition/plan-io';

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
  assert.equal(roundToStep(0.2, 5), 0.2);   // less than a step stays what it is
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
  assert.deepEqual(o.map(u => [u.id, u.step]), [['g', 'mass'], ['egg', 1], ['oz', 0.5]]);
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

// ---- review fix round 1 ----
import type { Food } from '../client/src/lib/nutrition/types';
const mk = (o: Partial<Food> & { id: string; name: string }): Food => ({
  serving_size: 100, serving_unit: 'g', calories: 100, protein: 5, carbs: 10, fats: 3,
  verified: true, diet_tag: 'veg', aliases: [], portions: [], coach_id: null, ...o,
});

test('a food whose own unit word is the whole query is an exact match', () => {
  for (const q of ['egg', '2 egg', '2 eggs']) assert.equal(top(searchFoods(allFoods, q, 'Eggetarian'))[0], 'Whole egg', q);
  assert.deepEqual(top(searchFoods(allFoods, '2 eggs', 'Eggetarian')), ['Whole egg', 'egg', 2]);
  assert.deepEqual(top(searchFoods(allFoods, '4 egg whites', 'Eggetarian')), ['Egg white', 'egg white', 4]);
});
test('scalePlan ignores locked and legacy calories when computing the factor', () => {
  const meals = ashaMeals();
  meals[0].items = meals[0].items.map(i => ({ ...i, locked: true }));
  const legacy = { description: 'Thali', calories: 600, protein: 20, carbs: 80, fats: 20 };
  meals[2] = { ...meals[2], items: [], legacy };
  const before = JSON.stringify([meals[0], meals[2]]);
  const { meals: out } = scalePlan(meals, 2200);
  const kcal = dayNutrients(out).calories;
  assert.ok(Math.abs(kcal - 2200) / 2200 <= 0.05, `got ${kcal}`);
  assert.equal(JSON.stringify([out[0], out[2]]), before);
  assert.deepEqual(scalePlan(meals, 300).changes, []);   // fixed calories already above target
});
test('allergyWarning handles short allergens, plurals and filler words', () => {
  assert.equal(allergyWarning(foods.egg, 'Allergic to egg'), 'Check allergy: egg');
  const soy = mk({ id: 'f-soy', name: 'Soy chunks' });
  assert.equal(allergyWarning(soy, 'Allergic to soy'), 'Check allergy: soy');
  assert.equal(allergyWarning({ name: 'Coconut', aliases: [] }, 'Allergic to nuts'), null);
  assert.equal(allergyWarning({ name: 'Poha with peanuts', aliases: [] }, 'Fine with everything'), null);
  assert.equal(allergyWarning({ name: 'Tomato', aliases: [] }, 'Allergic to tomatoes'), 'Check allergy: tomatoes');
});
test('search cleans punctuation and reads fractions', () => {
  assert.deepEqual(top(searchFoods(allFoods, '2 roti,', 'Eggetarian')), ['Roti (wheat flour)', 'roti', 2]);
  // M4: so does a full stop, unless it is inside a number.
  for (const text of ['2 roti.', '2. roti', 'roti...']) assert.equal(top(searchFoods(allFoods, text, 'Eggetarian'))[0], 'Roti (wheat flour)', text);
  assert.deepEqual(top(searchFoods(allFoods, '2 roti.', 'Eggetarian')), ['Roti (wheat flour)', 'roti', 2]);
  assert.deepEqual(top(searchFoods(allFoods, '1.5 roti.', 'Eggetarian')), ['Roti (wheat flour)', 'roti', 1.5]);
  assert.deepEqual([parseFoodQuery('.5 roti').quantity, parseFoodQuery('200 g. rice').quantity, parseFoodQuery('dal.2 roti').words], [0.5, 200, ['dal', 'roti']]);
  assert.deepEqual(top(searchFoods(allFoods, 'paneer, 100g', 'Eggetarian')), ['Low fat paneer', 'g', 100]);
  assert.deepEqual(top(searchFoods(allFoods, '1/2 katori dal', 'Vegetarian')), ['Masoor dal, cooked', 'katori', 0.5]);
  assert.equal(parseFoodQuery('1/2 katori dal').quantity, 0.5);
});
test('a zero or negative quantity counts as no quantity', () => {
  assert.equal(parseFoodQuery('paneer 0').quantity, null);
  assert.deepEqual(top(searchFoods(allFoods, 'paneer 0', 'Vegetarian')), ['Low fat paneer', 'g', 100]);
});
test('per-piece base foods', () => {
  const samosa = mk({ id: 'f-sam', name: 'Samosa', serving_size: 1, serving_unit: 'pcs', calories: 260, portions: [{ label: 'box', base_amount: 6, grams: 180 }] });
  const laddu = mk({ id: 'f-lad', name: 'Laddu', serving_size: 1, serving_unit: 'pcs', calories: 200 });
  assert.deepEqual(top(searchFoods([samosa], 'samosa 2', 'Vegetarian')), ['Samosa', 'pcs', 2]);
  assert.deepEqual(top(searchFoods([samosa], 'samosa 360g', 'Vegetarian')), ['Samosa', 'box', 2]);
  assert.deepEqual(top(searchFoods([laddu], 'laddu 100g', 'Vegetarian')), ['Laddu', 'pcs', 1]);
});
test('convertQuantity to the same unit changes nothing', () => {
  const egg = { ...itemFromFood(foods.egg, unitOptions(foods.egg)[1], 1.5) };
  assert.deepEqual(convertQuantity(egg, unitOptions(foods.egg)[1]), egg);
});
test('bad data never produces NaN or Infinity', () => {
  const bad = mk({ id: 'f-bad', name: 'Bad', serving_size: 0, portions: [{ label: 'x', base_amount: 0 }, { label: 'y', base_amount: 10, step: 0 }, { label: 'z', base_amount: 5, step: -1 }] });
  assert.deepEqual(unitOptions(bad).map(u => [u.id, u.step]), [['g', 'mass'], ['y', 0.5], ['z', 0.5], ['oz', 0.5]]);
  const item = itemFromFood(bad, unitOptions(bad)[0], 50);
  const n = itemNutrients(item);
  assert.deepEqual(n, { calories: 0, protein: 0, carbs: 0, fats: 0 });
  const r = replaceFood(ashaMeals()[0].items[0], bad, unitOptions(bad)[0]);
  assert.ok(Number.isFinite(r.quantity) && r.quantity > 0);
  const { meals } = scalePlan([{ key: 'breakfast', title: 't', items: [item] }, ...ashaMeals().slice(1)], 1750);
  assert.ok(Number.isFinite(dayNutrients(meals).calories));
});
test('legacy fractions', () => {
  const [p] = splitLegacyDescription('Milk (1/2 glass)');
  assert.deepEqual([p.name, p.quantity, p.unit], ['Milk', 0.5, 'glass']);
});
test('replaceFood keeps the lock', () => {
  const paneer = { ...itemFromFood(foods.lowFatPaneer, unitOptions(foods.lowFatPaneer)[0], 100), locked: true };
  assert.equal(replaceFood(paneer, foods.tofu, unitOptions(foods.tofu)[0]).locked, true);
});

// ---- Task 9: plan-io

const ptr = { calories: 1600, dietType: 'Eggetarian' as const, protein: 100, carbs: null, fats: null };
const textRow = (meal_type: string, description: string, calories: number | string, over: Partial<MealPlanRow> = {}): MealPlanRow => ({
  meal_type, day_of_week: 'Daily', description, calories, protein: 10, carbs: 20, fats: 5,
  calories_target: 1600, diet_type: 'Eggetarian', updated_at: null, ...over,
});
const ashaTextRows = (): MealPlanRow[] => [
  textRow('Breakfast', 'Oats with milk', 300), textRow('Mid Morning Snack', 'Apple', 100), textRow('Lunch', 'Dal rice', 500),
  textRow('Evening Snack', 'Sprouts', 164), textRow('Dinner', 'Roti sabzi', 500),
];

test('fromRows keeps legacy meals untouched', () => {
  const d = fromRows(ashaTextRows(), ptr)!;
  assert.equal(d.meals.length, 5);
  assert.ok(d.meals.every((m) => m.legacy));
  assert.deepEqual(d.meals.map((m) => m.legacy), ashaTextRows().map((r) => ({ description: r.description, calories: r.calories, protein: 10, carbs: 20, fats: 5 })));
  assert.equal(dayNutrients(d.meals).calories, 1564);
  assert.equal(mealDescription(d.meals[2]), 'Dal rice');
});
test('fromRows reads the hyphen spelling', () => {
  const rows = ashaTextRows(); rows[1].meal_type = 'Mid-Morning Snack';
  assert.equal(fromRows(rows, ptr)!.meals[1].legacy!.description, 'Apple');
});
test('fromRows ignores rows for another pointer, prefers Daily, falls back to Monday', () => {
  const other = [textRow('Breakfast', 'Other', 999, { calories_target: 1800 }), textRow('Breakfast', 'Veg', 999, { diet_type: 'Vegetarian' })];
  assert.equal(fromRows(other, ptr), null);
  assert.equal(fromRows([], ptr), null);
  const monday = [textRow('Breakfast', 'Mon', 200, { day_of_week: 'Monday' }), textRow('Lunch', 'Tue', 1, { day_of_week: 'Tuesday' })];
  const d = fromRows(monday, ptr)!;
  assert.equal(d.meals[0].legacy!.description, 'Mon'); assert.deepEqual(d.meals[2].items, []); assert.equal(d.meals[2].legacy, undefined);
  const both = fromRows([...monday, textRow('Breakfast', 'Daily one', 150)], ptr)!;
  assert.equal(both.meals[0].legacy!.description, 'Daily one');
  assert.equal(both.targets.calories, 1600); assert.equal(both.targets.protein, 100);
});
test('fromRows coerces string numerics', () => {
  const d = fromRows([textRow('Breakfast', 'x', '404.5', { protein: '12.5', carbs: 'abc', fats: null, calories_target: '1600' })], ptr)!;
  assert.deepEqual(d.meals[0].legacy, { description: 'x', calories: 404.5, protein: 12.5, carbs: 0, fats: null });
});
test('toSaveMeals then fromRows round-trips item plans', () => {
  const draft = { dietType: 'Eggetarian' as const, targets: { calories: 1600, protein: 100, carbs: null, fats: null }, meals: ashaMeals() };
  const saved = toSaveMeals(draft);
  assert.deepEqual(saved.map((r) => r.meal_type), MEAL_KEYS.map((k) => MEAL_TYPES[k]));
  const rows: MealPlanRow[] = saved.map((s) => ({ ...s, day_of_week: 'Daily', calories_target: 1600, diet_type: 'Eggetarian', updated_at: null }));
  const back = fromRows(rows, parsePointer(toPointer(draft))!)!;
  assert.deepEqual(back.meals, draft.meals);
  back.meals.forEach((m, i) => {   // stored numbers equal a fresh recompute
    const { calories, protein, carbs, fats } = saved[i];
    assert.deepEqual({ calories, protein, carbs, fats }, roundNutrients(mealNutrients(m)));
  });
});
test('unit_step survives the items round trip and templates', () => {
  const meals = ashaMeals(); meals[0].items[0] = { ...meals[0].items[0], unit_step: 0.25 };
  const draft = { dietType: 'Vegetarian' as const, targets: { calories: 1600, protein: null, carbs: null, fats: null }, meals };
  const row = { ...toSaveMeals(draft)[0], day_of_week: 'Daily', calories_target: 1600, diet_type: 'Vegetarian', updated_at: null };
  const viaRows = fromRows([JSON.parse(JSON.stringify(row))], parsePointer(toPointer(draft))!)!;
  assert.equal(viaRows.meals[0].items[0].unit_step, 0.25);
  assert.equal(fromTemplateContent(toTemplateContent(draft)).meals[0].items[0].unit_step, 0.25);
});
test('toSaveMeals: legacy as is, empty item meal, 5 rows', () => {
  const d = fromRows(ashaTextRows(), ptr)!;
  d.meals[1] = { key: 'mid_morning_snack', title: '', items: [] }; d.meals[3] = { key: 'evening_snack', title: ' Snack ', items: [] };
  const s = toSaveMeals(d);
  assert.equal(s.length, 5);
  assert.deepEqual(s[0], { meal_type: 'Breakfast', description: 'Oats with milk', calories: 300, protein: 10, carbs: 20, fats: 5, items: null });
  assert.deepEqual(s[1], { meal_type: 'Mid Morning Snack', description: '', calories: 0, protein: 0, carbs: 0, fats: 0, items: [] });
  assert.equal(s[3].description, 'Snack'); assert.deepEqual(s[3].items, []);
});
test('parsePointer and toPointer', () => {
  assert.deepEqual(parsePointer('{"calories":1600,"dietType":"Vegetarian"}'), { calories: 1600, dietType: 'Vegetarian', protein: null, carbs: null, fats: null });
  assert.deepEqual(parsePointer({ calories: '1600', dietType: 'Eggetarian', protein: '90' }), { calories: 1600, dietType: 'Eggetarian', protein: 90, carbs: null, fats: null });
  for (const bad of [null, '', '  ', '{nope', '{}', '{"calories":0,"dietType":"Vegetarian"}', '{"calories":-5,"dietType":"Vegetarian"}',
    '{"calories":1600,"dietType":"Keto"}', '{"calories":1600}', '[]', '5']) assert.equal(parsePointer(bad), null, String(bad));
  const draft = { dietType: 'Vegetarian' as const, targets: { calories: 1600, protein: 100, carbs: 150, fats: null }, meals: [] };
  for (const bad of [{ calories: true }, { calories: [1600] }, { calories: 1599.6 }, { calories: '1600.5' }, { calories: 'abc' }, { calories: '' }])
    assert.equal(parsePointer({ ...bad, dietType: 'Vegetarian' }), null, JSON.stringify(bad));
  assert.equal(toPointer(draft), '{"calories":1600,"dietType":"Vegetarian","protein":100,"carbs":150,"fats":null}');
});

// A real seed template (sqlmigrationfiles/insert_meal_templates.sql, Option 1, Vegetarian): breakfast/lunch/dinner plus a snacks array.
const SEED_V1 = '{"breakfast":{"name":"Wheat Bread (2 pcs), Low fat paneer (100g), Vegetables","calories":310,"protein":27,"carbs":32.7,"fats":9.9},"lunch":{"name":"Rice (40g), Low Fat Paneer (100g)","calories":312,"protein":24.6,"carbs":35.7,"fats":8},"dinner":{"name":"Wheat Flour (40g), Soy Chunks (30g), Vegetables","calories":243,"protein":19.2,"carbs":40.7,"fats":0.4},"snacks":[{"id":"snack1","name":"Banana (100g)","calories":89,"protein":1.1,"carbs":22.8,"fats":0.3},{"id":"snack2","name":"Whey Protein (1 Scoop), Low Fat Milk (200ml)","calories":240,"protein":29.6,"carbs":12.2,"fats":8}]}';
test('template v1 and v2 both read', () => {
  const v1 = fromTemplateContent(SEED_V1, { dietType: 'Vegetarian', calories: 1200 });
  assert.equal(v1.meals.length, 5);
  assert.equal(v1.meals[1].legacy!.description, 'Banana (100g)');
  assert.equal(v1.meals[3].legacy!.description, 'Whey Protein (1 Scoop), Low Fat Milk (200ml)');
  assert.equal(v1.meals[2].legacy!.calories, 312);
  assert.equal(v1.targets.calories, 1200); assert.equal(v1.dietType, 'Vegetarian');
  assert.equal(fromTemplateContent(SEED_V1).targets.calories, 1194);   // sum when the row gives none
  const camel = fromTemplateContent('{"breakfast":{"name":"A","calories":1},"midMorningSnack":{"name":"B","calories":2}}');
  assert.equal(camel.meals[1].legacy!.description, 'B');
  const draft = { dietType: 'Eggetarian' as const, targets: { calories: 1626, protein: 97, carbs: null, fats: null }, meals: ashaMeals() };
  const v2 = fromTemplateContent(toTemplateContent(draft));
  assert.deepEqual(v2, JSON.parse(JSON.stringify(draft)));   // JSON drops undefined fields
});
test('toTemplateContent keeps name and macros for older readers', () => {
  const draft = { dietType: 'Vegetarian' as const, targets: { calories: 1626, protein: null, carbs: null, fats: null }, meals: ashaMeals() };
  const j = JSON.parse(toTemplateContent(draft));
  assert.equal(j.version, 2);
  assert.equal(j.breakfast.name, mealDescription(draft.meals[0]));
  assert.equal(j.breakfast.calories, 404);
  assert.equal(j.mid_morning_snack.title, 'Banana and almonds');
  const legacyDraft = fromTemplateContent(SEED_V1, { dietType: 'Vegetarian', calories: 1200 });
  assert.deepEqual(fromTemplateContent(toTemplateContent(legacyDraft)), legacyDraft);
});
test('unreadable template content throws a clear error', () => {
  for (const bad of ['', 'nope', '[]', '{}', '{"foo":1}', '{"version":2}', '{"version":3}', '{"version":2,"dietType":"Keto","targets":{"calories":1}}',
    '{"version":2,"dietType":"Vegetarian","targets":{"calories":1200},"lunch":{"title":"x","items":[{}]}}'])
    assert.throws(() => fromTemplateContent(bad), /template/i, bad);
});

test('v2 template meals are readable by the phone and the old template table', () => {
  const draft = { dietType: 'Eggetarian' as const, targets: { calories: 1626, protein: null, carbs: null, fats: null }, meals: ashaMeals() };
  const content = JSON.parse(toTemplateContent(draft));
  // mobile/src/hooks/usePlans.ts KEYS + MealTemplateTable parseMealContent: top-level keys, name + calories
  const KEYS = ['breakfast', 'mid_morning_snack', 'lunch', 'evening_snack', 'dinner'];
  const found = KEYS.filter((k) => content[k]).map((k) => ({ name: content[k].name, calories: Number(content[k].calories) }));
  assert.equal(found.length, 5);
  found.forEach((f, i) => { assert.equal(f.name, mealDescription(draft.meals[i])); assert.equal(f.calories, roundNutrients(mealNutrients(draft.meals[i])).calories); });
  assert.equal(content.meals, undefined);
});
test('null numbers in written rows stay null and count as 0 in totals', () => {
  const rows = [textRow('Breakfast', 'Toast', null, { protein: null, carbs: 30, fats: null }), textRow('Lunch', 'Dal', 400)];
  const d = fromRows(rows, ptr)!;
  assert.deepEqual(d.meals[0].legacy, { description: 'Toast', calories: null, protein: null, carbs: 30, fats: null });
  assert.deepEqual(toSaveMeals(d)[0], { meal_type: 'Breakfast', description: 'Toast', calories: null, protein: null, carbs: 30, fats: null, items: null });
  assert.deepEqual(roundNutrients(mealNutrients(d.meals[0])), { calories: 0, protein: 0, carbs: 30, fats: 0 });
  assert.equal(dayNutrients(d.meals).calories, 400);
  assert.equal(fromRows([textRow('Breakfast', 'x', 1, { description: null })], ptr)!.meals[0].legacy!.description, '');
});
test('item rows that are malformed or no longer match their numbers show as written meals', () => {
  const draft = { dietType: 'Eggetarian' as const, targets: { calories: 1600, protein: null, carbs: null, fats: null }, meals: ashaMeals() };
  const good = toSaveMeals(draft)[0];
  const row = (over: Partial<MealPlanRow>): MealPlanRow => ({ ...good, day_of_week: 'Daily', calories_target: 1600, diet_type: 'Eggetarian', updated_at: null, ...over } as MealPlanRow);
  assert.equal(fromRows([row({})], ptr)!.meals[0].legacy, undefined);
  assert.equal(fromRows([row({ calories: String(good.calories) })], ptr)!.meals[0].legacy, undefined);
  const bad = fromRows([row({ items: [{}] as never })], ptr)!.meals[0];
  assert.deepEqual(bad.legacy, { description: good.description, calories: good.calories, protein: good.protein, carbs: good.carbs, fats: good.fats });
  const drift = fromRows([row({ calories: 999 })], ptr)!.meals[0];
  assert.equal(drift.legacy!.calories, 999); assert.equal(drift.legacy!.description, good.description);
  assert.equal(fromRows([row({ protein: Number(good.protein) + 0.5 })], ptr)!.meals[0].legacy!.protein, Number(good.protein) + 0.5);
});
test('only the exact hyphen spelling is read, and the correct spelling wins', () => {
  const both = fromRows([textRow('Mid Morning Snack', 'phone', 100), textRow('Mid-Morning Snack', 'stale', 50)], ptr)!;
  assert.equal(both.meals[1].legacy!.description, 'phone');
  const rev = fromRows([textRow('Mid-Morning Snack', 'stale', 50), textRow('Mid Morning Snack', 'phone', 100)], ptr)!;
  assert.equal(rev.meals[1].legacy!.description, 'phone');
  assert.equal(fromRows([textRow('breakfast', 'lower', 1), textRow('Lunch  ', 'sp', 1)], ptr), null);
});
test('template numbers are rounded; rows are not; snacks array wins', () => {
  const d = fromTemplateContent('{"breakfast":{"name":"A","calories":310.4,"protein":27.123,"carbs":1,"fats":2},"snacks":[{"name":"S1","calories":1}],"mid_morning_snack":{"name":"other","calories":2}}');
  assert.deepEqual(d.meals[0].legacy, { description: 'A', calories: 310, protein: 27.1, carbs: 1, fats: 2 });
  assert.equal(d.meals[1].legacy!.description, 'S1');
  assert.equal(fromRows([textRow('Breakfast', 'x', '310.44', { protein: 27.123 })], ptr)!.meals[0].legacy!.protein, 27.123);
});

// ---- The food import: ounces, sources, and a list of 5,000 foods

test('oz is offered for gram foods and converts 1 oz to 28.35 g', () => {
  const oz = unitOptions(foods.rice).at(-1)!;
  assert.deepEqual(oz, { id: 'oz', label: 'oz', plural: 'oz', base_amount: 28.35, grams: 28.35, step: 0.5 });
  assert.equal(itemNutrients(itemFromFood(foods.rice, oz, 1)).calories.toFixed(4), '100.6425');
  assert.equal(itemLine(itemFromFood(foods.rice, oz, 4)), 'Rice, raw — 4 oz (113.4 g)');
  assert.deepEqual(unitOptions(foods.dal).map((u) => u.id), ['g', 'katori', 'oz'], "after the food's own units");
  const milk = mk({ id: 'f-ml', name: 'Milk', serving_unit: 'ml' });
  const piece = mk({ id: 'f-pc', name: 'Laddu', serving_size: 1, serving_unit: 'pcs' });
  for (const f of [milk, piece]) assert.ok(!unitOptions(f).some((u) => u.id === 'oz'), f.name);
  const own = mk({ id: 'f-own', name: 'Cheese', portions: [{ label: 'oz', base_amount: 28 }] });
  assert.deepEqual(unitOptions(own).map((u) => [u.id, u.base_amount]), [['g', 1], ['oz', 28]], 'a unit of that name is not there twice');
});
test('ounces are used only when someone asks for them', () => {
  const plain = mk({ id: 'f-plain', name: 'Quinoa, cooked' });
  assert.deepEqual(top(searchFoods([plain], '4 oz quinoa', 'Vegetarian')), ['Quinoa, cooked', 'oz', 4]);
  assert.deepEqual(top(searchFoods([plain], 'quinoa 4oz', 'Vegetarian')), ['Quinoa, cooked', 'oz', 4]);
  assert.deepEqual(top(searchFoods([plain], '4 ounces quinoa', 'Vegetarian')), ['Quinoa, cooked', 'oz', 4]);
  assert.deepEqual(top(searchFoods([plain], '2 quinoa', 'Vegetarian')), ['Quinoa, cooked', 'g', 100], 'not 2 oz, and not 2 g either');
});
test('foodFromRow reads source', () => {
  assert.equal(foodFromRow({ id: '1', name: 'Rice', source: 'usda-fdc:9' }).source, 'usda-fdc:9');
  assert.equal(foodFromRow({ id: '1', name: 'Rice' }).source, null);
});
test('a food says where it comes from, and the credit names the sources in the list', () => {
  const from = (source: string | null) => mk({ id: `s-${source}`, name: 'X', source });
  assert.deepEqual(['usda-fdc:9', 'indb:ASC1', 'dawnage-recipe:puttu', 'seed', null].map((s) => sourceLabel(from(s))), ['USDA', 'INDB', 'Dawnage recipe', null, null]);
  assert.equal(foodCredit([from(null), from('usda-fdc:9'), from('indb:ASC1')]), 'Food data: USDA FoodData Central; Indian Nutrient Databank (Vijayakumar et al., 2024).');
  assert.equal(foodCredit([from('usda-fdc:9')]), 'Food data: USDA FoodData Central.');
  assert.equal(foodCredit([from(null), from('seed')]), null, 'nothing to credit before the import');
});
test('in a long list the food itself comes before foods that only contain the word', () => {
  const list = (names: (string | Partial<Food>)[]) => names.map((n, i) => mk({ id: `l-${i}`, name: 'x', verified: true, ...(typeof n === 'string' ? { name: n } : n) }));
  const found = (text: string, names: (string | Partial<Food>)[]) => searchFoods(list(names), text, 'Non-Vegetarian').map((m) => m.food.name);
  assert.deepEqual(found('rice', ['Rice cake', 'Rice, fried', 'Rice, white, cooked', 'Wild rice, cooked']), ['Rice, white, cooked', 'Rice, fried', 'Rice cake', 'Wild rice, cooked']);
  assert.deepEqual(found('chicken breast', ['Chicken breast, stewed, skin eaten', 'Chicken breast tenders, breaded', 'Chicken, breast, boneless, skinless, raw']),
    ['Chicken, breast, boneless, skinless, raw', 'Chicken breast, stewed, skin eaten', 'Chicken breast tenders, breaded']);
  assert.deepEqual(found('paneer', ['Paneer curry', 'Paneer in butter sauce', 'Cheese, paneer']), ['Cheese, paneer', 'Paneer curry', 'Paneer in butter sauce']);
  assert.deepEqual(found('curd', ['Soybean curd', { name: 'Yogurt, plain', aliases: ['yoghurt', 'curd'] }]), ['Yogurt, plain', 'Soybean curd']);
  const own = (name: string, unit: string, aliases: string[] = []) => ({ name, aliases, portions: [{ label: unit, base_amount: 100 }] });
  assert.deepEqual(found('2 apples', [own('Apple, baked', 'apple'), own('Apple, raw', 'medium')]), ['Apple, raw', 'Apple, baked'], 'a unit called apple is no better than an apple');
  assert.deepEqual(found('roti', [own('Soy flour flatbread', 'roti', ['soya roti']), 'Bread, chappatti or roti']), ['Bread, chappatti or roti', 'Soy flour flatbread']);
  assert.deepEqual(found('chicken', [own('Chicken skin', 'chicken, skin only'), 'Chicken, ground, raw']), ['Chicken, ground, raw', 'Chicken skin']);
  assert.deepEqual(found('oats', ['Oats, puffed', 'Oil, oat', { name: 'Oats', verified: false }]), ['Oats', 'Oats, puffed', 'Oil, oat'], 'unverified, but the food that was asked for');
});
test('a measure finds the unit that starts with it', () => {
  const chicken = mk({ id: 'f-ch', name: 'Chicken breast, stewed', portions: [{ label: 'medium breast', base_amount: 170 }, { label: 'cup, diced', plural: 'cups, diced', base_amount: 135 }] });
  assert.deepEqual(top(searchFoods([chicken], '2 cups chicken breast', 'Non-Vegetarian')), ['Chicken breast, stewed', 'cup, diced', 2]);
  const both = { ...chicken, portions: [...chicken.portions, { label: 'cup', base_amount: 140 }] };
  assert.deepEqual(top(searchFoods([both], '2 cups chicken breast', 'Non-Vegetarian')), ['Chicken breast, stewed', 'cup', 2], 'the exact name first');
});
