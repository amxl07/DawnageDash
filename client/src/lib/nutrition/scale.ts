import { itemNutrients, dayNutrients } from './compute';
import type { Food, Meal, MealItem, MealKey } from './types';
import { fixTo, isMassUnit, roundToStep, itemFromFood, unitOptions, usualQuantity, type UnitOption } from './units';

export interface ScaleChange { key: MealKey; index: number; food_name: string; unit: string; from: number; to: number }

const stepOf = (item: MealItem): number => (isMassUnit(item.unit) ? 5 : item.unit_step && item.unit_step > 0 ? item.unit_step : 0.5);
/** One item's amount times the factor. What is less than a step then stays small: 4 g goes to 2 g, and a piece is never cut into crumbs. */
function scaled(item: MealItem, factor: number): number {
  const step = stepOf(item);
  const exact = item.quantity * factor;
  if (Math.round(exact / step) > 0) return roundToStep(exact, step);
  return isMassUnit(item.unit) ? (exact >= 1 ? Math.round(exact) : item.quantity) : Math.min(item.quantity, step);
}
const scalable = (meal: Meal, item: MealItem) => !meal.legacy && !item.locked;

function scaleMeals(meals: Meal[], targetCalories: number): { meals: Meal[]; changes: ScaleChange[] } {
  const planned = dayNutrients(meals).calories;
  if (!(planned > 0) || !(targetCalories > 0)) return { meals, changes: [] };
  // Locked items and legacy meals stay as they are, so the factor only spreads the rest of the target.
  let fixed = 0;
  meals.forEach((meal) => {
    if (meal.legacy) fixed += meal.legacy.calories ?? 0;
    else meal.items.forEach((it) => { if (it.locked) fixed += itemNutrients(it).calories; });
  });
  if (!(targetCalories - fixed > 0) || !(planned - fixed > 0)) return { meals, changes: [] };
  const factor = (targetCalories - fixed) / (planned - fixed);

  // Pass 1: every unlocked item, to its own step.
  let next = meals.map((meal) => ({
    ...meal,
    items: meal.items.map((it) => (scalable(meal, it) ? { ...it, quantity: scaled(it, factor) } : it)),
  }));

  // Pass 2: close a remaining gap with the unlocked mass items.
  const gap = targetCalories - dayNutrients(next).calories;
  let massKcal = 0;
  next.forEach((meal) => meal.items.forEach((it) => {
    if (scalable(meal, it) && isMassUnit(it.unit)) massKcal += itemNutrients(it).calories;
  }));
  if (Math.abs(gap) > 10 && massKcal > 0) {
    const f2 = 1 + gap / massKcal;
    next = next.map((meal) => ({
      ...meal,
      items: meal.items.map((it) => (scalable(meal, it) && isMassUnit(it.unit) ? { ...it, quantity: scaled(it, f2) } : it)),
    }));
  }

  const changes: ScaleChange[] = [];
  next.forEach((meal, mi) => meal.items.forEach((it, index) => {
    const from = meals[mi].items[index].quantity;
    if (it.quantity !== from) changes.push({ key: meal.key, index, food_name: it.food_name, unit: it.unit, from, to: it.quantity });
  }));
  return { meals: next, changes };
}

export const scalePlan = (meals: Meal[], targetCalories: number) => scaleMeals(meals, targetCalories);

export function scaleMeal(meal: Meal, targetCalories: number): { meal: Meal; changes: ScaleChange[] } {
  const r = scaleMeals([meal], targetCalories);
  return { meal: r.meals[0], changes: r.changes };
}

export function replaceFood(item: MealItem, food: Food, unit: UnitOption): MealItem {
  const kcal = itemNutrients(item).calories;
  const step = unit.step === 'mass' ? 5 : unit.step;
  // Without calories on both sides there is nothing to match (tea, or serving_size 0, which is bad data): the usual amount.
  const perBaseUnit = food.serving_size > 0 ? food.calories / food.serving_size : 0;
  const quantity = perBaseUnit > 0 && unit.base_amount > 0 && kcal > 0 ? roundToStep(kcal / perBaseUnit / unit.base_amount, step) : usualQuantity(food, unit);
  const next = itemFromFood(food, unit, quantity);
  return item.locked ? { ...next, locked: true } : next;
}

/**
 * "Refresh numbers": the item takes the food's current values and keeps its amount.
 * If the food is now measured in another base unit (pieces, then grams), the same unit name is used, else the item's
 * known weight, else the amount with the same calories.
 */
export function refreshItem(item: MealItem, food: Food): MealItem {
  const fresh = itemFromFood(food, unitOptions(food)[0], item.quantity);
  if (food.serving_unit === item.base.serving_unit) return { ...item, base: fresh.base };
  const keepLock = (next: MealItem): MealItem => (item.locked ? { ...next, locked: true } : next);
  const [base, ...portions] = unitOptions(food);
  const sameName = portions.find((p) => p.label === item.unit);
  if (sameName) return keepLock(itemFromFood(food, sameName, item.quantity));
  if (isMassUnit(food.serving_unit) && item.unit_grams) return keepLock(itemFromFood(food, base, fixTo(item.quantity * item.unit_grams, 0.01)));
  return replaceFood(item, food, base);
}
