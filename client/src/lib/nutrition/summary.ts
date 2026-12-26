// The numbers and sentences the builder shows, so components never calculate. Pure; relative imports only.
import { amountDoubt, amountWords } from './amount-check';
import { dayNutrients, itemNutrients, roundNutrients } from './compute';
import { amountLabel } from './describe';
import { scalePlan } from './scale';
import { targetBand } from './targets';
import type { ClientDiet, LegacyMeal, Meal, MealItem, MealKey, Nutrients } from './types';

/** Diet names as the dashboard writes them (the saved values are ClientDiet). */
export const DIET_LABELS: Record<ClientDiet, string> = { Vegetarian: 'Vegetarian', Eggetarian: 'Eggetarian', 'Non-Vegetarian': 'Non-vegetarian' };

/** Meal names as the dashboard writes them (the saved meal_type values are MEAL_TYPES). */
export const MEAL_LABELS: Record<MealKey, string> = {
  breakfast: 'Breakfast', mid_morning_snack: 'Mid-morning snack', lunch: 'Lunch', evening_snack: 'Evening snack', dinner: 'Dinner',
};

const MINUS = '−';
/** "1,626": whole calories with a thousands separator. */
export const formatKcal = (n: number): string => Math.round(n).toLocaleString('en-US');
/** "1.5", "2", "62.25": at most 2 decimals, no trailing zeros. */
export const formatAmount = (n: number): string => String(Math.round(n * 100) / 100);
/** "+46", "−1.8", "0". */
export const signedAmount = (n: number): string => (n === 0 ? '0' : `${n > 0 ? '+' : MINUS}${formatAmount(Math.abs(n))}`);

/** "P 12.6 · C 0.8 · F 9.6" (1 decimal on a food row, whole grams on a meal). */
export const macroLine = (n: Nutrients, digits: 0 | 1): string =>
  `P ${n.protein.toFixed(digits)} · C ${n.carbs.toFixed(digits)} · F ${n.fats.toFixed(digits)}`;

/** A meal's calories as a whole percentage of the day; null when the day has none. */
export const shareOfDay = (mealKcal: number, dayKcal: number): number | null => (dayKcal > 0 ? Math.round((mealKcal / dayKcal) * 100) : null);

const NOT_LISTED = 'Not listed';
/** A written meal's numbers exactly as saved. kcal is null when it was never listed (show "Not listed"). */
export function legacyNumbers(l: LegacyMeal): { kcal: string | null; macros: string } {
  const show = (v: number | null) => (v === null ? NOT_LISTED : formatAmount(v));
  return {
    kcal: l.calories === null ? null : l.calories.toLocaleString('en-US'),
    macros: l.protein === null && l.carbs === null && l.fats === null
      ? `P, C and F: ${NOT_LISTED}`
      : `P ${show(l.protein)} · C ${show(l.carbs)} · F ${show(l.fats)}`,
  };
}

/** Owns up to written meals that never listed calories: they count as 0 in the day's total. null when there are none. */
export function missingCalories(meals: Meal[]): string | null {
  const missing = meals.filter((m) => m.legacy && m.legacy.calories === null);
  if (missing.length === 0) return null;
  return missing.length === 1
    ? `${MEAL_LABELS[missing[0].key]} lists no calories, so it is not in this total.`
    : `${missing.length} meals list no calories, so they are not in this total.`;
}

// ---------------------------------------------------------------- targets

/** The bar runs to 115% of the target, so the target marker sits at 1 / 1.15 = 87%. */
const BAR_MAX = 1.15;
export interface TargetNote { status: 'on' | 'near' | 'off' | 'none'; note: string; /** Bar length, 0 to 1. */ fill: number }

/** "124 kcal under", "12 g over", "On target (+46 kcal)". Works from the whole number on screen, so the sums add up for the reader. */
export function targetNote(planned: number, target: number | null, unit: 'kcal' | 'g'): TargetNote {
  if (target === null) return { status: 'none', note: 'No target set', fill: 0 };
  const { status, difference } = targetBand(Math.round(planned), target);
  const d = Math.round(difference);
  const note = status !== 'on' ? `${formatKcal(Math.abs(d))} ${unit} ${d < 0 ? 'under' : 'over'}`
    : d === 0 ? 'On target' : `On target (${d > 0 ? '+' : MINUS}${formatKcal(Math.abs(d))} ${unit})`;
  return { status, note, fill: target > 0 ? Math.min(planned / target, BAR_MAX) / BAR_MAX : planned > 0 ? 1 : 0 };
}

/** 1.8 g per kg of body weight, rounded to 5 g. Only a suggestion; null when the weight isn't known. */
export const suggestProtein = (weightKg: number | null): number | null =>
  (weightKg !== null && weightKg > 0 ? Math.round((1.8 * weightKg) / 5) * 5 : null);

// ---------------------------------------------------------------- scaling

/** "1,626 → 1,748 kcal (+8%). Protein 97 → 105 g." */
export function scaleSummary(before: Nutrients, after: Nutrients): string {
  const ratio = before.calories > 0 ? after.calories / before.calories - 1 : 0;
  const pct = Math.round(Math.abs(ratio) * 100);
  const change = pct === 0 ? '0%' : `${ratio > 0 ? '+' : MINUS}${pct}%`;
  return `${formatKcal(before.calories)} → ${formatKcal(after.calories)} kcal (${change}). Protein ${Math.round(before.protein)} → ${Math.round(after.protein)} g.`;
}

