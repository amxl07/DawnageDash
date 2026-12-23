import { dietWarning } from './guards';
import { MAX_QUANTITY, readNumber } from './numbers';
import type { ClientDiet, Food } from './types';
import { isMassUnit, roundToStep, unitOptions, type UnitOption } from './units';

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
const norm = (w: string) => {
  const k = w.toLowerCase();
  return k.length > 3 && k.endsWith('s') ? k.slice(0, -1) : k;
};
/** A dot counts only inside a number: "1.5", ".5". The one that ends "2 roti." does not. */
const plainDots = (text: string) => text.replace(/(^|\s)\.(?=\d)/g, '$10.').replace(/\.(?!\d)/g, ' ').replace(/([a-z])\.(?=\d)/g, '$1 ');
const tokens = (s: string) => plainDots(s.toLowerCase()).split(/[^a-z0-9.]+/).filter(Boolean);

export function parseFoodQuery(text: string): { quantity: number | null; unitWord: string | null; words: string[] } {
  const parts = plainDots(plainNumbers(text.toLowerCase())).replace(/[^a-z0-9./\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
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

/** Words that say a food is as it comes. "Rice, white, cooked" is plainer than "Rice, fried". */
const PLAIN = new Set(['raw', 'cooked', 'boiled', 'plain', 'whole', 'white', 'fresh', 'dry', 'boneless', 'skinless']);
/** Up to here the name starts with exactly what was asked for. Such a food comes first, even unverified. */
const THE_FOOD = 1;

const wordsIn = (text: string): string[] => tokens(text).map(norm);
/** What a label says before its details: "cup" for "cup, diced". */
const head = (label: string): string => norm(label.split(/[,(]/)[0].trim());

interface Entry {
  name: string; words: string[]; aliasWords: string[];
  /** USDA writes the food first, then what sets it apart: "rice", "rice white" and "rice white cooked" all name "Rice, white, cooked". */
  starts: string[];
  /** Its other parts, and its other names: "paneer" for "Cheese, paneer". */
  others: string[];
  base: UnitOption; units: { unit: UnitOption; names: string[]; heads: string[] }[];
}
const entries = new WeakMap<Food, Entry>();
/** A food's words, read once: the list has thousands of foods and every key press searches all of them. */
function entryOf(food: Food): Entry {
  let entry = entries.get(food);
  if (!entry) {
    const [base, ...units] = unitOptions(food);
    const [parts, aliases] = [food.name.split(/[,(]/).map(wordsIn), food.aliases.map(wordsIn)];
    entry = {
      name: food.name.toLowerCase(), words: wordsIn(food.name), aliasWords: aliases.flat(), base,
      starts: parts.map((_, i) => parts.slice(0, i + 1).flat().join(' ')), others: [...parts, ...aliases].map((some) => some.join(' ')),
      units: units.map((unit) => ({ unit, names: [norm(unit.label), norm(unit.plural)], heads: [head(unit.label), head(unit.plural)] })),
    };
    entries.set(food, entry);
  }
  return entry;
}

/** `tier`: lower is a better match. `extra`: how many words the name adds that say it's something other than the plain food. */
function match({ name, words, starts, others, aliasWords }: Entry, foodWords: string[]): { tier: number; extra: number } | null {
  const query = foodWords.join(' ');
  const wanted = foodWords.map(norm);
  const all = wanted.join(' ');
  const at = (tier: number) => ({ tier, extra: words.filter((w) => !PLAIN.has(w) && !wanted.includes(w)).length });
  const startIn = (some: string[]) => wanted.every((w) => some.some((n) => n.startsWith(w)));

  if (name === query) return at(0);
  if (starts.includes(all)) return at(THE_FOOD);
  if (others.includes(all)) return at(2);
  if (name.startsWith(query)) return at(3);
  if (startIn(words)) return at(4);
  return startIn(aliasWords) ? at(5) : null;
}

/** The unit a typed word names: its whole name, else what it starts with. */
function unitNamed(word: string, { units }: Entry): UnitOption | undefined {
  const w = norm(word);
  return (units.find((u) => u.names.includes(w)) ?? units.find((u) => u.heads.includes(w)))?.unit;
}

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
  const rows: { m: FoodMatch; tier: number; extra: number; ok: boolean }[] = [];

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
    const found = match(entry, foodWords);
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
      } else unit = startingAmount(food, q.quantity).unit;
    }
    const ignoreNumber = q.unitWord && !massBase && unit === base;
    const amountTyped = q.quantity !== null && !ignoreNumber;
    quantity ??= amountTyped ? q.quantity! : unit.step === 'mass' ? 100 : 1;
    rows.push({ m: { food, unit, quantity, dietWarning: warning, amountTyped }, tier, extra: found.extra, ok: !warning });
  }

  const usage = opts.usage ?? {};
  rows.sort((a, b) =>
    Number(b.tier <= THE_FOOD) - Number(a.tier <= THE_FOOD)
    || Number(b.m.food.verified) - Number(a.m.food.verified)
    || Number(b.ok) - Number(a.ok)
    || a.tier - b.tier
    || (usage[b.m.food.id] ?? 0) - (usage[a.m.food.id] ?? 0)
    || a.extra - b.extra
    || a.m.food.name.length - b.m.food.name.length
    || a.m.food.name.localeCompare(b.m.food.name));
  return rows.slice(0, opts.limit ?? 6).map((r) => r.m);
}
