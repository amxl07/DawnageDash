// The food database import (docs/superpowers/plans/2026-12-23-food-database-import.md).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parseCsvObjects, toCsv } from './food-list/csv';
import { formatPortions, parsePortions } from './food-list/portions';
import { candidatesFromCsv, candidatesToCsv } from './food-import/candidate-csv';
import { csvRows, portionLabel, readFdcFolder, readPortion, type FdcFood } from './food-import/fdc';
import { englishDishName, readIndbDishes } from './food-import/indb';
import type { FoodRow } from '../client/src/lib/nutrition/food-checks';
import { makeSql } from './food-import/make-sql';
import { applyReview } from './food-import/review';
import { hideSql, importSql } from './food-import/sql';
import { coreSources, coreToCsv, mappingFromCsv, mappingToCsv, matchOldFoods, wholeExport } from './food-import/map-old';
import { readRecipes, recipeCandidate, type Recipe } from './food-import/recipe';
import { buildCandidates, readSelection, readSynonyms, type Candidate, type Selection } from './food-import/select';

const FIXTURES = path.join(import.meta.dirname, 'fixtures/food-import');
const fdc = (set: string) => readFdcFolder(path.join(FIXTURES, 'fdc', set));
const byId = (set: string, id: number) => {
  const food = fdc(set).foods.find((f) => f.fdcId === id);
  assert.ok(food, `${set} has food ${id}`);
  return food;
};

test('reads each data type', () => {
  const foundation = fdc('foundation').foods;
  assert.deepEqual(foundation.map((f) => f.fdcId), [101, 102, 105], 'sample rows are skipped');
  assert.ok(foundation.every((f) => f.set === 'foundation'));
  assert.equal(foundation[0].category, 'Vegetables and Vegetable Products');

  // The survey file names nutrients by number (208), not by id (1008).
  const milk = byId('fndds', 201);
  assert.deepEqual([milk.set, milk.description, milk.category, milk.kcal, milk.protein, milk.fat, milk.carbs],
    ['fndds', 'Milk, whole', 'Milk, whole', 60, 3.27, 3.2, 4.63]);

  const broccoli = byId('sr_legacy', 301);
  assert.deepEqual([broccoli.set, broccoli.kcal, broccoli.protein, broccoli.fat, broccoli.carbs], ['sr_legacy', 34, 2.82, 0.37, 6.64]);
});

test('energy falls back to Atwater and never reads as 0', () => {
  assert.equal(byId('foundation', 102).kcal, 229, 'plain Energy wins, and kJ is not kcal');
  assert.equal(byId('foundation', 105).kcal, 41.6, 'then the specific factors');
  assert.equal(byId('foundation', 101).kcal, 39, 'then the general factors');
  const { foods, excluded } = fdc('foundation');
  assert.ok(!foods.some((f) => f.fdcId === 103));
  assert.deepEqual(excluded.find((e) => e.fdcId === 103),
    { fdcId: 103, description: 'Chicken, breast, boneless, skinless, raw', reason: 'no energy value' });
  assert.equal(byId('fndds', 202).kcal, 0, 'a listed 0 is a real 0');
});

test('a food missing protein is excluded with a reason', () => {
  assert.deepEqual(fdc('foundation').excluded.find((e) => e.fdcId === 104),
    { fdcId: 104, description: 'Kale, frozen', reason: 'no protein value' });
});

test('carbohydrate falls back to the summed value', () => {
  assert.equal(byId('foundation', 102).carbs, 14.9);
});

test('portions keep gram weights and preferred units first', () => {
  assert.deepEqual(byId('sr_legacy', 301).portions, [
    { label: 'cup, chopped', grams: 91 },
    { label: 'bunch', grams: 608 },
    { label: 'spear (about 5" long)', grams: 31 },
    { label: 'oz', grams: 28.35 },
  ]);
  assert.deepEqual(byId('fndds', 201).portions.map((p) => [p.label, p.grams]),
    [['cup', 244], ['tbsp', 15.25], ['fl oz', 30.5], ['individual school container', 244]], 'rows that name no measure are left out');
  assert.deepEqual(byId('fndds', 204).portions, [{ label: 'cup, cooked', grams: 158 }]);
});

test('at most 6 portions, and an amount of several becomes one', () => {
  const tomato = byId('sr_legacy', 303).portions;
  assert.equal(tomato.length, 6);
  assert.deepEqual(tomato.slice(0, 3).map((p) => p.label), ['cup, chopped or sliced', 'slice, medium (1/4" thick)', 'large whole (3" dia)']);
  assert.deepEqual(byId('sr_legacy', 302).portions, [{ label: 'cup slices', grams: 160 }, { label: 'pod (3" long)', grams: 10.63 }]);
  assert.deepEqual(byId('fndds', 203).portions, [{ label: 'whole chicken', grams: 900 }], 'half of one becomes one: "1 1/2 chicken" would read as one and a half');
  assert.deepEqual(byId('foundation', 102).portions, [{ label: 'tbsp', grams: 16.95 }]);
});

test('portion labels read as plain household measures', () => {
  const cases: [string, string | null][] = [
    ['1 cup', 'cup'], ['1 cup, NFS', 'cup'], ['1 fl oz (NFS)', 'fl oz'], ['cup (1 NLEA serving)', 'cup'], ['NLEA serving', 'serving'],
    ['serving, NLEA', 'serving'], ['1 100 calorie package', '100 calorie package'], ['1-3 ring thick pretzel', '3 ring thick pretzel'],
    ['1 wing (yield after cooking, bone and skin removed)', 'wing'], ['each, large (about 6-1/2" dia)', 'large (about 6-1/2" dia)'],
    ['each', 'piece'], ['each, 2-7/8" dia', 'piece, 2-7/8" dia'], ['serving ( 3 oz )', 'serving (3 oz)'], ['1 Tablespoon', 'tbsp'], ['1 miniature/slider', 'miniature/slider'],
    // Not a measure anyone can use: what a raw pound cooks down to, a cube of an inch, a lab's sample.
    ['1 oz, dry, yields', null], ['1 oz, cooked', null], ['oz (3 oz)', null], ['package (10 oz) yields', null],
    ['piece, cooked, excluding refuse (yield from 1 lb raw meat with refuse)', null], ['1 cubic inch', null], ['1 surface inch', null],
    ['Paired cooked w, crumbles', null], ['Quantity not specified', null], ['Guideline amount per cup of hot cereal', null], ['  ', null],
    ['1 leg, NS as to size', 'leg'],
    ['1 cookie (include Oreos)', 'cookie'],
  ];
  for (const [raw, expected] of cases) assert.equal(portionLabel(raw), expected, raw);
});

