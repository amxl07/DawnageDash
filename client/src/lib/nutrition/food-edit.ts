// The "Edit food" form: filled from a food, checked, and turned into the columns that changed. Pure; relative imports only.
import { emptyCustomFood, type CustomFoodForm } from './custom-food';
import { checkFood } from './food-checks';
import { baseAmount, foodRowOf, verifyBlock, type CheckedList } from './food-page';
import { readNumber } from './numbers';
import type { Food, FoodNumber, FoodPortion } from './types';
import { isMassUnit } from './units';

export interface UnitRow {
  label: string; plural: string; amount: string; grams: string; step: string;
  /** Which of the food's units this row was made from; null for a new one. */
  from: number | null;
}
export interface FoodEditForm extends CustomFoodForm {
  /** Only for a food that has no amount for its numbers. */
  size: string;
  /** The units editor (admins). A coach's one unit is in unitLabel and unitGrams, as in the add form. */
  units: UnitRow[];
}
export type EditErrors = Record<string, string>;
export type EditResult =
  | {
    ok: true;
    /** The columns to write; empty when nothing changed. */
    patch: Record<string, unknown>;
    /** The food as it would be saved. */
    next: Food;
    /** Why an admin's change takes the "verified" off. */
    unverified: string | null;
  }
  | { ok: false; errors: EditErrors };

export const emptyUnit = (): UnitRow => ({ label: '', plural: '', amount: '', grams: '', step: '', from: null });

/** Admins edit every unit; a coach the one there may be, and several are kept as they are. */
export const unitMode = (food: Food, admin: boolean): 'rows' | 'one' | 'kept' => (admin ? 'rows' : food.portions.length > 1 ? 'kept' : 'one');

const text = (n: number | undefined): string => (n === undefined ? '' : String(n));
const NUMBERS = ['calories', 'protein', 'carbs', 'fats'] as const;

export function editForm(food: Food): FoodEditForm {
  const have = (key: FoodNumber) => (food.missing?.includes(key) ? '' : String(food[key]));
  const [unit] = food.portions;
  return {
    ...emptyCustomFood(food.name),
    basis: isMassUnit(food.serving_unit) ? '100g' : 'piece',
    calories: have('calories'), protein: have('protein'), carbs: have('carbs'), fats: have('fats'),
    diet: food.diet_tag ?? '',
    unitLabel: unit?.label ?? '',
    // What the one field means: the amount in g or ml, or else the weight of one unit.
    unitGrams: text(isMassUnit(food.serving_unit) ? unit?.base_amount : unit?.grams),
    size: '',
    units: food.portions.map((p, from) => ({ label: p.label, plural: p.plural ?? '', amount: String(p.base_amount), grams: text(p.grams), step: text(p.step), from })),
  };
}

