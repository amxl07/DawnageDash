// What in a plan is probably a mistake, for the coach to look at before the client sees it. Questions, never blockers (spec §10.7).
// Pure; relative imports only.
import { amountDoubt, amountWords } from './amount-check';
import { dayNutrients, foodChanged } from './compute';
import { checkFood } from './food-checks';
import { allergyWarning, dietWarning, inWords, partWarnings } from './guards';
import { splitLegacyDescription, suggestFood } from './legacy';
import { fromRows, parsePointer, type MealPlanRow } from './plan-io';
import { formatKcal, MEAL_LABELS, missingCalories } from './summary';
import { caloriesWarning } from './targets';
import type { Food, Meal, MealItem, MealKey, MealPlanDraft } from './types';

export interface Doubt {
  /** "Breakfast · Eggs: 2 g is only 3 kcal." */
  text: string;
  /** The food in the plan it is about. No index: a written meal. */
  where?: { key: MealKey; index: number | null };
  /** Whether it is asked about before publishing. What only the food list can put right is not. */
  ask: boolean;
  /** The same for the same doubt, wherever in the day it is. */
  key: string;
}

export interface CheckContext { byId: Map<string, Food>; allergies: string | null }

const FEW = 4;
/** "A", "A and B", "A, B, C, D and 3 more". */
export const listNames = (names: string[]): string => {
  const all = Array.from(new Set(names));
  const shown = all.length > FEW ? [...all.slice(0, FEW), `${all.length - FEW} more`] : all;
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
};
const small = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
const isWritten = (m: Meal) => !!m.legacy?.description.trim();

/** The doubtful amounts in these meals. */
export function amountDoubts(meals: Meal[], target: number | null): Doubt[] {
  return meals.flatMap((m) => (m.legacy ? [] : m.items.flatMap((item, index) => amountIn(m.key, item, index, target))));
}
function amountIn(key: MealKey, item: MealItem, index: number, target: number | null): Doubt[] {
  const doubt = amountDoubt(item, target);
  return doubt ? [{ text: `${MEAL_LABELS[key]} · ${item.food_name}: ${amountWords(item, doubt)}.`, where: { key, index }, ask: true, key: `amount ${item.food_id} ${item.quantity} ${item.unit}` }] : [];
}

/** Off the client's diet, or named in their allergies. */
const guardDoubts = (key: MealKey, food: string, index: number | null, warnings: (string | null)[]): Doubt[] => warnings
  .filter((w): w is string => w !== null)
  .map((w) => ({ text: `${MEAL_LABELS[key]} · ${food}: ${small(w)}.`, where: { key, index }, ask: true, key: `guard ${food} ${w}` }));

function mealDoubts(meal: Meal, plan: MealPlanDraft, { byId, allergies }: CheckContext, foods: Food[]): Doubt[] {
  if (meal.legacy) {
    return splitLegacyDescription(meal.legacy.description)
      .flatMap((p) => guardDoubts(meal.key, p.text, null, partWarnings(p, suggestFood(p, foods), plan.dietType, allergies)));
  }
  return meal.items.flatMap((item, index) => {
    const food = byId.get(item.food_id) ?? inWords(item.food_name);
    return [
      ...amountIn(meal.key, item, index, plan.targets.calories),
      ...guardDoubts(meal.key, item.food_name, index, [dietWarning(food, plan.dietType), allergyWarning(food, allergies)]),
    ];
  });
}

/** A day more than this far from its calories is a plan that isn't finished, or a wrong amount in it. */
const FAR = 0.2;
function dayDoubt({ meals, targets }: MealPlanDraft): Doubt[] {
  if (missingCalories(meals)) return [];   // then the total isn't known
  const planned = Math.round(dayNutrients(meals).calories);
  const apart = planned - targets.calories;
  if (Math.abs(apart) <= FAR * targets.calories) return [];
  const side = apart < 0 ? 'under' : 'over';
  return [{ text: `The day is ${formatKcal(planned)} kcal, ${formatKcal(Math.abs(apart))} ${side} the target of ${formatKcal(targets.calories)}.`, ask: true, key: `day ${side} ${targets.calories}` }];
}

/** Foods whose calories don't fit their protein, carbs and fat, until someone has verified them. */
function valueDoubts(meals: Meal[], byId: Map<string, Food>): Doubt[] {
  if (byId.size === 0) return [];   // without the list nobody can tell which are verified
  const trusted = (item: MealItem) => { const food = byId.get(item.food_id); return !!food?.verified && !foodChanged(item, food); };
  const wrong = meals.flatMap((m) => m.items).filter((i) => !trusted(i) && checkFood({ name: i.food_name, ...i.base }).length > 0).map((i) => i.food_name);
  if (wrong.length === 0) return [];
  const names = listNames(wrong);
  return [{ text: `${names} ${new Set(wrong).size === 1 ? 'has' : 'have'} values that don't add up, so the totals may be wrong.`, ask: false, key: `values ${names}` }];
}

const targetDoubt = (calories: number): Doubt[] => {
  const words = caloriesWarning(calories);
  return words ? [{ text: `The target is ${words}`, ask: true, key: `target ${calories}` }] : [];
};

/** Everything to check, in the order of the plan. */
export function planDoubts(plan: MealPlanDraft, context: CheckContext): Doubt[] {
  const { meals, targets } = plan;
  const target = targetDoubt(targets.calories);
  if (!meals.some((m) => isWritten(m) || (!m.legacy && m.items.length > 0))) return [...target, { text: 'There are no foods in this plan.', ask: true, key: 'empty' }];
  const foods = Array.from(context.byId.values());
  return [
    ...target,
    ...meals.flatMap((m) => mealDoubts(m, plan, context, foods)),
    ...(target.length > 0 ? [] : dayDoubt(plan)),
    ...valueDoubts(meals, context.byId),
  ];
}

export interface PlanToCheck { id: string; name: string; doubts: string[] }
type PlanOwner = { id: string; full_name: string | null; email: string | null; active_meal_plan: unknown };

/** The clients whose published plan, the one their app shows, has an amount or a target that can't be right. By name. */
export function plansToCheck(clients: PlanOwner[], rows: (MealPlanRow & { user_id: string })[]): PlanToCheck[] {
  const own = new Map<string, MealPlanRow[]>();
  for (const row of rows) own.set(row.user_id, [...(own.get(row.user_id) ?? []), row]);
  return clients.flatMap((c): PlanToCheck[] => {
    const pointer = parsePointer(c.active_meal_plan);
    const plan = pointer && fromRows(own.get(c.id) ?? [], pointer);
    if (!plan) return [];
    const doubts = [...targetDoubt(plan.targets.calories), ...amountDoubts(plan.meals, plan.targets.calories)].map((d) => d.text);
    return doubts.length > 0 ? [{ id: c.id, name: c.full_name || c.email || 'Client', doubts }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Kept in the browser once the coach has said "publish anyway", so it is a number: the doubt itself can name an allergy. */
export const doubtId = ({ key }: Doubt): string => {
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
/** What has to be asked before publishing: everything the coach hasn't confirmed for this client. */
export const toAsk = (doubts: Doubt[], confirmed: ReadonlySet<string>): Doubt[] => doubts.filter((d) => d.ask && !confirmed.has(doubtId(d)));
