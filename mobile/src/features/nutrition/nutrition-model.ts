import type { Meal } from '@/hooks/usePlans';

/** Shared by the v1 and v2 Nutrition screens. */
export type NutrientTotal = { total: number; listed: number; complete: boolean };
export type MealSummary = {
  calories: NutrientTotal; protein: NutrientTotal; carbs: NutrientTotal; fats: NutrientTotal;
  missingCalories: number;
  /** Planned meals minus the daily target, only when every meal lists calories and a target is set. */
  difference: number | null;
};

export function isListedAmount(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function total(meals: Meal[], nutrient: 'calories' | 'protein' | 'carbs' | 'fats'): NutrientTotal {
  const listed = meals.map((meal) => meal[nutrient]).filter(isListedAmount);
  return { total: listed.reduce((sum, value) => sum + value, 0), listed: listed.length, complete: meals.length > 0 && listed.length === meals.length };
}

export function summarizeMeals(meals: Meal[], targetCalories: number): MealSummary {
  const calories = total(meals, 'calories');
  const missingCalories = meals.length - calories.listed;
  return {
    calories, protein: total(meals, 'protein'), carbs: total(meals, 'carbs'), fats: total(meals, 'fats'),
    missingCalories,
    difference: calories.complete && isListedAmount(targetCalories) ? calories.total - targetCalories : null,
  };
}

/** A coach's meal description as lines: the first is the meal's name, the rest are its items (empty lines dropped). */
export function mealLines(description: string | null): { first: string | null; rest: string[] } {
  const lines = (description ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  return { first: lines[0] ?? null, rest: lines.slice(1) };
}

const numberFormat = new Intl.NumberFormat();
export const formatAmount = (value: number) => numberFormat.format(value);
