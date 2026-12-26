import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemNutrients } from '../client/src/lib/nutrition/compute';
import { replaceFood, scaleMeal, scalePlan } from '../client/src/lib/nutrition/scale';
import { customFromQuery, parseFoodQuery, searchFoods, startingAmount } from '../client/src/lib/nutrition/search';
import type { Food, Meal, MealItem } from '../client/src/lib/nutrition/types';
import { convertQuantity, itemFromFood, unitOptions } from '../client/src/lib/nutrition/units';
import { foods } from './fixtures/meal-plan-asha';

// Amounts that were silently wrong. Most foods of the older list are measured in grams and nobody has noted what one of them weighs,
// so "2 idli" became 2 g of idli: a plan with almost no calories in it, and nothing on screen said so.

const plain = (name: string, extra: Partial<Food> = {}): Food => ({ ...foods.rice, id: name, name, aliases: [], portions: [], ...extra });
const first = (list: Food[], text: string) => {
  const [m] = searchFoods(list, text, 'Non-Vegetarian');
  return m && [m.food.name, m.quantity, m.unit.id, m.amountTyped];
};
const note = (list: Food[], text: string) => searchFoods(list, text, 'Non-Vegetarian')[0]?.note;

test('a few of a food whose weight nobody noted are not that many grams', () => {
  const idli = plain('Idli');
  assert.deepEqual(first([idli], '2 idli'), ['Idli', 100, 'g', false]);
  assert.equal(note([idli], '2 idli'), "You typed 2, but the weight of one isn't known. Check the grams.");
  assert.deepEqual(first([idli], '1.5 idli'), ['Idli', 100, 'g', false]);
  assert.equal(note([plain('Lassi', { serving_unit: 'ml' })], '1 lassi'), "You typed 1, but the weight of one isn't known. Check the ml.");
});

test('an amount that was understood carries no note', () => {
  const idli = plain('Idli');
  for (const text of ['idli', 'idli 80 g', '150 idli', '2 g idli']) assert.equal(note([idli], text), null, text);
  assert.deepEqual(first([idli], '2 g idli'), ['Idli', 2, 'g', true]);   // written out, so meant
  assert.deepEqual(first([foods.egg], '2 eggs'), ['Whole egg', 2, 'egg', true]);
  assert.equal(note([foods.egg], '2 eggs'), null);
});

test('a small number is grams for what is used by the gram: salt, spices, oil, sugar', () => {
  for (const name of ['Fine Salt', 'Ghee', 'Coconut Oil', 'Sugar, brown', 'Sugar Brown', 'Chia Seeds', 'Turmeric Powder', 'Ground Cloves', 'Spices, pepper, black', 'Garam Masala', 'Lemon Juice Raw', 'Vinegar Cider', 'Butter, salted']) {
    const word = name.split(/[ ,]/)[0];
    assert.deepEqual(first([plain(name)], `5 ${word}`), [name, 5, 'g', true], name);
  }
});

test('and not for a dish that is only named after one', () => {
  for (const name of ['Garlic Naan', 'Butter Chicken', 'Masala Dosa', 'Ginger Biscuits', 'Chicken Curry', 'Honey Cake', 'Sweet Peppers', 'Lemon', 'Green tea', 'Peanut Butter Cookies']) {
    assert.deepEqual(first([plain(name)], `2 ${name}`), [name, 100, 'g', false], name);
  }
});

test('a new food starts the same way', () => {
  const at = (text: string, food: Food) => { const a = customFromQuery(text).amountOf(food); return [a.quantity, a.unit.id, a.note]; };
  assert.deepEqual(at('2 besan chilla', plain('Besan chilla')), [100, 'g', "You typed 2, but the weight of one isn't known. Check the grams."]);
  assert.deepEqual(at('2 besan chilla', plain('Besan chilla', { serving_size: 1, serving_unit: 'piece' })), [2, 'piece', null]);
  assert.deepEqual(at('besan chilla 120 g', plain('Besan chilla', { serving_size: 1, serving_unit: 'piece' })), [1, 'piece', "You typed 120 g, but the weight of one isn't known. Check the amount."]);
});

test('kilos and litres are read, not looked for in the name', () => {
  const rice = plain('Rice'), milk = plain('Milk', { serving_unit: 'ml' });
  for (const text of ['1 kg rice', '1kg rice', 'rice 1 kg', '1 kilo rice']) assert.deepEqual(first([rice], text), ['Rice', 1000, 'g', true], text);
  for (const text of ['0.5 l milk', '0.5l milk', 'half litre milk', '0.5 litre milk', '0.5 ltr milk']) assert.deepEqual(first([milk], text), ['Milk', 500, 'ml', true], text);
  assert.deepEqual(first([rice], '2 lb rice'), ['Rice', 907.2, 'g', true]);
  assert.deepEqual(first([plain('Constructor')], '2 constructor')?.[0], 'Constructor');   // no word of the code's own is a unit
  assert.deepEqual(first([rice], '0.25 kg rice'), ['Rice', 250, 'g', true]);
});

