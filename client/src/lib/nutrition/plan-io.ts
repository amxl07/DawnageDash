// Rows <-> builder draft, and template JSON <-> draft. Pure; relative imports only.
import type { ClientDiet, Meal, MealItem, MealKey, MealPlanDraft, SaveMealRow, Targets } from './types';
import { MEAL_KEYS, MEAL_TYPES } from './types';
import { dayNutrients, mealNutrients, roundNutrients } from './compute';
import { defaultMealTitle, mealDescription } from './describe';

/** The columns of public.meal_plans that the dashboard reads. Numerics may arrive as strings. */
export interface MealPlanRow {
  meal_type: string;
  day_of_week: string;
  description: string | null;
  calories: number | string | null;
  protein: number | string | null;
  carbs: number | string | null;
  fats: number | string | null;
  calories_target: number | string | null;
  diet_type: string | null;
  updated_at?: string | null;
  items?: MealItem[] | string | null;
}

export interface MealPointer {
  calories: number; dietType: ClientDiet; protein: number | null; carbs: number | null; fats: number | null;
}

const DIETS: ClientDiet[] = ['Vegetarian', 'Eggetarian', 'Non-Vegetarian'];
const num = (v: unknown): number => {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const optNum = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function parsePointer(raw: unknown): MealPointer | null {
  let p: unknown = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return null;
    try { p = JSON.parse(raw); } catch { return null; }
  }
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const o = p as Record<string, unknown>;
  const c = o.calories;
  const calories = typeof c === 'number' ? c : typeof c === 'string' && c.trim() ? Number(c) : NaN;
  if (!Number.isInteger(calories) || calories <= 0) return null;
  if (!DIETS.includes(o.dietType as ClientDiet)) return null;
  return { calories, dietType: o.dietType as ClientDiet, protein: optNum(o.protein), carbs: optNum(o.carbs), fats: optNum(o.fats) };
}

export function toPointer(draft: MealPlanDraft): string {
  const t = draft.targets;
  return JSON.stringify({ calories: Math.round(t.calories), dietType: draft.dietType, protein: t.protein, carbs: t.carbs, fats: t.fats });
}

const HYPHEN_SPELLING = 'Mid-Morning Snack';
/** Exact meal type names only, plus the one known hyphen spelling. */
const keyFromType = (t: unknown): { key: MealKey; exact: boolean } | null => {
  const s = String(t ?? '');
  const key = MEAL_KEYS.find((k) => MEAL_TYPES[k] === s);
  if (key) return { key, exact: true };
  return s === HYPHEN_SPELLING ? { key: 'mid_morning_snack', exact: false } : null;
};
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function validItem(x: unknown): x is MealItem {
  if (!rec(x) || typeof x.food_name !== 'string' || typeof x.unit !== 'string') return false;
  if (!fin(x.quantity) || x.quantity <= 0 || !fin(x.unit_base_amount) || x.unit_base_amount <= 0) return false;
  const b = x.base;
  return rec(b) && fin(b.serving_size) && fin(b.calories) && fin(b.protein) && fin(b.carbs) && fin(b.fats);
}
export const validItems = (v: unknown): v is MealItem[] => Array.isArray(v) && v.every(validItem);
const rowNum = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : num(v));
const emptyMeal = (key: MealKey): Meal => ({ key, title: '', items: [] });

function rowItems(raw: MealPlanRow['items']): MealItem[] | null {
  let v: unknown = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  return Array.isArray(v) ? (v as MealItem[]) : null;
}

/**
 * Which rows count mirrors mobile/src/hooks/usePlans.ts (fetchMealPlan): only rows whose
 * calories_target and diet_type equal the pointer's, then the 'Daily' rows if there are any,
 * else the legacy 'Monday' rows; if a meal type repeats, the last row wins. This keeps the
 * coach and the client looking at the same plan. Returns null when nothing matches.
 */
