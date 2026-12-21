import type { ClientDiet, Food } from './types';

export function dietWarning(food: Pick<Food, 'diet_tag'>, diet: ClientDiet): string | null {
  const tag = food.diet_tag;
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
