import { COOKING_OIL_ID, isTyped, planFoods, type DayPlan, type EatenFood, type TypedFood } from '../../../../shared/meal-log';
import { foodNameKey } from '../../../../shared/nutrition/food-checks';
import { matchesName, searchFoods } from '../../../../shared/nutrition/search';
import type { Food, MealItem } from '../../../../shared/nutrition/types';
import type { ShownMeal } from './useMeals';

/** What a client can add to a meal: a food of the list, one of a plan or an earlier meal with its amount, or one they typed in. */
export type Choice = { kind: 'food'; food: Food } | { kind: 'item'; item: MealItem } | { kind: 'typed'; food: TypedFood };

const FIRST = 12;
const FOUND = 20;

/** The same food each time it is chosen. A typed one has only its name. */
const idOf = (food: EatenFood) => (isTyped(food) ? `typed:${foodNameKey(food.name)}` : food.food_id);
const eatenIn = ({ status, items, planned }: ShownMeal): EatenFood[] => (status === 'as_planned' ? planned?.items : items) ?? [];
const newestFirst = (a: ShownMeal, b: ShownMeal) => b.date.localeCompare(a.date) || Date.parse(b.created_at) - Date.parse(a.created_at);

/** All of the client's own foods, each once: those of the planned meal, then what they ate, the newest first. */
export function ownChoices(plan: DayPlan['meals'][number] | null, logs: ShownMeal[]): Choice[] {
  const own = new Map<string, Choice>();
  // One by one: a food that a logged meal can't hold doesn't take the others of the plan with it.
  const planned = (plan?.items ?? []).flatMap((food) => planFoods([food]) ?? []);
  for (const food of [...planned, ...[...logs].sort(newestFirst).flatMap(eatenIn)]) {
    const id = idOf(food);
    if (id !== COOKING_OIL_ID && !own.has(id)) own.set(id, isTyped(food) ? { kind: 'typed', food } : { kind: 'item', item: food });
  }
  return [...own.values()];
}

/** Before anything is typed: the foods of the planned meal, then what they ate lately, each once, at most 12. */
export const firstChoices = (plan: DayPlan['meals'][number] | null, logs: ShownMeal[]): Choice[] => ownChoices(plan, logs).slice(0, FIRST);

/** What the search needs of a food beside its name. It doesn't look at the numbers: a choice has its own. */
const ANY = { serving_size: 1, serving_unit: 'serving', calories: 0, protein: 0, carbs: 0, fats: 0, verified: true, diet_tag: null, aliases: [], portions: [], coach_id: null };
/** The search gets a food ready once and knows it again, so it has to be the same one each time. */
const searchable = new WeakMap<EatenFood, Food>();
function asFood(choice: Choice): Food {
  if (choice.kind === 'food') return choice.food;
  const eaten = choice.kind === 'typed' ? choice.food : choice.item;
  let food = searchable.get(eaten);
  if (!food) {
    food = isTyped(eaten) ? { ...ANY, id: idOf(eaten), name: eaten.name }
      : { ...ANY, id: idOf(eaten), name: eaten.food_name, portions: [{ label: eaten.unit, plural: eaten.unit_plural, base_amount: eaten.unit_base_amount }] };
    searchable.set(eaten, food);
  }
  return food;
}

/** Nobody's diet is asked: every client finds every food. */
const find = (foods: Food[], text: string): Food[] => searchFoods(foods, text, 'Non-Vegetarian', { showAll: true, limit: Infinity }).map(({ food }) => food);

/** At most 20, the client's own foods first when they match. `own` is ownChoices, so that a food of three weeks ago is found too. */
export function searchChoices(text: string, foods: Food[], own: Choice[]): Choice[] {
  const mine = own.map(asFood);
  const byId = new Map(mine.map(({ id }, index) => [id, own[index]]));
  const listed = find(foods, text);
  // The search can't read another script, as in "ചോറ്". A name in it is looked for as it was written.
  const written = text.trim() ? mine.filter((food) => matchesName(food, text)) : [];
  // The list also finds one of theirs by a name that only the list knows: "chapati".
  const theirs = new Set([...find(mine, text), ...written, ...listed].flatMap(({ id }) => byId.get(id) ?? []));
  const others = listed.filter(({ id }) => !byId.has(id)).map((food): Choice => ({ kind: 'food', food }));
  return [...theirs, ...others].slice(0, FOUND);
}
