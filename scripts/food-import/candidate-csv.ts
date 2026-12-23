// The candidate list as a CSV file, and back.
import type { DietTag } from '../../client/src/lib/nutrition/food-checks';
import { parseCsvObjects, toCsv } from '../food-list/csv';
import { formatPortions, parsePortions } from '../food-list/portions';
import type { Candidate } from './select';

const COLUMNS = ['source', 'name', 'aliases', 'category', 'diet_tag', 'calories', 'protein', 'carbs', 'fats', 'portions', 'flags', 'verified', 'core'] as const;

/** Aliases as people type them in a cell: separated by semicolons. */
export const formatAliases = (aliases: string[]): string => aliases.join('; ');
export const parseAliases = (text: string): string[] => text.split(';').map((a) => a.trim()).filter(Boolean);

export const candidatesToCsv = (candidates: Candidate[]): string => toCsv([[...COLUMNS], ...candidates.map((c) => [
  c.source, c.name, formatAliases(c.aliases), c.category ?? '', c.diet_tag ?? '', String(c.calories), String(c.protein), String(c.carbs), String(c.fats),
  formatPortions(c.portions), c.flags.join(' '), String(c.verified), String(c.core)])]);

/** The rows of a sheet someone may have saved from a spreadsheet: without the empty ones, and an error when it isn't the CSV we wrote. */
export function sheetRows(name: string, text: string, columns: readonly string[]): Record<string, string>[] {
  const rows = parseCsvObjects(text);
  const lacks = rows.length ? columns.filter((c) => !(c in rows[0])) : [];
  if (lacks.length) throw new Error(`${name} has no column ${lacks.join(', ')}. Save it as "CSV UTF-8", with commas between the cells and the first row as it was.`);
  return rows.filter((r) => Object.values(r).some((v) => v.trim()));
}

/** Excel writes TRUE for true. Anything else would silently unverify a food. */
const yes = (food: string, column: string, text: string): boolean => {
  const said = text.trim().toLowerCase();
  if (said !== 'true' && said !== 'false') throw new Error(`candidates.csv, "${food}": ${column} is "${text}"; it has to be true or false`);
  return said === 'true';
};

export const candidatesFromCsv = (text: string): Candidate[] => sheetRows('candidates.csv', text, COLUMNS).map((r) => ({
  source: r.source, name: r.name, aliases: parseAliases(r.aliases), category: r.category || null, diet_tag: (r.diet_tag || null) as DietTag | null,
  calories: Number(r.calories), protein: Number(r.protein), carbs: Number(r.carbs), fats: Number(r.fats),
  portions: parsePortions(r.portions), flags: r.flags.split(' ').filter(Boolean), verified: yes(r.name, 'verified', r.verified), core: yes(r.name, 'core', r.core),
}));
