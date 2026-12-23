// Reads every source and writes the candidate list: out/candidates.csv, out/excluded.csv and out/counts.md.
//   npx tsx scripts/food-import/build.ts
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { toCsv } from '../food-list/csv';
import { candidatesToCsv } from './candidate-csv';
import { readFdcFolder, type FdcFood, type FdcSet } from './fdc';
import { readIndbDishes } from './indb';
import { readRecipes, recipeCandidate } from './recipe';
import { buildCandidates, readSelection, readSynonyms, type Candidate, type Excluded } from './select';

export const DATA = 'data/food-import';
export const OUT = path.join(DATA, 'out');
const RAW = 'data/usda/raw';
const SET_NAMES: Record<FdcSet, string> = { foundation: 'USDA Foundation Foods', fndds: 'USDA FNDDS', sr_legacy: 'USDA SR Legacy' };

const tally = <T>(items: T[], key: (item: T) => string): [string, number][] => {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
const table = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

export function countsReport(fdc: FdcFood[], candidates: Candidate[], excluded: Excluded[]): string {
  const setOf = new Map(fdc.map((f) => [`usda-fdc:${f.fdcId}`, f.set]));
  const origin = (source: string) => {
    const set = setOf.get(source);
    return set ? SET_NAMES[set] : source.startsWith('indb:') ? 'Indian Nutrient Databank' : source.startsWith('dawnage-recipe:') ? 'Dawnage recipes' : 'USDA, no values';
  };
  const reason = (e: Excluded) => (e.reason.startsWith('same as') ? 'the same food in a better set' : e.reason);
  const per = tally(candidates, (c) => origin(c.source));
  return [
    '# Food import: counts', '',
    `**${candidates.length} foods** to import, ${candidates.filter((c) => c.verified).length} of them verified. ${excluded.length} left out.`, '',
    table(['Source', 'Foods', 'Verified', 'With portions', 'With other names'], per.map(([name, n]) => {
      const own = candidates.filter((c) => origin(c.source) === name);
      return [name, n, own.filter((c) => c.verified).length, own.filter((c) => c.portions.length).length, own.filter((c) => c.aliases.length).length];
    })), '',
    '## To check', '', table(['Flag', 'Foods'], tally(candidates.flatMap((c) => c.flags), (f) => f)), '',
    '## Left out', '', table(['Reason', 'Foods'], tally(excluded, reason)), '',
    '## By category', '', table(['Source', 'Category', 'Foods'], tally(candidates, (c) => `${origin(c.source)} | ${c.category ?? '(none)'}`).sort((a, b) => a[0].localeCompare(b[0])).map(([k, n]) => [k, n])), '',
  ].join('\n');
}

export function runBuild(): { candidates: Candidate[]; excluded: Excluded[]; report: string } {
  const folders = fs.existsSync(RAW) ? fs.readdirSync(RAW).map((d) => path.join(RAW, d)).filter((d) => fs.existsSync(path.join(d, 'food.csv'))) : [];
  const read = folders.map(readFdcFolder);
  const fdc = read.flatMap((r) => r.foods);
  const missing = (Object.keys(SET_NAMES) as FdcSet[]).filter((set) => !fdc.some((f) => f.set === set));
  if (missing.length) throw new Error(`No ${missing.map((s) => SET_NAMES[s]).join(', ')} in ${RAW}: unzip the USDA files there (see data/usda/MANIFEST.md)`);

  const selection = readSelection(path.join(DATA, 'selection.json'));
  for (const [set, names] of Object.entries(selection.excludeCategories)) {
    const known = new Set(fdc.filter((f) => f.set === set).map((f) => f.category));
    const unknown = names.filter((n) => !known.has(n));
    if (unknown.length) console.warn(`selection.json: no ${set} food has the category ${unknown.join(', ')}`);
  }
  const sources = {
    fdc, indb: readIndbDishes(path.join(DATA, 'indb-dishes.csv'), path.join(DATA, 'indb-keep.csv')),
    selection, synonyms: readSynonyms(path.join(DATA, 'synonyms.csv')), core: new Set<string>(),
  };
  // Recipes are worked out from the foods of the first pass.
  const pantry = new Map(buildCandidates({ ...sources, recipes: [] }).candidates.map((c) => [c.source, c]));
  const recipes = readRecipes(path.join(DATA, 'recipes')).map((r) => recipeCandidate(r, pantry));
  const { candidates, excluded } = buildCandidates({ ...sources, recipes });
  const noValues = read.flatMap((r) => r.excluded).map((e) => ({ source: `usda-fdc:${e.fdcId}`, name: e.description, reason: e.reason }));
  const left = [...noValues, ...excluded];
  return { candidates, excluded: left, report: countsReport(fdc, candidates, left) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { candidates, excluded, report } = runBuild();
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'candidates.csv'), candidatesToCsv(candidates));
  fs.writeFileSync(path.join(OUT, 'excluded.csv'), toCsv([['source', 'name', 'reason'], ...excluded.map((e) => [e.source, e.name, e.reason])]));
  fs.writeFileSync(path.join(OUT, 'counts.md'), report);
  console.log(report.split('\n').slice(2, 3).join('\n'), `\nWritten to ${OUT}`);
}
