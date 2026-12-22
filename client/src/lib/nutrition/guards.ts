import { guessDietTag } from './food-checks';
import { searchWords, splitLegacyDescription, suggestFood, type LegacyPart } from './legacy';
import type { ClientDiet, Food, Meal } from './types';

/** The diet a food is known to be. Until someone has reviewed it, its name may still say it ("Chicken Breast"). */
const dietOf = (food: Pick<Food, 'name' | 'diet_tag'>) => food.diet_tag ?? guessDietTag(food.name);

export function dietWarning(food: Pick<Food, 'name' | 'diet_tag'>, diet: ClientDiet): string | null {
  const tag = dietOf(food);
  if (diet === 'Vegetarian' && (tag === 'egg' || tag === 'non_veg')) return 'Not vegetarian';
  if (diet === 'Eggetarian' && tag === 'non_veg') return 'Not eggetarian';
  return null;
}

const IGNORED = new Set(['none', 'nil', 'known', 'allergic', 'allergy', 'allergies', 'and', 'any', 'not',
  'with', 'from', 'free', 'have', 'like', 'food', 'foods', 'only', 'also', 'some', 'mild', 'eat', 'eating']);
const SHORT_ALLERGENS = new Set(['egg', 'soy', 'nut', 'oat']);
const singular = (w: string) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
const wordsOf = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean);

/** The word of the client's answer that this food matches, null when there is none. */
export function allergenIn(food: Pick<Food, 'name' | 'aliases'>, allergyAnswer: string | null): string | null {
  if (!allergyAnswer) return null;
  const foodWords = new Set([food.name, ...food.aliases].flatMap(wordsOf).map(singular));
  for (const w of wordsOf(allergyAnswer)) {
    if ((w.length < 4 && !SHORT_ALLERGENS.has(w)) || IGNORED.has(w)) continue;
    const forms = [singular(w), w.endsWith('oes') ? w.slice(0, -2) : singular(w)];
    if (forms.some((f) => foodWords.has(f))) return w;
  }
  return null;
}

export function allergyWarning(food: Pick<Food, 'name' | 'aliases'>, allergyAnswer: string | null): string | null {
  const allergen = allergenIn(food, allergyAnswer);
  return allergen && `Check allergy: ${allergen}`;
}

export type Named = Pick<Food, 'name' | 'aliases' | 'diet_tag'>;
/** A food that is only known by what is written. */
export const inWords = (text: string): Named => ({ name: text, aliases: [], diet_tag: null });

/** What to check in one part of a written meal: the food it is, when that is known, and every other word ("50 g with peanut butter"). */
export const partFoods = (part: LegacyPart, food: Named | null): Named[] => (food ? [food, inWords(part.text.replace(part.name, ' '))] : [inWords(part.text)]);

/** The diet and allergy warnings for one part of a written meal: each once, the diet first. */
export function partWarnings(part: LegacyPart, food: Named | null, diet: ClientDiet, allergyAnswer: string | null): string[] {
  const checked = partFoods(part, food);
  const found = [...checked.map((f) => dietWarning(f, diet)), ...checked.map((f) => allergyWarning(f, allergyAnswer))];
  return Array.from(new Set(found.filter((w): w is string => w !== null)));
}

/** The same for a whole written meal. */
export function writtenWarnings(description: string, foods: Food[], diet: ClientDiet, allergyAnswer: string | null): string[] {
  const all = splitLegacyDescription(description).flatMap((p) => partWarnings(p, suggestFood(p, foods), diet, allergyAnswer));
  const isDiet = (w: string) => w.startsWith('Not ');
  return Array.from(new Set([...all.filter(isDiet), ...all.filter((w) => !isDiet(w))]));
}

/**
 * How many foods of the plan nobody has given a diet type, and whose words don't say it: rows and parts of written meals, each
 * food once. No chip there doesn't mean "fits". 0 for a non-vegetarian plan, where everything fits, and without a food list
 * (another line says that). Foods that left the list say so on their own row.
 */
export function uncheckedDiets(meals: Meal[], byId: Map<string, Food>, diet: ClientDiet): number {
  if (diet === 'Non-Vegetarian' || byId.size === 0) return 0;
  const foods = Array.from(byId.values());
  const unknown = new Set<string>();
  for (const food of meals.flatMap((m) => m.items).map((i) => byId.get(i.food_id))) if (food && dietOf(food) === null) unknown.add(food.id);
  for (const part of meals.flatMap((m) => splitLegacyDescription(m.legacy?.description ?? ''))) {
    const food = suggestFood(part, foods);
    if (dietOf(food ?? inWords(part.text)) === null) unknown.add(food?.id ?? searchWords(part.name).toLowerCase());
  }
  return unknown.size;
}
