import { dietWarning } from './guards';
import { MAX_QUANTITY, readNumber } from './numbers';
import type { ClientDiet, Food } from './types';
import { isMassUnit, roundToStep, unitOptions, type UnitOption } from './units';
import { foodNames, MADE, nameParts, singular, withoutGroup } from './words';

export interface FoodMatch {
  food: Food; unit: UnitOption; quantity: number; dietWarning: string | null;
  /** The quantity comes from what was typed. Otherwise it is only the usual amount to start with. */
  amountTyped: boolean;
}

const MASS_WORDS = new Set(['g', 'gm', 'gms', 'gram', 'grams', 'ml', 'mls']);
const NUM = /^(?:\d+(?:\.\d+)?|\d+\/[1-9]\d*)$/;
/** Kept to the 2 decimals the quantity field shows, so "1/3 katori" adds exactly what is on screen. */
const toNum = (s: string): number => Math.round((readNumber(s) ?? 0) * 100) / 100;
/** "1,000 g rice" and "1,5 roti": a comma inside a number belongs to the number. Every other comma only separates words. */
const plainNumbers = (text: string) => text.replace(/\d+(?:,\d+)+(?:\.\d+)?/g, (m) => String(readNumber(m) ?? m));
const norm = (w: string) => singular(w.toLowerCase());
/** A dot counts only inside a number: "1.5", ".5". The one that ends "2 roti." does not. */
const plainDots = (text: string) => text.replace(/(^|\s)\.(?=\d)/g, '$10.').replace(/\.(?!\d)/g, ' ').replace(/([a-z])\.(?=\d)/g, '$1 ');
const tokens = (s: string) => plainDots(s.toLowerCase()).split(/[^a-z0-9.]+/).filter(Boolean);

export function parseFoodQuery(text: string): { quantity: number | null; unitWord: string | null; words: string[] } {
  // "Fl oz" is one unit. An ounce alone is a weight.
  const said = text.toLowerCase().replace(/\bfl(?:uid|\.)?\s*(?:oz|ounces?)\b/g, ' fl_oz ');
  const parts = plainDots(plainNumbers(said)).replace(/[^a-z0-9./_\s]/g, ' ').trim().split(/\s+/).filter(Boolean).map((p) => (p === 'fl_oz' ? 'fl oz' : p));
  let quantity: number | null = null;
  let unitWord: string | null = null;
  const words: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const glued = p.match(/^(\d+(?:\.\d+)?|\d+\/[1-9]\d*)([a-z]+)$/);
    if (quantity === null && glued) {
      quantity = toNum(glued[1]);
      if (MASS_WORDS.has(glued[2])) unitWord = glued[2]; else words.push(glued[2]);
    } else if (quantity === null && NUM.test(p)) {
      quantity = toNum(p);
      if (i + 1 < parts.length && MASS_WORDS.has(parts[i + 1])) { unitWord = parts[i + 1]; i++; }
    } else {
      words.push(/^ounces?$/.test(p) ? 'oz' : p);
    }
  }
  if (quantity !== null && !(quantity > 0 && quantity <= MAX_QUANTITY)) quantity = null;   // the same limits as the quantity field
  return { quantity, unitWord, words };
}

/** Words that say a food is as it comes. "Rice, white, cooked" is plainer than "Rice, fried". The white of an egg is another food. */
const PLAIN = new Set(['raw', 'cooked', 'boiled', 'brewed', 'plain', 'whole', 'white', 'fresh', 'dry', 'boneless', 'skinless']);
const isPlain = (word: string, first: string) => PLAIN.has(word) && !(word === 'white' && first === 'egg');
/** "Whole egg (raw)" is called "egg" too: whole only says that it isn't just the white. Whole milk and whole wheat are another kind. */
const withoutWhole = (name: string): string => name.replace(/^whole\s+(?=eggs?\b)/i, '');
/** The end of a USDA name that only says how the food was measured. */
const NOTE = /, no added fat$/i;
/** Up to here the name starts with exactly what was asked for. Such a food comes first, even unverified. */
const THE_FOOD = 1;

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
  /** What the name calls the food, its parts ("feta" for "Cheese, feta"), and its other names. */
  names: string[]; parts: string[]; aliases: string[];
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
    entry = {
      name: food.name.toLowerCase(), words, aliasWords: readWords(food.aliases.join(' ')), base,
      extra: wordsIn(withoutGroup(food.name).replace(NOTE, '')).filter((w, _, [first]) => !isPlain(w, first)),
      made: nameParts(food.name).slice(1).filter((part) => MADE.test(part)).flatMap(wordsIn),
      names: [food.name, withoutWhole(food.name)].flatMap((name) => foodNames(name, wordsIn)), parts: nameParts(food.name).map((part) => wordsIn(part).join(' ')), aliases: food.aliases.map((a) => wordsIn(a).join(' ')),
      units: units.map((unit) => ({ unit, names: [norm(unit.label), norm(unit.plural)], heads: [head(unit.label), head(unit.plural)] })),
    };
    entries.set(food, entry);
  }
  return entry;
}

