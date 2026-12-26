/**
 * Fits the amounts of the shared meal templates to their calories. The foods stay the same. It reads and writes files only, and never
 * connects to a database.
 *
 *   npx tsx scripts/fit-meal-templates.ts review <meal_templates.csv> <food_items.csv> <answers.md> <amounts.csv>
 *     Writes the sheet for the head coach. Run it again on a filled-in sheet to bring the totals up to date: the coach's numbers stay.
 *   npx tsx scripts/fit-meal-templates.ts sql <meal_templates.csv> <food_items.csv> <answers.md> <amounts.csv> <amounts.sql>
 *     Reads the approved sheet and writes the SQL, and next to it <amounts>.rollback.sql, which puts the old text back.
 *
 * In this order:
 *   1. Run the small import (scripts/food-import/template-foods.ts), and export meal_templates and food_items. Don't open the exports in
 *      a spreadsheet: it changes them.
 *   2. `review`. The answers are in data/meal-templates/answers.md; it only reads them.
 *   3. The head coach puts own numbers in coach_amount, and an “ok” in the note of a day that breaks a rule and may stay so.
 *   4. `review` again on the filled-in sheet. The coach approves this one, because only its totals have the coach's numbers.
 *   5. `sql` on the approved sheet. It refuses a sheet whose totals aren't those of its amounts and of these exports, and a day that breaks
 *      a rule without the coach's “ok”.
 *   6. The owner runs the SQL: docs/review/meal-template-amounts-runbook.md.
 *
 * The exports hold the live data, and this repository is public: keep them, the sheet and the SQL in data/food-import/out/, which git ignores.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { formatKcal } from '../client/src/lib/nutrition/summary';
import { checkSheet, fittedConversion, planAmounts, readAmounts, remarks, withCoachAmounts, writeAmounts, type SheetDay } from './template-conversion/amounts-sheet';
import { convertTemplates, HAS_FOODS, type Conversion } from './template-conversion/convert';
import { foodsFromCsv, freePath, templatesFromCsv } from './template-conversion/input';
import { readAnswers, textOf } from './template-conversion/read-review';
import { checkCode } from './template-conversion/review';
import { saveSql } from './template-conversion/save-sql';
import { conversionSql, rollbackSql } from './template-conversion/sql';

const USAGE = `usage:
  fit-meal-templates.ts review <meal_templates.csv> <food_items.csv> <answers.md> <amounts.csv>
  fit-meal-templates.ts sql <meal_templates.csv> <food_items.csv> <answers.md> <amounts.csv> <amounts.sql>`;
/** Three diets, nine levels each. */
const SHARED = 27;

const read = (path: string) => readFileSync(path, 'utf8');

function summary(days: SheetDay[]): string {
  const changes = days.map((d) => d.meals.flatMap((m, i) => m.items.filter((item, j) => item.quantity !== d.start[i].items[j].quantity)).length);
  const broken = days.filter((d) => d.broken.length > 0);
  return [
    `${days.length} templates, ${changes.reduce((sum, n) => sum + n, 0)} amounts change, ${broken.length} break a rule`,
    ...broken.map((d) => `${d.label}: ${formatKcal(d.totals.calories)} kcal${d.okayed ? `, marked “${d.words}”` : ''}. ${d.broken.join('; ')}`),
    ...days.filter((d) => d.early).map((d) => `${d.label}: the “ok” was given for other totals, so it is taken out. Ask again.`),
  ].join('\n');
}

/** All of them, or none: a level is compared with the one below it, and the head coach approves one sheet. */
function allShared({ templates, leftAlone }: Conversion): void {
  if (templates.length >= SHARED) return;
  const done = leftAlone.filter((t) => t.why === HAS_FOODS).length;
  throw new Error(`The export has ${templates.length} shared templates that are still text, and there are ${SHARED}. ${done > 0
    ? `${done} of the shared templates have foods already. Put their old text back first, with the .rollback.sql that was made with their SQL, and export the table again.` : 'Was all of the table exported?'} Nothing was written.`);
}

/** The SQL of the approved sheet. Throws when it would do anything the coach hasn't seen. */
function approvedSql(conversion: Conversion, planned: SheetDay[], sheetPath: string): { days: SheetDay[]; sql: string; rollback: string } {
  const sheet = readAmounts(textOf(readFileSync(sheetPath)));
  checkSheet(planned, sheet);
  const days = withCoachAmounts(planned, sheet);
  const result = fittedConversion(conversion, days);
  if (sheet.code !== checkCode(result)) {
    throw new Error(`The totals in ${sheetPath} are not the ones this SQL would give: an amount or an export has changed since. No SQL was written.\nRun “review” on this sheet first, show the coach the new totals, and make the SQL once those are approved.`);
  }
  const open = days.filter((d) => d.broken.length > 0 && !d.okayed);
  const said = remarks(planned, days, sheet);
  if (said.length > 0) throw new Error(`The sheet also says this, and nothing was changed for it. No SQL was written.\n${said.map((x) => `- ${x}`).join('\n')}\nSettle each with the coach: put a number in coach_amount, or take the words out. Run “review” again when an amount changes.`);
  if (open.length > 0) throw new Error(`These days break a rule. No SQL was written.\n${open.map((d) => `- ${d.label}: ${d.broken.join('; ')}`).join('\n')}\nThe coach changes their amounts, or writes “ok” in the note of their DAY TOTAL.`);
  return { days, sql: conversionSql(result, 'Gives the shared meal templates their foods with the amounts of the approved sheet. Made by scripts/fit-meal-templates.ts from that sheet.'), rollback: rollbackSql(result) };
}

function main([step, templatesPath, foodsPath, answersPath, sheetPath, sqlPath]: string[]): number {
  if (!((step === 'review' && sheetPath) || (step === 'sql' && sqlPath))) { console.error(USAGE); return 2; }
  const foods = foodsFromCsv(read(foodsPath));
  const conversion = convertTemplates(templatesFromCsv(read(templatesPath)), foods, readAnswers(textOf(readFileSync(answersPath))));
  allShared(conversion);
  let days = planAmounts(conversion, foods);
  if (step === 'sql') {
    const approved = approvedSql(conversion, days, sheetPath);
    console.log([summary(approved.days), ...saveSql(sqlPath, approved.sql, approved.rollback).map((path) => `wrote ${path}`)].join('\n'));
    return 0;
  }
  const back = existsSync(sheetPath) ? readAmounts(textOf(readFileSync(sheetPath))) : undefined;
  const notes = conversion.leftAlone.map((t) => `left alone: ${t.name}, ${t.why}`);
  if (back) {
    checkSheet(days, back);   // before the file is written over
    const planned = days;
    days = withCoachAmounts(days, back);
    const said = remarks(planned, days, back);
    if (said.length > 0) notes.push(`The coach also wrote this, and nothing was changed for it. Ask the coach:\n${said.map((x) => `- ${x}`).join('\n')}`);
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
