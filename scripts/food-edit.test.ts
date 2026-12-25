import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEdit, editForm, emptyUnit, unitMode, type EditResult, type FoodEditForm } from '../client/src/lib/nutrition/food-edit';
import { checkList, flagWords } from '../client/src/lib/nutrition/food-page';
import { foodFromRow } from '../client/src/lib/nutrition/food-row';
import type { Food } from '../client/src/lib/nutrition/types';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'f1', name: 'Poha', serving_size: 100, serving_unit: 'g', calories: 130, protein: 2.56, carbs: 25, fats: 2.14, verified: true,
  diet_tag: 'veg', aliases: ['pohe'], portions: [{ label: 'katori', plural: 'katoris', base_amount: 150, grams: 150, step: 0.25 }],
  coach_id: 'me', hidden: false, source: 'indb:A1', ...over,
});
const food = (over: Record<string, unknown> = {}) => foodFromRow(row(over));
const built = (f: Food, change: Partial<FoodEditForm> = {}, admin = false, others: Food[] = []) =>
  buildEdit(f, { ...editForm(f), ...change }, { admin, list: checkList([f, ...others]) });
const patch = (r: EditResult) => { assert.ok(r.ok, JSON.stringify(!r.ok && r.errors)); return r.patch; };

test('the form is filled from the row, and saving it untouched changes nothing', () => {
  const f = food();
  assert.deepEqual(editForm(f), {
    name: 'Poha', basis: '100g', calories: '130', protein: '2.56', carbs: '25', fats: '2.14', diet: 'veg', unitLabel: 'katori', unitGrams: '150', size: '',
    units: [{ label: 'katori', plural: 'katoris', amount: '150', grams: '150', step: '0.25', from: 0 }],
  });
  for (const admin of [false, true]) assert.deepEqual(patch(built(f, {}, admin)), {});
  assert.deepEqual(patch(built(food({ serving_size: 30, serving_unit: 'pcs', portions: [] }))), {});
  assert.deepEqual(patch(built(food({ calories: null, diet_tag: null, serving_size: null }))), {});
});

test('only the columns that changed are sent; calories whole, the others to the column’s two decimals', () => {
  assert.deepEqual(patch(built(food(), { protein: '3.45', carbs: '25.256', calories: '140.6' }, true)), { calories: 141, protein: 3.45, carbs: 25.26 });
  assert.deepEqual(patch(built(food({ verified: false }), { name: '  Poha, cooked ' }, true)), { name: 'Poha, cooked' });
  assert.deepEqual(patch(built(food(), { diet: 'vegan' }, true)), { diet_tag: 'vegan' });
});

test('a coach’s change is always sent as unverified', () => {
  assert.deepEqual(patch(built(food(), { fats: '2.5' })), { fats: 2.5, verified: false });
  assert.deepEqual(patch(built(food({ verified: false }), { fats: '2.5' })), { fats: 2.5, verified: false });
});

test('an admin’s change keeps a verified food verified only while it passes the check, and says why not', () => {
  const kept = built(food(), { fats: '2.5' }, true);
  assert.ok(kept.ok && kept.unverified === null);
  const failing = built(food(), { calories: '300' }, true);
  assert.deepEqual(patch(failing), { calories: 300, verified: false });
  assert.ok(failing.ok && failing.unverified === 'The protein, carbs and fat add up to about 130 kcal, not 300.');
  const taken = built(food(), { name: 'Upma' }, true, [food({ id: 'f2', name: 'upma', coach_id: null })]);
  assert.deepEqual(patch(taken), { name: 'Upma', verified: false });
  assert.ok(taken.ok && taken.unverified === 'Another food has the same name.');
  // Its own name, saved in another case, is not another food.
  assert.deepEqual(patch(built(food({ coach_id: null }), { name: 'POHA' }, true)), { name: 'POHA' });
});

test('a mismatch is a warning; more than 100 g in 100 g is refused, as when adding', () => {
  const warned = built(food(), { calories: '300' });
  assert.ok(warned.ok);
  assert.deepEqual(flagWords(warned.next), ['The protein, carbs and fat add up to about 130 kcal, not 300.']);
  const refused = built(food(), { carbs: '99' });
  assert.ok(!refused.ok && refused.errors.protein === "Protein, carbs and fat can't add up to more than 100 g in 100 g.");
});