interface Found {
  /** Lower is a better match. */
  tier: number;
  /** How many words the name adds that say it's something other than the plain food, and whether it's another kind of it. */
  extra: number; made: boolean;
}
function match({ name, words, extra, made, names, parts, aliases, aliasWords }: Entry, foodWords: string[]): Found | null {
  const wanted = foodWords.map(norm);
  const all = wanted.join(' ');
  const at = (tier: number): Found => ({
    tier, extra: extra.filter((w) => !wanted.includes(w)).length, made: made.length > 0 && !made.some((w) => wanted.includes(w)),
  });
  const startIn = ({ typed, one }: Words) => wanted.every((w, i) => one.some((n) => n.startsWith(w)) || typed.some((n) => n.startsWith(foodWords[i])));

  if (name === foodWords.join(' ')) return at(0);
  if (names.includes(all)) return at(aliases.includes(all) ? 0 : THE_FOOD);   // of all teas, the one USDA also calls "tea"
  if (parts.includes(all) || aliases.includes(all)) return at(2);
  if (name.startsWith(foodWords.join(' '))) return at(3);
  if (startIn(words)) return at(4);
  return startIn(aliasWords) ? at(5) : null;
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

/** The unit a typed word names: its whole name, else what it starts with. */
function unitNamed(word: string, { units }: Entry): UnitOption | undefined {
  const w = norm(word);
  // USDA counts pizza in pieces. Not the other way round: "2 pieces" of apple are no 2 slices.
  return (units.find((u) => u.names.includes(w)) ?? units.find((u) => u.heads.includes(w)) ?? (w === 'slice' ? units.find((u) => u.heads.includes('piece')) : undefined))?.unit;
}

/** How food is served in a plan. A food without a weight for it is still the food that was asked for. */
const SERVED = new Set(['katori', 'bowl', 'glass', 'plate', 'ladle', 'handful', 'serving', 'packet', 'bottle', 'spoon', 'scoop', 'slice', 'piece']);

/** The unit and amount a food starts with: the typed number (household unit when it is small), else 100 g or 1. */
export function startingAmount(food: Food, typed: number | null): { unit: UnitOption; quantity: number } {
  const [base, ...portions] = unitOptions(food);
  const household = portions.find((p) => p.id !== 'oz');   // "2 rice" is 2 cups, never 2 ounces
  const unit = isMassUnit(base.id) && typed !== null && typed < 20 && household ? household : base;
  return { unit, quantity: typed ?? (unit.step === 'mass' ? 100 : 1) };
}

/** "2 besan chilla" as a new food: its name ("Besan chilla"), and the amount to start with once the food exists. */
export function customFromQuery(text: string): { name: string; amountOf: (food: Food) => { unit: UnitOption; quantity: number } } {
  const q = parseFoodQuery(text);
  const name = q.words.join(' ');
  return {
    name: name.charAt(0).toUpperCase() + name.slice(1),
    amountOf: (food) => startingAmount(food, q.unitWord && !isMassUnit(food.serving_unit) ? null : q.quantity),
  };
}

export function searchFoods(
  foods: Food[], text: string, diet: ClientDiet,
  opts: { showAll?: boolean; limit?: number; usage?: Record<string, number> } = {},
): FoodMatch[] {
  const q = parseFoodQuery(text);
  if (q.words.length === 0) return [];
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
        foodWords = q.words.filter((_, i) => i !== idx);
        if (foodWords.length === 0) { foodWords = [w]; ownUnitOnly = true; }
      }
    }
    let found = match(entry, foodWords);
    // "1 glass milk" for milk that has only cups: the number is of glasses, so it can't be used.
    let otherMeasure = false;
    if (!found && !unit && !q.unitWord && q.quantity !== null) {
      const idx = q.words.findIndex((w) => SERVED.has(norm(w)));
      if (idx >= 0 && q.words.length > 1) found = match(entry, q.words.filter((_, i) => i !== idx));
      otherMeasure = found !== null;
    }
    if (!found) continue;
    const tier = ownUnitOnly && found.extra === 0 ? Math.min(found.tier, THE_FOOD) : found.tier;   // "2 eggs": "Whole egg", before "Egg white"

    const { base } = entry;
    const massBase = isMassUnit(base.id);
    let quantity: number | null = null;
    if (!unit) {
      if (q.unitWord) {
        if (massBase) unit = base;
        else {
          // Typed grams on a per-piece food: convert through a portion that knows its grams, else ignore the number.
          const p = entry.units.map((u) => u.unit).find((o) => o.grams && o.grams > 0);
          if (p && q.quantity !== null) {
            unit = p;
            quantity = roundToStep(q.quantity / p.grams!, p.step === 'mass' ? 5 : p.step);
          } else unit = base;
        }
      } else unit = startingAmount(food, otherMeasure ? null : q.quantity).unit;
    }
    const ignoreNumber = otherMeasure || (q.unitWord && !massBase && unit === base);
    const amountTyped = q.quantity !== null && !ignoreNumber;
    quantity ??= amountTyped ? q.quantity! : unit.step === 'mass' ? 100 : 1;
    rows.push({ m: { food, unit, quantity, dietWarning: warning, amountTyped }, ...found, tier, otherMeasure, ok: !warning });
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
