// The foods of the shared meal templates (docs/superpowers/plans/2026-12-25-meal-template-amounts.md, Task 1).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { toCsv } from './food-list/csv';
import { normalizeFoodName, templateFoodNames } from './food-list/template-names';
import type { Candidate } from './food-import/select';
import { importSql } from './food-import/sql';
import { makeTemplateSql, TEMPLATE_FOODS, templateCandidates, templateFoodsFromCsv } from './food-import/template-foods';

const root = path.resolve(import.meta.dirname, '..');
const FOODS = templateFoodsFromCsv(fs.readFileSync(TEMPLATE_FOODS, 'utf8'));
const SEEDS = ['insert_meal_templates.sql', 'insert_meal_templates_part2.sql'].map((f) => fs.readFileSync(path.join(root, 'sqlmigrationfiles', f), 'utf8')).join('\n');

const HEAD = ['template_text', 'name', 'source', 'unit', 'unit_grams', 'diet_tag', 'note', 'kcal', 'protein', 'carbs', 'fat'];
const foods = (...rows: string[][]) => templateFoodsFromCsv(toCsv([HEAD, ...rows]));
const RICE = ['Rice', 'White rice (raw)', 'usda-fdc:1', 'g', '1', 'veg', 'per gram', '', '', '', ''];
const EGG = ['Whole Eggs', 'Whole egg (raw)', 'usda-fdc:2', 'piece', '50', 'egg', '1 egg', '', '', '', ''];
const MILK = ['Low Fat Milk', 'Low fat milk', 'usda-fdc:3', 'ml', '1.031', 'veg', '1 cup is 244 g', '', '', '', ''];
const WHEY = ['Whey Protein', 'Whey protein powder', 'label:acme-whey', 'scoop', '30', 'veg', 'from the label', '400', '80', '10', '5'];
const candidate = (over: Partial<Candidate>): Candidate => ({
  source: 'usda-fdc:1', name: 'Rice, white, raw', aliases: ['chawal'], category: 'Grains', diet_tag: null, calories: 365, protein: 7.1, carbs: 80, fats: 0.7,
  portions: [{ label: 'cup', plural: 'cups', base_amount: 185 }], flags: [], verified: true, core: false, ...over,
});
const LIST = [candidate({}), candidate({ source: 'usda-fdc:2', name: 'Egg, whole, raw', calories: 143, protein: 12.4, carbs: 1, fats: 10, flags: ['needs_raw_or_cooked'], verified: false }),
  candidate({ source: 'usda-fdc:3', name: 'Milk, low fat', calories: 42, protein: 3.4, carbs: 5, fats: 1 })];

// ---- the list itself

test('no template food has a comma in its name', () => {
  assert.equal(FOODS.length, 22);
  for (const { name } of FOODS) assert.doesNotMatch(name, /[,;+]|\swith\s/, `${name}: a written meal is cut there`);
  assert.equal(new Set(FOODS.map((f) => normalizeFoodName(f.name))).size, FOODS.length, 'every name once');
});

test('every food text in the seed templates has a line', () => {
  const known = new Set(FOODS.flatMap((f) => f.texts).map(normalizeFoodName));
  const written = [...templateFoodNames(SEEDS), ...['Green Tea', 'Tea/Coffee'].map(normalizeFoodName)];
  assert.ok(written.length > 15);
  assert.deepEqual(written.filter((text) => !known.has(text)), []);
});

test('a food says whether it is weighed raw or dry when cooking changes its weight', () => {
  for (const text of ['Rice', 'Oats', 'Chicken Breast', 'Egg Whites', 'Whole Eggs', 'Soy Chunks']) {
    assert.match(FOODS.find((f) => f.texts.includes(text))!.name, /\((?:raw|dry)\)$/, text);
  }
});

test('each food of the list has a source, or waits for a label', () => {
  for (const f of FOODS) {
    if (f.source) assert.ok(/^(?:usda-fdc:\d+|label:[a-z0-9]+(?:-[a-z0-9]+)+)$/.test(f.source) && f.unitGrams > 0, f.name);
    assert.ok(f.note.length > 10, `${f.name}: a note says which portion its weight is, or what is missing`);
  }
});

// ---- the foods it makes

test('values come from the USDA food, and the name, the unit and its weight from the list', () => {
  const [rice, egg] = templateCandidates(foods(RICE, EGG), LIST);
  assert.deepEqual(rice, { source: 'usda-fdc:1', name: 'White rice (raw)', aliases: ['Rice, white, raw'], category: 'Grains', diet_tag: 'veg', calories: 365, protein: 7.1, carbs: 80, fats: 0.7,
    portions: [], flags: [], verified: true, core: true });
  assert.deepEqual([egg.portions, egg.diet_tag, egg.calories], [[{ label: 'piece', plural: 'pieces', base_amount: 50 }], 'egg', 143]);
  assert.equal(egg.verified, true, 'its new name says that it is raw, which is all that was missing');
});

