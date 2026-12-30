/**
 * What the client enters about a meal: where it starts, and what it comes to.
 * Pure; relative imports only, so that tsx can test it. A number that isn't known is null, never 0.
 */
import { COOKING_OIL_ID, eatenAmounts, isTyped, planFoods, type Amounts, type DayPlan, type EatenFood, type TypedFood } from '../../../../shared/meal-log';
import { readNumber } from '../../../../shared/nutrition/numbers';
import type { MealItem } from '../../../../shared/nutrition/types';
import type { ChosenPhoto } from './mealPhoto';
import type { ShownMeal } from './useMeals';

/** `photo`: one that was just chosen has a `uri`; the one the logged meal has is only named. `noOil`: "None" was chosen, which isn't stored. */
export type MealForm = { foods: EatenFood[]; oil: MealItem | null; noOil: boolean; photo: ChosenPhoto | { path: string } | null; note: string };

// What the table takes (meal_items_ok and meal_logs, migration 24).
export const NOTE_MAX = 500;
export const NAME_MAX = 80;
const MOST_FOODS = 40;
const MOST: [keyof Amounts, number, string][] = [['calories', 20_000, 'kcal'], ['protein', 2000, 'g of protein'], ['carbs', 2000, 'g of carbs'], ['fats', 2000, 'g of fat']];
const MOST_TYPED = { calories: 5000, macro: 1000 };
const UNKNOWN: Amounts = { calories: null, protein: null, carbs: null, fats: null };

/** Cut as the database counts: a letter that takes two places in a text, as an emoji does, is one, and half of it would be refused. */
export const cutTo = (most: number, text: string): string => Array.from(text).slice(0, most).join('');

/** A field's text after a change. What was there stays, and of what is new there is only as much as there is room for. */
export function changedWithin(most: number, before: string, after: string): string {
  const [old, now] = [Array.from(before), Array.from(after)];
  if (now.length <= most || after.startsWith(before)) return cutTo(most, after);
  let end = 0;   // so many letters behind the change
  while (end < Math.min(old.length, most) && old[old.length - 1 - end] === now[now.length - 1 - end]) end += 1;
  return [...now.slice(0, most - end), ...now.slice(now.length - end)].join('');
}

/** `maxLength` for a field that is full: it refuses the next letter without moving the cursor. Before that it would count an emoji as two. */
export const limitWhenFull = (most: number, text: string): number | undefined => (Array.from(text).length >= most ? text.length : undefined);

const isOil = (food: EatenFood): food is MealItem => !isTyped(food) && food.food_id === COOKING_OIL_ID;

/**
 * The foods that were planned: by the copy that a logged meal has, else by the plan now. After a start without a signal the copy has lost
 * its foods; the plan still has them when it is the same meal. null when the plan is written as text.
 */
export function plannedFoods(plan: DayPlan['meals'][number] | null, log: ShownMeal | null): MealItem[] | null {
  const copy = log?.planned;
  return planFoods(copy && (copy.items || copy.description !== plan?.description) ? copy.items : plan?.items);
}

/** What was eaten instead, else what was planned, so that only the amounts change. Of a meal with only a photo nobody has said what it was. */
export function startForm(plan: DayPlan['meals'][number] | null, log: ShownMeal | null): MealForm {
  const foods: EatenFood[] = (log?.status === 'other' ? log.items : plannedFoods(plan, log)) ?? [];
  return {
    foods: foods.filter((food) => !isOil(food)), oil: foods.find(isOil) ?? null, noOil: false,
    photo: log?.photo && !log.photoGone ? { path: log.photo } : null, note: log?.note ?? '',
  };
}

/**
 * A photo that the logged meal had is the one it has now: another device may have changed it, or taken the meal back, and then the old file is
 * gone. `log`: null when the meal isn't logged, undefined while nobody knows.
 */
export function withPhotoOfNow(form: MealForm, log: ShownMeal | null | undefined): MealForm {
  if (log === undefined || !form.photo || 'uri' in form.photo) return form;
  return { ...form, photo: log?.photo && !log.photoGone ? { path: log.photo } : null };
}

/** The foods as they are stored, and their sum; or why the meal can't be saved like this. Oil goes with foods: alone it isn't what a meal had. */
export function readMealForm({ foods, oil, photo }: MealForm): { ok: true; items: EatenFood[] | null; amounts: Amounts } | { ok: false; problem: string } {
  if (!foods.length) return photo ? { ok: true, items: null, amounts: UNKNOWN } : { ok: false, problem: 'Add a food or a photo.' };
  const items = oil ? [...foods, oil] : foods;
  if (items.length > MOST_FOODS) return { ok: false, problem: `That’s more than ${MOST_FOODS} foods. Take some out.` };
  const amounts = eatenAmounts(items);
  const over = MOST.find(([key, most]) => (amounts[key] ?? 0) > most);
  if (over) return { ok: false, problem: `That’s more than ${over[1].toLocaleString('en-US')} ${over[2]}. Check the amounts.` };
  return { ok: true, items, amounts };
}

/** What a form says, as the meal is saved. `items` are those of readMealForm. */
export const saidIn = ({ photo, note }: MealForm, items: EatenFood[] | null) => ({ status: 'other' as const, items, photo: photo?.path ?? null, note: note.trim() || null });

/** A food that isn't on the list, as it is typed in. */
export type TypedFields = Record<'name' | 'calories' | 'protein' | 'carbs' | 'fats', string>;
export type TypedProblems = Partial<TypedFields>;

export function readTypedFood(fields: TypedFields): { ok: true; food: TypedFood } | { ok: false; problems: TypedProblems } {
  const problems: TypedProblems = {};
  const name = fields.name.trim();
  if (!name) problems.name = 'Give it a name.';
  const number = (key: 'calories' | 'protein' | 'carbs' | 'fats', most: number, orEmpty: string): number | null => {
    const value = readNumber(fields[key]);
    if (value !== null && value <= most) return Math.round(value * 10) / 10;
    if (fields[key].trim()) problems[key] = `Enter a number from 0 to ${most.toLocaleString('en-US')}${orEmpty}.`;
    return null;
  };
  const macro = (key: 'protein' | 'carbs' | 'fats') => number(key, MOST_TYPED.macro, ', or leave it empty');
  const calories = number('calories', MOST_TYPED.calories, '');
  if (calories === null) problems.calories ??= 'Enter the calories.';
  const food = { typed: true as const, name, calories: calories ?? 0, protein: macro('protein'), carbs: macro('carbs'), fats: macro('fats') };
  return Object.keys(problems).length ? { ok: false, problems } : { ok: true, food };
}
