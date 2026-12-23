// Reads one unzipped USDA FoodData Central CSV folder (Foundation Foods, FNDDS or SR Legacy).
// Values are per 100 g, as published. A food without an energy, protein, fat or carbohydrate value is left out with the
// reason, never read as 0. Run on a folder to see the counts: npx tsx scripts/food-import/fdc.ts data/usda/raw/<folder>
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { pathToFileURL } from 'node:url';
import { parseCsv } from '../food-list/csv';

export type FdcSet = 'foundation' | 'fndds' | 'sr_legacy';
export interface FdcPortion { label: string; grams: number }
export interface FdcFood {
  fdcId: number; set: FdcSet; description: string; category: string | null;
  kcal: number; protein: number; carbs: number; fat: number; portions: FdcPortion[]; extraNames: string[];
  /** What the survey counts when someone names no amount, in grams. */
  usual?: number;
}
export interface FdcExcluded { fdcId: number; description: string; reason: string }

type Row = Record<string, string>;

const SETS: Record<string, FdcSet> = { foundation_food: 'foundation', survey_fndds_food: 'fndds', sr_legacy_food: 'sr_legacy' };
const UNDETERMINED = '9999';
const MAX_PORTIONS = 6;
const PREFERRED = ['cup', 'tbsp', 'tsp', 'slice', 'piece', 'small', 'medium', 'large'];
const WEIGHTS = new Set(['oz', 'lb']);

/** Each value and the nutrients it may come from, best first: name and unit as nutrient.csv writes them. */
const VALUES = {
  kcal: { reason: 'no energy value', from: [['Energy', 'KCAL'], ['Energy (Atwater Specific Factors)', 'KCAL'], ['Energy (Atwater General Factors)', 'KCAL']] },
  protein: { reason: 'no protein value', from: [['Protein', 'G']] },
  fat: { reason: 'no fat value', from: [['Total lipid (fat)', 'G']] },
  carbs: { reason: 'no carbohydrate value', from: [['Carbohydrate, by difference', 'G'], ['Carbohydrate, by summation', 'G']] },
} as const;
type ValueName = keyof typeof VALUES;
const VALUE_NAMES = Object.keys(VALUES) as ValueName[];

/** The rows of a CSV file as objects, a piece at a time, so a file of any size never has to fit in memory. */
export function* csvRows(file: string, chunkSize = 1 << 20): Generator<Row> {
  const fd = fs.openSync(file, 'r');
  try {
    const decoder = new StringDecoder('utf8');
    const buffer = Buffer.alloc(chunkSize);
    let header: string[] | null = null;
    let rest = '';
    for (let done = false; !done;) {
      const read = fs.readSync(fd, buffer, 0, chunkSize, null);
      done = read === 0;
      rest += done ? decoder.end() : decoder.write(buffer.subarray(0, read));
      // Cut after the last line break that isn't inside quotes: there, the number of quotes before it is even.
      let cut = done ? rest.length : 0;
      if (!done) {
        let quoted = false;
        for (let i = 0; i < rest.length; i++) {
          if (rest[i] === '"') quoted = !quoted;
          else if (rest[i] === '\n' && !quoted) cut = i + 1;
        }
      }
      if (cut === 0) continue;
      const rows = parseCsv(rest.slice(0, cut));
      rest = rest.slice(cut);
      for (const row of rows) {
        if (!header) header = row.map((h) => h.trim());
        else yield Object.fromEntries(header.map((h, i) => [h, row[i] ?? '']));
      }
    }
  } finally { fs.closeSync(fd); }
}

const singular = (word: string): string => word
  .replace(/(tomato|potato)es$/, '$1').replace(/ies$/, 'y').replace(/leaves$/, 'leaf').replace(/([^s])s$/, '$1');

const NOT_A_MEASURE = /^(quantity not specified|guideline amount|paired cooked|cubic inch|surface inch|oz\b.)|\byields?\b/;

