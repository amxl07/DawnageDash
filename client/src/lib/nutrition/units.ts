import type { Food, MealItem } from './types';

export interface UnitOption { id: string; label: string; plural: string; base_amount: number; grams?: number; step: number | 'mass' }

export const isMassUnit = (unit: string): boolean => unit === 'g' || unit === 'ml';

const decimals = (n: number): number => {
  const s = String(n);
  return s.includes('.') ? s.split('.')[1].length : 0;
};
/** Fixes float noise: fix(0.1 + 0.2, 0.1) === 0.3. */
export const fixTo = (x: number, step: number): number => Number(x.toFixed(Math.min(decimals(step), 10)));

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
  return [base, ...portions];
}

export function stepFor(step: number | 'mass', quantity: number, direction: 1 | -1): number {
  if (step !== 'mass') return step;
  if (direction < 0) return quantity <= 50 ? 5 : quantity <= 200 ? 10 : 25;
  return quantity < 50 ? 5 : quantity < 200 ? 10 : 25;
}

export function roundToStep(q: number, step: number): number {
  if (!(step > 0)) return q;
  return fixTo(Math.max(step, Math.round(q / step) * step), step);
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
