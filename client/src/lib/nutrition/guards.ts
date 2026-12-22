import { guessDietTag } from './food-checks';
import { splitLegacyDescription, suggestFood } from './legacy';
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

export function allergyWarning(food: Pick<Food, 'name' | 'aliases'>, allergyAnswer: string | null): string | null {
  if (!allergyAnswer) return null;
  const foodWords = new Set([food.name, ...food.aliases].flatMap(wordsOf).map(singular));
  for (const w of wordsOf(allergyAnswer)) {
    if ((w.length < 4 && !SHORT_ALLERGENS.has(w)) || IGNORED.has(w)) continue;
    const forms = [singular(w), w.endsWith('oes') ? w.slice(0, -2) : singular(w)];
    if (forms.some((f) => foodWords.has(f))) return `Check allergy: ${w}`;
  }
  return null;
}

/**
 * How many foods of the plan nobody has given a diet type, and whose name doesn't say it. No chip there doesn't mean "fits".
 * 0 for a non-vegetarian plan, where everything fits. Foods that left the food list say so on their own row.
 */
export function uncheckedDiets(meals: Meal[], byId: Map<string, Food>, diet: ClientDiet): number {
  if (diet === 'Non-Vegetarian') return 0;
  const foods = new Set(meals.flatMap((m) => m.items).map((i) => byId.get(i.food_id)));
  return Array.from(foods).filter((f) => f && dietOf(f) === null).length;
}

/** The diet and allergy warnings for a written meal, read from its parts: each once, the diet first. */
export function writtenWarnings(description: string, foods: Food[], diet: ClientDiet, allergyAnswer: string | null): string[] {
  const parts = splitLegacyDescription(description).map((p) => suggestFood(p, foods) ?? { name: p.name, aliases: [], diet_tag: null });
  const found = [...parts.map((p) => dietWarning(p, diet)), ...parts.map((p) => allergyWarning(p, allergyAnswer))];
  return Array.from(new Set(found.filter((w): w is string => w !== null)));
}
