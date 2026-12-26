import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { itemNutrients } from '../client/src/lib/nutrition/compute';
import { allergyWarning, writtenWarnings } from '../client/src/lib/nutrition/guards';
import { suggestFood } from '../client/src/lib/nutrition/legacy';
import { searchFoods } from '../client/src/lib/nutrition/search';
import type { Food } from '../client/src/lib/nutrition/types';
import { itemFromFood } from '../client/src/lib/nutrition/units';
import type { FdcFood } from './food-import/fdc';
import { buildCandidates, readSelection, readSynonyms } from './food-import/select';

// What coaches type, and what older plans say, against real USDA rows: made-up foods never showed how USDA names things.
// The sample holds, as the reader gives them, the foods that compete for these phrases (public domain, CC0).
const usda = JSON.parse(fs.readFileSync('scripts/fixtures/usda-sample.json', 'utf8')) as FdcFood[];
const { candidates } = buildCandidates({
  fdc: usda, indb: [], recipes: [], core: new Set(),
  selection: readSelection('data/food-import/selection.json'), synonyms: readSynonyms('data/food-import/synonyms.csv'),
});
const foods = candidates.map((c) => ({ ...c, id: c.source, serving_size: 100, serving_unit: 'g', coach_id: null, hidden: false })) as unknown as Food[];

/** What is typed, the food that has to come first, and for an amount its unit and calories. */
const TYPED: [string, RegExp, string?, number?][] = [
  ['10 almonds', /^Almonds$/, 'nut', 72],
  ['5 cashews', /^Cashews$/, 'nut', 46],
  ['10 walnuts', /^Walnuts$/, 'nut', 146],
  ['3 egg whites', /^Egg, white/, undefined, 52],
  ['2 boiled eggs', /^Egg, whole, (cooked, hard-)?boiled/, undefined, 149],
  ['2 large eggs', /^Egg, whole, raw, fresh$/, 'large', 143],
  ['3 eggs', /^Egg, whole, raw$/, 'egg', 215],
  ['1 avocado', /^Avocados?, raw/, 'fruit', 240],
  ['2 tomatoes', /^Tomatoes, raw$/, 'whole', 50],
  ['1 onion', /^Onions, raw$/, 'whole', 56],
  ['1 guava', /^Guava, raw$/, 'fruit', 37],
  ['1 orange', /^Orange, raw$/, 'fruit', 77],
  ['1 peach', /^Peach, raw$/, 'fruit', 70],
  ['1 cucumber', /^Cucumber, raw$/, 'regular', 32],
  ['1 carrot', /^Carrots, raw$/, 'regular carrot', 26],
  ['2 potatoes', /^Potato(es)?, (boiled$|flesh and skin, raw)/, 'medium', 428],
  ['1 mango', /^Mango, raw$/, 'mango', 126],
  ['2 apples', /^Apple, raw$/, 'medium', 244],
  ['5 strawberries', /^Strawberries, raw$/, 'fruit', 28],
  ['2 cloves garlic', /^Garlic, raw$/, 'clove', 9],
  ['2 slices bread', /^Bread, white$/, 'slice', 150],
  ['2 rotis', /^Bread, chappatti or roti/, undefined, 239],
  ['1 cup rice', /^Rice, cooked$/, 'cup', 204],
  ['chicken breast 150 g', /^Chicken, breast, boneless, skinless, raw$/, 'g', 168],
  ['1 tbsp olive oil', /^Olive oil$/, 'tbsp', 126],
  ['1 fl oz orange juice', /^Orange juice/, 'fl oz', 15],
  ['8 fl oz milk', /^Milk$/, 'fl oz', 127],
  ['8 fluid ounces milk', /^Milk$/, 'fl oz', 127],
  ['strawberry', /^Strawberries, raw$/],
  ['blueberry', /^Blueberries, raw$/],
  ['raspberry', /^Raspberries, raw$/],
  ['cherry', /^Cherries, (raw|sweet)/],
  ['white rice 150 g', /^Rice, white, cooked/, 'g', 194],
  ['brown rice', /^Rice, brown, cooked/],
  ['brown sugar', /^Sugar, brown$/],
  ['oats', /^Oats$/],
  ['low fat milk', /^Milk, low ?fat/],
  ['skim milk', /^Milk, fat free \(skim\)$/],
  ['prawn', /^(Crustaceans, shrimp|Shrimp), (?!canned|dried)/],
  ['tea', /^Tea, hot/],
  ['cinnamon', /^Spices, cinnamon, ground$/],
  ['fresh blueberries', /^Blueberries, raw$/],
  ['strawberri', /^Strawberries, raw$/],
  ['wheat', /^(?!Crackers)/],
  ['coffee', /^Coffee, brewed$/],
  ['black coffee', /^Coffee, brewed$/],
  ['cornflakes', /^Cereal, corn flakes, plain$/],
  ['pizza', /^Pizza, /],
  ['2 slices pizza', /^Pizza, /, 'piece'],
  ['2 pieces apple', /^Apple, raw$/, 'g', 61],
  ['1 glass milk', /^Milk$/, 'g', 52],
  ['1 katori curd', /^Yogurt$/, 'g', 94],
  ['2 bowls rice', /^Rice, (white, )?cooked/, 'g', 129],
  ['sweet potato', /^Sweet potato, (cooked|raw|baked|boiled)/],
];

