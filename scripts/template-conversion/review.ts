// The review file: what the conversion would do, in plain words, with a place for the owner's answers. Written and read back here.
import { createHash } from 'node:crypto';
import { DIET_LABELS, formatAmount, formatKcal, MEAL_LABELS, signedAmount } from '../../client/src/lib/nutrition/summary';
import { roundNutrients } from '../../client/src/lib/nutrition/compute';
import { doubtfulValues } from '../../client/src/lib/nutrition/convert';
import type { Food, Nutrients } from '../../client/src/lib/nutrition/types';
import { answerKey, perServing, sameKcal, type Answers, type Conversion, type Question, type TemplateResult } from './convert';

export { answerKey };

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '; ');
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => '---'), ...rows].map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n');
const numbers = (n: Nutrients) => { const r = roundNutrients(n); return `${formatKcal(r.calories)} kcal, P ${formatAmount(r.protein)}, C ${formatAmount(r.carbs)}, F ${formatAmount(r.fats)}`; };
const change = (before: number, after: number) => {
  const d = Math.round(after) - Math.round(before);
  return d === 0 ? 'no change' : `${signedAmount(d)} kcal${before > 0 ? ` (${signedAmount(Math.round((d / before) * 1000) / 10)}%)` : ''}`;
};
const listed = (f: Food) => `${f.name} (${perServing(f)}${doubtfulValues(f) ? '; these numbers look wrong' : ''})`;

// ---------------------------------------------------------------- questions

/** An amount of the food that is easy to picture, to show what an answer does. */
const exampleOf = (food: Food) => (food.serving_unit === 'g' || food.serving_unit === 'ml' ? { amount: `100 ${food.serving_unit}`, kcal: (food.calories * 100) / food.serving_size } : { amount: `1 ${food.serving_unit}`, kcal: food.calories / food.serving_size });

function questionText(q: Question, n: number): string {
  const lines = [`### ${n}. “${q.text}”`, '', `Used ${count(q.uses, 'time')} in ${count(q.templates.length, 'template')}. ${q.why}`];
  if (q.food && !q.yesIsEnough) {
    const { amount, kcal } = exampleOf(q.food);
    if (q.today === 0) lines.push('', "The written calories match the other foods. So this food isn't counted today, and any amount makes the total go up.");
    lines.push('', `How much should it be? For example, ${amount} is ${formatKcal(kcal)} kcal. No template lists it more than ${count(q.mostADay, 'time')} a day, so that would add at most ${formatKcal(kcal * q.mostADay)} kcal to a day.`);
  } else if (q.yesIsEnough) lines.push('', 'Answer “yes” if it is right as it stands. Otherwise name another food.');
  else if (q.closest.length > 0) lines.push('', `Closest in the food list: ${q.closest.map(listed).join(', ')}.`);
  for (const name of q.comma) {
    lines.push('', `The food list has “${name}”, which a written meal can't name: the comma separates two foods. If that is the food, answer with its full name. If the meal itself says “${name}”, leave this empty and convert that meal in the dashboard.`);
  }
  if (q.problem) lines.push('', `**This answer can't be used yet.** ${q.problem}`);
  return [...lines, '', `**Your answer:** ${q.answer}`.trimEnd()].join('\n');
}

const HOW_TO_ANSWER = `Write each answer after “Your answer:”. One answer counts for every place where that text is used. You can answer with:

- a food and an amount: \`Vegetables 100 g\`
- only the amount, when the food is already known: \`100 g\`
- only the food, when the text already gives the amount: \`Cashew Nuts\`
- \`yes\`, where I ask whether something is right

Leave it empty to change nothing: every meal with that text then stays as it is written today.`;

// ---------------------------------------------------------------- what changes

const converted = (t: TemplateResult) => t.meals.filter((m) => m.converted).length;

