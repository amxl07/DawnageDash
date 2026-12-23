// Turning a written meal ("Wheat Bread (2 pcs), Vegetables") into foods, one part at a time. Pure; relative imports only.
// Nothing is guessed into the plan: a part counts only once the coach has confirmed its food, unit and amount.
import { mealNutrients, roundNutrients } from './compute';
import { checkFood } from './food-checks';
import { partWarnings } from './guards';
import { foodsNamed, splitLegacyDescription, suggestFood, type LegacyPart } from './legacy';
import { formatAmount, formatKcal, legacyNumbers, signedAmount } from './summary';
import type { ClientDiet, Food, LegacyMeal, Meal, MealItem } from './types';
import { convertQuantity, isMassUnit, itemFromFood, parseQuantity, unitOptions, type UnitOption } from './units';

export interface ConvertPart {
  written: LegacyPart;
  food: Food | null;
  /** The amount as typed; empty until the text or the coach gives one. */
  amount: string;
  unitId: string | null;
  /** Why there is no food, or why the amount had to be left empty. null when the text gave both. */
  note: string | null;
  state: 'open' | 'confirmed' | 'skipped';
  /** Food, amount and unit are as read from the text, and the coach hasn't changed or reopened the part. */
  untouched: boolean;
}

// ---------------------------------------------------------------- the amount in the text

const MASS: Record<string, string[]> = { g: ['g', 'gm', 'gram'], ml: ['ml'] };
const PIECE = ['pc', 'piece', 'no', 'unit', 'whole'];
/** Units that measure a food out. "2 pcs" never means two of these. */
const MEASURES = ['katori', 'bowl', 'cup', 'glass', 'plate', 'tbsp', 'tsp', 'tablespoon', 'teaspoon', 'spoon', 'ladle', 'scoop', 'handful', 'serving', 'packet', 'bottle', 'can', 'oz'];
/** A base unit that is really a weight, however the food list spells it: "g", "g(1cone)". */
const WEIGHT = /^(?:g|gms?|grams?|kg|mls?|l)(?![a-z])/i;
const norm = (w: string): string => {
  const k = w.trim().toLowerCase().replace(/\.$/, '');
  return k.length > 2 && k.endsWith('s') && !k.endsWith('ss') ? k.slice(0, -1) : k;
};

/** The food's unit that a written unit means, or null when the food has none that it clearly means. */
function unitNamed(word: string, food: Food): UnitOption | null {
  const w = norm(word);
  const [base, ...portions] = unitOptions(food);
  const mass = Object.keys(MASS).find((id) => MASS[id].includes(w));
  if (mass) return base.id === mass ? base : null;
  // "72 g(1cone)" or "100 unit": one of that is a gram or a crumb, not the piece the text means. Only "1 pc" is one piece.
  const options = food.serving_size === 1 && !WEIGHT.test(base.label) ? [base, ...portions] : portions;
  const named = options.find((o) => norm(o.label) === w || norm(o.plural) === w);
  if (named || !PIECE.includes(w)) return named ?? null;
  const whole = options.filter((o) => !isMassUnit(o.id) && !MEASURES.includes(norm(o.label)));   // "2 pcs" of bread: 2 slices
  const pieces = whole.filter((o) => PIECE.includes(norm(o.label)));
  return pieces[0] ?? (whole.length === 1 ? whole[0] : null);
}

/** "Rice and Curd": two foods, unless the list has one that is called that. ("Tea/Coffee" is a choice, so its amount is for either.) */
const TWO_FOODS = /\sand\s|&/i;

/** The written amount in one of the food's own units. It stays empty, with the reason, unless both are clear. */
function writtenAmount(part: LegacyPart, food: Food): Pick<ConvertPart, 'amount' | 'unitId' | 'note'> {
  const none = (note: string) => ({ amount: '', unitId: null, note });
  const quantity = part.quantity === null ? null : parseQuantity(String(part.quantity));
  if (quantity === null) return none(/\d/.test(part.text) ? "The amount isn't clear from the text." : 'The text gives no amount.');
  if (TWO_FOODS.test(part.name) && foodsNamed(part.name, [food]).length === 0) return none('The text names more than one food, so whose amount it is isn\'t clear.');
  const said = `“${part.text.replace(part.name, '').replace(/^[\s:–—(-]+|[\s)]+$/g, '')}”`;   // as written: "1/2 cup"
  const unit = unitNamed(part.unit ?? part.name, food);   // "2 eggs": the name is the unit
  if (!unit && !part.unit) return none(`The text says ${said} without a unit.`);
  // "50 g with peanut butter": taking the 50 g would drop the rest without a word.
  if (!unit && unitNamed(part.unit!.split(/\s/)[0], food)) return none(`The text says ${said}, which is more than an amount.`);
  return unit ? { amount: formatAmount(quantity), unitId: unit.id, note: null } : none(`The text says ${said}, which is not a unit of ${food.name}.`);
}

// ---------------------------------------------------------------- the parts

const withFood = (part: LegacyPart, food: Food, untouched: boolean): ConvertPart =>
  ({ written: part, food, ...writtenAmount(part, food), state: 'open', untouched });

/** Every part of the text, each with the food of exactly that name if there is one. All are open: nothing converts by itself. */
export function startConvert(legacy: LegacyMeal, foods: Food[]): ConvertPart[] {
  return splitLegacyDescription(legacy.description).map((read) => {
    // "5 star" is a food, not five of something. Any other number in front ("2 eggs (100 g)") leaves two amounts to choose from.
    const called = (name: string) => foodsNamed(name, foods).length > 0;
    const unclear = /\d/.test(read.text) && called(read.text) || /^\d/.test(read.name) && !called(read.name);
    const written: LegacyPart = unclear ? { text: read.text, name: read.text, quantity: null, unit: null } : read;
    const food = suggestFood(written, foods);
    if (food) return withFood(written, food, true);
    const note = foodsNamed(written.name, foods).length > 1 ? 'More than one food has this name. Choose one.' : 'No food has exactly this name. Find it, or skip this part.';
    return { written, food: null, amount: '', unitId: null, note, state: 'open', untouched: true };
  });
}

