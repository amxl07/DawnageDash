// Turns the USDA foods, the databank dishes and our recipes into one list of candidates: brands and unwanted groups out,
// one row per food, English aliases, household portions, a diet tag, and flags for whatever a person should look at.
import fs from 'node:fs';
import { checkFood, guessDietTag, type DietTag, type FoodFlag } from '../../client/src/lib/nutrition/food-checks';
import { foodNames, MADE, nameParts, singular, withoutGroup } from '../../client/src/lib/nutrition/words';
import { parseCsv } from '../food-list/csv';
import type { FdcFood, FdcSet } from './fdc';
import type { IndbDish } from './indb';
import { MAX_NAME } from './sql';

export type CandidateFlag = FoodFlag | 'needs_raw_or_cooked' | 'check_recipe_weight' | 'draft_recipe';
export interface Candidate {
  source: string; name: string; aliases: string[]; category: string | null; diet_tag: DietTag | null;
  calories: number; protein: number; carbs: number; fats: number;
  portions: { label: string; plural?: string; base_amount: number }[];
  flags: string[]; verified: boolean; core: boolean;
  /** Set when the values are for 100 ml. Otherwise they are for 100 g. */
  serving_unit?: 'ml';
}
export interface Selection { excludeCategories: Record<FdcSet, string[]>; excludeKeywords: string[] }
export interface Excluded { source: string; name: string; reason: string }

export const readSelection = (file: string): Selection => JSON.parse(fs.readFileSync(file, 'utf8')) as Selection;
/** One group of names for the same food per line. A word ending in * is added to the others' foods but never matched on. */
export const readSynonyms = (file: string): string[][] =>
  parseCsv(fs.readFileSync(file, 'utf8')).map((group) => group.map((w) => w.trim()).filter(Boolean));

const SET_ORDER: FdcSet[] = ['foundation', 'fndds', 'sr_legacy'];

// ---- Names

