// A small import with only the foods that the shared meal templates use, under short names a written meal can hold. The full import
// can follow later: it leaves these out, because their sources are there already.
//   npx tsx scripts/food-import/template-foods.ts [folder] [foods.csv]
// Reads candidates.csv and old-foods.csv in the folder and data/food-import/template-foods.csv, and writes import.sql, hide-old.sql,
// unhide-old.sql and check.sql into <folder>/template-foods/. It touches no database.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkFood, type DietTag, type FoodRow } from '../../client/src/lib/nutrition/food-checks';
import { DATA, OUT } from './build';
import { candidatesFromCsv, parseAliases, sheetRows } from './candidate-csv';
import { matchOldFoods, wholeExport, type OldFoodMatch } from './map-old';
import { portionsFrom, tenth, type Candidate } from './select';
import { checkSql, hideSql, importSql, unhideSql } from './sql';

export const TEMPLATE_FOODS = path.join(DATA, 'template-foods.csv');

export interface TemplateFood {
  /** What the templates call it: "Cashew", "Cashew Nuts". */
  texts: string[];
  name: string;
  /** "usda-fdc:<id>" or "label:<brand>-<product>"; empty while a food waits for its label. */
  source: string;
  unit: string; unitGrams: number; dietTag: DietTag; note: string;
  /** From a label only, per 100 g, as typed. */
  label: Record<'kcal' | 'protein' | 'carbs' | 'fat', string>;
}

const COLUMNS = ['template_text', 'name', 'source', 'unit', 'unit_grams', 'diet_tag', 'note', 'kcal', 'protein', 'carbs', 'fat'];
export const templateFoodsFromCsv = (text: string): TemplateFood[] => sheetRows('template-foods.csv', text, COLUMNS).map((r) => ({
  texts: parseAliases(r.template_text), name: r.name.trim(), source: r.source.trim(), unit: r.unit.trim(), unitGrams: Number(r.unit_grams),
  dietTag: r.diet_tag.trim() as DietTag, note: r.note.trim(), label: { kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat },
}));

/** Values per 100 g: those of the USDA food, or those of the label. */
function valuesOf(food: TemplateFood, candidates: Map<string, Candidate>) {
  if (food.source.startsWith('usda-fdc:')) {
    const usda = candidates.get(food.source);
    if (!usda) throw new Error(`"${food.name}": ${food.source} is not in candidates.csv`);
    return { calories: usda.calories, protein: usda.protein, carbs: usda.carbs, fats: usda.fats, category: usda.category, aliases: [usda.name] };
  }
  const number = (key: keyof TemplateFood['label']) => {
    const n = food.label[key].trim() === '' ? NaN : Number(food.label[key]);
    if (!Number.isFinite(n) || n < 0) throw new Error(`"${food.name}": ${key} is "${food.label[key]}"; the label's number for 100 g goes there`);
    return n;
  };
  return { calories: number('kcal'), protein: number('protein'), carbs: number('carbs'), fats: number('fat'), category: null, aliases: [] };
}

/** The foods as the import writes them. Throws when one has no source yet: a value is never guessed. */
export function templateCandidates(foods: TemplateFood[], all: Candidate[]): Candidate[] {
  const waiting = foods.filter((f) => !f.source);
  if (waiting.length) throw new Error(`These foods have no good USDA match, so each needs its product label. No SQL was written.\n${waiting.map((f) => `- ${f.name}: ${f.note}`).join('\n')}`);
  const candidates = new Map(all.map((c) => [c.source, c]));
  return foods.map((food) => {
    if (!(food.unitGrams > 0)) throw new Error(`"${food.name}": the weight of 1 ${food.unit} is missing in unit_grams`);
    const { category, aliases, ...per100 } = valuesOf(food, candidates);
    const perMl = food.unit === 'ml' ? food.unitGrams : 1;
    const values = { calories: Math.round(per100.calories * perMl), protein: tenth(per100.protein * perMl), carbs: tenth(per100.carbs * perMl), fats: tenth(per100.fats * perMl) };
    const flags = checkFood({ name: food.name, serving_size: 100, serving_unit: 'g', ...values });
    return {
      source: food.source, name: food.name, aliases: aliases.filter((a) => a.toLowerCase() !== food.name.toLowerCase()), category, diet_tag: food.dietTag, ...values,
      portions: food.unit === 'g' || food.unit === 'ml' ? [] : portionsFrom([{ label: food.unit, grams: food.unitGrams }], food.name),
      flags, verified: flags.length === 0, core: true, ...(food.unit === 'ml' ? { serving_unit: 'ml' as const } : {}),
    };
  });
}

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

/** `old`: the export of the old foods. `unhide`: the way back of an earlier run, whose foods stay in it. */
export function makeTemplateSql(foods: TemplateFood[], all: Candidate[], old: Record<string, string>[], unhide = ''): { rows: Candidate[]; toHide: OldFoodMatch[]; files: Record<string, string> } {
  const rows = templateCandidates(foods, all);
  const isHidden = (r: Record<string, string>) => /^t(rue)?$/i.test(r.hidden ?? '');
  const theirs = old.filter((r) => !r.source && !r.coach_id);   // a coach's own food is never replaced
  // For this only, a food also goes by what the templates call it: "Rice" is replaced by "White rice (raw)".
  const called = rows.map((c) => ({ ...c, aliases: foods.find((f) => f.source === c.source)!.texts }));
  const matches = matchOldFoods(theirs.map((r): FoodRow => ({ id: r.id, name: r.name, serving_size: Number(r.serving_size), serving_unit: r.serving_unit, calories: Number(r.calories) })), new Map(), called);
  const toHide = matches.filter((m) => m.action === 'hide');
  const already = new Set(theirs.filter(isHidden).map((r) => r.id));
  const before = new Set(unhide.match(UUID) ?? []);
  const labels = rows.filter((r) => r.source.startsWith('label:')).length;
  return {
    rows, toHide,
    files: {
      'import.sql': importSql(rows).join(''),
      'hide-old.sql': hideSql(toHide),
      'unhide-old.sql': unhideSql(toHide.filter((m) => before.has(m.oldId) || !already.has(m.oldId))),
      'check.sql': checkSql({ inserted: rows.length - labels, labels, hidden: new Set([...already, ...toHide.map((m) => m.oldId)]).size }),
    },
  };
}

function main([folder = OUT, list = TEMPLATE_FOODS]: string[]): void {
  const read = (name: string): string => {
    const file = path.join(folder, name);
    if (!fs.existsSync(file)) throw new Error(`${file} is missing. ${name === 'candidates.csv' ? 'Run scripts/food-import/build.ts first.' : 'It is the first export of docs/review/food-import-exports.sql.'}`);
    return fs.readFileSync(file, 'utf8');
  };
  const foods = templateFoodsFromCsv(fs.readFileSync(list, 'utf8'));
  const out = path.join(folder, 'template-foods');
  const earlier = path.join(out, 'unhide-old.sql');
  const { rows, toHide, files } = makeTemplateSql(foods, candidatesFromCsv(read('candidates.csv')), wholeExport('old-foods.csv', read('old-foods.csv')), fs.existsSync(earlier) ? fs.readFileSync(earlier, 'utf8') : '');
  fs.mkdirSync(out, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(out, name), text);
  for (const r of rows.filter((c) => !c.verified)) console.warn(`- "${r.name}" is not marked as checked: ${r.flags.join(', ')}`);
  for (const m of toHide) console.log(`hides "${m.oldName}", because of "${m.match!.name}"`);
  console.log(`${rows.length} foods, ${toHide.length} old foods to hide. Written to ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }
}
