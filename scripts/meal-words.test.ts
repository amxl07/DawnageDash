import assert from 'node:assert/strict';
import test from 'node:test';
import { dayWords, loggedWords, mealName, plannedText, standingChip } from '../client/src/lib/meals';
// The phone's own code, read only. Its package is CommonJS, so it comes as one object.
import phone from '../mobile/src/features/meals/v2/meal-words';
import { LOGGED_MEALS, standingOfMeal, type DayPlan, type LoggedMealType, type MealLog, type PlannedMeal } from '../shared/meal-log';

const client = phone as unknown as typeof import('../mobile/src/features/meals/v2/meal-words');

const FIVE: PlannedMeal['day'] = { meals: 5, calories: 1800, protein: 100 };
/** The day's plan as the later meal keeps it. */
const DAYS: Record<string, PlannedMeal['day']> = {
  'the same plan': FIVE, 'a plan that became shorter': { meals: 1, calories: 1500, protein: 90.4 },
  'no target': { meals: 5, calories: null, protein: 100 }, 'a protein that isn’t known': { meals: 5, calories: 1800, protein: null },
};
const planned = (day: PlannedMeal['day'], over: Partial<PlannedMeal> = {}): PlannedMeal => ({ description: 'Dal and rice\nDal · 200 g', calories: 420, protein: 18, carbs: 60, fats: 9, items: null, day, ...over });

/** Everything that can become of a meal of the plan. */
const MEALS: Record<string, (day: PlannedMeal['day']) => Partial<MealLog>> = {
  'not logged': () => ({}),
  'as planned': (day) => ({ status: 'as_planned', planned: planned(day), calories: 420, protein: 18 }),
  'as planned, and the plan has no numbers': (day) => ({ status: 'as_planned', planned: planned(day, { calories: null, protein: null }) }),
  close: (day) => ({ status: 'other', planned: planned(day), calories: 462, protein: 20.5 }),
  different: (day) => ({ status: 'other', planned: planned(day), calories: 1700.4, protein: 61 }),
  skipped: (day) => ({ status: 'skipped', planned: planned(day) }),
  'only a photo': (day) => ({ status: 'other', planned: planned(day) }),
  'no protein': (day) => ({ status: 'other', planned: planned(day), calories: 430 }),
  'without a plan': () => ({ status: 'other', calories: 300, protein: 12 }),
};
const EXTRAS: Record<string, Partial<MealLog>> = { 'not logged': {}, chai: { status: 'other', calories: 90, protein: 2 }, 'only a photo': { status: 'other' } };

const log = (meal_type: LoggedMealType, hour: number, over: Partial<MealLog>): MealLog[] => (over.status ? [{
  id: meal_type, user_id: 'made-up', date: '2026-12-19', meal_type, status: over.status, planned: null, items: null, calories: null, protein: null, carbs: null, fats: null,
  photo: null, photo_removed_at: null, note: null, created_at: `2026-12-19T${hour}:00:00+00:00`, updated_at: `2026-12-19T${hour}:00:00+00:00`, ...over,
}] : []);

const SAMPLES = Object.entries(DAYS).flatMap(([plan, day]) => Object.entries(MEALS).flatMap(([first, breakfast]) => Object.entries(MEALS).flatMap(([second, lunch]) =>
  Object.entries(EXTRAS).map(([third, extra]) => ({ what: `${plan}; breakfast ${first}; lunch ${second}; anything else ${third}`, logs: [...log('Breakfast', 10, breakfast(FIVE)), ...log('Lunch', 13, lunch(day)), ...log('Extra', 16, extra)] })))))
  .filter(({ logs }) => logs.length > 0);   // the coach's page has no day without a meal

/** The plan the client has by now, unlike any of those above. */
const NOW: DayPlan = { target: 2500, meals: (['Breakfast', 'Lunch', 'Dinner'] as const).map((meal_type) => ({ meal_type, description: 'Poha', calories: 700, protein: 40, carbs: null, fats: null, items: null })) };

test('a day reads the same for the client and the coach', () => {
  for (const { what, logs } of SAMPLES) {
    const coach = dayWords(logs);
    const theirs = [coach.meals, coach.calories, coach.protein, coach.withoutCalories, coach.withoutProtein].filter(Boolean);
    // Until a meal of the plan is logged the client reads the targets of the plan. The coach's page has none then.
    for (const plan of logs.some((each) => each.meal_type !== 'Extra') ? [null, NOW] : [null]) {
      const { onPlan, logged, calories, protein, notes } = client.dayWords(logs, plan);
      const words = [onPlan ? `${onPlan.count} on plan` : logged, ...[calories, protein].map((amount) => amount && `${amount.value} ${amount.rest}`), ...notes].filter(Boolean);
      assert.deepEqual(words, theirs, `${what}${plan ? '; another plan by now' : ''}`);
    }
  }
});

test('a meal stands the same beside the plan, and only what is on plan has a colour', () => {
  const seen = new Set<string>();
  for (const { what, logs } of SAMPLES) for (const each of logs) {
    const [theirs, ours] = [standingChip(each), client.standingWords(each)];
    seen.add(standingOfMeal(each));
    assert.equal(ours?.label, theirs?.label, what);
    assert.equal(ours?.tone === 'success', theirs?.tone === 'success', what);
  }
  assert.deepEqual([...seen].sort(), ['as_planned', 'close', 'different', 'extra', 'no_numbers', 'no_plan', 'skipped'], 'the samples have every standing');
});

test('the meals have the same names, but for one: the client reads "Anything else", the coach "Extra"', () => {
  for (const meal of LOGGED_MEALS) {
    if (meal === 'Extra') assert.deepEqual([client.mealName(meal), mealName(meal)], ['Anything else', 'Extra']);
    else assert.equal(client.mealName(meal), mealName(meal));
  }
});

test('when a meal was logged reads the same', () => {
  for (const created_at of ['2026-12-19T07:50:00+00:00', '2026-12-20T09:35:00.123456+00:00', '2026-12-25T18:00:00Z']) assert.equal(client.loggedWords({ date: '2026-12-19', created_at }), loggedWords({ date: '2026-12-19', created_at }), created_at);
});

test('the plan of a meal is the same text', () => {
  const rice = { food_id: 'rice', food_name: 'Rice, white, cooked', quantity: 150, unit: 'g', unit_plural: 'g', unit_base_amount: 1, base: { serving_size: 100, serving_unit: 'g', calories: 130, protein: 2.7, carbs: 28, fats: 0.3 } };
  for (const meal of [planned(FIVE), planned(FIVE, { description: null, items: [rice, { ...rice, food_name: 'Curd', quantity: 100 }] }), planned(FIVE, { description: ' ', items: null })]) {
    assert.equal(client.planLines(meal).join('\n'), plannedText(meal) ?? '');
  }
});