/** Another food for this part. `typed` is an amount the coach typed in the search; without one, the written amount is used if it fits. */
export function chooseFood(part: ConvertPart, food: Food, typed: { unit: UnitOption; quantity: number } | null): ConvertPart {
  if (!typed) return withFood(part.written, food, false);
  return { written: part.written, food, amount: formatAmount(typed.quantity), unitId: typed.unit.id, note: null, state: 'open', untouched: false };
}

/**
 * The food list has rows with impossible numbers (673 kcal for one pine nut). A matching name says nothing about those, so the
 * coach is told, until someone has verified the food.
 */
export const doubtfulValues = (food: Food): boolean => !food.verified && checkFood(food).length > 0;

const unitOf = (part: ConvertPart): UnitOption | undefined => part.food ? unitOptions(part.food).find((o) => o.id === part.unitId) : undefined;

/** The food row this part becomes, null until it has a food, a unit and an amount. */
export function partItem(part: ConvertPart): MealItem | null {
  const unit = unitOf(part);
  const quantity = parseQuantity(part.amount);
  return part.food && unit && quantity !== null ? itemFromFood(part.food, unit, quantity) : null;
}

export const changeAmount = (part: ConvertPart, amount: string): ConvertPart => ({ ...part, amount, state: 'open', untouched: false });

/** Another unit keeps the amount of food (2 slices, 60 g), like in the plan. Without an amount yet, only the unit is set. */
export function changeUnit(part: ConvertPart, unitId: string): ConvertPart {
  const item = partItem(part);
  const next: ConvertPart = { ...part, unitId, state: 'open', untouched: false };
  const unit = unitOf(next);
  return item && unit ? { ...next, amount: formatAmount(convertQuantity(item, unit).quantity) } : next;
}

/** A part that isn't complete can't be confirmed. One that is opened again is the coach's to confirm by hand. */
export const setPartState = (part: ConvertPart, state: ConvertPart['state']): ConvertPart =>
  (state === 'confirmed' && !partItem(part) ? part : { ...part, state, untouched: part.untouched && state !== 'open' });

/**
 * The parts "Confirm N matches" confirms (T11-22), by their place: still open, with food, amount and unit read whole from the
 * text and untouched. Not among them, so confirmed one by one: a food found by search, a food with doubtful values, and a part
 * with a diet or allergy mark. None at all when the allergies couldn't be read, because then a missing mark means nothing.
 */
export function matchingParts(parts: ConvertPart[], check: { diet: ClientDiet; allergies: string | null; allergiesUnknown: boolean }): number[] {
  if (check.allergiesUnknown) return [];
  const matches = (p: ConvertPart) => p.state === 'open' && p.untouched && p.food !== null && partItem(p) !== null
    && !doubtfulValues(p.food) && partWarnings(p.written, p.food, check.diet, check.allergies).length === 0;
  return parts.map((p, i) => (matches(p) ? i : -1)).filter((i) => i >= 0);
}

// ---------------------------------------------------------------- the result

const confirmedItems = (parts: ConvertPart[]): MealItem[] =>
  parts.filter((p) => p.state === 'confirmed').map(partItem).filter((i): i is MealItem => i !== null);

export interface ConvertSummary {
  /** "340 kcal · P 36 · C 33 · F 8": as saved, and with the confirmed foods. */
  before: string;
  after: string;
  /** "−26 kcal"; null when the written meal never listed its calories. */
  difference: string | null;
  /** Set when the totals are more than 10% apart: "3,330 kcal more than written…". While parts are left, only when it is already too much. */
  warning: string | null;
  /** Parts still to confirm or skip. */
  left: number;
  ready: boolean;
  /** The parts that leave the plan, as written. */
  skipped: string[];
}

export function convertSummary(legacy: LegacyMeal, parts: ConvertPart[]): ConvertSummary {
  const saved = legacyNumbers(legacy);
  const n = roundNutrients(mealNutrients({ key: 'breakfast', title: '', items: confirmedItems(parts) }));
  const change = legacy.calories === null ? null : n.calories - legacy.calories;
  const left = parts.filter((p) => p.state === 'open').length;
  const apart = change !== null && (left > 0 ? change : Math.abs(change)) > 0.1 * legacy.calories!;
  return {
    before: `${saved.kcal === null ? 'Calories not listed' : `${saved.kcal} kcal`} · ${saved.macros}`,
    after: `${formatKcal(n.calories)} kcal · P ${formatAmount(n.protein)} · C ${formatAmount(n.carbs)} · F ${formatAmount(n.fats)}`,
    difference: change === null ? null : change === 0 ? 'no change' : `${signedAmount(change)} kcal`,
    warning: apart ? `${formatKcal(Math.abs(change!))} kcal ${change! > 0 ? 'more' : 'less'} than written. Check the foods and amounts before you convert.` : null,
    left,
    ready: left === 0,
    skipped: parts.filter((p) => p.state === 'skipped').map((p) => p.written.text),
  };
}

/** The meal as foods. Its title follows the foods until the coach writes one. */
export function convertedMeal(meal: Meal, parts: ConvertPart[]): Meal {
  if (parts.some((p) => p.state === 'open')) throw new Error('This meal is not finished: a part is neither confirmed nor skipped.');
  return { key: meal.key, title: '', items: confirmedItems(parts) };
}