test('milk is counted in ml, so its values are for 100 ml', () => {
  const [milk] = templateCandidates(foods(MILK), LIST);
  assert.deepEqual([milk.serving_unit, milk.calories, milk.protein, milk.carbs, milk.fats, milk.portions], ['ml', 43, 3.5, 5.2, 1, []]);
  assert.match(importSql([milk])[0], /select 'Low fat milk', 100, 'ml', 43, 3\.5, 5\.2, 1, true, 'veg'/);
});

test('a food without a source stops the SQL and is named', () => {
  const empty = (row: string[]) => row.map((v, i) => (i === 2 ? '' : v));
  assert.throws(() => makeTemplateSql(foods(RICE, empty(WHEY), empty(MILK)), LIST, []), /Whey protein powder.*Low fat milk/s);
  assert.throws(() => templateCandidates(foods(RICE), []), /White rice \(raw\).*usda-fdc:1.*candidates\.csv/s);
});

test('a label source is accepted, and any other word is not', () => {
  const [whey] = templateCandidates(foods(WHEY), LIST);
  assert.deepEqual([whey.source, whey.calories, whey.protein, whey.carbs, whey.fats, whey.verified, whey.aliases], ['label:acme-whey', 400, 80, 10, 5, true, []]);
  assert.match(importSql([whey])[0], /'label:acme-whey'/);
  for (const source of ['label:', 'label:acme', 'label:Acme-Whey', "label:acme-whey'", 'labels:acme-whey', 'pack:acme-whey', 'whey']) {
    assert.throws(() => importSql(templateCandidates(foods(WHEY.map((v, i) => (i === 2 ? source : v))), LIST)), /not one of our sources/, source);
  }
});

test('a label with a missing or odd number: refused, or not marked as checked', () => {
  const kcal = (value: string) => foods(WHEY.map((v, i) => (i === 7 ? value : v)));
  assert.throws(() => templateCandidates(kcal(''), LIST), /Whey protein powder.*kcal/s);
  assert.throws(() => templateCandidates(kcal('4OO'), LIST), /Whey protein powder.*kcal/s);
  assert.equal(templateCandidates(kcal('900'), LIST)[0].verified, false, '405 kcal of protein, carbs and fat is not 900');
});

// ---- the SQL

const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const old = (n: number, name: string, more: Record<string, string> = {}) => ({ id: uuid(n), name, serving_size: '100', serving_unit: 'g', calories: '350', ...more });

test('only the old foods that one of these foods replaces are hidden', () => {
  const rows = [old(1, 'Rice'), old(2, 'Rice cooked'), old(3, 'Rice Flakes'), old(4, 'Eggs Fried'), old(5, 'Whole Egg'), old(6, 'Rice', { coach_id: uuid(9) }), old(7, 'Rice', { source: 'usda-fdc:77' })];
  const { toHide, files } = makeTemplateSql(foods(RICE, EGG), LIST, rows);
  assert.deepEqual(toHide.map((m) => [m.oldName, m.match?.name]), [['Rice', 'White rice (raw)'], ['Whole Egg', 'Whole egg (raw)']]);
  assert.deepEqual(Object.keys(files), ['import.sql', 'hide-old.sql', 'unhide-old.sql', 'check.sql']);
  for (const [name, flag] of [['hide-old.sql', 'true'], ['unhide-old.sql', 'false']]) {
    assert.match(files[name], new RegExp(`set hidden = ${flag}`));
    assert.deepEqual(files[name].match(/0000000\d(?=')/g), ['00000001', '00000005'], name);
  }
});

test('the way back shows again what was hidden here, also after a second run', () => {
  const first = makeTemplateSql(foods(RICE, EGG), LIST, [old(1, 'Rice'), old(5, 'Whole Egg', { hidden: 'true' })]);
  assert.deepEqual(first.files['unhide-old.sql'].match(/0000000\d(?=')/g), ['00000001'], 'what was hidden before stays hidden');
  const second = makeTemplateSql(foods(RICE, EGG), LIST, [old(1, 'Rice', { hidden: 'true' }), old(5, 'Whole Egg', { hidden: 'true' })], first.files['unhide-old.sql']);
  assert.deepEqual(second.files['unhide-old.sql'].match(/0000000\d(?=')/g), ['00000001']);
});

test('the check knows how many come from USDA and how many from a label', () => {
  const { files } = makeTemplateSql(foods(RICE, WHEY), LIST, [old(1, 'Rice'), old(2, '5 star', { hidden: 't' })]);
  assert.match(files['check.sql'], /'New foods', \(select count\(\*\) from ours where source not like 'label:%'\), 1\n/);
  assert.match(files['check.sql'], /'Foods from a product label', \(select count\(\*\) from ours where source like 'label:%'\), 1\n/);
  assert.match(files['check.sql'], /and hidden\), 2\n/);
});
