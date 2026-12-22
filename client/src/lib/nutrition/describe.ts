import type { Meal, MealItem } from './types';
import { isMassUnit } from './units';

const fmt = (n: number): string => String(Math.round(n * 100) / 100);

/** "2 eggs", "1 egg", "62.5 g". `quantity` overrides the item's own (for "from → to" lists). */
export function amountLabel(item: MealItem, quantity: number = item.quantity): string {
  return `${fmt(quantity)} ${quantity !== 1 && item.unit_plural ? item.unit_plural : item.unit}`;
}

/** The weight behind a countable amount ("150 g", "200 ml"); null when the unit is already g or ml, or the weight isn't known. */
export function weightLabel(item: MealItem): string | null {
  if (isMassUnit(item.unit)) return null;
  const each = item.unit_grams ?? (isMassUnit(item.base.serving_unit) ? item.unit_base_amount : undefined);
  return each ? `${fmt(item.quantity * each)} ${item.base.serving_unit === 'ml' ? 'ml' : 'g'}` : null;
}

export function itemLine(item: MealItem): string {
  let line = `${item.food_name} — ${amountLabel(item)}`;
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