test('numbers in words', () => {
  assert.deepEqual(first([foods.egg], 'two eggs'), ['Whole egg', 2, 'egg', true]);
  assert.deepEqual(first([foods.roti], 'half roti'), ['Roti (wheat flour)', 0.5, 'roti', true]);
  assert.deepEqual(first([foods.apple], 'an apple'), ['Apple', 1, 'medium', true]);
  assert.deepEqual(first([foods.apple], 'half an apple'), ['Apple', 0.5, 'medium', true]);
  assert.deepEqual(first([plain('Half and half cream')], 'half and half'), ['Half and half cream', 100, 'g', false]);
  assert.deepEqual(first([plain('One pot pasta')], 'one'), ['One pot pasta', 100, 'g', false]);
});

test('"pcs", "nos" and "x" after a number say how many', () => {
  for (const text of ['2 pcs egg', '2 nos egg', '2 no. eggs', '2pcs egg', '2x egg', '2 x eggs', '2 piece egg']) assert.deepEqual(first([foods.egg], text), ['Whole egg', 2, 'egg', true], text);
  // An apple can be counted in several ways, so a piece of it isn't clear.
  const apple = plain('Apple', { portions: [{ label: 'medium', base_amount: 150 }, { label: 'slice', base_amount: 20 }] });
  assert.deepEqual(first([apple], '2 pcs apple'), ['Apple', 100, 'g', false]);
});