test('one of several is that part of the weight, unless the label already says what one weighs', () => {
  assert.deepEqual(readPortion('cup', 0.5, 122), { label: 'cup', grams: 244 });
  assert.deepEqual(readPortion('container (4 oz)', 0.5, 113), { label: 'container (4 oz)', grams: 113 }, 'not 226 g for a 4 oz yogurt');
  assert.deepEqual(readPortion('package (5 oz)', 5, 142), { label: 'package (5 oz)', grams: 142 }, 'not 28 g for a 5 oz cheese');
  assert.deepEqual(readPortion('slices (1 oz)', 2, 56.7), { label: 'slice (1 oz)', grams: 28.35 }, 'two of an ounce each');
  assert.deepEqual(readPortion('10 chips', null, 20), { label: 'chip', grams: 2 });
  assert.deepEqual(readPortion('6 oz container', null, 170), { label: '6 oz container', grams: 170 });
});

test('FNDDS additional descriptions become extraNames', () => {
  assert.deepEqual(byId('fndds', 201).extraNames, ['vitamin D milk', 'leche fresca']);
  assert.deepEqual(byId('fndds', 204).extraNames, []);
  assert.deepEqual(byId('sr_legacy', 301).extraNames, [], 'a set without the file has none');
});

test('a big file is read in pieces, and a quoted line break never splits a row', () => {
  const file = path.join(FIXTURES, 'fdc/foundation/food_nutrient.csv');
  const small = [...csvRows(file, 16)];
  assert.deepEqual(small, [...csvRows(file)]);
  assert.equal(small[0].footnote, 'Lab note, with "quotes"\nand a second line');
  assert.equal(small.length, 27);
});

const indb = () => readIndbDishes(path.join(FIXTURES, 'indb-dishes.csv'), path.join(FIXTURES, 'indb-keep.csv'));
const DATA = path.join(import.meta.dirname, '../data/food-import');

test('englishDishName keeps a Kerala name and drops Hindi', () => {
  const cases: [string, string][] = [
    ['Banana chips (Kele ke chips)', 'Banana chips'],
    ['Rice puttu (Ari puttu)', 'Rice puttu'],
    ['Beans with coconut (Nariyal aur sem/phali; Beans thoran)', 'Beans thoran'],
    ['Appam', 'Appam'],
    ['Raw papaya with coconut (Papaya thoran)', 'Papaya thoran'],
    ['Lemon rice (Pulihora, Elumichai sadam, Chitranna)', 'Lemon rice'],
    ['Plain urad dal vada (Uzunne vada/Minapa garelu/Ulundu vadai/Medu vada)', 'Plain urad dal vada'],
    ['Cheese and tomato sandwich (toasted) (Cheese aur tamatar ke sandwich (toasted))', 'Cheese and tomato sandwich'],
    ['Cabbage rolls (dry) ((Pattagobhi rolls) (dry))', 'Cabbage rolls'],
    ['Stewed apple', 'Stewed apple'],
  ];
  for (const [raw, expected] of cases) assert.equal(englishDishName(raw), expected, raw);
});

test('serving weight comes from serving calories', () => {
  const portion = (code: string) => indb().find((d) => d.code === code)!.portion;
  assert.deepEqual(portion('ASC167'), { label: 'bowl', grams: 255 });          // 100 x 249.3 / 97 = 257, to 5 g
  assert.deepEqual(portion('ASC179'), { label: 'bowl', grams: 150 }, 'a katori is a bowl');
  assert.deepEqual(portion('ASC001'), { label: 'cup', grams: 210 });
  assert.deepEqual(portion('ASC098'), { label: 'paratha', grams: 95 });
  assert.equal(portion('BFP999'), null, 'no calories, no weight');
  assert.equal(portion('ASC487'), null, 'no unit, no portion');
  assert.equal(portion('OSR096'), null, 'ml is not a household measure');
});

test('only dishes in indb-keep are read', () => {
  const dishes = indb();
  assert.ok(!dishes.some((d) => d.code === 'ASC096'));
  assert.deepEqual(dishes.map((d) => d.code), ['ASC167', 'ASC179', 'ASC001', 'OSR096', 'ASC487', 'BFP999', 'ASC098']);
  assert.deepEqual([dishes[0].name, dishes[0].description, dishes[0].kcal, dishes[0].protein, dishes[0].carbs, dishes[0].fat],
    ['Sambar', 'lentil and vegetable stew with tamarind', 97, 3.4, 10.6, 4.4]);
  assert.equal(dishes[1].name, 'Beans thoran', 'an empty name is worked out from the databank name');
});

test('a dish to keep that the databank lacks, or that has no description, is an error that names it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indb-'));
  const keep = (text: string) => { const f = path.join(dir, 'keep.csv'); fs.writeFileSync(f, `code,name,description\n${text}\n`); return f; };
  assert.throws(() => readIndbDishes(path.join(FIXTURES, 'indb-dishes.csv'), keep('XYZ001,Mystery,a dish')), /XYZ001.*Mystery/);
  assert.throws(() => readIndbDishes(path.join(FIXTURES, 'indb-dishes.csv'), keep('ASC167,Sambar,')), /ASC167.*description/);
  fs.rmSync(dir, { recursive: true });
});

test('the dishes we keep have English names, descriptions and values of cooked food', () => {
  const dishes = readIndbDishes(path.join(DATA, 'indb-dishes.csv'), path.join(DATA, 'indb-keep.csv'));
  assert.ok(dishes.length >= 110 && dishes.length <= 170, `${dishes.length} dishes`);
  assert.equal(new Set(dishes.map((d) => d.code)).size, dishes.length, 'no dish twice');
  assert.equal(new Set(dishes.map((d) => d.name.toLowerCase())).size, dishes.length, 'no name twice');
  // The databank counts all the frying oil, or the dry weight, in some recipes. Those belong in indb-left-out.csv.
  assert.deepEqual(dishes.filter((d) => d.fat > 35 || d.carbs > 50).map((d) => d.name), []);
  const hindi = /\b(aloo|gobhi|palak|matar|bhindi|baingan|machli|murgh|anda|dahi|chawal|pyaaz|sabzi|sookhe|rajma|chana|channa|moong|urad|masoor|toor|arhar|besan|suji|rava|semiya|jeera|methi|parantha|cheela)\b/i;
  assert.deepEqual(dishes.filter((d) => hindi.test(`${d.name} ${d.description}`)).map((d) => `${d.name}: ${d.description}`), []);
});

const food = (over: Partial<FdcFood> & { description: string }): FdcFood => ({
  fdcId: 1, set: 'sr_legacy', category: null, kcal: 100, protein: 5, carbs: 15, fat: 2.2, portions: [], extraNames: [], ...over,
});
const WORDS = [['eggplant', 'brinjal', 'aubergine'], ['yogurt', 'curd*']];
const NOTHING: Selection = { excludeCategories: { foundation: [], fndds: [], sr_legacy: [] }, excludeKeywords: [] };
const build = (fdcFoods: FdcFood[], over: Partial<Parameters<typeof buildCandidates>[0]> = {}) =>
  buildCandidates({ fdc: fdcFoods, indb: [], recipes: [], selection: NOTHING, synonyms: [], core: new Set(), ...over });
