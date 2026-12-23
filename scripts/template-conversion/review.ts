// The review file: what the conversion would do, in plain words, with a place for the owner's answers. It is read on a phone by someone
// who doesn't know the code, so: short lines and lists, no tables. read-review.ts reads it back.
import { createHash } from 'node:crypto';
import { defaultMealTitle, mealDescription } from '../../client/src/lib/nutrition/describe';
import { DIET_LABELS, formatAmount, formatKcal, MEAL_LABELS, signedAmount } from '../../client/src/lib/nutrition/summary';
import type { Nutrients } from '../../client/src/lib/nutrition/types';
import { normalizeFoodName } from '../food-list/template-names';
import { macroKcal, wrongNumbers } from './answer';
import { answerKey, moves, sameKcal, type Conversion, type MealResult, type Question, type TemplateResult } from './convert';
import { NEXT_CHAPTER, QUESTIONS } from './read-review';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const and = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const MARK = '⚠';

/** "+60, +5%"; "no change". */
const change = (before: number, after: number) => {
  const d = Math.round(after) - Math.round(before);
  return d === 0 ? 'no change' : `${signedAmount(d)}${before > 0 ? `, ${signedAmount(Math.round((d / before) * 1000) / 10)}%` : ''}`;
};
/** "1,197 → 1,257 kcal (+60, +5%) ⚠" */
const dayLine = (t: TemplateResult) => (Math.round(t.before.calories) === Math.round(t.after.calories)
  ? `${formatKcal(t.before.calories)} kcal, no change` : `${formatKcal(t.before.calories)} → ${formatKcal(t.after.calories)} kcal (${change(t.before.calories, t.after.calories)})${t.moved ? ` ${MARK}` : ''}`);

/** "Veg Plan 1200, 1400; Egg Plan 1200": what names have in common before a number is written once. */
function nameList(names: string[]): string {
  const groups = new Map<string, string[]>();
  for (const name of names) {
    const [, start, number] = name.match(/^(.*\D)\s+(\d+)$/) ?? [null, name, ''];
    groups.set(start!, [...(groups.get(start!) ?? []), number!]);
  }
  return Array.from(groups, ([start, numbers]) => `${start} ${numbers.join(', ')}`.trim()).join('; ');
}

// ---------------------------------------------------------------- what the owner decides

const openQuestions = (questions: Question[]) => questions.filter((q) => !q.answer.trim() || q.problem);

/** The foods whose numbers look wrong and that still matter: those the templates name, and those that would be a natural answer. */
function toCorrect(questions: Question[]) {
  const open = openQuestions(questions).sort((a, b) => Number(!!b.looksWrong) - Number(!!a.looksWrong));
  const named = open.filter((q) => q.looksWrong);
  const names = new Set(named.map((q) => q.looksWrong!.id));
  const others = new Map(open.flatMap((q) => q.wrong.filter((f) => !names.has(f.id)).map((f) => [f.id, { food: f, question: questions.indexOf(q) + 1 }] as const)));
  return { named, others: Array.from(others.values()) };
}

function foodsToCorrect(result: Conversion): string[] {
  const { named, others } = toCorrect(result.questions);
  if (named.length + others.length === 0) return [];
  const nameOf = new Map(result.templates.map((t) => [t.id, t.name]));
  return [
    '## Foods to correct first',
    `The food list has numbers for these foods that can't be right. Send me the right ones, for example from the pack, in a message. What you write in this chapter isn't read. They are corrected in the food list first, and then you get this file again.`,
    [
      ...named.map((q) => {
        const food = q.looksWrong!;
        const listed = q.options.find((o) => o.answer === 'yes')?.kcal;
        const less = q.today !== null && listed && food.calories > 0 ? Math.round(q.today - listed * (macroKcal(food) / food.calories)) : 0;
        return `- **${food.name}:** ${wrongNumbers(food)}. One of the two is wrong. It is in ${count(q.templates.length, 'template')}: ${nameList(q.templates.map((id) => nameOf.get(id)!))}. **Their numbers in this file will change** once it is corrected.${less !== 0 ? ` If ${macroKcal(food)} is right, each of these meals goes ${less > 0 ? 'down' : 'up'} by ${formatKcal(Math.abs(less))} kcal, and so does the day.` : ''}`;
      }),
      ...others.map(({ food, question }) => `- **${food.name}:** ${wrongNumbers(food)}. No template uses it, so correcting it changes no template. It only matters if you want it as the answer to question ${question}: then correct it first.`),
    ].join('\n'),
  ];
}

