// Pure logic for starting a plan, converting written meals, leaving, and the diet of foods nobody has reviewed (Task 11b).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allFoods, ashaMeals, foods } from './fixtures/meal-plan-asha';
import {
  changeAmount, changeUnit, chooseFood, convertedMeal, convertSummary, matchingParts, partItem, setPartState, startConvert, type ConvertPart,
} from '../client/src/lib/nutrition/convert';
import { samePlan } from '../client/src/lib/nutrition/draft';
import { blankDraft } from '../client/src/lib/nutrition/edit';
import { doubtfulValues, guessDietTag } from '../client/src/lib/nutrition/food-checks';
import { dietWarning, uncheckedDiets, writtenWarnings } from '../client/src/lib/nutrition/guards';
import { searchWords, splitLegacyDescription, suggestFood } from '../client/src/lib/nutrition/legacy';
import { toSaveMeals } from '../client/src/lib/nutrition/plan-io';
import { searchFoods } from '../client/src/lib/nutrition/search';
import { keptNote, phoneNote, planFromSource, templateChoices, type TemplateInput } from '../client/src/lib/nutrition/start-plan';
import type { Food, LegacyMeal, Meal, MealPlanDraft } from '../client/src/lib/nutrition/types';
import { unitOptions } from '../client/src/lib/nutrition/units';
import { leavingPath } from '../client/src/lib/leave-guard';

const untagged = (name: string, extra: Partial<Food> = {}): Food => ({ ...foods.rice, id: `f-${name}`, name, diet_tag: null, ...extra });

// ---------------------------------------------------------------- the diet of a food nobody has reviewed (T11-16)
test('a name says the diet of the live foods the old word list missed, and of the common ones', () => {
  const nonVeg = [
    'Anchovies Tinned', 'Anchovy Paste', 'Bacon', 'Cod Fresh', 'Crab Fresh', 'Deli Meats', 'Ham', 'Lamb Cuts Lean', 'Meat', 'Meatloaf',
    'Shrimp', 'Lobster', 'Squid', 'Turkey', 'Sausages', 'Salami', 'Pepperoni', 'Duck', 'Sardines', 'Mackerel', 'Trout', 'Kheema',
    'Cockles', 'Mussels', 'Gammon', 'Sandwich (non-veg)', 'Non Veg Thali',
  ];
  assert.deepEqual(nonVeg.filter((n) => guessDietTag(n) !== 'non_veg'), []);
  const unknown = ['Goat Cheese', 'Burger Bun (regular)', 'Eggplant (Brinjal)', 'Veggie Burgers', 'Sandwich (veg)', 'Hamburger Bun', 'Eggless Cake', 'Champagne', 'Graham Crackers', 'Coddled Oats'];
  assert.deepEqual(unknown.filter((n) => guessDietTag(n) !== null), []);
  assert.equal(guessDietTag('Masala omelette'), 'egg');
});

test('dietWarning guesses from the name only when no diet is set', () => {
  assert.equal(dietWarning(untagged('Chicken Breast'), 'Vegetarian'), 'Not vegetarian');
  assert.equal(dietWarning(untagged('Chicken Breast'), 'Eggetarian'), 'Not eggetarian');
  assert.equal(dietWarning(untagged('Boiled eggs'), 'Eggetarian'), null);
  assert.equal(dietWarning(untagged('Goat Cheese'), 'Vegetarian'), null);
  assert.equal(dietWarning(untagged('Soya chicken', { diet_tag: 'vegan' }), 'Vegetarian'), null);   // a set diet always wins
});

test('a search result says whether its amount was typed or is only the usual one', () => {
  const typed = (text: string) => searchFoods([...allFoods, untagged('Egg whites carton', { serving_size: 1, serving_unit: 'pcs', portions: [] })], text, 'Eggetarian')[0].amountTyped;
  assert.deepEqual(['low fat paneer', 'low fat paneer 120 g', '2 roti', 'roti', 'egg whites carton 100 g', '100 g whole egg'].map(typed), [false, true, true, false, false, true]);
});

test('search hides an unreviewed food whose name does not fit the diet', () => {
  const list = [...allFoods.filter((f) => f.id !== 'f-chicken'), untagged('Chicken Breast', { verified: false })];
  assert.deepEqual(searchFoods(list, 'chicken', 'Vegetarian'), []);
  assert.equal(searchFoods(list, 'chicken', 'Vegetarian', { showAll: true })[0].dietWarning, 'Not vegetarian');
  assert.equal(searchFoods(list, 'chicken', 'Non-Vegetarian').length, 1);
});

test('uncheckedDiets counts each food once, and only those nothing is known about', () => {
  const list = [
    untagged('Goat Cheese'), untagged('Hot Dog'), untagged('Chicken Breast'), foods.rice,
  ];
  const byId = new Map(list.map((f) => [f.id, f]));
  const at = (f: Food) => ({ food_id: f.id, food_name: f.name, quantity: 50, unit: 'g', unit_base_amount: 1, base: { ...f } });
  const meals: Meal[] = [
    { key: 'lunch', title: '', items: [at(list[0]), at(list[1]), at(list[2]), at(list[3])] },
    { key: 'dinner', title: '', items: [at(list[0]), at({ ...foods.egg, id: 'gone' })] },
    { key: 'breakfast', title: '', items: [], legacy: { description: 'Hot Dog (1 pcs)', calories: 1, protein: 1, carbs: 1, fats: 1 } },
  ];
  assert.equal(uncheckedDiets(meals, byId, 'Vegetarian'), 2);
  assert.equal(uncheckedDiets(meals, byId, 'Eggetarian'), 2);
  assert.equal(uncheckedDiets(meals, byId, 'Non-Vegetarian'), 0);   // everything fits
});

