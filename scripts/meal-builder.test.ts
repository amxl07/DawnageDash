// Pure logic behind the meal plan builder screen (Task 11a): amounts, edits, target notes, usage, custom foods.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allFoods, ashaMeals, foods } from './fixtures/meal-plan-asha';
import { dayNutrients, itemNutrients, mealNutrients } from '../client/src/lib/nutrition/compute';
import { itemFromFood, itemUnitOptions, parseQuantity, refusedQuantity, stepQuantity, unitOptions } from '../client/src/lib/nutrition/units';
import { amountLabel, weightLabel } from '../client/src/lib/nutrition/describe';
import { refreshItem, replaceFood, scaleMeal, scalePlan } from '../client/src/lib/nutrition/scale';
import { customFromQuery, parseFoodQuery, searchFoods, startingAmount } from '../client/src/lib/nutrition/search';
import {
  formatAmount, formatKcal, legacyNumbers, macroLine, missingCalories, planStatus, proteinWarning, replaceSummary, scaleBlocked, scaleMiss, scalePreview, scaleSummary, shareOfDay, signedAmount, suggestProtein, targetNote,
} from '../client/src/lib/nutrition/summary';
import {
  addItem, changeItem, clearMeals, duplicateItem, mealTitle, removeItem, setTitle, toggleLock,
} from '../client/src/lib/nutrition/edit';
import { readCalories, readTargets } from '../client/src/lib/nutrition/targets';
import { readNumber } from '../client/src/lib/nutrition/numbers';
import { emptyRowKeys, nextRowKeys } from '../client/src/lib/nutrition/row-keys';
import { mostUsedFoods, usageCounts } from '../client/src/lib/nutrition/usage';
import { buildCustomFood, emptyCustomFood } from '../client/src/lib/nutrition/custom-food';
import { publishedState, toPointer, toSaveMeals } from '../client/src/lib/nutrition/plan-io';
import { samePlan } from '../client/src/lib/nutrition/draft';
import type { Food, Meal, MealItem, MealPlanDraft } from '../client/src/lib/nutrition/types';

const draft = (): MealPlanDraft => ({
  dietType: 'Eggetarian', targets: { calories: 1750, protein: 110, carbs: null, fats: null }, meals: ashaMeals(),
});
const clone = structuredClone;
const unit = (f: Food, id: string) => unitOptions(f).find((u) => u.id === id)!;
const item = (f: Food, id: string, qty: number) => itemFromFood(f, unit(f, id), qty);
const legacyMeal = (calories: number | null = 340): Meal => ({
  key: 'breakfast', title: '', items: [], legacy: { description: 'Toast (2 pcs)', calories, protein: 36, carbs: 33, fats: 8 },
});

