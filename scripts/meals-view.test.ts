import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MealLog, PlannedMeal } from '../shared/meal-log';
import { MEALS_LIVE, askedDay, daysShown, dayWords, foodsEaten, loggedWords, mealName, mealsPath, mondayOf, photoOf, plannedText, standingChip, totalWords, weekWords } from '../client/src/lib/meals';

const CLIENT = '00000000-0000-4000-8000-000000000001';
const plan = (over: Partial<PlannedMeal> = {}): PlannedMeal => ({
  description: 'Rice (60g), Dal (30g)', calories: 420, protein: 38, carbs: 46, fats: 9.4, items: null, day: { meals: 5, calories: 1600, protein: 120 }, ...over,
});
let n = 0;
const log = (over: Partial<MealLog> = {}): MealLog => ({
  id: String(n += 1), user_id: CLIENT, date: '2026-12-19', meal_type: 'Lunch', status: 'other', planned: plan(), items: null, calories: 430, protein: 30, carbs: 50, fats: 10,
  photo: null, photo_removed_at: null, note: null, created_at: '2026-12-19T07:50:00+00:00', updated_at: '2026-12-19T07:50:00+00:00', ...over,
});

test('the page is hidden until the client can log a meal, and its address names the day', () => {
  assert.equal(MEALS_LIVE, false);
  assert.equal(mealsPath(CLIENT, '2026-12-19'), `/clients/${CLIENT}/nutrition?day=2026-12-19`);
});

test('the words of each standing: only on plan has a colour, and "Different" is grey', () => {
  const chip = (over: Partial<MealLog>) => standingChip(log(over));
  assert.deepEqual(chip({ status: 'as_planned' }), { label: 'As planned', tone: 'success' });
  assert.deepEqual(chip({ calories: 430 }), { label: 'Close to plan', tone: 'success' });
  assert.deepEqual(chip({ calories: 900 }), { label: 'Different', tone: 'neutral' });
  assert.deepEqual(chip({ calories: 100 }), { label: 'Different', tone: 'neutral' });
  assert.deepEqual(chip({ status: 'skipped', calories: null }), { label: 'Skipped', tone: 'neutral' });
  assert.deepEqual(chip({ calories: null }), { label: 'No numbers', tone: 'neutral' });
  assert.equal(chip({ planned: null }), null, 'without a plan there is nothing to compare it with');
  assert.equal(chip({ meal_type: 'Extra', planned: null }), null, 'its name already says it');
});

test('a week is Monday to Sunday, also across a year', () => {
  assert.equal(mondayOf('2026-12-19'), '2026-12-14');
  assert.equal(mondayOf('2026-12-14'), '2026-12-14');
  assert.equal(mondayOf('2027-01-03'), '2026-12-28');
  const seenFrom = (monday: string, today = '2026-12-19') => weekWords(monday, today);
  assert.equal(seenFrom('2026-12-14'), '14–20 Dec');
  assert.equal(seenFrom('2026-11-30'), '30 Nov – 6 Dec');
  assert.equal(seenFrom('2026-12-28', '2026-12-30'), '28 Dec – 3 Jan');
  assert.equal(seenFrom('2026-12-28', '2027-01-02'), '28 Dec – 3 Jan');
  assert.equal(seenFrom('2026-12-14', '2027-01-20'), '14–20 Dec 2026');
  assert.equal(seenFrom('2025-12-29', '2027-01-20'), '29 Dec 2025 – 4 Jan 2026');
});

test('the days of a week: none that are still to come, unless something is logged for it', () => {
  assert.deepEqual(daysShown('2026-12-14', [], '2026-12-16'), ['2026-12-14', '2026-12-15', '2026-12-16']);
  assert.equal(daysShown('2026-12-07', [], '2026-12-16').length, 7);
  // It is tomorrow where the client is.
  assert.deepEqual(daysShown('2026-12-14', [log({ date: '2026-12-17' })], '2026-12-16'), ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);
});

test('the day an address asks for: a real one, and no later than tomorrow', () => {
  const asked = (day: string | null) => askedDay(day, '2026-12-19');
  assert.equal(asked('2026-12-01'), '2026-12-01');
  assert.equal(asked('2026-12-20'), '2026-12-20');
  for (const wrong of [null, '', 'yesterday', '2026-02-30', '2026-12-21', '9999-01-01', '2026-12-19T10:00']) assert.equal(asked(wrong), null, String(wrong));
});

test('a day in words: on plan, calories and protein against the plan', () => {
  const day = [
    log({ meal_type: 'Breakfast', status: 'as_planned', calories: 340, protein: 36 }), log({ calories: 900, protein: 20.4 }),
    log({ meal_type: 'Extra', planned: null, calories: 400, protein: 4 }), log({ meal_type: 'Dinner', status: 'skipped', calories: null, protein: null }),
  ];
  assert.deepEqual(dayWords(day), { meals: '1 of 5 on plan', calories: '1,640 of 1,600 kcal', withoutCalories: null, protein: '60 of 120 g protein', withoutProtein: null });
});

test('a day without a plan has no "of"', () => {
  assert.deepEqual(dayWords([log({ planned: null }), log({ meal_type: 'Dinner', planned: null, calories: 500, protein: 20 })]),
    { meals: '2 meals logged', calories: '930 kcal', withoutCalories: null, protein: '50 g protein', withoutProtein: null });
  assert.equal(dayWords([log({ planned: null })]).meals, '1 meal logged');
});

