import { checkFood, guessDietTag, type FoodRow } from '../../client/src/lib/nutrition/food-checks';
import { parseCsv } from './csv';
import { parsePortions } from './portions';

export type ReviewRow = Record<string, string>;
const DIET = ['veg', 'egg', 'non_veg', 'vegan'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const REVIEWED = ['keep', 'verified', 'diet_tag', 'aliases', 'portions', 'source'];

const NUMBERS = ['calories', 'protein', 'carbs', 'fats'] as const;
const isNumber = (s: string) => /^-?\d+(\.\d+)?$/.test(s);
const field = (r: ReviewRow, k: string) => (r[k] ?? '').trim();

const COLUMNS = ['id', 'name', 'serving_size', 'serving_unit', ...NUMBERS, 'flags', ...REVIEWED, 'notes'];
/** So many corrected foods are more likely a sheet that was sorted in part, or shifted. */
const MANY = 100;
const foods = (n: number) => `${n} ${n === 1 ? 'food' : 'foods'}`;
const asFood = (r: ReviewRow): FoodRow => {
  const num = (k: string) => (field(r, k) === '' ? null : Number(field(r, k)));
  return { name: field(r, 'name'), serving_size: num('serving_size'), serving_unit: field(r, 'serving_unit'), calories: num('calories'), protein: num('protein'), carbs: num('carbs'), fats: num('fats') };
};

/** The rows of the sheet. Cells without a heading are kept as well, under the number of their column. */
export function readSheet(text: string): ReviewRow[] {
  const [header = [], ...rows] = parseCsv(text);
  return rows.map((r) => Object.fromEntries(Array.from({ length: Math.max(header.length, r.length) }, (_, i) => [header[i]?.trim() || `column ${i + 1}`, r[i] ?? ''])));
}

/** A spreadsheet saves numbers as it shows them: "0" or "0.3" for 0.26. That isn't a correction. */
const onlyRounded = (now: string, before: string) => Math.abs(Number(now) - Number(before)) <= 0.5 * 10 ** -(now.split('.')[1] ?? '').length + 1e-9;

/** What stands where nothing is read: the owner may have meant it. */
function unread(r: ReviewRow, was: ReviewRow, live: FoodRow[]): [column: string, text: string][] {
  const made: Record<string, string> = { flags: checkFood(asFood(was), live).join(';'), suggested_diet_tag: guessDietTag(field(was, 'name')) ?? '' };
  return Object.keys(r).filter((k) => !COLUMNS.includes(k) || k === 'flags' || k === 'notes').map((k) => [k, field(r, k)] as [string, string]).filter(([k, text]) => text !== '' && text !== made[k]);
}

/** The numbers of a row that aren't those of the export, ready for the update. Anything that can't be used is an error, so that no correction is lost. */
function corrected(r: ReviewRow, was: ReviewRow, bad: (m: string) => void, warn: (m: string) => void): { sets: string[]; changes: string[]; rounded: string[] } {
  for (const k of ['serving_size', 'serving_unit']) {
    const [now, before] = [field(r, k), field(was, k)];
    if (isNumber(now) && isNumber(before) ? Number(now) !== Number(before) : now !== before) bad(`${k} was changed from "${before}" to "${now}": the numbers must be for the amount in the list`);
  }
  const [name, before] = [field(r, 'name'), field(was, 'name')];
  const [sets, changes, rounded]: string[][] = [[], [], []];
  let usable = true;
  for (const k of NUMBERS) {
    const now = field(r, k);
    const wrong = now === '' ? `${k} is empty` : !isNumber(now) ? `${k} "${now}" is not a number` : Number(now) < 0 ? `${k} "${now}" is below zero`
      : k === 'calories' && !Number.isInteger(Number(now)) ? `${k} "${now}" must be a whole number` : null;
    const old = Number(field(was, k));
    if (wrong) { bad(wrong); usable = false; } else if (Number(now) === old) continue;
    else if (onlyRounded(now, field(was, k))) rounded.push(`${k} ${old}, not ${Number(now)}`);
    else { sets.push(`${k} = ${Number(now)}`); changes.push(`${k} ${old} → ${Number(now)}`); }
  }
  if (name !== before && sets.length) bad(`this was "${before}" and is "${name}" with other numbers now: was only part of the sheet sorted?`);
  else if (name !== before) warn(`the name was changed from "${before}" to "${name}": names are not changed here`);
  if (usable && sets.length) {
    const flags = checkFood({ ...asFood(r), name: before });
    if (flags.length) warn(`${before} still looks wrong with the new numbers (${flags.join(', ')})`);
  }
  return { sets, changes, rounded: rounded.length ? [`${before} (${rounded.join(', ')})`] : [] };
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
 * sheet was made from. With it, numbers corrected in the sheet are corrected in the list, and what can't be done is said. `changes`:
 * a line for each food that changes. `many`: it is right that more than MANY foods get other numbers.
 */
export function buildReviewSql(rows: ReviewRow[], firstRow = 1, live?: ReviewRow[], { many = false } = {}): { sql: string; errors: string[]; warnings: string[]; changes: string[] } {
  const before = live && new Map(live.map((r) => [field(r, 'id').toLowerCase(), r]));
  const liveFoods = (live ?? []).map(asFood);
  const renumbered: ReviewRow[] = [];
  const rounded: string[] = [];
  const changes: string[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  if (before) {
    const missing = COLUMNS.filter((k) => !rows[0] || !(k in rows[0]));
    if (missing.length) errors.push(`the sheet has no column ${missing.map((k) => `“${k}”`).join(', ')}. Its first line has to be the headings, as they were, with commas between them`);
    else if (!rows.some((r) => before.has(field(r, 'id').toLowerCase()))) errors.push('none of the foods in the sheet is in the export: is it the export this sheet was made from?');
    if (missing.length) return { sql: '', errors, warnings, changes };
  }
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
    if (before && !was) warn(`${id || `“${get('name')}”`} is not in the export`);
    const numbers = was ? corrected(r, was, bad, warn) : { sets: [], changes: [], rounded: [] };
    const sets = [...numbers.sets];
    if (was && sets.length) renumbered.push(was);
    rounded.push(...numbers.rounded);
    if (was) for (const [column, text] of unread(r, was, liveFoods)) warn(`${field(was, 'name')} has “${text}” under ${column}. That is not read here`);
    for (const k of ['aliases', 'portions', 'source']) if (/\ufffd|\?{2,}/.test(get(k))) bad(`${k} “${get(k)}” has letters that were lost when the sheet was saved. Save it as “CSV UTF-8”`);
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

    if (sets.length) {
      stmts.push(`update public.food_items set ${sets.join(', ')} where id = ${q(id)};`);
      changes.push(`${was ? field(was, 'name') : get('name') || id}: ${[...(numbers.changes.length ? [numbers.changes.join(', ')] : []), ...sets.slice(numbers.sets.length)].join('; ')}`);
    }
  });
  if (rounded.length) warnings.push(`${foods(rounded.length)} ${rounded.length === 1 ? 'has' : 'have'} numbers that are only rounded in the sheet. They are left as they are: ${rounded.join('; ')}`);
  const gone = (live ?? []).filter((r) => !ids.has(field(r, 'id').toLowerCase())).map((r) => field(r, 'name'));
  if (gone.length) warnings.push(`${foods(gone.length)} of the export ${gone.length === 1 ? 'is' : 'are'} not in the sheet, and ${gone.length === 1 ? 'stays as it is' : 'stay as they are'}: ${gone.join(', ')}`);
  if (renumbered.length > MANY && !many) errors.push(`${foods(renumbered.length)} get other numbers. Was only part of the sheet sorted, or did cells move? If all of them are right, run this again with --many`);
  const sql = `-- Food list review. Generated by scripts/food-list/make-review-sql.ts. Rows are hidden, not removed.\nbegin;\n\n${renumbered.length ? guardSql(renumbered) : ''}${stmts.join('\n')}\n\ncommit;\n`;
  return { sql, errors, warnings, changes };
}
