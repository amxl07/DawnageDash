// The SQL the owner runs once the review file is filled in. Text in, text out; it never connects to anything.
import { createHash } from 'node:crypto';
import { formatKcal } from '../../client/src/lib/nutrition/summary';
import type { Conversion, TemplateResult } from './convert';

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');

interface Change { template: TemplateResult; from: string; to: string }

const HAS_18 = "to_regprocedure('public.save_meal_plan(uuid,jsonb,jsonb)') is not null";

/**
 * One statement, so it works completely or not at all. A row changes only while it is the template that was exported: same id, still
 * shared, same calories and diet type, and its content letter for letter (compared by md5). The last column of the result says what
 * happened to each template. With `after18` the same statement also checks that migration 18 is there: a check of its own is passed by
 * when a tool runs one statement at a time and goes on after an error. A transaction would stop that too, but its commit comes last, and
 * a tool that shows only the last result then hides what happened to each template.
 */
const statement = (changes: Change[], done: string, after18 = false) => `with wanted (id, name, calories_target, diet_type, was, content) as (values
${changes.map(({ template: t, from, to }) => `  (${q(t.id)}::uuid, ${q(t.name)}, ${t.calories}, ${q(t.diet)}, ${q(md5(from))}, ${q(to)})`).join(',\n')}
), changed as (
  update public.meal_templates t
  set content = w.content, updated_at = now()
  from wanted w
  where t.id = w.id and t.coach_id is null and t.calories_target = w.calories_target and t.diet_type = w.diet_type and md5(t.content) = w.was${after18 ? `
    and ${HAS_18}` : ''}
  returning t.id
)
select w.name as template, case
    when c.id is not null then '${done}'
    when t.id is null then 'left alone: it no longer exists'
    when t.content = w.content then 'left alone: already ${done}'${after18 ? `
    when not (${HAS_18}) then 'not changed: apply migration 18 first'` : ''}
    else 'left alone: it was changed since the export'
  end as result
from wanted w
left join public.meal_templates t on t.id = w.id
left join changed c on c.id = w.id
order by w.name;
`;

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

export function conversionSql(result: Conversion): string {
  const templates = changesOf(result);
  return `${comment([
    'Converts the shared meal templates from text to foods. Made by scripts/convert-meal-templates.ts from the filled-in review file.',
    '',
    'Run it once, after migration 18 and after the new dashboard is live. It changes only the content of these templates, and only of',
    'those that are still exactly as exported. Name, calories, diet type and every other row stay as they are, and nothing is removed.',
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

${statement(templates.map((t) => ({ template: t, from: t.old, to: t.content! })), 'converted', true)}`;
}

/** Puts the old text back, in every template that nobody has changed since the conversion. */
export function rollbackSql(result: Conversion): string {
  return `${comment([
    'Undoes the conversion of the shared meal templates: puts the old text back. A template that was changed after the conversion is',
    'left alone. The result lists each template and what happened to it.',
  ])}

${statement(changesOf(result).map((t) => ({ template: t, from: t.content!, to: t.old })), 'put back')}`;
}
