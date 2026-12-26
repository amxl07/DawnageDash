import { calorieWords } from './food-checks';
import { readNumber } from './numbers';
import type { Targets } from './types';

export function targetBand(planned: number, target: number): { status: 'on' | 'near' | 'off'; difference: number } {
  const difference = Math.round((planned - target) * 100) / 100;
  const ratio = target === 0 ? (planned === 0 ? 0 : Infinity) : Math.abs(planned - target) / target;
  const status = ratio <= 0.05 ? 'on' : ratio <= 0.1 ? 'near' : 'off';
  return { status, difference };
}

export interface TargetsForm { calories: string; protein: string; carbs: string; fats: string }
export type TargetsResult = { ok: true; targets: Targets } | { ok: false; errors: Partial<Record<keyof TargetsForm, string>> };

/** Calories as typed, rounded to a whole number; null when empty, 0 or not a number. */
export function readCalories(text: string): number | null {
  const n = Math.round(readNumber(text) ?? 0);
  return n >= 1 && n <= 20000 ? n : null;
}

/** Checks the targets a coach typed. Calories can't be empty or 0: such a plan couldn't be saved or restored. */
export function readTargets(form: TargetsForm): TargetsResult {
  const errors: Partial<Record<keyof TargetsForm, string>> = {};
  const calories = readCalories(form.calories) ?? 0;
  if (!calories) errors.calories = 'Enter the calories for the day, for example 1750.';
  const optional = (key: 'protein' | 'carbs' | 'fats'): number | null => {
    if (!form[key].trim()) return null;
    const n = readNumber(form[key]);
    if (n === null || n <= 0 || n > 2000) errors[key] = 'Enter grams above 0, or leave it empty.';
    return n;
  };
  const targets = { calories, protein: optional('protein'), carbs: optional('carbs'), fats: optional('fats') };
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, targets };
}

/** Outside these a day's calories are more likely a missing or extra digit than a plan. */
const DAY = { low: 800, high: 6000 };
/** "175 kcal, which is very low for a whole day." null for calories that a plan can have. */
export function caloriesWarning(calories: number): string | null {
  const word = calories < DAY.low ? 'low' : calories > DAY.high ? 'high' : null;
  return word && `${calories.toLocaleString('en-US')} kcal, which is very ${word} for a whole day.`;
}

const KCAL = { protein: 4, carbs: 4, fats: 9 } as const;
const MACRO_WORDS = { protein: 'protein', carbs: 'carbs', fats: 'fat' } as const;
/** What is odd about targets that can be saved: the calories, or macros that don't fit them. null when nothing is. */
export function targetsWarning(targets: Targets): string | null {
  const { calories, protein, carbs, fats } = targets;
  const low = caloriesWarning(calories);
  if (low) return low.replace(', which', '');
  if (protein !== null && carbs !== null && fats !== null) {
    return Math.abs(4 * protein + 4 * carbs + 9 * fats - calories) > 0.15 * calories ? calorieWords(calories, protein, carbs, fats) : null;
  }
  const given = (['protein', 'carbs', 'fats'] as const).filter((k) => targets[k] !== null);
  const sum = given.reduce((total, k) => total + KCAL[k] * targets[k]!, 0);
  if (sum <= 1.1 * calories) return null;
  return `The ${given.map((k) => MACRO_WORDS[k]).join(' and ')} alone ${given.length === 1 ? 'comes' : 'come'} to about ${Math.round(sum)} kcal, more than ${calories}.`;
}