const overview = (templates: TemplateResult[]) => table(
  ['Template', 'Day as written', 'Day after converting', 'Difference', 'Meals converted'],
  templates.map((t) => [t.name, `${formatKcal(t.before.calories)} kcal`, `${formatKcal(t.after.calories)} kcal`, `${change(t.before.calories, t.after.calories)}${t.moved ? ' **more than 2%**' : ''}`, `${converted(t)} of ${t.meals.length}`]),
);

const moveOf = (t: TemplateResult) => Math.abs(t.after.calories - t.before.calories) / (t.before.calories || 1);

function worthALook(templates: TemplateResult[], questions: Question[]): string[] {
  const lines: string[] = [];
  const moved = templates.filter((t) => t.moved).sort((a, b) => moveOf(b) - moveOf(a));
  if (moved.length > 0) {
    lines.push(`- **${count(moved.length, 'day moves', 'days move')} by more than 2%.** ${moved.length === 1 ? 'It is' : 'They are'} marked in the table above. The biggest move is ${moved[0].name}, ${change(moved[0].before.calories, moved[0].after.calories)}.`);
  }
  // A food that was counted already, and that an answer turns into something else.
  for (const { text, today, becomes, uses } of questions) if (today && becomes && !sameKcal(today, becomes.kcal)) {
    const d = Math.round(becomes.kcal) - Math.round(today);
    lines.push(`- **“${text}” becomes ${becomes.food}**, as you answered. The templates count ${formatKcal(today)} kcal for it today, and then ${formatKcal(becomes.kcal)} kcal. That is ${formatKcal(Math.abs(d))} kcal ${d > 0 ? 'more' : 'less'} in ${count(uses, 'meal')}.`);
  }
  for (const t of templates) for (const m of t.meals.filter((x) => x.oddTotal)) {
    lines.push(`- **${t.name}, ${MEAL_LABELS[m.meal.key].toLowerCase()}:** the text says ${formatKcal(m.before.calories)} kcal, but its foods add up to ${formatKcal(m.foodsKcal!)} kcal. The written total is probably wrong.`);
  }
  const pairs = templates.map((t) => `${formatKcal(t.calories)} kcal ${DIET_LABELS[t.diet].toLowerCase()}`);
  for (const pair of Array.from(new Set(pairs.filter((p, i) => pairs.indexOf(p) !== i)))) lines.push(`- **Two shared templates for ${pair}.** Clients without a plan of their own get an error in the app for this one. Remove one of them.`);
  return lines;
}

const details = (t: TemplateResult) => [
  `### ${t.name}`, '',
  `Day: ${numbers(t.before)} → ${numbers(t.after)}`, '',
  table(['Meal', 'As written', 'Becomes', 'Written total', 'New total'], t.meals.map((m) => [
    MEAL_LABELS[m.meal.key],
    m.written.description,
    m.converted ? m.parts.map((p) => p.food).join('; ') : `**Stays as text.** Open: ${m.parts.filter((p) => !p.food).map((p) => `“${p.text}”`).join(', ') || 'nothing is written'}. Found: ${m.parts.filter((p) => p.food).map((p) => p.food).join('; ') || 'none'}`,
    numbers(m.before),
    m.converted ? `${numbers(m.after)} (${change(m.before.calories, m.after.calories)})` : 'the same',
  ])),
].join('\n');

/** Where the file stands: is it to be answered, or to be approved? */
function nextStep(questions: Question[]): string {
  const open = questions.filter((q) => !q.answer.trim());
  const problems = questions.filter((q) => q.problem);
  const stay = open.length === 0 ? '' : ` ${count(open.length, 'question')} ${open.length === 1 ? 'is' : 'are'} open: the meals with ${open.length === 1 ? 'that text' : 'those texts'} stay as they are written today.`;
  if (problems.length === 0 && open.length < Math.max(1, questions.length)) {
    return `**The totals below include your answers.**${stay} If you are happy with them, approve this file. If you change an answer, you get the file back once more, with other totals.`;
  }
  return `${problems.length > 0 ? `**${count(problems.length, 'answer')} can't be used yet:** the reason is under the question. ` : ''}After you answer, you get this file back with the new totals. **Approve that one, not this one.**`;
}

