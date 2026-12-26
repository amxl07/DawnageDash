// The SQL that puts the foods in the database. It only adds and hides, and running it twice changes nothing more.
import type { OldFoodMatch } from './map-old';
import type { Candidate } from './select';

/** What food_items.name holds. */
export const MAX_NAME = 100;
/** Every source we write, so that the rollback finds each row again. A label is named by brand and product: "label:acme-low-fat-paneer". */
const SOURCE = /^(?:usda-fdc:\d+|indb:[A-Za-z0-9]+|dawnage-recipe:[a-z0-9]+(?:-[a-z0-9]+)*|label:[a-z0-9]+(?:-[a-z0-9]+)+)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const OURS = `(source like 'usda-fdc:%' or source like 'indb:%' or source like 'dawnage-recipe:%' or source like 'label:%')`;

/** The one place that puts text in SQL. Postgres reads everything else in a plain string as it is, a backslash too. */
const quote = (text: string): string => `'${text.replace(/'/g, "''")}'`;
const orNull = (text: string | null): string => (text === null ? 'null' : quote(text));

const file = (about: string[], body: string): string => `${about.map((l) => `-- ${l}\n`).join('')}begin;\nset local lock_timeout = '5s';\n${body}\ncommit;\n`;

function insert(c: Candidate): string {
  const wrong = (what: string): never => { throw new Error(`"${c.name}" (${c.source}): ${what}`); };
  if (!SOURCE.test(c.source)) wrong('this is not one of our sources');
  if (!c.name.trim()) wrong('no name');
  if (c.name.length > MAX_NAME) wrong(`the name is ${c.name.length} characters long; the table holds ${MAX_NAME}`);
  if (!Number.isInteger(c.calories) || c.calories < 0) wrong(`calories are ${c.calories}, not a whole number`);
  for (const key of ['protein', 'carbs', 'fats'] as const) if (!Number.isFinite(c[key]) || c[key] < 0) wrong(`${key} is ${c[key]}`);
  const values = [quote(c.name), 100, quote(c.serving_unit ?? 'g'), c.calories, c.protein, c.carbs, c.fats, c.verified, orNull(c.diet_tag),
    `array[${c.aliases.map(quote).join(', ')}]::text[]`, orNull(c.category), `${quote(JSON.stringify(c.portions))}::jsonb`, quote(c.source)];
  return `insert into public.food_items (name, serving_size, serving_unit, calories, protein, carbs, fats, verified, diet_tag, aliases, category, portions, source)\n`
    + `select ${values.join(', ')}\nwhere not exists (select 1 from public.food_items where source = ${quote(c.source)});`;
}

export function importSql(rows: Candidate[], batchSize = 1000): string[] {
  const seen = new Set<string>();
  for (const { source } of rows) {
    if (seen.has(source)) throw new Error(`${source} is in the list twice`);
    seen.add(source);
  }
  const total = Math.ceil(rows.length / batchSize);
  return Array.from({ length: total }, (_, i) => file(
    [`Food import, file ${i + 1} of ${total}. Follow docs/review/food-import-runbook.md. It adds foods that aren't there yet and changes nothing else.`],
    rows.slice(i * batchSize, (i + 1) * batchSize).map(insert).join('\n')));
}

type Decision = Pick<OldFoodMatch, 'oldId' | 'action'>;
const idsOf = (rows: Decision[]): string[] => rows.filter((r) => r.action === 'hide').map((r) => {
  if (!UUID.test(r.oldId)) throw new Error(`"${r.oldId}" is not an id of a food`);
  return r.oldId;
});
const update = (ids: string[], hidden: boolean): string => (!ids.length ? '-- Nothing to do.' : `update public.food_items set hidden = ${hidden}
where id in (
${ids.map((id) => `  ${quote(id)}`).join(',\n')}
)
and source is null and coach_id is null and hidden = ${!hidden};`);

/** Hides the old foods that have a new one. Saved plans keep working: they hold their own copy of the values. */
export const hideSql = (matches: Decision[]): string =>
  file(['Food import: hides the old foods that a new one replaces. No food is deleted.'], update(idsOf(matches), true));
export const unhideSql = (matches: Decision[]): string =>
  file(['Food import, rollback only: shows the old foods again that hide-old.sql hid.'], update(idsOf(matches), false));

/**
 * One read-only query. `hidden` counts every old food that should be hidden afterwards, also the ones that were already. `labels` are
 * the foods from a product label: only the import for the meal templates has those, so they are counted apart.
 */
export const checkSql = (expected: { inserted: number; hidden: number; labels?: number }): string => `-- Food import: what is in the database now. Read-only.
with ours as (
  select source, verified from public.food_items where ${OURS}
), counts (place, what, found, expected) as (
  select 1, 'New foods', (select count(*) from ours where source not like 'label:%'), ${expected.inserted}
  union all select 2, 'of them USDA', (select count(*) from ours where source like 'usda-fdc:%'), null
  union all select 3, 'of them Indian Nutrient Databank', (select count(*) from ours where source like 'indb:%'), null
  union all select 4, 'of them Dawnage recipes', (select count(*) from ours where source like 'dawnage-recipe:%'), null
  union all select 5, 'of them verified', (select count(*) from ours where verified), null
  union all select 6, 'Foods imported twice', (select count(*) - count(distinct source) from ours), 0
  union all select 7, 'Old foods hidden', (select count(*) from public.food_items where source is null and coach_id is null and hidden), ${expected.hidden}
  union all select 8, 'Foods from a product label', (select count(*) from ours where source like 'label:%'), ${expected.labels ?? 'null'}
)
select what, found, expected, case when expected is null then null when found = expected then 'ok' else 'DIFFERENT' end as result
from counts order by place;
`;