for (const [typed, name, unit, kcal] of TYPED) {
  test(`"${typed}" finds ${name.source}${unit ? ` in ${unit}` : ''}`, () => {
    const [first] = searchFoods(foods, typed, 'Non-Vegetarian');
    const got = first && `${first.food.name}, ${first.quantity} ${first.unit.label}`;
    assert.match(first?.food.name ?? '', name, got);
    if (unit) assert.equal(first.unit.label, unit, got);
    const calories = itemNutrients(itemFromFood(first.food, first.unit, first.quantity)).calories;
    if (kcal) assert.ok(Math.abs(calories / kcal - 1) < 0.08, `${got} = ${calories} kcal, expected about ${kcal}`);
  });
}

test('a measure the food has no weight for: the food is found, and the number is not taken for another amount', () => {
  const [milk] = searchFoods(foods, '1 glass milk', 'Non-Vegetarian');
  assert.deepEqual([milk.quantity, milk.unit.label, milk.amountTyped], [100, 'g', false]);
  assert.deepEqual(searchFoods(foods, 'glass milk', 'Non-Vegetarian'), []);
  // One that has it comes first, with what was typed.
  const glass = { ...milk.food, id: 'own', name: 'Milk, own', portions: [{ label: 'glass', base_amount: 200 }] };
  const [own] = searchFoods([...foods, glass], '1 glass milk own', 'Non-Vegetarian');
  assert.deepEqual([own.food.id, own.quantity, own.unit.label, own.amountTyped], ['own', 1, 'glass', true]);
});

// The import for the meal templates calls USDA's "Egg, whole, raw" by a short name. The old list also has an "Eggs" that nobody checked.
const usdaEgg = foods.find((f) => f.name === 'Egg, whole, raw')!;
const old = (name: string): Food => ({ ...usdaEgg, id: `old ${name}`, name, aliases: [], portions: [], verified: false });
const shortNames = [
  ...foods.filter((f) => f !== usdaEgg), old('Eggs'),
  { ...usdaEgg, name: 'Whole egg (raw)', aliases: ['Egg, whole, raw'], portions: [{ label: 'piece', plural: 'pieces', base_amount: 50 }], verified: true },
];
for (const [typed, quantity, unit] of [['egg', 100, 'g'], ['eggs', 100, 'g'], ['2 eggs', 2, 'piece'], ['1 egg', 1, 'piece'], ['raw egg', 100, 'g'], ['egg raw', 100, 'g']] as const) {
  test(`"${typed}" finds the whole egg under its short name`, () => {
    const [first] = searchFoods(shortNames, typed, 'Non-Vegetarian');
    assert.deepEqual([first.food.name, first.quantity, first.unit.label], ['Whole egg (raw)', quantity, unit]);
  });
}
test('only an egg is plain when it is whole: whole flour is another flour', () => {
  const flours = [old('Whole Flour'), { ...old('Whole wheat flour (chapati)'), verified: true }];
  assert.equal(searchFoods(flours, 'flour', 'Non-Vegetarian')[0].food.name, 'Whole wheat flour (chapati)');
  assert.match(searchFoods(shortNames, '3 egg whites', 'Non-Vegetarian')[0].food.name, /^Egg, white/);
});

