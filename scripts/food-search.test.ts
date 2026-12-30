import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesName, prepareFoods, searchFoods } from '../shared/nutrition/search';
import type { ClientDiet, Food } from '../shared/nutrition/types';
import { byTheGram, singular } from '../shared/nutrition/words';

// Everyday words against rows named the way the real list names them. The numbers are made up: only the names decide the order.
const food = (name: string, over: Partial<Food> = {}): Food => ({
  id: name, name, category: null, serving_size: 100, serving_unit: 'g', base_unit: 'g', calories: 100, protein_g: 5, carbs_g: 10, fats_g: 3, fiber_g: 1,
  diet_tag: 'veg', portions: [], aliases: [], verified: true, hidden: false, coach_id: null, source: null, ...over,
} as unknown as Food);
const meat = (name: string, over: Partial<Food> = {}) => food(name, { diet_tag: 'non_veg', ...over });
const egg = (name: string) => food(name, { diet_tag: 'egg' });

/** The names a search finds, in its order. */
const names = (foods: Food[], text: string, diet: ClientDiet = 'Non-Vegetarian') => searchFoods(foods, text, diet, { limit: 20 }).map((m) => m.food.name);

const OMELETS = [egg('Egg white, omelet, scrambled, or fried, with cheese'), egg('Masala omelette'), egg('Egg, whole, cooked, omelet'), egg('Egg, whole, raw')];

test('“omelette” finds what “omelet” finds, in the same order', () => {
  const omelet = names(OMELETS, 'omelet');
  assert.equal(omelet.length, 3);
  assert.deepEqual(names(OMELETS, 'omelette'), omelet);
  assert.deepEqual(names(OMELETS, '2 omelettes'), omelet);
  assert.deepEqual(names(OMELETS, 'omelett'), omelet, 'and while the word is being typed');
  assert.deepEqual(names([egg('Masala omelette')], 'masala omelet'), ['Masala omelette']);
  assert.ok(matchesName(OMELETS[2], 'omelette'), 'the food list finds it too');
});

const CHICKEN = [
  food('Chicken, meatless, breaded, fried'), food('Chicken, meatless'), meat('Rice, fried, with chicken'),
  meat('Chicken breast, fried, coated, skin / coating eaten, from raw'), meat('Chicken drumstick, fried, coated, prepared skinless, coating eaten, from raw'),
];

test('“fried chicken” is chicken: not the meatless kind, and not rice with chicken', () => {
  assert.deepEqual(names(CHICKEN, 'fried chicken'), [
    'Chicken breast, fried, coated, skin / coating eaten, from raw', 'Chicken drumstick, fried, coated, prepared skinless, coating eaten, from raw',
    'Chicken, meatless, breaded, fried', 'Rice, fried, with chicken',
  ]);
  assert.deepEqual(names([...CHICKEN, meat('Chicken, thigh, boneless, skinless, raw')], 'chicken')[0], 'Chicken, thigh, boneless, skinless, raw');
});

test('a meatless food is still found: by its name, and by a client who eats no meat', () => {
  assert.equal(names(CHICKEN, 'meatless chicken')[0], 'Chicken, meatless');
  assert.deepEqual(names(CHICKEN, 'fried chicken', 'Vegetarian'), ['Chicken, meatless, breaded, fried']);
  // Rice without meat is rice.
  assert.equal(names([meat('Rice, fried, with beef'), food('Rice, fried, meatless')], 'fried rice')[0], 'Rice, fried, meatless');
});

const YOGURTS = ['Yogurt, soy', 'Yogurt, almond milk', 'Yogurt, coconut milk', 'Yogurt, plain, whole milk', 'Yogurt, plain, low fat'].map((name) => food(name, { aliases: ['yoghurt', 'curd'] }));

test('“yogurt” is plain yogurt before one made of soy or nuts', () => {
  for (const word of ['yogurt', 'curd', 'yoghurt', '200 g yogurt']) {
    assert.deepEqual(names(YOGURTS, word).slice(0, 2).sort(), ['Yogurt, plain, low fat', 'Yogurt, plain, whole milk'], word);
    assert.equal(names(YOGURTS, word).length, 5, `${word}: the others are still there`);
  }
  assert.equal(names(YOGURTS, 'soy yogurt')[0], 'Yogurt, soy');
  assert.equal(names(YOGURTS, 'almond yogurt')[0], 'Yogurt, almond milk');
});

