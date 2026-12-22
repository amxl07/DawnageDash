// usage: npx tsx scripts/food-list/check-foods.ts data/food_items_live.csv [out.csv]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { checkFood, guessDietTag, type FoodRow } from '../../client/src/lib/nutrition/food-checks';
import { parseCsvObjects, toCsv } from './csv';
import { normalizeFoodName, templateFoodNames } from './template-names';

const [input, output = 'data/food-review.csv'] = process.argv.slice(2);
if (!input) { console.error('usage: check-foods.ts <food_items.csv> [out.csv]'); process.exit(2); }

const num = (s: string | undefined) => (s === undefined || s.trim() === '' ? null : Number(s));
const records = parseCsvObjects(readFileSync(input, 'utf8'));
const foods = records.map((r) => ({
  rec: r,
  row: { id: r.id, name: r.name ?? '', serving_size: num(r.serving_size), serving_unit: r.serving_unit, calories: num(r.calories), protein: num(r.protein), carbs: num(r.carbs), fats: num(r.fats) } as FoodRow,
}));

// Template foods: names used in the meal template seed files.
const dir = new URL('../../sqlmigrationfiles/', import.meta.url);
let templateNames = new Set<string>();
for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql') && /meal_templates/i.test(readFileSync(new URL(f, dir), 'utf8').slice(0, 20000) + f)))
  for (const n of templateFoodNames(readFileSync(new URL(f, dir), 'utf8'))) templateNames.add(n);
const foodKeys = new Set(foods.flatMap((f) => { const k = normalizeFoodName(f.row.name); return [k, normalizeFoodName(f.row.name.replace(/\([^)]*\)/g, ''))]; }));
const unmatched = [...templateNames].filter((n) => !foodKeys.has(n)).sort();

const all = foods.map((f) => f.row);
const counts: Record<string, number> = { calorie_mismatch: 0, impossible_macros: 0, missing_values: 0, duplicate_name: 0 };
let flagged = 0, templateRows = 0;
const out = foods.map(({ rec, row }) => {
  const flags = checkFood(row, all);
  flags.forEach((f) => counts[f]++);
  if (flags.length) flagged++;
  const key = normalizeFoodName(row.name);
  const isTemplate = templateNames.has(key) || templateNames.has(normalizeFoodName(row.name.replace(/\([^)]*\)/g, '')));
  if (isTemplate) templateRows++;
  return { rec, flags, isTemplate };
});
out.sort((a, b) => Number(b.isTemplate) - Number(a.isTemplate) || Number(b.flags.length > 0) - Number(a.flags.length > 0) || a.rec.name.localeCompare(b.rec.name));

const header = ['id', 'name', 'serving_size', 'serving_unit', 'calories', 'protein', 'carbs', 'fats', 'flags', 'suggested_diet_tag', 'keep', 'verified', 'diet_tag', 'aliases', 'portions', 'source', 'notes'];
const lines = out.map(({ rec, flags }) => header.map((h) => h === 'flags' ? flags.join(';') : h === 'suggested_diet_tag' ? guessDietTag(rec.name ?? '') ?? '' : ['keep', 'verified', 'diet_tag', 'aliases', 'portions', 'source', 'notes'].includes(h) ? '' : rec[h] ?? ''));
writeFileSync(output, toCsv([header, ...lines]));

console.log(`rows: ${foods.length}  flagged: ${flagged}  template foods: ${templateRows}`);
for (const [k, v] of Object.entries(counts)) console.log(`${k}: ${v}`);
console.log(`template names with no matching food row (${unmatched.length}): ${unmatched.join(', ') || 'none'}`);
console.log(`wrote ${output}`);
