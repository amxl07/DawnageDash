// Every change the builder makes to a draft. Pure: each returns a new draft, or the same one when nothing changed.
import { defaultMealTitle } from './describe';
import type { MealPointer } from './plan-io';
import { MEAL_KEYS, type Meal, type MealItem, type MealKey, type MealPlanDraft } from './types';

function updateMeal(draft: MealPlanDraft, key: MealKey, fn: (meal: Meal) => Meal): MealPlanDraft {
  let changed = false;
  const meals = draft.meals.map((m) => {
    if (m.key !== key) return m;
    const next = fn(m);
    if (next !== m) changed = true;
    return next;
  });
  return changed ? { ...draft, meals } : draft;
}

/** A written meal has no foods to edit. A title that was only the default keeps following the foods. */
function withItems(draft: MealPlanDraft, key: MealKey, fn: (items: MealItem[]) => MealItem[]): MealPlanDraft {
  return updateMeal(draft, key, (meal) => {
    if (meal.legacy) return meal;
    const items = fn(meal.items);
    if (items === meal.items) return meal;
    const wasDefault = meal.title.trim() === defaultMealTitle(meal.items);
    return { ...meal, title: wasDefault ? '' : meal.title, items };
  });
}

export const addItem = (draft: MealPlanDraft, key: MealKey, item: MealItem) => withItems(draft, key, (items) => [...items, item]);

export const removeItem = (draft: MealPlanDraft, key: MealKey, index: number) =>
  withItems(draft, key, (items) => (items[index] ? items.filter((_, i) => i !== index) : items));

export const changeItem = (draft: MealPlanDraft, key: MealKey, index: number, fn: (item: MealItem) => MealItem) =>
  withItems(draft, key, (items) => {
    const item = items[index];
    const next = item && fn(item);
    return !next || next === item ? items : items.map((it, i) => (i === index ? next : it));
  });

/** Copies a food to the end of another meal. The copy isn't locked: a lock belongs to the row it was set on. */
export function duplicateItem(draft: MealPlanDraft, from: MealKey, index: number, to: MealKey): MealPlanDraft {
  const item = draft.meals.find((m) => m.key === from)?.items[index];
  if (!item) return draft;
  const { locked: _locked, ...copy } = item;
  return addItem(draft, to, copy);
}

/** Unlocking removes the key, so locking and unlocking leaves the plan unchanged. */
export function toggleLock(item: MealItem): MealItem {
  if (!item.locked) return { ...item, locked: true };
  const { locked: _locked, ...rest } = item;
  return rest;
}

export const setTitle = (draft: MealPlanDraft, key: MealKey, title: string) =>
  updateMeal(draft, key, (meal) => (meal.legacy || meal.title === title ? meal : { ...meal, title }));

export const replaceMeal = (draft: MealPlanDraft, meal: Meal) => updateMeal(draft, meal.key, () => meal);

/** The title to show: the coach's own, else the first two foods. */
export const mealTitle = (meal: Meal): string => meal.title.trim() || defaultMealTitle(meal.items);

const emptyMeals = (): Meal[] => MEAL_KEYS.map((key) => ({ key, title: '', items: [] }));

/** "Clear plan": five empty meals, same targets and diet. */
export const clearMeals = (draft: MealPlanDraft): MealPlanDraft => ({ ...draft, meals: emptyMeals() });

/** "Start blank": the client's current target and diet when they have one, else a placeholder the coach sets next. */
export function blankDraft(pointer: MealPointer | null): MealPlanDraft {
  return {
    dietType: pointer?.dietType ?? 'Vegetarian',
    targets: { calories: pointer?.calories ?? 1800, protein: pointer?.protein ?? null, carbs: pointer?.carbs ?? null, fats: pointer?.fats ?? null },
    meals: emptyMeals(),
  };
}
