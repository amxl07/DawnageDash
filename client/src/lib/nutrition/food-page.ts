// The rules and words of the Food list page. Pure; relative imports only so `tsx --test` can run it.
import { calorieWords, checkFood, foodNameKey, type FoodFlag, type FoodRow } from './food-checks';
import { sourceLabel } from './food-source';
import { matchesName } from './search';
import type { DietTag, Food, FoodNumber } from './types';
import { isMassUnit } from './units';

/** The signed-in person, whoever they are viewing as: row security goes by them. */
export interface Viewer { id: string; admin: boolean }

// ---------------------------------------------------------------- checks

/** The food as checkFood reads it: a number the row doesn't have is not there, instead of 0. */
export function foodRowOf(food: Food): FoodRow {
  const have = (key: FoodNumber) => (food.missing?.includes(key) ? null : food[key]);
  return {
    name: food.name, serving_unit: food.serving_unit,
    serving_size: have('serving_size'), calories: have('calories'), protein: have('protein'), carbs: have('carbs'), fats: have('fats'),
  };
}

const NUMBER_NAMES: Record<FoodNumber, string> = { serving_size: 'the amount they are for', calories: 'calories', protein: 'protein', carbs: 'carbs', fats: 'fat' };
const listed = (words: string[]): string => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join(''));

/** Why a food fails the check, one sentence each. Empty when it passes. Duplicate names are not part of it. */
export function flagWords(food: Food): string[] {
  const flags = checkFood(foodRowOf(food));
  const words: string[] = [];
  if (flags.includes('missing_values')) words.push(`Numbers missing: ${listed((food.missing ?? []).map((key) => NUMBER_NAMES[key]))}.`);
  if (flags.includes('calorie_mismatch')) words.push(calorieWords(food.calories, food.protein, food.carbs, food.fats));
  if (flags.includes('impossible_macros')) {
    words.push([food.serving_size, food.calories, food.protein, food.carbs, food.fats].some((v) => v < 0)
      ? 'A number is below 0.' : `Adds up to more than 100 g in 100 ${food.serving_unit === 'ml' ? 'ml' : 'g'}.`);
  }
  return words;
}

export const DUPLICATE_WORDS = 'Another food has the same name.';

export type FoodStatus = 'hidden' | 'missing' | 'fails' | 'verified' | 'unverified';
const statusOf = (food: Food, flags: FoodFlag[]): FoodStatus =>
  (food.hidden ? 'hidden' : flags.includes('missing_values') ? 'missing' : flags.length ? 'fails' : food.verified ? 'verified' : 'unverified');
export const foodStatus = (food: Food): FoodStatus => statusOf(food, checkFood(foodRowOf(food)));

/** The list, read once: thousands of foods, and every key press filters them. */
export interface CheckedList {
  /** Sorted by name. */
  foods: Food[];
  flags: Map<string, FoodFlag[]>;
  /** How many foods that aren't hidden have each name: the shared ones, and each coach's own. */
  names: Map<string, number>;
}

const byName = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const nameKey = (owner: string | null, name: string) => `${owner ?? ''}\n${foodNameKey(name)}`;

export function checkList(foods: Food[]): CheckedList {
  const names = new Map<string, number>();
  const flags = new Map<string, FoodFlag[]>();
  for (const food of foods) {
    flags.set(food.id, checkFood(foodRowOf(food)));
    if (!food.hidden) names.set(nameKey(food.coach_id, food.name), (names.get(nameKey(food.coach_id, food.name)) ?? 0) + 1);
  }
  return { foods: [...foods].sort((a, b) => byName.compare(a.name, b.name) || a.id.localeCompare(b.id)), flags, names };
}

/**
 * Whether another food that is offered has this name. A shared food is compared with the shared ones, so a coach's private
 * food never blocks it; a coach's food with the shared ones and that coach's own, which are what they see side by side.
 * `without` is the food's own place in the count, when it has one.
 */
export function nameTaken(food: Pick<Food, 'name' | 'coach_id'>, list: CheckedList, without: Food | null): boolean {
  const owners = food.coach_id ? [null, food.coach_id] : [null];
  return owners.some((owner) => {
    const key = nameKey(owner, food.name);
    const own = without && !without.hidden && nameKey(without.coach_id, without.name) === key ? 1 : 0;
    return (list.names.get(key) ?? 0) > own;
  });
}

/** Why Verify is refused, in words; null when the food may be verified. `listed` is how the list knows it, when it is being changed. */
export function verifyBlock(food: Food, list: CheckedList, listed: Food = food): string | null {
  const words = [...flagWords(food), ...(nameTaken(food, list, listed) ? [DUPLICATE_WORDS] : [])];
  return words.length ? words.join(' ') : null;
}

/**
 * What "Show again" writes. While it was hidden another food may have taken its name, or it may not pass for another reason:
 * then it comes back unverified, and `unverified` says why where that takes a "verified" off.
 */
