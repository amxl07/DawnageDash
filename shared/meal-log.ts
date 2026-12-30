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
/** The oil a meal was cooked in is one of its foods. It has a control of its own, so it isn't offered with the others. */
export const COOKING_OIL_ID = 'cooking-oil';
/** What one of them holds, in grams. */
const OIL = { tsp: 4.5, tbsp: 13.6 };
/** Plain oil: 884 kcal and 100 g of fat in 100 g. Ghee is so near that one choice is enough for both. */
export function cookingOil(unit: 'tsp' | 'tbsp', quantity: number): MealItem {
  return {
    food_id: COOKING_OIL_ID, food_name: 'Cooking oil', quantity, unit, unit_base_amount: OIL[unit], unit_grams: OIL[unit], unit_step: 0.5,
    base: { serving_size: 100, serving_unit: 'g', calories: 884, protein: 0, carbs: 0, fats: 100 },
  };
}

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

/** A client's plan, as logging needs it: the target of a day, and its meals in the order of the day. */
export interface DayPlan {
  /** null when there is none. A target of 0 is none. */
  target: number | null;
  meals: { meal_type: LoggedMealType; description: string | null; calories: number | null; protein: number | null; carbs: number | null; fats: number | null; items: MealItem[] | null }[];
}

/** Letters as the database counts them: one that takes two places in a text is one. */
const letters = (text: string) => Array.from(text);
/** How long the database writes it: with a space after each comma and colon. In JSON a line break is never part of a text. */
const writtenLength = (value: object) => letters(JSON.stringify(value, null, 1).replace(/,\n */g, ', ').replace(/\n */g, '')).length;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isAbove0 = (value: unknown): value is number => isNumber(value) && value > 0;
const isWord = (value: unknown) => typeof value === 'string' && /\S/.test(value) && letters(value).length <= 200;
const isLeftOut = (value: unknown) => value === undefined || value === null;

/** One food of the list, by the same steps as meal_items_ok. A plan has no typed foods. */
function isPlanFood(food: unknown): boolean {
  if (!isRecord(food) || !isRecord(food.base) || food.typed === true || writtenLength(food) > 3000) return false;
  const { base, quantity, unit_base_amount, unit_plural } = food;
  return [food.food_id, food.food_name, food.unit].every(isWord)
    && isAbove0(quantity) && quantity <= 9999 && isAbove0(unit_base_amount)
    && (isLeftOut(unit_plural) || typeof unit_plural === 'string')
    && [food.unit_grams, food.unit_step].every((value) => isLeftOut(value) || isNumber(value))
    && typeof base.serving_unit === 'string' && isAbove0(base.serving_size)
    && AMOUNTS.every((key) => isNumber(base[key]) && base[key] >= 0);
}
/** The foods of a stored plan as a logged meal may hold them (the test of meal_items_ok), else null. */
export function planFoods(raw: unknown): MealItem[] | null {
  return Array.isArray(raw) && raw.length > 0 && raw.length <= 40 && raw.every(isPlanFood) ? raw : null;
}

/** null for a number that isn't known, and for one that the database refuses: a strange plan never stops a client from logging. */
function upTo(most: number, value: number | null): number | null {
  const number = knownNumber(value);
  return number !== null && number >= 0 && number <= most ? number : null;
}

/** The copy that a logged meal keeps. null when this meal isn't in the plan. */
export function plannedCopy(plan: DayPlan, meal: LoggedMealType): PlannedMeal | null {
  const planned = plan.meals.find((each) => each.meal_type === meal);
  if (!planned) return null;
  const amount = (value: number | null) => upTo(20_000, value);
  const proteins = plan.meals.map((each) => amount(each.protein));
  return {
    description: planned.description && letters(planned.description).slice(0, 5000).join(''),
    calories: amount(planned.calories), protein: amount(planned.protein), carbs: amount(planned.carbs), fats: amount(planned.fats),
    items: planFoods(planned.items),
    day: {
      meals: plan.meals.length,
      calories: upTo(100_000, plan.target) || null,   // a target of 0 is none
      protein: proteins.includes(null) ? null : rounded(proteins.reduce<number>((sum, value) => sum + value!, 0)),
    },
  };
}

/** What "Ate as planned" stores: the numbers of the copy. The log's own columns take less of a macro than the copy does. */
export function plannedAmounts({ calories, protein, carbs, fats }: PlannedMeal): Amounts {
  return { calories: upTo(20_000, calories), protein: upTo(2000, protein), carbs: upTo(2000, carbs), fats: upTo(2000, fats) };
}

export type MealStanding = 'as_planned' | 'close' | 'different' | 'skipped' | 'no_numbers' | 'extra' | 'no_plan';
export function standingOfMeal(log: Pick<MealLog, 'status' | 'meal_type' | 'calories' | 'planned'>): MealStanding {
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
