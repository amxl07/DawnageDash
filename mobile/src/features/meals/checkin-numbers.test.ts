import type { DayPlan, LoggedMealType } from '../../../../shared/meal-log';
import { checkInNumbers } from './checkin-numbers';
import { mealsOfDay } from './day-model';
import { dayPlan, mealId, mealLog, plannedMeal, planMeal, TODAY } from './mealFixture';
import type { ShownMeal } from './useMeals';

const shown = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog(), delivery: 'synced', ...change });
/** The meal of the plan, eaten as planned. */
const asPlanned = (meal: LoggedMealType, change: Partial<ShownMeal> = {}) => {
  const { calories, protein, carbs, fats } = planMeal(meal);
  return shown({ id: mealId(meal.length), meal_type: meal, calories, protein, carbs, fats, ...change });
};
const FIVE: LoggedMealType[] = ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner'];
const wholeDay = (change: Partial<Record<LoggedMealType, Partial<ShownMeal>>> = {}) => FIVE.map((meal) => asPlanned(meal, change[meal]));
const extra = (change: Partial<ShownMeal> = {}) => shown({ id: mealId(90), meal_type: 'Extra', status: 'other', planned: null, calories: 250, protein: 6, carbs: 30, fats: 11, ...change });
const numbers = (logs: ShownMeal[], plan: DayPlan | null = dayPlan(), date = TODAY) => checkInNumbers(mealsOfDay(date, plan, logs, new Map(), TODAY));
const NO_NUMBERS = { status: 'other', photo: 'a', calories: null, protein: null, carbs: null, fats: null } as const;

it('every planned meal is logged and each has its calories: complete, in whole numbers', () => {
  // 20 + 2 + 4.1 + 12 + 61.9, 50 + 22 + 42 + 10 + 70, 9 + 0 + 0.5 + 6 + 15
  expect(numbers(wholeDay())).toEqual({ complete: true, meals: 5, calories: 1445, protein: 100, carbs: 194, fats: 31 });
});

it('rounds the sum and not the meals, as the day in numbers does', () => {
  const plan = dayPlan({ meals: [planMeal('Breakfast'), planMeal('Lunch'), planMeal('Dinner')] });
  const each = { planned: plannedMeal({ day: { meals: 3, calories: 1800, protein: 100 } }), calories: 100.4, protein: 0.1, carbs: 0.2, fats: 0.2 };
  expect(numbers([asPlanned('Breakfast', each), asPlanned('Lunch', { ...each, fats: 0.1 }), asPlanned('Dinner', each)], plan)).toEqual({ complete: true, meals: 3, calories: 301, protein: 0, carbs: 1, fats: 1 });
});

it('not every meal is logged yet: what there is, and from how many', () => {
  expect(numbers(wholeDay().slice(0, 3))).toEqual({ complete: false, meals: 3, calories: 695, protein: 26, carbs: 114, fats: 10 });
});

it('one meal has no numbers: it isn’t counted, and what it had of a macro isn’t known', () => {
  expect(numbers(wholeDay({ Dinner: NO_NUMBERS }))).toEqual({ complete: false, meals: 4, calories: 845, protein: null, carbs: null, fats: null });
});

it('a skipped meal is logged and adds nothing', () => {
  expect(numbers(wholeDay({ Dinner: { status: 'skipped', calories: null, protein: null, carbs: null, fats: null } }))).toEqual({ complete: true, meals: 4, calories: 845, protein: 38, carbs: 124, fats: 16 });
});

it('"Anything else" is added; without its calories the day isn’t complete, because more was eaten', () => {
  expect(numbers([...wholeDay(), extra()])).toEqual({ complete: true, meals: 6, calories: 1695, protein: 106, carbs: 224, fats: 42 });
  expect(numbers([...wholeDay(), extra({ calories: null, protein: null, carbs: null, fats: null })])).toMatchObject({ complete: false, meals: 5, calories: 1445, protein: null });
  // It is no meal of the plan, so it doesn't stand for one that is missing.
  expect(numbers([...wholeDay().slice(1), extra()])).toMatchObject({ complete: false, meals: 5 });
});

it('a plan of text without macros gives only the calories', () => {
  const none = { protein: null, carbs: null, fats: null };
  expect(numbers(FIVE.map((meal) => asPlanned(meal, none)))).toEqual({ complete: true, meals: 5, calories: 1445, ...none });
  // One meal is enough: the sum of the others would be less than was eaten.
  expect(numbers(wholeDay({ Lunch: { carbs: null } }))).toEqual({ complete: true, meals: 5, calories: 1445, protein: 100, carbs: null, fats: 31 });
});

it('nothing says how much: no number, and never 0', () => {
  const nothing = { complete: false, meals: 0, calories: null, protein: null, carbs: null, fats: null };
  expect(numbers([])).toEqual(nothing);
  expect(numbers([asPlanned('Lunch', NO_NUMBERS)])).toEqual(nothing);
  expect(numbers(wholeDay().map((log) => ({ ...log, status: 'skipped' as const, calories: null, protein: null, carbs: null, fats: null })))).toEqual(nothing);
});

it('a meal that says 0 is known: black coffee', () => {
  const zero = { status: 'other', calories: 0, protein: 0, carbs: 0, fats: 0 } as const;
  expect(numbers(wholeDay({ Breakfast: zero }))).toEqual({ complete: true, meals: 5, calories: 1045, protein: 80, carbs: 144, fats: 22 });
});

it('without a plan nobody knows when a day is complete', () => {
  expect(numbers(wholeDay().map((log) => ({ ...log, status: 'other' as const, planned: null })), null)).toMatchObject({ complete: false, meals: 5, calories: 1445 });
});

it('counts by the plan of that day, as the ring and the coach do', () => {
  const day = '2026-12-24';
  const three = (['Breakfast', 'Lunch', 'Dinner'] as const).map((meal) => asPlanned(meal, { date: day, planned: plannedMeal({ day: { meals: 3, calories: 1800, protein: 100 } }) }));
  expect(numbers(three, dayPlan(), day)).toMatchObject({ complete: true, meals: 3, calories: 1195 });
  expect(numbers(three.map((log) => ({ ...log, planned: plannedMeal() })), dayPlan({ meals: [planMeal('Breakfast'), planMeal('Lunch'), planMeal('Dinner')] }), day)).toMatchObject({ complete: false, meals: 3 });
  // The plan is gone by now: the day keeps the one it had.
  expect(numbers(three, null, day)).toMatchObject({ complete: true, meals: 3 });
});
