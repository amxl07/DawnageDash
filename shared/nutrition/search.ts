import { guessDietTag } from './food-checks';
import { dietWarning } from './guards';
import { MAX_QUANTITY, readNumber } from './numbers';
import type { ClientDiet, Food } from './types';
import { isMassUnit, oneServing, roundToStep, unitOptions, usualQuantity, type UnitOption } from './units';
import { byTheGram, foodNames, MADE, MEASURES, nameParts, singular, withoutGroup } from './words';

export interface FoodMatch {
  food: Food; unit: UnitOption; quantity: number; dietWarning: string | null;
  /** The quantity comes from what was typed. Otherwise it is only the usual amount to start with. */
  amountTyped: boolean;
  /** Why the amount that was typed isn't the quantity, for the coach to read. null when it is, or when none was typed. */
  note: string | null;
}

const MASS_WORDS = new Set(['g', 'gm', 'gms', 'gram', 'grams', 'ml', 'mls']);
/** Larger units, in the g or ml a food is measured in. */
const LARGER: Record<string, readonly [number, 'g' | 'ml']> = Object.fromEntries([
  ...['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms'].map((w) => [w, [1000, 'g']]),
  ...['l', 'ltr', 'ltrs', 'litre', 'litres', 'liter', 'liters'].map((w) => [w, [1000, 'ml']]),
  ...['lb', 'lbs', 'pound', 'pounds'].map((w) => [w, [453.6, 'g']]),
]);
/** "2 pcs egg", "2 nos egg". Only right after a number: "no" is a word too. */
const PIECES = new Set(['pc', 'pcs', 'no', 'nos']);
const NUMBER_WORDS = ['half', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const NUM = /^(?:\d+(?:\.\d+)?|\d+\/[1-9]\d*)$/;
/** Kept to the 2 decimals the quantity field shows, so "1/3 katori" adds exactly what is on screen. */
const toNum = (s: string): number => Math.round((readNumber(s) ?? 0) * 100) / 100;
/** "1,000 g rice" and "1,5 roti": a comma inside a number belongs to the number. Every other comma only separates words. */
const plainNumbers = (text: string) => text.replace(/\d+(?:,\d+)+(?:\.\d+)?/g, (m) => String(readNumber(m) ?? m));
/** "Two eggs", "an apple", "half a roti". Not "half and half", and not a word on its own. */
const numbersInWords = (text: string) => text
  .replace(new RegExp(`^\\s*(${NUMBER_WORDS.join('|')})(?:\\s+of)?(?:\\s+an?)?\\s+(?!and\\b)(?=\\S)`), (_, w: string) => `${w === 'half' ? 0.5 : NUMBER_WORDS.indexOf(w)} `)
  .replace(/^\s*an?\s+(?=\S)/, '1 ');
/** One spelling for an omelette, which USDA calls an omelet: also while the word is still being typed. */
const norm = (w: string) => singular(w.toLowerCase()).replace(/^omelett?e?$/, 'omelet');
/** A dot counts only inside a number: "1.5", ".5". The one that ends "2 roti." does not. */
const plainDots = (text: string) => text.replace(/(^|\s)\.(?=\d)/g, '$10.').replace(/\.(?!\d)/g, ' ').replace(/([a-z])\.(?=\d)/g, '$1 ');
const tokens = (s: string) => plainDots(s.toLowerCase()).split(/[^a-z0-9.]+/).filter(Boolean);
const isNumber = (word: string) => /^\d+(?:\.\d+)?$/.test(word);

export interface FoodQuery {
  quantity: number | null; unitWord: string | null; words: string[];
  /** Set when an amount was typed that can't be used: the reason. */
  refused?: string;
}

/** What a food is measured or served in, whatever the food: "cup", "slices", "kg". */
const isUnit = (word: string) => MASS_WORDS.has(word) || Object.hasOwn(LARGER, word) || SERVED.has(unitWord(word)) || MEASURES.includes(unitWord(word)) || /^(?:fl_oz|ounces?)$/.test(word);
/** "1 cup of rice", "200g of rice", "2 pcs of ladoo": this "of" belongs to the amount. The one in "cream of rice" belongs to the food. */
const isOfAmount = (word: string, at: number, parts: string[]) => {
  const [number, before] = [parts[at - 2] ?? '', parts[at - 1] ?? ''];
  return word === 'of' && (/^\d[\d./]*[a-z]*$/.test(before) || isUnit(before) || (PIECES.has(before) && NUM.test(number)));
};

/** An amount among the words: how much, in g or ml or by count, and which words it takes up. */
interface Amount { at: number; words: number; quantity: number; unitWord: string | null; piece: boolean }

function amountAt(parts: string[], at: number): Amount | null {
  const glued = parts[at].match(/^(\d+(?:\.\d+)?|\d+\/[1-9]\d*)([a-z]+)$/);
  if (!glued && !NUM.test(parts[at])) return null;
  const [number, unit] = glued ? [glued[1], glued[2]] : [parts[at], parts[at + 1] ?? ''];
  const amount = { at, words: glued ? 1 : 2, quantity: toNum(number), unitWord: null, piece: false };
  if (MASS_WORDS.has(unit)) return { ...amount, unitWord: unit };
  if (Object.hasOwn(LARGER, unit)) return { ...amount, quantity: Math.round(readNumber(number)! * LARGER[unit][0] * 100) / 100, unitWord: LARGER[unit][1] };
  if (PIECES.has(unit)) return { ...amount, piece: true };
  if (unit === 'x') return amount;
  if (!glued) return { ...amount, words: 1 };
  parts.splice(at, 1, number, unit);   // "2roti"
  return { ...amount, words: 1 };
}

export function parseFoodQuery(text: string): FoodQuery {
  // "Fl oz" is one unit. An ounce alone is a weight. "2%" is part of a name.
  const said = numbersInWords(text.toLowerCase()).replace(/\bfl(?:uid|\.)?\s*(?:oz|ounces?)\b/g, ' fl_oz ').replace(/(\d)\s*%/g, '$1_pct ');
  const range = plainNumbers(said).match(/(\d+(?:\.\d+)?)\s*(?:-|–|—|\bto\b)\s*(\d+(?:\.\d+)?)(?![\d_/.])/);
  const twoAmounts = range !== null && Number(range[1]) < Number(range[2]);
  const parts = plainDots(plainNumbers(twoAmounts ? plainNumbers(said).replace(range[0], ' ') : said)).replace(/[^a-z0-9./_\s]/g, ' ').trim().split(/\s+/).filter(Boolean)
    .filter((part, i, all) => !isOfAmount(part, i, all));
  // "7 up 200 ml": the amount is the one with a unit. Otherwise it is the first number.
  let amount: Amount | null = null;
  for (let i = 0; i < parts.length && !twoAmounts && !amount?.unitWord; i++) {
    const found = amountAt(parts, i);
    if (found && (!amount || found.unitWord)) amount = found;
  }
  const words = parts.flatMap((p, i) => {
    if (amount && i >= amount.at && i < amount.at + amount.words) return i === amount.at && amount.piece ? ['piece'] : [];
    return [p === 'fl_oz' ? 'fl oz' : /^ounces?$/.test(p) ? 'oz' : p.replace('_pct', '')];
  });
  if (twoAmounts) return { quantity: null, unitWord: null, words, refused: `You typed ${range[1]}-${range[2]}. Choose one amount.` };
  const unitWord = amount?.unitWord ?? null;
  if (amount?.quantity === 0) return { quantity: null, unitWord, words, refused: "An amount can't be 0, so what you typed isn't used." };
  if (!amount || !(amount.quantity > 0)) return { quantity: null, unitWord, words };
  // The same limit as the quantity field.
  if (amount.quantity > MAX_QUANTITY) return { quantity: null, unitWord, words, refused: `The most is ${MAX_QUANTITY.toLocaleString('en-US')}, so what you typed isn't used.` };
  return { quantity: amount.quantity, unitWord, words };
}

/** Words that say a food is as it comes. "Rice, white, cooked" is plainer than "Rice, fried". The white of an egg is another food. */
const PLAIN = new Set(['raw', 'cooked', 'boiled', 'brewed', 'plain', 'whole', 'white', 'fresh', 'dry', 'boneless', 'skinless']);
const isPlain = (word: string, first: string) => PLAIN.has(word) && !(word === 'white' && first === 'egg');
/** "Whole egg (raw)" is called "egg" too: whole only says that it isn't just the white. Whole milk and whole wheat are another kind. */
const withoutWhole = (name: string): string => name.replace(/^whole\s+(?=eggs?\b)/i, '');
/** The end of a USDA name that only says how the food was measured. */
const NOTE = /, no added fat$/i;
/** The end of a USDA name that says fat was added: another kind of the food, after the plain one. */
const ADDED_FAT = /\b(?:(fat) added|with (?:added )?(fat|oil|butter|margarine))$/i;
/** Made to stand in for a food: "Yogurt, soy" isn't what "yogurt" means, nor "Chicken, meatless" what "chicken" means. Rice without meat is still rice. */
const STAND_IN = /^(?:imitation|soy|(?:soy|almond|cashew|coconut|oat|rice) milk)$/i;
const standsIn = (part: string, first: string) => STAND_IN.test(part) || (/^meatless$/i.test(part) && guessDietTag(first) === 'non_veg');
/** What a food comes with or without, which is not what it is: "Tea, with milk", "Noodles with tomato sauce". */
const BESIDE = /\b(?:with|without|no|in|from|made|cooked)\b/i;
/** Up to here the name starts with exactly what was asked for. Such a food comes first, even unverified. */
const THE_FOOD = 1;
/** From here the words are somewhere in the name, and it may be another food: "Rice, fried, with chicken" for "fried chicken". */
const IN_THE_NAME = 5;

const wordsIn = (text: string): string[] => tokens(text).map(norm);
/** What a label says before its details: "cup" for "cup, diced". */
const head = (label: string): string => norm(label.split(/[,(]/)[0].trim());

/** Words as written, for one that is still being typed ("strawberri"), and in one form for singular and plural. */
interface Words { typed: string[]; one: string[] }
const readWords = (text: string): Words => ({ typed: tokens(text), one: wordsIn(text) });

interface Entry {
  name: string; words: Words; aliasWords: Words;
  /** The words that say it's more than the plain food, and those that say it's another kind of it. */
  extra: string[]; made: string[];
  /** It stands in for the food its name starts with. */
  standIn: boolean;
  /** What the name calls the food, its parts ("feta" for "Cheese, feta"), and its other names. */
  names: string[]; parts: string[]; aliases: string[];
  /** What it is, for the noun of a search: the words the name starts with ("chicken breast"), and the ends of its parts ("french fries"). */
  first: string[]; ends: string[];
  base: UnitOption; units: { unit: UnitOption; names: string[]; heads: string[] }[];
}
const entries = new WeakMap<Food, Entry>();
/** A food's words, read once: the list has thousands of foods and every key press searches all of them. */
function entryOf(food: Food): Entry {
  let entry = entries.get(food);
  if (!entry) {
    const [base, ...units] = unitOptions(food);
    const words = readWords(food.name);
    if (words.one.includes('raw')) words.one.push('fresh');   // "fresh blueberries"
    const parts = nameParts(food.name);
    const [first = '', ...rest] = parts;
    const standIns = rest.filter((part) => standsIn(part, first));
    entry = {
      name: food.name.toLowerCase(), words, aliasWords: readWords(food.aliases.join(' ')), base,
      extra: wordsIn(withoutGroup(food.name).replace(NOTE, '')).filter((w, _, [first]) => !isPlain(w, first)),
      made: [...rest.filter((part) => MADE.test(part)), ...standIns, ...rest.map((part) => part.match(ADDED_FAT)).map((fat) => fat?.[1] ?? fat?.[2] ?? '')].flatMap(wordsIn),
      standIn: standIns.length > 0, first: wordsIn(first), ends: parts.filter((part) => !BESIDE.test(part)).map((part) => wordsIn(part).join(' ')),
      names: [food.name, withoutWhole(food.name)].flatMap((name) => foodNames(name, wordsIn)), parts: parts.map((part) => wordsIn(part).join(' ')), aliases: food.aliases.map((a) => wordsIn(a).join(' ')),
      units: units.map((unit) => ({ unit, names: [unitWord(unit.label), unitWord(unit.plural)], heads: [unitWord(head(unit.label)), unitWord(head(unit.plural))] })),
    };
    entries.set(food, entry);
  }
  return entry;
}
/** Gets foods ready for the search, so that the first search doesn't do all of it at once. */
export function prepareFoods(foods: Food[], from: number, count: number): void {
  foods.slice(from, from + count).forEach(entryOf);
}

interface Found {
  /** Lower is a better match. */
  tier: number;
  /** How many words the name adds that say it's something other than the plain food, and whether it's another kind of it. */
  extra: number; made: boolean;
}
function match({ name, words, extra, made, standIn, names, parts, first, ends, aliases, aliasWords }: Entry, foodWords: string[]): Found | null {
  const wanted = foodWords.map(norm);
  const all = wanted.join(' ');
  const another = made.length > 0 && !made.some((w) => wanted.includes(w));
  const at = (tier: number): Found => ({ tier: standIn && another ? Math.max(tier, IN_THE_NAME) : tier, extra: extra.filter((w) => !wanted.includes(w)).length, made: another });
  const startIn = ({ typed, one }: Words) => wanted.every((w, i) => one.some((n) => n.startsWith(w)) || typed.some((n) => n.startsWith(foodWords[i])));

  if (name === foodWords.join(' ')) return at(0);
  if (names.includes(all)) return at(aliases.includes(all) ? 0 : THE_FOOD);   // of all teas, the one USDA also calls "tea"
  if (parts.includes(all) || aliases.includes(all)) return at(2);
  if (name.startsWith(foodWords.join(' '))) return at(3);
  if (ends.some((part) => part.endsWith(` ${all}`))) return at(4);   // "french fries" are fries, "fry sauce" isn't
  // Of "fried chicken" the last word says what it is, so chicken comes before rice with chicken.
  if (startIn(words)) return at(first.some((w) => w.startsWith(wanted[wanted.length - 1])) ? IN_THE_NAME : IN_THE_NAME + 1);
  return startIn(aliasWords) ? at(IN_THE_NAME + 2) : null;
}

/**
 * Whether a food answers a search of the food list: every word starts a word of its name, or of its other names, as in the
 * builder's search. Text with nothing the builder can read in it (another script) is looked for as written.
 */
export function matchesName(food: Food, text: string): boolean {
  const typed = text.trim().toLowerCase();
  if (!typed) return true;
  const words = tokens(typed);
  if (words.length === 0) return [food.name, ...food.aliases].some((name) => name.toLowerCase().includes(typed));
  return match(entryOf(food), words) !== null;
}

const isMeasure = (label: string) => MEASURES.includes(head(label));
/** One word for each measure, however it is written. */
const SAME: Record<string, string> = { tablespoon: 'tbsp', tbsps: 'tbsp', teaspoon: 'tsp', tsps: 'tsp' };
const unitWord = (word: string) => SAME[norm(word)] ?? norm(word);

/** The unit a typed word names: its whole name, else what it starts with. */
function unitNamed(word: string, { units }: Entry): UnitOption | undefined {
  const w = unitWord(word);
  const named = units.find((u) => u.names.includes(w)) ?? units.find((u) => u.heads.includes(w));
  // USDA counts pizza in pieces. Not the other way round: "2 pieces" of apple are no 2 slices.
  if (named || w !== 'piece') return (named ?? (w === 'slice' ? units.find((u) => u.heads.includes('piece')) : undefined))?.unit;
  const whole = units.filter((u) => !isMeasure(u.unit.label));
  return whole.length === 1 ? whole[0].unit : undefined;   // "2 pcs egg", for an egg that is only counted in eggs
}

/** How food is served in a plan. A food without a weight for it is still the food that was asked for. */
const SERVED = new Set(['katori', 'bowl', 'glass', 'plate', 'ladle', 'handful', 'serving', 'packet', 'bottle', 'spoon', 'scoop', 'slice', 'piece', 'cup', 'tbsp', 'tsp']);

/** An amount to start with, and why it isn't the one that was typed. */
export interface StartingAmount { unit: UnitOption; quantity: number; note: string | null }

/** Above these, a number without a unit is a weight: 150 chicken. Nobody serves 15 cups of oats either. */
const FEW = 20;
const FEW_MEASURES = 5;

const inWhat = (unit: string) => (unit === 'g' ? 'grams' : unit === 'ml' ? 'ml' : 'amount');
/**
 * The unit and amount a food starts with: the typed number, else the usual amount. A small number counts pieces or cups. When
 * nobody has noted what one weighs, it is not taken for that many grams: "2 idli" are not 2 g of idli.
 */
export function startingAmount(food: Food, typed: number | null): StartingAmount {
  const [base, ...portions] = unitOptions(food);
  if (!isMassUnit(base.id)) return { unit: base, quantity: Math.min((typed ?? 1) * oneServing(food), MAX_QUANTITY), note: null };
  const usual = usualQuantity(food, base);
  if (typed === null) return { unit: base, quantity: usual, note: null };
  const household = portions.find((p) => p.id !== 'oz');   // "2 rice" is 2 cups, never 2 ounces
  if (household && typed < (isMeasure(household.label) ? FEW_MEASURES : FEW)) return { unit: household, quantity: typed, note: null };
  if (typed >= FEW || household || byTheGram(food.name)) return { unit: base, quantity: typed, note: null };
  return { unit: base, quantity: usual, note: `You typed ${typed}, but the weight of one isn't known. Check the ${inWhat(base.id)}.` };
}

/** A weight typed for a food that is counted, and that nobody has weighed. */
const unweighed = (food: Food, q: FoodQuery): StartingAmount =>
  ({ ...startingAmount(food, null), note: q.quantity === null ? null : `You typed ${q.quantity} ${q.unitWord!.startsWith('m') ? 'ml' : 'g'}, but the weight of one isn't known. Check the amount.` });

/** "2 besan chilla" as a new food: its name ("Besan chilla"), and the amount to start with once the food exists. */
export function customFromQuery(text: string): { name: string; amountOf: (food: Food) => StartingAmount } {
  const q = parseFoodQuery(text);
  const name = q.words.join(' ');
  return {
    name: name.charAt(0).toUpperCase() + name.slice(1),
    amountOf: (food) => {
      if (q.refused) return { ...startingAmount(food, null), note: q.refused };
      if (!q.unitWord) return startingAmount(food, q.quantity);
      const [base] = unitOptions(food);
      return isMassUnit(base.id) ? { unit: base, quantity: q.quantity ?? usualQuantity(food, base), note: null } : unweighed(food, q);
    },
  };
}

/** The number is part of what the food is called: "5 star", "7 up". */
const isName = (q: FoodQuery, { words }: Entry) => q.quantity !== null && !q.unitWord && words.one.includes(String(q.quantity));

/** How much of this food the text asks for. `unit`: one of the food's own, named in the text. `otherMeasure`: one it doesn't have. */
function amountOf(food: Food, entry: Entry, q: FoodQuery, unit: UnitOption | undefined, otherMeasure: string | null): StartingAmount {
  const usual = (note: string | null) => ({ ...startingAmount(food, null), note });
  if (q.refused) return usual(q.refused);
  if (unit) return { unit, quantity: q.quantity ?? 1, note: null };
  if (otherMeasure) return usual(`You typed ${q.quantity} ${otherMeasure}, but the weight of that isn't known for this food. Check the ${inWhat(entry.base.id)}.`);
  if (!q.unitWord) return startingAmount(food, isName(q, entry) ? null : q.quantity);
  if (isMassUnit(entry.base.id)) return { unit: entry.base, quantity: q.quantity ?? usualQuantity(food, entry.base), note: null };
  // Typed grams on a per-piece food: convert through a portion that knows its grams, else the number can't be used.
  const weighed = entry.units.map((u) => u.unit).find((o) => o.grams && o.grams > 0);
  if (!weighed || q.quantity === null) return unweighed(food, q);
  return { unit: weighed, quantity: roundToStep(q.quantity / weighed.grams!, weighed.step === 'mass' ? 5 : weighed.step), note: null };
}

export function searchFoods(
  foods: Food[], text: string, diet: ClientDiet,
  opts: { showAll?: boolean; limit?: number; usage?: Record<string, number> } = {},
): FoodMatch[] {
  const q = parseFoodQuery(text);
  if (q.words.length === 0) return [];
  const found = findFoods(foods, q, diet, opts);
  if (found.length > 0 || !q.words.some(isNumber)) return found;
  // "2% milk" where no milk says 2%, or a second amount: the food is what the other words say.
  const words = q.words.filter((w) => !isNumber(w));
  return words.length === 0 ? [] : findFoods(foods, { ...q, words }, diet, opts);
}

function findFoods(foods: Food[], q: FoodQuery, diet: ClientDiet, opts: { showAll?: boolean; limit?: number; usage?: Record<string, number> }): FoodMatch[] {
  const rows: (Found & { m: FoodMatch; otherMeasure: boolean; ok: boolean })[] = [];

  for (const food of foods) {
    if (food.hidden) continue;
    const warning = dietWarning(food, diet);
    if (warning && !opts.showAll) continue;
    const entry = entryOf(food);

    // A word equal to one of this food's portion labels is the unit word.
    let unit: UnitOption | undefined;
    let foodWords = q.words;
    let ownUnitOnly = false;
    if (!q.unitWord) {
      const idx = q.words.findIndex((w) => unitNamed(w, entry));
      if (idx >= 0) {
        const w = q.words[idx];
        unit = unitNamed(w, entry);
        foodWords = q.words.filter((word, i) => i !== idx && !(word === 'of' && i === idx + 1));   // "2 cloves of garlic"
        if (foodWords.length === 0) { foodWords = [w]; ownUnitOnly = true; }
      }
    }
    let found = match(entry, foodWords);
    // "1 glass milk" for milk that has only cups: the number is of glasses, so it can't be used.
    let otherMeasure: string | null = null;
    if (!found && !unit && !q.unitWord && q.quantity !== null) {
      const idx = q.words.findIndex((w) => SERVED.has(unitWord(w)));
      if (idx >= 0 && q.words.length > 1) found = match(entry, q.words.filter((_, i) => i !== idx));
      if (found) otherMeasure = q.words[idx];
    }
    if (!found) continue;
    const tier = ownUnitOnly && found.extra === 0 ? Math.min(found.tier, THE_FOOD) : found.tier;   // "2 eggs": "Whole egg", before "Egg white"
    const amount = amountOf(food, entry, q, unit, otherMeasure);
    const amountTyped = q.quantity !== null && amount.note === null && !isName(q, entry);
    rows.push({ m: { food, ...amount, dietWarning: warning, amountTyped }, ...found, tier, otherMeasure: otherMeasure !== null, ok: !warning });
  }

  const usage = opts.usage ?? {};
  rows.sort((a, b) =>
    Number(b.tier <= THE_FOOD) - Number(a.tier <= THE_FOOD)
    || (a.tier <= THE_FOOD ? Number(a.made) - Number(b.made) : 0)
    || Number(b.m.food.verified) - Number(a.m.food.verified)
    || Number(b.ok) - Number(a.ok)
    || a.tier - b.tier
    || Number(a.otherMeasure) - Number(b.otherMeasure)
    || Number(a.made) - Number(b.made)
    || (usage[b.m.food.id] ?? 0) - (usage[a.m.food.id] ?? 0)
    || a.extra - b.extra
    || a.m.food.name.length - b.m.food.name.length
    || a.m.food.name.localeCompare(b.m.food.name));
  return rows.slice(0, opts.limit ?? 6).map((r) => r.m);
}