// ---- amounts
test('parseQuantity reads numbers, commas and fractions, and refuses empty, zero, negative and absurd amounts', () => {
  assert.equal(parseQuantity('2'), 2);
  assert.equal(parseQuantity(' 1.5 '), 1.5);
  assert.equal(parseQuantity('1,5'), 1.5);
  assert.equal(parseQuantity('1/2'), 0.5);
  assert.equal(parseQuantity('0.333333'), 0.33);   // the screen and the phone show 2 decimals, so that is what is kept
  for (const bad of ['', ' ', '0', '0.001', '-2', 'abc', '1/0', '1e3', '.', '10000', 'NaN']) assert.equal(parseQuantity(bad), null, bad);
});
test('stepQuantity goes to the next multiple of the unit step and never below one step', () => {
  const g = (q: number) => item(foods.rice, 'g', q);
  assert.equal(stepQuantity(g(60), 1), 70);
  assert.equal(stepQuantity(g(62), 1), 70);
  assert.equal(stepQuantity(g(62), -1), 60);
  assert.equal(stepQuantity(g(50), -1), 45);
  assert.equal(stepQuantity(g(200), 1), 225);
  assert.equal(stepQuantity(g(5), -1), 5);
  assert.equal(stepQuantity(g(3), -1), 3);         // "less" never adds food
  assert.equal(stepQuantity(g(3), 1), 5);
  assert.equal(stepQuantity(item(foods.dal, 'katori', 1), 1), 1.5);
  assert.equal(stepQuantity(item(foods.dal, 'katori', 0.5), -1), 0.5);
  assert.equal(stepQuantity(item(foods.egg, 'egg', 2), 1), 3);
  assert.equal(stepQuantity({ ...item(foods.dal, 'katori', 0.3), unit_step: 0.1 }, 1), 0.4);   // no float noise
});
test('itemUnitOptions offers the food units, and keeps the item unit when the food no longer has it', () => {
  assert.deepEqual(itemUnitOptions(item(foods.dal, 'katori', 1), foods.dal).map((u) => u.id), ['g', 'katori', 'oz']);
  const renamed = { ...foods.dal, portions: [{ label: 'bowl', base_amount: 200, grams: 200 }] };
  assert.deepEqual(itemUnitOptions(item(foods.dal, 'katori', 1), renamed).map((u) => u.id), ['g', 'bowl', 'oz', 'katori']);
  // The food is no longer in the list: only what the item itself knows.
  assert.deepEqual(itemUnitOptions(item(foods.dal, 'katori', 1), undefined).map((u) => u.id), ['g', 'oz', 'katori']);
  assert.deepEqual(itemUnitOptions(item(foods.rice, 'g', 60), undefined).map((u) => u.id), ['g', 'oz']);
  // The portion now weighs something else: the item keeps its own weight.
  const heavier = { ...foods.dal, portions: [{ label: 'katori', base_amount: 180, grams: 180 }] };
  assert.equal(itemUnitOptions(item(foods.dal, 'katori', 1), heavier).find((u) => u.id === 'katori')!.base_amount, 150);
});
test('itemUnitOptions lists each unit name once, even when a portion repeats the base unit', () => {
  const slice: Food = { ...foods.bread, serving_size: 1, serving_unit: 'slice', portions: [{ label: 'slice', base_amount: 1 }, { label: 'loaf', base_amount: 20 }, { label: 'loaf', base_amount: 22 }] };
  assert.deepEqual(itemUnitOptions(itemFromFood(slice, unitOptions(slice)[0], 2), slice).map((u) => [u.id, u.base_amount]), [['slice', 1], ['loaf', 20]]);
});
test('itemUnitOptions never mixes the units of a food whose base unit changed', () => {
  const perPiece: Food = { ...foods.egg, serving_size: 1, serving_unit: 'pcs', calories: 72, portions: [] };
  const old = item(perPiece, 'pcs', 2);
  assert.deepEqual(itemUnitOptions(old, foods.egg).map((u) => u.id), ['pcs']);
});
test('amountLabel and weightLabel', () => {
  assert.equal(amountLabel(item(foods.egg, 'egg', 2)), '2 eggs');
  assert.equal(amountLabel(item(foods.egg, 'egg', 1)), '1 egg');
  assert.equal(amountLabel(item(foods.egg, 'egg', 1), 3), '3 eggs');
  assert.equal(amountLabel(item(foods.rice, 'g', 62.5)), '62.5 g');
  assert.equal(weightLabel(item(foods.egg, 'egg', 2)), '100 g');
  assert.equal(weightLabel(item(foods.milk, 'glass', 1)), '200 ml');
  assert.equal(weightLabel(item(foods.rice, 'g', 60)), null);
  // A portion without grams on a gram food still has a weight; a per-piece food without grams has none.
  assert.equal(weightLabel({ ...item(foods.dal, 'katori', 2), unit_grams: undefined }), '300 g');
  const piece: Food = { ...foods.egg, serving_size: 1, serving_unit: 'pcs', portions: [] };
  assert.equal(weightLabel(item(piece, 'pcs', 2)), null);
});