/** Where the file stands: is it to be answered, or to be approved? */
function nextStep({ questions }: Conversion): string {
  if (questions.length === 0) return 'There is nothing to answer. If you are happy with what you see below, approve this file.';
  const open = questions.filter((q) => !q.answer.trim());
  const problems = questions.filter((q) => q.problem);
  if (problems.length === 0 && open.length < questions.length) {
    const stay = open.length === 0 ? '' : ` ${count(open.length, 'question')} ${open.length === 1 ? 'is' : 'are'} open: the meals with ${open.length === 1 ? 'that text' : 'those texts'} stay as they are written today.`;
    return `**The totals below include your answers.**${stay} If you are happy with them, approve this file. If you change an answer, you get the file back once more, with other totals.`;
  }
  const { named } = toCorrect(questions);
  const steps = [
    named.length > 0 && `**Tell me the right numbers** for ${and(named.map((q) => q.looksWrong!.name))}. The food list can't be right there, and templates use it. See “Foods to correct first”.`,
    `**Answer the ${openQuestions(questions).length === 1 ? 'open question' : `${openQuestions(questions).length} open questions`}.**${named.map((q) => ` Question ${questions.indexOf(q) + 1} goes away once ${q.looksWrong!.name} is corrected.`).join('')}${problems.length > 0 ? ` ${count(problems.length, 'answer')} can't be used yet: the reason is under the question.` : ''}`,
    'After you answer, you get this file back with the new totals. **Approve that one, not this one.**',
  ].filter(Boolean);
  return steps.map((step, i) => `${i + 1}. ${step}`).join('\n');
}

// ---------------------------------------------------------------- questions

/** ", as today", ", 205 less than today"; nothing when it can't be told what counts today. */
const againstToday = (kcal: number, today: number | null) => {
  if (today === null) return '';
  const d = Math.round(kcal) - Math.round(today);
  return d === 0 ? ', as today' : Math.abs(d) <= 2 ? ', about the same as today' : `, ${formatKcal(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than today`;
};

/** The answer, or else the first example that says something: not "yes", and with calories if there is one. */
function shown(q: Question): { how: string; food: string; kcal: number } | null {
  if (q.becomes) return { how: 'With your answer', ...q.becomes };
  const options = q.options.filter((o) => o.answer !== 'yes');
  const o = options.find((x) => x.kcal > 2) ?? options[0];
  return o ? { how: `With \`${o.answer}\``, food: o.food, kcal: o.kcal } : null;
}

/** What counting a food for the first time does to the days it is in. */
function firstCounted(q: Question): string | null {
  const { how, kcal } = shown(q) ?? { how: '', kcal: 0 };
  if (q.today !== 0 || kcal <= 2) return null;
  const adds = q.days.map((d) => Math.round(kcal * d.uses));
  const [least, most] = [Math.min(...adds), Math.max(...adds)];
  const marked = q.days.filter((d) => moves(d.kcal, d.kcal + kcal * d.uses)).length;
  const where = marked < q.days.length ? `${marked} of the ${count(q.days.length, 'template')}` : marked === 1 ? 'that template' : `all ${marked} templates`;
  return `${how} a day goes up by ${least === most ? least : `${least} to ${most}`} kcal. ${marked === 0 ? 'That is not more than 2% in any template.' : `That alone is more than 2% in ${where}. ${MARK} marks the days below that change by more than 2% in total.`} The food is in the plan today already, only nobody counted it.`;
}

/** What clients read once a text is converted: a food with an amount, also where the text left that open. */
function clientsRead(q: Question): string | null {
  const s = shown(q);
  const bareText = (text: string) => text.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim();
  if (!s || bareText(s.food) === bareText(q.text)) return null;
  const open = q.noAmount ? ` So give the amount you want them to eat, or leave this empty to keep it open.` : '';
  return `${s.how}, clients read “${s.food}” in the app, where it says “${q.text}” today.${/\/|\bor\b/i.test(q.text) ? ' They no longer see that they can choose.' : ''}${open}`;
}

