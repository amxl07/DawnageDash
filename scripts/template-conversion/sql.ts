// The SQL the owner runs once the review file is filled in. Text in, text out; it never connects to anything.
import { createHash } from 'node:crypto';
import { formatKcal } from '../../client/src/lib/nutrition/summary';
import type { MealItem } from '../../client/src/lib/nutrition/types';
import type { Conversion, TemplateResult } from './convert';

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');

interface Change { template: TemplateResult; from: string; to: string }

const HAS_18 = "to_regprocedure('public.save_meal_plan(uuid,jsonb,jsonb)') is not null";
const VALUES = 'serving_size, serving_unit, calories, protein, carbs, fats';

/** The foods in a converted template, with the numbers it was made with. */
const foodsIn = (content: string): MealItem[] => Object.values(JSON.parse(content) as Record<string, { items?: MealItem[] }>).flatMap((meal) => meal?.items ?? []);

/** What only the conversion checks, and the rollback doesn't: the food list still has the numbers of the export. */
function foodChecks(changes: Change[]) {
  const foods = Array.from(new Map(changes.flatMap(({ to }) => foodsIn(to)).map((i) => [i.food_id, i])).values());
  return {
    ctes: `, uses (template_id, food_id) as (values
${changes.flatMap(({ template: t, to }) => Array.from(new Set(foodsIn(to).map((i) => i.food_id)), (food) => `  (${q(t.id)}::uuid, ${q(food)}::uuid)`)).join(',\n')}
), exported (id, name, ${VALUES}) as (values
${foods.map(({ food_id: id, food_name: name, base: b }) => `  (${q(id)}::uuid, ${q(name)}, ${b.serving_size}, ${q(b.serving_unit)}, ${b.calories}, ${b.protein}, ${b.carbs}, ${b.fats})`).join(',\n')}
), corrected (template_id, names) as (
  select u.template_id, string_agg(e.name, ', ' order by e.name)
  from uses u
  join exported e on e.id = u.food_id
  left join public.food_items f on f.id = e.id
  where (${VALUES.replace(/\w+/g, 'f.$&')}) is distinct from (${VALUES.replace(/\w+/g, 'e.$&')})
  group by u.template_id
)`,
    where: `
    and ${HAS_18}
    and not exists (select 1 from corrected x where x.template_id = w.id)`,
    results: `
    when not (${HAS_18}) then 'not changed: apply migration 18 first'
    when x.names is not null and md5(t.content) = w.was then 'left alone: changed in the food list since the export: ' || x.names`,
    join: `
left join corrected x on x.template_id = w.id`,
  };
}

/**
 * One statement, so it works completely or not at all. A row changes only while it is the template that was exported: same id, still
 * shared, same calories and diet type, and its content letter for letter (compared by md5). The last column of the result says what
 * happened to each template. The conversion also checks in it that migration 18 is there: a check of its own is passed by when a tool
 * runs one statement at a time and goes on after an error. A transaction would stop that too, but its commit comes last, and a tool
 * that shows only the last result then hides what happened to each template.
 */
function statement(changes: Change[], done: string, checks: Partial<ReturnType<typeof foodChecks>> = {}): string {
  const { ctes = '', where = '', results = '', join = '' } = checks;
  return `with wanted (id, name, calories_target, diet_type, was, content) as (values
${changes.map(({ template: t, from, to }) => `  (${q(t.id)}::uuid, ${q(t.name)}, ${t.calories}, ${q(t.diet)}, ${q(md5(from))}, ${q(to)})`).join(',\n')}
)${ctes}, changed as (
  update public.meal_templates t
  set content = w.content, updated_at = now()
  from wanted w
  where t.id = w.id and t.coach_id is null and t.calories_target = w.calories_target and t.diet_type = w.diet_type and md5(t.content) = w.was${where}
  returning t.id
)
select w.name as template, case
    when c.id is not null then '${done}'
    when t.id is null then 'left alone: it no longer exists'
    when t.content = w.content then 'left alone: already ${done}'${results}
    else 'left alone: it was changed since the export'
  end as result
from wanted w
left join public.meal_templates t on t.id = w.id
left join changed c on c.id = w.id${join}
order by w.name;
`;
}

const comment = (lines: string[]) => lines.map((l) => (l ? `-- ${l}` : '--')).join('\n');

const changesOf = (result: Conversion): TemplateResult[] => {
  const problems = result.questions.filter((x) => x.problem);
  if (problems.length > 0) throw new Error(`These answers can't be used:\n${problems.map((x) => `- “${x.text}”, answered “${x.answer}”: ${x.problem}`).join('\n')}`);
  const templates = result.templates.filter((t) => t.content !== null);
  if (templates.length === 0) throw new Error('There is nothing to convert: every meal has a part that is still open.');
  return templates;
};

const dayLine = (t: TemplateResult) =>
  `${t.name}: ${formatKcal(t.before.calories)} -> ${formatKcal(t.after.calories)} kcal, ${t.meals.filter((m) => m.converted).length} of ${t.meals.length} meals${t.moved ? '  (moves by more than 2%)' : ''}`;

const FROM_REVIEW = 'Converts the shared meal templates from text to foods. Made by scripts/convert-meal-templates.ts from the filled-in review file.';

/** `what`: the first line of the file, what it does and where it comes from. */
export function conversionSql(result: Conversion, what = FROM_REVIEW): string {
  const templates = changesOf(result);
  const changes = templates.map((t) => ({ template: t, from: t.old, to: t.content! }));
  return `${comment([
    what,
    '',
    'Run it once, after migration 18 and after the new dashboard is live. It changes only the content of these templates, and only of',
    'those that are still exactly as exported, with foods whose numbers are still those of the export. Name, calories, diet type and',
    'every other row stay as they are, and nothing is removed.',
    'The result lists each template and what happened to it. Running it again is harmless.',
    '',
    'Day totals, as written -> as foods:',
    ...templates.map(dayLine),
  ])}

do $$ begin
  if not (${HAS_18}) then
    raise exception 'Apply migration 18 first. Nothing was changed.';
  end if;
end $$;

${statement(changes, 'converted', foodChecks(changes))}`;
}

/** Puts the old text back, in every template that nobody has changed since the conversion. */
export function rollbackSql(result: Conversion): string {
  return `${comment([
    'Undoes the conversion of the shared meal templates: puts the old text back. A template that was changed after the conversion is',
    'left alone. The result lists each template and what happened to it.',
  ])}

${statement(changesOf(result).map((t) => ({ template: t, from: t.content!, to: t.old })), 'put back')}`;
}