const names = (r: { candidates: Candidate[] }) => r.candidates.map((c) => c.name);
const SELECTION = readSelection(path.join(DATA, 'selection.json'));
const SYNONYMS = readSynonyms(path.join(DATA, 'synonyms.csv'));

test('brands are excluded', () => {
  const r = build(["Cereals, KELLOGG'S, corn flakes", 'McDONALD\'S, Hamburger', 'Syrup, Torani\u2122', 'Milk, NFS', 'Sauce, BBQ',
    "Rice, brown, long-grain, cooked (Includes foods for USDA's Food Distribution Program)"].map((description, i) => food({ description, fdcId: i + 1 })));
  assert.deepEqual(names(r), ['Milk', 'Sauce, BBQ', 'Rice, brown, long-grain, cooked'], "USDA's own abbreviations aren't brands, and don't belong in a name");
  assert.deepEqual(r.excluded.map((e) => [e.source, e.reason]), [['usda-fdc:1', 'brand'], ['usda-fdc:2', 'brand'], ['usda-fdc:3', 'brand']]);
});

test('one row per food, by source priority', () => {
  const r = build([
    food({ fdcId: 301, set: 'sr_legacy', description: 'Broccoli, raw', kcal: 34 }),
    food({ fdcId: 203, set: 'fndds', description: 'Broccoli, raw', kcal: 39 }),
    food({ fdcId: 101, set: 'foundation', description: 'Broccoli, Raw', kcal: 39 }),
    food({ fdcId: 302, set: 'sr_legacy', description: 'Okra raw', kcal: 33 }),
    food({ fdcId: 204, set: 'fndds', description: 'Raw okra', kcal: 35 }),
  ]);
  assert.deepEqual(r.candidates.map((c) => c.source), ['usda-fdc:101', 'usda-fdc:204']);
  assert.deepEqual(r.excluded.map((e) => [e.source, e.reason]), [
    ['usda-fdc:203', 'same as usda-fdc:101'], ['usda-fdc:301', 'same as usda-fdc:101'], ['usda-fdc:302', 'same as usda-fdc:204']]);
});

test('a plural or a survey note is no other food, and the household portions of the row left out stay', () => {
  const cup = [{ label: 'cup', grams: 144 }];
  const r = build([
    food({ fdcId: 101, set: 'foundation', description: 'Strawberries, raw', portions: [] }),
    food({ fdcId: 201, set: 'fndds', description: 'Strawberry, raw', portions: cup, extraNames: ['garden strawberries'] }),
    food({ fdcId: 202, set: 'fndds', description: 'Walnuts, excluding honey roasted' }),
  ]);
  assert.deepEqual(r.candidates.map((c) => [c.name, c.portions.map((p) => p.base_amount), c.aliases]), [['Strawberries, raw', [144], ['garden strawberries']], ['Walnuts', [], []]]);
});

test("a dish isn't called what it's made with, and a food with another word in its name isn't the food", () => {
  const all = build([
    food({ fdcId: 1, description: 'Burrito, with beans, no cheese', extraNames: ['rice', 'bean burrito'] }),
    food({ fdcId: 2, description: 'Oatmeal, instant, maple flavored', extraNames: ['brown sugar', 'instant packet'] }),
    food({ fdcId: 3, description: 'Pie, pineapple cream', extraNames: ['pineapple'] }),
    food({ fdcId: 4, description: 'Cookie, chocolate sandwich', extraNames: ['Oreo'] }),
    food({ fdcId: 5, description: 'Rice, cooked' }), food({ fdcId: 6, description: 'Sugar, brown' }), food({ fdcId: 7, description: 'Pineapple, raw', extraNames: ['pineapple'] }),
    food({ fdcId: 8, description: 'Rice, fried, with shrimp' }), food({ fdcId: 9, description: 'Shrimp, grilled' }), food({ fdcId: 10, description: 'Crustaceans, shrimp, raw' }),
  ], { synonyms: [['shrimp', 'prawns']] }).candidates;
  assert.deepEqual(Object.fromEntries(all.map((c) => [c.name, c.aliases])), {
    'Burrito, with beans, no cheese': ['bean burrito'], 'Oatmeal, instant, maple flavored': ['instant packet'], 'Pie, pineapple cream': [],
    'Cookie, chocolate sandwich': ['Oreo'], 'Rice, cooked': [], 'Sugar, brown': [], 'Pineapple, raw': ['pineapple'],
    'Rice, fried, with shrimp': ['Rice, fried, with shrimp (prawns)'], 'Shrimp, grilled': ['prawns'], 'Crustaceans, shrimp, raw': ['prawns'],
  });
});

test('synonyms add the other English names, never Hindi', () => {
  const aliases = (description: string, over: Partial<FdcFood> = {}) => build([food({ description, ...over })], { synonyms: SYNONYMS }).candidates[0].aliases;
  assert.deepEqual(aliases('Eggplant, raw'), ['aubergine', 'brinjal']);
  assert.ok(aliases('Peppers, bell, green, raw').includes('capsicum'), 'USDA turns names round');
  assert.ok(aliases('Beef, ground, 80% lean, raw').includes('minced beef'));
  assert.ok(aliases('Bread, whole-wheat').includes('Bread, whole-wheat (wholemeal)'));
  assert.ok(aliases('Cookies, oatmeal').includes('biscuit'), 'a plural is the same word');
  assert.ok(aliases('Bread, chappatti or roti').includes('chapati'));
  // Words that mean two things are added to the right food and never matched on.
  assert.ok(!aliases('Potato chips, plain').includes('french fries'));
  assert.ok(!aliases('Soybean curd').includes('yogurt'));
  assert.ok(!aliases('Biscuits, plain, baked').includes('cookie'));
  // USDA's other names come along, without the survey's notes, repeats or the name itself.
  assert.deepEqual(aliases('Yogurt, plain', { extraNames: ['Yogurt, plain', 'curd', 'Curd', 'NS as to fat', 'from restaurant', 'fast food, restaurant, school, or other place', 'curd, NS as to fat', 'plain yoghurt, NFS'] }), ['curd', 'plain yoghurt', 'yoghurt']);
  const hindi = /\b(baingan|bhindi|aloo|gobhi|palak|matar|chana|channa|moong|urad|masoor|dahi|chawal|atta|suji|rava|poha|gur|doodh|murgh|machli|anda|pyaaz|jeera|haldi|dhania|methi|lauki|kela|aam|seb)\b/i;
  assert.deepEqual(SYNONYMS.flat().filter((w) => hindi.test(w)), []);
  assert.ok(SYNONYMS.length >= 75, `${SYNONYMS.length} groups`);
});