test('what is changed is checked; what is left alone stays, a missing number too', () => {
  const gap = food({ calories: null, fats: null });
  assert.equal(editForm(gap).calories, '');
  assert.deepEqual(patch(built(gap, { name: 'Poha 2' })), { name: 'Poha 2', verified: false });
  assert.deepEqual(patch(built(gap, { calories: '130' })), { calories: 130, verified: false });
  const bad = built(food(), { calories: '', protein: '-1', name: ' ' });
  assert.ok(!bad.ok && bad.errors.calories === 'Enter a number, 0 or more.' && bad.errors.protein === 'Enter a number, 0 or more.' && bad.errors.name === 'Enter a name.');
});

test('a food without a size for its numbers gets one only when it is entered', () => {
  const f = food({ serving_size: null });
  assert.deepEqual(patch(built(f, { size: '100' })), { serving_size: 100, verified: false });
  const bad = built(f, { size: '0' });
  assert.ok(!bad.ok && bad.errors.size === 'Enter an amount above 0.');
});

test('the base of another food stays: 30 g is not turned into 100 g', () => {
  assert.deepEqual(patch(built(food({ serving_size: 30, portions: [] }), { calories: '39' })), { calories: 39, verified: false });
});

test('a coach’s one unit: a new name drops the old plural, a new weight moves the amount with it', () => {
  assert.equal(unitMode(food(), false), 'one');
  assert.deepEqual(patch(built(food(), { unitLabel: 'bowl' })).portions, [{ label: 'bowl', base_amount: 150, grams: 150, step: 0.25 }]);
  assert.deepEqual(patch(built(food(), { unitGrams: '180' })).portions, [{ label: 'katori', plural: 'katoris', base_amount: 180, grams: 180, step: 0.25 }]);
  assert.deepEqual(patch(built(food(), { unitLabel: '', unitGrams: '' })).portions, []);
  const piece = food({ serving_size: 1, serving_unit: 'pcs', portions: [{ label: 'idli', base_amount: 1 }] });
  assert.equal(editForm(piece).unitGrams, '');
  assert.deepEqual(patch(built(piece, { unitGrams: '40' })).portions, [{ label: 'idli', base_amount: 1, grams: 40 }]);
  assert.deepEqual(patch(built(food({ portions: [] }), { unitLabel: 'cup', unitGrams: '200' })).portions, [{ label: 'cup', base_amount: 200, grams: 200 }]);
  const half = built(food(), { unitGrams: '' });
  assert.ok(!half.ok && half.errors.unitGrams === 'Enter the weight in grams.');
  const grams = built(food(), { unitLabel: 'g' });
  assert.ok(!grams.ok && grams.errors.unitLabel === 'Grams are already there. Name a household unit.');
});

test('a coach keeps several units as they are', () => {
  const two = food({ portions: [{ label: 'katori', base_amount: 150 }, { label: 'cup', base_amount: 200 }] });
  assert.equal(unitMode(two, false), 'kept');
  assert.equal(unitMode(two, true), 'rows');
  assert.equal('portions' in patch(built(two, { calories: '131' })), false);
});

test('the admin’s units: add, change, remove; untouched ones keep what the form doesn’t show', () => {
  const f = food();
  const [katori] = editForm(f).units;
  const roti = { ...emptyUnit(), label: 'roti', plural: 'rotis', amount: '30', grams: '30', step: '1' };
  assert.deepEqual(patch(built(f, { units: [katori, roti] }, true)), {
    portions: [
      { label: 'katori', plural: 'katoris', base_amount: 150, grams: 150, step: 0.25 },
      { label: 'roti', plural: 'rotis', base_amount: 30, grams: 30, step: 1 },
    ],
  });
  assert.deepEqual(patch(built(f, { units: [] }, true)), { portions: [] });
  assert.deepEqual(patch(built(f, { units: [{ ...katori, plural: '', step: '' }] }, true)).portions, [{ label: 'katori', base_amount: 150, grams: 150 }]);
});

test('the units editor checks in words', () => {
  const u = (label: string, amount = '10', over = {}) => ({ ...emptyUnit(), label, amount, ...over });
  const r = built(food(), { units: [u(''), u('cup', '0'), u('Cup'), u('g'), u('spoon', '5', { step: '-1' })] }, true);
  assert.ok(!r.ok);
  assert.deepEqual(r.errors, {
    'units.0.label': 'Name the unit, for example katori.',
    'units.1.amount': 'Enter an amount above 0.',
    'units.2.label': 'Another unit has this name.',
    'units.3.label': 'Grams are already there. Name a household unit.',
    'units.4.step': 'Enter a step above 0, or leave it empty.',
  });
  const piece = built(food({ serving_size: 1, serving_unit: 'pcs', portions: [] }), { units: [u('pcs', '1'), u('spoon', '1', { grams: 'x' })] }, true);
  assert.ok(!piece.ok);
  assert.deepEqual(piece.errors, {
    'units.0.label': '“pcs” is already there. Name a household unit.',
    'units.1.grams': 'Enter the weight in grams, or leave it empty.',
  });
});

