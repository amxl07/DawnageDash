import { MAX_QUANTITY, readNumber } from './numbers';
import type { Food, MealItem } from './types';
import { byTheGram } from './words';

export interface UnitOption { id: string; label: string; plural: string; base_amount: number; grams?: number; step: number | 'mass' }

export const isMassUnit = (unit: string): boolean => unit === 'g' || unit === 'ml';

const decimals = (n: number): number => {
  const s = String(n);
  return s.includes('.') ? s.split('.')[1].length : 0;
};
/** Fixes float noise: fix(0.1 + 0.2, 0.1) === 0.3. */
export const fixTo = (x: number, step: number): number => Number(x.toFixed(Math.min(decimals(step), 10)));

/** Every food in grams can be counted in ounces, so no food stores them. Last in the list: nothing starts in ounces by itself. */
const OUNCE: UnitOption = { id: 'oz', label: 'oz', plural: 'oz', base_amount: 28.35, grams: 28.35, step: 0.5 };

export function unitOptions(food: Food): UnitOption[] {
  const mass = isMassUnit(food.serving_unit);
  const base: UnitOption = {
    id: food.serving_unit, label: food.serving_unit, plural: food.serving_unit,
    base_amount: 1, step: mass ? 'mass' : 0.5,
  };
  const portions = food.portions.filter((p) => p.base_amount > 0).map<UnitOption>((p) => ({
    id: p.label, label: p.label, plural: p.plural ?? p.label,
    base_amount: p.base_amount, grams: p.grams, step: p.step && p.step > 0 ? p.step : 0.5,
  }));
  const ounces = food.serving_unit === 'g' && !portions.some((p) => p.id === OUNCE.id);
  return ounces ? [base, ...portions, OUNCE] : [base, ...portions];
}

/** One whole serving of a food that is counted: 1 piece, or the 72 g its cone weighs. */
export const oneServing = (food: Food): number => (food.serving_size > 0 ? food.serving_size : 1);
/** How much of a food to start with when nothing says how much: 100 g, 5 g of what is used by the gram, else one. */
export const usualQuantity = (food: Food, unit: UnitOption): number =>
  (unit.step === 'mass' ? (byTheGram(food.name) ? 5 : 100) : unit.id === food.serving_unit ? oneServing(food) : 1);

export function stepFor(step: number | 'mass', quantity: number, direction: 1 | -1): number {
  if (step !== 'mass') return step;
  if (direction < 0) return quantity <= 50 ? 5 : quantity <= 200 ? 10 : 25;
  return quantity < 50 ? 5 : quantity < 200 ? 10 : 25;
}

/** To the nearest step. Below half a step the amount stays what it is: 2 g is 0.07 slice, not a whole one. Never 0, never above the limit. */
export function roundToStep(q: number, step: number): number {
  if (!(step > 0)) return q;
  const steps = Math.round(q / step);
  if (steps > 0) return Math.min(MAX_QUANTITY, fixTo(steps * step, step));
  return q > 0 ? Math.max(0.01, Number(q.toFixed(q >= 1 ? 1 : 2))) : step;
}

const stepNumber = (u: UnitOption): number => (u.step === 'mass' ? 5 : u.step);

export function convertQuantity(item: MealItem, to: UnitOption): MealItem {
  if (!(to.base_amount > 0)) return item;
  if (to.label === item.unit && to.base_amount === item.unit_base_amount) return item;
  const amount = item.quantity * item.unit_base_amount;
  const step = stepNumber(to);
  return {
    ...item,
    quantity: roundToStep(amount / to.base_amount, step),
    unit: to.label, unit_plural: to.plural, unit_base_amount: to.base_amount,
    unit_grams: to.grams, unit_step: step,
  };
}

export function itemFromFood(food: Food, unit: UnitOption, quantity: number): MealItem {
  return {
    food_id: food.id, food_name: food.name, quantity,
    unit: unit.label, unit_plural: unit.plural, unit_base_amount: unit.base_amount,
    unit_grams: unit.grams, unit_step: stepNumber(unit),
    base: {
      serving_size: food.serving_size, serving_unit: food.serving_unit,
      calories: food.calories, protein: food.protein, carbs: food.carbs, fats: food.fats,
    },
  };
}

/**
 * What a coach typed in the quantity field, kept to the 2 decimals the screen and the phone show. null for anything that
 * isn't an amount above 0 and up to MAX_QUANTITY, so an emptied field never puts 0 or NaN in the plan.
 */
export function parseQuantity(text: string): number | null {
  const n = readNumber(text);
  const q = n === null ? 0 : Math.round(n * 100) / 100;
  return q > 0 && q <= MAX_QUANTITY ? q : null;
}

/**
 * Why a typed amount isn't taken, or null when it is (or nothing is typed). While `typing`, an amount that may still
 * become a good one ("0", "1/") gets no message yet.
 */
export function refusedQuantity(text: string, typing = false): string | null {
  if (!text.trim() || parseQuantity(text) !== null) return null;
  if ((readNumber(text) ?? 0) > MAX_QUANTITY) return `The most is ${MAX_QUANTITY.toLocaleString('en-US')}.`;
  return typing && /^[\d.,/\s]*$/.test(text) ? null : 'Enter an amount above 0.';
}

/** The quantity after pressing + (1) or − (-1): the next multiple of the unit's step. "Less" stops at one step and never adds food; "more" stops at MAX_QUANTITY. */
export function stepQuantity(item: MealItem, direction: 1 | -1): number {
  const unitStep = isMassUnit(item.unit) ? 'mass' : item.unit_step && item.unit_step > 0 ? item.unit_step : 0.5;
  const step = stepFor(unitStep, item.quantity, direction);
  const steps = item.quantity / step;
  if (direction > 0) return Math.max(item.quantity, Math.min(MAX_QUANTITY, fixTo((Math.floor(steps + 1e-9) + 1) * step, step)));
  return Math.min(item.quantity, fixTo(Math.max(1, Math.ceil(steps - 1e-9) - 1) * step, step));
}

/**
 * The units to offer for an item already in a plan: the food's own units plus the item's current one.
 * When the food left the list, or is now measured in another base unit (pieces, then grams), its units don't fit the
 * item's saved values, so only the item's own units are offered.
 */
export function itemUnitOptions(item: MealItem, food: Food | undefined): UnitOption[] {
  const current: UnitOption = {
    id: item.unit, label: item.unit, plural: item.unit_plural ?? item.unit, base_amount: item.unit_base_amount,
    grams: item.unit_grams, step: isMassUnit(item.unit) ? 'mass' : item.unit_step ?? 0.5,
  };
  const fits = food && food.serving_unit === item.base.serving_unit;
  const known = fits ? unitOptions(food) : unitOptions({ serving_unit: item.base.serving_unit, portions: [] } as unknown as Food);
  // A list can't hold the same name twice, so the first of a repeated name wins.
  const options = known.filter((o, i) => known.findIndex((other) => other.id === o.id) === i);
  const at = options.findIndex((o) => o.id === current.id);
  if (at < 0) return [...options, current];
  return options.map((o, i) => (i === at ? current : o));
}
