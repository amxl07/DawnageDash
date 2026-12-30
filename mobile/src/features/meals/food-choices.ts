import { COOKING_OIL_ID, isTyped, planFoods, type DayPlan, type EatenFood, type TypedFood } from '../../../../shared/meal-log';
import { foodNameKey } from '../../../../shared/nutrition/food-checks';
import { matchesName, parseFoodQuery, searchFoods, startingAmount, type FoodMatch } from '../../../../shared/nutrition/search';
import type { Food, MealItem } from '../../../../shared/nutrition/types';
import { isMassUnit, itemFromFood, unitOptions, type UnitOption } from '../../../../shared/nutrition/units';
import { byTheGram, MEASURES, nameParts, singular, withoutGroup } from '../../../../shared/nutrition/words';
import type { ShownMeal } from './useMeals';

/** What a client can add to a meal: a food of the list, one of a plan or an earlier meal with its amount, or one they typed in. */
export type Choice = { kind: 'food'; food: Food } | { kind: 'item'; item: MealItem } | { kind: 'typed'; food: TypedFood };

const FIRST = 12;
const FOUND = 20;

/** The same food each time it is chosen. A typed one has only its name. */
export const idOf = (food: EatenFood) => (isTyped(food) ? `typed:${foodNameKey(food.name)}` : food.food_id);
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

const eatenOf = (choice: Exclude<Choice, { kind: 'food' }>): EatenFood => (choice.kind === 'typed' ? choice.food : choice.item);

/** Before anything is typed: the foods of the planned meal, then what they ate lately, each once, at most 12. `there`: the meal has these already. */
export function firstChoices(plan: DayPlan['meals'][number] | null, logs: ShownMeal[], there: EatenFood[] = []): Choice[] {
  const has = new Set(there.map(idOf));
  return ownChoices(plan, logs).filter((choice) => choice.kind === 'food' || !has.has(idOf(eatenOf(choice)))).slice(0, FIRST);
}

/** What the search needs of a food beside its name. It doesn't look at the numbers: a typed one has its own. */
const ANY = { serving_size: 1, serving_unit: 'serving', calories: 0, protein: 0, carbs: 0, fats: 0, verified: true, diet_tag: null, aliases: [], portions: [], coach_id: null };
/** The search gets a food ready once and knows it again, so it has to be the same one each time. */
const searchable = new WeakMap<EatenFood, Food>();
function asFood(choice: Choice): Food {
  if (choice.kind === 'food') return choice.food;
  const eaten = eatenOf(choice);
  let food = searchable.get(eaten);
  if (!food) {
    food = isTyped(eaten) ? { ...ANY, id: idOf(eaten), name: eaten.name }
      : { ...ANY, ...eaten.base, id: idOf(eaten), name: eaten.food_name, portions: eaten.unit === eaten.base.serving_unit ? [] : [{ label: eaten.unit, plural: eaten.unit_plural, base_amount: eaten.unit_base_amount, grams: eaten.unit_grams, step: eaten.unit_step }] };
    searchable.set(eaten, food);
  }
  return food;
}

/** Nobody's diet is asked: every client finds every food. */
const find = (foods: Food[], text: string): FoodMatch[] => searchFoods(foods, text, 'Non-Vegetarian', { showAll: true, limit: Infinity });

const wordsOf = (text: string) => text.toLowerCase().split(/[^a-z]+/).filter(Boolean).map(singular);
/** What a food is measured in. The first word of a portion says it: "cup whole kernels" is a cup. */
const isMeasure = (label: string) => MEASURES.includes(wordsOf(label.trim().split(/\s+/)[0])[0]);

/** Who types one of these cooks with flour. Everybody else looks for what is made of it: "chapati" is one of the names of its flour. */
const FLOUR_WORDS = new Set(['flour', 'atta', 'maida', 'besan', 'sooji']);
/** "Wheat flour, whole-grain" and "Seeds, sesame flour"; not "Tortilla, wheat flour", which is eaten as it is. */
const isFlour = ({ name }: Food) => /flour/i.test(name) && /\bflour(?:\s+or\s.*)?$/i.test(nameParts(withoutGroup(name))[0] ?? '');
/**
 * Foods that come first for a word, where the order of the search isn't what people mean by it.
 * tea: of all teas the search puts the shortest names first, so bubble tea and ginger tea came before the two that people drink every day.
 */
