/**
 * Converts the shared meal templates from text to foods, in two runs. It reads and writes files only.
 *
 *   npx tsx scripts/convert-meal-templates.ts review <meal_templates.csv> <food_items.csv> <review.md>
 *     Writes the review file for the owner. Run it again on a filled-in file to bring the totals up to date: the answers stay.
 *   npx tsx scripts/convert-meal-templates.ts sql <meal_templates.csv> <food_items.csv> <review.md> <convert.sql>
 *     Reads the filled-in review file and writes the SQL, and next to it <convert>.rollback.sql, which puts the old text back.
 *
 * The exports hold the live data, and this repository is public: keep them, the review file and the SQL out of it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { convertTemplates, type Answers, type Conversion } from './template-conversion/convert';
import { foodsFromCsv, templatesFromCsv } from './template-conversion/input';
import { readAnswers, writeReview } from './template-conversion/review';
import { conversionSql, rollbackSql } from './template-conversion/sql';

const USAGE = `usage:
  convert-meal-templates.ts review <meal_templates.csv> <food_items.csv> <review.md>
  convert-meal-templates.ts sql <meal_templates.csv> <food_items.csv> <review.md> <convert.sql>`;

const read = (path: string) => readFileSync(path, 'utf8');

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
    const result = convert(existsSync(reviewPath) ? readAnswers(read(reviewPath)) : new Map());
    writeFileSync(reviewPath, writeReview(result));
    console.log(`${summary(result)}\nwrote ${reviewPath}`);
    return 0;
  }
  const result = convert(readAnswers(read(reviewPath)));
  const [sql, rollback] = [conversionSql(result), rollbackSql(result)];
  const rollbackPath = `${sqlPath.replace(/\.sql$/, '')}.rollback.sql`;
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