export function fromRows(rows: MealPlanRow[], pointer: MealPointer): MealPlanDraft | null {
  const own = rows.filter((r) => Number(r.calories_target) === pointer.calories && r.diet_type === pointer.dietType);
  const daily = own.filter((r) => r.day_of_week === 'Daily');
  const source = daily.length ? daily : own.filter((r) => r.day_of_week === 'Monday');
  if (!source.length) return null;
  const byKey = new Map<MealKey, MealPlanRow>();
  const exactKeys = new Set<MealKey>();
  for (const r of source) {
    const k = keyFromType(r.meal_type);
    if (!k) continue;
    if (k.exact) { byKey.set(k.key, r); exactKeys.add(k.key); } else if (!exactKeys.has(k.key)) byKey.set(k.key, r);
  }
  if (!byKey.size) return null;
  const meals = MEAL_KEYS.map((key): Meal => {
    const r = byKey.get(key);
    if (!r) return emptyMeal(key);
    const description = r.description ?? '';
    const legacy: Meal = { key, title: '', items: [], legacy: {
      description, calories: rowNum(r.calories), protein: rowNum(r.protein), carbs: rowNum(r.carbs), fats: rowNum(r.fats) } };
    const items = rowItems(r.items);
    if (!items) return legacy;   // text only: kept exactly as saved, never recalculated
    // §10.4: a plan shows exactly what was published. Items that are malformed, or whose numbers no longer
    // match the stored row, are shown as the stored text and numbers instead of being rebuilt.
    if (!validItems(items)) return legacy;
    const meal: Meal = { key, title: description.split('\n')[0].trim(), items };
    const n = roundNutrients(mealNutrients(meal));
    const l = legacy.legacy!;
    const same = l.calories !== null && l.protein !== null && l.carbs !== null && l.fats !== null
      && n.calories === l.calories && Math.abs(n.protein - l.protein) <= 0.05
      && Math.abs(n.carbs - l.carbs) <= 0.05 && Math.abs(n.fats - l.fats) <= 0.05;
    return same ? meal : legacy;
  });
  return {
    dietType: pointer.dietType,
    targets: { calories: pointer.calories, protein: pointer.protein, carbs: pointer.carbs, fats: pointer.fats },
    meals,
  };
}

function mealByKey(draft: MealPlanDraft, key: MealKey): Meal {
  return draft.meals.find((m) => m.key === key) ?? emptyMeal(key);
}

export function toSaveMeals(draft: MealPlanDraft): SaveMealRow[] {
  return MEAL_KEYS.map((key): SaveMealRow => {
    const meal = mealByKey(draft, key);
    const meal_type = MEAL_TYPES[key];
    if (meal.legacy) {
      const l = meal.legacy;
      return { meal_type, description: l.description, calories: l.calories, protein: l.protein, carbs: l.carbs, fats: l.fats, items: null };
    }
    if (!meal.items.length) {
      return { meal_type, description: meal.title.trim(), calories: 0, protein: 0, carbs: 0, fats: 0, items: [] };
    }
    const titled: Meal = { ...meal, title: meal.title.trim() || defaultMealTitle(meal.items) };
    return { meal_type, description: mealDescription(titled), ...roundNutrients(mealNutrients(meal)), items: meal.items };
  });
}

/**
 * What the client's plan is right after `draft` was saved, read from the rows save_meal_plan returned. When the rows
 * are missing or don't match the pointer, the draft itself is what was saved.
 */
export function publishedState(rows: MealPlanRow[], draft: MealPlanDraft): { draft: MealPlanDraft; pointer: MealPointer | null; publishedAt: string | null } {
  const pointer = parsePointer(toPointer(draft));
  const publishedAt = rows.reduce<string | null>((latest, r) => (r.updated_at && (!latest || r.updated_at > latest) ? r.updated_at : latest), null);
  return { draft: (pointer && fromRows(rows, pointer)) ?? draft, pointer, publishedAt };
}

// ---------------------------------------------------------------- templates

const rec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const V1_ALIASES: Record<MealKey, string[]> = {
  breakfast: ['breakfast'],
  mid_morning_snack: ['mid_morning_snack', 'midMorningSnack', 'mid_morning', 'midMorning'],
  lunch: ['lunch'],
  evening_snack: ['evening_snack', 'eveningSnack', 'evening'],
  dinner: ['dinner'],
};

function legacyFromV1(raw: unknown, key: MealKey): Meal {
  if (!rec(raw)) return emptyMeal(key);
  const description = typeof raw.name === 'string' ? raw.name : typeof raw.description === 'string' ? raw.description : '';
  const n = roundNutrients({ calories: num(raw.calories), protein: num(raw.protein), carbs: num(raw.carbs), fats: num(raw.fats) });
  const l = { description, ...n };
  if (!description.trim() && !l.calories && !l.protein && !l.carbs && !l.fats) return emptyMeal(key);
  return { key, title: '', items: [], legacy: l };
}

/** A written meal in version 2. A number that isn't there was never listed, so it stays null; version 1 has 0 for that. */
function writtenFromV2(raw: Record<string, unknown>, key: MealKey): Meal {
  const description = typeof raw.name === 'string' ? raw.name : '';
  return { key, title: '', items: [], legacy: { description, calories: optNum(raw.calories), protein: optNum(raw.protein), carbs: optNum(raw.carbs), fats: optNum(raw.fats) } };
}

