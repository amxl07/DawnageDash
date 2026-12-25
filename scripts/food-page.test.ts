import assert from 'node:assert/strict';
import test from 'node:test';
import { foodFromRow } from '../client/src/lib/nutrition/food-row';
import {
  actionsFor, baseWords, checkList, dietWord, filterCounts, filtersFor, flagWords, foodStatus, inView, showAgain, sourceWords, unitWords, verifyBlock,
} from '../client/src/lib/nutrition/food-page';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'f1', name: 'Poha', serving_size: 100, serving_unit: 'g', calories: 130, protein: 2.6, carbs: 25, fats: 2, verified: false,
  diet_tag: 'veg', aliases: [], portions: [], coach_id: null, hidden: false, source: 'seed', ...over,
});
const food = (over: Record<string, unknown> = {}) => foodFromRow(row(over));
const ADMIN = { id: 'admin', admin: true };
const COACH = { id: 'me', admin: false };

test('a number that isn’t in the row is marked missing; every other field is as before', () => {
  const full = food();
  assert.equal('missing' in full, false);
  const gap = food({ calories: null, protein: '', carbs: 'x', fats: '4.5' });
  assert.deepEqual(gap.missing, ['calories', 'protein', 'carbs']);
  assert.deepEqual({ ...gap, missing: undefined }, { ...full, calories: 0, protein: 0, carbs: 0, fats: 4.5, missing: undefined });
  for (const size of [null, 0, -5]) assert.deepEqual(food({ serving_size: size }).missing, ['serving_size']);
  assert.equal(food({ calories: 0, protein: '0' }).missing, undefined);   // 0 is a number
});

test('one status per food: hidden, then missing numbers, then a failed check, then verified or not', () => {
  const bad = { calories: 300, protein: 25, carbs: 50, fats: 13.3 };
  assert.equal(foodStatus(food({ hidden: true, calories: null, verified: true })), 'hidden');
  assert.equal(foodStatus(food({ calories: null, verified: true })), 'missing');
  assert.equal(foodStatus(food({ ...bad, verified: true })), 'fails');
  assert.equal(foodStatus(food({ verified: true })), 'verified');
  assert.equal(foodStatus(food()), 'unverified');
});

test('why a food fails, in words', () => {
  assert.deepEqual(flagWords(food({ calories: 300, protein: 25, carbs: 50, fats: 13.3 })), ['The protein, carbs and fat add up to about 420 kcal, not 300.']);
  assert.deepEqual(flagWords(food({ calories: 440, protein: 10, carbs: 100, fats: 0 })), ['Adds up to more than 100 g in 100 g.']);
  assert.deepEqual(flagWords(food({ serving_unit: 'ml', calories: 440, protein: 10, carbs: 100, fats: 0 })), ['Adds up to more than 100 g in 100 ml.']);
  assert.deepEqual(flagWords(food({ protein: -1 })), ['A number is below 0.']);
  assert.deepEqual(flagWords(food({ calories: null, protein: null })), ['Numbers missing: calories and protein.']);
  assert.deepEqual(flagWords(food({ serving_size: null })), ['Numbers missing: the amount they are for.']);
  assert.deepEqual(flagWords(food()), []);
});

test('verify is refused with its reason: a failed check or a name another food has', () => {
  const list = [
    food(), food({ id: 'twin', name: ' poha ' }), food({ id: 'f2', name: 'Upma' }), food({ id: 'f3', name: 'Upma', hidden: true }),
    food({ id: 'f4', name: 'Idli', calories: null }), food({ id: 'f5', name: 'Dosa' }), food({ id: 'c1', name: 'Dosa', coach_id: 'other' }),
    food({ id: 'c2', name: 'Upma', coach_id: 'other' }),
  ];
  const checks = checkList(list);
  assert.equal(verifyBlock(list[0], checks), 'Another food has the same name.');
  assert.equal(verifyBlock(list[2], checks), null);                          // a hidden twin is out of the way
  assert.equal(verifyBlock(list[4], checks), 'Numbers missing: calories.');
  assert.equal(verifyBlock(list[5], checks), null);                          // a coach's own food doesn't block the shared one
  assert.equal(verifyBlock(list[6], checks), 'Another food has the same name.');
  assert.equal(verifyBlock(list[7], checks), 'Another food has the same name.');
});

test('who can do what', () => {
  const none = { edit: false, remove: false, verify: false, hide: false, show: false };
  assert.deepEqual(actionsFor(food(), COACH), none);
  assert.deepEqual(actionsFor(food({ coach_id: 'other' }), COACH), none);
  assert.deepEqual(actionsFor(food({ coach_id: 'me' }), COACH), { ...none, edit: true, remove: true });
  assert.deepEqual(actionsFor(food(), ADMIN), { ...none, edit: true, verify: true, hide: true });
  assert.deepEqual(actionsFor(food({ verified: true, coach_id: 'other' }), ADMIN), { ...none, edit: true, hide: true });
  assert.deepEqual(actionsFor(food({ hidden: true }), ADMIN), { ...none, edit: true, show: true });
  assert.deepEqual(actionsFor(food({ coach_id: 'admin' }), ADMIN), { ...none, edit: true, remove: true, verify: true, hide: true });
});

const LIST = [
  food({ id: '1', name: 'Zucchini', verified: true }),
  food({ id: '2', name: 'apple', aliases: ['seb'] }),
  food({ id: '3', name: 'Bad rice', calories: 900 }),
  food({ id: '4', name: 'Banana bread', coach_id: 'me' }),
  food({ id: '5', name: 'Old row', hidden: true, coach_id: 'me' }),
  food({ id: '6', name: 'Their ladoo', coach_id: 'other' }),
];
const names = (viewer: typeof ADMIN, view: Parameters<typeof inView>[2], text = '') => inView(checkList(LIST), viewer, view, text).map((f) => f.name);