test('readNumber: one reader for amounts, search, targets and custom foods', () => {
  const cases: [string, number | null][] = [
    ['2', 2], [' 1.5 ', 1.5], ['.5', 0.5], ['1,5', 1.5], ['0,125', 0.125], ['1,000', 1000], ['12,500', 12500], ['1,000.5', 1000.5], ['1/2', 0.5], ['0', 0],
    ['', null], ['abc', null], ['-2', null], ['1/0', null], ['1,2,3', null], ['1e3', null], ['.', null],
  ];
  for (const [text, value] of cases) assert.equal(readNumber(text), value, text);
});
test('"1,000" is a thousand everywhere a coach can type it', () => {
  assert.equal(parseQuantity('1,000'), 1000);
  const top = (text: string) => { const m = searchFoods(allFoods, text, 'Eggetarian')[0]; return m && [m.food.id, m.quantity, m.unit.id]; };
  assert.deepEqual(top('1,000 g rice'), ['f-rice', 1000, 'g']);
  assert.deepEqual(top('rice 1,000g'), ['f-rice', 1000, 'g']);
  assert.deepEqual(top('1,5 roti'), ['f-roti', 1.5, 'roti']);
  assert.deepEqual(top('rice,100 g'), ['f-rice', 100, 'g']);       // a comma between words is still only a comma
  const custom = buildCustomFood({ ...emptyCustomFood('X'), basis: 'piece', calories: '1,000', protein: '1,5', carbs: '244', fats: '2', diet: 'veg' });
  assert.ok(custom.ok);
  assert.deepEqual([custom.input.calories, custom.input.protein], [1000, 1.5]);
});
test('search refuses the amounts the quantity field refuses', () => {
  assert.equal(parseFoodQuery('123456789 g rice').quantity, null);
  assert.equal(searchFoods(allFoods, '123456789 g rice', 'Eggetarian')[0].quantity, 100);
  assert.equal(searchFoods(allFoods, '9999 g rice', 'Eggetarian')[0].quantity, 9999);
});
test('refusedQuantity says why an amount was not taken, and nothing for an empty or good one', () => {
  assert.equal(refusedQuantity('12000'), 'The most is 9,999.');
  assert.equal(refusedQuantity('0'), 'Enter an amount above 0.');
  assert.equal(refusedQuantity('abc'), 'Enter an amount above 0.');
  for (const fine of ['', '  ', '2', '1,000', '9999']) assert.equal(refusedQuantity(fine), null, fine);
});

// ---- which row is which
test('row keys follow the food, not its place', () => {
  let made = 0;
  const make = () => `k${made++}`;
  const [a, b, c, d] = [item(foods.egg, 'egg', 2), item(foods.bread, 'slice', 2), item(foods.milk, 'ml', 200), item(foods.rice, 'g', 60)];
  let s = nextRowKeys(emptyRowKeys, [a, b, c], make);
  assert.deepEqual(s.keys, ['k0', 'k1', 'k2']);
  s = nextRowKeys(s, [a, c], make);                                   // removed: the others keep their keys
  assert.deepEqual(s.keys, ['k0', 'k2']);
  s = nextRowKeys(s, [a, c, d], make);                                // added at the end: a new key
  assert.deepEqual(s.keys, ['k0', 'k2', 'k3']);
  const c2 = { ...c, quantity: 150 };
  s = nextRowKeys(s, [a, c2, d], make);                               // edited or replaced in place: the same row
  assert.deepEqual(s.keys, ['k0', 'k2', 'k3']);
  s = nextRowKeys(s, [{ ...a }, { ...c2 }, { ...d }], make);          // scaled, undone or read again: every item is a new object
  assert.deepEqual(s.keys, ['k0', 'k2', 'k3']);
  s = nextRowKeys(s, [{ ...a }], make);                               // discarded: nobody can tell which row is left, so it starts afresh
  assert.deepEqual(s.keys, ['k4']);
  assert.equal(nextRowKeys(s, s.items, make), s);                     // nothing changed
  const twice = nextRowKeys(emptyRowKeys, [a, a], make);
  assert.equal(new Set(twice.keys).size, 2);
});

// ---- numbers as text
test('numbers are written one way', () => {
  assert.equal(formatKcal(1626.4), '1,626');
  assert.equal(formatAmount(1.5), '1.5');
  assert.equal(formatAmount(2), '2');
  assert.equal(signedAmount(46), '+46');
  assert.equal(signedAmount(-1.8), '−1.8');
  assert.equal(signedAmount(0), '0');
  assert.equal(macroLine({ calories: 144, protein: 12.6, carbs: 0.8, fats: 9.6 }, 1), 'P 12.6 · C 0.8 · F 9.6');
  assert.equal(macroLine(mealNutrients(ashaMeals()[0]), 0), 'P 25 · C 39 · F 18');
});
test('shareOfDay is a whole percentage, null when the day is empty', () => {
  assert.equal(shareOfDay(404, 1626), 25);
  assert.equal(shareOfDay(0, 1626), 0);
  assert.equal(shareOfDay(0, 0), null);
});
test('legacyNumbers shows saved numbers as they are and "Not listed" for missing ones', () => {
  assert.deepEqual(legacyNumbers({ description: '', calories: 180, protein: 23.4, carbs: 24.1, fats: 2.1 }), { kcal: '180', macros: 'P 23.4 · C 24.1 · F 2.1' });
  assert.deepEqual(legacyNumbers({ description: '', calories: null, protein: 23, carbs: null, fats: 0 }), { kcal: null, macros: 'P 23 · C Not listed · F 0' });
  assert.deepEqual(legacyNumbers({ description: '', calories: null, protein: null, carbs: null, fats: null }), { kcal: null, macros: 'P, C and F: Not listed' });
});

