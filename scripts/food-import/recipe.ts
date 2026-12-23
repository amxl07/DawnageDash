// Our own standard recipes, for the Kerala dishes that neither USDA nor the Indian databank has as eaten.
// The values come from the USDA ingredients and the weight of the finished dish. The client approves each recipe.
import fs from 'node:fs';
import path from 'node:path';
import { checkFood } from '../../client/src/lib/nutrition/food-checks';
import { dietTag, portionsFrom, tenth, type Candidate } from './select';

export interface Recipe {
  slug: string; name: string; description: string; status: 'draft' | 'approved';
  /** The published recipe the amounts follow, with its link, and what we changed. */
  reference: string;
  /** What the finished dish weighs: water lost on the stove, or taken up by rice, changes every value per 100 g. */
  cookedWeightGrams: number;
  ingredients: { source: string; grams: number; note?: string }[];
  portion?: { label: string; grams: number };
}

export const readRecipes = (dir: string): Recipe[] => fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Recipe);

export function recipeCandidate(r: Recipe, bySource: Map<string, Candidate>): Candidate {
  const parts = r.ingredients.map(({ source, grams }) => {
    const food = bySource.get(source);
    if (!food) throw new Error(`Recipe "${r.name}": no food ${source} in the candidate list`);
    return { food, grams };
  });
  const per100 = (value: (food: Candidate) => number) => parts.reduce((sum, p) => sum + value(p.food) * p.grams, 0) / r.cookedWeightGrams;
  const values = {
    calories: Math.round(per100((f) => f.calories)), protein: tenth(per100((f) => f.protein)), carbs: tenth(per100((f) => f.carbs)), fats: tenth(per100((f) => f.fats)),
  };
  const tags = parts.map((p) => p.food.diet_tag);
  return {
    source: `dawnage-recipe:${r.slug}`, name: r.name, aliases: r.description ? [r.description] : [], category: 'Indian dishes',
    diet_tag: tags.includes('non_veg') ? 'non_veg' : tags.includes('egg') ? 'egg' : dietTag(`${r.name}, ${r.description}`, null),
    ...values, portions: portionsFrom(r.portion ? [r.portion] : [], r.name),
    flags: [...checkFood({ name: r.name, serving_size: 100, serving_unit: 'g', ...values }), ...(r.status === 'approved' ? [] : ['draft_recipe'])],
    verified: false, core: false,
  };
}