/** A USDA portion as the unit after a number ("cup, chopped"), or null when it isn't a measure anyone can use. */
export function portionLabel(raw: string): string | null {
  const label = raw.toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/^1[ -](?=\S)/, '')
    .replace(/ ?\(yield after cooking[^)]*\)/, '')
    .replace(/ ?\((?:nfs|1 nlea serving)\)|, (?:nfs|nlea)\b|\bnlea (?=serving)/g, '')
    .replace(/, ns as to .*$/, '').replace(/ ?\(includes? [^)]*\)/, '')
    .replace(/^each, (?=\d)/, 'piece, ').replace(/^each, /, '').replace(/^each$/, 'piece')
    .replace(/\btablespoons?\b/g, 'tbsp').replace(/\bteaspoons?\b/g, 'tsp')
    .replace(/\( /g, '(').replace(/ \)/g, ')').trim();
  return !label || NOT_A_MEASURE.test(label) ? null : label;
}

/** `written` of a food weighs `weight` grams: the unit to store for one of them. FNDDS gives no amount but writes it in the label. */
export function readPortion(label: string, written: number | null, weight: number): FdcPortion {
  let amount = written ?? 1;
  // "6 oz container" is one container, "1/2 bagel" is half of one.
  const leading = /^(\d+)\/(\d+) (?=\S)/.exec(label) ?? /^(\d+(?:\.\d+)?) (?=(?:cups?|tbsp|tsp|slices?|pieces?)\b|[a-z]+s$)/.exec(label);
  if (leading && written === null) {
    amount = Number(leading[1]) / Number(leading[2] ?? 1);
    label = label.slice(leading[0].length);
  }
  if (amount > 1 && !PREFERRED.slice(0, 3).some((u) => label.startsWith(u))) {
    label = label.replace(/^[^,(]*[^,( ]/, (noun) => noun.replace(/\S+$/, singular));
  }
  // "0.5 container (4 oz)" weighs 113 g: some rows count what is in the label again, so the weight it states decides.
  const says = /\((\d+(?:\.\d+)?) (oz|lb|g)\)/.exec(label);
  if (says && amount !== 1) {
    const stated = Number(says[1]) * { oz: 28.35, lb: 453.6, g: 1 }[says[2] as 'oz' | 'lb' | 'g'];
    if (Math.abs(Math.log(weight / stated)) < Math.abs(Math.log(weight / amount / stated))) amount = 1;
  }
  return { label, grams: Math.round((weight / amount) * 100) / 100 };
}

function toPortion(row: Row, units: Map<string, string>): FdcPortion | null {
  const weight = Number(row.gram_weight);
  if (!(weight > 0)) return null;
  const known = row.measure_unit_id !== UNDETERMINED ? units.get(row.measure_unit_id) : undefined;
  // With an unknown unit, FNDDS says it in the description ("1 cup"; its modifier is a code), SR Legacy in the modifier.
  const label = portionLabel(known ? [known, row.modifier].filter(Boolean).join(', ') : row.portion_description || row.modifier);
  if (!label) return null;
  return readPortion(label, Number(row.amount) > 0 ? Number(row.amount) : null, weight);
}

const rank = (label: string): number => {
  const at = PREFERRED.indexOf(label.split(/[^a-z]/)[0]);
  if (at >= 0) return at;
  return WEIGHTS.has(label) ? PREFERRED.length + 1 : PREFERRED.length;
};

function choosePortions(all: FdcPortion[]): FdcPortion[] {
  const seen = new Set<string>();
  return all.filter((p) => !seen.has(p.label) && seen.add(p.label))
    .map((p, i) => ({ p, i })).sort((a, b) => rank(a.p.label) - rank(b.p.label) || a.i - b.i)
    .slice(0, MAX_PORTIONS).map(({ p }) => p);
}

export function readFdcFolder(dir: string): { foods: FdcFood[]; excluded: FdcExcluded[] } {
  const file = (name: string) => path.join(dir, name);
  const optional = (name: string): Iterable<Row> => (fs.existsSync(file(name)) ? csvRows(file(name)) : []);

  const categories = new Map<string, string>();
  for (const r of optional('food_category.csv')) categories.set(r.id, r.description);
  const surveyCategories = new Map<string, string>();
  for (const r of optional('wweia_food_category.csv')) surveyCategories.set(r.wweia_food_category, r.wweia_food_category_description);

  const foods = new Map<string, { set: FdcSet; description: string; category: string | null; found: Map<ValueName, { value: number; at: number }>; portions: FdcPortion[]; extraNames: string[]; usual?: number }>();
  for (const r of csvRows(file('food.csv'))) {
    const set = SETS[r.data_type];
    if (!set) continue;   // sample and sub-sample rows
    const category = (set === 'fndds' ? surveyCategories : categories).get(r.food_category_id) ?? null;
    foods.set(r.fdc_id, { set, description: r.description.trim(), category, found: new Map(), portions: [], extraNames: [] });
  }

  // food_nutrient.csv refers to a nutrient by its id, except in FNDDS, which uses the older nutrient number.
  const wanted = new Map<string, { name: ValueName; at: number }>();
  for (const r of csvRows(file('nutrient.csv'))) {
    for (const name of VALUE_NAMES) {
      const at = VALUES[name].from.findIndex(([n, unit]) => n === r.name && unit === r.unit_name.toUpperCase());
      if (at < 0) continue;
      wanted.set(r.id, { name, at });
      if (r.nutrient_nbr) wanted.set(r.nutrient_nbr, { name, at });
    }
  }
  for (const r of csvRows(file('food_nutrient.csv'))) {
    const want = wanted.get(r.nutrient_id);
    const food = want && foods.get(r.fdc_id);
    if (!want || !food || r.amount.trim() === '' || !Number.isFinite(Number(r.amount))) continue;
    const have = food.found.get(want.name);
    if (!have || want.at < have.at) food.found.set(want.name, { value: Number(r.amount), at: want.at });
  }

  const units = new Map<string, string>();
  for (const r of optional('measure_unit.csv')) units.set(r.id, r.name);
  for (const r of optional('food_portion.csv')) {
    const portion = foods.has(r.fdc_id) ? toPortion(r, units) : null;
    if (portion) foods.get(r.fdc_id)!.portions.push(portion);
    if (r.portion_description === 'Quantity not specified' && Number(r.gram_weight) > 0) foods.get(r.fdc_id)!.usual = Number(r.gram_weight);
  }

  const extraTypes = new Set<string>();
  for (const r of optional('food_attribute_type.csv')) if (r.name === 'Additional Description') extraTypes.add(r.id);
  for (const r of extraTypes.size ? optional('food_attribute.csv') : []) {
    const food = foods.get(r.fdc_id);
    if (food?.set === 'fndds' && extraTypes.has(r.food_attribute_type_id) && r.value.trim()) food.extraNames.push(r.value.trim());
  }

  const out: { foods: FdcFood[]; excluded: FdcExcluded[] } = { foods: [], excluded: [] };
  for (const [id, f] of foods) {
    const missing = VALUE_NAMES.find((name) => !f.found.has(name));
    if (missing) { out.excluded.push({ fdcId: Number(id), description: f.description, reason: VALUES[missing].reason }); continue; }
    const value = (name: ValueName) => f.found.get(name)!.value;
    out.foods.push({
      fdcId: Number(id), set: f.set, description: f.description, category: f.category,
      kcal: value('kcal'), protein: value('protein'), carbs: value('carbs'), fat: value('fat'),
      portions: choosePortions(f.portions), extraNames: f.extraNames, ...(f.usual ? { usual: f.usual } : {}),
    });
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) { console.error('Usage: npx tsx scripts/food-import/fdc.ts data/usda/raw/<folder>'); process.exit(1); }
  const { foods, excluded } = readFdcFolder(dir);
  const reasons = new Map<string, number>();
  for (const e of excluded) reasons.set(e.reason, (reasons.get(e.reason) ?? 0) + 1);
  console.log(`${path.basename(dir)}: ${foods.length} foods (${foods[0]?.set ?? 'none'}), ${foods.filter((f) => f.portions.length).length} with portions, ${foods.filter((f) => f.extraNames.length).length} with other names`);
  console.log(`left out: ${excluded.length}${[...reasons].map(([r, n]) => `\n  ${r}: ${n}`).join('')}`);
}
