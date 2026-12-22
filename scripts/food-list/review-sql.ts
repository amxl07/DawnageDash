import { checkFood } from '../../client/src/lib/nutrition/food-checks';
import { parsePortions } from './portions';

export type ReviewRow = Record<string, string>;
const DIET = ['veg', 'egg', 'non_veg', 'vegan'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const REVIEWED = ['keep', 'verified', 'diet_tag', 'aliases', 'portions', 'source'];

const NUMBERS = ['calories', 'protein', 'carbs', 'fats'] as const;
const isNumber = (s: string) => /^-?\d+(\.\d+)?$/.test(s);
const field = (r: ReviewRow, k: string) => (r[k] ?? '').trim();

/** The numbers of a row that aren't those of the export, ready for the update. Anything that can't be used is an error, so that no correction is lost. */
function corrected(r: ReviewRow, was: ReviewRow, bad: (m: string) => void, warn: (m: string) => void): string[] {
  for (const k of ['serving_size', 'serving_unit']) {
    const [now, before] = [field(r, k), field(was, k)];
    if (isNumber(now) && isNumber(before) ? Number(now) !== Number(before) : now !== before) bad(`${k} was changed from "${before}" to "${now}": the numbers must be for the amount in the list`);
  }
  if (field(r, 'name') !== field(was, 'name')) warn(`the name was changed from "${field(was, 'name')}" to "${field(r, 'name')}": names are not changed here`);
  const sets: string[] = [];
  let usable = true;
  for (const k of NUMBERS) {
    const now = field(r, k);
    const wrong = now === '' ? `${k} is empty` : !isNumber(now) ? `${k} "${now}" is not a number` : Number(now) < 0 ? `${k} "${now}" is below zero`
      : k === 'calories' && !Number.isInteger(Number(now)) ? `${k} "${now}" must be a whole number` : null;
    if (wrong) { bad(wrong); usable = false; } else if (Number(now) !== Number(field(was, k))) sets.push(`${k} = ${Number(now)}`);
  }
  if (usable && sets.length) {
    const num = (k: string) => Number(field(r, k));
    const flags = checkFood({ name: field(was, 'name'), serving_size: Number(field(was, 'serving_size')), serving_unit: field(was, 'serving_unit'), calories: num('calories'), protein: num('protein'), carbs: num('carbs'), fats: num('fats') });
    if (flags.length) warn(`${field(was, 'name')} still looks wrong with the new numbers (${flags.join(', ')})`);
  }
  return sets;
}

/** Stops the whole script when a food that gets new numbers was changed since the export. */
const guardSql = (foods: ReviewRow[]) => `do $guard$
declare changed text;
begin
  select string_agg(was.name, ', ' order by was.name) into changed
  from (values
    ${foods.map((f) => `(${q(field(f, 'id'))}::uuid, ${q(field(f, 'name'))}, ${NUMBERS.map((k) => field(f, k)).join(', ')})`).join(',\n    ')}
  ) as was (id, name, calories, protein, carbs, fats)
  left join public.food_items now on now.id = was.id
  where (now.calories, now.protein, now.carbs, now.fats) is distinct from (was.calories, was.protein, was.carbs, was.fats);
  if changed is not null then
    raise exception 'Nothing was changed: these foods are different from the export the sheet was made from: %. Export the food list again.', changed;
  end if;
end $guard$;

`;

/**
 * One update per row with any reviewed value. `firstRow` is the number shown for the first row in messages. `live`: the export the
 * sheet was made from. With it, numbers corrected in the sheet are corrected in the list, and what can't be done is said.
 */
export function buildReviewSql(rows: ReviewRow[], firstRow = 1, live?: ReviewRow[]): { sql: string; errors: string[]; warnings: string[] } {
  const before = live && new Map(live.map((r) => [field(r, 'id').toLowerCase(), r]));
  const renumbered: ReviewRow[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const firstSeen = new Map<string, number>();
  const ids = new Set(rows.map((r) => (r.id ?? '').trim().toLowerCase()));
  const stmts: string[] = [];
  rows.forEach((r, i) => {
    const n = i + firstRow;
    const get = (k: string) => (r[k] ?? '').trim();
    const idKey = (r.id ?? '').trim().toLowerCase();
    if (idKey && firstSeen.has(idKey)) errors.push(`row ${n}: duplicate id ${(r.id ?? '').trim()} (also row ${firstSeen.get(idKey)})`);
    else if (idKey) firstSeen.set(idKey, n);
    const bad = (m: string) => errors.push(`row ${n}: ${m}`);
    const warn = (m: string) => warnings.push(`row ${n}: ${m}`);
    const id = get('id');
    const was = before?.get(idKey);
    if (before && !was) warn(`${id} is not in the export`);
    const sets = was ? corrected(r, was, bad, warn) : [];
    if (was && sets.length) renumbered.push(was);
    if (sets.length === 0 && !REVIEWED.some((k) => get(k) !== '')) return;
    if (!UUID.test(id)) bad(`id "${id}" is not a uuid`);

    const keep = get('keep').toLowerCase();
    if (keep === 'yes') sets.push('hidden = false');
    else if (keep === 'no') sets.push('hidden = true');
    else if (keep.startsWith('merge into')) {
      const target = keep.slice('merge into'.length).trim();
      if (!UUID.test(target)) bad(`merge target "${target}" is not a uuid`);
      else if (target === id.toLowerCase()) bad('cannot merge a food into itself');
      else {
        sets.push('hidden = true');
        if (!ids.has(target.toLowerCase())) warnings.push(`row ${n}: merge target ${target} is not in the sheet`);
      }
    } else if (keep !== '') bad(`keep "${get('keep')}" must be yes, no or merge into <id>`);

    const verified = get('verified').toLowerCase();
    if (verified === 'yes' || verified === 'no') sets.push(`verified = ${verified === 'yes'}`);
    else if (verified !== '') bad(`verified "${get('verified')}" must be yes or no`);

    const tag = get('diet_tag').toLowerCase();
    if (DIET.includes(tag)) sets.push(`diet_tag = ${q(tag)}`);
    else if (tag !== '') bad(`diet_tag "${get('diet_tag')}" must be one of ${DIET.join(', ')}`);

    const aliases = get('aliases').split(';').map((a) => a.trim()).filter(Boolean);
    if (aliases.length) sets.push(`aliases = array[${aliases.map(q).join(',')}]::text[]`);
    else if (get('aliases') !== '') bad('aliases has no usable value');

    if (get('portions') !== '') {
      try {
        const p = parsePortions(get('portions'));
        if (p.length) sets.push(`portions = ${q(JSON.stringify(p))}::jsonb`);
        else bad('portions has no usable value');
      } catch (e) { bad((e as Error).message); }
    }
    if (get('source') !== '') sets.push(`source = ${q(get('source'))}`);

    if (sets.length) stmts.push(`update public.food_items set ${sets.join(', ')} where id = ${q(id)};`);
  });
  const sql = `-- Food list review. Generated by scripts/food-list/make-review-sql.ts. Rows are hidden, not removed.\nbegin;\n\n${renumbered.length ? guardSql(renumbered) : ''}${stmts.join('\n')}\n\ncommit;\n`;
  return { sql, errors, warnings };
}
