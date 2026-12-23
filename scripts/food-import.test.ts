// The food database import (docs/superpowers/plans/2026-12-23-food-database-import.md).
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { csvRows, portionLabel, readFdcFolder } from './food-import/fdc';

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
  ];
  for (const [raw, expected] of cases) assert.equal(portionLabel(raw), expected, raw);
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