test('“boiled potato” is without added fat first', () => {
  const potatoes = ['Potato, boiled, with added fat', 'Potato, boiled, fat added', 'Potato, boiled, made with oil', 'Potato, boiled, from fresh, peel not eaten, no added fat'].map((name) => food(name));
  assert.equal(names(potatoes, 'boiled potato')[0], 'Potato, boiled, from fresh, peel not eaten, no added fat');
  assert.equal(names(potatoes, '2 boiled potatoes').length, 4, 'the others are still there');
  assert.equal(names(potatoes, 'boiled potato with oil')[0], 'Potato, boiled, made with oil');
});

test('“fries” are potatoes, before a sauce for them', () => {
  const fries = [food('Fry sauce'), meat('Chicken, broilers or fryers, wing, meat only, raw'), food('Potato, french fries'), food('Potato, french fries, with cheese')];
  assert.equal(names(fries, 'fries')[0], 'Potato, french fries');
  assert.equal(names(fries, 'fry sauce')[0], 'Fry sauce');
  assert.ok(names(fries, 'fries').includes('Fry sauce'));
});

test('a food that only comes with it is not the food', () => {
  assert.equal(names([food('Tea, with milk'), food('Buffalo milk')], 'milk')[0], 'Buffalo milk');
  assert.equal(names([food('Noodles with tomato sauce'), food('Tomato chilli sauce')], 'sauce')[0], 'Tomato chilli sauce');
});

test('prepareFoods does the first search’s work beforehand, for the foods it was given and no others', () => {
  // The other names of a food are only read to get it ready.
  let read: string[] = [];
  const watched = (name: string) => Object.defineProperty(food(name), 'aliases', { get: () => { read.push(name); return ['rotli']; } });
  const foods = ['Roti', 'Roti, plain', 'Rice, white, cooked', 'Rice, brown, cooked', 'Rye bread'].map(watched);
  const during = (work: () => void) => { read = []; work(); return Array.from(new Set(read)); };

  assert.deepEqual(during(() => prepareFoods(foods, 1, 2)), ['Roti, plain', 'Rice, white, cooked']);
  assert.deepEqual(during(() => prepareFoods(foods, 4, 50)), ['Rye bread'], 'the last slice may be a short one');
  assert.deepEqual(during(() => prepareFoods(foods, 50, 50)), []);
  assert.deepEqual(during(() => { names(foods, 'rice'); }), ['Roti', 'Rice, brown, cooked'], 'the search only does what is left');
  assert.deepEqual(during(() => { names(foods, 'rotli'); }), []);
});

test('a food that was made ready is found as before, in the same order', () => {
  const list = () => [...OMELETS, ...CHICKEN, ...YOGURTS].map((each) => ({ ...each }));
  const ready = list();
  prepareFoods(ready, 0, ready.length);
  for (const text of ['omelette', 'fried chicken', '200 g yogurt', 'curd']) assert.deepEqual(names(ready, text), names(list(), text), text);
});

test('a dish is not a spice because it is made with one, or served in it', () => {
  for (const name of [
    'Tea with milk and sugar (chai)', 'Hot chocolate / cocoa, made with whole or reduced fat (2%) milk', 'Funnel cake with sugar', 'Sopaipilla with syrup or honey',
    'Cucumber salad made with cucumber and vinegar', 'Stir fried beef and vegetables in soy sauce', 'Gravy, made with soy sauce', 'Chicken "wings" with other sauces or seasoning, from precooked',
    // Without what comes after "with" they would be called chili, which is a spice.
    'Chili with beans', 'Chili with meat',
  ]) assert.equal(byTheGram(name), false, name);
  const chai = food('Tea with milk and sugar (chai)');
  assert.deepEqual(searchFoods([chai], 'chai', 'Vegetarian').map(({ unit, quantity }) => [quantity, unit.id]), [[100, 'g']], 'the dashboard starts as with any other food');
});

test('what a plan has only a few grams of still is, also when its name says what it is made from', () => {
  for (const name of [
    'Ghee, clarified butter', 'Butter, Clarified butter (ghee)', 'Butter, without salt', 'Sugar, brown', 'Oil, sunflower, high oleic (70% and over)', 'Soy sauce made from soy and wheat (shoyu)',
    'Pumpkin seeds, unsalted', 'Seeds, sesame butter, tahini, from raw and stone ground kernels', 'Garam masala', 'Lemon juice', 'Sauce, soy',
  ]) assert.equal(byTheGram(name), true, name);
});