test('needs_raw_or_cooked flags "Rice, white" but not "Rice, white, cooked"', () => {
  const flags = (description: string) => build([food({ description })]).candidates[0].flags;
  assert.deepEqual(flags('Rice, white'), ['needs_raw_or_cooked']);
  assert.deepEqual(flags('Rice, white, cooked'), []);
  assert.deepEqual(flags('Chicken breast'), ['needs_raw_or_cooked']);
  assert.deepEqual(flags('Sweet potato'), ['needs_raw_or_cooked']);
  assert.deepEqual(flags('Chicken curry'), [], 'a dish is not a staple');
  assert.deepEqual(flags('Bread, rice'), []);
  assert.deepEqual(flags('Potato, mashed'), [], 'a finished dish is weighed as eaten');
  assert.deepEqual(flags('Rice, brown, with peas, no added fat'), [], 'the survey says that of cooked food');
});

test('verified only without flags', () => {
  const recipe: Candidate = { ...build([food({ description: 'Appam, plain' })]).candidates[0], source: 'dawnage-recipe:appam', verified: true };
  const dish = { code: 'ASC1', name: 'Masala vada', description: 'fried lentil cake', kcal: 826, protein: 1.7, carbs: 4.1, fat: 89.2, portion: null };
  const r = build([food({ description: 'Carrots, raw' }), food({ fdcId: 2, description: 'Broken food', kcal: 900 })],
    { recipes: [recipe], indb: [dish, { ...dish, code: 'ASC2', name: 'Sambar', kcal: 97, protein: 3.4, carbs: 10.6, fat: 4.4 }] });
  assert.deepEqual(r.candidates.map((c) => [c.name, c.verified, c.flags]), [
    ['Carrots, raw', true, []], ['Broken food', false, ['calorie_mismatch']],
    ['Masala vada', false, ['check_recipe_weight']], ['Sambar', true, []], ['Appam, plain', false, []]]);
  assert.deepEqual(r.candidates.map((c) => c.source), ['usda-fdc:1', 'usda-fdc:2', 'indb:ASC1', 'indb:ASC2', 'dawnage-recipe:appam']);
  assert.deepEqual(r.candidates[3].aliases, ['fried lentil cake'], 'the description finds the dish too');
});

test('selection excludes baby foods and game meats', () => {
  const r = build([
    food({ fdcId: 1, set: 'fndds', description: 'Baby Toddler mangoes', category: 'Baby food: fruit' }),
    food({ fdcId: 2, description: 'Babyfood, juice, apple', category: 'Baby Foods' }),
    food({ fdcId: 3, set: 'foundation', description: 'Bison, ground, raw', category: 'Beef Products' }),
    food({ fdcId: 4, description: 'Game meat, elk, raw', category: 'Lamb, Veal, and Game Products' }),
    food({ fdcId: 5, description: 'Milk, human' }), food({ fdcId: 6, set: 'fndds', description: 'Rice, white, with lentils, NS as to fat' }),
    food({ fdcId: 7, description: 'Lamb, ground, raw', category: 'Lamb, Veal, and Game Products' }),
    food({ fdcId: 8, description: 'Squirrelfish, raw' }),
  ], { selection: SELECTION });
  assert.deepEqual(names(r), ['Lamb, ground, raw', 'Squirrelfish, raw'], 'keywords are whole words');
  assert.equal(r.excluded.find((e) => e.source === 'usda-fdc:1')?.reason, 'category: Baby food: fruit');
  assert.equal(r.excluded.find((e) => e.source === 'usda-fdc:3')?.reason, 'keyword: bison');
});

test('values are rounded per 100 g, and a tiny negative reads as 0', () => {
  const [c] = build([food({ description: 'Pork, chop, raw', kcal: 144.5, protein: 22.8125, carbs: -0.5625, fat: 5.45 })]).candidates;
  assert.deepEqual([c.calories, c.protein, c.carbs, c.fats], [145, 22.8, 0, 5.5]);
});

test('portions become household units with a plural, and ounces are left to the builder', () => {
  const portions = ['cup, chopped', 'cup', 'tbsp', 'slice, thin', 'medium', 'large (3" dia)', 'leaf', 'berry', 'cup slices', 'oz'].map((label) => ({ label, grams: 10 }));
  assert.deepEqual(build([food({ description: 'Carrots, raw', portions })]).candidates[0].portions.map((p) => [p.label, p.plural, p.base_amount]), [
    ['medium', undefined, 10], ['large (3" dia)', undefined, 10], ['leaf', 'leaves', 10], ['berry', 'berries', 10], ['cup, chopped', 'cups, chopped', 10],
    ['cup', 'cups', 10], ['tbsp', undefined, 10], ['slice, thin', 'slices, thin', 10], ['cup slices', 'cups slices', 10]]);
});

test("USDA's usual amount of a food says which unit a bare number means", () => {
  assert.deepEqual([byId('fndds', 201).usual, byId('fndds', 204).usual, byId('sr_legacy', 301).usual], [244, undefined, undefined]);
  const labels = (description: string, usual: number, all: [string, number][]) =>
    build([food({ description, usual, portions: all.map(([label, grams]) => ({ label, grams })) })]).candidates[0].portions.map((p) => p.label);
  assert.deepEqual(labels('Pie, pumpkin', 150, [['pie', 1200], ['cup', 250], ['slice', 150]]), ['slice', 'cup', 'pie'], '"2 pie" is two slices');
  assert.deepEqual(labels('Watermelon, raw', 78, [['medium melon', 5200], ['cup', 155]]), ['cup', 'medium melon']);
  assert.deepEqual(labels('Avocado, raw', 30, [['slice', 15], ['cup', 150], ['fruit', 150]]), ['fruit', 'slice', 'cup']);
  assert.deepEqual(labels('Onions, raw', 15, [['cup', 160], ['slice', 15], ['whole', 148]]), ['whole', 'slice', 'cup'], '"1 onion" is not a slice');
  assert.deepEqual(labels('Strawberries, raw', 144, [['cup', 144], ['berry', 12]]), ['berry', 'cup'], 'never the cup because it is the usual amount');
});

test('plurals are words people know', () => {
  const plural = (label: string) => build([food({ description: 'Food', portions: [{ label, grams: 10 }] })]).candidates[0].portions[0].plural;
  assert.deepEqual(['tomato', 'baby potato', 'half', 'loaf (13" long)', 'tbsp chopped', 'cup sliced', 'mango', 'egg jumbo (4" x 2")'].map(plural),
    ['tomatoes', 'baby potatoes', 'halves', 'loaves (13" long)', undefined, 'cups sliced', 'mangoes', undefined]);
});