test('two units can’t get the same name, whichever of the two was renamed', () => {
  const f = food({ portions: [{ label: 'cup', base_amount: 200, grams: 200 }, { label: 'katori', base_amount: 150, grams: 150 }] });
  const [cup, katori] = editForm(f).units;
  const first = built(f, { units: [{ ...cup, label: 'Katori' }, katori] }, true);
  assert.ok(!first.ok);
  assert.deepEqual(first.errors, { 'units.0.label': 'Another unit has this name.' });
  const second = built(f, { units: [cup, { ...katori, label: 'cup' }] }, true);
  assert.ok(!second.ok);
  assert.deepEqual(second.errors, { 'units.1.label': 'Another unit has this name.' });
});

test('“g” and “ml” as a unit are refused in words that are true for the food', () => {
  const said = (serving_unit: string, label: string) => {
    const r = built(food({ serving_unit, serving_size: serving_unit === 'pcs' ? 1 : 100, portions: [] }), { units: [{ ...emptyUnit(), label, amount: '5' }] }, true);
    assert.ok(!r.ok);
    return r.errors['units.0.label'];
  };
  assert.equal(said('g', 'g'), 'Grams are already there. Name a household unit.');
  assert.equal(said('g', 'ml'), 'This food is measured in grams, not ml. Name a household unit.');
  assert.equal(said('ml', 'ml'), 'ml is already there. Name a household unit.');
  assert.equal(said('ml', 'G'), 'This food is measured in ml, not grams. Name a household unit.');
  assert.equal(said('pcs', 'g'), 'This food is counted in pieces, not grams. Name a household unit.');
  assert.equal(said('scoop', 'ml'), 'This food is counted in scoops, not ml. Name a household unit.');
});

test('in grams a unit’s weight is its amount once the amount changes; a unit nobody touched keeps what it has', () => {
  const f = food({ portions: [{ label: 'katori', base_amount: 150, grams: 180 }] });
  const [katori] = editForm(f).units;
  assert.deepEqual(patch(built(f, { units: [{ ...katori, amount: '200' }] }, true)).portions, [{ label: 'katori', base_amount: 200, grams: 200 }]);
  assert.deepEqual(patch(built(f, { units: [katori, { ...emptyUnit(), label: 'cup', amount: '30' }] }, true)).portions, [
    { label: 'katori', base_amount: 150, grams: 180 }, { label: 'cup', base_amount: 30, grams: 30 },
  ]);
  // A weight left in the form by hand can't disagree either: it isn't offered for grams.
  assert.deepEqual(patch(built(f, { units: [{ ...katori, grams: '999', amount: '160' }] }, true)).portions, [{ label: 'katori', base_amount: 160, grams: 160 }]);
});

test('in ml no weight is offered: a new amount drops the old one', () => {
  const f = food({ serving_unit: 'ml', portions: [{ label: 'glass', base_amount: 200, grams: 206 }] });
  const [glass] = editForm(f).units;
  assert.deepEqual(patch(built(f, { units: [{ ...glass, amount: '250' }] }, true)).portions, [{ label: 'glass', base_amount: 250 }]);
  assert.deepEqual(patch(built(f, { units: [{ ...glass, label: 'tumbler' }] }, true)).portions, [{ label: 'tumbler', base_amount: 200, grams: 206 }]);
  assert.deepEqual(patch(built(f, { units: [glass, { ...emptyUnit(), label: 'cup', amount: '150' }] }, true)).portions?.[1], { label: 'cup', base_amount: 150 });
  // The same for a coach's one unit, also where the old weight only repeated the ml.
  const own = food({ serving_unit: 'ml', portions: [{ label: 'glass', base_amount: 200, grams: 200 }] });
  assert.deepEqual(patch(built(own, { unitGrams: '250' })).portions, [{ label: 'glass', base_amount: 250 }]);
});

test('an admin’s change to a failing food is sent as unverified, whatever it was when read', () => {
  const failing = food({ verified: false, calories: 900 });
  assert.deepEqual(patch(built(failing, { fats: '2.5' }, true)), { fats: 2.5, verified: false });
  const twin = built(food({ verified: false, coach_id: null }), { fats: '2.5' }, true, [food({ id: 'f2', coach_id: null })]);
  assert.deepEqual(patch(twin), { fats: 2.5, verified: false });
  assert.deepEqual(patch(built(food({ verified: false }), { fats: '2.5' }, true)), { fats: 2.5 });
});
