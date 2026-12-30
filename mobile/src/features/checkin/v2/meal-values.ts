import type { CheckInNumbers } from '@/features/meals/checkin-numbers';
import { CHECK_IN_NUMBERS } from './checkin-questions';

const FROM = { calorieIntake: 'calories', protein: 'protein', carbs: 'carbs', fats: 'fats' } as const;
/** The rows of "Your numbers" that logged meals can answer. */
export type MealField = keyof typeof FROM;
export const MEAL_FIELDS = Object.keys(FROM) as MealField[];
export type MealValues = Partial<Record<MealField, number>>;

/** Without what the check-in itself refuses: such a number could be filled in, and then not be sent. */
export function valuesFrom(numbers: CheckInNumbers): MealValues {
  return Object.fromEntries(CHECK_IN_NUMBERS.flatMap(({ id, min, max }) => {
    const value = id in FROM ? numbers[FROM[id as MealField]] : null;
    return value !== null && value >= min && value <= max ? [[id, value]] : [];
  }));
}
