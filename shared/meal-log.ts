/**
 * The rules of a logged meal, for the dashboard and the phone: what was eaten, how it stands beside the plan, and a day in numbers.
 * Pure. A number that isn't known is null, never 0. The database holds the same shapes (meal_items_ok and meal_planned_ok, migration 24).
 */
import { itemNutrients } from './nutrition/compute';
import type { MealItem } from './nutrition/types';

export type LoggedMealType = 'Breakfast' | 'Mid Morning Snack' | 'Lunch' | 'Evening Snack' | 'Dinner' | 'Extra';
/** In the order of the day, Extra last. */
export const LOGGED_MEALS: LoggedMealType[] = ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra'];

/** A food that isn't on the list, with the client's own numbers for all of it. */
export interface TypedFood { typed: true; name: string; calories: number; protein: number | null; carbs: number | null; fats: number | null }
export type EatenFood = MealItem | TypedFood;
export const isTyped = (food: EatenFood): food is TypedFood => 'typed' in food && food.typed === true;

/** The meal as the client saw it when they logged it, and the whole day's plan. A later plan doesn't change it. */
export interface PlannedMeal {
  description: string | null; calories: number | null; protein: number | null; carbs: number | null; fats: number | null;
  items: MealItem[] | null;
  day: { meals: number; calories: number | null; protein: number | null };
}
export interface MealLog {
  id: string; user_id: string; date: string; meal_type: LoggedMealType; status: 'as_planned' | 'other' | 'skipped';
  /** null without a plan, and for Extra. */
  planned: PlannedMeal | null;
  /** What was eaten instead of the plan. */
  items: EatenFood[] | null;
  calories: number | null; protein: number | null; carbs: number | null; fats: number | null;
  photo: string | null; photo_removed_at: string | null; note: string | null; created_at: string; updated_at: string;
}

export interface Amounts { calories: number | null; protein: number | null; carbs: number | null; fats: number | null }
const AMOUNTS = ['calories', 'protein', 'carbs', 'fats'] as const;

/** To one decimal, as the database keeps them. The first rounding takes away what computers add: 0.45 is 0.44999999999999996. */
const toTenths = (value: number) => Math.round(Number((value * 10).toFixed(6)));
const rounded = (value: number) => toTenths(value) / 10;
/** The database may send a number as text. */
export function knownNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Rounded as they are stored. A macro that one food doesn't give is null for the whole meal. */
export function eatenAmounts(foods: EatenFood[]): Amounts {
  const each = foods.map((food): Amounts => (isTyped(food) ? food : itemNutrients(food)));
  const total = (key: (typeof AMOUNTS)[number]) => {
    const values = each.map((food) => food[key]);
    return values.length === 0 || values.some((value) => value === null) ? null : rounded(values.reduce<number>((sum, value) => sum + value!, 0));
  };
  return { calories: total('calories'), protein: total('protein'), carbs: total('carbs'), fats: total('fats') };
}

export type MealStanding = 'as_planned' | 'close' | 'different' | 'skipped' | 'no_numbers' | 'extra' | 'no_plan';
export function standingOfMeal(log: MealLog): MealStanding {
  if (log.status === 'skipped') return 'skipped';
  if (log.status === 'as_planned') return 'as_planned';
  if (log.meal_type === 'Extra') return 'extra';
  const eaten = knownNumber(log.calories);
  if (eaten === null) return 'no_numbers';
  if (!log.planned) return 'no_plan';
  const plan = knownNumber(log.planned.calories);
  // Counted in tenths, so that exactly 10% is within 10%.
  return plan !== null && Math.abs(toTenths(eaten) - toTenths(plan)) * 10 <= toTenths(plan) ? 'close' : 'different';
}

export interface DayFacts {
  /** The meals of the plan that were logged, also as skipped, and how many of them are on plan. */
  logged: number; onPlan: number;
  /** How many meals the plan has. null without a plan. */
  meals: number | null;
  calories: number; protein: number;
  target: { calories: number | null; protein: number | null };
  /** Meals that say nothing about it, so the sum is less than what was eaten. */
  withoutCalories: number; withoutProtein: number;
}
/** `meals` and the targets come from the newest planned copy of that day; null without one. Extra counts in the amounts only. */
export function dayFacts(logs: MealLog[]): DayFacts {
  const ofPlan = logs.filter((log) => log.meal_type !== 'Extra');
  const eaten = logs.filter((log) => log.status !== 'skipped');
  const sum = (key: 'calories' | 'protein') => rounded(eaten.reduce((total, log) => total + (knownNumber(log[key]) ?? 0), 0));
  const without = (key: 'calories' | 'protein') => eaten.filter((log) => knownNumber(log[key]) === null).length;
  // By when it was logged: a later correction keeps the copy of then.
  const newest = logs.filter((log) => log.planned).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || LOGGED_MEALS.indexOf(b.meal_type) - LOGGED_MEALS.indexOf(a.meal_type))[0];
  const day = newest?.planned?.day;
  return {
    logged: ofPlan.length,
    onPlan: ofPlan.filter((log) => ['as_planned', 'close'].includes(standingOfMeal(log))).length,
    meals: knownNumber(day?.meals),
    calories: sum('calories'), protein: sum('protein'),
    target: { calories: knownNumber(day?.calories), protein: knownNumber(day?.protein) },
    withoutCalories: without('calories'), withoutProtein: without('protein'),
  };
}