test('meat, fish and eggs are tagged from the category when the name says nothing', () => {
  const tag = (description: string, category: string, set: FdcFood['set'] = 'fndds') => build([food({ description, category, set })]).candidates[0].diet_tag;
  assert.equal(tag('Halibut, raw', 'Finfish and Shellfish Products', 'foundation'), 'non_veg');
  assert.equal(tag('Goat', 'Lamb, goat, game'), 'non_veg');
  assert.equal(tag('Frittata', 'Eggs and omelets'), 'egg');
  assert.equal(tag('Tofu', 'Soy and meat-alternative products'), null);
  assert.equal(tag('Sausage, meatless', 'Sausages'), null);
  assert.equal(tag('Carrots, raw', 'Carrots'), null);
  const [rogan] = build([], { indb: [{ code: 'A', name: 'Rogan josh', description: 'goat or lamb in gravy', kcal: 140, protein: 9.6, carbs: 4.9, fat: 9, portion: null }] }).candidates;
  assert.equal(rogan.diet_tag, 'non_veg', 'the description counts for a dish');
});

test('candidates survive the CSV, whatever is in their text', () => {
  const [c] = build([food({ description: 'Shepherd\'s pie, 2% "light"', extraNames: ['pie, beef; onion'], portions: [{ label: 'slice (1/8 of 9" dia)', grams: 113 }, { label: 'can: 1=2; big', grams: 50.5 }] })],
    { core: new Set(['usda-fdc:1']) }).candidates;
  assert.equal(c.core, true);
  assert.deepEqual(candidatesFromCsv(candidatesToCsv([c])), [c]);
  assert.deepEqual(parsePortions(formatPortions(c.portions)), c.portions);
});

// ---- Task 4: recipes

const riceAndWater: Recipe = {
  slug: 'plain-rice', name: 'Plain rice', description: 'rice boiled in water', status: 'draft', reference: 'test', cookedWeightGrams: 300,
  ingredients: [{ source: 'usda-fdc:1', grams: 100 }, { source: 'usda-fdc:2', grams: 300 }], portion: { label: 'cup', grams: 158 },
};
const pantry = new Map(build([
  food({ description: 'Rice, white, raw', kcal: 360, protein: 6.6, carbs: 79.2, fat: 0.6 }),
  food({ fdcId: 2, description: 'Water, tap', kcal: 0, protein: 0, carbs: 0, fat: 0 }),
]).candidates.map((c) => [c.source, c]));

test("a recipe's values follow its cooked weight", () => {
  const c = recipeCandidate(riceAndWater, pantry);
  assert.deepEqual([c.calories, c.protein, c.carbs, c.fats], [120, 2.2, 26.4, 0.2]);
  assert.deepEqual([c.source, c.name, c.category], ['dawnage-recipe:plain-rice', 'Plain rice', 'Indian dishes']);
  assert.deepEqual(c.aliases, ['rice boiled in water']);
  assert.deepEqual(c.portions, [{ label: 'cup', plural: 'cups', base_amount: 158 }]);
});

test('the diet of a recipe is the diet of its ingredients', () => {
  const shop = new Map(build([food({ description: 'Nuts, coconut meat, raw' }), food({ fdcId: 2, description: 'Egg, whole, boiled' }), food({ fdcId: 3, description: 'Fish, mackerel, raw' })]).candidates.map((c) => [c.source, c]));
  const made = (...ids: number[]) => recipeCandidate({ ...riceAndWater, ingredients: ids.map((id) => ({ source: `usda-fdc:${id}`, grams: 100 })) }, shop).diet_tag;
  assert.deepEqual([made(1), made(1, 2), made(1, 2, 3)], [null, 'egg', 'non_veg']);
});

test("a dish isn't also called what's in it", () => {
  const dish = { code: 'ASC219', name: 'Avial', description: 'mixed vegetables in coconut and yogurt', kcal: 125, protein: 2.5, carbs: 8.5, fat: 8.9, portion: null };
  assert.deepEqual(build([], { indb: [dish], synonyms: WORDS }).candidates[0].aliases, ['mixed vegetables in coconut and yogurt']);
});

test('the egg of a duck is an egg', () => {
  const tags = build(['Egg, duck, whole, fresh, raw', 'Egg, turkey, whole, fresh, raw', 'Egg, scrambled, with ham', 'Duck, raw'].map((description, i) => food({ fdcId: i + 1, description }))).candidates;
  assert.deepEqual(tags.map((c) => c.diet_tag), ['egg', 'egg', 'non_veg', 'non_veg']);
});

test('a missing ingredient names the recipe', () => {
  const recipe = { ...riceAndWater, ingredients: [{ source: 'usda-fdc:404', grams: 100 }] };
  assert.throws(() => recipeCandidate(recipe, pantry), /Plain rice.*usda-fdc:404/);
});

test('draft recipes are never verified', () => {
  const draft = recipeCandidate(riceAndWater, pantry);
  assert.deepEqual([draft.verified, draft.flags.includes('draft_recipe')], [false, true]);
  const approved = recipeCandidate({ ...riceAndWater, status: 'approved' }, pantry);
  assert.deepEqual([approved.verified, approved.flags.includes('draft_recipe')], [false, false], 'an approved recipe still waits for the review sheet');
  assert.equal(build([food({ fdcId: 3, description: 'Milk, whole' })], { recipes: [approved] }).candidates[1].verified, false);
});

test('every recipe file is complete: a real reference, plain grams, and no Hindi', () => {
  const recipes = readRecipes('data/food-import/recipes');
  assert.ok(recipes.length >= 9);
  for (const r of recipes) {
    assert.match(r.reference, /https:\/\/\S+/, r.slug);
    assert.match(r.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, r.slug);
    assert.equal(r.status, 'draft', `${r.slug}: only the client approves a recipe`);
    const raw = r.ingredients.reduce((sum, i) => sum + i.grams, 0);
    assert.ok(r.cookedWeightGrams > 0 && r.cookedWeightGrams <= raw, `${r.slug}: cooked ${r.cookedWeightGrams} g from ${raw} g`);
  }
});

// ---- Task 5: the old foods and the core list

const list = build([
  food({ fdcId: 1, description: 'Rice, white, long-grain, raw', kcal: 365 }),
  food({ fdcId: 2, description: 'Rice, white, long-grain, cooked', kcal: 130 }),
  food({ fdcId: 3, description: 'Rice, white, with vegetables and gravy, cooked', kcal: 130 }),
  food({ fdcId: 4, description: 'Eggplant, raw', kcal: 25 }),
  food({ fdcId: 5, description: 'Candy, chocolate with nougat', kcal: 450 }),
  food({ fdcId: 6, description: 'Paneer', kcal: 300 }),
], { synonyms: WORDS, indb: [{ code: 'BFP1', name: 'Fish in coconut milk', description: 'fish', kcal: 120, protein: 12, carbs: 3, fat: 6.5, portion: null }] }).candidates;
const old = (id: string, name: string, calories: number, serving: [number, string] = [100, 'g']): FoodRow => ({ id, name, calories, protein: 0, carbs: 0, fats: 0, serving_size: serving[0], serving_unit: serving[1] });

