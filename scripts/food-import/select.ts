// Turns the USDA foods, the databank dishes and our recipes into one list of candidates: brands and unwanted groups out,
// one row per food, English aliases, household portions, a diet tag, and flags for whatever a person should look at.
import fs from 'node:fs';
import { checkFood, guessDietTag, type DietTag, type FoodFlag } from '../../client/src/lib/nutrition/food-checks';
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
  .replace(/\s*\(Includes foods for USDA's Food Distribution Program\)/i, '').replace(/,? NFS\b/g, '').trim();

/** The table holds names of up to 100 characters. The full one stays as another name of the food. */
function shortName(name: string): string {
  if (name.length <= MAX_NAME) return name;
  const said = name.replace('separable lean only, trimmed to 0" fat, all grades', 'lean only').replace('young duckling, domesticated, White Pekin', 'young duckling');
  if (said.length <= MAX_NAME) return said;
  const short = said.slice(0, Math.max(said.lastIndexOf(',', MAX_NAME), said.lastIndexOf(';', MAX_NAME)));
  if (!short || /\b(?:raw|cooked|dry)\b/i.test(said.slice(short.length))) throw new Error(`"${name}" is too long for the table, and cutting it loses whether it's raw or cooked: shorten it in shortName`);
  return short;
}

/** One form for a word and its plural, for comparing only ("cookies" and "cookie" are both "cooky"). */
export const singular = (w: string): string => (w.length > 3 && !w.endsWith('ss') ? w.replace(/ies?$/, 'y').replace(/(tomato|potato)es$/, '$1').replace(/s$/, '') : w);
export const wordsOf = (text: string): string[] => (text.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9.%]+/g) ?? []);
const nameKey = (name: string): string => wordsOf(name).sort().join(' ');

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

/** "ground beef" is in "Lean ground beef", and in "Beef, ground, raw": USDA puts the noun first. */
function mentions({ words, parts }: Read, phrase: string[]): boolean {
  if (!phrase.every((p) => words.includes(p))) return false;
  if (hasRun(words, phrase)) return true;
  if (phrase.length < 2) return false;
  const [noun, rest] = [phrase[phrase.length - 1], phrase.slice(0, -1)];
  return parts.some((p, i) => p[p.length - 1] === noun && parts.some((q, j) => i !== j && rest.every((w, k) => q[k] === w)));
}

/** Survey notes ("NS as to fat", "from restaurant") that name no food. */
const NOTE = /^(?:ns|nfs|from|any|all|with|without|made|home|homemade|include|restaurant|school|frozen|canned|fresh)\b|\bor other place\b/i;

/** The given descriptions, and our other words for the name. Not for the descriptions: they also say what a dish is made with. */
function aliasesFor(name: string, given: string[], synonyms: Synonym[][]): string[] {
  const own = given.map((a) => plainName(a).replace(/,? NS as to .*$/i, '').replace(/;/g, ',')).filter((a) => a && !NOTE.test(a));
  const text = readText(name);
  const added = synonyms.flatMap((group) => {
    const hit = new Set(group.filter(({ match }) => match && mentions(text, match)));
    return hit.size ? group.filter((s) => !hit.has(s)).map((s) => s.word) : [];
  });
  const seen = new Set([name.toLowerCase()]);
  return [...own, ...added].filter((a) => !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()));
}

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

const FIRST_NOUNS = new Set(['cup', 'slice', 'piece', 'can', 'jar', 'package', 'container', 'serving', 'bowl', 'fillet', 'steak', 'leaf']);
const NO_PLURAL = new Set(['tbsp', 'tsp', 'oz', 'lb', 'small', 'medium', 'large', 'regular', 'whole', 'miniature', 'fish', 'size', 'raw', 'cooked', 'prepared', 'dry', 'removed', 'big', 'thin', 'thick', 'ml', 'g']);
const pluralWord = (w: string): string => (/leaf$/.test(w) ? w.replace(/f$/, 'ves') : /[^aeiou]y$/.test(w) ? w.replace(/y$/, 'ies') : /(s|x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`);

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

/**
 * What a bare number means comes first, because the builder takes the first household unit for "2 apples": the food itself
 * ("egg"), a medium one, a slice or a piece, and only then a cup.
 */
const portionRank = (label: string, name: string): number =>
  (wordsOf(name).map(singular).includes(singular(label)) ? 0 : /^medium\b/.test(label) ? 1 : /^(?:slice|piece|item)$/.test(label) ? 2 : 3);

/** Ounces are a unit the builder offers for every food in grams, so they aren't stored per food. */
export function portionsFrom(all: { label: string; grams: number }[], name: string): Candidate['portions'] {
  const taken = new Set(all.map((p) => p.label));
  return all.filter((p) => p.label !== 'oz').map((p) => {
    const plain = plainLabel(p.label, name);
    const label = taken.has(plain) ? p.label : plain;
    taken.add(label);
    const plural = pluralOf(label);
    return { label, ...(plural ? { plural } : {}), base_amount: p.grams };
  }).map((p, i) => ({ p, i })).sort((a, b) => portionRank(a.p.label, name) - portionRank(b.p.label, name) || a.i - b.i).map(({ p }) => p);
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
  const taken = new Map<string, string>();
  const keywords = selection.excludeKeywords.map((k) => ({ k, re: new RegExp(`(?<!\\w)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'i') }));

  const add = (c: Candidate, original = c.name) => {
    const key = nameKey(c.name);
    const first = taken.get(key);
    if (first) { excluded.push({ source: c.source, name: original, reason: `same as ${first}` }); return; }
    taken.set(key, c.source);
    candidates.push({ ...c, core: core.has(c.source) });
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
      source, name, aliases: aliasesFor(name, name === full ? f.extraNames : [full, ...f.extraNames], synonyms), category: f.category, diet_tag: dietTag(full, f.category),
      calories: Math.round(f.kcal), protein: tenth(f.protein), carbs: tenth(f.carbs), fats: tenth(f.fat), portions: portionsFrom(f.portions, full),
    }, isUnclearStaple(full) ? ['needs_raw_or_cooked'] : []), f.description);
  }

  for (const d of input.indb) {
    add(finish({
      source: `indb:${d.code}`, name: d.name, aliases: aliasesFor(d.name, [d.description], synonyms), category: 'Indian dishes',
      diet_tag: dietTag(`${d.name}, ${d.description}`, null),
      calories: Math.round(d.kcal), protein: tenth(d.protein), carbs: tenth(d.carbs), fats: tenth(d.fat), portions: portionsFrom(d.portion ? [d.portion] : [], d.name),
    // The databank divides by the weight of the raw recipe. This much fat or carbohydrate means it counted all the frying
    // oil, or dry rice and flour: not the dish as eaten.
    }, d.fat > 35 || d.carbs > 50 ? ['check_recipe_weight'] : []));
  }

  for (const r of input.recipes) add({ ...r, verified: false });
  return { candidates, excluded };
}
