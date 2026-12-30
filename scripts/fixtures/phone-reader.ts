/**
 * The phone app's own way of finding a client's meals: the real `fetchMealPlan` and `mealLines` from mobile/, loaded from their source and
 * run against rows held here. Nothing of it is copied, so a change in the app shows up in the tests that use this.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import * as mealLog from '../../shared/meal-log';
import type { MealItem } from '../../shared/nutrition/types';

type Row = Record<string, unknown>;
export interface PhoneMeal { meal_type: string; description: string | null; calories: number | null; protein: number | null; carbs: number | null; fats: number | null; items: MealItem[] | null }

function load(file: string, modules: Record<string, unknown>): Record<string, unknown> {
  const source = readFileSync(join(import.meta.dirname, '../../mobile/src', file), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports: Record<string, unknown> = {};
  new Function('exports', 'require', outputText)(exports, (name: string) => modules[name] ?? {});
  return exports;
}

/** As much of supabase-js as the phone's query needs. Like the real one, maybeSingle() is an error when there are two rows. */
function fakeSupabase(tables: Record<string, Row[]>) {
  const query = (rows: Row[]): Record<string, unknown> => {
    const step = (keep: (row: Row) => boolean) => query(rows.filter(keep));
    return {
      select: () => query(rows),
      eq: (column: string, value: unknown) => step((r) => r[column] === value),
      is: (column: string, value: null) => step((r) => (r[column] ?? null) === value),
      maybeSingle: async () => (rows.length > 1
        ? { data: null, error: Object.assign(new Error('JSON object requested, multiple (or no) rows returned'), { code: 'PGRST116' }) }
        : { data: rows[0] ?? null, error: null }),
      then: (resolve: (answer: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
    };
  };
  return { from: (table: string) => query(tables[table] ?? []) };
}

/** What a client with these targets sees. Throws where the app shows an error. */
export async function phoneMeals(target: { calories: number; dietType: string }, tables: { meal_plans?: Row[]; meal_templates: Row[] }, clientId = 'client'): Promise<PhoneMeal[]> {
  const { fetchMealPlan } = load('hooks/usePlans.ts', { '@/lib/supabase': { supabase: fakeSupabase(tables) }, '../../../shared/meal-log': mealLog }) as
    { fetchMealPlan: (userId: string, pointer: { calories: number; dietType: string }) => Promise<{ meals: PhoneMeal[] }> };
  return (await fetchMealPlan(clientId, target)).meals;
}

/** A meal's name and its lines, as the Nutrition screen shows them. */
export const phoneLines = (description: string | null) =>
  (load('features/nutrition/nutrition-model.ts', {}) as { mealLines: (d: string | null) => { first: string | null; rest: string[] } }).mealLines(description);
