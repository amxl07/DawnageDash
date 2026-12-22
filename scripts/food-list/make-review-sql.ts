// usage: npx tsx scripts/food-list/make-review-sql.ts data/food-review.csv [out.sql]
import { readFileSync, writeFileSync } from 'node:fs';
import { parseCsvObjects } from './csv';
import { buildReviewSql } from './review-sql';

const [input, output = 'sqlmigrationfiles/2026-12-xx_19_food_list_review.sql'] = process.argv.slice(2);
if (!input) { console.error('usage: make-review-sql.ts <food-review.csv> [out.sql]'); process.exit(2); }
// Row numbers match the spreadsheet (header is row 1).
const { sql, errors, warnings } = buildReviewSql(parseCsvObjects(readFileSync(input, 'utf8')), 2);
warnings.forEach((w) => console.error(`warning: ${w}`));
if (errors.length) { errors.forEach((e) => console.error(e)); process.exit(1); }
writeFileSync(output, sql);
console.log(`wrote ${output}`);
