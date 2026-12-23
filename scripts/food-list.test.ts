import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFood, guessDietTag } from '../client/src/lib/nutrition/food-checks';
import { parseCsv, toCsv, parseCsvObjects } from './food-list/csv';
import { parsePortions } from './food-list/portions';
import { templateFoodNames, normalizeFoodName } from './food-list/template-names';
import { buildReviewSql, readSheet } from './food-list/review-sql';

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
  for (const plant of ['Nuts, coconut meat, raw', 'Nuts, coconut milk, canned (liquid expressed from grated meat and water)', 'Mushroom, king oyster', 'Mushrooms, oyster, raw', 'Oyster mushroom stir fry', 'Meat extender', 'Chicken, meatless, breaded, fried']) {
    assert.equal(guessDietTag(plant), null, plant);
  }
  for (const meat of ['Bacon bits, meatless or meat', 'Oysters, raw', 'Oyster and mushroom soup', 'Coconut chicken', 'Coconut and meat curry', 'Meatless pasta or chicken']) {
    assert.equal(guessDietTag(meat), 'non_veg', meat);
  }
  assert.equal(guessDietTag('Egg roll, meatless'), 'egg');
  for (const meat of ['Lard', 'Animal fat or drippings', 'Fat, goose', 'Gravy, poultry', 'Sushi roll, eel', 'Steak teriyaki', 'Macaroni or noodles with cheese and frankfurters or hot dogs', 'Halibut, raw', 'Seafood dip', 'Caviar',
    'Mollusks, snail, raw', 'Mollusks, cuttlefish, raw', 'Gelatin dessert', 'Worcestershire sauce', 'Liver pate']) assert.equal(guessDietTag(meat), 'non_veg', meat);
  for (const plant of ['Roll, white, hot dog bun', 'Hot dog, vegetarian', 'Vegetarian stroganoff with steak strips', 'Steak sauce', 'Kidney beans', 'Cookie, animal']) assert.equal(guessDietTag(plant), null, plant);
  for (const egg of ['Eggnog', 'Cheese quiche, meatless', 'Lime souffle', 'Meringues']) assert.equal(guessDietTag(egg), 'egg', egg);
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
    row({ id: '55555555-5555-4555-8555-555555555555', keep: `merge into ${V}` }),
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
    row({ diet_tag: 'meat' }), row({ id: 'nope', keep: 'yes' }), row({ id: V, verified: 'maybe' }), row({ id: '33333333-3333-4333-8333-333333333333', keep: 'merge into zzz' }), row({ id: '44444444-4444-4444-8444-444444444444', portions: 'a=0' }), row({ id: '55555555-5555-4555-8555-555555555555', keep: 'yes' }),
  ]);
  assert.equal(errors.length, 5);
  assert.match(errors[0], /^row 1: /);
  assert.match(errors[4], /^row 5: /);
});

test('hardening: negatives are impossible_macros on any base', () => {
  assert.deepEqual(checkFood({ name: 'X', serving_size: 1, serving_unit: 'pcs', calories: 50, protein: -1, carbs: 10, fats: 1 }), ['impossible_macros']);
  assert.deepEqual(checkFood({ name: 'X', ...base, calories: -5, protein: 0, carbs: 0, fats: 0 }), ['impossible_macros']);
  assert.deepEqual(checkFood({ name: 'X', serving_size: -100, serving_unit: 'g', calories: 100, protein: 1, carbs: 1, fats: 1 }), ['impossible_macros', 'missing_values']);
});
test('hardening: gram and ml unit spellings count as the 100 base', () => {
  for (const u of ['gm', 'GMS', ' gram ', 'Grams', 'mls'])
    assert.deepEqual(checkFood({ name: 'X', serving_size: 100, serving_unit: u, calories: 400, protein: 40, carbs: 40, fats: 40 }), ['calorie_mismatch', 'impossible_macros'], u);
});
test('hardening: duplicate ids and unknown merge targets', () => {
  const dup = buildReviewSql([row({ keep: 'yes' }), row({ keep: 'no' })]);
  assert.deepEqual(dup.errors, [`row 2: duplicate id ${U} (also row 1)`]);
  const w = buildReviewSql([row({ keep: `merge into ${V}` })]);
  assert.deepEqual(w.errors, []);
  assert.equal(w.warnings.length, 1);
  assert.match(w.warnings[0], /row 1: merge target .* not in the sheet/);
  assert.deepEqual(buildReviewSql([row({ keep: `merge into ${V}` }), row({ id: V })]).warnings, []);
});
test('hardening: non-empty cell with no usable value is an error', () => {
  assert.deepEqual(buildReviewSql([row({ aliases: ' ; ' })]).errors, ['row 1: aliases has no usable value']);
  assert.deepEqual(buildReviewSql([row({ portions: ' ; ' })]).errors.length, 1);
  assert.deepEqual(buildReviewSql([row({ source: '  ' })]).errors, []);
});
test('hardening: template names ignore commas inside parentheses', () => {
  assert.deepEqual([...templateFoodNames('{"name":"Dal (1 katori, cooked), Rice (1 katori)"}')].sort(), ['dal', 'rice']);
});

