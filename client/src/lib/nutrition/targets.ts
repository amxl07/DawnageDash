import type { Targets } from './types';

export function targetBand(planned: number, target: number): { status: 'on' | 'near' | 'off'; difference: number } {
  const difference = Math.round((planned - target) * 100) / 100;
  const ratio = target === 0 ? (planned === 0 ? 0 : Infinity) : Math.abs(planned - target) / target;
  const status = ratio <= 0.05 ? 'on' : ratio <= 0.1 ? 'near' : 'off';
  return { status, difference };
}

export interface TargetsForm { calories: string; protein: string; carbs: string; fats: string }
export type TargetsResult = { ok: true; targets: Targets } | { ok: false; errors: Partial<Record<keyof TargetsForm, string>> };

/** "1,750" is 1750 and "180,5" is 180.5: a comma before exactly three digits separates thousands, otherwise it is a decimal comma. */
function typedNumber(text: string): number | null {
  const t = text.trim().replace(/^(\d{1,2}),(\d{3})$/, '$1$2').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Calories as typed, rounded to a whole number; null when empty, 0 or not a number. */
export function readCalories(text: string): number | null {
  const n = Math.round(typedNumber(text) ?? 0);
  return n >= 1 && n <= 20000 ? n : null;
}

/** Checks the targets a coach typed. Calories can't be empty or 0: such a plan couldn't be saved or restored. */
export function readTargets(form: TargetsForm): TargetsResult {
  const errors: Partial<Record<keyof TargetsForm, string>> = {};
  const calories = readCalories(form.calories) ?? 0;
  if (!calories) errors.calories = 'Enter the calories for the day, for example 1750.';
  const optional = (key: 'protein' | 'carbs' | 'fats'): number | null => {
    if (!form[key].trim()) return null;
    const n = typedNumber(form[key]);
    if (n === null || n <= 0 || n > 2000) errors[key] = 'Enter grams above 0, or leave it empty.';
    return n;
  };
  const targets = { calories, protein: optional('protein'), carbs: optional('carbs'), fats: optional('fats') };
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, targets };
}
