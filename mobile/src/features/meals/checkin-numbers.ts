import { knownNumber, type Amounts } from '../../../../shared/meal-log';
import { mealsLogged, type DayMeal } from './day-model';

/** `meals`: how many meals the calories are from. */
export type CheckInNumbers = { complete: boolean; meals: number } & Amounts;

/**
 * What the day's logged meals say for the check-in, in the whole numbers that it takes. `complete`: every planned meal is logged and each has
 * its calories, so the sum is what was eaten. A macro that one meal doesn't give is null. A skipped meal is logged and adds nothing. When
 * nothing was eaten there is no number at all: 0 could just as well mean that the client ate something else and didn't log it.
 */
export function checkInNumbers(day: DayMeal[]): CheckInNumbers {
  const logs = day.flatMap(({ log }) => (log ? [log] : []));
  const eaten = logs.filter((log) => log.status !== 'skipped');
  // To one decimal first, as the day in numbers adds them up: 0.1 + 0.2 is a little more than 0.3 in a computer.
  const sum = (values: number[]) => Math.round(Number(values.reduce((total, value) => total + value, 0).toFixed(1)));
  const calories = eaten.map((log) => knownNumber(log.calories)).filter((value) => value !== null);
  const macro = (key: 'protein' | 'carbs' | 'fats') => {
    const values = eaten.map((log) => knownNumber(log[key])).filter((value) => value !== null);
    return values.length > 0 && values.length === eaten.length ? sum(values) : null;
  };
  // Counted as Nutrition counts, by the plan of that day.
  const { logged, of } = mealsLogged(logs, { target: null, meals: day.flatMap(({ plan }) => (plan ? [plan] : [])) });
  return {
    complete: of !== null && logged >= of && calories.length > 0 && calories.length === eaten.length,
    meals: calories.length, calories: calories.length ? sum(calories) : null, protein: macro('protein'), carbs: macro('carbs'), fats: macro('fats'),
  };
}
