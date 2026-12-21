// Draft comparison for the meal plan builder. Pure; relative imports only so `tsx --test` can run it.
import type { MealPlanDraft } from './types';
import { toPointer, toSaveMeals } from './plan-io';

const EPSILON = 1e-9;

function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= EPSILON;
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => same(v, b[i]));   // array order matters (item order is the plan)
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    // Key order is ignored, and an undefined value is the same as a missing key.
    const keys = Array.from(new Set(Object.keys(x).concat(Object.keys(y))));
    for (const k of keys) if (!same(x[k], y[k])) return false;
    return true;
  }
  return false;
}

/**
 * True when two drafts mean the same plan: item key order is ignored, numbers within 1e-9 are equal
 * (so 1 and 1.0, and float noise), and an undefined optional key equals a missing one. Array order,
 * titles, targets (null is not 0) and the diet all count. Two nulls are equal.
 */
export function draftsEqual(a: MealPlanDraft | null, b: MealPlanDraft | null): boolean {
  return same(a, b);
}

const published = (d: MealPlanDraft) => ({ pointer: JSON.parse(toPointer(d)), meals: toSaveMeals(d) });

/**
 * True when two drafts would publish the same plan (same pointer, same rows). Unlike draftsEqual this survives
 * a publish round trip: an empty title becoming the default title, trailing spaces, a fractional calorie target.
 * Used for dirty, restore, follow and autosave decisions. Two nulls are equal.
 */
export function samePlan(a: MealPlanDraft | null, b: MealPlanDraft | null): boolean {
  if (a === null || b === null) return a === b;
  return same(published(a), published(b));
}