test('missingCalories owns up to written meals that never listed any', () => {
  assert.equal(missingCalories(ashaMeals()), null);
  assert.equal(missingCalories([legacyMeal(340)]), null);
  assert.equal(missingCalories([legacyMeal(null)]), 'Breakfast lists no calories, so it is not in this total.');
  assert.equal(missingCalories([legacyMeal(null), { ...legacyMeal(null), key: 'dinner' }]), '2 meals list no calories, so they are not in this total.');
});

// ---- targets
test('targetNote matches the canvas: 124 kcal under and 13 g under', () => {
  const day = dayNutrients(ashaMeals());
  const kcal = targetNote(day.calories, 1750, 'kcal');
  assert.deepEqual([kcal.status, kcal.note], ['near', '124 kcal under']);
  assert.ok(Math.abs(kcal.fill - 1626 / 1750 / 1.15) < 1e-3);
  assert.deepEqual([targetNote(day.protein, 110, 'g').status, targetNote(day.protein, 110, 'g').note], ['off', '13 g under']);
});
test('targetNote: on target, over, capped fill, and no target', () => {
  assert.deepEqual(targetNote(1796, 1750, 'kcal').note, 'On target (+46 kcal)');
  assert.deepEqual(targetNote(1704, 1750, 'kcal').note, 'On target (−46 kcal)');
  assert.deepEqual(targetNote(1750.2, 1750, 'kcal').note, 'On target');
  assert.deepEqual(targetNote(122, 110, 'g').note, '12 g over');
  assert.equal(targetNote(5000, 1750, 'kcal').fill, 1);
  assert.equal(targetNote(1750, 1750, 'kcal').fill, 1 / 1.15);
  assert.deepEqual(targetNote(97, null, 'g'), { status: 'none', note: 'No target set', fill: 0 });
  assert.ok(Number.isFinite(targetNote(10, 0, 'g').fill));
});
test('suggestProtein is 1.8 g per kg rounded to 5, only when the weight is known', () => {
  assert.equal(suggestProtein(62.4), 110);
  assert.equal(suggestProtein(68.1), 125);
  assert.equal(suggestProtein(null), null);
  assert.equal(suggestProtein(0), null);
});

test('readTargets: calories are required, whole and above 0; the rest may be empty', () => {
  const form = { calories: '1750', protein: '110', carbs: '', fats: '' };
  assert.deepEqual(readTargets(form), { ok: true, targets: { calories: 1750, protein: 110, carbs: null, fats: null } });
  assert.deepEqual(readTargets({ ...form, calories: '1,730', protein: '', carbs: '180,5', fats: '55' }), { ok: true, targets: { calories: 1730, protein: null, carbs: 180.5, fats: 55 } });
  for (const calories of ['', '0', '-100', 'abc', 'NaN', '99999']) {
    const r = readTargets({ ...form, calories });
    assert.ok(!r.ok && r.errors.calories, calories);
  }
  const r = readTargets({ ...form, protein: '0' });
  assert.ok(!r.ok && r.errors.protein && !r.errors.calories);
});

test('readCalories: a whole number above 0, or null', () => {
  assert.equal(readCalories('500'), 500);
  assert.equal(readCalories('1,730'), 1730);
  assert.equal(readCalories('499.6'), 500);
  for (const t of ['', '0', 'x', '-1']) assert.equal(readCalories(t), null);
});
test('planStatus says what the client has and where the changes are', () => {
  const base = { dirty: false, storedLocally: true, justPublished: false, publishedOn: '12 Dec', name: 'Asha' };
  assert.deepEqual(planStatus(base), { tone: 'neutral', label: 'Published 12 Dec' });
  assert.deepEqual(planStatus({ ...base, justPublished: true }), { tone: 'success', label: 'Published just now · Asha will see it in the app' });
  assert.deepEqual(planStatus({ ...base, justPublished: true, dirty: true }), { tone: 'warning', label: 'Unpublished changes · kept on this device' });
  assert.deepEqual(planStatus({ ...base, dirty: true, storedLocally: false }), { tone: 'danger', label: 'Unpublished changes · not saved on this device' });
  assert.deepEqual(planStatus({ ...base, publishedOn: null }), { tone: 'neutral', label: 'Published' });
  assert.match(planStatus({ ...base, justPublished: true, name: null }).label, /your client will see it/);
});

