// Which foods a coach uses most in each meal, counted from their clients' saved plans. Pure; relative imports only.
import { amountDoubt } from './amount-check';
import { dietWarning } from './guards';
import { startingAmount } from './search';
import { MEAL_TYPES, type ClientDiet, type Food, type MealKey } from './types';
import { itemFromFood, unitOptions, type UnitOption } from './units';

/** One meal_plans row: `items` may be a list, JSON text or null. */
export interface UsageRow { meal_type: string; items: unknown }
export interface UsualFood { food: Food; unit: UnitOption; quantity: number }

type Used = { food_id: string; quantity?: unknown; unit?: unknown };

function itemsOf(row: UsageRow): Used[] {
  let v = row.items;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  return Array.isArray(v) ? v.filter((x): x is Used => !!x && typeof x === 'object' && typeof (x as Used).food_id === 'string') : [];
}
const itemsFor = (rows: UsageRow[], key: MealKey): Used[] => rows.filter((r) => r.meal_type === MEAL_TYPES[key]).flatMap(itemsOf);

/** How often each food (by id) appears in this meal. */
export function usageCounts(rows: UsageRow[], key: MealKey): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const it of itemsFor(rows, key)) {
    // Only complete items count: a bare id says nothing about an amount to offer.
    if (typeof it.quantity === 'number' && it.quantity > 0) counts[it.food_id] = (counts[it.food_id] ?? 0) + 1;
  }
  return counts;
}

/**
 * The foods used most in this meal, most used first, each with the amount it is usually given in.
 * Foods that left the food list or don't fit the client's diet are skipped.
 */
export function mostUsedFoods(rows: UsageRow[], key: MealKey, foods: Food[], diet: ClientDiet, limit = 8): UsualFood[] {
  const counts = usageCounts(rows, key);
  const items = itemsFor(rows, key);
  return foods
    .filter((f) => counts[f.id] && !f.hidden && !dietWarning(f, diet))
    .sort((a, b) => counts[b.id] - counts[a.id] || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((food) => ({ food, ...usualAmount(items.filter((i) => i.food_id === food.id), food) }));
}

/** The amount used most often, in a unit the food still has. One that looks like a mistake is not offered again. */
function usualAmount(items: Used[], food: Food): { unit: UnitOption; quantity: number } {
  const options = unitOptions(food);
  const tally = new Map<string, { n: number; unit: UnitOption; quantity: number }>();
  for (const { quantity, unit: label } of items) {
    const unit = options.find((o) => o.label === label);
    if (!unit || typeof quantity !== 'number' || !(quantity > 0) || amountDoubt(itemFromFood(food, unit, quantity))) continue;
    const id = `${quantity} ${unit.id}`;
    const seen = tally.get(id);
    if (seen) seen.n += 1; else tally.set(id, { n: 1, unit, quantity });
  }
  const best = Array.from(tally.values()).sort((a, b) => b.n - a.n)[0];
  return best ? { unit: best.unit, quantity: best.quantity } : startingAmount(food, null);
}
