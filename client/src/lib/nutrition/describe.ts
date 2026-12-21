import type { Meal, MealItem } from './types';
import { isMassUnit } from './units';

const fmt = (n: number): string => String(Math.round(n * 100) / 100);

export function itemLine(item: MealItem): string {
  const unit = item.quantity !== 1 && item.unit_plural ? item.unit_plural : item.unit;
  let line = `${item.food_name} — ${fmt(item.quantity)} ${unit}`;
  if (!isMassUnit(item.unit) && item.unit_grams) {
    line += ` (${fmt(item.quantity * item.unit_grams)} ${item.base.serving_unit === 'ml' ? 'ml' : 'g'})`;
  }
  return line;
}

/** A meal with `legacy` text returns that text untouched. */
export function mealDescription(meal: Meal): string {
  if (meal.legacy) return meal.legacy.description;
  return [meal.title, ...meal.items.map(itemLine)].join('\n');
}

export function defaultMealTitle(items: MealItem[]): string {
  return items.slice(0, 2)
    .map((i) => i.food_name.replace(/\s*\([^)]*\)/g, '').trim())
    .filter(Boolean)
    .join(' and ');
}