const portions = (...labels: string[]) => labels.map((label) => ({ label, plural: `${label}s`, base_amount: 50, grams: 50 }));
const KITCHEN = [
  food('Rice, cooked', { portions: portions('cup') }), food('Rice, fried', { portions: portions('cup') }), food('Cream of rice', { portions: portions('cup') }),
  food('Milk, whole', { portions: portions('cup', 'fl oz') }), food('Buttermilk', { aliases: ['milk, sour'], portions: [{ label: 'glass', plural: 'glasses', base_amount: 200, grams: 200 }] }), food('Coffee, cafe con leche', { aliases: ['coffee with a glass of milk'] }),
  food('Bread, white', { portions: portions('slice') }), food('Dal', { portions: portions('katori') }), food('Garlic, raw', { portions: portions('clove') }), food('Papaya, raw', { portions: portions('fruit') }),
  food('Cream of wheat', { portions: portions('cup') }), food('Cream of wheat, instant'), food('Wheat flour, whole-grain'), food('Molasses', { portions: portions('tbsp') }), food('Hearts of palm, canned'),
];
/** What a coach sees for a search: every food with its amount and note. */
const seen = (text: string) => searchFoods(KITCHEN, text, 'Non-Vegetarian', { limit: Infinity }).map((m) => [m.food.name, m.quantity, m.unit.label, m.amountTyped, m.note]);

test('“of” after an amount or a unit isn’t part of the food', () => {
  for (const [text, without, first] of [
    ['1 cup of rice', '1 cup rice', 'Rice, cooked'], ['cups of rice', 'cups rice', 'Rice, cooked'], ['200 g of rice', '200 g rice', 'Rice, cooked'], ['200g of rice', '200g rice', 'Rice, cooked'], ['1/2 kg of rice', '1/2 kg rice', 'Rice, cooked'],
    ['2-3 cups of rice', '2-3 cups rice', 'Rice, cooked'], ['1 glass of milk', '1 glass milk', 'Milk, whole'], ['a glass of milk', 'a glass milk', 'Milk, whole'], ['glass of milk', 'glass milk', 'Buttermilk'], ['2 glasses of milk', '2 glasses milk', 'Milk, whole'],
    ['5 fl oz of milk', '5 fl oz milk', 'Milk, whole'], ['2 slices of bread', '2 slices bread', 'Bread, white'], ['Slice Of Bread', 'slice bread', 'Bread, white'], ['1 bowl of dal', '1 bowl dal', 'Dal'], ['2 of dal', '2 dal', 'Dal'], ['3 pcs of bread', '3 pcs bread', 'Bread, white'],
    ['2 cloves of garlic', '2 cloves garlic', 'Garlic, raw'], ['half of papaya', 'half papaya', 'Papaya, raw'], ['half of a papaya', 'half a papaya', 'Papaya, raw'], ['1 cup of cream of rice', '1 cup cream of rice', 'Cream of rice'],
  ]) {
    assert.equal(seen(text)[0]?.[0], first, text);
    assert.deepEqual(seen(text), seen(without), text);
  }
});

test('any other “of” is part of the food', () => {
  for (const [text, first] of [
    ['cream of wheat', 'Cream of wheat'], ['Cream of rice', 'Cream of rice'], ['1 cup cream of rice', 'Cream of rice'], ['200 g cream of wheat', 'Cream of wheat'], ['cream of wheat 200 g', 'Cream of wheat'], ['hearts of palm', 'Hearts of palm, canned'],
  ]) assert.equal(seen(text)[0]?.[0], first, text);
  assert.deepEqual(seen('cream of rice').map(([name]) => name), ['Cream of rice']);
});

test('“glasses” and “molasses” are words like any other', () => {
  assert.deepEqual(['glasses', 'glass', 'molasses', 'classes', 'cups', 'boxes', 'strawberries', 'gas'].map(singular), ['glass', 'glass', 'molass', 'class', 'cup', 'box', 'strawberry', 'gas']);
  assert.deepEqual(seen('2 glasses buttermilk')[0], ['Buttermilk', 2, 'glass', true, null]);
  assert.deepEqual(seen('2 glasses milk').map(([name]) => name), seen('2 glass milk').map(([name]) => name));
  assert.match(String(seen('2 glasses milk').find(([name]) => name === 'Milk, whole')?.[4]), /^You typed 2 glasses, but/);
  for (const text of ['molasses', 'molasse', 'molas', '2 tbsp molasses']) assert.equal(seen(text)[0]?.[0], 'Molasses', text);
});
