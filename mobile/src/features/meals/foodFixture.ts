import { PostgrestClient } from '@supabase/postgrest-js';

import type { Food, FoodPortion } from '../../../../shared/nutrition/types';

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

const portion = (label: string, base_amount: number, plural = `${label}s`): FoodPortion => ({ label, plural, base_amount, grams: base_amount });
const DRINK = [portion('small', 360, 'small'), portion('medium', 480, 'medium'), portion('large', 600, 'large'), portion('cup', 240), portion('fl oz', 30, 'fl oz')];
/** Foods as USDA has them: calories in 100 g, and the household portions in USDA's order. */
export const USDA = {
  chai: listFood('Tea with milk and sugar (chai)', { calories: 51, aliases: ['tea latte', 'milk tea'], portions: DRINK }),
  tea: listFood('Tea or coffee (no milk)', { calories: 1, aliases: ['black tea', 'black coffee'], portions: DRINK }),
  bubbleTea: listFood('Tea, bubble', { calories: 55, aliases: ['milk tea', 'boba'], portions: [portion('item', 435), portion('cup', 240), portion('fl oz', 30, 'fl oz')] }),
  gingerTea: listFood('Tea, ginger', { calories: 1, portions: DRINK }),
  coffee: listFood('Coffee, brewed', { calories: 1, portions: DRINK }),
  banana: listFood('Banana, raw', { calories: 97, portions: [portion('medium', 126, 'medium'), portion('slice', 6), portion('cup, mashed', 225, 'cups, mashed')] }),
  idli: listFood('Idli', { calories: 129, portions: [portion('item', 38)] }),
  rice: listFood('Rice, cooked', { calories: 129, portions: [portion('cup', 158)] }),
  bread: listFood('Bread, white', { calories: 267, portions: [portion('slice', 28), portion('cup', 40)] }),
  papaya: listFood('Papaya, raw', { calories: 43, portions: [portion('fruit', 330), portion('cup', 165), portion('cup, mashed', 230, 'cups, mashed')] }),
  roti: listFood('Bread, chappatti or roti', {
    calories: 299, aliases: ['chapati', 'chapathi'],
    portions: [portion('medium chappatti or roti', 40, 'medium chappatti or rotis'), portion('large chappatti or roti', 52, 'large chappatti or rotis')],
  }),
  wheatFlour: listFood('Whole wheat flour', { calories: 340, aliases: ['chapati', 'atta'] }),
  almonds: listFood('Almonds', { calories: 598, portions: [portion('nut', 1.2), portion('cup', 141), portion('100 calorie package', 18), portion('package', 50)] }),
  almondKernels: listFood('Nuts, almonds', { calories: 579, portions: [portion('almond', 1.2), portion('cup, whole', 143, 'cups, whole')] }),
  almondsBlanched: listFood('Nuts, almonds, blanched', { calories: 590, portions: [portion('cup whole kernels', 145, 'cups whole kernels'), portion('tbsp', 9.1, 'tbsp')] }),
  peanutButter: listFood('Peanut butter', { calories: 598 }),
  peanutButterLowerSodium: listFood('Peanut butter, lower sodium', { calories: 598, portions: [portion('tbsp', 16, 'tbsp'), portion('single serving', 45)] }),
  honey: listFood('Honey', { calories: 304, portions: [portion('cup', 339), portion('tbsp', 21, 'tbsp')] }),
};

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
