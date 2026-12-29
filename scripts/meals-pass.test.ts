/** From the phone to the coach: what a client enters goes the way it really goes, over the stored row, and is read by the dashboard. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { dayWords, foodsEaten, plannedText, standingChip, totalWords } from '../client/src/lib/meals';
// The phone's own code, read only. Its package is CommonJS, so each file comes as one object.
import checkInFile from '../mobile/src/features/meals/checkin-numbers';
import dayFile from '../mobile/src/features/meals/day-model';
import choicesFile from '../mobile/src/features/meals/food-choices';
import formFile from '../mobile/src/features/meals/meal-form';
import { cookingOil, dayFacts, plannedAmounts, plannedCopy, type DayPlan, type LoggedMealType, type MealLog } from '../shared/meal-log';
import type { Food, MealItem } from '../shared/nutrition/types';

const { checkInNumbers } = checkInFile as unknown as typeof import('../mobile/src/features/meals/checkin-numbers');
const { dayPlanOf, mealsOfDay } = dayFile as unknown as typeof import('../mobile/src/features/meals/day-model');
const { chosenFood, ownChoices, searchChoices } = choicesFile as unknown as typeof import('../mobile/src/features/meals/food-choices');
const { readMealForm, readTypedFood, saidIn, startForm } = formFile as unknown as typeof import('../mobile/src/features/meals/meal-form');

const TODAY = '2026-12-29';
const RICE: MealItem = {
  food_id: 'rice', food_name: 'Rice, white, cooked', quantity: 150, unit: 'g', unit_plural: 'g', unit_base_amount: 1,
  base: { serving_size: 100, serving_unit: 'g', calories: 130, protein: 2.7, carbs: 28, fats: 0.3 },
};
const DAL: Food = { id: 'dal', name: 'Dal, cooked', serving_size: 100, serving_unit: 'g', calories: 105, protein: 6.2, carbs: 15, fats: 2.4, verified: true, diet_tag: 'veg', aliases: ['Lentils'], portions: [], coach_id: null };

/** The plan as the app reads it: breakfast is a text, lunch is made of foods. */
const rows = [
  { meal_type: 'Breakfast', description: 'Oats with milk\nOats · 60 g', calories: 400, protein: 20, carbs: 50, fats: 9, items: null },
  { meal_type: 'Lunch', description: 'Rice', calories: 195, protein: 4.1, carbs: 42, fats: 0.5, items: [RICE] },
  { meal_type: 'Evening Snack', description: 'Fruit', calories: 100, protein: 2, carbs: 22, fats: 0, items: null },
  { meal_type: 'Dinner', description: 'Dal and roti', calories: 600, protein: 30, carbs: 70, fats: 15, items: null },
];
const plan: DayPlan = dayPlanOf({ meals: rows as never, pointer: { calories: 1500 } as never })!;
const planOf = (meal: LoggedMealType) => plan.meals.find((each) => each.meal_type === meal) ?? null;

/** The row as the database gives it to the coach: what was sent, as text and back, with what the server adds. */
let n = 0;
function stored(meal_type: LoggedMealType, said: Omit<Partial<MealLog>, 'planned'>): MealLog {
  n += 1;
  const at = `${TODAY}T${String(n).padStart(2, '0')}:00:00.000000+00:00`;
  const sent = { id: `made-up-${n}`, user_id: 'made-up', date: TODAY, meal_type, planned: plannedCopy(plan, meal_type), items: null, calories: null, protein: null, carbs: null, fats: null, photo: null, note: null, ...said };
  return JSON.parse(JSON.stringify({ ...sent, photo_removed_at: null, created_at: at, updated_at: at })) as MealLog;
}
/** Saved in the editor. */
function edited(meal: LoggedMealType, change: (form: ReturnType<typeof startForm>) => ReturnType<typeof startForm>): MealLog {
  const form = change(startForm(planOf(meal), null));
  const read = readMealForm(form);
  assert.ok(read.ok);
  return stored(meal, { ...read.amounts, ...saidIn(form, read.items) });
}
/** "Ate as planned" stores the numbers of the planned copy. */
const asPlanned = (meal: LoggedMealType) => stored(meal, { status: 'as_planned', ...plannedAmounts(plannedCopy(plan, meal)!) });