test('a written meal is checked against the diet and the allergies too', () => {
  const text = 'Oats (50g), Peanut Butter (20g), Egg Whites (4 pcs), Badam (10 pcs)';
  assert.deepEqual(writtenWarnings(text, allFoods, 'Vegetarian', 'Allergic to peanuts and almonds'), ['Not vegetarian', 'Check allergy: peanuts', 'Check allergy: almonds']);
  assert.deepEqual(writtenWarnings(text, allFoods, 'Eggetarian', null), []);
  assert.deepEqual(writtenWarnings(text, [], 'Vegetarian', 'peanuts'), ['Not vegetarian', 'Check allergy: peanuts']);   // no food list: the words still count
  assert.deepEqual(writtenWarnings('', allFoods, 'Vegetarian', 'peanuts'), []);
});

test('I3: the words inside the brackets are checked too, for diet and allergy', () => {
  const list = [untagged('Oats'), untagged('Curry'), untagged('Sandwich'), untagged('Smoothie'), { ...untagged('Soya chicken'), diet_tag: 'vegan' as const }];
  const warn = (text: string) => writtenWarnings(text, list, 'Vegetarian', 'Allergic to peanuts and prawns');
  assert.deepEqual(warn('Smoothie (1 glass with peanuts)'), ['Check allergy: peanuts']);
  assert.deepEqual(warn('Oats (50 g with peanut butter)'), ['Check allergy: peanuts']);
  assert.deepEqual(warn('Curry (150 g chicken)'), ['Not vegetarian']);
  assert.deepEqual(warn('Sandwich (2 slices with egg)'), ['Not vegetarian']);
  assert.deepEqual(warn('Curry (prawns), Salad (tomato, egg)'), ['Not vegetarian', 'Check allergy: prawns']);
  assert.deepEqual(warn('Egg curry 2 bowls'), ['Not vegetarian']);
  assert.deepEqual(warn('Soya chicken (100 g)'), []);                      // a reviewed food keeps its own diet type
  assert.deepEqual(warn('Soya chicken (100 g fried egg)'), ['Not vegetarian']);
  assert.deepEqual(writtenWarnings('Sandwich (2 slices with egg)', list, 'Eggetarian', null), []);
  assert.deepEqual(writtenWarnings('Curry (150 g chicken)', [], 'Eggetarian', null), ['Not eggetarian']);
});

test('M9: written meals count towards the foods whose diet type nobody has checked', () => {
  const list = [untagged('Hot Dog'), untagged('Paneer roll'), foods.rice];
  const byId = new Map(list.map((f) => [f.id, f]));
  const wrote = (key: Meal['key'], description: string): Meal => ({ key, title: '', items: [], legacy: written(description) });
  assert.equal(uncheckedDiets([wrote('lunch', 'Hot Dog (1 pc)')], byId, 'Vegetarian'), 1);
  // Counted once, wherever it is; a tagged food, and one its words settle, are not counted.
  const at = { food_id: list[0].id, food_name: 'Hot Dog', quantity: 50, unit: 'g', unit_base_amount: 1, base: { ...list[0] } };
  const meals = [wrote('lunch', 'Hot Dog (1 pc), Rice, raw (60 g), Mystery stew, Fish curry (1 bowl)'), wrote('dinner', 'mystery stew (2 bowls), hot dog'), { key: 'breakfast' as const, title: '', items: [at] }];
  assert.equal(uncheckedDiets(meals.map((m) => m), new Map([...byId, ['f-r', { ...foods.rice, id: 'f-r', name: 'Rice' }]]), 'Eggetarian'), 3);   // hot dog, mystery stew, "raw"
  assert.equal(uncheckedDiets(meals, byId, 'Non-Vegetarian'), 0);
  assert.equal(uncheckedDiets(meals, new Map(), 'Vegetarian'), 0);         // no food list yet: the notice about that says it
});

// ---------------------------------------------------------------- converting a written meal (spec §10.10, T11-20)
const written = (description: string, numbers: Partial<LegacyMeal> = {}): LegacyMeal => ({ description, calories: 340, protein: 36, carbs: 33, fats: 8, ...numbers });
/** Asha's food list knows the template names as other names. */
const list: Food[] = allFoods.map((f) => ({
  ...f, aliases: [...f.aliases, ...({ 'f-egg': ['Whole Eggs'], 'f-eggwhite': ['Egg Whites'], 'f-almonds': ['Almond'], 'f-rice': ['Rice'] }[f.id] ?? [])],
}));
const show = (p: ConvertPart) => [p.food?.name ?? null, p.amount, p.unitId];
const confirmAll = (parts: ConvertPart[]) => parts.map((p) => setPartState(p, 'confirmed'));

test('startConvert reads each part, and fills in an amount only when the text gives one in a unit the food has', () => {
  const parts = startConvert(written('Wheat Bread (2 pcs), Egg Whites (6 pcs), Whole Eggs, Vegetables (100g), Rice (60 g), Whey Protein (1 Scoop), Apple (1 pc)'), list);
  assert.deepEqual(parts.map(show), [
    ['Wheat bread', '2', 'slice'], ['Egg white', '6', 'egg white'], ['Whole egg', '', null], [null, '', null], ['Rice, raw', '60', 'g'],
    ['Whey protein', '1', 'scoop'], ['Apple', '1', 'medium'],
  ]);
  assert.deepEqual(parts.map((p) => p.state), Array(7).fill('open'));   // nothing converts by itself
  assert.equal(parts[2].note, 'The text gives no amount.');
  assert.equal(parts[0].note, null);
});