export function showAgain(food: Food, list: CheckedList): { patch: { hidden: false; verified?: false }; unverified: string | null } {
  const reason = verifyBlock({ ...food, hidden: false }, list, food);
  return { patch: { hidden: false, ...(reason && food.verified ? { verified: false as const } : {}) }, unverified: food.verified ? reason : null };
}

// ---------------------------------------------------------------- who may do what

export interface FoodActions { edit: boolean; remove: boolean; verify: boolean; hide: boolean; show: boolean }

export function actionsFor(food: Food, viewer: Viewer): FoodActions {
  const own = food.coach_id === viewer.id;
  return {
    edit: viewer.admin || own,
    remove: own,
    verify: viewer.admin && !food.hidden && !food.verified,
    hide: viewer.admin && !food.hidden,
    show: viewer.admin && !!food.hidden,
  };
}

// ---------------------------------------------------------------- filters and search

export type FoodView = 'all' | 'verified' | 'mine' | 'fails' | 'unverified' | 'hidden';
const FILTERS: { id: FoodView; label: string; admin?: boolean }[] = [
  { id: 'all', label: 'All' }, { id: 'verified', label: 'Verified' }, { id: 'mine', label: 'Yours' }, { id: 'fails', label: 'Fails check' },
  { id: 'unverified', label: 'Unverified', admin: true }, { id: 'hidden', label: 'Hidden', admin: true },
];
export const filtersFor = (admin: boolean): { id: FoodView; label: string }[] => FILTERS.filter((f) => admin || !f.admin).map(({ id, label }) => ({ id, label }));

function belongs(food: Food, view: FoodView, list: CheckedList, viewer: Viewer): boolean {
  if (view === 'hidden') return viewer.admin && !!food.hidden;
  if (food.hidden) return false;
  if (view === 'mine') return food.coach_id === viewer.id;
  if (view === 'all') return true;
  // The other tabs hold exactly the foods whose chip says so.
  const status = statusOf(food, list.flags.get(food.id) ?? []);
  return view === 'fails' ? status === 'fails' || status === 'missing' : status === view;
}

export const inView = (list: CheckedList, viewer: Viewer, view: FoodView, text = ''): Food[] =>
  list.foods.filter((food) => belongs(food, view, list, viewer) && matchesName(food, text));

export function filterCounts(list: CheckedList, viewer: Viewer): Record<FoodView, number> {
  const counts: Record<FoodView, number> = { all: 0, verified: 0, mine: 0, fails: 0, unverified: 0, hidden: 0 };
  for (const food of list.foods) for (const { id } of FILTERS) if (belongs(food, id, list, viewer)) counts[id] += 1;
  return counts;
}

// ---------------------------------------------------------------- the words of a row

const amount = (n: number): string => String(Math.round(n * 100) / 100);
const PIECES = new Set(['pcs', 'pc', 'piece', 'pieces', 'no', 'unit']);

/** "100 g", "1 piece", "2 scoops": an amount of a food in its own base unit. */
export function baseAmount(n: number, unit: string): string {
  if (isMassUnit(unit)) return `${amount(n)} ${unit}`;
  const word = PIECES.has(unit.toLowerCase()) ? 'piece' : unit;
  return `${amount(n)} ${n === 1 || word.endsWith('s') ? word : `${word}s`}`;
}

export const baseWords = (food: Food): string => (food.missing?.includes('serving_size') ? '–' : `per ${baseAmount(food.serving_size, food.serving_unit)}`);

/** "katori 150 g · roti 30 g". A unit of a counted food says its weight where that is known. */
export function unitWords(food: Food): string {
  const units = food.portions.map((p) => `${p.label} ${!isMassUnit(food.serving_unit) && p.grams ? `${amount(p.grams)} g` : baseAmount(p.base_amount, food.serving_unit)}`);
  return units.length ? units.join(' · ') : '–';
}

export const DIET_OPTIONS: { id: DietTag; label: string; short: string }[] = [
  { id: 'veg', label: 'Vegetarian', short: 'Veg' }, { id: 'vegan', label: 'Vegan', short: 'Vegan' },
  { id: 'egg', label: 'Contains egg', short: 'Egg' }, { id: 'non_veg', label: 'Non-vegetarian', short: 'Non-veg' },
];
export const dietWord = (food: Pick<Food, 'diet_tag'>): string => DIET_OPTIONS.find((d) => d.id === food.diet_tag)?.short ?? 'Not set';

/** Where the values come from. No coach's name or id: the row holds no name, and the id says nothing to a reader. */
export function sourceWords(food: Food, viewer: Viewer): string | null {
  if (food.coach_id) return food.coach_id === viewer.id ? 'Added by you' : 'Added by a coach';
  return sourceLabel(food);
}
