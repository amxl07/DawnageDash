// Finds the new food for each hand-typed one, and marks the foods a person should review first (the core list).
//   npx tsx scripts/food-import/map-old.ts
// Reads out/candidates.csv, core-extra.csv, and the two exports the owner saves from docs/review/food-import-exports.sql:
// out/old-foods.csv and out/food-usage.csv. Writes out/old-foods-mapping.csv and out/core-review.csv, and never over a
// sheet someone has started to review.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { FoodRow } from '../../client/src/lib/nutrition/food-checks';
import { parseCsvObjects, toCsv } from '../food-list/csv';
import { formatPortions } from '../food-list/portions';
import { DATA, OUT } from './build';
import { candidatesFromCsv, candidatesToCsv, formatAliases, sheetRows } from './candidate-csv';
import { readSynonyms, singular, wordsOf, type Candidate } from './select';

export interface OldFoodMatch {
  oldId: string; oldName: string; oldKcal: number; usedIn: number;
  match: { source: string; name: string; kcal: number } | null;
  /** How far the new calories are from the old ones, for the same weight. null when the old weight isn't known. */
  kcalDiffPct: number | null; action: 'hide' | 'keep';
}

// ---- Matching

const STATES = ['raw', 'cooked'] as const;
const FILLER = new Set(['and', 'or', 'with', 'of', 'in', 'the', 'a', 'fresh']);
/** USDA files a food under its group: "Nuts, walnuts, english", "Spices, bay leaf". The food is then the second part. */
const GROUP = /^(?:nuts|seeds|spices|fish|crustaceans|mollusks|cheese|candy|crackers|snacks|beverages|alcoholic beverage|leavening agents),\s*(?!.*, and )/i;
/** "Chicken, canned, no broth" isn't broth, and neither is "Chicken, canned, with broth". */
const BESIDE = /\b(?:no|with|without)\b[^,]*/gi;
/** With one of these it's another food, so the old name has to say it too. */
const OTHER_FOOD = ['meatless', 'vegetarian', 'veggie', 'vegan', 'imitation', 'substitute', 'soy', 'soybean', 'sandwich', 'salad', 'soup'];
/** With one of these it's another form of the food: picked only when nothing plainer is there. */
const OTHER_FORM = new Set(['dried', 'dry', 'fried', 'canned', 'pickled', 'glazed', 'creamed', 'frozen', 'smoked', 'candied', 'breaded', 'sweetened', 'puffed', 'light', 'ground', 'powder', 'flavored', 'chocolate',
  'honey', 'roasted', 'salted', 'fermented', 'deviled', 'benedict', 'white', 'yolk', 'duck', 'goose', 'quail', 'with']);
const wordSet = (text: string): Set<string> => new Set(wordsOf(text).map(singular).filter((w) => !FILLER.has(w)));
const withoutState = (words: Set<string>): Set<string> => new Set([...words].filter((w) => !(STATES as readonly string[]).includes(w)));
const within = (words: Set<string>, all: Set<string>): boolean => [...words].every((w) => all.has(w));