function questionText(q: Question, n: number): string {
  const lines = [`### ${n}. “${q.text}”`, '', `Used ${q.uses === 1 ? 'once,' : count(q.uses, 'time')} in ${count(q.templates.length, 'template')}. ${q.why}`];
  if (q.today === 0) lines.push('', "Today the templates count nothing for it: the written calories are those of the other foods. So any amount makes the total go up.");
  else if (q.today !== null) lines.push('', `Today the templates count ${formatKcal(q.today)} kcal for it.`);
  if (q.looksWrong) lines.push('', "**It's best to correct this food first** (see above). Its numbers can't be corrected here, only in the food list. Then this question goes away.");

  const effect = (o: { food: string; kcal: number }) => `${formatKcal(o.kcal)} kcal${againstToday(o.kcal, q.today)}`;
  if (q.options.length > 0) lines.push('', `You can answer${q.looksWrong ? ' now' : ''}, for example:`, '', ...q.options.map((o) => `- \`${o.answer}\`: ${o.answer === 'yes' ? `it stays ${o.food}, ` : ''}${effect(o)}`));
  const examples = q.options.filter((o) => o.example).map((o) => o.food.split(' — ')[0]);
  if (q.unit && examples.length > 0) lines.push('', `The food list has no “${q.unit}” for ${and(examples)}, so ${examples.length === 1 ? 'that amount is only an example' : 'those amounts are only examples'}. Write the one you mean.`);
  if (q.wrong.length > 0) lines.push('', `Not yet: ${q.wrong.map((f) => `“${f.name}” (${wrongNumbers(f)})`).join('; ')}. ${q.wrong.length === 1 ? 'Its' : 'Their'} numbers look wrong, and have to be corrected in the food list first.`);
  const day = firstCounted(q);
  if (day) lines.push('', day);
  const read = q.problem ? null : clientsRead(q);
  if (read) lines.push('', read);
  for (const name of q.comma) {
    lines.push('', `The food list has “${name}”, which a written meal can't name: the comma separates two foods. If that is the food, answer with its full name. If the meal itself says “${name}”, leave this empty and convert that meal in the dashboard.`);
  }
  if (q.problem) lines.push('', `**This answer can't be used yet.** ${q.problem}`);
  else if (q.becomes) lines.push('', `I read this as: **${q.becomes.food}**, ${effect(q.becomes)}.`);
  else if (q.answer.trim()) lines.push('', 'I read this as: the text stays as it is written, and so do the meals with it.');
  return [...lines, '', `**Your answer:** ${q.answer}`.trimEnd()].join('\n');
}

const HOW_TO_ANSWER = `Write each answer after “Your answer:”, on one line: the food first, then the amount. For example \`Vegetables 100 g\`. Or just send me the answers by number: “1: 100 g”. One answer counts for every place where that text is used.

- When the question already says which food it is, the amount is enough: \`100 g\`
- When the text already gives the amount, the food is enough: \`Cashew Nuts\`. If the food list measures that food another way, the question says so. Then add the amount.
- Where I ask whether something is right, \`yes\` is enough.
- Leave it empty, or write \`skip\`, to change nothing. Every meal with that text then stays as it is written today.`;

// ---------------------------------------------------------------- what changes

/** The question a part belongs to, with its number in the file. */
type Asked = Map<string, { q: Question; n: number }>;

/** What moves the calories of a day: each answer, and what is left: totals that were typed by hand and don't fit their foods. */
function whyChanged(t: TemplateResult, asked: Asked): string | null {
  const causes = new Map<string, number>();
  for (const p of t.meals.filter((m) => m.converted).flatMap((m) => m.parts)) {
    const q = asked.get(answerKey(p.text))?.q;
    const today = q && (q.today ?? p.counted);
    if (!q || !q.becomes || today === null || today === undefined) continue;
    const what = today === 0 ? `“${q.text}” counted for the first time` : `“${q.text}” becomes ${q.becomes.food.split(' — ')[0]}`;
    causes.set(what, (causes.get(what) ?? 0) + p.kcal! - today);
  }
  const listed = Array.from(causes, ([what, kcal]) => [what, Math.round(kcal)] as const).filter(([, kcal]) => Math.abs(kcal) > 2);
  const rest = Math.round(t.after.calories) - Math.round(t.before.calories) - listed.reduce((sum, [, kcal]) => sum + kcal, 0);
  if (rest !== 0) listed.push([Math.abs(rest) <= 2 ? 'rounding' : "written totals that didn't fit their foods", rest]);
  return listed.length === 0 ? null : `Why: ${listed.map(([what, kcal]) => `${what} ${signedAmount(kcal)}`).join('; ')}.`;
}