// ---- scaling notes
test('scaleSummary and the protein warning', () => {
  const n = (calories: number, protein: number) => ({ calories, protein, carbs: 0, fats: 0 });
  assert.equal(scaleSummary(n(1626, 97.2), n(1748, 105.4)), '1,626 → 1,748 kcal (+8%). Protein 97 → 105 g.');
  assert.equal(scaleSummary(n(2000, 120), n(1750, 104)), '2,000 → 1,750 kcal (−13%). Protein 120 → 104 g.');
  assert.equal(proteinWarning(102, 110), 'Protein will be 8 g short. Add a protein food or swap a carb.');
  assert.equal(proteinWarning(105, 110), null);
  assert.equal(proteinWarning(20, null), null);
});
test('scaleMiss speaks up only when the result is more than 5% from the target', () => {
  assert.equal(scaleMiss(1700, 1750), null);
  assert.equal(scaleMiss(1600, 1750), 'This is as close as rounding and locked foods allow: 1,600 kcal, 150 kcal under the target.');
  assert.equal(scaleMiss(2000, 1750), 'This is as close as rounding and locked foods allow: 2,000 kcal, 250 kcal over the target.');
});
test('scaleBlocked says why nothing can change, and null when something can', () => {
  const meals = ashaMeals();
  assert.equal(scaleBlocked(meals, 1750), null);
  const locked = meals.map((m) => ({ ...m, items: m.items.map((i) => ({ ...i, locked: true })) }));
  assert.match(scaleBlocked(locked, 1750)!, /Every food is locked/);
  assert.match(scaleBlocked(meals.map((m) => ({ ...m, items: [] })), 1750)!, /Add some foods/);
  assert.match(scaleBlocked([legacyMeal()], 1750)!, /Written meals keep their saved numbers/);
  const mostlyLocked = meals.map((m, i) => (i === 0 ? m : { ...m, items: m.items.map((x) => ({ ...x, locked: true })) }));
  assert.match(scaleBlocked(mostlyLocked, 800)!, /already add up to 1,222 kcal/);
  const once = scalePlan(meals, 1750).meals;
  assert.equal(scalePlan(once, dayNutrients(once).calories).changes.length, 0);
  assert.match(scaleBlocked(once, dayNutrients(once).calories)!, /already/);
});
test('scalePreview lists every changed amount in the words of the row, and never touches a locked food', () => {
  const meals = ashaMeals();
  meals[2].items[0].locked = true;                              // rice 60 g
  const p = scalePreview(meals, 1750, 110);
  const day = dayNutrients(p.meals);
  assert.ok(Math.abs(day.calories - 1750) / 1750 <= 0.05);
  assert.equal(p.blocked, null);
  assert.equal(p.miss, null);
  assert.equal(p.summary, scaleSummary(dayNutrients(meals), day));
  assert.equal(p.meals[2].items[0].quantity, 60);
  assert.ok(!p.changes.some((c) => c.name === 'Rice, raw'));
  const changed = meals.flatMap((m, mi) => m.items.filter((it, i) => p.meals[mi].items[i].quantity !== it.quantity));
  assert.equal(p.changes.length, changed.length);
  assert.ok(p.changes.some((c) => c.name === 'Low fat milk' && c.from === '200 ml' && / ml$/.test(c.to)));
  assert.equal(new Set(p.changes.map((c) => c.id)).size, p.changes.length);
  // The meal is named only when the same food changes twice, so the two lines can be told apart.
  assert.ok(p.changes.every((c) => c.meal === null));
  const twice = ashaMeals();
  twice[2].items.push(item(foods.milk, 'ml', 200));
  assert.deepEqual(scalePreview(twice, 2300, 110).changes.filter((c) => c.name === 'Low fat milk').map((c) => c.meal), ['Breakfast', 'Lunch']);
  const blocked = scalePreview([legacyMeal()], 1750, 110);
  assert.ok(blocked.blocked && blocked.changes.length === 0 && blocked.protein === null && blocked.miss === null);
});
test('scaleMeal follows the meal, not the day', () => {
  const r = scaleMeal(ashaMeals()[2], 600);
  assert.ok(Math.abs(mealNutrients(r.meal).calories - 600) / 600 <= 0.05);
});

test('replaceSummary shows calories and the protein difference before the coach confirms', () => {
  const before = item(foods.lowFatPaneer, 'g', 100);
  const after = replaceFood(before, foods.tofu, unitOptions(foods.tofu)[0]);
  assert.deepEqual(replaceSummary(before, after), {
    from: 'Low fat paneer, 100 g', to: 'Tofu, 110 g', calories: '170 → 168 kcal', protein: 'Protein 21 → 18.3 g (−2.7 g)', check: null,
  });
  assert.equal(replaceSummary(before, before).protein, 'Protein 21 → 21 g (no change)');
});