/** Stands for everything the SQL would write. The file carries it, so SQL is only made from a file whose totals are those of its answers. */
export function checkCode({ templates }: Conversion): string {
  const hash = createHash('sha256').update(JSON.stringify(templates.map((t) => [t.id, t.old, t.content])), 'utf8').digest('hex');
  return `${hash.slice(0, 4)}-${hash.slice(4, 8)}`;
}
export const codeIn = (markdown: string): string | null => markdown.match(/check code\W+([0-9a-f]{4}-[0-9a-f]{4})\b/i)?.[1].toLowerCase() ?? null;

export function writeReview(result: Conversion): string {
  const { templates, questions, leftAlone } = result;
  const meals = templates.flatMap((t) => t.meals);
  const parts = meals.flatMap((m) => m.parts);
  const look = worthALook(templates, questions);
  return `${[
    '# Converting the shared meal templates: your review',
    `The ${count(templates.length, 'shared template')} the app uses were written as text, with calories and macros typed by hand. The new meal plan builder works with foods from the food list. This file shows what each template becomes, and asks what the text doesn't say.

**Nothing has been changed yet.** Only the file you approve is turned into a database script. You run that yourself, after migration 18 and once the new dashboard is live. The script only touches templates that are still exactly as they were exported. A meal that isn't fully clear stays as it is written today.`,
    `**Where it stands:** ${parts.filter((p) => p.food).length} of ${parts.length} foods in the text are matched, and ${meals.filter((m) => m.converted).length} of ${meals.length} meals are ready.`,
    nextStep(questions),
    '## Questions for you',
    questions.length === 0 ? 'None.' : HOW_TO_ANSWER,
    ...questions.map((q, i) => questionText(q, i + 1)),
    '## What changes per day',
    `Calories, diet type and name of every template stay the same, so each client keeps seeing the same template. In the app, a converted meal shows a title and then one line for each food, instead of one long line. The totals below can move a little, because they then come from the food list.`,
    overview(templates),
    '## Worth a look',
    look.length === 0 ? 'Nothing stands out: no day moves by more than 2%, and every written total fits its foods.' : look.join('\n'),
    '## Not touched',
    leftAlone.length === 0 ? 'Every template in the export is covered above.' : leftAlone.map((t) => `- **${t.name}:** ${t.why}.`).join('\n'),
    '## Every template, meal by meal',
    'P, C and F are grams of protein, carbs and fat.',
    ...templates.map(details),
    `Check code: ${checkCode(result)}. It shows that the totals above belong to the answers above, so please leave it in.`,
  ].join('\n\n')}\n`;
}

// ---------------------------------------------------------------- reading it back

const bare = (s: string) => s.replace(/^[\s*_“”"'`]+|[\s*_“”"'`]+$/g, '');

/** The answers in a filled-in review file, by the text they are about. Empty where the owner wrote nothing. */
export function readAnswers(markdown: string): Answers {
  const answers: Answers = new Map();
  for (const section of markdown.replace(/\r\n?/g, '\n').split(/^(?=#{2,3} )/m)) {
    const asked = section.match(/^###\s*\d+\.\s*[“"](.+)[”"]\s*$/m);
    const at = section.search(/your answer/i);
    if (!asked || at < 0) continue;
    const lines = section.slice(at).replace(/^your answer\W*?:/i, '').split('\n').map(bare).filter(Boolean);
    if (lines.length > 1) throw new Error(`The answer to “${asked[1]}” has more than one line: ${lines.join(' / ')}. Write one answer on one line.`);
    answers.set(answerKey(asked[1]), lines[0] ?? '');
  }
  if (answers.size === 0 && !/^## Questions for you\s+None\./m.test(markdown)) throw new Error('This file has no questions with “Your answer:” in it. Is it the review file?');
  return answers;
}