/** The columns have two decimals. */
const hundredth = (v: number) => Math.round(v * 100) / 100;
const above0 = (value: string): number | null => { const n = readNumber(value); return n !== null && n > 0 ? n : null; };
/** Why "g", "ml" or the base unit itself can't be the name of a unit, in words that are true for the food. */
function labelError(label: string, servingUnit: string): string | null {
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

/**
 * The units editor's rows as portions. A weight is typed only for a counted food: in grams it is the amount, and in ml none
 * is offered, so there it follows the amount once that changes and is otherwise left as it was.
 */
function rowUnits(food: Food, rows: UnitRow[], before: UnitRow[], errors: EditErrors): FoodPortion[] {
  const mass = isMassUnit(food.serving_unit);
  const names = rows.map((row) => row.label.trim().toLowerCase());
  const untouched = rows.map((row) => row.from !== null && JSON.stringify(row) === JSON.stringify(before[row.from]));
  return rows.map((row, i) => {
    // A row nobody touched is the food's own unit, to the last decimal.
    if (untouched[i]) return food.portions[row.from!];
    const label = row.label.trim();
    const amount = above0(row.amount);
    const step = row.step.trim() ? above0(row.step) : undefined;
    const kept = row.from !== null && row.amount === before[row.from].amount;
    const grams = !mass ? (row.grams.trim() ? above0(row.grams) : undefined)
      : kept ? food.portions[row.from!].grams
        : food.serving_unit === 'g' ? amount ?? undefined : undefined;
    // Of two rows with one name, the changed one is told: an earlier one, or one nobody touched, had it first.
    const taken = names.some((name, at) => at !== i && name === names[i] && (at < i || untouched[at]));
    const wrong = !label ? 'Name the unit, for example katori.' : taken ? 'Another unit has this name.' : labelError(label, food.serving_unit);
    if (wrong) errors[`units.${i}.label`] = wrong;
    if (amount === null) errors[`units.${i}.amount`] = 'Enter an amount above 0.';
    if (grams === null) errors[`units.${i}.grams`] = 'Enter the weight in grams, or leave it empty.';
    if (step === null) errors[`units.${i}.step`] = 'Enter a step above 0, or leave it empty.';
    const plural = row.plural.trim();
    return { label, ...(plural ? { plural } : {}), base_amount: amount ?? 0, ...(grams ? { grams } : {}), ...(step ? { step } : {}) };
  });
}

/** The coach's one unit, checked as the add form checks it. */
function oneUnit(food: Food, form: FoodEditForm, errors: EditErrors): FoodPortion[] {
  const was = food.portions[0];
  const mass = isMassUnit(food.serving_unit);
  const label = form.unitLabel.trim();
  const value = form.unitGrams.trim() ? above0(form.unitGrams) : undefined;
  if (value === null || (mass && label && value === undefined)) errors.unitGrams = food.serving_unit === 'ml' ? 'Enter the amount in ml.' : 'Enter the weight in grams.';
  if (!label && form.unitGrams.trim()) errors.unitLabel = 'Name the unit, for example cup.';
  const wrong = label ? labelError(label, food.serving_unit) : null;
  if (wrong) errors.unitLabel = wrong;
  if (!label) return [];

  const base = mass ? value ?? 0 : was?.base_amount ?? 1;
  // The weight: typed for a counted food; the amount itself in grams; in ml only while the amount is the same.
  const grams = !mass ? value ?? undefined
    : food.serving_unit === 'g' ? base
      : was?.base_amount === base ? was.grams : undefined;
  return [{
    label, ...(was?.plural && was.label === label ? { plural: was.plural } : {}), base_amount: base,
    ...(grams ? { grams } : {}), ...(was?.step ? { step: was.step } : {}),
  }];
}

/**
 * The form against the food it was filled from. Only what was changed is checked and sent, so what the form doesn't show,
 * or shows rounded or empty, stays as it is. A coach's change is always unverified (row security asks for it); an admin's
 * takes "verified" off whenever the food as saved doesn't pass the check, also one that wasn't verified when it was read:
 * someone may have verified it since.
 */
export function buildEdit(food: Food, form: FoodEditForm, { admin, list }: { admin: boolean; list: CheckedList }): EditResult {
  const before = editForm(food);
  const errors: EditErrors = {};
  const patch: Record<string, unknown> = {};
  const changed = (key: keyof FoodEditForm) => JSON.stringify(form[key]) !== JSON.stringify(before[key]);
  const next: Food = { ...food };
  const missing = new Set(food.missing);

  if (changed('name')) {
    const name = form.name.trim();
    if (!name) errors.name = 'Enter a name.';
    else if (name !== food.name) next.name = patch.name = name;
  }
  if (changed('size') && form.size.trim()) {
    const size = above0(form.size);
    if (size === null) errors.size = 'Enter an amount above 0.';
    else { next.serving_size = patch.serving_size = size; missing.delete('serving_size'); }
  }
  for (const key of NUMBERS) {
    if (!changed(key)) continue;
    const n = readNumber(form[key]);
    if (n === null) { errors[key] = 'Enter a number, 0 or more.'; continue; }
    const value = key === 'calories' ? Math.round(n) : hundredth(n);
    if (value === food[key] && !missing.has(key)) continue;
    next[key] = patch[key] = value;
    missing.delete(key);
  }
  if (changed('diet') && form.diet) next.diet_tag = patch.diet_tag = form.diet;

  const mode = unitMode(food, admin);
  const unitsChanged = mode === 'rows' ? changed('units') : mode === 'one' && (changed('unitLabel') || changed('unitGrams'));
  if (unitsChanged) {
    const portions = mode === 'rows' ? rowUnits(food, form.units, before.units, errors) : oneUnit(food, form, errors);
    if (JSON.stringify(portions) !== JSON.stringify(food.portions)) next.portions = patch.portions = portions;
  }

  next.missing = missing.size ? Array.from(missing) : undefined;
  const numbersChanged = ['serving_size', ...NUMBERS].some((key) => key in patch);
  const flags = checkFood(foodRowOf(next));
  if (numbersChanged && !errors.protein && flags.includes('impossible_macros') && NUMBERS.every((key) => next[key] >= 0)) {
    errors.protein = `Protein, carbs and fat can't add up to more than 100 g in 100 ${next.serving_unit === 'ml' ? 'ml' : 'g'}.`;
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  let unverified: string | null = null;
  if (Object.keys(patch).length) {
    if (!admin) patch.verified = false;
    else {
      const reason = verifyBlock(next, list, food);
      if (reason) patch.verified = false;
      if (food.verified) unverified = reason;
    }
  }
  return { ok: true, patch, next, unverified };
}