// ---- refresh numbers
test('refreshItem replaces only the base when the food is still measured the same way', () => {
  const rice = { ...item(foods.rice, 'g', 60), locked: true };
  const next = refreshItem(rice, { ...foods.rice, calories: 360 });
  assert.deepEqual([next.quantity, next.unit, next.base.calories, next.locked], [60, 'g', 360, true]);
});
test('refreshItem keeps the amount of food when the base unit changed', () => {
  const perPiece: Food = { ...foods.egg, serving_size: 1, serving_unit: 'pcs', calories: 70, protein: 6.3, carbs: 0.4, fats: 4.8, portions: [{ label: 'egg', plural: 'eggs', base_amount: 1, step: 1 }] };
  // Same unit name in the new food: 2 eggs stay 2 eggs.
  const eggs = refreshItem(item(perPiece, 'egg', 2), foods.egg);
  assert.deepEqual([eggs.quantity, eggs.unit, eggs.unit_base_amount, Math.round(itemNutrients(eggs).calories)], [2, 'egg', 50, 144]);
  // No shared name but the item knows its grams.
  const grams = refreshItem({ ...item(perPiece, 'pcs', 2), unit_grams: 50 }, { ...foods.egg, portions: [] });
  assert.deepEqual([grams.quantity, grams.unit], [100, 'g']);
  // Neither: the calories are kept.
  const kept = refreshItem(item(perPiece, 'pcs', 2), { ...foods.egg, portions: [] });
  assert.ok(Math.abs(itemNutrients(kept).calories - 140) <= 4);
});

// ---- edits
test('edits change only their meal and never mutate the draft', () => {
  const d = draft();
  const before = clone(d);
  const added = addItem(d, 'lunch', item(foods.roti, 'roti', 2));
  assert.equal(added.meals[2].items.length, 5);
  assert.equal(added.meals[0], d.meals[0]);
  assert.equal(removeItem(d, 'lunch', 0).meals[2].items[0].food_name, 'Masoor dal, cooked');
  assert.equal(changeItem(d, 'lunch', 0, (i) => ({ ...i, quantity: 80 })).meals[2].items[0].quantity, 80);
  assert.equal(changeItem(d, 'lunch', 0, (i) => i), d);          // nothing changed: the same draft
  assert.equal(changeItem(d, 'lunch', 99, (i) => ({ ...i, quantity: 1 })), d);
  assert.deepEqual(d, before);
});
test('duplicateItem copies the food, without its lock, to another meal but never into a written one', () => {
  const d = draft();
  d.meals[2].items[2].locked = true;
  const r = duplicateItem(d, 'lunch', 2, 'dinner');
  assert.equal(r.meals[4].items.at(-1)!.food_name, 'Curd (dahi)');
  assert.equal(r.meals[4].items.at(-1)!.locked, undefined);
  assert.equal(r.meals[2].items.length, 4);
  d.meals[4] = { ...legacyMeal(), key: 'dinner' };
  assert.equal(duplicateItem(d, 'lunch', 2, 'dinner'), d);
  assert.equal(addItem(d, 'dinner', item(foods.roti, 'roti', 2)), d);
});
test('toggleLock twice leaves no trace, so the plan is not dirty', () => {
  const i = item(foods.egg, 'egg', 2);
  assert.equal(toggleLock(i).locked, true);
  assert.equal('locked' in toggleLock(toggleLock(i)), false);
});
test('a default title follows the foods until the coach writes one', () => {
  const d = draft();
  const snack = 'mid_morning_snack' as const;
  const untitled = setTitle(d, snack, '');
  assert.equal(mealTitle(untitled.meals[1]), 'Banana and Almonds');
  // A title that was saved as the default still follows the foods.
  const savedDefault = setTitle(d, snack, 'Banana and Almonds');
  assert.equal(mealTitle(removeItem(savedDefault, snack, 0).meals[1]), 'Almonds');
  assert.equal(mealTitle(removeItem(d, snack, 0).meals[1]), 'Banana and almonds');   // the coach's own words stay
  assert.equal(mealTitle({ key: 'lunch', title: '', items: [] }), '');
});
test('clearMeals empties every meal, written ones too, and keeps targets and diet', () => {
  const d = draft();
  d.meals[0] = legacyMeal();
  const c = clearMeals(d);
  assert.deepEqual(c.meals.map((m) => [m.key, m.title, m.items.length, m.legacy]), ashaMeals().map((m) => [m.key, '', 0, undefined]));
  assert.deepEqual([c.targets, c.dietType], [d.targets, d.dietType]);
});

