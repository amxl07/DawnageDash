// Dishes from the Indian Nutrient Databank (INDB), chosen by data/food-import/indb-keep.csv.
// indb-dishes.csv is the whole databank, written once by indb-to-csv.py. Values are per 100 g.
import fs from 'node:fs';
import { parseCsvObjects } from '../food-list/csv';

export interface IndbDish {
  code: string; name: string; description: string; kcal: number; protein: number; carbs: number; fat: number;
  portion: { label: string; grams: number } | null;
}

/** Dish names Malayalis and South Indians use in English too, so a bracket that has one is worth keeping. */
const KERALA_WORDS = [
  'appam', 'puttu', 'avial', 'aviyal', 'thoran', 'olan', 'erissery', 'sambar', 'rasam', 'idli', 'dosa', 'upma', 'payasam',
  'pachadi', 'kichadi', 'stew', 'ishtu', 'moru', 'chammanthi', 'kootu', 'poriyal', 'pongal', 'vada', 'idiyappam', 'parotta',
];
const KERALA = new RegExp(`\\b(?:${KERALA_WORDS.join('|')})s?\\b`, 'i');

/** A databank name without its bracketed Hindi. A bracketed Kerala or South Indian name becomes the name. */
export function englishDishName(raw: string): string {
  let main = '';
  const brackets: string[] = [];
  let depth = 0;
  for (const ch of raw) {
    if (ch === '(') { if (depth++ === 0) brackets.push(''); }
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) main += ch;
    else brackets[brackets.length - 1] += ch;
  }
  main = main.replace(/\s+/g, ' ').trim();
  if (KERALA.test(main)) return main;
  const kept = brackets.flatMap((b) => b.split(/[;,/]/)).map((p) => p.trim()).find((p) => KERALA.test(p));
  return kept ? kept.charAt(0).toUpperCase() + kept.slice(1) : main;
}

const UNIT_LABELS: Record<string, string> = {
  katori: 'bowl', bowl: 'bowl', 'tea cup': 'cup', piece: 'piece', 'no.': 'piece', tablespoon: 'tbsp', teaspoon: 'tsp', parantha: 'paratha',
};
const WEIGHTS = new Set(['', 'g', 'ml']);

function servingPortion(unit: string, servingKcal: number, kcal: number): IndbDish['portion'] {
  if (WEIGHTS.has(unit) || !(servingKcal > 0) || !(kcal > 0)) return null;
  const grams = Math.round((100 * servingKcal) / kcal / 5) * 5;
  return grams > 0 ? { label: UNIT_LABELS[unit] ?? unit, grams } : null;
}

export function readIndbDishes(csvPath: string, keepPath: string): IndbDish[] {
  const all = new Map(parseCsvObjects(fs.readFileSync(csvPath, 'utf8')).map((r) => [r.code, r]));
  return parseCsvObjects(fs.readFileSync(keepPath, 'utf8')).map((keep) => {
    const row = all.get(keep.code);
    if (!row) throw new Error(`${keepPath}: ${keep.code} (${keep.name}) isn't in ${csvPath}`);
    const description = keep.description.trim();
    if (!description) throw new Error(`${keepPath}: ${keep.code} (${keep.name || row.name}) needs an English description`);
    const value = (column: string) => {
      const n = Number(row[column]);
      if (row[column].trim() === '' || !Number.isFinite(n)) throw new Error(`${csvPath}: ${keep.code} has no ${column}`);
      return n;
    };
    return {
      code: keep.code, name: keep.name.trim() || englishDishName(row.name), description,
      kcal: value('kcal'), protein: value('protein'), carbs: value('carbs'), fat: value('fat'),
      portion: servingPortion(row.serving_unit.trim().toLowerCase(), Number(row.serving_kcal), Number(row.kcal)),
    };
  });
}