test('an amount in a unit the food does not have stays empty: never "2 roti" as 2 g', () => {
  const note = (text: string, extra: Food[] = []) => { const [p] = startConvert(written(text), [...extra, ...list]); return [...show(p), p.note]; };
  assert.deepEqual(note('Rice (2 pcs)'), ['Rice, raw', '', null, 'The text says “2 pcs”, which is not a unit of Rice, raw.']);
  assert.deepEqual(note('Curd (dahi) (2 pcs)'), ['Curd (dahi)', '', null, 'The text says “2 pcs”, which is not a unit of Curd (dahi).']);   // a katori is not a piece
  assert.deepEqual(note('Low fat milk (200 g)'), ['Low fat milk', '', null, 'The text says “200 g”, which is not a unit of Low fat milk.']);
  assert.deepEqual(note('Whole Eggs (2)'), ['Whole egg', '', null, 'The text says “2” without a unit.']);
  assert.deepEqual(note('Rice (0 g)'), ['Rice, raw', '', null, "The amount isn't clear from the text."]);
  assert.deepEqual(note('Rice (20000 g)'), ['Rice, raw', '', null, "The amount isn't clear from the text."]);
  const sizes = untagged('Mango', { portions: [{ label: 'small', base_amount: 100 }, { label: 'large', base_amount: 250 }] });
  assert.deepEqual(note('Mango (1 pcs)', [sizes]), ['Mango', '', null, 'The text says “1 pcs”, which is not a unit of Mango.']);   // which size?
  const pieces = untagged('Almond biscuit', { serving_size: 1, serving_unit: 'piece' });
  assert.deepEqual(note('Almond biscuit (3 pcs)', [pieces]), ['Almond biscuit', '3', 'piece', null]);
  assert.deepEqual(note('Milk (1/3 glass)', [untagged('Milk', { serving_unit: 'ml', portions: [{ label: 'glass', base_amount: 200 }] })]), ['Milk', '0.33', 'glass', null]);
});

test('the old editor also wrote "100g Rice", "2 eggs" and "Rice 100g": read when nothing about it is unclear', () => {
  const read = (text: string) => splitLegacyDescription(text).map((p) => [p.name, p.quantity, p.unit]);
  assert.deepEqual(read('100g Rice, 1.5 scoop whey protein, 2 eggs, Rice 60 g, Low fat paneer — 100 g'), [
    ['Rice', 100, 'g'], ['whey protein', 1.5, 'scoop'], ['eggs', 2, null], ['Rice', 60, 'g'], ['Low fat paneer', 100, 'g'],
  ]);
  assert.deepEqual(read('Vegetables, Milk 2%, Tea/Coffee, Vitamin B12'), [['Vegetables', null, null], ['Milk 2%', null, null], ['Tea/Coffee', null, null], ['Vitamin B12', null, null]]);
  const amounts = (text: string) => startConvert(written(text), list).map(show);
  assert.deepEqual(amounts('100g Rice, 2 almonds, 2 Rice'), [['Rice, raw', '100', 'g'], ['Almonds', '2', 'almond'], ['Rice, raw', '', null]]);   // 2 of what? the coach says
});

test('I2: a weight never stands in for a piece', () => {
  const amount = (text: string, food: Food) => { const [p] = startConvert(written(text), [food]); return [p.food?.name, p.amount, p.unitId]; };
  // As stored in the live list: 72 of this unit are 250 kcal, so one of it is 3 kcal, not one cornet.
  const cornetto = untagged('Kwality walls cornetto', { serving_size: 72, serving_unit: 'g(1cone)', calories: 250 });
  assert.deepEqual(amount('Kwality walls cornetto (1 pc)', cornetto), ['Kwality walls cornetto', '', null]);
  assert.deepEqual(amount('Kwality walls cornetto (1 pc)', { ...cornetto, serving_size: 1 }), ['Kwality walls cornetto', '', null]);
  const pork = untagged('Pork loin', { serving_size: 100, serving_unit: 'unit' });
  for (const text of ['Pork loin (1 pc)', 'Pork loin (1 unit)']) assert.deepEqual(amount(text, pork), ['Pork loin', '', null], text);
  // One of these is one piece, whatever the list calls it, and a household unit knows its own weight.
  assert.deepEqual(amount('Oreo (2 pcs)', untagged('Oreo', { serving_size: 1, serving_unit: 'pc (11g)' })), ['Oreo', '2', 'pc (11g)']);
  assert.deepEqual(amount('Whole Egg (2 pcs)', untagged('Whole Egg', { serving_size: 1, serving_unit: 'Whole' })), ['Whole Egg', '2', 'Whole']);
  assert.deepEqual(amount('Cornetto (1 pc)', untagged('Cornetto', { serving_size: 72, serving_unit: 'g(1cone)', portions: [{ label: 'cone', base_amount: 72 }] })), ['Cornetto', '1', 'cone']);
});

test('I2: a food whose values don’t add up is doubtful until it is verified', () => {
  const pineNuts = untagged('Pine Nuts', { serving_size: 1, serving_unit: 'pc (11g)', calories: 673, protein: 14, carbs: 13, fats: 7.5, verified: false });
  assert.equal(doubtfulValues(pineNuts), true);
  assert.equal(doubtfulValues({ ...pineNuts, verified: true }), false);
  assert.equal(doubtfulValues({ ...foods.lowFatPaneer, verified: false }), false);
  assert.equal(doubtfulValues({ ...foods.rice, serving_size: 100, protein: 80, carbs: 60, fats: 0, calories: 560, verified: false }), true);   // more than 100 g in 100 g
});