// ---- most used foods
const usageRows = () => [
  { meal_type: 'Breakfast', items: [item(foods.egg, 'egg', 2), item(foods.bread, 'slice', 2)] },
  { meal_type: 'Breakfast', items: [item(foods.egg, 'egg', 2), item(foods.milk, 'ml', 200)] },
  { meal_type: 'Breakfast', items: JSON.stringify([item(foods.egg, 'egg', 3), item(foods.bread, 'slice', 1)]) },
  { meal_type: 'Dinner', items: [item(foods.chicken, 'g', 150)] },
  { meal_type: 'Breakfast', items: null },
  { meal_type: 'Breakfast', items: 'not json' },
  { meal_type: 'Breakfast', items: [{ food_id: 'f-egg' }, 7, null] },
];
test('usageCounts counts foods by meal and skips unreadable items', () => {
  assert.deepEqual(usageCounts(usageRows(), 'breakfast'), { 'f-egg': 3, 'f-bread': 2, 'f-milk': 1 });
  assert.deepEqual(usageCounts([], 'breakfast'), {});
});
test('mostUsedFoods: most used first, with the usual amount, and only foods that fit', () => {
  const top = mostUsedFoods(usageRows(), 'breakfast', allFoods, 'Eggetarian');
  assert.deepEqual(top.map((t) => [t.food.id, t.quantity, t.unit.id]), [['f-egg', 2, 'egg'], ['f-bread', 2, 'slice'], ['f-milk', 200, 'ml']]);
  assert.deepEqual(mostUsedFoods(usageRows(), 'breakfast', allFoods, 'Vegetarian').map((t) => t.food.id), ['f-bread', 'f-milk']);
  assert.deepEqual(mostUsedFoods(usageRows(), 'dinner', allFoods, 'Eggetarian'), []);
  assert.equal(mostUsedFoods(usageRows(), 'breakfast', allFoods, 'Eggetarian', 1).length, 1);
  assert.deepEqual(mostUsedFoods(usageRows(), 'breakfast', [], 'Eggetarian'), []);   // foods not in the list any more
  const eggHidden = allFoods.map((f) => (f.id === 'f-egg' ? { ...f, hidden: true } : f));
  assert.deepEqual(mostUsedFoods(usageRows(), 'breakfast', eggHidden, 'Eggetarian').map((t) => t.food.id), ['f-bread', 'f-milk']);
  assert.ok(!searchFoods(eggHidden, 'egg', 'Eggetarian', { showAll: true }).some((m) => m.food.id === 'f-egg'));
});
test('a custom unit without a name suggests cup', () => {
  const r = buildCustomFood({ ...emptyCustomFood('Broth'), calories: '10', protein: '1', carbs: '1', fats: '0', diet: 'veg', unitGrams: '240' });
  assert.equal(!r.ok && r.errors.unitLabel, 'Name the unit, for example cup.');
});
test('startingAmount: typed number, else one step of the base', () => {
  const at = (f: Food, q: number | null) => { const s = startingAmount(f, q); return [s.unit.id, s.quantity]; };
  assert.deepEqual(at(foods.dal, null), ['g', 100]);
  assert.deepEqual(at(foods.dal, 2), ['katori', 2]);
  assert.deepEqual(at(foods.dal, 150), ['g', 150]);
  assert.deepEqual(searchFoods(allFoods, '2 roti', 'Eggetarian').map((m) => [m.food.id, m.unit.id, m.quantity])[0], ['f-roti', 'roti', 2]);
});

test('customFromQuery splits what was typed into a name and an amount for the new food', () => {
  const piece: Food = { ...foods.egg, serving_size: 1, serving_unit: 'piece', portions: [] };
  const read = (text: string, f: Food) => { const q = customFromQuery(text); const a = q.amountOf(f); return [q.name, a.quantity, a.unit.id]; };
  assert.deepEqual(read('2 besan chilla', piece), ['Besan chilla', 2, 'piece']);
  assert.deepEqual(read('besan chilla 120 g', foods.tofu), ['Besan chilla', 120, 'g']);
  assert.deepEqual(read('besan chilla 120 g', piece), ['Besan chilla', 1, 'piece']);   // 120 g is not 120 pieces
  assert.deepEqual(read('Besan chilla', foods.tofu), ['Besan chilla', 100, 'g']);
  assert.equal(customFromQuery('7').name, '');
});