test('"Rice (cooked)" matches "Rice, white, long-grain, cooked" not the raw one', () => {
  const [cooked, raw, brinjal] = matchOldFoods([old('a', 'Rice (cooked)', 130), old('b', 'Rice raw', 360), old('c', 'Brinjal', 30)], new Map([['a', 3]]), list, WORDS);
  assert.deepEqual(cooked, { oldId: 'a', oldName: 'Rice (cooked)', oldKcal: 130, usedIn: 3, match: { source: 'usda-fdc:2', name: 'Rice, white, long-grain, cooked', kcal: 130 }, kcalDiffPct: 0, action: 'hide' });
  assert.deepEqual([raw.match?.source, raw.usedIn, raw.kcalDiffPct], ['usda-fdc:1', 0, 1.4]);
  assert.equal(brinjal.match?.source, 'usda-fdc:4', 'another name of the food counts');
});

test('an old value is compared for the same weight, and only when the weight is known', () => {
  const rows = [old('a', 'Paneer', 150, [50, 'g']), old('b', 'Paneer', 90, [1, 'slice (30g)']), old('c', 'Paneer', 90, [1, 'pcs'])];
  assert.deepEqual(matchOldFoods(rows, new Map(), list).map((m) => [m.oldKcal, m.kcalDiffPct]), [[150, 0], [90, 0], [90, null]]);
});

test('a branded old food is kept', () => {
  const rows = matchOldFoods([old('a', '5 star', 449), old('b', 'Amul paneer', 300), old('c', 'Chocolate with nougat bar', 450)], new Map(), list);
  assert.deepEqual(rows.map((m) => [m.match, m.kcalDiffPct, m.action]), [[null, null, 'keep'], [null, null, 'keep'], [null, null, 'keep']]);
});

test('a match is the same food, not one that is only near it', () => {
  const shop = build([
    food({ fdcId: 1, description: 'Cheese, Brick', extraNames: ['beer'] }), food({ fdcId: 2, description: 'Cookie, chocolate sandwich', extraNames: ['Oreo'] }),
    food({ fdcId: 3, description: 'Chicken, canned, no broth' }), food({ fdcId: 4, description: 'Vermicelli upma' }), food({ fdcId: 5, description: 'Walnut oil' }),
    food({ fdcId: 6, description: 'Nuts, walnuts, english' }), food({ fdcId: 7, description: 'Egg roll' }), food({ fdcId: 8, description: 'Egg, whole, raw' }),
    food({ fdcId: 9, description: 'Chips, rice', extraNames: ['brown rice'] }), food({ fdcId: 10, description: 'Rice, brown, long-grain, raw' }),
    food({ fdcId: 11, description: 'Yogurt, plain' }), food({ fdcId: 12, description: 'Water, bottled', extraNames: ['spring water'] }), food({ fdcId: 13, description: 'Curd rice' }),
    food({ fdcId: 14, description: 'Bacon, meatless' }), food({ fdcId: 15, description: 'Pork, bacon, rendered fat, cooked' }), food({ fdcId: 16, description: 'Cookie, applesauce' }),
    food({ fdcId: 17, description: 'Applesauce, canned, unsweetened' }), food({ fdcId: 18, description: 'Fish, fish sticks, frozen' }), food({ fdcId: 19, description: 'Vermicelli, made from soy' }),
    food({ fdcId: 20, description: 'Egg, white, dried' }), food({ fdcId: 21, description: 'Egg, white, raw, fresh' }), food({ fdcId: 22, description: 'Yogurt, Greek, with oats' }),
    food({ fdcId: 23, description: 'Yogurt, Greek, plain, whole milk' }), food({ fdcId: 24, description: 'Nuts, pistachio nuts, raw' }), food({ fdcId: 25, description: 'Crustaceans, crab, blue, raw' }),
    food({ fdcId: 26, description: 'Blueberries, raw' }), food({ fdcId: 27, description: 'Bacon, lettuce, tomato sandwich' }), food({ fdcId: 28, description: 'Egg, deviled' }),
    food({ fdcId: 29, description: 'Fish, cod' }), food({ fdcId: 30, description: 'Fish, cod, Atlantic, raw' }), food({ fdcId: 31, description: 'Walnuts, honey roasted' }), food({ fdcId: 33, description: 'Tofu, fried' }), food({ fdcId: 34, description: 'Tofu, extra firm, prepared with nigari' }), food({ fdcId: 32, description: 'Fish, tofu, and vegetables, tempura' }),
  ], { synonyms: WORDS }).candidates;
  const found = (name: string) => matchOldFoods([old('a', name, 100)], new Map(), shop, WORDS)[0].match?.name ?? null;
  for (const name of ['Beer', 'Oreo', 'Chicken broth', 'Vermicelli', 'Sandwich', 'Bacon', 'Frozen fish']) assert.equal(found(name), null, name);
  assert.deepEqual(['Walnuts', 'Eggs', 'Brown Rice', 'Curd', 'Spring water'].map(found), ['Nuts, walnuts, english', 'Egg, whole, raw', 'Rice, brown, long-grain, raw', 'Yogurt, plain', 'Water, bottled']);
  assert.deepEqual(['Applesauce', 'Egg Whites', 'Greek Yogurt', 'Pistachios Raw', 'Fresh blueberries', 'Cod Fresh', 'Tofu'].map(found),
    ['Applesauce, canned, unsweetened', 'Egg, white, raw, fresh', 'Yogurt, Greek, plain, whole milk', 'Nuts, pistachio nuts, raw', 'Blueberries, raw', 'Fish, cod, Atlantic, raw', 'Tofu, extra firm, prepared with nigari']);
});

test("the core list includes foods used in plans and the client's top names", () => {
  const matches = matchOldFoods([old('a', 'Rice (cooked)', 130), old('b', 'Paneer', 300), old('c', '5 star', 449)], new Map([['a', 2], ['c', 9]]), list);
  assert.deepEqual([...coreSources(matches, ['Aubergine', 'Unknown dish'], list, WORDS)].sort(), ['indb:BFP1', 'usda-fdc:2', 'usda-fdc:4']);
});

test('the owner can change a match, and the review sheets keep every value', () => {
  const matches = matchOldFoods([old('a', 'Rice, "special" (cooked)', 130), old('b', 'Paneer', 300)], new Map(), list);
  const text = mappingToCsv(matches);
  assert.match(text, /^old_id,old_name,old_kcal,used_in,new_source,new_name,new_kcal,kcal_diff_pct,action/);
  assert.deepEqual(mappingFromCsv(text).map((m) => [m.oldId, m.newSource, m.action]), matches.map((m) => [m.oldId, m.match?.source ?? null, m.action]));
  assert.throws(() => mappingFromCsv(text.replace(/hide/, 'remove')), /Paneer.*remove/);
});

// ---- Task 6: the SQL