test('I1: a number in a food’s name is never an amount, and neither is a range', () => {
  const read = (text: string) => splitLegacyDescription(text).map((p) => [p.name, p.quantity, p.unit]);
  assert.deepEqual(read('Banana 1-2 pcs, Paneer 2–3 pieces, Idli (2-3 pcs), 1 to 2 roti, 2 - 3 eggs, Almonds 7 or 8, Dosa 1/2-1 pcs'), [
    ['Banana', null, 'pcs'], ['Paneer', null, 'pieces'], ['Idli', null, 'pcs'], ['roti', null, null], ['eggs', null, null], ['Almonds', null, null], ['Dosa', null, 'pcs'],
  ]);
  assert.deepEqual(read('Low Fat Milk 2%, 2% milk, 50 50 biscuit, Low Fat Milk 2% 200 ml'), [
    ['Low Fat Milk 2%', null, null], ['2% milk', null, null], ['50 50 biscuit', null, null], ['Low Fat Milk 2%', 200, 'ml'],
  ]);
  assert.deepEqual(read('5 star (2 pcs)'), [['5 star', 2, 'pcs']]);
  // What the search starts with: words only, so nothing in it can be read as an amount.
  const words = ['Low Fat Milk 2%', '5 star', 'Banana 1-2', 'Vegetables (any)', 'Rice (60g', '7 up 200ml', 'Vitamin B12', "Hershey's Gold Bar", '100', ''];
  assert.deepEqual(words.map(searchWords), ['Low Fat Milk', 'star', 'Banana', 'Vegetables', 'Rice', 'up', 'Vitamin B', "Hershey's Gold Bar", '', '']);
  const live = [untagged('Banana'), untagged('Paneer'), untagged('Low Fat Milk', { serving_unit: 'ml' }), untagged('5 star', { id: 'a', calories: 449 }), untagged('5 star', { id: 'b', calories: 90 }), untagged('Rice')];
  for (const text of ['Banana 1-2 pcs', 'Paneer 2-3 pieces', 'Low Fat Milk 2%', '5 star (2 pcs)', 'Rice (1,5-2 g)']) {
    const [part] = startConvert(written(text), live);
    assert.equal(part.amount, '', text);
    const found = searchFoods(live, searchWords(part.written.name), 'Vegetarian');
    assert.ok(found.length > 0, text);
    assert.deepEqual(found.map((f) => f.amountTyped), found.map(() => false), text);
    const chosen = chooseFood(part, found[0].food, null);
    assert.equal(chosen.amount, '', text);
    assert.match(chosen.note!, text === '5 star (2 pcs)' ? /not a unit of 5 star/ : /isn't clear/, text);
  }
});

test('I1: two amounts in one part are not clear either', () => {
  const read = (text: string) => splitLegacyDescription(text).map((p) => [p.quantity, p.unit, searchWords(p.name)]);
  assert.deepEqual(read('Milk 2 glasses (200 ml), Tea 2 x 100 ml, 2 eggs 50g cheese, Whole egg — 2 eggs (100 g)'), [
    [null, null, 'Milk'], [null, null, 'Tea x'], [null, null, 'eggs cheese'], [null, null, 'Whole egg eggs'],
  ]);
});

test('I1: a number in front counts as part of the name only for a food that is called that', () => {
  const show2 = (text: string) => { const [p] = startConvert(written(text), [...list, untagged('5 star', { id: 'a', serving_size: 1, serving_unit: 'pc' })]); return [p.food?.name ?? null, p.amount, p.unitId]; };
  assert.deepEqual(show2('5 star (2 pcs)'), ['5 star', '2', 'pc']);
  assert.deepEqual(show2('2 eggs (100 g)'), [null, '', null]);           // two eggs of 100 g, or 100 g in all?
  const [eggs] = startConvert(written('5 eggs (10 pcs)'), list);
  assert.deepEqual([chooseFood(eggs, foods.egg, null).amount, searchWords(eggs.written.name)], ['', 'eggs']);
});

test('M1: fractions and thousands are read whole', () => {
  const read = (text: string) => splitLegacyDescription(text).map((p) => [p.name, p.quantity, p.unit]);
  assert.deepEqual(read('1/2 cup rice, 1/4 katori dal, Rice 1/2 cup, Milk (3/4 glass)'), [['rice', 0.5, 'cup'], ['dal', 0.25, 'katori'], ['Rice', 0.5, 'cup'], ['Milk', 0.75, 'glass']]);
  assert.deepEqual(read('Rice (1,000 g), 1,200 ml milk, Curd (1,5 katori)'), [['Rice', 1000, 'g'], ['milk', 1200, 'ml'], ['Curd', 1.5, 'katori']]);
});

test('M2: a list in brackets stays with its food, and "+" and "with" separate foods', () => {
  const texts = (text: string) => splitLegacyDescription(text).map((p) => p.text);
  assert.deepEqual(texts('Salad (cucumber, tomato + onion), Dal (30g)'), ['Salad (cucumber, tomato + onion)', 'Dal (30g)']);
  assert.deepEqual(texts('2 eggs + 2 slices bread with butter\nTea'), ['2 eggs', '2 slices bread', 'butter', 'Tea']);
  assert.deepEqual(texts('Rice (60g, Dal (30g)\nCurd'), ['Rice (60g', 'Dal (30g)', 'Curd']);           // a bracket never closed must not swallow the rest
  assert.deepEqual(texts('Peanut Chunky Without Salt (10 g)'), ['Peanut Chunky Without Salt (10 g)']);
  assert.deepEqual(splitLegacyDescription('2 eggs + 2 slices bread').map((p) => [p.name, p.quantity, p.unit]), [['eggs', 2, null], ['bread', 2, 'slices']]);
});

test('a food whose name starts with a number is found by its whole name', () => {
  const [part] = startConvert(written('5 star'), [untagged('5 star')]);
  assert.deepEqual([part.food?.name, part.amount, part.note], ['5 star', '', "The amount isn't clear from the text."]);
});

test('suggestFood: two different foods with the same name are the coach’s to choose, a checked one wins', () => {
  const [a, b] = [untagged('Papaya', { id: 'a', calories: 43, verified: false }), untagged('Papaya', { id: 'b', calories: 11, verified: false })];
  assert.equal(suggestFood({ name: 'Papaya' }, [a, b]), null);
  assert.equal(suggestFood({ name: 'Papaya' }, [a, { ...b, verified: true }])?.id, 'b');
  assert.equal(suggestFood({ name: 'Papaya' }, [a, { ...b, calories: 43 }])?.id, 'a');       // the same values twice: either will do
  assert.equal(suggestFood({ name: 'Papaya' }, [a, { ...b, hidden: true }])?.id, 'a');
  const alias = untagged('Pawpaw', { id: 'c', aliases: ['Papaya'], calories: 99 });
  assert.equal(suggestFood({ name: 'Papaya' }, [alias, a])?.id, 'a');                        // its own name before another food's other name
  const [apple, apples] = [untagged('Apple', { id: 'one', calories: 95 }), untagged('Apples', { id: 'many', calories: 52 })];
  assert.equal(suggestFood({ name: 'apple' }, [apples, apple])?.id, 'one');                  // the same spelling before a plural
  assert.equal(suggestFood({ name: 'Apples' }, [apple])?.id, 'one');
});

test('choosing a food by search keeps the written amount when it fits, and never makes one up', () => {
  const [vegetables, eggs] = startConvert(written('Vegetables (100g), Something'), list);
  const veg = chooseFood(vegetables, foods.vegetables, null);
  assert.deepEqual([...show(veg), veg.note], ['Mixed vegetables', '100', 'g', null]);
  const milk = chooseFood(vegetables, foods.milk, null);
  assert.deepEqual([show(milk), milk.note], [['Low fat milk', '', null], 'The text says “100g”, which is not a unit of Low fat milk.']);
  const egg = chooseFood(eggs, foods.egg, null);
  assert.deepEqual([...show(egg), partItem(egg)], ['Whole egg', '', null, null]);
  // An amount typed in the search is the coach's own.
  const typed = chooseFood(eggs, foods.egg, { unit: unitOptions(foods.egg)[1], quantity: 3 });
  assert.deepEqual([...show(typed), typed.note, typed.state], ['Whole egg', '3', 'egg', null, 'open']);
});

test('a part becomes a food only with a food, a unit and a real amount', () => {
  const [bread] = startConvert(written('Wheat Bread (2 pcs)'), list);
  assert.deepEqual([partItem(bread)?.quantity, partItem(bread)?.unit, partItem(bread)?.unit_base_amount], [2, 'slice', 30]);
  for (const bad of ['', '0', 'abc', '12000']) {
    const p = changeAmount(bread, bad);
    assert.equal(partItem(p), null, bad);
    assert.equal(setPartState(p, 'confirmed').state, 'open', bad);   // it can't be confirmed either
  }
  const [none] = startConvert(written('Vegetables'), list);
  assert.equal(setPartState(none, 'confirmed').state, 'open');
  assert.equal(setPartState(none, 'skipped').state, 'skipped');
});

test('changing the unit keeps the amount of food, or waits for one', () => {
  const [bread, eggs] = startConvert(written('Wheat Bread (2 pcs), Whole Eggs'), list);
  assert.deepEqual(show(changeUnit(bread, 'g')), ['Wheat bread', '60', 'g']);
  assert.deepEqual(show(changeUnit(eggs, 'egg')), ['Whole egg', '', 'egg']);
});

test('convertSummary: old and new totals, what is left to do, and what leaves the plan by name', () => {
  const legacy = written('Wheat Bread (2 pcs), Egg Whites (6 pcs), Whole Eggs (1 pcs), Vegetables');
  const parts = startConvert(legacy, list);
  const start = convertSummary(legacy, parts);
  assert.deepEqual([start.before, start.after, start.left, start.ready, start.skipped], ['340 kcal · P 36 · C 33 · F 8', '0 kcal · P 0 · C 0 · F 0', 4, false, []]);
  const done = confirmAll(parts).map((p) => (p.food ? p : setPartState(p, 'skipped')));
  const end = convertSummary(legacy, done);
  assert.deepEqual([end.after, end.difference, end.left, end.ready, end.skipped], ['314 kcal · P 33.9 · C 29.8 · F 7.4', '−26 kcal', 0, true, ['Vegetables']]);
  // A meal that never listed calories has nothing to compare with.
  const unlisted = convertSummary({ ...legacy, calories: null, protein: null, carbs: null, fats: null }, done);
  assert.deepEqual([unlisted.before, unlisted.difference], ['Calories not listed · P, C and F: Not listed', null]);
  assert.equal(convertSummary(written(''), []).ready, true);   // nothing written: it becomes an empty list of foods
});

test('convertedMeal holds the confirmed foods in order, and publishes as foods', () => {
  const meal: Meal = { key: 'breakfast', title: '', items: [], legacy: written('Wheat Bread (2 pcs), Vegetables, Whole Eggs (1 pcs)') };
  const parts = confirmAll(startConvert(meal.legacy!, list)).map((p) => (p.food ? p : setPartState(p, 'skipped')));
  const next = convertedMeal(meal, parts);
  assert.equal(next.legacy, undefined);
  assert.deepEqual(next.items.map((i) => [i.food_id, i.quantity, i.unit]), [['f-bread', 2, 'slice'], ['f-egg', 1, 'egg']]);
  const plan: MealPlanDraft = { dietType: 'Eggetarian', targets: { calories: 1600, protein: null, carbs: null, fats: null }, meals: [next] };
  assert.equal(toSaveMeals(plan)[0].description, 'Wheat bread and Whole egg\nWheat bread — 2 slices (60 g)\nWhole egg — 1 egg (50 g)');
  assert.throws(() => convertedMeal(meal, startConvert(meal.legacy!, list)), /not finished/);   // an open part can't be dropped by accident
});

test('N1: a part that names two foods never gives the first one the other’s amount', () => {
  const pick = (text: string, food = foods.rice) => { const parts = startConvert(written(text), list); return parts.map((p) => [p.written.text, chooseFood(p, food, null).amount]); };
  assert.deepEqual(pick('Rice (60 g) and Curd (100 g)'), [['Rice (60 g) and Curd (100 g)', '']]);
  assert.deepEqual(pick('Rice (60 g) or Oats (40 g)'), [['Rice (60 g) or Oats (40 g)', '']]);
  assert.deepEqual(pick('Rice (60 g) & Curd (100 g)'), [['Rice (60 g) & Curd (100 g)', '']]);
  assert.deepEqual(pick('Rice (60 g)/Curd (100 g)'), [['Rice (60 g)/Curd (100 g)', '']]);
  const [both] = startConvert(written('Rice (60 g) and Curd (100 g)'), list);
  assert.match(chooseFood(both, foods.rice, null).note!, /amount isn't clear/);
  // One amount for two foods: whose is it? The same when nothing but the coach's search says which food it is.
  assert.deepEqual(pick('Rice and Curd (100 g)'), [['Rice and Curd (100 g)', '']]);
  assert.match(chooseFood(startConvert(written('Rice & Curd (100 g)'), list)[0], foods.rice, null).note!, /more than one food/);
  // "or" and "/" leave a choice, and the amount is for either. A food that is really called that keeps its amount.
  assert.deepEqual(pick('Rice/Poha (60 g)'), [['Rice/Poha (60 g)', '60']]);
  const mac = untagged('Mac and Cheese');
  assert.deepEqual(startConvert(written('Mac and Cheese (150 g)'), [mac]).map((p) => [p.food?.name, p.amount]), [['Mac and Cheese', '150']]);
  // A semicolon lists foods, like a comma.
  assert.deepEqual(splitLegacyDescription('Rice (60 g); Curd (100 g)').map((p) => [p.name, p.quantity]), [['Rice', 60], ['Curd', 100]]);
});

test('N7: a comma inside a number is part of it', () => {
  const read = (text: string) => splitLegacyDescription(text).map((p) => [p.name, p.quantity, p.unit]);
  assert.deepEqual(read('1,5 scoop whey protein, Banana (100 g)'), [['whey protein', 1.5, 'scoop'], ['Banana', 100, 'g']]);
  assert.deepEqual(read('Oats (0,5 cup),Rice (1,000 g)'), [['Oats', 0.5, 'cup'], ['Rice', 1000, 'g']]);
  assert.deepEqual(read('Wheat Bread 2,Rice 60 g').map(([, q]) => q), [null, 60]);       // a comma after a number, and then a food
  // Two amounts or one? Nothing is taken from it.
  for (const part of read('Bread 2,3 eggs')) assert.equal(part[1], null);
});

// ---------------------------------------------------------------- "Confirm N matches" (T11-22)
const veg = { diet: 'Vegetarian' as const, allergies: null, allergiesUnknown: false };
const names = (parts: ConvertPart[], check = veg) => matchingParts(parts, check).map((i) => parts[i].written.text);

test('matchingParts: only parts read whole from the text, and still untouched', () => {
  const text = 'Wheat Bread (2 pcs), Whole Eggs, Vegetables (100g), Rice (60 g), Almond (10 pcs), Curd (dahi) (1 katori)';
  const parts = startConvert(written(text), list);
  assert.deepEqual(names(parts), ['Wheat Bread (2 pcs)', 'Rice (60 g)', 'Almond (10 pcs)', 'Curd (dahi) (1 katori)']);
  const at = (i: number, next: ConvertPart) => parts.map((p, n) => (n === i ? next : p));
  const without = (i: number) => names(parts).filter((t) => t !== parts[i].written.text);
  assert.deepEqual(names(at(0, chooseFood(parts[0], foods.bread, null))), without(0));                    // found by search, the same food even
  assert.deepEqual(names(at(2, chooseFood(parts[2], foods.vegetables, null))), names(parts));              // search never adds one
  assert.deepEqual(names(at(3, changeAmount(parts[3], '60'))), without(3));                               // typed, even the same amount
  assert.deepEqual(names(at(3, changeUnit(parts[3], 'g'))), without(3));
  assert.deepEqual(names(at(0, setPartState(parts[0], 'confirmed'))), without(0));
  assert.deepEqual(names(at(0, setPartState(parts[0], 'skipped'))), without(0));
  assert.deepEqual(names(at(0, setPartState(setPartState(parts[0], 'confirmed'), 'open'))), without(0));   // opened again: the coach has a doubt
});

test('matchingParts: no doubtful values, no diet or allergy mark, nothing when the allergies are unknown', () => {
  const text = 'Wheat Bread (2 pcs), Egg Whites (6 pcs), Almond (10 pcs), Rice (60 g with peanuts)';
  const parts = startConvert(written(text), list);
  assert.deepEqual(names(parts), ['Wheat Bread (2 pcs)', 'Almond (10 pcs)']);                              // eggs in a vegetarian plan
  assert.deepEqual(names(parts, { ...veg, allergies: 'badam' }), ['Wheat Bread (2 pcs)']);
  assert.deepEqual(names(parts, { ...veg, allergiesUnknown: true }), []);
  const paneer = untagged('Full Fat Paneer', { calories: 375, protein: 14, carbs: 3, fats: 23, verified: false });
  assert.deepEqual(names(startConvert(written('Full Fat Paneer (100 g)'), [paneer])), []);
  assert.deepEqual(names(startConvert(written('Full Fat Paneer (100 g)'), [{ ...paneer, verified: true }])), ['Full Fat Paneer (100 g)']);
});

test('M3: two foods with one name are said to be two', () => {
  const [a, b] = [untagged('Papaya', { id: 'a', calories: 43, verified: false }), untagged('Papaya', { id: 'b', calories: 11, verified: false })];
  assert.equal(startConvert(written('Papaya (100 g)'), [a, b])[0].note, 'More than one food has this name. Choose one.');
  assert.equal(startConvert(written('Papaya (100 g)'), [])[0].note, 'No food has exactly this name. Find it, or skip this part.');
});

test('M5: totals more than 10% apart are said clearly', () => {
  const warn = (calories: number | null, description: string, state: ConvertPart['state'] = 'confirmed') => {
    const legacy = written(description, { calories });
    return convertSummary(legacy, startConvert(legacy, list).map((p) => setPartState(p, state))).warning;
  };
  assert.equal(warn(140, 'Wheat Bread (2 pcs)'), null);
  assert.equal(warn(150, 'Wheat Bread (2 pcs)'), null);                                                    // 7% less
  assert.equal(warn(160, 'Wheat Bread (2 pcs)'), '20 kcal less than written. Check the foods and amounts before you convert.');
  assert.equal(warn(40, 'Wheat Bread (2 pcs)'), '100 kcal more than written. Check the foods and amounts before you convert.');
  assert.equal(warn(0, 'Wheat Bread (2 pcs)'), '140 kcal more than written. Check the foods and amounts before you convert.');
  assert.equal(warn(null, 'Wheat Bread (2 pcs)'), null);                                                   // nothing to compare with
  assert.equal(warn(340, 'Wheat Bread (2 pcs)', 'open'), null);                                            // not finished: of course it is less
  const legacy = written('Wheat Bread (2 pcs), Whole Eggs', { calories: 40 });
  const half = startConvert(legacy, list).map((p, i) => (i === 0 ? setPartState(p, 'confirmed') : p));
  assert.match(convertSummary(legacy, half).warning!, /^100 kcal more/);                                   // already too much, and it only grows
});

// ---------------------------------------------------------------- starting a plan (spec §10.8, T11-10, T11-17, T11-18)
const v1 = (kcal: number) => JSON.stringify(Object.fromEntries(['breakfast', 'mid_morning_snack', 'lunch', 'evening_snack', 'dinner']
  .map((k) => [k, { name: 'Oats (50g)', calories: kcal / 5, protein: 10, carbs: 20, fats: 5 }])));
const template = (id: string, extra: Partial<TemplateInput>): TemplateInput => ({ id, name: id, caloriesTarget: 1600, dietType: 'Eggetarian', coachId: null, content: v1(1600), ...extra });

test('templateChoices: closest calories first, unreadable and empty ones last, nothing breaks the list', () => {
  const rows = [
    template('far', { content: v1(2200) }), template('broken', { content: '{not json' }), template('near', { content: v1(1650), coachId: 'riya' }),
    template('junk', { content: JSON.stringify({ breakfast: { name: 'as', calories: 0 } }) }), template('null', { content: null as unknown as string }), template('exact', {}),
  ];
  const choices = templateChoices(rows, 1600);
  assert.deepEqual(choices.map((c) => c.id), ['exact', 'near', 'far', 'junk', 'broken', 'null']);
  assert.deepEqual(choices.map((c) => c.shared), [true, false, true, true, true, true]);
  assert.deepEqual(choices.map((c) => c.totals && Math.round(c.totals.calories)), [1600, 1650, 2200, 0, null, null]);
  assert.deepEqual(choices.map((c) => c.fromTarget), ['On target', 'On target (+50 kcal)', '600 kcal over', 'Lists no calories', null, null]);
  assert.deepEqual(choices.map((c) => !!c.plan), [true, true, true, true, false, false]);
  // No target to compare with: fewest calories first.
  assert.deepEqual(templateChoices(rows, null).map((c) => c.id), ['exact', 'near', 'far', 'junk', 'broken', 'null']);
  assert.equal(templateChoices(rows, null)[0].fromTarget, null);
});

test('templateChoices: an unreadable template keeps the diet of its row', () => {
  const [good, bad, odd] = templateChoices([template('a', { dietType: 'Vegetarian' }), template('b', { content: 'x', dietType: 'Vegetarian' }), template('c', { content: 'x', dietType: 'Keto' })], null);
  assert.deepEqual([good.diet, bad.diet, odd.diet], ['Vegetarian', 'Vegetarian', null]);
});

const own = { calories: 1500, protein: 100, carbs: null, fats: null };
const nobody = { targets: null, diet: null };
test('planFromSource brings the meals, keeps the client’s own targets and diet type, and clears locks', () => {
  const source: MealPlanDraft = { dietType: 'Non-Vegetarian', targets: { calories: 1750, protein: 110, carbs: null, fats: null }, meals: ashaMeals() };
  source.meals[0].items[0].locked = true;
  const before = structuredClone(source);
  const mine = planFromSource(source, { targets: own, diet: 'Vegetarian' })!;
  assert.deepEqual([mine.targets, mine.dietType], [own, 'Vegetarian']);          // I4: her warnings stay on
  assert.ok(mine.meals.every((m) => m.items.every((i) => !('locked' in i))));
  assert.ok(samePlan(planFromSource(source, nobody), { ...before, meals: ashaMeals() }));   // no targets and no diet type yet: the source's
  assert.deepEqual([planFromSource(source, { targets: null, diet: 'Eggetarian' })!.dietType, planFromSource(source, { targets: own, diet: null })!.dietType], ['Eggetarian', 'Non-Vegetarian']);
  assert.deepEqual(source, before);   // the source is another client's plan: never touched
});

test('planFromSource keeps written meals exactly, and has no plan without a calorie target', () => {
  const source: MealPlanDraft = {
    dietType: 'Vegetarian', targets: { calories: 0, protein: 0, carbs: 0, fats: 0 },
    meals: [{ key: 'lunch', title: '', items: [], legacy: written('Dal (30g)', { protein: null }) }],
  };
  assert.equal(planFromSource(source, nobody), null);   // such a draft couldn't be published or restored: ask for targets first
  assert.deepEqual(planFromSource(source, { targets: own, diet: null })!.meals.find((m) => m.key === 'lunch')!.legacy, written('Dal (30g)', { protein: null }));
  assert.deepEqual(planFromSource({ ...source, targets: { calories: 1600, protein: 0, carbs: 0, fats: 0 } }, nobody)!.targets, { calories: 1600, protein: null, carbs: null, fats: null });
});

test('keptNote says what stays the client’s own', () => {
  assert.equal(keptNote({ targets: own, diet: 'Vegetarian' }, 'Sana'), "Only the meals are used. Sana's targets and diet type stay as they are.");
  assert.equal(keptNote({ targets: null, diet: 'Vegetarian' }, 'Sana'), "Sana's diet type stays as it is.");
  assert.equal(keptNote({ targets: own, diet: null }, null), "The client's targets stay as they are.");
  assert.equal(keptNote(nobody, 'Sana'), null);
});

test('blankDraft takes the targets and diet the coach chose, and makes nothing up', () => {
  const b = blankDraft('Non-Vegetarian', own);
  assert.deepEqual([b.dietType, b.targets, b.meals.length], ['Non-Vegetarian', own, 5]);
  assert.ok(b.meals.every((m) => m.items.length === 0 && !m.legacy));
});

test('phoneNote says what the client sees in the app, like the phone decides it', () => {
  const pointer = { calories: 1600, dietType: 'Eggetarian' as const, protein: null, carbs: null, fats: null };
  const none = 'Asha has a target of 1,600 kcal, Eggetarian, but no plan shows in the app yet.';
  assert.equal(phoneNote(pointer, [template('a', {}), template('b', { caloriesTarget: 1800 })], 'Asha'), 'Asha currently sees the shared 1,600 kcal Eggetarian template in the app.');
  assert.equal(phoneNote(pointer, [template('a', { coachId: 'riya' })], 'Asha'), none);           // the phone never shows a coach's own template
  assert.equal(phoneNote(pointer, [template('a', { content: 'x' })], 'Asha'), none);
  assert.equal(phoneNote(pointer, [template('a', {}), template('b', {})], 'Asha'), none);         // two of the same: the phone shows neither
  assert.equal(phoneNote({ ...pointer, dietType: 'Non-Vegetarian' }, [template('a', { dietType: 'Non-Vegetarian' })], null), 'Your client currently sees the shared 1,600 kcal Non-vegetarian template in the app.');
  assert.equal(phoneNote(null, [template('a', {})], 'Asha'), null);
  assert.equal(phoneNote(pointer, null, 'Asha'), null);                                          // the templates couldn't be read: claim nothing
});

// ---------------------------------------------------------------- leaving with unpublished changes (T11-11)
test('leavingPath: only a plain click on a link to another page of this app', () => {
  const here = 'https://dash.example/clients/1/nutrition';
  const link = (href: string, extra: object = {}) => ({ href: new URL(href, here).href, target: '', download: '', ...extra });
  const click = (extra: object = {}) => ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...extra });
  assert.equal(leavingPath(click(), link('/clients/1/training'), here), '/clients/1/training');
  assert.equal(leavingPath(click(), link('/coach/clients?tab=new'), here), '/coach/clients?tab=new');
  for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) assert.equal(leavingPath(click({ [key]: true }), link('/coach/clients'), here), null, key);
  assert.equal(leavingPath(click({ button: 1 }), link('/coach/clients'), here), null);
  assert.equal(leavingPath(click(), link('/coach/clients', { target: '_blank' }), here), null);
  assert.equal(leavingPath(click(), link('/coach/clients', { target: '_self' }), here), '/coach/clients');
  assert.equal(leavingPath(click(), link('/file.pdf', { download: 'x' }), here), null);
  assert.equal(leavingPath(click(), link('/clients/1/nutrition#top'), here), null);    // the same page
  assert.equal(leavingPath(click(), link('https://wa.me/91'), here), null);            // another site is like closing the tab
  assert.equal(leavingPath(click(), link('mailto:a@b.c'), here), null);
});

test('"2 pcs" never becomes 2 ounces', () => {
  const [part] = startConvert({ description: 'Tofu (2 pcs)', calories: 100, protein: 1, carbs: 1, fats: 1 }, [{ ...foods.tofu, name: 'Tofu', portions: [] }]);
  assert.deepEqual([part.amount, part.unitId], ['', null]);
});