interface Known { candidate: Candidate; states: string[]; name: Set<string>; every: Set<string>; head: Set<string>; aliases: Set<string>[] }
const known = (candidates: Candidate[]): Known[] => candidates.map((candidate) => {
  const text = candidate.name.replace(/,? prepared with [^,]*/i, '');
  const states = wordSet(text);
  const name = withoutState(wordSet(text.replace(BESIDE, ' ')));
  const head = withoutState(wordSet(candidate.name.replace(GROUP, '').split(/[,(]/)[0]));
  head.delete('nut');
  return {
    candidate, states: STATES.filter((s) => states.has(s)), name, head,
    every: new Set([...withoutState(states), ...(/\bwith\b/i.test(text) ? ['with'] : [])]),
    // USDA's other names are often only about the food ("beer" for a cheese), so one counts when it has a word of the name.
    aliases: candidate.aliases.map((a) => withoutState(wordSet(a))).filter((a) => [...a].some((w) => name.has(w))),
  };
});

/** The old name, and the same with our other words for it: "Lady Finger" is also "okra". A word marked * counts only when it's the whole name. */
function spellings(name: string, synonyms: string[][]): string[] {
  const text = ` ${wordsOf(name).map(singular).join(' ')} `;
  const bare = withoutState(wordSet(name));
  return [name, ...synonyms.flatMap((group) => {
    const words = group.map((w) => ({ whole: w.endsWith('*'), words: wordSet(w), text: ` ${wordsOf(w).map(singular).join(' ')} ` }));
    const said = words.find((w) => (w.words.size === bare.size && within(bare, w.words)) || (!w.whole && text.includes(w.text)));
    return said ? words.filter((w) => w !== said && !w.whole).map((w) => (text.includes(said.text) ? text.replace(said.text, w.text) : w.text).trim()) : [];
  })];
}

/** The new food that is the old one by name: it has every word, and its first part says nothing more. Fewest other words wins. */
function bestMatch(oldName: string, foods: Known[], synonyms: string[][]): Candidate | null {
  // "Cod Fresh" is raw cod, when there is one.
  const raw = oldName.replace(/\bfresh\b/i, 'raw');
  if (raw !== oldName) return bestMatch(raw, foods, synonyms) ?? bestMatch(oldName.replace(/\bfresh\b/i, ' '), foods, synonyms);
  let best: { candidate: Candidate; overlap: number } | null = null;
  for (const spelling of spellings(oldName, synonyms)) {
    const words = wordSet(spelling);
    const said = STATES.filter((s) => words.has(s));
    const own = withoutState(words);
    if (!own.size) continue;
    for (const { candidate, states, name, every, head, aliases } of foods) {
      if (OTHER_FOOD.some((w) => every.has(w) && !own.has(w))) continue;
      if (said.length && (said.length !== states.length || said.some((s) => !states.includes(s)))) continue;
      const named = within(own, name) && head.size > 0 && within(head, own);
      const otherForm = [...every].filter((w) => OTHER_FORM.has(w) && !own.has(w)).length;
      const overlap = named ? own.size / (every.size + 5 * otherForm) : aliases.some((a) => a.size === own.size && within(own, a)) ? 0.01 : 0;
      if (!overlap) continue;
      const better = !best || overlap > best.overlap || (overlap === best.overlap && (Number(candidate.verified) - Number(best.candidate.verified)
        || best.candidate.name.length - candidate.name.length) > 0);
      if (better) best = { candidate, overlap };
    }
  }
  return best?.candidate ?? null;
}

/** Calories per 100 g (or ml) of an old food: "100 g", "72 g(1cone)", "1 bar (19.5g)". null when it only says "1 pcs". */
function per100(row: FoodRow): number | null {
  const unit = (row.serving_unit ?? '').trim();
  const inside = /\(\s*(\d+(?:\.\d+)?)\s*(?:g|ml)\s*\)/i.exec(unit);
  const grams = Number(row.serving_size) * (/^(?:g|gms?|grams?|mls?)(?![a-z])/i.test(unit) ? 1 : inside ? Number(inside[1]) : NaN);
  return grams > 0 ? (Number(row.calories) * 100) / grams : null;
}

export function matchOldFoods(old: FoodRow[], usage: Map<string, number>, candidates: Candidate[], synonyms: string[][] = []): OldFoodMatch[] {
  const foods = known(candidates);
  return old.map((row) => {
    const found = bestMatch(row.name, foods, synonyms);
    const was = per100(row);
    const id = row.id ?? '';
    return {
      oldId: id, oldName: row.name, oldKcal: Number(row.calories), usedIn: usage.get(id) ?? 0,
      match: found && { source: found.source, name: found.name, kcal: found.calories },
      kcalDiffPct: found && was ? Math.round((found.calories / was - 1) * 1000) / 10 : null,
      action: found ? 'hide' : 'keep',
    };
  });
}

/** The foods to review by hand: what plans use, what the client named, and every Indian and Kerala dish. */
export function coreSources(matches: OldFoodMatch[], topNames: string[], candidates: Candidate[], synonyms: string[][] = []): Set<string> {
  const foods = known(candidates);
  return new Set([
    ...matches.flatMap((m) => (m.usedIn > 0 && m.match ? [m.match.source] : [])),
    ...topNames.flatMap((name) => bestMatch(name, foods, synonyms)?.source ?? []),
    ...candidates.filter((c) => !c.source.startsWith('usda-fdc:')).map((c) => c.source),
  ]);
}

// ---- The review sheets

const MAPPING = ['old_id', 'old_name', 'old_kcal', 'used_in', 'new_source', 'new_name', 'new_kcal', 'kcal_diff_pct', 'action'];
export const mappingToCsv = (matches: OldFoodMatch[]): string => toCsv([MAPPING, ...matches.map((m) => [
  m.oldId, m.oldName, String(m.oldKcal), String(m.usedIn), m.match?.source ?? '', m.match?.name ?? '', String(m.match?.kcal ?? ''), String(m.kcalDiffPct ?? ''), m.action])]);

export interface MappingRow { oldId: string; oldName: string; newSource: string | null; action: 'hide' | 'keep' }
export const mappingFromCsv = (text: string): MappingRow[] => sheetRows('old-foods-mapping.csv', text, ['old_id', 'old_name', 'new_source', 'action']).map((r) => {
  const action = r.action.trim().toLowerCase();
  if (action !== 'hide' && action !== 'keep') throw new Error(`"${r.old_name}": the action is "${r.action}"; it has to be hide or keep`);
  return { oldId: r.old_id.trim(), oldName: r.old_name, newSource: r.new_source.trim() || null, action };
});

export const REVIEW = ['source', 'name', 'aliases', 'category', 'diet_tag', 'calories', 'protein', 'carbs', 'fats', 'portions', 'flags', 'review'];
export const coreToCsv = (core: Candidate[]): string => toCsv([
  REVIEW,
  ...core.map((c) => [c.source, c.name, formatAliases(c.aliases), c.category ?? '', c.diet_tag ?? '', String(c.calories), String(c.protein), String(c.carbs),
    String(c.fats), formatPortions(c.portions), c.flags.join(' '), '']),
]);

// ---- Command line

/** The rows of an export. The SQL editor can stop at a number of rows, so each row says how many there are in all. */
export function wholeExport(name: string, text: string): Record<string, string>[] {
  const rows = parseCsvObjects(text);
  const all = Number(rows[0]?.all_rows ?? rows.length);
  if (all !== rows.length) throw new Error(`${name} has ${rows.length} of ${all} rows. In the SQL editor, set the row limit to "No limit" and export it again.`);
  return rows;
}

/** Excel opens a CSV as UTF-8 only when it starts with this mark. */
const BOM = '\ufeff';

function main(): void {
  const read = (name: string, dir = OUT): Record<string, string>[] | null => {
    const file = path.join(dir, name);
    return fs.existsSync(file) ? wholeExport(name, fs.readFileSync(file, 'utf8')) : null;
  };
  const candidatesFile = path.join(OUT, 'candidates.csv');
  if (!fs.existsSync(candidatesFile)) throw new Error('No out/candidates.csv yet: run scripts/food-import/build.ts first');
  const candidates = candidatesFromCsv(fs.readFileSync(candidatesFile, 'utf8'));

  const oldRows = read('old-foods.csv');
  const usageRows = read('food-usage.csv');
  if (!oldRows || !usageRows) console.warn(`${!oldRows ? 'out/old-foods.csv' : 'out/food-usage.csv'} is missing (docs/review/food-import-exports.sql): ${oldRows ? 'no food counts as used in a plan' : 'the old foods are not matched'}`);
  // A coach's own foods are never replaced, whatever the export holds.
  const old = (oldRows ?? []).filter((r) => !r.source && !r.coach_id).map((r): FoodRow => ({ id: r.id, name: r.name, serving_size: Number(r.serving_size), serving_unit: r.serving_unit, calories: Number(r.calories) }));
  const usage = new Map((usageRows ?? []).map((r) => [r.food_id, Number(r.used_in)]));
  const top = (read('core-extra.csv', DATA) ?? []).map((r) => r.name.trim()).filter(Boolean);

  const synonyms = readSynonyms(path.join(DATA, 'synonyms.csv'));
  const matches = matchOldFoods(old, usage, candidates, synonyms).sort((a, b) => b.usedIn - a.usedIn);
  const core = coreSources(matches, top, candidates, synonyms);
  const foods = known(candidates);
  const notFound = top.filter((name) => !bestMatch(name, foods, synonyms));
  const marked = candidates.map((c) => ({ ...c, core: core.has(c.source) }));
  fs.writeFileSync(candidatesFile, candidatesToCsv(marked));

  const save = (name: string, text: string, started: (row: Record<string, string>) => boolean) => {
    const file = path.join(OUT, name);
    if (read(name)?.some(started)) { console.warn(`${file} has been reviewed, so it stays as it is. Move it away to write a new one.`); return; }
    fs.writeFileSync(file, BOM + text);
  };
  const was = new Map(matches.map((m) => [m.oldId, m]));
  if (oldRows) save('old-foods-mapping.csv', mappingToCsv(matches), (r) => { const m = was.get(r.old_id); return !!m && (r.action !== m.action || r.new_source !== (m.match?.source ?? '')); });
  save('core-review.csv', coreToCsv(marked.filter((c) => c.core)), (r) => !!r.review?.trim());

  const hidden = matches.filter((m) => m.action === 'hide').length;
  console.log(`${matches.length} old foods: ${hidden} have a new one, ${matches.length - hidden} stay. ${core.size} foods to review in core-review.csv.`);
  if (notFound.length) console.log(`In core-extra.csv but not in the list: ${notFound.join(', ')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