const FIRST_FOR = new Map([['tea', ['Tea with milk and sugar (chai)', 'Tea or coffee (no milk)']]]);

/**
 * What a client is most likely to eat comes first; everything else stays in the order of the search. After the foods of FIRST_FOR come those
 * that the typed amount can be used for, then those with a note, and flour comes last.
 */
function inOrder(found: FoodMatch[], text: string): FoodMatch[] {
  const words = parseFoodQuery(text).words.map(singular);
  const wantsFlour = words.some((word) => FLOUR_WORDS.has(word));
  // "1 cup tea" and "2 small teas" are tea; "ginger tea" is another one.
  const isAmount = (word: string, { portions }: Food) => isUnit(word) || portions.some(({ label }) => label === word);
  const word = words.find((each) => FIRST_FOR.has(each)) ?? '';
  const firsts = FIRST_FOR.get(word) ?? [];
  const place = ({ food, note }: FoodMatch) => {
    if (firsts.includes(food.name) && words.every((each) => each === word || isAmount(each, food))) return firsts.indexOf(food.name) - firsts.length;
    return !wantsFlour && isFlour(food) ? 2 : note ? 1 : 0;
  };
  return found.map((match) => ({ match, at: place(match) })).sort((a, b) => a.at - b.at).map(({ match }) => match);
}

/** At most 20, the client's own foods first when they match. `own` is ownChoices, so that a food of three weeks ago is found too. */
export function searchChoices(text: string, foods: Food[], own: Choice[]): Choice[] {
  const mine = own.map(asFood);
  const byId = new Map(mine.map(({ id }, index) => [id, own[index]]));
  const listed = find(foods, text);
  // The search can't read another script, as in "ചോറ്". A name in it is looked for as it was written.
  const written = text.trim() ? mine.filter((food) => matchesName(food, text)) : [];
  // The list also finds one of theirs by a name that only the list knows: "chapati".
  const theirs = new Set([...find(mine, text).map(({ food }) => food), ...written, ...listed.map(({ food }) => food)].flatMap(({ id }) => byId.get(id) ?? []));
  const others = inOrder(listed.filter(({ food }) => !byId.has(food.id)), text).map(({ food }): Choice => ({ kind: 'food', food }));
  return [...theirs, ...others].slice(0, FOUND);
}

/** One household portion weighs so much, in g or ml. Less is one almond, more is a whole papaya. */
const PORTION = { from: 20, to: 300 };
/** The most a cup may have to be what somebody starts with, in kcal: a cup of almonds has twice that. From there on 100 g is rich food too. */
const MOST = 400;
/** What a client starts with of rich food, in g: a handful of nuts. */
const LITTLE = 30;
/** Nobody here counts these, "fl oz (no ice)" neither. "10 oz container" is a container. */
const OUNCES = /^(?:fl(?:uid|\.)?\s*)?(?:oz|ounces?)\b/i;

/** What a client starts with when they typed no amount: one household portion, else what the dashboard starts with, or 30 g of rich food. */
export function clientAmount(food: Food): { unit: UnitOption; quantity: number } {
  const { unit: base, quantity } = startingAmount(food, null);
  const inMass = { unit: base, quantity };
  // A counted food starts with one already.
  if (!isMassUnit(base.id) || byTheGram(food.name)) return inMass;
  const kcal = (amount: number) => (food.serving_size > 0 ? (food.calories * amount) / food.serving_size : 0);
  const portion = unitOptions(food).find(({ id, label, base_amount }) => id !== base.id && !OUNCES.test(label) && base_amount >= PORTION.from && base_amount <= PORTION.to);
  if (portion && !(isMeasure(portion.label) && kcal(portion.base_amount) > MOST)) return { unit: portion, quantity: 1 };
  return kcal(100) > MOST ? { unit: base, quantity: LITTLE } : inMass;
}

/** "tbsp honey" is one of them, though no number was typed. In "almonds" the word is the food, and not a unit of 1.2 g. */
const namesUnit = ({ food, unit, note }: FoodMatch) => note === null && !isMassUnit(unit.id) && !wordsOf(food.name).includes(wordsOf(unit.label)[0]);