const TRICKY = ["Shepherd's pie", 'Milk, reduced fat, fluid, 2% milkfat', 'Beef, trimmed to 1/8" fat, raw', 'Bread; "dark", 50% rye\\wheat'];
const row = (over: Partial<Candidate> = {}): Candidate => ({
  source: 'usda-fdc:1', name: 'Apple, raw', aliases: [], category: 'Fruits', diet_tag: null, calories: 61, protein: 0.2, carbs: 14.8, fats: 0.2,
  portions: [], flags: [], verified: true, core: false, ...over,
});

test('names with quotes and commas round-trip', () => {
  const rows = TRICKY.map((name, i) => row({ source: `usda-fdc:${i}`, name, aliases: [`${name}!`.replace(';', ',')], portions: [{ label: `piece, "big" o'clock`, base_amount: 12.5 }] }));
  assert.deepEqual(candidatesFromCsv(candidatesToCsv(rows)), rows);
  const [sql] = importSql(rows);
  assert.match(sql, /select 'Shepherd''s pie', 100, 'g', 61, 0\.2, 14\.8, 0\.2, true, null, array\['Shepherd''s pie!'\]::text\[\], 'Fruits', /);
  assert.ok(sql.includes(`'[{"label":"piece, \\"big\\" o''clock","base_amount":12.5}]'::jsonb, 'usda-fdc:0'`), sql);
  assert.ok(sql.includes("where not exists (select 1 from public.food_items where source = 'usda-fdc:0');"));
});

test('batches of 1000', () => {
  const files = importSql(Array.from({ length: 2001 }, (_, i) => row({ source: `usda-fdc:${i}`, name: `Food ${i}` })));
  assert.deepEqual(files.map((f) => f.match(/^insert into public\.food_items/gm)?.length), [1000, 1000, 1]);
  for (const f of files) assert.match(f, /^(?:--.*\n)*begin;\nset local lock_timeout = '5s';\n[\s\S]*\ncommit;\n$/);
  assert.equal(importSql([row()], 10).length, 1);
});

test('the import refuses a row the table would refuse, or a source it could not undo', () => {
  assert.throws(() => importSql([row({ name: 'x'.repeat(101) })]), /101.*100/);
  assert.throws(() => importSql([row({ calories: NaN })]), /Apple, raw.*calories/);
  assert.throws(() => importSql([row({ calories: 61.5 })]), /Apple, raw.*calories/);
  assert.throws(() => importSql([row({ source: 'mine:1' })]), /mine:1/);
  assert.throws(() => importSql([row(), row({ name: 'Pear' })]), /usda-fdc:1.*twice/);
});

test('a long name is shortened to what the table holds, and the full one stays as another name', () => {
  const long = 'Beef, loin, bottom sirloin butt, tri-tip roast, separable lean only, trimmed to 0" fat, all grades, cooked, roasted';
  const [c] = build([food({ description: long })]).candidates;
  assert.deepEqual([c.name, c.aliases], ['Beef, loin, bottom sirloin butt, tri-tip roast, lean only, cooked, roasted', [long]]);
  const list = 'Seven-layer salad, lettuce salad made with a combination of onion, celery, green pepper, peas, mayonnaise, cheese, eggs, and/or bacon';
  assert.equal(build([food({ description: list })]).candidates[0].name, 'Seven-layer salad, lettuce salad made with a combination of onion, celery, green pepper, peas');
  assert.throws(() => build([food({ description: `Fish, ${'very '.repeat(20)}long, raw` })]), /raw/, 'never loses whether it is raw');
});

const ID = ['3972303a-56d1-4b90-beb0-b5622557a35d', 'd37b91d7-ea20-4611-9c54-2e9bb036305b'];
test('hide only touches old visible rows', () => {
  const sql = hideSql([{ oldId: ID[0], action: 'hide' }, { oldId: ID[1], action: 'keep' }]);
  assert.match(sql, /update public\.food_items set hidden = true\s+where id in \(\s*'3972303a-56d1-4b90-beb0-b5622557a35d'\s*\)\s+and source is null and coach_id is null and hidden = false;/);
  assert.ok(!sql.includes(ID[1]));
  assert.throws(() => hideSql([{ oldId: "x'); delete", action: 'hide' }]), /not an id/);
  assert.doesNotMatch(hideSql([{ oldId: ID[1], action: 'keep' }]), /update/, 'nothing to hide is still valid SQL');
});

test('the review sheet wins for the foods someone reviewed', () => {
  const rice = row({ source: 'usda-fdc:5', name: 'Rice, white, cooked, no added fat', calories: 129, verified: false, flags: ['calorie_mismatch'] });
  const dish = row({ source: 'indb:A1', name: 'Avial', calories: 125 });
  const appam = row({ source: 'dawnage-recipe:appam', name: 'Appam', verified: false, flags: ['draft_recipe'] });
  const all = [row(), rice, dish, appam];
  const sheet = (change: (r: Record<string, string>) => void) => {
    const rows = parseCsvObjects(coreToCsv(all));
    rows.forEach(change);
    return `\ufeff${toCsv([Object.keys(rows[0]), ...rows.map((r) => Object.values(r))])}`;
  };
  const reviewed = applyReview(all, sheet((r) => {
    if (r.source === 'usda-fdc:5') Object.assign(r, { review: ' Edit ', name: 'White rice (cooked)', aliases: 'steamed rice', calories: '130', portions: 'cup/cups=158' });
    if (r.source === 'indb:A1') r.review = 'drop';
    if (r.source === 'dawnage-recipe:appam') r.review = 'ok';
  }));
  assert.deepEqual(reviewed.rows.map((r) => [r.name, r.verified]), [['Apple, raw', true], ['White rice (cooked)', true], ['Appam', false]]);
  assert.deepEqual([reviewed.rows[1].aliases, reviewed.rows[1].calories, reviewed.rows[1].portions], [['steamed rice', 'Rice, white, cooked, no added fat'], 130, [{ label: 'cup', plural: 'cups', base_amount: 158 }]]);
  assert.match(reviewed.notes.join('\n'), /Appam.*draft/);

  assert.equal(applyReview(all, sheet((r) => { if (r.name === 'Rice, white, cooked, no added fat') r.review = 'ok'; })).rows[1].verified, true, 'ok on a flagged food approves it');
  assert.match(applyReview(all, sheet((r) => { if (r.name === 'Avial') r.calories = '99'; })).notes.join('\n'), /Avial/, 'changed, but not marked');
  assert.throws(() => applyReview(all, sheet((r) => { if (r.name === 'Avial') Object.assign(r, { review: 'ok', calories: '99' }); })), /Avial.*edit/);
  assert.throws(() => applyReview(all, sheet((r) => { if (r.name === 'Avial') r.review = 'yes'; })), /Avial.*yes/);
  assert.throws(() => applyReview(all, sheet((r) => { if (r.name === 'Avial') Object.assign(r, { review: 'edit', protein: 'two' }); })), /Avial.*protein/);
  assert.throws(() => applyReview(all, sheet((r) => { if (r.name === 'Avial') Object.assign(r, { review: 'edit', diet_tag: 'chicken' }); })), /Avial.*chicken/);
  assert.throws(() => applyReview([row()], sheet(() => {})), /indb:A1|usda-fdc:5/, 'a food that is no longer in the list');

  const core = all.map((c) => ({ ...c, core: true }));
  assert.equal(applyReview(core, `${sheet(() => {})}\n,,,,,,,,,,,\n`).rows.length, 4, 'Excel leaves empty rows');
  assert.throws(() => applyReview(core, sheet(() => {}).replace(/,/g, ';')), /core-review\.csv.*comma/, 'Excel in some languages saves with semicolons');
  const cut = sheet(() => {}).split('\n').filter((line) => !line.includes('Avial')).join('\n');
  assert.match(applyReview(core, cut).notes.join('\n'), /Avial.*drop/, 'a row someone deleted');
});

