// What the owner's answer to a question makes of the text it is about. Read generously, because it is typed on a phone, but never guessed:
// an answer is a food and an amount that are both clear, or it says what is wrong with it.
import { itemNutrients } from '../../client/src/lib/nutrition/compute';
import { chooseFood, partItem, type ConvertPart } from '../../client/src/lib/nutrition/convert';
import { doubtfulValues } from '../../client/src/lib/nutrition/food-checks';
import { partWarnings } from '../../client/src/lib/nutrition/guards';
import { foodsNamed, searchWords, suggestFood } from '../../client/src/lib/nutrition/legacy';
import { readNumber } from '../../client/src/lib/nutrition/numbers';
import { searchFoods } from '../../client/src/lib/nutrition/search';
import { DIET_LABELS, formatAmount, formatKcal } from '../../client/src/lib/nutrition/summary';
import type { ClientDiet, Food, MealItem } from '../../client/src/lib/nutrition/types';
import { isMassUnit } from '../../client/src/lib/nutrition/units';

// ---------------------------------------------------------------- reading it

const LEAVE = /^(?:leave|skip)(?: (?:it|this|that|one|question|meal|as|text|written|empty|blank|for|now))*$|^(?:no|none|nothing|no (?:idea|change|answer)|not sure|unsure|(?:i )?(?:don['’]?t|do not) know|later|n\/a|as (?:text|written)|keep (?:it )?as (?:text|written)|[-–—?]+)$/i;
/** "yes", also at the end: "Paneer 100 g, yes". */
const YES = /^(?:yes|yep|yeah|y|ok|okay|correct|right)\b[\s,.:;–—-]*|[\s,.:;–—-]+yes$/i;
/** What people add to a yes. */
const IT_IS_RIGHT = /^(?:please|keep)?\s*(?:(?:it|that|this)(?:['’]?s| is)?\s*)?(?:right|correct|fine|ok|okay|good|true)?(?: as (?:it (?:is|stands)|written))?$/i;
/** Asks for a correction. "Correct" alone is a yes. */
const CORRECT_IT = /\bplease\s+correct\b|\bcorrect\s+(?:it|this|that|them|the)\b/i;
/** "No, use Low Fat Paneer". Not "no low fat paneer", which may mean the opposite. */
const NO_BUT = /^no(?:\s*[,.:;–—-]\s*|\s+(?=it |use |take ))(?:it (?:is|should be) |use |take )?/i;
/** What people put in front of a number: "about 100 g", "it is 275". */
const FILLER = /^(?:(?:it(?:['’]?s| is| should be)|should be|about|around|approx(?:\.|imately)?|ca\.?|~)\s*)+(?=\d)/i;

const NUMBER = String.raw`\d+\/[1-9]\d*|\d[\d.,]*`;
const RANGE = /\d\s*(?:g|ml|pcs)?\s*(?:[-–—]|\bto\b|\bor\b)\s*\d/i;
const UNIT = /^(?:g|gms?|grams?|mls?|pcs?|pieces?|slices?|scoops?|cups?|glass(?:es)?|bowls?|katoris?|tbsp|tsp|k?cal(?:orie)?s?)$/i;
const FOOD_FIRST = new RegExp(String.raw`^(.*?)[\s:–—(-]*(?<![\d/.,])(${NUMBER})\s*([a-z][^)]*)?\)?$`, 'i');
const AMOUNT_FIRST = new RegExp(String.raw`^(${NUMBER})\s*([a-z]+)\.?\s+(?:of\s+)?(\S.*)$`, 'i');
const CALORIES = /^k?cal(?:orie)?s?\b/i;

type Reading =
  | { kind: 'leave' } | { kind: 'yes' } | { kind: 'unclear'; problem: string }
  /** An empty name is the food the text names already. No amount: the one in the text. */
  | { kind: 'food'; said: string; sure: boolean; name: string; amount: { number: string; unit: string } | null };

function readAnswer(answer: string, isFood: (name: string) => boolean): Reading {
  const trim = (s: string) => s.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  let said = trim(answer);
  if (!isFood(said)) said = trim(said.replace(/[.!,;:\s]+$/, ''));
  if (!said || LEAVE.test(said)) return { kind: 'leave' };

  const yes = isFood(said) ? null : said.match(YES);
  if (!isFood(said) && CORRECT_IT.test(said)) return { kind: 'unclear', problem: NOT_CALORIES };
  if (yes) said = trim(said.replace(YES, ''));
  if (yes && IT_IS_RIGHT.test(said)) return { kind: 'yes' };
  const sure = yes !== null && /\by/i.test(yes[0]);   // "ok, Paneer" is only a way to start; "yes, Paneer" is what a problem asks for
  if (!isFood(said)) said = said.replace(NO_BUT, '').replace(FILLER, '').replace(/([a-z)]),(?=\d)/gi, '$1, ');

  const unclear = (problem: string): Reading => ({ kind: 'unclear', problem });
  const food = (name: string, amount: { number: string; unit: string } | null): Reading => ({ kind: 'food', said, sure, name: name.trim().replace(/[,;:]$/, ''), amount });
  if (isFood(said)) return food(said, null);   // a food's own name may hold a number
  if (RANGE.test(said)) return unclear(`“${said}” is a range. Write one amount.`);
  const first = said.match(AMOUNT_FIRST);
  if (first && (isFood(first[3]) || UNIT.test(first[2]))) return CALORIES.test(first[2]) ? unclear(NOT_CALORIES) : food(first[3], { number: first[1], unit: first[2] });
  const m = said.match(FOOD_FIRST);
  if (!m) return food(said, null);
  const [, name, number, unit = ''] = m;
  if (/\d/.test(unit)) return unclear(`“${said}” has two amounts. Write one food and one amount.`);
  if (CALORIES.test(unit)) return unclear(NOT_CALORIES);
  return food(!name && !unit ? '' : !name && isFood(unit) ? unit : name, { number, unit: !name && isFood(unit) ? '' : unit.trim() });
}

const NOT_CALORIES = "The calories of a food can't be corrected here. They come from the food list, so say which number is right and it is corrected there first. Then this question goes away.";

// ---------------------------------------------------------------- foods

/** The calories that its protein, carbs and fat add up to. */
export const macroKcal = (f: Food) => Math.round(4 * f.protein + 4 * f.carbs + 9 * f.fats);
const perServing = (f: Food) => `${formatAmount(f.calories)} kcal per ${formatAmount(f.serving_size)} ${f.serving_unit}`;
export const wrongNumbers = (f: Food) => `${perServing(f)}, but its protein, carbs and fat add up to ${macroKcal(f)} kcal`;

/** The foods a name may mean, those with wrong-looking numbers last. */
export function closestFoods(name: string, foods: Food[]): Food[] {
  const words = searchWords(name);
  const find = (text: string) => searchFoods(foods, text, 'Non-Vegetarian', { limit: 10 }).map((m) => m.food);
  const all = find(words);
  // No food has all the words: up to three for each of them.
  const found = all.length > 0 ? all : words.split(' ').filter((w) => w.length > 2).flatMap((w) => { const some = find(w); return [...some.filter((f) => !doubtfulValues(f)).slice(0, 3), ...some.filter(doubtfulValues).slice(0, 2)]; });
  return Array.from(new Set(found)).sort((a, b) => Number(doubtfulValues(a)) - Number(doubtfulValues(b)));
}

/** An amount to show how an answer is written. The owner fills in the right one. */
export const exampleAmount = (food: Food): string => (food.serving_unit === 'ml' ? '150 ml' : food.serving_unit === 'g' ? `${food.calories > 300 ? 10 : 100} g` : `1 ${food.serving_unit}`);

// ---------------------------------------------------------------- using it

/** "1,000", "62,5" and "0,25" can only be read in one way. "1,00" can be a slip for 100 or 1,000. */
const CLEAR_COMMA = /^(?:[^,]*|[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?|\d+,\d|0,\d+)$/;
const A_LOT = { kcal: 400, grams: 500 };
const VERY_LITTLE = 5;

/** More, or less, than one food in one meal usually is: likely a typing mistake, and one answer goes into many meals. */
function oddAmount(item: MealItem, said: string): string {
  const kcal = itemNutrients(item).calories;
  const base = item.quantity * item.unit_base_amount;
  const grams = isMassUnit(item.base.serving_unit) ? base : null;
  const adds = `${formatKcal(kcal)} kcal each time`;
  if (kcal > A_LOT.kcal || (grams !== null && grams > A_LOT.grams)) return `“${said}” is a lot of ${item.food_name} for one meal: ${adds}.`;
  return grams !== null && grams < VERY_LITTLE ? `“${said}” is very little ${item.food_name}: ${adds}.` : '';
}

/** How to write this food as the answer: its name alone when it takes the amount in the text, else with an amount. */
const example = (part: ConvertPart, food: Food): string => (partItem(chooseFood(part, food, null)) ? food.name : `${food.name} ${exampleAmount(food)}`);

/** The part with the answer's food and amount, or why it can't be used. null when the text is to stay as it is. */
export function applyAnswer(part: ConvertPart, answer: string, foods: Food[], diet: ClientDiet): { part: ConvertPart } | { problem: string } | null {
  const read = readAnswer(answer, (name) => foodsNamed(name, foods).length > 0);
  if (read.kind === 'leave') return null;
  if (read.kind === 'unclear') return { problem: read.problem };
  const usable = (name: string) => closestFoods(name, foods).filter((f) => !doubtfulValues(f));
  const incomplete = () => {
    const suggested = part.food ?? usable(part.written.name)[0];
    return { problem: `“${part.written.text}” needs ${part.food ? 'an amount' : 'a food'}${suggested ? `, for example “${example(part, suggested)}”` : ''}.` };
  };
  if (read.kind === 'yes') return partItem(part) ? { part } : incomplete();

  const { said, sure, name, amount } = read;
  const food = name ? suggestFood({ name }, foods) : part.food;
  if (!food) {
    if (!name) return incomplete();
    const closest = usable(name).slice(0, 4).map((f) => f.name).join(', ');
    return { problem: foodsNamed(name, foods).length > 1
      ? `More than one food in the list is called “${name}”, with different values.`
      : `No food in the list is called “${name}”.${closest ? ` Closest: ${closest}.` : ''}` };
  }
  const quantity = amount && readNumber(amount.number);
  // The file asks which number of this food is right, so a number alone is about its calories: "yes, 375", "275".
  if (amount && !name && doubtfulValues(food) && !UNIT.test(amount.unit)) return sure && quantity === food.calories && partItem(part) ? { part } : { problem: NOT_CALORIES };
  if (amount && !amount.unit) return { problem: `“${said}” needs a unit, for example “${food.name} ${amount.number} ${food.serving_unit}”.` };
  if (amount && (quantity === null || !CLEAR_COMMA.test(amount.number))) return { problem: `The amount “${amount.number}” isn't clear. Write it without a comma, for example “${exampleAmount(food)}”, with a point for a part of one: “1.5”.` };

  // What the owner has to look at once more. A "yes" with the answer says that it was meant.
  const wrong = doubtfulValues(food) && !sure ? `The food list's numbers for ${food.name} look wrong: ${wrongNumbers(food)}. Correct that food in the food list first, or name another food. ` : '';
  // The answer's own amount, or the one the text already gives.
  const next = chooseFood(amount ? { ...part, written: { text: said, name: name || food.name, quantity, unit: amount.unit } } : part, food, null);
  const item = partItem(next);
  if (!item) {
    const unit = amount?.unit ?? part.written.unit;
    const why = unit && next.note?.includes('is not a unit of') ? `The food list has no “${unit}” for ${food.name}, only ${formatAmount(food.serving_size)} ${food.serving_unit}.`
      : amount ? `The amount “${amount.number} ${amount.unit}” isn't clear.` : "The amount isn't clear from the text.";
    return { problem: `${wrong}${why} Write the amount you mean, for example “${food.name} ${exampleAmount(food)}”.` };
  }
  const offDiet = partWarnings({ text: food.name, name: food.name, quantity: null, unit: null }, food, diet, null);
  if (offDiet.length > 0) return { problem: `${food.name} can't go in a ${DIET_LABELS[diet].toLowerCase()} template (${offDiet.join(', ').toLowerCase()}).` };
  const odd = `${wrong}${amount && !sure ? oddAmount(item, `${amount.number} ${amount.unit}`) : ''}`;
  if (odd) return { problem: `${odd.trim()} If it is right after all, answer “yes, ${said}”.` };
  return { part: { ...next, written: part.written } };
}