/** "Protein 31.5 → 33 g, carbs 25.2 → 29.8 g": those that change by a gram or more. */
function macrosChanged(before: Nutrients, after: Nutrients): string {
  const parts = ([['protein', 'protein'], ['carbs', 'carbs'], ['fat', 'fats']] as const)
    .filter(([, key]) => Math.abs(after[key] - before[key]) >= 1).map(([name, key]) => `${name} ${formatAmount(before[key])} → ${formatAmount(after[key])} g`).join(', ');
  return parts && ` ${parts.charAt(0).toUpperCase()}${parts.slice(1)}.`;
}

function mealLine(m: MealResult, asked: Asked): string {
  const label = MEAL_LABELS[m.meal.key];
  const today = `${formatKcal(m.before.calories)} kcal, as today`;
  const foods = m.parts.map((p) => {
    if (!p.food) return `“${p.text}”`;
    const [name, amount] = p.food.split(' — ');
    const same = normalizeFoodName(p.text.replace(/\s*\([^()]*\)$/, '')) === normalizeFoodName(name);
    return `${name} ${amount}${same ? '' : ` (written as “${p.text}”)`}`;
  }).join(', ');
  if (m.converted) {
    const same = Math.round(m.before.calories) === Math.round(m.after.calories);
    return `- **${label}:** ${foods}. ${same ? today : `${formatKcal(m.before.calories)} → ${formatKcal(m.after.calories)} kcal`}.${macrosChanged(m.before, m.after)}`;
  }
  const waits = Array.from(new Set(m.parts.filter((p) => !p.food).map((p) => asked.get(answerKey(p.text))).filter((a) => a && (!a.q.answer.trim() || a.q.problem)).map((a) => a!.n))).sort((a, b) => a - b);
  return waits.length > 0 ? `- **${label}** waits for ${waits.length === 1 ? 'question' : 'questions'} ${and(waits.map(String))}: ${foods}. ${today}.` : `- **${label}** stays as text: ${m.written.description || 'nothing is written'}. ${today}.`;
}

const details = (t: TemplateResult, asked: Asked) => [
  `### ${t.name}`,
  `**The day:** ${dayLine(t)}.${macrosChanged(t.before, t.after)}`,
  whyChanged(t, asked),
  t.meals.map((m) => mealLine(m, asked)).join('\n'),
].filter(Boolean).join('\n\n');

/** One converted meal as the app shows it, next to what it shows today. */
function inTheApp(templates: TemplateResult[]): string | null {
  const t = templates.find((x) => x.meals.some((m) => m.converted));
  const m = t?.meals.find((x) => x.converted);
  if (!m?.converted) return null;
  const block = (text: string) => `\`\`\`\n${text}\n\`\`\``;
  return `In the app a meal then has a title, and a line for each food. For example the ${MEAL_LABELS[m.meal.key].toLowerCase()} of ${t!.name}. Today:\n\n${block(m.written.description)}\n\nThen:\n\n${block(mealDescription({ ...m.converted, title: defaultMealTitle(m.converted.items) }))}`;
}

const moveOf = (t: TemplateResult) => Math.abs(t.after.calories - t.before.calories) / (t.before.calories || 1);