const OLD = (id: string, name: string, hidden = 'false', all = '2') => ({ id, name, hidden, coach_id: '', source: '', serving_size: '100', serving_unit: 'g', calories: '100', all_rows: all });
const csv = (rows: Record<string, string>[]) => toCsv([Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]);
const MAPPING = [
  { old_id: ID[0], old_name: 'Avial', new_source: 'indb:A1', action: 'hide' },
  { old_id: ID[1], old_name: 'Apple', new_source: row().source, action: 'hide' },
];
const inputs = (over: Partial<Parameters<typeof makeSql>[0]> = {}) => ({
  candidates: candidatesToCsv([row({ core: true }), row({ source: 'indb:A1', name: 'Avial', core: true })]),
  core: coreToCsv([row(), row({ source: 'indb:A1', name: 'Avial' })]), mapping: csv(MAPPING), old: csv([OLD(ID[0], 'Avial'), OLD(ID[1], 'Apple')]), unhide: null, ...over,
});

test('the import can leave the databank out, whatever Excel did to the list', () => {
  const all = makeSql(inputs());
  assert.deepEqual([all.rows.length, all.toHide.length], [2, 2]);
  const { rows, toHide, notes } = makeSql(inputs({ candidates: inputs().candidates.replaceAll('true', 'TRUE').replaceAll('false', 'FALSE') }), { withoutIndb: true });
  assert.deepEqual(rows.map((r) => [r.source, r.verified]), [[row().source, true]], 'still verified');
  assert.deepEqual(toHide.map((m) => m.oldName), ['Apple'], 'an old food whose new one is left out stays in the search');
  assert.match(notes.join('\n'), /Avial/);
  assert.throws(() => candidatesFromCsv(inputs().candidates.replace('true', 'maybe')), /maybe/);
});

test('an export that was cut short is refused', () => {
  const rows = [OLD(ID[0], 'Avial'), OLD(ID[1], 'Apple')];
  assert.equal(wholeExport('old-foods.csv', csv(rows)).length, 2);
  assert.throws(() => wholeExport('old-foods.csv', csv(rows.slice(0, 1))), /old-foods\.csv.*1 of 2/);
  assert.throws(() => makeSql(inputs({ old: csv([OLD(ID[0], 'Avial', 'false', '1')]) })), /Apple/, 'and a sheet with foods the export lacks');
});

test('making the files again after the import never loses the way back', () => {
  const first = makeSql(inputs());
  const later = makeSql(inputs({ old: csv([OLD(ID[0], 'Avial', 'true'), OLD(ID[1], 'Apple', 'true')]), unhide: first.files['unhide-old.sql'] }));
  assert.ok(ID.every((id) => later.files['unhide-old.sql'].includes(id)));
  const lost = makeSql(inputs({ old: csv([OLD(ID[0], 'Avial', 'true'), OLD(ID[1], 'Apple', 'true')]) }));
  assert.match(lost.notes.join('\n'), /unhide-old\.sql/, 'without the first file it says so');
});

test('a food gets the other English words for its own name, not for what a description mentions', () => {
  const aliases = (description: string, extraNames: string[]) =>
    build([food({ description, extraNames })], { synonyms: [['eggplant', 'aubergine', 'brinjal']] }).candidates[0].aliases;
  assert.deepEqual(aliases('Eggplant, raw', []), ['aubergine', 'brinjal']);
  assert.deepEqual(aliases('Ratatouille', ['eggplant stew']), ['eggplant stew']);
});
test('portions read as people say them, and the one a bare "2" means comes first', () => {
  const labels = (description: string, all: string[]) =>
    build([food({ description, portions: all.map((label, i) => ({ label, grams: 10 + i })) })]).candidates[0].portions.map((p) => p.label);
  assert.deepEqual(labels('Bread, white', ['cup', 'slice, crust not eaten', 'small or thin/very thin slice', 'medium or regular slice', 'large or thick slice']),
    ['slice', 'cup', 'slice, crust not eaten', 'thin slice', 'thick slice']);
  assert.deepEqual(labels('Apple, raw', ['cup', 'slice', 'small', 'medium', 'large']), ['medium', 'large', 'small', 'slice', 'cup'], '"2 apples" is not 2 cups');
  assert.deepEqual(labels('Egg, whole, boiled or poached', ['cup', 'slice', 'egg']), ['egg', 'slice', 'cup']);
  assert.deepEqual(labels('Almonds', ['cup', '100 calorie package', 'nut']), ['nut', 'cup', '100 calorie package'], '"10 almonds" is not 10 cups');
  assert.deepEqual(labels('Tomatoes, raw', ['slice', 'cup', 'grape tomato', 'plum tomato', 'whole']), ['whole', 'grape tomato', 'plum tomato', 'slice', 'cup']);
  assert.deepEqual(labels('Carrots, raw', ['cup', 'baby carrot', 'regular carrot'])[0], 'regular carrot');
  assert.deepEqual(labels('Egg, white, raw', ['cup', 'egg white'])[0], 'egg white');
  assert.deepEqual(labels('Egg, whole, raw, fresh', ['medium', 'cup', 'small', 'large'])[0], 'medium');
  assert.deepEqual(labels('Bagel', ['small', 'large', 'miniature', 'regular'])[0], 'regular');
  assert.deepEqual(labels('Rice cake', ['cup', 'small or medium single serving bag', 'cake'])[0], 'cake');
  assert.deepEqual(labels('Rice, white, cooked', ['cup, cooked']), ['cup']);
  assert.deepEqual(labels('Chicken breast, stewed', ['cup, cooked, diced', 'medium breast']), ['medium breast', 'cup, diced']);
  assert.deepEqual(labels('Kale, raw', ['cup, cooked']), ['cup, cooked'], 'a cup of the cooked food is not a cup of the raw one');
  assert.deepEqual(labels('Pizza, cheese', ['slice', 'slice, any size', 'medium or regular slice']), ['slice', 'slice, any size', 'medium or regular slice'], 'never two units of one name');
});
