// Where a food's values come from, and the credit the sources ask for. Pure; relative imports only.
import type { Food } from './types';

const SOURCES = [
  { prefix: 'usda-fdc:', label: 'USDA', credit: 'USDA FoodData Central' },
  { prefix: 'indb:', label: 'INDB', credit: 'Indian Nutrient Databank (Vijayakumar et al., 2024)' },
  { prefix: 'dawnage-recipe:', label: 'Dawnage recipe', credit: null },
];
type Sourced = Pick<Food, 'source'>;

/** null for the older foods and a coach's own. */
export const sourceLabel = (food: Sourced): string | null => SOURCES.find((s) => food.source?.startsWith(s.prefix))?.label ?? null;

/** The credit line for this food list. null while it has no food from a source to credit. */
export function foodCredit(foods: Sourced[]): string | null {
  const credits = SOURCES.filter((s) => s.credit && foods.some((f) => f.source?.startsWith(s.prefix))).map((s) => s.credit);
  return credits.length ? `Food data: ${credits.join('; ')}.` : null;
}
