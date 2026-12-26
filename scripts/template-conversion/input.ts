// Reads the two exports (meal_templates and food_items) the conversion works from.
import { existsSync } from 'node:fs';
import { join, parse } from 'node:path';
import { foodFromRow } from '../../client/src/lib/nutrition/food-row';
import type { Food } from '../../client/src/lib/nutrition/types';
import { parseCsvObjects } from '../food-list/csv';

/** One row of public.meal_templates, as exported. */
export interface TemplateRow { id: string; name: string; calories: number; diet: string; content: string; coachId: string | null }

const needs = (rows: Record<string, string>[], what: string, columns: string[]) => {
  if (rows.length === 0) throw new Error(`The ${what} export is empty.`);
  const missing = columns.filter((c) => !(c in rows[0]));
  if (missing.length > 0) throw new Error(`The ${what} export has no column ${missing.join(', ')}.`);
};

export function templatesFromCsv(csv: string): TemplateRow[] {
  const rows = parseCsvObjects(csv);
  needs(rows, 'meal templates', ['id', 'name', 'calories_target', 'diet_type', 'content', 'coach_id']);
  // A template changes only while its text is still the exported one, letter for letter. The dashboard writes "\n" inside a template, so
  // a file without a single one, but with other line endings there, has been saved again by something else.
  const changed = /(?<!\r)\n/.test(csv) ? undefined : rows.find((r) => r.content.includes('\r'));
  if (changed) throw new Error(`The line endings in the meal templates export were changed, probably by a spreadsheet or an editor. “${changed.name}” would no longer match the text in the database, so the SQL would leave it alone. Use the export as it was downloaded.`);
  return rows.map((r) => ({ id: r.id, name: r.name, calories: Number(r.calories_target), diet: r.diet_type, content: r.content, coachId: r.coach_id || null }));
}

const isTrue = (v: string | undefined) => v === 'true' || v === 't';

/** `{badam,"kaju, plain"}`, as Postgres writes a list of texts, or the same as JSON. */
function textList(v: string | undefined): string[] {
  const s = (v ?? '').trim();
  if (s.startsWith('[')) return JSON.parse(s) as string[];
  return Array.from(s.replace(/^\{|\}$/g, '').matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g), (m) => (m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[2].trim())).filter(Boolean);
}

/** The shared foods. A coach's own food is left out: other coaches can't see it, so it has no place in a shared template. */
export function foodsFromCsv(csv: string): Food[] {
  const rows = parseCsvObjects(csv);
  needs(rows, 'food list', ['id', 'name', 'serving_size', 'serving_unit', 'calories', 'protein', 'carbs', 'fats']);
  return rows.filter((r) => !r.coach_id).map((r) => foodFromRow({ ...r, coach_id: null, verified: isTrue(r.verified), hidden: isTrue(r.hidden), aliases: textList(r.aliases) }));
}

/** Where a file that came back is kept before it is written over: "review.returned.md", or with a number when that exists. */
export function freePath(path: string): string {
  const { dir, name, ext } = parse(path);
  for (let n = 1; ; n += 1) { const free = join(dir, `${name}.returned${n > 1 ? `-${n}` : ''}${ext}`); if (!existsSync(free)) return free; }
}
