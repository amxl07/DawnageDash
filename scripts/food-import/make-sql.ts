// Writes the SQL that the owner applies, from the candidate list and the reviewed sheets. It touches no database.
//   npx tsx scripts/food-import/make-sql.ts [folder] [--batch 1000]
// Writes import-001.sql and so on, hide-old.sql, check.sql, and unhide-old.sql for the rollback.
import fs from 'node:fs';
import path from 'node:path';
import { parseCsvObjects } from '../food-list/csv';
import { OUT } from './build';
import { candidatesFromCsv } from './candidate-csv';
import { mappingFromCsv, type MappingRow } from './map-old';
import { applyReview } from './review';
import { checkSql, hideSql, importSql, unhideSql } from './sql';

const args = process.argv.slice(2);
const at = args.indexOf('--batch');
const batch = at < 0 ? 1000 : Number(args.splice(at, 2)[1]);
if (!Number.isInteger(batch) || batch < 1) throw new Error('--batch needs a whole number of foods per file');
const dir = args[0] ?? OUT;

const read = (name: string): string | null => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : null);
const write = (name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);

const list = read('candidates.csv');
if (!list) throw new Error(`No candidates.csv in ${dir}: run scripts/food-import/build.ts first`);
const sheet = read('core-review.csv');
const { rows, notes, reviewed } = sheet ? applyReview(candidatesFromCsv(list), sheet) : { rows: candidatesFromCsv(list), notes: [], reviewed: 0 };
if (!reviewed) notes.push('Nobody has reviewed core-review.csv yet.');

const mappingText = read('old-foods-mapping.csv');
const mapping: MappingRow[] = mappingText ? mappingFromCsv(mappingText) : [];
if (!mappingText) notes.push('No old-foods-mapping.csv, so no old food gets hidden.');
const sources = new Set(rows.map((r) => r.source));
const lost = mapping.filter((m) => m.action === 'hide' && m.newSource && !sources.has(m.newSource));
if (lost.length) throw new Error(`These old foods would be hidden, but their new food isn't in the import. Give each another new_source, or keep it: ${lost.map((m) => `${m.oldName} (${m.newSource})`).join(', ')}`);

// What the exports say: a coach's own food is never hidden, and a food that was hidden before stays hidden after a rollback.
const old = parseCsvObjects(read('old-foods.csv') ?? '');
if (!old.length && mapping.length) notes.push('No old-foods.csv, so check.sql expects only the foods hidden now.');
const known = new Set(old.map((r) => r.id));
const already = new Set(old.filter((r) => /^t(rue)?$/i.test(r.hidden)).map((r) => r.id));
const toHide = mapping.filter((m) => m.action === 'hide' && (!old.length || known.has(m.oldId)));
const hiddenAfter = new Set([...already, ...toHide.map((m) => m.oldId)]);

for (const f of fs.readdirSync(dir)) if (/^import-\d+\.sql$/.test(f)) fs.rmSync(path.join(dir, f));
const files = importSql(rows, batch);
files.forEach((sql, i) => write(`import-${String(i + 1).padStart(3, '0')}.sql`, sql));
write('hide-old.sql', hideSql(toHide));
write('unhide-old.sql', unhideSql(toHide.filter((m) => !already.has(m.oldId))));
write('check.sql', checkSql({ inserted: rows.length, hidden: hiddenAfter.size }));

for (const note of notes) console.warn(`- ${note}`);
console.log(`${rows.length} foods in ${files.length} files (${reviewed} reviewed, ${rows.filter((r) => r.verified).length} verified), ${toHide.length} old foods to hide. Written to ${dir}`);