/** Capitals that aren't a brand: USDA's own notes, and ordinary abbreviations. */
const NOT_BRANDS = new Set(['NFS', 'USDA', 'USA', 'BBQ', 'DHA', 'ARA', 'UHT']);
const isBrand = (description: string): boolean => /[®™]/.test(description)
  || (description.match(/[A-Za-z][A-Za-z'’&]*/g) ?? []).some((word) => {
    const letters = word.replace(/['’]s$/i, '').replace(/[^A-Za-z]/g, '');
    return /[A-Z]{3}/.test(letters) && !/[a-z]/.test(letters.replace(/^Mc/, '')) && !NOT_BRANDS.has(letters);
  });

/** The USDA description without its notes to survey staff. */
const plainName = (description: string): string => description
  .replace(/\s*\(Includes foods for USDA's Food Distribution Program\)/i, '').replace(/,? NFS\b/g, '').replace(/^(Walnuts), excluding honey roasted$/, '$1').trim();

/** The table holds names of up to 100 characters. The full one stays as another name of the food. */
function shortName(name: string): string {
  if (name.length <= MAX_NAME) return name;
  const said = name.replace('separable lean only, trimmed to 0" fat, all grades', 'lean only').replace('young duckling, domesticated, White Pekin', 'young duckling');
  if (said.length <= MAX_NAME) return said;
  const short = said.slice(0, Math.max(said.lastIndexOf(',', MAX_NAME), said.lastIndexOf(';', MAX_NAME)));
  if (!short || /\b(?:raw|cooked|dry)\b/i.test(said.slice(short.length))) throw new Error(`"${name}" is too long for the table, and cutting it loses whether it's raw or cooked: shorten it in shortName`);
  return short;
}

export { singular };
export const wordsOf = (text: string): string[] => (text.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9.%]+/g) ?? []);
const nameKey = (name: string): string => wordsOf(name).map(singular).sort().join(' ');

// ---- Aliases

interface Read { words: string[]; parts: string[][] }
const readText = (text: string): Read => ({
  words: wordsOf(text).map(singular), parts: text.split(/[,()]/).map((p) => wordsOf(p).map(singular)).filter((p) => p.length > 0),
});
interface Synonym { word: string; match: string[] | null }

const hasRun = (words: string[], phrase: string[]): boolean => {
  for (let i = words.indexOf(phrase[0]); i >= 0; i = words.indexOf(phrase[0], i + 1)) if (phrase.every((p, j) => words[i + j] === p)) return true;
  return false;
};

const calledBy = (name: string): Set<string> => new Set(foodNames(name, (text) => wordsOf(text).map(singular)));

/** Whether a name says a phrase: as the food itself ("Beef, ground, raw" is ground beef), or as something in it ("Rice, fried, with shrimp"). */
function mentions(name: string, phrase: string[]): 'is' | 'has' | null {
  // Dried coriander leaves aren't what "cilantro" means.
  if (calledBy(name).has(phrase.join(' '))) return nameParts(name).slice(1).some((part) => MADE.test(part)) ? 'has' : 'is';
  const { words, parts } = readText(name);
  if (hasRun(words, phrase)) return 'has';
  const [noun, rest] = [phrase[phrase.length - 1], phrase.slice(0, -1)];
  return rest.length > 0 && parts.some((p, i) => p[p.length - 1] === noun && parts.some((q, j) => i !== j && rest.every((w, k) => q[k] === w))) ? 'has' : null;
}

/** Survey notes ("NS as to fat", "from restaurant") that name no food. "With nuts" doesn't either, but an allergy needs it. */
const NOTE = /^(?:ns|nfs|from|any|all|without|made|home|homemade|include|restaurant|school|frozen|canned|fresh)\b|\bor other place\b/i;

/** The given descriptions that name something. */
const givenNames = (given: string[]): string[] =>
  given.map((a) => plainName(a).replace(/,? NS as to .*$/i, '').replace(/;/g, ',')).filter((a) => a && !NOTE.test(a));

/** Our other words for the food. What is only in it stays beside its name, so that "prawns" never means a fried rice. */
function ourNames(name: string, synonyms: Synonym[][]): string[] {
  return synonyms.flatMap((group) => {
    const hits = group.map((s) => (s.match ? mentions(name, s.match) : null));
    const others = group.filter((_, i) => !hits[i]).map((s) => s.word);
    return hits.includes('is') ? others : hits.includes('has') && others.length ? [`${name} (${others.join(', ')})`] : [];
  });
}

/**
 * Takes out the descriptions that are another food: the survey also lists what a dish is made with, so a burrito was "rice" and
 * an oatmeal "brown sugar". The app reads another name as the food itself, in the search and in written plans.
 */
function withoutOtherFoods(all: { name: string; given: string[] }[]): string[][] {
  const count = new Map<string, number>();
  const tellers = all.map(({ name }) => {
    const words = [name, withoutGroup(name)].flatMap((n) => readText(n).parts[0] ?? []);
    const own = new Set([...calledBy(name), ...words]);
    own.forEach((n) => count.set(n, (count.get(n) ?? 0) + 1));
    return { own, called: calledBy(name), head: readText(name).parts[0] ?? [] };
  });
  return all.map(({ given }, i) => given.filter((alias) => {
    if (/^with /i.test(alias)) return true;
    const words = wordsOf(alias).map(singular);
    const { own, called, head } = tellers[i];
    if (called.has(words.join(' ')) || (head.length > 0 && head.every((w) => words.includes(w)))) return true;
    return (count.get(words.join(' ')) ?? 0) - Number(own.has(words.join(' '))) === 0;
  }));
}

const distinct = (name: string, aliases: string[]): string[] => {
  const seen = new Set([name.toLowerCase()]);
  return aliases.filter((a) => !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()));
};

// ---- Diet, flags, values, portions

const MEATLESS = /\b(vegetarian|veggie|vegan|plant-based|meatless(?! or meat))\b/i;
const MEAT_CATEGORY = /\b(beef|pork|poultry|lamb|fish|finfish|shellfish|seafood|sausages?|meats?|chicken|turkey|frankfurters?|bacon|burgers|cold cuts)\b/i;
const NOT_MEAT_CATEGORY = /\b(alternative|vegetable)/i;

export function dietTag(text: string, category: string | null): DietTag | null {
  const guess = guessDietTag(text.replace(/^(eggs?,) (?:duck|goose|quail|turkey)\b/i, '$1'));
  if (MEATLESS.test(text)) return guess === 'egg' ? guess : null;
  if (guess || !category) return guess;
  if (/^eggs and omelets$/i.test(category)) return 'egg';
  return MEAT_CATEGORY.test(category) && !NOT_MEAT_CATEGORY.test(category) ? 'non_veg' : null;
}

/** A food whose weight changes with cooking, when the first part of its name is just that ("Rice", "Chicken breast"). */
const STAPLE = new RegExp(`^(?:(?:white|brown|wild|sweet|red|black|green|whole|ground|lean) )*(?:${[
  'rice', 'pasta', 'spaghetti', 'macaroni', 'noodle', 'oat', 'oatmeal', 'quinoa', 'barley', 'millet', 'bulgur', 'couscous', 'buckwheat', 'sorghum',
  'bean', 'lentil', 'chickpea', 'soybean', '(?:kidney|navy|pinto|lima|mung|fava|garbanzo) bean', '(?:blackeyed|split|pigeon) pea',
  '(?:beef|pork|lamb|veal|goat|chicken|turkey|duck|fish|salmon|tuna|cod|shrimp|prawn)(?: (?:breast|thigh|leg|wing|drumstick|liver|fillet|steak|chop|loin))?',
  'egg', 'potato', 'cassava', 'yam', 'taro',
].join('|')})$`);
const STATE = new RegExp(`\\b(?:${[
  'raw', 'cooked', 'boiled', 'baked', 'roasted', 'roast', 'fried', 'grilled', 'steamed', 'dry', 'dried', 'canned', 'uncooked',
  'stewed', 'braised', 'broiled', 'poached', 'scrambled', 'rotisserie', 'smoked', 'kippered', 'sauteed', 'microwaved', 'pickled', 'cured', 'toasted', 'puffed',
  // A finished dish: weighed as it's eaten. The survey only says "no added fat" of cooked food.
  'mashed', 'scalloped', 'au gratin', 'candied', 'creamed', 'deviled', 'benedict', 'french fries', 'home fries', 'hash brown', 'with', 'no added fat',
].join('|')})\\b`, 'i');
const isUnclearStaple = (name: string): boolean =>
  STAPLE.test(wordsOf(name.split(/[,(]/)[0]).map(singular).join(' ')) && !STATE.test(name);

export const tenth = (n: number): number => Math.round(Math.max(0, n) * 10) / 10;

const FIRST_NOUNS = new Set(['cup', 'tbsp', 'tsp', 'slice', 'piece', 'can', 'jar', 'package', 'container', 'serving', 'bowl', 'fillet', 'steak', 'leaf']);
const NO_PLURAL = new Set(['tbsp', 'tsp', 'oz', 'lb', 'small', 'medium', 'large', 'regular', 'whole', 'miniature', 'fish', 'size', 'raw', 'cooked', 'prepared', 'dry', 'removed', 'big', 'jumbo', 'thin', 'thick', 'ml', 'g']);
const pluralWord = (w: string): string => (/(?:leaf|half|loaf)$/.test(w) ? w.replace(/f$/, 'ves') : /[^aeiou]y$/.test(w) ? w.replace(/y$/, 'ies') : /(s|x|ch|sh|tomato|potato|mango)$/.test(w) ? `${w}es` : `${w}s`);

/** "cup, chopped" → "cups, chopped". Undefined for a unit that doesn't change ("2 tbsp", "2 medium"). */
function pluralOf(label: string): string | undefined {
  const head = /^[^,(]*[^,( ]/.exec(label)?.[0] ?? '';
  const words = head.split(' ');
  const at = FIRST_NOUNS.has(words[0]) ? 0 : words.length - 1;
  if (!/^[a-z]{3,}$/.test(words[at]) || NO_PLURAL.has(words[at]) || /[^s]s$/.test(words[at])) return undefined;
  words[at] = pluralWord(words[at]);
  return words.join(' ') + label.slice(head.length);
}

/** "medium or regular slice" is what people call a slice, and the cup of a cooked food is just a cup. */
const plainLabel = (label: string, name: string): string => label
  .replace(/^medium or regular (?=\w+$)/, '').replace(/^small or thin(?:\/very thin)? (?=\w+$)/, 'thin ').replace(/^large or thick (?=\w+$)/, 'thick ')
  .replace(/, any size$/, '').replace(/^cup \(8 fl oz\)$/, 'cup')
  .replace(/^cup, cooked\b/, (cup) => (/\b(?:raw|dry|uncooked)\b/i.test(name) ? cup : 'cup'));

/** Units that measure a food or hold it. Any other unit is one of the food: "nut", "fruit", "large", "clove". */
const MEASURES = new Set(['cup', 'tbsp', 'tsp', 'fl', 'oz', 'lb', 'quart', 'pint', 'gallon', 'liter', 'ml', 'g', 'slice', 'wedge', 'strip', 'ring', 'piece', 'cube', 'chunk', 'serving', 'package', 'packet',
  'container', 'can', 'jar', 'bag', 'bottle', 'box', 'carton', 'pouch', 'bowl', 'bunch', 'stick', 'pat', 'block', 'drop', 'spray', 'scoop', 'dash', 'inch', 'stack', 'tub', 'tube', 'envelope', 'order', 'skin', 'dia', 'recipe', 'yield']);

/**
 * What a bare number means comes first, because the builder takes the first household unit for "2 apples": the food itself
 * ("egg"), a medium one, a regular or whole one, any other one of it, a slice or a piece, and only then a cup. The survey's
 * usual amount goes before those, and a thing nobody eats whole (a pie, a watermelon) after them.
 */
function portionRank({ label, base_amount: grams }: Candidate['portions'][number], name: string, usual?: number): number {
  const own = wordsOf(name).map(singular);
  const words = wordsOf(label.split(/[,(]/)[0]).map(singular);
  const rest = words.filter((w) => !own.includes(w));
  const measured = words.some((w) => MEASURES.has(w));
  if (grams === usual && !measured) return -1;
  if (usual && !measured && grams > 400 && grams > 4 * usual) return 7;
  if (measured) return /^(?:slice|piece|item)$/.test(label) || (grams === usual && /\b(?:can|bottle)\b/.test(label)) ? 5 : 6;
  if (!rest.length) return 0;
  if (rest.includes('medium') && !rest.includes('or')) return 1;
  if (rest.length === 1 && ['regular', 'whole', 'fruit', 'nut', 'item'].includes(rest[0])) return 2;
  return /^(?:small|mini|miniature|baby|extra|thin|half)\b/.test(label) ? 4 : 3;
}

/** Ounces are a unit the builder offers for every food in grams, so they aren't stored per food. */
export function portionsFrom(all: { label: string; grams: number }[], name: string, usual?: number): Candidate['portions'] {
  const taken = new Set(all.map((p) => p.label));
  return all.filter((p) => p.label !== 'oz').map((p) => {
    const plain = plainLabel(p.label, name);
    const label = taken.has(plain) ? p.label : plain;
    taken.add(label);
    const plural = pluralOf(label);
    return { label, ...(plural ? { plural } : {}), base_amount: p.grams };
  }).map((p, i) => ({ p, i })).sort((a, b) => portionRank(a.p, name, usual) - portionRank(b.p, name, usual) || a.i - b.i).map(({ p }) => p);
}

// ---- The list

export function buildCandidates(input: {
  fdc: FdcFood[]; indb: IndbDish[]; recipes: Candidate[]; selection: Selection; synonyms: string[][]; core: Set<string>;
}): { candidates: Candidate[]; excluded: Excluded[] } {
  const { selection, core } = input;
  const synonyms = input.synonyms.map((group) => group.map((w): Synonym => ({
    word: w.replace(/\*$/, ''), match: w.endsWith('*') ? null : wordsOf(w).map(singular),
  })));
  const candidates: Candidate[] = [];
  const excluded: Excluded[] = [];
  const taken = new Map<string, { kept: Candidate; given: string[] }>();
  const keywords = selection.excludeKeywords.map((k) => ({ k, re: new RegExp(`(?<!\\w)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'i') }));

  // `given` are the other names its source gives it; which of those stay is settled when the whole list is known.
  const add = (c: Candidate, given: string[], original = c.name) => {
    const key = nameKey(c.name);
    const first = taken.get(key);
    if (first) {
      excluded.push({ source: c.source, name: original, reason: `same as ${first.kept.source}` });
      if (!first.kept.portions.length) first.kept.portions = c.portions;
      first.given.push(...given);
      return;
    }
    const kept = { ...c, core: core.has(c.source) };
    taken.set(key, { kept, given: [...given] });
    candidates.push(kept);
  };
  const finish = (c: Omit<Candidate, 'flags' | 'verified' | 'core'>, extra: CandidateFlag[]): Candidate => {
    const flags: string[] = [...checkFood({ name: c.name, serving_size: 100, serving_unit: 'g', calories: c.calories, protein: c.protein, carbs: c.carbs, fats: c.fats }), ...extra];
    return { ...c, flags, verified: flags.length === 0, core: false };
  };

  for (const f of [...input.fdc].sort((a, b) => SET_ORDER.indexOf(a.set) - SET_ORDER.indexOf(b.set))) {
    const source = `usda-fdc:${f.fdcId}`;
    const keyword = keywords.find(({ re }) => re.test(f.description));
    const reason = isBrand(f.description) ? 'brand'
      : f.category && selection.excludeCategories[f.set].includes(f.category) ? `category: ${f.category}`
      : keyword ? `keyword: ${keyword.k}` : null;
    if (reason) { excluded.push({ source, name: f.description, reason }); continue; }
    const full = plainName(f.description);
    const name = shortName(full);
    add(finish({
      source, name, aliases: [], category: f.category, diet_tag: dietTag(full, f.category),
      calories: Math.round(f.kcal), protein: tenth(f.protein), carbs: tenth(f.carbs), fats: tenth(f.fat), portions: portionsFrom(f.portions, full, f.usual),
    }, isUnclearStaple(full) ? ['needs_raw_or_cooked'] : []), givenNames(name === full ? f.extraNames : [full, ...f.extraNames]), f.description);
  }

  for (const d of input.indb) {
    add(finish({
      source: `indb:${d.code}`, name: d.name, aliases: [], category: 'Indian dishes',
      diet_tag: dietTag(`${d.name}, ${d.description}`, null),
      calories: Math.round(d.kcal), protein: tenth(d.protein), carbs: tenth(d.carbs), fats: tenth(d.fat), portions: portionsFrom(d.portion ? [d.portion] : [], d.name),
    // The databank divides by the weight of the raw recipe. This much fat or carbohydrate means it counted all the frying
    // oil, or dry rice and flour: not the dish as eaten.
    }, d.fat > 35 || d.carbs > 50 ? ['check_recipe_weight'] : []), givenNames([d.description]));
  }

  const listed = [...taken.values()];
  const usda = listed.map(({ kept, given }) => ({ name: kept.name, given: kept.source.startsWith('usda-fdc:') ? given : [] }));
  withoutOtherFoods(usda).forEach((names, i) => {
    const { kept, given } = listed[i];
    kept.aliases = distinct(kept.name, [...(kept.source.startsWith('usda-fdc:') ? names : given), ...ourNames(kept.name, synonyms)]);
  });
  for (const r of input.recipes) add({ ...r, verified: false }, []);
  return { candidates, excluded };
}