function worthALook(templates: TemplateResult[], questions: Question[]): string[] {
  const lines: string[] = [];
  const moved = templates.filter((t) => t.moved).sort((a, b) => moveOf(b) - moveOf(a));
  if (moved.length > 0) {
    lines.push(`- **${count(moved.length, 'day changes', 'days change')} by more than 2%.** ${moved.length === 1 ? 'It is' : 'They are'} marked with ${MARK} above. The biggest change is in ${moved[0].name}: ${dayLine(moved[0]).replace(` ${MARK}`, '')}.`);
  }
  // A food that was counted already, and that an answer turns into something else.
  for (const { text, today, becomes, uses } of questions) if (today && becomes && !sameKcal(today, becomes.kcal)) {
    const d = Math.round(becomes.kcal) - Math.round(today);
    lines.push(`- **“${text}” becomes ${becomes.food}**, as you answered. The templates count ${formatKcal(today)} kcal for it today, and then ${formatKcal(becomes.kcal)} kcal. That is ${formatKcal(Math.abs(d))} kcal ${d > 0 ? 'more' : 'less'} in ${count(uses, 'meal')}.`);
  }
  const odd = templates.flatMap((t) => t.meals.filter((m) => m.oddTotal).map((m) => `  - **${t.name}, ${MEAL_LABELS[m.meal.key].toLowerCase()}:** the text says ${formatKcal(m.before.calories)} kcal, but its foods add up to ${formatKcal(m.foodsKcal!)} kcal.`));
  if (odd.length > 0) lines.push(`- **${odd.length === 1 ? 'One written total is' : `${odd.length} written totals are`} probably wrong.** You don't have to do anything: once ${odd.length === 1 ? 'the meal is' : 'the meals are'} converted, the app shows what the foods add up to.`, ...odd);
  const pairs = templates.map((t) => `${formatKcal(t.calories)} kcal ${DIET_LABELS[t.diet].toLowerCase()}`);
  for (const pair of Array.from(new Set(pairs.filter((p, i) => pairs.indexOf(p) !== i)))) lines.push(`- **Two shared templates for ${pair}.** Clients without a plan of their own get an error in the app for this one. Remove one of them.`);
  return lines;
}

/** Stands for everything the SQL would write. The file carries it, so SQL is only made from a file whose totals are those of its answers. */
export function checkCode({ templates }: Conversion): string {
  const hash = createHash('sha256').update(JSON.stringify(templates.map((t) => [t.id, t.old, t.content])), 'utf8').digest('hex');
  return `${hash.slice(0, 4)}-${hash.slice(4, 8)}`;
}

export function writeReview(result: Conversion): string {
  const { templates, questions, leftAlone } = result;
  const asked: Asked = new Map(questions.map((q, i) => [answerKey(q.text), { q, n: i + 1 }]));
  const meals = templates.flatMap((t) => t.meals);
  const ready = meals.filter((m) => m.converted).length;
  const waiting = meals.filter((m) => !m.converted && m.parts.some((p) => openQuestions(questions).some((q) => !p.food && answerKey(q.text) === answerKey(p.text)))).length;
  const look = worthALook(templates, questions);
  return `${[
    '# Converting the shared meal templates: your review',
    `The app has ${count(templates.length, 'shared template')}. Their meals and their calories were typed by hand, as text. The new meal plan builder works with foods from the food list, so that it can add up a day by itself. This file shows what each template becomes, what changes in its numbers and why.`,
    `**Nothing has been changed yet.** ${ready === meals.length ? `All ${ready}` : `${ready} of the ${meals.length}`} meals are ready.${ready === meals.length ? '' : " A meal that isn't fully clear stays as it is written today."}`,
    '## What I need from you',
    nextStep(result),
    'The file you approve is turned into one script for the database, which you run yourself. It only changes templates that nobody has changed in the meantime, and a second script puts the old text back.',
    ...foodsToCorrect(result),
    `## ${QUESTIONS}`,
    questions.length === 0 ? 'None.' : HOW_TO_ANSWER,
    ...questions.map((q, i) => questionText(q, i + 1)),
    `## ${NEXT_CHAPTER}`,
    `Name, target calories and diet type of every template stay the same, so each client keeps seeing the same template. The totals of a day can change a little, because they then come from the food list. Left is what the template says today, right is what it will say. ${MARK} marks a day that changes by more than 2%.${waiting > 0 ? `\n\n**${count(waiting, 'meal still waits', 'meals still wait')} for your answers**, and ${waiting === 1 ? 'counts as it does' : 'count as they do'} today. So these are not the final numbers yet.` : ''}`,
    templates.map((t) => `- **${t.name}:** ${dayLine(t)}`).join('\n'),
    '## Worth a look',
    look.length === 0 ? 'Nothing stands out: no day changes by more than 2%, and every written total fits its foods.' : look.join('\n'),
    '## Not touched',
    leftAlone.length === 0 ? 'Every template in the export is covered above.' : leftAlone.map((t) => `- **${t.name}:** ${t.why}.`).join('\n'),
    '## Every template, meal by meal',
    inTheApp(templates) ?? 'No meal is ready yet.',
    ...templates.map((t) => details(t, asked)),
    `Check code: ${checkCode(result)}. It shows that the totals above belong to the answers above, so please leave it in.`,
  ].join('\n\n')}\n`;
}
