import type { Meal, MealPointer } from '@/hooks/usePlans';
import { knownNumber, LOGGED_MEALS, type DayPlan, type LoggedMealType } from '../../../../shared/meal-log';
import type { MealAnswer, ShownMeal } from './useMeals';

const FIVE = LOGGED_MEALS.filter((meal) => meal !== 'Extra');

/** A meal the coach left open is stored as an empty row with 0 kcal. Nobody can eat it as planned. */
const isEmpty = ({ description, calories, items }: Meal) => !description?.trim() && !items && !knownNumber(calories);

/** The client's plan, as logging needs it; null without one. A daily target of 0 is no target. */
export function dayPlanOf(plan: { meals: Meal[]; pointer: MealPointer | null } | undefined): DayPlan | null {
  const meals = (plan?.meals ?? []).filter((meal) => !isEmpty(meal)).map(({ meal_type, description, calories, protein, carbs, fats, items }) => ({
    meal_type: meal_type as LoggedMealType, description, items: items ?? null,   // a plan kept by an older app has none
    calories: knownNumber(calories), protein: knownNumber(protein), carbs: knownNumber(carbs), fats: knownNumber(fats),
  }));
  const target = knownNumber(plan?.pointer?.calories);
  return meals.length ? { target: target !== null && target > 0 ? target : null, meals } : null;
}

export type DayMeal = { meal: LoggedMealType; plan: DayPlan['meals'][number] | null; log: ShownMeal | null; answer: MealAnswer | null; next: boolean };

/** The plan's meals in their order, or all five without a plan; then one that was logged and has left the plan; Extra last. */
export function mealsOfDay(date: string, plan: DayPlan | null, logs: ShownMeal[], answers: Map<string, MealAnswer>, today: string): DayMeal[] {
  const logged = new Map(logs.filter((log) => log.date === date).map((log) => [log.meal_type, log]));
  const expected = plan ? plan.meals.map((each) => each.meal_type) : FIVE;
  const gone = FIVE.filter((meal) => logged.has(meal) && !expected.includes(meal));
  // Plans have no times, so what comes next is a matter of order.
  const next = date === today ? expected.find((meal) => !logged.has(meal)) : undefined;
  return [...expected, ...gone, 'Extra' as const].map((meal) => {
    const log = logged.get(meal) ?? null;
    return { meal, plan: plan?.meals.find((each) => each.meal_type === meal) ?? null, log, answer: (log && answers.get(log.id)) ?? null, next: meal === next };
  });
}
