import type { Meal } from '@/hooks/usePlans';
import type { LoggedMealType } from '../../../../shared/meal-log';
import { dayPlanOf, isDayComplete, mealsLogged, mealsOfDay, type DayMeal } from './day-model';
import { at, dayPlan, food, mealId, mealLog, plannedMeal, planMeal, TODAY } from './mealFixture';
import type { MealAnswer, ShownMeal } from './useMeals';

const YESTERDAY = '2026-12-28';
const shown = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog(), delivery: 'synced', ...change });
const NONE = new Map<string, MealAnswer>();
const names = (day: DayMeal[]) => day.map((each) => each.meal);
const next = (day: DayMeal[]) => day.filter((each) => each.next).map((each) => each.meal);
/** The plan without this meal. */
const without = (meal: LoggedMealType) => dayPlan({ meals: dayPlan().meals.filter((each) => each.meal_type !== meal) });

describe('mealsOfDay', () => {
  it('with a plan: its meals in their order, each with its log and the coach’s answer, and Extra last', () => {
    const breakfast = shown();
    const answer: MealAnswer = { liked: true, body: null };
    const day = mealsOfDay(TODAY, dayPlan(), [shown({ id: mealId(2), date: YESTERDAY, meal_type: 'Lunch' }), breakfast], new Map([[breakfast.id, answer], [mealId(2), { liked: false, body: 'Nice' }]]), TODAY);
    expect(names(day)).toEqual(['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra']);
    expect(day[0]).toEqual({ meal: 'Breakfast', plan: planMeal('Breakfast'), log: breakfast, answer, next: false });
    expect(day[2]).toEqual({ meal: 'Lunch', plan: planMeal('Lunch'), log: null, answer: null, next: false });
    expect(day[5]).toEqual({ meal: 'Extra', plan: null, log: null, answer: null, next: false });
  });

  it('only the meals the plan has, in the plan’s order', () => {
    const plan = dayPlan({ meals: [planMeal('Lunch'), planMeal('Breakfast')] });
    expect(names(mealsOfDay(TODAY, plan, [], NONE, TODAY))).toEqual(['Lunch', 'Breakfast', 'Extra']);
  });

  it('without a plan: all five, and Extra', () => {
    const extra = shown({ meal_type: 'Extra', status: 'other', planned: null });
    const day = mealsOfDay(TODAY, null, [extra], NONE, TODAY);
    expect(names(day)).toEqual(['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra']);
    expect(day.every((each) => each.plan === null)).toBe(true);
    expect(day[5].log).toBe(extra);
  });

  it('a meal that was logged and has left the plan stands after the others, only on the day it was logged', () => {
    const snack = shown({ meal_type: 'Mid Morning Snack' });
    const day = mealsOfDay(TODAY, without('Mid Morning Snack'), [snack], NONE, TODAY);
    expect(names(day)).toEqual(['Breakfast', 'Lunch', 'Evening Snack', 'Dinner', 'Mid Morning Snack', 'Extra']);
    expect(day[4]).toMatchObject({ plan: null, log: snack });
    expect(names(mealsOfDay(YESTERDAY, without('Mid Morning Snack'), [snack], NONE, TODAY))).toEqual(['Breakfast', 'Lunch', 'Evening Snack', 'Dinner', 'Extra']);
  });

  it('next is the first meal that isn’t logged, only today, and never Extra', () => {
    const [breakfast, snack] = [shown(), shown({ meal_type: 'Mid Morning Snack', status: 'skipped' })];
    expect(next(mealsOfDay(TODAY, dayPlan(), [], NONE, TODAY))).toEqual(['Breakfast']);
    expect(next(mealsOfDay(TODAY, dayPlan(), [breakfast, snack], NONE, TODAY))).toEqual(['Lunch']);
    expect(next(mealsOfDay(TODAY, dayPlan(), [snack], NONE, TODAY))).toEqual(['Breakfast']);
    expect(next(mealsOfDay(TODAY, dayPlan(), dayPlan().meals.map(({ meal_type }) => shown({ meal_type })), NONE, TODAY))).toEqual([]);
    expect(next(mealsOfDay(YESTERDAY, dayPlan(), [], NONE, TODAY))).toEqual([]);
  });
});

