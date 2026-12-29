import { PostgrestClient } from '@supabase/postgrest-js';

import type { Food } from '../../../../shared/nutrition/types';

/** Made-up foods for tests, and a server that gives them out by the rules of food_items (migration 18). */
const ADDRESS = 'https://fixture.supabase.co/rest/v1';
export const foodId = (n: number) => `66666666-6666-4666-8666-${String(n).padStart(12, '0')}`;

/** A row as the table has it: verified, shared and not hidden. */
export const foodRow = (n: number, change: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: foodId(n), name: `Food ${n}`, serving_size: 100, serving_unit: 'g', calories: 100 + (n % 300), protein: 5.5, carbs: 10, fats: 3, diet_tag: 'veg', aliases: [`other ${n}`],
  portions: [{ label: 'cup', plural: 'cups', base_amount: 150 }], category: 'Fictional', source: `fictional:${n}`, created_at: '2026-12-28T08:00:00', verified: true, hidden: false, coach_id: null, ...change,
});
export const foodRows = (count: number, first = 1) => Array.from({ length: count }, (_, index) => foodRow(first + index));

/** A food as the app has it. */
export const listFood = (name: string, change: Partial<Food> = {}): Food => ({
  id: name, name, serving_size: 100, serving_unit: 'g', calories: 100, protein: 5, carbs: 10, fats: 3, verified: true, diet_tag: 'veg', aliases: [], portions: [], coach_id: null, ...change,
});

/** A request for a page: after which food, as the number of its id, and whether the app still waits for the answer. */
type Page = { after: number; columns: string[]; signal?: AbortSignal | null };
const passes = (row: Record<string, unknown>, [column, rule]: [string, string]) => {
  const [how, value] = [rule.slice(0, rule.indexOf('.')), rule.slice(rule.indexOf('.') + 1)];
  if (!['eq', 'is', 'gt'].includes(how)) throw new Error(`Unexpected filter ${column}=${rule}`);
  return how === 'gt' ? String(row[column]) > value : String(row[column]) === value;
};

/** The real client of the database talks to it, so that counts and errors look as they do in the app. Put `from` into the mock of '@/lib/supabase'. */
export function foodServer() {
  const server = {
    foods: [] as Record<string, unknown>[], pages: [] as Page[],
    /** Nobody who is signed out may read a food. The server then says that there are none, and not that it refuses. */
    signedIn: true,
    /** Whether this page fails; a promise holds it back, and what comes back is from after that. */
    trouble: (_page: Page): boolean | Promise<boolean> => false,
    from: (table: string) => client.from(table),
  };
  const client = new PostgrestClient(ADDRESS, {
    fetch: (async (input: string | URL, init?: RequestInit) => {
      const { pathname, searchParams } = new URL(String(input));
      if (!pathname.endsWith('/food_items')) throw new Error(`Unexpected request ${pathname}`);
      const { select, order, limit, ...filters } = Object.fromEntries(searchParams);
      const page = { after: Number(filters.id?.slice(-12) ?? 0), columns: select.split(','), signal: init?.signal };
      server.pages.push(page);
      if (await server.trouble(page)) return new Response(JSON.stringify({ code: '57014', message: 'private text' }), { status: 500 });
      const all = server.foods.filter((row) => server.signedIn && Object.entries(filters).every((filter) => passes(row, filter)));
      if (order === 'id.asc') all.sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
      const given = all.slice(0, Math.min(Number(limit ?? 1000), 1000)).map((row) => Object.fromEntries(page.columns.map((column) => [column, row[column]])));
      return new Response(JSON.stringify(given), { status: 200, headers: { 'content-range': `${given.length ? `0-${given.length - 1}` : '*'}/${all.length}` } });
    }) as unknown as typeof fetch,
  });
  return server;
}
