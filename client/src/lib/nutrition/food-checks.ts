// Pure checks on a food_items row. Relative imports only so `tsx --test` can run it.
export type DietTag = 'veg' | 'egg' | 'non_veg' | 'vegan';
export type FoodFlag = 'calorie_mismatch' | 'impossible_macros' | 'missing_values' | 'duplicate_name';

export interface FoodRow {
  id?: string;
  name: string;
  serving_size?: number | null;
  serving_unit?: string | null;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fats?: number | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const BASE_UNITS = new Set(['g', 'gm', 'gms', 'gram', 'grams', 'ml', 'mls']);
export const foodNameKey = (name: string) => name.trim().toLowerCase();

/** What a calorie mismatch says, here and in the food forms. */
export const calorieWords = (kcal: number, protein: number, carbs: number, fats: number): string =>
  `The protein, carbs and fat add up to about ${Math.round(4 * protein + 4 * carbs + 9 * fats)} kcal, not ${Math.round(kcal)}.`;

/** Flags in a fixed order: calorie_mismatch, impossible_macros, missing_values, duplicate_name. */
export function checkFood(row: FoodRow, all?: FoodRow[]): FoodFlag[] {
  const flags: FoodFlag[] = [];
  const { serving_size: size, calories: kcal, protein: p, carbs: c, fats: f } = row;
  const missing = !isNum(size) || size <= 0 || !isNum(kcal) || !isNum(p) || !isNum(c) || !isNum(f);
  const negative = [size, kcal, p, c, f].some((v) => isNum(v) && v < 0);
  const unit = (row.serving_unit ?? '').trim().toLowerCase();
  const per100 = size === 100 && BASE_UNITS.has(unit);

  if (!missing) {
    const computed = 4 * p + 4 * c + 9 * f;
    const mismatch = kcal > 20 ? Math.abs(computed - kcal) > 0.25 * kcal : computed > 40;
    if (mismatch) flags.push('calorie_mismatch');
  }
  if (negative || (!missing && per100 && p + c + f > 100)) flags.push('impossible_macros');
  if (missing) flags.push('missing_values');

  if (all) {
    const key = foodNameKey(row.name ?? '');
    if (all.filter((r) => foodNameKey(r.name ?? '') === key).length > 1) flags.push('duplicate_name');
  }
  return flags;
}

/**
 * The food list has rows with impossible numbers (673 kcal for one pine nut). The coach is told, until someone has verified the food.
 */
export const doubtfulValues = (food: FoodRow & { verified: boolean }): boolean => !food.verified && checkFood(food).length > 0;

// One form of each word: a plural "s" is taken off before looking it up.
const NON_VEG = new Set([
  'chicken', 'murgh', 'mutton', 'lamb', 'gosht', 'beef', 'veal', 'pork', 'ham', 'bacon', 'gammon', 'salami', 'pepperoni', 'sausage', 'turkey', 'duck',
  'meat', 'meatloaf', 'meatball', 'keema', 'kheema', 'poultry', 'goose', 'quail', 'steak', 'frankfurter', 'liver', 'lard', 'dripping', 'suet', 'tallow', 'frog', 'gelatin', 'gelatine', 'marshmallow',
  'fish', 'tuna', 'salmon', 'cod', 'sardine', 'mackerel', 'trout', 'anchovy', 'anchovies', 'prawn', 'shrimp', 'crab', 'lobster', 'squid', 'mussel', 'cockle', 'oyster', 'clam',
  'seafood', 'shellfish', 'halibut', 'swordfish', 'snapper', 'pollock', 'mahi', 'eel', 'caviar', 'worcestershire', 'abalone', 'conch', 'whelk', 'snail', 'escargot', 'cuttlefish', 'octopus', 'scallop', 'crayfish', 'jellyfish',
]);
const EGG = new Set(['egg', 'omelette', 'omelet', 'eggnog', 'quiche', 'souffle', 'meringue']);
/** Plant foods named after meat: coconut meat (and the milk pressed from it), oyster mushrooms, soy "meat extender", what goes with it. */
const PLANT = /\bcoconut meat\b|\bgrated meat\b|\boyster mushrooms?\b|\bmushrooms?, (?:king )?oyster\b|\bmeat extender\b|\bsteak sauce\b/g;

/** Whole-word guess; null means "needs a human". Non-veg words win over egg. */
export function guessDietTag(name: string): DietTag | null {
  const text = name.toLowerCase().replace(PLANT, ' ');
  const words = (text.match(/[a-z]+/g) ?? []).flatMap((w) => (w.endsWith('s') ? [w, w.slice(0, -1)] : [w]));
  // "Chicken, meatless", but not "meatless or meat".
  const meatless = /\b(?:meatless|vegetarian|veggie|vegan|plant-based)\b(?! .*\bor\b)/.test(text);
  if (/\bnon[- ]?veg/.test(text) || (!meatless && words.some((w) => NON_VEG.has(w)))) return 'non_veg';
  return words.some((w) => EGG.has(w)) ? 'egg' : null;
}
