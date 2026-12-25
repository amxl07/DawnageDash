// The "Add a custom food" form, checked and turned into a food to save. Pure; relative imports only.
import type { CustomFoodInput } from '../../hooks/useFoods';
import { calorieWords, checkFood } from './food-checks';
import { baseAmount } from './food-page';
import { readNumber } from './numbers';
import type { DietTag } from './types';
import { isMassUnit } from './units';

export interface CustomFoodForm {
  name: string;
  /** What the numbers are for: 100 g of the food, or one piece. */
  basis: '100g' | 'piece';
  calories: string; protein: string; carbs: string; fats: string;
  diet: DietTag | '';
  /** An optional household unit, for example "cup", and its weight in grams. */
  unitLabel: string; unitGrams: string;
}
export type CustomFoodErrors = Partial<Record<'name' | 'calories' | 'protein' | 'carbs' | 'fats' | 'diet' | 'unitLabel' | 'unitGrams', string>>;
export type CustomFoodResult =
  | { ok: true; input: CustomFoodInput; /** Something to double-check; saving is still allowed. */ warning: string | null }
  | { ok: false; errors: CustomFoodErrors };

export const emptyCustomFood = (name = ''): CustomFoodForm => ({
  name, basis: '100g', calories: '', protein: '', carbs: '', fats: '', diet: '', unitLabel: '', unitGrams: '',
});

/** Why "g", "ml" or the base unit itself can't be the name of a unit, in words that are true for the food. */
export function labelError(label: string, servingUnit: string): string | null {
  const l = label.toLowerCase();
  const base = servingUnit.toLowerCase();
  const household = 'Name a household unit.';
  if (l === base) return `${l === 'g' ? 'Grams are' : l === 'ml' ? 'ml is' : `“${label}” is`} already there. ${household}`;
  if (l !== 'g' && l !== 'ml') return null;
  const is = isMassUnit(servingUnit)
    ? `measured in ${base === 'g' ? 'grams' : base}`
    : `counted in ${baseAmount(2, servingUnit).replace(/^2 /, '')}`;
  return `This food is ${is}, not ${l === 'g' ? 'grams' : 'ml'}. ${household}`;
}

export function buildCustomFood(form: CustomFoodForm): CustomFoodResult {
  const errors: CustomFoodErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'Enter a name.';
  const numbers = { calories: readNumber(form.calories), protein: readNumber(form.protein), carbs: readNumber(form.carbs), fats: readNumber(form.fats) };
  (Object.keys(numbers) as (keyof typeof numbers)[]).forEach((k) => {
    if (numbers[k] === null) errors[k] = 'Enter a number, 0 or more.';
  });
  if (!form.diet) errors.diet = 'Choose one, so the diet warnings work.';

  const piece = form.basis === 'piece';
  const servingUnit = piece ? 'piece' : 'g';
  const label = form.unitLabel.trim();
  const grams = form.unitGrams.trim() ? readNumber(form.unitGrams) : null;
  if (form.unitGrams.trim() && !(grams && grams > 0)) errors.unitGrams = 'Enter the weight in grams.';
  else if (!piece && label && grams === null) errors.unitGrams = 'Enter the weight in grams.';
  if (!label && form.unitGrams.trim()) errors.unitLabel = 'Name the unit, for example cup.';
  const wrong = !piece && label ? labelError(label, servingUnit) : null;
  if (wrong) errors.unitLabel = wrong;

  const row = { name, serving_size: piece ? 1 : 100, serving_unit: servingUnit, ...numbers };
  const flags = Object.keys(errors).length === 0 ? checkFood(row) : [];
  if (flags.includes('impossible_macros')) errors.protein = "Protein, carbs and fat can't add up to more than 100 g in 100 g.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const n = numbers as Record<keyof typeof numbers, number>;
  // A unit with the base unit's own name would appear twice in the unit list.
  const hasUnit = label !== '' && label.toLowerCase() !== servingUnit;
  return {
    ok: true,
    warning: flags.includes('calorie_mismatch')
      ? `${calorieWords(n.calories, n.protein, n.carbs, n.fats)} Check the numbers.` : null,
    input: {
      name, serving_size: row.serving_size, serving_unit: servingUnit, ...n, diet_tag: form.diet as DietTag,
      portions: hasUnit ? [{ label, base_amount: piece ? 1 : grams!, ...(grams ? { grams } : {}) }] : [],
    },
  };
}