test('a measure that this food has no weight for is not a reason to find nothing, and it is said', () => {
  const honey = plain('Honey');
  for (const measure of ['cup', 'cups', 'tbsp', 'tsp', 'tablespoons', 'teaspoon', 'katori', 'glass']) {
    assert.deepEqual(first([honey], `2 ${measure} honey`), ['Honey', 5, 'g', false], measure);
    assert.match(note([honey], `2 ${measure} honey`)!, /^You typed 2 [a-z]+, but the weight of that isn't known for this food\. Check the grams\.$/, measure);
  }
  // The food whose cup is known comes first.
  const cup = plain('Rice, cooked', { portions: [{ label: 'cup', base_amount: 158 }] });
  assert.deepEqual(first([plain('Rice cooked'), cup], '1 cup rice'), ['Rice, cooked', 1, 'cup', true]);
});

test('two amounts, or one above the limit, are not taken, and that is said', () => {
  assert.deepEqual(first([foods.egg], '1-2 eggs'), ['Whole egg', 100, 'g', false]);
  assert.equal(note([foods.egg], '1-2 eggs'), 'You typed 1-2. Choose one amount.');
  assert.equal(note([foods.egg], '1 to 2 eggs'), 'You typed 1-2. Choose one amount.');
  assert.deepEqual(first([foods.rice], '99999 g rice'), ['Rice, raw', 100, 'g', false]);
  assert.equal(note([foods.rice], '99999 g rice'), 'The most is 9,999, so what you typed isn\'t used.');
  assert.equal(note([foods.rice], '0 g rice'), 'An amount can\'t be 0, so what you typed isn\'t used.');
  assert.deepEqual(first([plain('50-50 biscuit')], '50-50 biscuit')?.[0], '50-50 biscuit');
});

test('a percentage is part of the name, never an amount', () => {
  const [low, full] = [plain('Low Fat Milk 2%'), plain('Milk')];
  assert.deepEqual(first([full, low], '2% milk'), ['Low Fat Milk 2%', 100, 'g', false]);
  assert.deepEqual(first([full], '2% milk'), ['Milk', 100, 'g', false]);   // nothing has it, so the food itself
  assert.deepEqual(parseFoodQuery('200 ml 2% milk'), { quantity: 200, unitWord: 'ml', words: ['2', 'milk'] });
});

test('a food counted in servings starts with a whole one, not with one gram of it', () => {
  const cone = plain('Cornetto', { serving_size: 72, serving_unit: 'g(1cone)', calories: 250 });
  const at = (typed: number | null) => { const a = startingAmount(cone, typed); return [a.quantity, a.unit.id]; };
  assert.deepEqual([at(null), at(2)], [[72, 'g(1cone)'], [144, 'g(1cone)']]);
  assert.deepEqual(first([cone], 'cornetto')?.slice(1, 3), [72, 'g(1cone)']);
  assert.deepEqual(first([cone], '1 cornetto')?.slice(1), [72, 'g(1cone)', true]);
  assert.deepEqual(first([cone], '72 g cornetto')?.slice(1), [72, 'g(1cone)', false]);
});

test('cups and spoons are counted up to five: "15 oats" is grams', () => {
  const oats = plain('Oats', { portions: [{ label: 'cup', base_amount: 80 }] });
  assert.deepEqual(first([oats], '2 oats'), ['Oats', 2, 'cup', true]);
  assert.deepEqual(first([oats], '15 oats'), ['Oats', 15, 'g', true]);
  assert.deepEqual(first([foods.egg], '6 eggs'), ['Whole egg', 6, 'egg', true]);
  assert.deepEqual(first([foods.almonds], '15 almonds'), ['Almonds', 15, 'almond', true]);
});

// ---- another unit, scaling and replacing: an amount below one step used to jump up to a whole one
const unitOf = (f: Food, id: string) => unitOptions(f).find((u) => u.id === id)!;
const item = (f: Food, id: string, quantity: number): MealItem => itemFromFood(f, unitOf(f, id), quantity);
const lunch = (...items: MealItem[]): Meal => ({ key: 'lunch', title: '', items });
const kcal = (i: MealItem) => Math.round(itemNutrients(i).calories);

test('another unit never adds food', () => {
  const little = item(foods.bread, 'g', 2);
  const slices = convertQuantity(little, unitOf(foods.bread, 'slice'));
  assert.deepEqual([slices.quantity, slices.unit, kcal(slices)], [0.07, 'slice', kcal(little)]);
  assert.equal(convertQuantity(item(foods.almonds, 'almond', 1), unitOf(foods.almonds, 'g')).quantity, 1.2);
  assert.equal(convertQuantity(item(foods.bread, 'g', 45), unitOf(foods.bread, 'slice')).quantity, 2, 'whole steps as before');
  assert.equal(convertQuantity(item(foods.milk, 'glass', 100), unitOf(foods.milk, 'ml')).quantity, 9999, 'and never above the limit');
});

test('scaling down never makes a small amount larger', () => {
  const salt = item(plain('Fine Salt', { calories: 0, protein: 0, carbs: 0, fats: 0 }), 'g', 2);
  const { meal } = scaleMeal(lunch(item(foods.rice, 'g', 200), item(foods.almonds, 'g', 4), salt, item(foods.dal, 'katori', 0.25)), 400);
  assert.deepEqual(meal.items.map((i) => i.quantity), [95, 2, 1, 0.25]);
});

test('scaling up leaves a pinch a pinch and stops at the limit', () => {
  const up = scaleMeal(lunch(item(foods.rice, 'g', 100), item(plain('Fine Salt', { calories: 0, protein: 0, carbs: 0, fats: 0 }), 'g', 0.5)), 710).meal.items;
  assert.deepEqual(up.map((i) => i.quantity), [200, 1]);
  const water = plain('Cucumber, raw', { calories: 1, protein: 0, carbs: 0.2, fats: 0 });
  assert.equal(scalePlan([lunch(item(water, 'g', 100))], 2000).meals[0].items[0].quantity, 9999);
});

test('replacing keeps the calories for a small amount too, and starts as usual when they say nothing', () => {
  const ghee = plain('Ghee', { calories: 900, protein: 0, carbs: 0, fats: 100 });
  const cucumber = item(plain('Cucumber', { calories: 15, protein: 0.7, carbs: 3.6, fats: 0.1 }), 'g', 100);
  assert.deepEqual([replaceFood(cucumber, ghee, unitOf(ghee, 'g')).quantity, kcal(replaceFood(cucumber, ghee, unitOf(ghee, 'g')))], [1.7, 15]);
  const tea = plain('Green tea', { calories: 0, protein: 0, carbs: 0, fats: 0 });
  assert.equal(replaceFood(cucumber, tea, unitOf(tea, 'g')).quantity, 100);
  assert.equal(replaceFood(item(tea, 'g', 200), foods.egg, unitOf(foods.egg, 'egg')).quantity, 1);
});

test('what is used by the gram starts with 5 g, not with 100', () => {
  for (const name of ['Fine Salt', 'Ghee', 'Turmeric Powder', 'Honey']) assert.deepEqual(first([plain(name)], name)?.slice(1), [5, 'g', false], name);
  assert.deepEqual(first([plain('Coconut Oil', { serving_unit: 'ml' })], 'coconut oil')?.slice(1), [5, 'ml', false]);
  assert.deepEqual(first([plain('Rice')], 'rice')?.slice(1), [100, 'g', false]);
});
