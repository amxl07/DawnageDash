// usage: npx tsx scripts/food-list/make-review-sql.ts data/food-review.csv data/food_items_live.csv [out.sql] [--many]
// The second file is the export the sheet was made from. Numbers that were corrected in the sheet are found by comparing the two.
// It lists every change: show that to the owner before they run the SQL.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildReviewSql, readSheet } from './review-sql';

const [input, live, output = 'sqlmigrationfiles/2026-12-xx_20_food_list_review.sql'] = process.argv.slice(2).filter((a) => a !== '--many');
if (!input || !live?.endsWith('.csv')) { console.error('usage: make-review-sql.ts <food-review.csv> <food_items_live.csv> [out.sql] [--many]'); process.exit(2); }
const read = (file: string) => readSheet(readFileSync(file, 'utf8'));
// Row numbers match the spreadsheet (header is row 1).
const { sql, errors, warnings, changes } = buildReviewSql(read(input), 2, read(live), { many: process.argv.includes('--many') });
changes.forEach((c) => console.log(c));
warnings.forEach((w) => console.error(`warning: ${w}`));
if (errors.length) { errors.forEach((e) => console.error(e)); process.exit(1); }
writeFileSync(output, sql);
console.log(`wrote ${output}: ${changes.length} foods change`);