/**
 * A choice as it comes into the meal: with the amount in the text ("200 g rice"), else the one it had, else a usual one. `note`: why the
 * amount that was typed isn't used. One of their own is looked up in the list for its units; without the list it has the one it came in.
 */
export function chosenFood(choice: Choice, text: string, foods: Food[]): { food: EatenFood; note: string | null } {
  if (choice.kind === 'typed') return { food: choice.food, note: null };
  const listed = choice.kind === 'food' ? choice.food : foods.find(({ id }) => id === choice.item.food_id) ?? asFood(choice);
  const [found] = find([listed], text);
  const { unit, quantity } = found && (found.amountTyped || namesUnit(found)) ? found : clientAmount(listed);
  // The dashboard writes the note with straight apostrophes.
  const note = found?.note?.replace(/'/g, '’') ?? null;
  return { food: choice.kind === 'item' && !found?.amountTyped ? choice.item : itemFromFood(listed, unit, quantity), note };
}

/** What a food is measured or counted in. "Eggs" aren't: two eggs are eggs. */
const UNITS = new Set([...MEASURES, 'glasses', 'piece', 'slice', 'fl oz']);
const isUnit = (word = '') => UNITS.has(word) || UNITS.has(singular(word));

/** The parts of a text as the search takes them: "200g" is two. */
const PARTS = /\d[\d.,/]*(?=[a-z])|\S+/gi;
/** What an amount is written with. A part with any other letter is a word of the client's, which the search wouldn't even see. */
const PLAIN = /^[!-~–—¼½¾⅓⅔]+$/;
/** "( 1 1/2 cups )" is five. */
const MOST_PARTS = 6;
/** The search knows neither "1 1/2" nor "½". How much it is doesn't matter for a name. */
const FRACTION = /(?:\d+\s+)?\d+\/\d+|\d*\s*[¼½¾⅓⅔]/g;

/** Whether this is an amount and nothing else, by the search's own rules: they find another word beside a food only when it is a unit. */
function readAmount(piece: string): { hasUnit: boolean } | null {
  const { quantity, refused, unitWord, words } = parseFoodQuery(`${piece.replace(FRACTION, '1')} food`);
  if ((quantity === null && !refused) || words.length > 2 || (words.length === 2 && (unitWord || !isUnit(words[0])))) return null;
  return { hasUnit: unitWord !== null || words.length === 2 };
}

/** Where the amount is in a text, with its unit. The first one that has a unit, or else the first number: in "7 up 200 ml" the 7 is a name. */
function placeOfAmount(text: string): { start: number; end: number } | undefined {
  const parts = Array.from(text.matchAll(PARTS), ({ 0: part, index }) => ({ part, start: index, end: index + part.length }));
  const amounts = parts.flatMap(({ part, start }, at) => {
    if (at > 0 && /[a-z]/i.test(part)) return [];   // "two" is a number only in front
    for (let to = Math.min(parts.length, at + MOST_PARTS); to > at; to -= 1) {
      const piece = parts.slice(at, to);
      const { end } = piece[piece.length - 1];
      const amount = piece.every((one) => PLAIN.test(one.part)) && !/^\s*and\b/i.test(text.slice(end)) ? readAmount(piece.map((one) => one.part).join(' ')) : null;   // not "half and half"
      if (amount) return [{ start, end, ...amount }];
    }
    return [];
  });
  return amounts.find(({ hasUnit }) => hasUnit) ?? amounts[0];
}

/**
 * The name to start with for a food that is typed in, by what was searched for: "2 cups of rice" is rice. Only the amount and its unit go; the
 * search knows no letters but a to z, so the other words are those of the client. A unit counts only beside its number: cup noodles stay that.
 */
export function typedName(text: string): string {
  const typed = text.trim();
  const amount = placeOfAmount(typed);
  const before = amount ? typed.slice(0, amount.start).replace(/[\s,;:]+$/, '') : typed;
  const after = amount ? typed.slice(amount.end).trim().replace(/^of(?:\s+|$)/i, '') : '';
  const name = [before, after].filter(Boolean).join(' ') || typed;
  return name.charAt(0).toUpperCase() + name.slice(1);
}
