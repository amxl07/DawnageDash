import { itemNutrients, dayNutrients } from './compute';
import type { Food, Meal, MealItem, MealKey } from './types';
import { isMassUnit, roundToStep, itemFromFood, type UnitOption } from './units';

export interface ScaleChange { key: MealKey; index: number; food_name: string; unit: string; from: number; to: number }

const stepOf = (item: MealItem): number => (isMassUnit(item.unit) ? 5 : item.unit_step || 0.5);
const scalable = (meal: Meal, item: MealItem) => !meal.legacy && !item.locked;

function scaleMeals(meals: Meal[], targetCalories: number): { meals: Meal[]; changes: ScaleChange[] } {
  const planned = dayNutrients(meals).calories;
  if (!(planned > 0) || !(targetCalories > 0)) return { meals, changes: [] };
  const factor = targetCalories / planned;

  // Pass 1: every unlocked item, to its own step.
  let next = meals.map((meal) => ({
    ...meal,
    items: meal.items.map((it) => (scalable(meal, it) ? { ...it, quantity: roundToStep(it.quantity * factor, stepOf(it)) } : it)),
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
      items: meal.items.map((it) => (scalable(meal, it) && isMassUnit(it.unit) ? { ...it, quantity: roundToStep(it.quantity * f2, 5) } : it)),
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
  const perBaseUnit = food.calories / food.serving_size;
  const quantity = perBaseUnit > 0 ? roundToStep(kcal / perBaseUnit / unit.base_amount, step) : step;
  return itemFromFood(food, unit, quantity);
}
