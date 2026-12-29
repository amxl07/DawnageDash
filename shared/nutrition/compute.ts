import type { Food, Meal, MealItem, Nutrients } from './types';

export function itemNutrients(item: MealItem): Nutrients {
  // A food saved with serving_size 0 has no usable per-amount values: count it as 0 rather than NaN/Infinity.
  if (!(item.base.serving_size > 0)) return { calories: 0, protein: 0, carbs: 0, fats: 0 };
  const f = (item.quantity * item.unit_base_amount) / item.base.serving_size;
  return { calories: item.base.calories * f, protein: item.base.protein * f, carbs: item.base.carbs * f, fats: item.base.fats * f };
}

export function mealNutrients(meal: Meal): Nutrients {
  if (meal.legacy) {
    const { calories, protein, carbs, fats } = meal.legacy;
    // A number the row never listed counts as 0 in totals; the null itself stays on meal.legacy.
    return { calories: calories ?? 0, protein: protein ?? 0, carbs: carbs ?? 0, fats: fats ?? 0 };
  }
  return meal.items.reduce<Nutrients>((sum, item) => {
    const n = itemNutrients(item);
    return { calories: sum.calories + n.calories, protein: sum.protein + n.protein, carbs: sum.carbs + n.carbs, fats: sum.fats + n.fats };
  }, { calories: 0, protein: 0, carbs: 0, fats: 0 });
}

export function dayNutrients(meals: Meal[]): Nutrients {
  return meals.reduce<Nutrients>((sum, m) => {
    const n = mealNutrients(m);
    return { calories: sum.calories + n.calories, protein: sum.protein + n.protein, carbs: sum.carbs + n.carbs, fats: sum.fats + n.fats };
  }, { calories: 0, protein: 0, carbs: 0, fats: 0 });
}

const r1 = (x: number) => Math.round(x * 10) / 10;
export const roundNutrients = (n: Nutrients): Nutrients => ({
  calories: Math.round(n.calories), protein: r1(n.protein), carbs: r1(n.carbs), fats: r1(n.fats),
});

export function foodChanged(item: MealItem, food: Food): boolean {
  const b = item.base;
  return b.serving_size !== food.serving_size || b.serving_unit !== food.serving_unit
    || b.calories !== food.calories || b.protein !== food.protein || b.carbs !== food.carbs || b.fats !== food.fats;
}