// USDA's other names also say what a dish is made with: "rice" for a burrito, "brown sugar" for an oatmeal.
const WRITTEN = ['Rice', 'Banana', 'Garlic', 'Strawberry', 'Strawberries', 'Brown Sugar', 'Cinnamon', 'Mushroom', 'Mushrooms', 'Tomato', 'Onion', 'Potato',
  'Corn', 'Cheese', 'Chicken', 'Beef', 'Beans', 'Peanuts', 'Coconut', 'Honey', 'Milk', 'Egg', 'Butter', 'Spinach', 'Pineapple', 'Prawns', 'Cilantro', 'Tuna', 'Oats', 'Lemon', 'Carrot'];
for (const name of WRITTEN) {
  test(`"${name}" in a written plan never means a dish that only has some in it`, () => {
    const food = suggestFood({ name }, foods);
    const word = name.toLowerCase().split(' ').pop()!.replace(/ies$|y$/, '').replace(/o?e?s$/, '');
    const shrimp = name === 'Prawns' ? '|shrimp' : '';
    assert.doesNotMatch(food?.name ?? '', /\bdried\b|powder/i);
    if (food) assert.match(food.name.split(/[,(]/)[0].toLowerCase(), new RegExp(`^(whole )?(${word}${shrimp})\\w*$`));
  });
}

test('a written plan gets no diet or allergy warning from a dish it never named', () => {
  assert.deepEqual(writtenWarnings('Mushroom (50 g)', foods, 'Vegetarian', null), []);
  assert.deepEqual(writtenWarnings('Rice (50 g), Garlic (5 g)', foods, 'Vegetarian', 'gluten'), []);
  assert.deepEqual(writtenWarnings('Banana (100 g), Strawberry (20 g)', foods, 'Vegetarian', 'milk'), []);
});

test('what USDA says a food is made with still warns of an allergy, without being the food', () => {
  const cookie = { fdcId: 1, set: 'fndds', description: 'Cookie, chocolate chip', category: 'Cookies and brownies', kcal: 480, protein: 5, carbs: 64, fat: 23, portions: [], extraNames: ['with nuts', 'nuts'] } as FdcFood;
  const nuts = { ...cookie, fdcId: 2, description: 'Nuts', extraNames: [] };
  const { candidates: [baked] } = buildCandidates({ fdc: [cookie, nuts], indb: [], recipes: [], core: new Set(), selection: readSelection('data/food-import/selection.json'), synonyms: [] });
  assert.deepEqual(baked.aliases, ['with nuts']);
  const list = [{ ...baked, id: 'cookie', serving_size: 100, serving_unit: 'g', coach_id: null, hidden: false } as unknown as Food];
  assert.equal(allergyWarning(list[0], 'nuts'), 'Check allergy: nuts');
  assert.equal(suggestFood({ name: 'Nuts' }, list), null);
});

test('a written plan with many foods reads the list once, not once for each food', () => {
  let read = 0;
  const watched = foods.slice(0, 300).map((f) => new Proxy(f, { get: (target, key) => { if (key === 'name') read += 1; return Reflect.get(target, key); } }));
  suggestFood({ name: 'Rice' }, watched);
  const first = read;
  for (const name of WRITTEN) suggestFood({ name }, watched);
  assert.ok(first > 0 && read === first, `${read - first} more reads`);
});