test('meals without numbers are said, and nothing known is never 0', () => {
  const some = dayWords([log({ calories: 500, protein: null }), log({ meal_type: 'Dinner', calories: null, protein: null })]);
  assert.deepEqual([some.calories, some.withoutCalories, some.protein, some.withoutProtein], ['500 of 1,600 kcal', '1 meal without numbers', null, '2 meals without protein']);
  const none = dayWords([log({ calories: null, protein: null }), log({ meal_type: 'Dinner', calories: null, protein: null })]);
  assert.deepEqual([none.calories, none.withoutCalories, none.protein, none.withoutProtein], [null, '2 meals without numbers', null, null]);
  // Only skipped: that is known, and it is 0.
  assert.equal(dayWords([log({ status: 'skipped', calories: null, protein: null })]).calories, '0 of 1,600 kcal');
});

test('a plan that became shorter during the day never has more meals on plan than it has', () => {
  const at = (hour: number) => `2026-12-19T0${hour}:00:00+00:00`;
  const long = plan(), short = plan({ day: { meals: 1, calories: 1500, protein: null } });
  const day = [log({ meal_type: 'Breakfast', status: 'as_planned', planned: long, created_at: at(3) }), log({ status: 'as_planned', planned: short, created_at: at(7) })];
  assert.equal(dayWords(day).meals, '2 of 2 on plan');
  assert.equal(dayWords(day).protein, '60 g protein', 'the newest plan has no protein target');
});

test('what was planned: its text, or its foods when there is no text', () => {
  assert.equal(plannedText(plan()), 'Rice (60g), Dal (30g)');
  const items = [{ food_id: 'a', food_name: 'Oats', quantity: 50, unit: 'g', unit_base_amount: 1, base: { serving_size: 100, serving_unit: 'g', calories: 380, protein: 13, carbs: 67, fats: 7 } }];
  assert.equal(plannedText(plan({ description: ' ', items })), 'Oats — 50 g');
  assert.equal(plannedText(plan({ description: null })), null);
});

test('what was eaten: each food with its amount and calories, and which ones were typed in', () => {
  const eaten = foodsEaten(log({ items: [
    { food_id: 'a', food_name: 'Whole egg', quantity: 2, unit: 'egg', unit_plural: 'eggs', unit_base_amount: 50, base: { serving_size: 100, serving_unit: 'g', calories: 143, protein: 12.6, carbs: 0.7, fats: 9.5 } },
    { typed: true, name: 'Amma’s chutney', calories: 60, protein: null, carbs: null, fats: null },
  ] }));
  assert.deepEqual(eaten, [{ name: 'Whole egg', amount: '2 eggs', calories: '143 kcal', typed: false }, { name: 'Amma’s chutney', amount: null, calories: '60 kcal', typed: true }]);
  assert.deepEqual(foodsEaten(log()), []);
});

test('a meal’s sums: what is known, and nothing else', () => {
  assert.equal(totalWords({ calories: 1520.4, protein: 18.26 }), '1,520 kcal · 18.3 g protein');
  assert.equal(totalWords({ calories: 520, protein: null }), '520 kcal · protein not known');
  assert.equal(totalWords({ calories: null, protein: 12 }), '12 g protein');
  assert.equal(totalWords({ calories: null, protein: null }), null);
  assert.equal(totalWords({ calories: Infinity, protein: Number.NaN }), null);
});

test('when it was logged: the time, and the day when that was another one', () => {
  const here = (day: string, hour: number, minute: number) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)), hour, minute).toISOString();
  assert.equal(loggedWords(log({ created_at: here('2026-12-19', 13, 20) })), 'Logged 1:20 pm');
  assert.equal(loggedWords(log({ created_at: here('2026-12-20', 8, 5) })), 'Logged Sun 20 Dec, 8:05 am');
});

test('meals have the names the dashboard gives them', () => {
  assert.equal(mealName('Mid Morning Snack'), 'Mid-morning snack');
  assert.equal(mealName('Extra'), 'Extra');
});

test('a photo: there, on its way, not to be had, or deleted after 60 days', () => {
  const path = `${CLIENT}/2026-12-19/lunch_1766912345678.webp`;
  const at = (over: Partial<MealLog>, url: string | undefined, today = '2026-12-19') => photoOf(log({ photo: path, ...over }), url, today);
  assert.equal(photoOf(log(), undefined, '2026-12-19'), 'none');
  assert.equal(at({}, undefined), 'loading');
  assert.equal(at({}, 'https://preview.invalid/x'), 'there');
  assert.equal(at({}, ''), 'unavailable');
  assert.equal(at({ photo_removed_at: '2027-02-20T02:00:00Z' }, undefined), 'deleted');
  // The cleaning deletes the file first and notes it after: between the two, or when it stopped there, the page still says why.
  assert.equal(at({}, '', '2027-02-17'), 'unavailable', 'the 60th day');
  assert.equal(at({}, '', '2027-02-18'), 'deleted');
  assert.equal(at({}, 'https://preview.invalid/x', '2027-02-18'), 'there', 'not cleaned yet');
});