/** Shown when the scaled plan has less than 95% of the protein target. */
export function proteinWarning(protein: number, target: number | null): string | null {
  if (target === null || protein >= target * 0.95) return null;
  return `Protein will be ${Math.max(1, Math.round(target - protein))} g short. Add a protein food or swap a carb.`;
}

/** Shown when the scaled plan is still more than 5% away from the calories asked for. */
export function scaleMiss(calories: number, target: number): string | null {
  if (targetBand(calories, target).status === 'on') return null;
  const d = Math.round(calories) - target;
  return `This is as close as rounding and locked foods allow: ${formatKcal(calories)} kcal, ${formatKcal(Math.abs(d))} kcal ${d < 0 ? 'under' : 'over'} the target.`;
}

/** Why scaling these meals changes nothing, or null when it does change something. */
export function scaleBlocked(meals: Meal[], target: number): string | null {
  if (scalePlan(meals, target).changes.length > 0) return null;
  const items = meals.filter((m) => !m.legacy).flatMap((m) => m.items);
  if (items.length === 0) {
    return meals.some((m) => m.legacy) ? 'Written meals keep their saved numbers, so there is nothing to scale. Convert them to items first.' : 'Add some foods first, then scale them.';
  }
  const free = items.filter((i) => !i.locked);
  if (free.length === 0) return 'Every food is locked. Unlock one to scale it.';
  const fixed = dayNutrients(meals).calories - free.reduce((sum, i) => sum + itemNutrients(i).calories, 0);
  if (fixed >= target) return `Locked foods and written meals already add up to ${formatKcal(fixed)} kcal, so there is no room to scale to ${formatKcal(target)}.`;
  return 'This is already as close as rounding allows.';
}

export interface ScalePreviewResult {
  /** The meals after scaling (the same meals when blocked). */
  meals: Meal[];
  summary: string;
  /** Every amount that changes, as text: "200 ml" to "215 ml". */
  changes: {
    id: string; name: string; /** Set only when the same food changes twice, to tell the lines apart. */ meal: string | null; from: string; to: string;
    /** The new amount looks like a mistake, and the old one didn't. */
    check: boolean;
  }[];
  blocked: string | null;
  miss: string | null;
  protein: string | null;
}

/** Everything the scale preview shows, for the whole day or one meal (pass that meal alone, and no protein target). */
export function scalePreview(meals: Meal[], target: number, proteinTarget: number | null): ScalePreviewResult {
  const scaled = scalePlan(meals, target);
  const before = dayNutrients(meals);
  const after = dayNutrients(scaled.meals);
  const blocked = scaleBlocked(meals, target);
  return {
    meals: scaled.meals,
    summary: scaleSummary(before, after),
    changes: scaled.changes.map((c) => {
      const item = scaled.meals.find((m) => m.key === c.key)!.items[c.index];
      const twice = scaled.changes.filter((other) => other.food_name === c.food_name).length > 1;
      return { id: `${c.key}-${c.index}`, name: c.food_name, meal: twice ? MEAL_LABELS[c.key] : null, from: amountLabel(item, c.from), to: amountLabel(item, c.to), check: !!amountDoubt(item, target) && !amountDoubt({ ...item, quantity: c.from }, target) };
    }),
    blocked,
    miss: blocked ? null : scaleMiss(after.calories, target),
    protein: blocked ? null : proteinWarning(after.protein, proteinTarget),
  };
}

/** What replacing a food does, for the coach to check first. The difference is between the two rounded numbers shown. */
export function replaceSummary(before: MealItem, after: MealItem): { from: string; to: string; calories: string; protein: string; check: string | null } {
  const [a, b] = [roundNutrients(itemNutrients(before)), roundNutrients(itemNutrients(after))];
  const change = Math.round((b.protein - a.protein) * 10) / 10;
  const doubt = amountDoubt(after);
  return {
    from: `${before.food_name}, ${amountLabel(before)}`,
    to: `${after.food_name}, ${amountLabel(after)}`,
    calories: `${formatKcal(a.calories)} → ${formatKcal(b.calories)} kcal`,
    protein: `Protein ${formatAmount(a.protein)} → ${formatAmount(b.protein)} g (${change === 0 ? 'no change' : `${signedAmount(change)} g`})`,
    check: doubt && `Check the amount: ${amountWords(after, doubt)}.`,
  };
}

/** The builder's status chip. */
export function planStatus(s: { dirty: boolean; storedLocally: boolean; justPublished: boolean; publishedOn: string | null; name: string | null }):
  { tone: 'neutral' | 'warning' | 'danger' | 'success'; label: string } {
  if (s.dirty) {
    return s.storedLocally
      ? { tone: 'warning', label: 'Unpublished changes · kept on this device' }
      : { tone: 'danger', label: 'Unpublished changes · not saved on this device' };
  }
  if (s.justPublished) return { tone: 'success', label: `Published just now · ${s.name ?? 'your client'} will see it in the app` };
  return { tone: 'neutral', label: s.publishedOn ? `Published ${s.publishedOn}` : 'Published' };
}
