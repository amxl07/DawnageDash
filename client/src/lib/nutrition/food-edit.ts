// The "Edit food" form: filled from a food, checked, and turned into the columns that changed. Pure; relative imports only.
import { emptyCustomFood, type CustomFoodForm } from './custom-food';
import { calorieWords, checkFood } from './food-checks';
import { foodRowOf, verifyBlock, type CheckedList } from './food-page';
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
    /** Something to double-check; saving is still allowed. */
    warning: string | null;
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

/** A change to a row of the units editor. A weight that only repeated the amount (g and ml foods) follows it. */
export function changeUnit(row: UnitRow, patch: Partial<UnitRow>, servingUnit: string): UnitRow {
  const next = { ...row, ...patch };
  if (patch.amount !== undefined && isMassUnit(servingUnit) && row.grams === row.amount && (servingUnit === 'g' || row.amount !== '')) next.grams = patch.amount;
  return next;
}

const tenth = (v: number) => Math.round(v * 10) / 10;
const above0 = (value: string): number | null => { const n = readNumber(value); return n !== null && n > 0 ? n : null; };
const GRAMS_THERE = 'Grams are already there. Name a household unit.';

function labelError(label: string, servingUnit: string): string | null {
  const l = label.toLowerCase();
  if (l === 'g' || l === 'ml') return GRAMS_THERE;
  return l === servingUnit.toLowerCase() ? `“${label}” is already there. Name a household unit.` : null;
}

/** The units editor's rows as portions. */
function rowUnits(food: Food, rows: UnitRow[], before: UnitRow[], errors: EditErrors): FoodPortion[] {
  const seen = new Set<string>();
  return rows.map((row, i) => {
    const label = row.label.trim();
    const amount = above0(row.amount);
    const grams = row.grams.trim() ? above0(row.grams) : undefined;
    const step = row.step.trim() ? above0(row.step) : undefined;
    const wrong = !label ? 'Name the unit, for example katori.'
      : seen.has(label.toLowerCase()) ? 'Another unit has this name.' : labelError(label, food.serving_unit);
    seen.add(label.toLowerCase());
    // A row nobody touched is the food's own unit, to the last decimal.
    if (row.from !== null && JSON.stringify(row) === JSON.stringify(before[row.from])) return food.portions[row.from];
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
  // The weight: typed for a counted food; the amount itself in grams; in ml only while the old one still holds.
  const grams = !mass ? value ?? undefined
    : food.serving_unit === 'g' ? base
      : was?.base_amount === base ? was.grams : was?.grams === was?.base_amount && was ? base : undefined;
  return [{
    label, ...(was?.plural && was.label === label ? { plural: was.plural } : {}), base_amount: base,
    ...(grams ? { grams } : {}), ...(was?.step ? { step: was.step } : {}),
  }];
}

/**
 * The form against the food it was filled from. Only what was changed is checked and sent, so what the form doesn't show,
 * or shows rounded or empty, stays as it is. A coach's change is always unverified (row security asks for it); an admin's
 * keeps a verified food verified only while it passes the check.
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
    const value = key === 'calories' ? Math.round(n) : tenth(n);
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
    else if (food.verified) {
      unverified = verifyBlock(next, list, food);
      if (unverified) patch.verified = false;
    }
  }
  return {
    ok: true, patch, unverified,
    warning: numbersChanged && flags.includes('calorie_mismatch') ? `${calorieWords(next.calories, next.protein, next.carbs, next.fats)} Check the numbers.` : null,
  };
}