test('the filters, sorted by name; hidden rows only under “Hidden”, which only admins have', () => {
  assert.deepEqual(names(COACH, 'all'), ['apple', 'Bad rice', 'Banana bread', 'Their ladoo', 'Zucchini']);
  assert.deepEqual(names(COACH, 'verified'), ['Zucchini']);
  assert.deepEqual(names(COACH, 'mine'), ['Banana bread']);
  assert.deepEqual(names(COACH, 'fails'), ['Bad rice']);
  assert.deepEqual(names(ADMIN, 'unverified'), ['apple', 'Banana bread', 'Their ladoo']);   // “Bad rice” says “Fails check”
  assert.deepEqual(names(ADMIN, 'hidden'), ['Old row']);
  assert.deepEqual(filtersFor(false).map((f) => f.label), ['All', 'Verified', 'Yours', 'Fails check']);
  assert.deepEqual(filtersFor(true).map((f) => f.label), ['All', 'Verified', 'Yours', 'Fails check', 'Unverified', 'Hidden']);
  assert.deepEqual(filterCounts(checkList(LIST), COACH), { all: 5, verified: 1, mine: 1, fails: 1, unverified: 3, hidden: 0 });
  assert.equal(filterCounts(checkList(LIST), ADMIN).hidden, 1);
});

test('search looks in names and other names, and combines with the filter', () => {
  assert.deepEqual(names(COACH, 'all', 'ban'), ['Banana bread']);
  assert.deepEqual(names(COACH, 'all', 'seb'), ['apple']);
  assert.deepEqual(names(COACH, 'all', 'bread banana'), ['Banana bread']);
  assert.deepEqual(names(COACH, 'verified', 'ban'), []);
  assert.deepEqual(names(COACH, 'all', 'पोहा'), []);   // nothing to read in it: not “everything”
  assert.deepEqual(names(COACH, 'all', '   '), names(COACH, 'all'));
});

test('“Verified” holds only the foods whose chip says so', () => {
  const list = checkList([food({ id: 'a', name: 'Good', verified: true }), food({ id: 'b', name: 'Wrong', verified: true, calories: 900 }), food({ id: 'c', name: 'Gap', verified: true, calories: null })]);
  assert.deepEqual(inView(list, COACH, 'verified').map((f) => f.name), ['Good']);
  assert.deepEqual(inView(list, COACH, 'fails').map((f) => f.name), ['Gap', 'Wrong']);
  assert.equal(filterCounts(list, COACH).verified, 1);
});

test('showing a food again takes “verified” off when it no longer passes', () => {
  const hidden = food({ verified: true, hidden: true });
  assert.deepEqual(showAgain(hidden, checkList([hidden])), { patch: { hidden: false }, unverified: null });
  assert.deepEqual(showAgain(hidden, checkList([hidden, food({ id: 'twin', verified: true })])),
    { patch: { hidden: false, verified: false }, unverified: 'Another food has the same name.' });
  const plain = food({ hidden: true });
  assert.deepEqual(showAgain(plain, checkList([plain])), { patch: { hidden: false }, unverified: null });
});

test('5,000 foods: searching stays quick', () => {
  const many = Array.from({ length: 5000 }, (_, i) => food({ id: `m${i}`, name: `Food number ${i}, cooked`, aliases: [`other ${i}`] }));
  const checks = checkList(many);
  inView(checks, COACH, 'all', 'food');
  const start = performance.now();
  for (const text of ['f', 'fo', 'foo', 'food', 'food n', 'food nu']) inView(checks, COACH, 'all', text);
  assert.equal(inView(checks, COACH, 'all', 'number 4999').length, 1);
  assert.ok(performance.now() - start < 1500, `took ${performance.now() - start} ms`);
});

test('the words of a row', () => {
  assert.equal(baseWords(food()), 'per 100 g');
  assert.equal(baseWords(food({ serving_size: 30, serving_unit: 'ml' })), 'per 30 ml');
  assert.equal(baseWords(food({ serving_size: 1, serving_unit: 'pcs' })), 'per 1 piece');
  assert.equal(baseWords(food({ serving_size: 2, serving_unit: 'piece' })), 'per 2 pieces');
  assert.equal(baseWords(food({ serving_size: 1, serving_unit: 'scoop' })), 'per 1 scoop');
  assert.equal(baseWords(food({ serving_size: null })), '–');
  assert.equal(unitWords(food()), '–');
  assert.equal(unitWords(food({ portions: [{ label: 'katori', base_amount: 150 }, { label: 'roti', base_amount: 30, grams: 30 }] })), 'katori 150 g · roti 30 g');
  assert.equal(unitWords(food({ serving_unit: 'ml', portions: [{ label: 'glass', base_amount: 200, grams: 206 }] })), 'glass 200 ml');
  assert.equal(unitWords(food({ serving_size: 1, serving_unit: 'pcs', portions: [{ label: 'egg', base_amount: 1 }, { label: 'idli', base_amount: 1, grams: 40 }] })), 'egg 1 piece · idli 40 g');
  assert.deepEqual(['veg', 'vegan', 'egg', 'non_veg', null].map((t) => dietWord(food({ diet_tag: t }))), ['Veg', 'Vegan', 'Egg', 'Non-veg', 'Not set']);
  assert.equal(sourceWords(food({ source: 'indb:A1' }), COACH), 'INDB');
  assert.equal(sourceWords(food({ coach_id: 'me', source: null }), COACH), 'Added by you');
  assert.equal(sourceWords(food({ coach_id: 'other', source: null }), ADMIN), 'Added by a coach');
  assert.equal(sourceWords(food(), COACH), null);
});