// ---------------------------------------------------------------- numbers corrected in the sheet
const exported = (o: Record<string, string> = {}) => ({ id: U, name: 'Full Fat Paneer', serving_size: '100.00', serving_unit: 'g', calories: '375', protein: '14.00', carbs: '3.00', fats: '23.00', ...o });
const sheetRow = (o: Record<string, string> = {}) => row({ ...exported(), flags: 'calorie_mismatch', suggested_diet_tag: '', notes: '', ...o });

test('review sql: a number corrected in the sheet is corrected in the list, only if nobody changed it since the export', () => {
  const { sql, errors, warnings } = buildReviewSql([sheetRow({ calories: '275', protein: '14', carbs: '3', fats: '23.0' })], 2, [exported()]);
  assert.deepEqual([errors, warnings], [[], []]);
  assert.match(sql, new RegExp(`^update public\\.food_items set calories = 275 where id = '${U}';$`, 'm'));   // 14 is 14.00, so only the calories
  assert.ok(sql.includes(`('${U}'::uuid, 'Full Fat Paneer', 375, 14.00, 3.00, 23.00)`));
  assert.ok(sql.indexOf('raise exception') < sql.indexOf('update public.food_items'));
  const both = buildReviewSql([sheetRow({ fats: '32.5', verified: 'yes' })], 2, [exported()]);
  assert.match(both.sql, /set fats = 32\.5, verified = true where/);
});
test('review sql: without a corrected number nothing is compared, and an untouched sheet changes nothing', () => {
  for (const o of [{}, { keep: 'yes' }]) {
    const { sql, errors, warnings } = buildReviewSql([sheetRow(o)], 2, [exported()]);
    assert.deepEqual([errors, warnings, sql.includes('raise exception'), sql.includes('update public')], [[], [], false, 'keep' in o]);
  }
});
test('review sql: a number that can’t be used is an error, never left out', () => {
  for (const [o, said] of [
    [{ calories: '275 kcal' }, 'row 2: calories "275 kcal" is not a number'], [{ calories: '' }, 'row 2: calories is empty'], [{ protein: '14,5' }, 'row 2: protein "14,5" is not a number'],
    [{ calories: '274.5' }, 'row 2: calories "274.5" must be a whole number'], [{ fats: '-2' }, 'row 2: fats "-2" is below zero'],
    [{ serving_size: '50' }, 'row 2: serving_size was changed from "100.00" to "50": the numbers must be for the amount in the list'], [{ serving_unit: 'pcs' }, 'row 2: serving_unit was changed from "g" to "pcs": the numbers must be for the amount in the list'],
  ] as const) assert.deepEqual(buildReviewSql([sheetRow(o)], 2, [exported()]).errors, [said]);
});
test('review sql: what it can’t do, or what still looks wrong, is said', () => {
  const warned = (o: Record<string, string>, live = [exported()]) => buildReviewSql([sheetRow(o)], 2, live).warnings;
  assert.deepEqual(warned({ name: 'Paneer, full fat' }), ['row 2: the name was changed from "Full Fat Paneer" to "Paneer, full fat": names are not changed here']);
  assert.deepEqual(warned({ calories: '300' }), []);
  assert.deepEqual(warned({ calories: '27' }), ['row 2: Full Fat Paneer still looks wrong with the new numbers (calorie_mismatch)']);
  assert.deepEqual(warned({ verified: 'yes' }, []), [`row 2: ${U} is not in the export`]);
});
const others = (n: number, o: (i: number) => Record<string, string> = () => ({})) => Array.from({ length: n }, (_, i) => exported({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Food ${i}`, calories: '275', ...o(i) }));
const asSheet = (rows: Record<string, string>[], o: (i: number) => Record<string, string> = () => ({})) => rows.map((r, i) => sheetRow({ ...r, flags: '', ...o(i) }));

test('review sql: everything it changes is listed', () => {
  const { changes } = buildReviewSql([sheetRow({ calories: '275', keep: 'yes' }), ...asSheet(others(2), (i) => (i === 1 ? { keep: 'no' } : {}))], 2, [exported(), ...others(2)]);
  assert.deepEqual(changes, ['Full Fat Paneer: calories 375 → 275; hidden = false', 'Food 1: hidden = true']);
});
test('review sql: a number that is only shown with fewer decimals is no correction, and is said', () => {
  const live = [exported({ name: 'Almonds', serving_size: '1.00', serving_unit: 'pcs', calories: '7', protein: '0.26', carbs: '0.25', fats: '0.55' })];
  const sheet = (o: Record<string, string>) => buildReviewSql([sheetRow({ ...live[0], flags: '', ...o })], 2, live);
  for (const o of [{ serving_size: '1', protein: '0', carbs: '0', fats: '1' }, { protein: '0.3', carbs: '0.3', fats: '0.6' }]) {
    const { errors, changes, warnings } = sheet(o);
    assert.deepEqual([errors, changes, warnings.length], [[], [], 1]);
    assert.match(warnings[0], /^1 food has numbers that are only rounded.*left as they are.*Almonds \(protein 0\.26, not 0/);
  }
  // Next to a real correction only that one is made.
  assert.deepEqual(sheet({ calories: '6', protein: '0.3' }).changes, ['Almonds: calories 7 → 6']);
  assert.deepEqual(sheet({ protein: '0.4' }).changes, ['Almonds: protein 0.26 → 0.4']);
});
test('review sql: numbers that moved to another food are stopped', () => {
  const live = others(150, (i) => ({ calories: String(200 + i) }));
  const sorted = buildReviewSql(asSheet(live, (i) => ({ calories: String(349 - i) })), 2, live);
  assert.match(sorted.errors.join('\n'), /^150 foods get other numbers\. .*sorted.*--many/);
  assert.deepEqual(buildReviewSql(asSheet(live, (i) => ({ calories: String(349 - i) })), 2, live, { many: true }).errors, []);
  assert.deepEqual(buildReviewSql(asSheet(live, (i) => (i < 100 ? { calories: '900' } : {})), 2, live).errors, []);
  assert.deepEqual(buildReviewSql([sheetRow({ name: 'Almonds', calories: '579' })], 2, [exported()]).errors, ['row 2: this was "Full Fat Paneer" and is "Almonds" with other numbers now: was only part of the sheet sorted?']);
});
test('review sql: what the owner wrote where it isn’t read is said', () => {
  const said = (o: Record<string, string>) => buildReviewSql([sheetRow(o)], 2, [exported()]).warnings;
  assert.deepEqual(said({ notes: '275 is right, please correct' }), ['row 2: Full Fat Paneer has “275 is right, please correct” under notes. That is not read here']);
  assert.deepEqual(said({ flags: 'calorie_mismatch 275!' }), ['row 2: Full Fat Paneer has “calorie_mismatch 275!” under flags. That is not read here']);
  assert.deepEqual(said({ suggested_diet_tag: 'veg' }), ['row 2: Full Fat Paneer has “veg” under suggested_diet_tag. That is not read here']);
  assert.deepEqual(said({ 'column 18': 'check' }), ['row 2: Full Fat Paneer has “check” under column 18. That is not read here']);
});
test('review sql: rows, columns or letters that got lost are noticed', () => {
  const live = [exported(), ...others(2)];
  assert.deepEqual(buildReviewSql([sheetRow()], 2, live).warnings, ['2 foods of the export are not in the sheet, and stay as they are: Food 0, Food 1']);
  const { keep: _, ...noKeep } = sheetRow();
  assert.deepEqual(buildReviewSql([{ ...noKeep, Keep: 'no' }], 2, [exported()]).errors, ['the sheet has no column “keep”. Its first line has to be the headings, as they were, with commas between them']);
  assert.equal(buildReviewSql([{ 'id;name;keep': `${U};x;no` }], 2, live).errors.length, 1);
  assert.match(buildReviewSql(asSheet(others(2)), 2, [exported()]).errors.join(), /none of the foods in the sheet is in the export/);
  assert.match(buildReviewSql([], 2, live).errors.join(), /no column “id”/);
  for (const o of [{ aliases: 'Cr\ufffdme' }, { source: '????' }]) assert.match(buildReviewSql([sheetRow(o)], 2, [exported()]).errors.join(), /row 2: (aliases|source) “.*” has letters that were lost.*UTF-8/);
});
test('review sheet: cells without a heading are kept, under the number of their column', () => {
  assert.deepEqual(readSheet('id,notes,\r\n1,,b\r\n2,,,d\r\n'), [{ id: '1', notes: '', 'column 3': 'b' }, { id: '2', notes: '', 'column 3': '', 'column 4': 'd' }]);
});