const sumTargets = (meals: Meal[]): Targets => {
  return roundNutrients(dayNutrients(meals));
};

/**
 * Reads template JSON. v1 (the seed / old editor format): `{breakfast:{name,calories,protein,carbs,fats},...}`
 * with lunch/dinner/breakfast by name and snacks either `snacks: [mid, evening]` or per-key
 * (snake_case or camelCase). v2: see toTemplateContent. `fallback` supplies what the template row knows
 * (v1 content carries no diet or target). Throws a clear Error for anything unreadable.
 */
export function fromTemplateContent(content: string, fallback: { dietType?: ClientDiet; calories?: number } = {}): MealPlanDraft {
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { throw new Error('This template could not be read: its content is not valid JSON.'); }
  if (!rec(parsed)) throw new Error('This template could not be read: its content is not a meal plan.');

  if (parsed.version !== undefined) {
    if (parsed.version !== 2) throw new Error(`This template uses version ${String(parsed.version)}, which this dashboard cannot read.`);
    const dietType = parsed.dietType as ClientDiet;
    if (!DIETS.includes(dietType)) throw new Error('This template could not be read: its diet type is missing or unknown.');
    const t = rec(parsed.targets) ? parsed.targets : {};
    const calories = Math.round(num(t.calories));
    if (calories <= 0) throw new Error('This template could not be read: its calorie target is missing.');
    const meals = MEAL_KEYS.map((key): Meal => {
      const m = parsed[key];   // meals sit at the top level, under the same keys every other reader uses
      if (!rec(m)) return emptyMeal(key);
      if (m.legacy === true) return writtenFromV2(m, key);
      const items = m.items === undefined ? [] : m.items;
      if (!validItems(items)) throw new Error(`This template could not be read: the items in ${MEAL_TYPES[key]} are not valid.`);
      return { key, title: typeof m.title === 'string' ? m.title : '', items };
    });
    return { dietType, targets: { calories, protein: optNum(t.protein), carbs: optNum(t.carbs), fats: optNum(t.fats) }, meals };
  }

  const snacks = Array.isArray(parsed.snacks) ? parsed.snacks : [];
  let found = false;
  const meals = MEAL_KEYS.map((key): Meal => {
    // A snacks array wins over per-meal snack keys (as MealTemplateTable does).
    const fromSnacks = key === 'mid_morning_snack' ? snacks[0] : key === 'evening_snack' ? snacks[1] : undefined;
    const raw: unknown = fromSnacks || V1_ALIASES[key].map((a) => parsed[a]).find((v) => v !== undefined && v !== null);
    if (rec(raw)) found = true;
    return legacyFromV1(raw, key);
  });
  if (!found) throw new Error('This template could not be read: it has no recognisable meals.');
  const sum = sumTargets(meals);
  const calories = fallback.calories && fallback.calories > 0 ? Math.round(fallback.calories) : Math.round(num(parsed.calories_target ?? parsed.caloriesTarget)) || sum.calories;
  return {
    dietType: fallback.dietType ?? (DIETS.includes(parsed.dietType as ClientDiet) ? (parsed.dietType as ClientDiet) : 'Vegetarian'),
    targets: { calories, protein: sum.protein, carbs: sum.carbs, fats: sum.fats },
    meals,
  };
}

/**
 * v2: `{version:2, dietType, targets:{calories,protein,carbs,fats}, <MealKey>:{title,name,calories,protein,carbs,fats,items,legacy?}, ...}`
 * with the five meals at the TOP LEVEL under the snake_case keys the phone and old template readers use.
 * `name` (= description) and the macros stay per meal so older readers of v1 keep working.
 * `legacy: true` marks a written meal whose text must not be rebuilt from items. A number it never listed is left out: the phone
 * reads a missing number as "not listed", but null as 0.
 */
export function toTemplateContent(draft: MealPlanDraft): string {
  const rows = toSaveMeals(draft);
  const out: Record<string, unknown> = { version: 2, dietType: draft.dietType, targets: draft.targets };
  MEAL_KEYS.forEach((key, i) => {
    const meal = mealByKey(draft, key);
    const r = rows[i];
    out[key] = {
      title: meal.legacy ? '' : meal.title,
      name: r.description, calories: r.calories ?? undefined, protein: r.protein ?? undefined, carbs: r.carbs ?? undefined, fats: r.fats ?? undefined,
      items: meal.legacy ? [] : meal.items,
      ...(meal.legacy ? { legacy: true } : {}),
    };
  });
  return JSON.stringify(out);
}