describe('mealsLogged', () => {
  const of = (meals: number) => plannedMeal({ day: { meals, calories: 1800, protein: 100 } });
  const lunch = (planned = of(5), created_at = at('13:00')) => mealLog({ id: mealId(2), meal_type: 'Lunch', planned, created_at });
  const extra = mealLog({ id: mealId(3), meal_type: 'Extra', status: 'other', planned: null });

  it('counts by the newest copy of that day, whatever the plan says now', () => {
    expect(mealsLogged([mealLog({ planned: of(5) })], dayPlan({ meals: [planMeal('Breakfast')] }))).toEqual({ logged: 1, of: 5 });
    expect(mealsLogged([mealLog({ planned: of(5) }), lunch(of(3))], dayPlan())).toEqual({ logged: 2, of: 3 });
  });

  it('by the plan of now until there is a copy; "Anything else" is no meal of the plan', () => {
    expect(mealsLogged([], dayPlan())).toEqual({ logged: 0, of: 5 });
    expect(mealsLogged([extra], dayPlan())).toEqual({ logged: 0, of: 5 });
    expect(mealsLogged([mealLog({ planned: null }), extra], null)).toEqual({ logged: 1, of: null });
  });

  it('is never more than all of them', () => {
    expect(mealsLogged([mealLog({ planned: of(1) }), lunch(of(1))], dayPlan())).toEqual({ logged: 2, of: 2 });
  });

  it('a day is complete when that says so; without a plan there are five', () => {
    const five = dayPlan().meals.map(({ meal_type }) => mealLog({ meal_type, planned: null }));
    expect(isDayComplete([mealLog({ planned: of(2) }), lunch(of(2))], dayPlan())).toBe(true);
    expect(isDayComplete([mealLog({ planned: of(3) }), lunch(of(3)), extra], dayPlan())).toBe(false);
    expect(isDayComplete([], null)).toBe(false);
    expect(isDayComplete(five, null)).toBe(true);
    expect(isDayComplete([...five.slice(1), extra], null)).toBe(false);
  });
});

describe('dayPlanOf', () => {
  const meal = (change: Partial<Meal> = {}): Meal => ({ meal_type: 'Lunch', description: 'Rice', calories: 195, protein: 4.1, carbs: 42, fats: 0.5, items: [food()], ...change });
  const pointer = { calories: 1800, dietType: 'Vegetarian' };

  it('the client’s plan, as logging needs it', () => {
    expect(dayPlanOf({ meals: [meal()], pointer })).toEqual({ target: 1800, meals: [planMeal('Lunch')] });
  });

  it('a target of 0 is none, and a number that nobody can count with isn’t known', () => {
    expect(dayPlanOf({ meals: [meal({ calories: Number.NaN })], pointer: { ...pointer, calories: 0 } })).toMatchObject({ target: null, meals: [{ calories: null }] });
  });

  it('a meal the coach left empty isn’t one of the plan’s meals', () => {
    const empty = meal({ meal_type: 'Evening Snack', description: '', calories: 0, protein: 0, carbs: 0, fats: 0, items: null });
    const kept = [meal({ meal_type: 'Breakfast', description: null, items: null }), meal({ meal_type: 'Dinner', calories: 0, items: null })];
    expect(dayPlanOf({ meals: [...kept, empty], pointer })?.meals.map((each) => each.meal_type)).toEqual(['Breakfast', 'Dinner']);
  });

  it('no plan, and a plan without a meal: null', () => {
    expect([dayPlanOf(undefined), dayPlanOf({ meals: [], pointer: null }), dayPlanOf({ meals: [], pointer })]).toEqual([null, null, null]);
  });
});