/** What was planned for lunch, a food of the list, one that was typed in, and a spoon of oil. */
const lunch = () => edited('Lunch', (form) => {
  const [dal] = searchChoices('200 g dal', [DAL], ownChoices(planOf('Lunch'), []));
  const typed = readTypedFood({ name: ' Lemon pickle ', calories: '35,5', protein: '', carbs: '3', fats: '2.4' });
  assert.ok(typed.ok);
  return { ...form, foods: [...form.foods, chosenFood(dal, '200 g dal', [DAL]).food, typed.food], oil: cookingOil('tbsp', 1), note: ' At the office ' };
});
const onlyPhoto = () => edited('Evening Snack', (form) => ({ ...form, photo: { path: `made-up/${TODAY}/evening_snack_1.webp` } }));

/** The same day as the check-in of the client's phone reads it. */
const forCheckIn = (logs: MealLog[]) => checkInNumbers(mealsOfDay(TODAY, plan, logs.map((log) => ({ ...log, delivery: 'synced' })), new Map(), TODAY));

test('what a client enters reads the same on the coach’s page', () => {
  const [breakfast, mixed, photo, dinner] = [asPlanned('Breakfast'), lunch(), onlyPhoto(), stored('Dinner', { status: 'skipped' })];

  assert.deepEqual(standingChip(breakfast), { label: 'As planned', tone: 'success' });
  assert.equal(plannedText(breakfast.planned!), 'Oats with milk\nOats · 60 g');
  assert.equal(totalWords(breakfast), '400 kcal · 20 g protein');
  assert.deepEqual(foodsEaten(breakfast), []);

  assert.deepEqual(standingChip(mixed), { label: 'Different', tone: 'neutral' });
  assert.deepEqual(foodsEaten(mixed), [
    { name: 'Rice, white, cooked', amount: '150 g', calories: '195 kcal', typed: false },
    { name: 'Dal, cooked', amount: '200 g', calories: '210 kcal', typed: false },
    { name: 'Lemon pickle', amount: null, calories: '36 kcal', typed: true },
    { name: 'Cooking oil', amount: '1 tbsp', calories: '120 kcal', typed: false },
  ]);
  assert.equal(totalWords(mixed), '561 kcal · protein not known', 'nobody gave the protein of the pickle, and that isn’t 0');
  assert.equal(mixed.note, 'At the office');

  assert.deepEqual(standingChip(photo), { label: 'No numbers', tone: 'neutral' });
  assert.deepEqual([foodsEaten(photo), totalWords(photo), photo.photo], [[], null, `made-up/${TODAY}/evening_snack_1.webp`]);
  assert.deepEqual(standingChip(dinner), { label: 'Skipped', tone: 'neutral' });

  assert.deepEqual(dayWords([breakfast, mixed, photo, dinner]), {
    meals: '1 of 4 on plan', calories: '961 of 1,500 kcal', withoutCalories: '1 meal without numbers', protein: '20 of 56 g protein', withoutProtein: '2 meals without protein',
  });
});

test('the check-in takes the numbers that the coach reads', () => {
  const same = (what: string, logs: MealLog[], complete: boolean) => {
    const [facts, numbers] = [dayFacts(logs), forCheckIn(logs)];
    assert.equal(numbers.complete, complete, what);
    assert.equal(numbers.calories, Math.round(facts.calories), what);
    assert.equal(numbers.protein, facts.withoutProtein ? null : Math.round(facts.protein), what);
  };
  const dinner = () => stored('Dinner', { status: 'skipped' });
  same('a day with a photo and a food without protein', [asPlanned('Breakfast'), lunch(), onlyPhoto(), dinner()], false);
  same('a day whose foods are all known', [asPlanned('Breakfast'), edited('Lunch', (form) => ({ ...form, oil: cookingOil('tsp', 1) })), asPlanned('Evening Snack'), dinner()], true);
  same('a day that isn’t over', [asPlanned('Breakfast')], false);
});
