/**
 * Fits the amounts of the shared meal templates to their calories. The foods stay the same. It reads and writes files only, and never
 * connects to a database.
 *
 *   npx tsx scripts/fit-meal-templates.ts review <meal_templates.csv> <food_items.csv> <answers.md> <amounts.csv>
 *     Writes the sheet for the head coach. Run it again on a filled-in sheet to bring the totals up to date: the coach's numbers stay.
 *
 * In this order:
 *   1. Run the small import (scripts/food-import/template-foods.ts), and export meal_templates and food_items. Don't open the exports in
 *      a spreadsheet: it changes them.
 *   2. `review`. The answers are in data/meal-templates/answers.md; it only reads them.
 *   3. The head coach puts own numbers in coach_amount, and an “ok” in the note of a day that breaks a rule and may stay so.
 *   4. `review` again on the filled-in sheet. The coach approves this one, because only its totals have the coach's numbers.
 *
 * The exports hold the live data, and this repository is public: keep them and the sheet in data/food-import/out/, which git ignores.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { formatKcal } from '../client/src/lib/nutrition/summary';
import { checkSheet, planAmounts, readAmounts, withCoachAmounts, writeAmounts, type SheetDay } from './template-conversion/amounts-sheet';
import { convertTemplates } from './template-conversion/convert';
import { foodsFromCsv, freePath, templatesFromCsv } from './template-conversion/input';
import { readAnswers, textOf } from './template-conversion/read-review';

const USAGE = `usage:
  fit-meal-templates.ts review <meal_templates.csv> <food_items.csv> <answers.md> <amounts.csv>`;

const read = (path: string) => readFileSync(path, 'utf8');

function summary(days: SheetDay[]): string {
  const changes = days.map((d) => d.meals.flatMap((m, i) => m.items.filter((item, j) => item.quantity !== d.start[i].items[j].quantity)).length);
  const broken = days.filter((d) => d.broken.length > 0);
  return [
    `${days.length} templates, ${changes.reduce((sum, n) => sum + n, 0)} amounts change, ${broken.length} break a rule`,
    ...broken.map((d) => `${d.label}: ${formatKcal(d.totals.calories)} kcal${d.okayed ? ', and the coach wrote “ok”' : ''}. ${d.broken.join('; ')}`),
    ...days.filter((d) => d.early).map((d) => `${d.label}: the “ok” was given for other totals, so it is taken out. Ask again.`),
  ].join('\n');
}

function main([step, templatesPath, foodsPath, answersPath, sheetPath]: string[]): number {
  if (step !== 'review' || !sheetPath) { console.error(USAGE); return 2; }
  const foods = foodsFromCsv(read(foodsPath));
  const conversion = convertTemplates(templatesFromCsv(read(templatesPath)), foods, readAnswers(textOf(readFileSync(answersPath))));
  let days = planAmounts(conversion, foods);
  const back = existsSync(sheetPath) ? readAmounts(textOf(readFileSync(sheetPath))) : undefined;
  const notes = conversion.leftAlone.map((t) => `left alone: ${t.name}, ${t.why}`);
  if (back) {
    checkSheet(days, back);   // before the file is written over
    days = withCoachAmounts(days, back);
    const kept = freePath(sheetPath);
    copyFileSync(sheetPath, kept);
    notes.push(`The sheet as it came back is kept in ${kept}.`);
  }
  writeFileSync(sheetPath, `\ufeff${writeAmounts(conversion, days, back)}`);   // the mark tells a spreadsheet that it is UTF-8
  console.log([summary(days), ...notes, `wrote ${sheetPath}`].join('\n'));
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