// ---- custom foods
test('buildCustomFood: per 100 g with a unit', () => {
  const r = buildCustomFood({ ...emptyCustomFood('Besan chilla'), calories: '190', protein: '9,5', carbs: '24', fats: '6', diet: 'veg', unitLabel: 'chilla', unitGrams: '60' });
  assert.deepEqual(r, { ok: true, warning: null, input: {
    name: 'Besan chilla', serving_size: 100, serving_unit: 'g', calories: 190, protein: 9.5, carbs: 24, fats: 6, diet_tag: 'veg',
    portions: [{ label: 'chilla', base_amount: 60, grams: 60 }],
  } });
});
test('buildCustomFood: per piece', () => {
  const r = buildCustomFood({ ...emptyCustomFood('Idli'), basis: 'piece', calories: '45', protein: '2', carbs: '8', fats: '0.4', diet: 'veg', unitLabel: 'idli', unitGrams: '' });
  assert.ok(r.ok);
  assert.deepEqual([r.input.serving_size, r.input.serving_unit, r.input.portions], [1, 'piece', [{ label: 'idli', base_amount: 1 }]]);
  const plain = buildCustomFood({ ...emptyCustomFood('Idli'), basis: 'piece', calories: '45', protein: '2', carbs: '8', fats: '0.4', diet: 'veg', unitLabel: 'piece' });
  assert.ok(plain.ok && plain.input.portions!.length === 0);   // never two units with one name
});
test('buildCustomFood: says what is missing, and warns when the numbers do not add up', () => {
  const none = buildCustomFood(emptyCustomFood(' '));
  assert.ok(!none.ok);
  assert.deepEqual(Object.keys(none.errors).sort(), ['calories', 'carbs', 'diet', 'fats', 'name', 'protein']);
  const full = { ...emptyCustomFood('X'), calories: '100', protein: '5', carbs: '10', fats: '4', diet: 'veg' as const };
  const noGrams = buildCustomFood({ ...full, unitLabel: 'katori' });
  assert.ok(!noGrams.ok && noGrams.errors.unitGrams);
  const noLabel = buildCustomFood({ ...full, unitGrams: '40' });
  assert.ok(!noLabel.ok && noLabel.errors.unitLabel);
  const gram = buildCustomFood({ ...full, unitLabel: 'G', unitGrams: '40' });
  assert.ok(!gram.ok && gram.errors.unitLabel);                 // "g" is already the base unit
  const heavy = buildCustomFood({ ...full, protein: '60', carbs: '60' });
  assert.ok(!heavy.ok && heavy.errors.protein);                 // over 100 g of macros in 100 g
  const off = buildCustomFood({ ...full, calories: '400' });
  assert.ok(off.ok && /add up to about 96 kcal/.test(off.warning!));
  assert.ok(!buildCustomFood({ ...full, calories: '-5' }).ok);
});

// ---- after publishing
test('publishedState reads the saved rows back, and falls back to the draft when they are missing', () => {
  const d = draft();
  const rows = toSaveMeals(d).map((m) => ({ ...m, day_of_week: 'Daily', calories_target: 1750, diet_type: 'Eggetarian', updated_at: '2026-12-19T04:45:00+00:00' }));
  const s = publishedState(rows, d);
  assert.equal(samePlan(s.draft, d), true);
  assert.equal(s.publishedAt, '2026-12-19T04:45:00+00:00');
  assert.deepEqual(s.pointer, JSON.parse(toPointer(d)));
  const empty = publishedState([], d);
  assert.equal(samePlan(empty.draft, d), true);
  assert.equal(empty.publishedAt, null);
});
test('items keep their shape through every edit', () => {
  const i: MealItem = item(foods.egg, 'egg', 2);
  const d = duplicateItem(draft(), 'breakfast', 0, 'lunch');
  assert.deepEqual(d.meals[2].items.at(-1), i);
});

test('buildCustomFood: a unit named after a base unit is refused in words that are true', () => {
  const said = (unitLabel: string) => {
    const r = buildCustomFood({ ...emptyCustomFood('Lassi'), calories: '60', protein: '3', carbs: '5', fats: '3', diet: 'veg', unitLabel, unitGrams: '200' });
    return r.ok ? null : r.errors.unitLabel;
  };
  assert.equal(said('g'), 'Grams are already there. Name a household unit.');
  assert.equal(said('ml'), 'This food is measured in grams, not ml. Name a household unit.');
});
