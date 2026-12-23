// Writes the SQL that the owner applies, from the candidate list and the reviewed sheets. It touches no database.
//   npx tsx scripts/food-import/make-sql.ts [folder] [--batch 1000] [--without-indb]
// Writes import-001.sql and so on, hide-old.sql, check.sql, and unhide-old.sql for the rollback.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { OUT } from './build';
import { candidatesFromCsv } from './candidate-csv';
import { mappingFromCsv, wholeExport, type MappingRow } from './map-old';
import { applyReview } from './review';
import type { Candidate } from './select';
import { checkSql, hideSql, importSql, unhideSql } from './sql';

/** The text of each file, or null when there is none. `unhide` is the rollback file of an earlier run. */
interface Inputs { candidates: string; core: string | null; mapping: string | null; old: string | null; unhide: string | null }

const isIndb = (source: string) => source.startsWith('indb:');
const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

export function makeSql(input: Inputs, { batch = 1000, withoutIndb = false } = {}): {
  rows: Candidate[]; toHide: MappingRow[]; reviewed: number; notes: string[]; files: Record<string, string>;
} {
  const all = candidatesFromCsv(input.candidates);
  const { rows: listed, notes, reviewed } = input.core ? applyReview(all, input.core) : { rows: all, notes: [], reviewed: 0 };
  const rows = withoutIndb ? listed.filter((r) => !isIndb(r.source)) : listed;
  if (!reviewed) notes.push('Nobody has reviewed core-review.csv yet.');

  const reviewedMapping = input.mapping ? mappingFromCsv(input.mapping) : [];
  const stays = reviewedMapping.filter((m) => withoutIndb && m.action === 'hide' && isIndb(m.newSource ?? ''));
  const mapping = reviewedMapping.filter((m) => !stays.includes(m));
  if (stays.length) notes.push(`Without the databank these old foods have no new one, so they stay in the search: ${stays.map((m) => m.oldName).join(', ')}.`);
  if (!input.mapping) notes.push('No old-foods-mapping.csv, so no old food gets hidden.');
  const sources = new Set(rows.map((r) => r.source));
  const lost = mapping.filter((m) => m.action === 'hide' && m.newSource && !sources.has(m.newSource));
  if (lost.length) throw new Error(`These old foods would be hidden, but their new food isn't in the import. Give each another new_source, or keep it: ${lost.map((m) => `${m.oldName} (${m.newSource})`).join(', ')}`);

  // What the exports say: a coach's own food is never hidden, and a food that was hidden before stays hidden after a rollback.
  const old = wholeExport('old-foods.csv', input.old ?? '');
  if (!old.length && mapping.length) notes.push('No old-foods.csv, so check.sql expects only the foods hidden now.');
  const known = new Set(old.map((r) => r.id));
  const already = new Set(old.filter((r) => /^t(rue)?$/i.test(r.hidden)).map((r) => r.id));
  const toHide = mapping.filter((m) => m.action === 'hide');
  const missing = toHide.filter((m) => old.length > 0 && !known.has(m.oldId));
  if (missing.length) throw new Error(`These foods are to be hidden, but old-foods.csv doesn't have them. Export it again, or set each to keep: ${missing.map((m) => m.oldName).join(', ')}`);
  const hiddenAfter = new Set([...already, ...toHide.map((m) => m.oldId)]);

  const files: Record<string, string> = {};
  importSql(rows, batch).forEach((sql, i) => { files[`import-${String(i + 1).padStart(3, '0')}.sql`] = sql; });
  files['hide-old.sql'] = hideSql(toHide);
  // After the import the export says "hidden" for all of them, so what an earlier run would bring back stays in the file.
  const before = new Set(input.unhide?.match(UUID) ?? []);
  const back = mapping.filter((m) => before.has(m.oldId) || (m.action === 'hide' && !already.has(m.oldId)));
  const left = toHide.length - toHide.filter((m) => back.includes(m)).length;
  if (left) notes.push(`${left} of the foods to hide are hidden already, and unhide-old.sql won't bring those back. If hide-old.sql has run before, use the unhide-old.sql of that time.`);
  files['unhide-old.sql'] = unhideSql(back);
  files['check.sql'] = checkSql({ inserted: rows.length, hidden: hiddenAfter.size });
  return { rows, toHide, reviewed, notes, files };
}

function main(): void {
  const args = process.argv.slice(2);
  const at = args.indexOf('--batch');
  const batch = at < 0 ? 1000 : Number(args.splice(at, 2)[1]);
  if (!Number.isInteger(batch) || batch < 1) throw new Error('--batch needs a whole number of foods per file');
  const withoutIndb = args.includes('--without-indb');
  const dir = args.find((a) => !a.startsWith('--')) ?? OUT;
  const read = (name: string): string | null => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : null);
  const candidates = read('candidates.csv');
  if (!candidates) throw new Error(`No candidates.csv in ${dir}: run scripts/food-import/build.ts first`);

  const { rows, toHide, reviewed, notes, files } = makeSql({
    candidates, core: read('core-review.csv'), mapping: read('old-foods-mapping.csv'), old: read('old-foods.csv'), unhide: read('unhide-old.sql'),
  }, { batch, withoutIndb });
  for (const f of fs.readdirSync(dir)) if (/^import-\d+\.sql$/.test(f)) fs.rmSync(path.join(dir, f));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);

  for (const note of notes) console.warn(`- ${note}`);
  const imports = Object.keys(files).filter((name) => name.startsWith('import-')).length;
  console.log(`${rows.length} foods in ${imports} files (${reviewed} reviewed, ${rows.filter((r) => r.verified).length} verified), ${toHide.length} old foods to hide. Written to ${dir}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
