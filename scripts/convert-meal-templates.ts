/**
 * Converts the shared meal templates from text to foods. It reads and writes files only, and never connects to a database.
 *
 *   npx tsx scripts/convert-meal-templates.ts review <meal_templates.csv> <food_items.csv> <review.md>
 *     Writes the review file for the owner. Run it again on a filled-in file to bring the totals up to date: the answers stay.
 *   npx tsx scripts/convert-meal-templates.ts sql <meal_templates.csv> <food_items.csv> <review.md> <convert.sql>
 *     Reads the approved review file and writes the SQL, and next to it <convert>.rollback.sql, which puts the old text back.
 *
 * In this order:
 *   1. Correct the food list: the review file names the foods that matter. A template keeps the numbers it was converted with.
 *   2. Export meal_templates and food_items. Don't open the exports in a spreadsheet: it changes them.
 *   3. `review`. The owner answers the questions.
 *   4. `review` again on the filled-in file. The owner approves this one, because only its totals include the answers.
 *   5. `sql` on the approved file. It refuses a file whose totals aren't those of its answers and of these exports.
 *   6. The owner runs the SQL, after migration 18. It leaves out every template that was changed since the export, or whose foods were:
 *      for those, start again at step 2.
 *
 * The exports hold the live data, and this repository is public: keep them, the review file and the SQL out of it.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';
import { convertTemplates, type Answers, type Conversion } from './template-conversion/convert';
import { foodsFromCsv, templatesFromCsv } from './template-conversion/input';
import { checkAnswers, codeIn, readAnswers, textOf } from './template-conversion/read-review';
import { checkCode, writeReview } from './template-conversion/review';
import { conversionSql, rollbackSql } from './template-conversion/sql';

const USAGE = `usage:
  convert-meal-templates.ts review <meal_templates.csv> <food_items.csv> <review.md>
  convert-meal-templates.ts sql <meal_templates.csv> <food_items.csv> <review.md> <convert.sql>`;

const read = (path: string) => readFileSync(path, 'utf8');

/** "review.returned.md", or with a number when that exists. */
function freePath(path: string): string {
  const { dir, name, ext } = parse(path);
  for (let n = 1; ; n += 1) { const free = join(dir, `${name}.returned${n > 1 ? `-${n}` : ''}${ext}`); if (!existsSync(free)) return free; }
}

function summary({ templates, questions }: Conversion): string {
  const meals = templates.flatMap((t) => t.meals);
  const parts = meals.flatMap((m) => m.parts);
  const open = questions.filter((q) => !q.answer || q.problem);
  return [
    `templates: ${templates.length}  meals converted: ${meals.filter((m) => m.converted).length} of ${meals.length}  parts matched: ${parts.filter((p) => p.food).length} of ${parts.length}`,
    ...open.map((q) => `open: “${q.text}” (${q.uses}x)${q.problem ? ` ${q.problem}` : ''}`),
    ...templates.filter((t) => t.moved).map((t) => `moves by more than 2%: ${t.name}, ${t.before.calories} -> ${t.after.calories} kcal`),
  ].join('\n');
}

function main([step, templatesPath, foodsPath, reviewPath, sqlPath]: string[]): number {
  if (!((step === 'review' && reviewPath) || (step === 'sql' && sqlPath))) { console.error(USAGE); return 2; }
  const convert = (answers: Answers) => convertTemplates(templatesFromCsv(read(templatesPath)), foodsFromCsv(read(foodsPath)), answers);

  if (step === 'review') {
    const answers: Answers = existsSync(reviewPath) ? readAnswers(textOf(readFileSync(reviewPath))) : new Map();
    const result = convert(answers);
    const notes = checkAnswers(result, answers);   // before the file is written over
    if (existsSync(reviewPath)) {
      const kept = freePath(reviewPath);
      copyFileSync(reviewPath, kept);
      notes.push(`The file as it came back is kept in ${kept}. Only the answers are read, so look there for anything else the owner wrote.`);
    }
    writeFileSync(reviewPath, writeReview(result));
    console.log(`${[summary(result), ...notes].join('\n')}\nwrote ${reviewPath}`);
    return 0;
  }
  const review = textOf(readFileSync(reviewPath));
  const answers = readAnswers(review);
  const result = convert(answers);
  checkAnswers(result, answers, true);
  const [sql, rollback] = [conversionSql(result), rollbackSql(result)];
  if (codeIn(review) !== checkCode(result)) {
    throw new Error(`The totals in ${reviewPath} are not the ones this SQL would give: an answer or an export has changed since. No SQL was written.\nRun “review” on this file first, show the owner the new totals, and make the SQL once those are approved.`);
  }
  const rollbackPath = `${sqlPath.replace(/\.sql$/, '')}.rollback.sql`;
  if (existsSync(rollbackPath) && read(rollbackPath) !== rollback) throw new Error(`${rollbackPath} puts back other templates, and may still be needed. No SQL was written. Give this SQL another name.`);
  writeFileSync(sqlPath, sql);
  writeFileSync(rollbackPath, rollback);
  console.log(`${summary(result)}\nwrote ${sqlPath}\nwrote ${rollbackPath}`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
