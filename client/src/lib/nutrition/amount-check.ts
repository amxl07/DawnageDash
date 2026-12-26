// An amount in a plan that is probably a mistake: "Eggs, 2 g", "Rice, 2000 g". A question for the coach, never a blocker (spec §10.7).
// Pure; relative imports only.
import { itemNutrients } from './compute';
import { amountLabel } from './describe';
import type { MealItem } from './types';
import { isMassUnit } from './units';
import { byTheGram } from './words';

export type AmountDoubt = 'little' | 'much';

/** Below this much of a food, with fewer calories than this, it is more likely a number of pieces than a weight. */
const LITTLE = { mass: 10, pieces: 0.25, kcal: 20 };
/** One food with this many calories, or this many g or ml, is more than a day's worth for most clients. */
const MUCH = { kcal: 1000, mass: 1500, byTheGram: 100 };
/** Leaves and powder, by the gram. */
const DRINK = /\b(?:tea|coffee)\b/i;

const gramsOf = (item: MealItem): number | null =>
  (isMassUnit(item.base.serving_unit) ? item.quantity * item.unit_base_amount : item.unit_grams ? item.quantity * item.unit_grams : null);

/** `target`: the day's calories. One food may be half of a large day. */
export function amountDoubt(item: MealItem, target: number | null = null): AmountDoubt | null {
  const kcal = itemNutrients(item).calories;
  const weight = gramsOf(item) ?? 0;
  const spare = byTheGram(item.food_name);
  if (kcal > Math.max(MUCH.kcal, (target ?? 0) / 2)) return 'much';
  if ((weight > MUCH.mass && kcal > 100) || (weight >= MUCH.byTheGram && spare)) return 'much';
  if (kcal >= LITTLE.kcal || spare || (item.unit === 'g' && DRINK.test(item.food_name))) return null;
  const least = isMassUnit(item.unit) ? LITTLE.mass
    : isMassUnit(item.base.serving_unit) ? LITTLE.pieces
      : Math.max(LITTLE.pieces, item.base.serving_size / 4);   // "72 g(1cone)": 1 is a gram of it
  return item.quantity < least ? 'little' : null;
}

/** "2 g is only 3 kcal", "2000 g is 7,100 kcal", "100 g is a lot". */
export function amountWords(item: MealItem, doubt: AmountDoubt): string {
  const kcal = itemNutrients(item).calories;
  const shown = `${Math.round(kcal).toLocaleString('en-US')} kcal`;
  if (doubt === 'little') return `${amountLabel(item)} is only ${shown}`;
  return `${amountLabel(item)} is ${kcal > MUCH.kcal ? shown : 'a lot'}`;
}
