import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFood, guessDietTag } from '../client/src/lib/nutrition/food-checks';
import { parseCsv, toCsv, parseCsvObjects } from './food-list/csv';
import { parsePortions } from './food-list/portions';
import { templateFoodNames, normalizeFoodName } from './food-list/template-names';
import { buildReviewSql } from './food-list/review-sql';

const base = { serving_size: 100, serving_unit: 'g' };

test('flags calorie mismatch and impossible macros', () => {
  assert.deepEqual(checkFood({ name: 'Besan', serving_size: 100, serving_unit: 'g', calories: 532, protein: 532, carbs: 58, fats: 7 }),
    ['calorie_mismatch', 'impossible_macros']);
  assert.deepEqual(checkFood({ name: 'Low Fat Paneer', serving_size: 100, serving_unit: 'g', calories: 170, protein: 21, carbs: 4.5, fats: 8 }), []);
});
test('low-calorie foods use the absolute 40 kcal rule', () => {
  assert.deepEqual(checkFood({ name: 'Water', ...base, calories: 0, protein: 0, carbs: 0, fats: 0 }), []);
  assert.deepEqual(checkFood({ name: 'Odd', ...base, calories: 10, protein: 5, carbs: 5, fats: 0 }), []);
  assert.deepEqual(checkFood({ name: 'Odd', ...base, calories: 10, protein: 8, carbs: 8, fats: 0 }), ['calorie_mismatch']);
});
test('missing values skip the other numeric checks', () => {
  assert.deepEqual(checkFood({ name: 'X', ...base, calories: 100, protein: null, carbs: 500, fats: 5 }), ['missing_values']);
  assert.deepEqual(checkFood({ name: 'X', serving_size: 0, serving_unit: 'g', calories: 100, protein: 1, carbs: 1, fats: 1 }), ['missing_values']);
  assert.deepEqual(checkFood({ name: 'X', serving_size: 100, serving_unit: 'g', calories: Number.NaN, protein: 1, carbs: 1, fats: 1 }), ['missing_values']);
});
test('impossible macros only applies to 100 g / 100 ml bases', () => {
  const row = { name: 'Protein bar', serving_size: 1, serving_unit: 'pcs', calories: 500, protein: 40, carbs: 40, fats: 20 };
  assert.deepEqual(checkFood(row), []);
  assert.deepEqual(checkFood({ ...row, serving_size: 100, serving_unit: 'ML', calories: 400, protein: 40, carbs: 40, fats: 40 }), ['calorie_mismatch', 'impossible_macros']);
});
test('duplicate_name only when all rows are given, and comes last', () => {
  const a = { name: ' Rice ', ...base, calories: 130, protein: 2.7, carbs: 28, fats: 0.3 };
  const b = { ...a, name: 'rice' };
  assert.deepEqual(checkFood(a), []);
  assert.deepEqual(checkFood(a, [a, b]), ['duplicate_name']);
  assert.deepEqual(checkFood({ ...a, calories: 900 }, [a, b]), ['calorie_mismatch', 'duplicate_name']);
  assert.deepEqual(checkFood(a, [a, { ...b, name: 'Brown rice' }]), []);
});
test('guesses diet tags', () => {
  assert.equal(guessDietTag('Chicken Breast (Raw)'), 'non_veg');
  assert.equal(guessDietTag('Egg Whites'), 'egg');
  assert.equal(guessDietTag('Low Fat Paneer'), null);
  assert.equal(guessDietTag('Eggplant (Brinjal)'), null);
  assert.equal(guessDietTag('Egg chicken roll'), 'non_veg');
  assert.equal(guessDietTag('Boiled eggs'), 'egg');
  assert.equal(guessDietTag('Tiger Prawns'), 'non_veg');
});

test('csv reads quotes, commas, newlines and writes them back', () => {
  const text = 'a,b,c\r\n1,"x, y","say ""hi"""\r\n2,"line1\nline2",\r\n';
  const rows = parseCsv(text);
  assert.deepEqual(rows, [['a', 'b', 'c'], ['1', 'x, y', 'say "hi"'], ['2', 'line1\nline2', '']]);
  assert.deepEqual(parseCsv(toCsv(rows)), rows);
  assert.deepEqual(parseCsvObjects('id,name\n1,Rice\n'), [{ id: '1', name: 'Rice' }]);
  assert.deepEqual(parseCsv('a,b'), [['a', 'b']]);
  assert.throws(() => parseCsv('a,"b'));
});

test('parsePortions reads label=base:step entries', () => {
  assert.deepEqual(parsePortions('egg/eggs=50:1; katori=150'), [
    { label: 'egg', plural: 'eggs', base_amount: 50, step: 1 },
    { label: 'katori', base_amount: 150 },
  ]);
  assert.deepEqual(parsePortions('  '), []);
  for (const bad of ['katori', 'katori=', 'katori=abc', 'katori=0', 'katori=-5', 'katori=10:0', '=10', 'a=1;;b', 'a=1:2:3'])
    assert.throws(() => parsePortions(bad), undefined, bad);
});

test('template food names come from meal template content', () => {
  const sql = `INSERT INTO meal_templates (name, content) VALUES ('x', '{"breakfast":{"name":"Wheat Bread (2 pcs), Low fat paneer (100g), Vegetables","calories":1},"snacks":[{"id":"s","name":"Whey Protein (1 Scoop), Almond (10 pcs)"}]}');`;
  assert.deepEqual([...templateFoodNames(sql)].sort(), ['almond', 'low fat paneer', 'vegetable', 'wheat bread', 'whey protein']);
  assert.equal(normalizeFoodName(' Almonds '), normalizeFoodName('almond'));
});

const U = '11111111-1111-4111-8111-111111111111';
const V = '22222222-2222-4222-8222-222222222222';
const row = (o: Record<string, string>) => ({ id: U, keep: '', verified: '', diet_tag: '', aliases: '', portions: '', source: '', ...o });

test('review sql: updates, escaping, hidden, never delete', () => {
  const { sql, errors } = buildReviewSql([
    row({ keep: 'yes', verified: 'yes', diet_tag: 'veg', aliases: "o'neil; b", portions: 'egg/eggs=50:1', source: 'IFCT 2017' }),
    row({ id: V, keep: 'no' }),
    row({ keep: `merge into ${V}` }),
    row({ id: '33333333-3333-4333-8333-333333333333' }),
  ]);
  assert.deepEqual(errors, []);
  assert.match(sql, /^begin;/m);
  assert.match(sql, /commit;\s*$/);
  assert.ok(!/delete/i.test(sql));
  assert.match(sql, /aliases = array\['o''neil','b'\]::text\[\]/);
  assert.match(sql, /portions = '\[\{"label":"egg","plural":"eggs","base_amount":50,"step":1\}\]'::jsonb/);
  assert.match(sql, /verified = true/);
  assert.match(sql, new RegExp(`hidden = true where id = '${V}'`));
  assert.equal((sql.match(/update public\.food_items/g) ?? []).length, 3);
});
test('review sql: reports every invalid row', () => {
  const { errors } = buildReviewSql([
    row({ diet_tag: 'meat' }), row({ id: 'nope', keep: 'yes' }), row({ verified: 'maybe' }), row({ keep: 'merge into zzz' }), row({ portions: 'a=0' }), row({ keep: 'yes' }),
  ]);
  assert.equal(errors.length, 5);
  assert.match(errors[0], /^row 1: /);
  assert.match(errors[4], /^row 5: /);
});
