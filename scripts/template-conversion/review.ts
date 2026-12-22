// The review file: what the conversion would do, in plain words, with a place for the owner's answers. Written and read back here.
import { createHash } from 'node:crypto';
import { DIET_LABELS, formatAmount, formatKcal, MEAL_LABELS, signedAmount } from '../../client/src/lib/nutrition/summary';
import { roundNutrients } from '../../client/src/lib/nutrition/compute';
import type { Nutrients } from '../../client/src/lib/nutrition/types';
import { wrongNumbers } from './answer';
import { answerKey, moves, sameKcal, type Answers, type Conversion, type Question, type TemplateResult } from './convert';

export { answerKey };

const QUESTIONS = 'Questions for you';
const NEXT_CHAPTER = 'What changes per day';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const and = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '; ');
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => '---'), ...rows].map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n');
const numbers = (n: Nutrients) => { const r = roundNutrients(n); return `${formatKcal(r.calories)} kcal, P ${formatAmount(r.protein)}, C ${formatAmount(r.carbs)}, F ${formatAmount(r.fats)}`; };
const change = (before: number, after: number) => {
  const d = Math.round(after) - Math.round(before);
  return d === 0 ? 'no change' : `${signedAmount(d)} kcal${before > 0 ? ` (${signedAmount(Math.round((d / before) * 1000) / 10)}%)` : ''}`;
};

// ---------------------------------------------------------------- questions

/** ", as today", ", 205 less than today"; nothing when it can't be told what counts today. */
const againstToday = (kcal: number, today: number | null) => {
  if (today === null) return '';
  const d = Math.round(kcal) - Math.round(today);
  return d === 0 ? ', as today' : Math.abs(d) <= 2 ? ', about the same as today' : `, ${formatKcal(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than today`;
};

/** What counting a food for the first time does to the days it is in. */
function firstCounted(q: Question): string | null {
  const [how, kcal, will] = q.becomes ? ['With your answer', q.becomes.kcal, 'are'] : ((o) => [`With \`${o?.answer}\``, o?.kcal ?? 0, 'will be'] as const)(q.options.find((o) => o.kcal > 2));
  if (q.today !== 0 || kcal <= 2) return null;
  const adds = q.days.map((d) => Math.round(kcal * d.uses));
  const [least, most] = [Math.min(...adds), Math.max(...adds)];
  const marked = q.days.filter((d) => moves(d.kcal, d.kcal + kcal * d.uses)).length;
  const where = marked < q.days.length ? `${marked} of the ${count(q.days.length, 'template')}` : marked === 1 ? 'that template' : `all ${marked} templates`;
  const days = marked === 1 ? `that day ${will === 'are' ? 'is' : will}` : `those days ${will}`;
  return `${how} a day goes up by ${least === most ? least : `${least} to ${most}`} kcal. ${marked === 0 ? 'That is not more than 2% in any template.' : `That is more than 2% in ${where}, so ${days} marked below.`} That is fine: the food is in the plan today already, only nobody counted it. What the client eats stays the same.`;
}

function questionText(q: Question, n: number): string {
  const lines = [`### ${n}. “${q.text}”`, '', `Used ${q.uses === 1 ? 'once,' : count(q.uses, 'time')} in ${count(q.templates.length, 'template')}. ${q.why}`];
  if (q.today === 0) lines.push('', "Today the templates count nothing for it: the written calories are those of the other foods. So any amount makes the total go up.");
  else if (q.today !== null) lines.push('', `Today the templates count ${formatKcal(q.today)} kcal for it.`);
  if (q.looksWrong) lines.push('', "**It's best to correct this food first.** That can't be corrected here, only in the food list: say which number is right. Then this question goes away.");

  const effect = (o: { food: string; kcal: number }) => `${formatKcal(o.kcal)} kcal${againstToday(o.kcal, q.today)}`;
  if (q.options.length > 0) lines.push('', `You can answer${q.looksWrong ? ' now' : ''}, for example:`, '', ...q.options.map((o) => `- \`${o.answer}\`: ${o.answer === 'yes' ? `it stays ${o.food}, ` : ''}${effect(o)}`));
  const examples = q.options.filter((o) => o.example).map((o) => o.food.split(' — ')[0]);
  if (q.unit && examples.length > 0) lines.push('', `The food list has no “${q.unit}” for ${and(examples)}, so ${examples.length === 1 ? 'that amount is only an example' : 'those amounts are only examples'}. Write the one you mean.`);
  if (q.wrong.length > 0) lines.push('', `Not yet: ${q.wrong.map((f) => `“${f.name}” (${wrongNumbers(f)})`).join('; ')}. ${q.wrong.length === 1 ? 'Its' : 'Their'} numbers look wrong, and have to be corrected in the food list first.`);
  const day = firstCounted(q);
  if (day) lines.push('', day);
  for (const name of q.comma) {
    lines.push('', `The food list has “${name}”, which a written meal can't name: the comma separates two foods. If that is the food, answer with its full name. If the meal itself says “${name}”, leave this empty and convert that meal in the dashboard.`);
  }
  if (q.problem) lines.push('', `**This answer can't be used yet.** ${q.problem}`);
  else if (q.becomes) lines.push('', `I read this as: **${q.becomes.food}**, ${effect(q.becomes)}.`);
  else if (q.answer.trim()) lines.push('', 'I read this as: the text stays as it is written, and so do the meals with it.');
  return [...lines, '', `**Your answer:** ${q.answer}`.trimEnd()].join('\n');
}

const HOW_TO_ANSWER = `Write each answer after “Your answer:”, on one line: the food first, then the amount. For example \`Vegetables 100 g\`. One answer counts for every place where that text is used.

- When the question already says which food it is, the amount is enough: \`100 g\`
- When the text already gives the amount, the food is enough: \`Cashew Nuts\`. If the food list measures that food another way, the question says so. Then add the amount.
- Where I ask whether something is right, \`yes\` is enough.
- Leave it empty, or write \`skip\`, to change nothing. Every meal with that text then stays as it is written today.`;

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
export const codeIn = (markdown: string): string | null => markdown.match(/check\s+code\W+([0-9a-f]{4}-[0-9a-f]{4})\b/i)?.[1].toLowerCase() ?? null;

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
    `## ${QUESTIONS}`,
    questions.length === 0 ? 'None.' : HOW_TO_ANSWER,
    ...questions.map((q, i) => questionText(q, i + 1)),
    `## ${NEXT_CHAPTER}`,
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

/** How files start that hold more than text: Word (new, old and RTF), PDF, a web page. */
const NOT_TEXT = /^(?:PK\x03\x04|\{\\rtf|\xd0\xcf\x11\xe0|%PDF|\s*<(?:!doctype|html))/i;

/** The text of a review file that came back, in whichever encoding it was saved. */
export function textOf(file: Buffer): string {
  if (NOT_TEXT.test(file.subarray(0, 100).toString('latin1'))) {
    throw new Error("This file isn't plain text: it looks like a Word file, a PDF or a web page. In Word, choose File, Save As, “Plain Text (.txt)”, or copy all of its text into the review file. Then run this again.");
  }
  if (file[0] === 0xff && file[1] === 0xfe) return file.toString('utf16le');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(file); } catch { return new TextDecoder('windows-1252').decode(file); }   // Word's own “plain text”
}

const bare = (s: string) => s.replace(/^[\s*_“”"'`]+|[\s*_“”"'`]+$/g, '');
/** A line without its markdown: "**Your answer:** `Tea 150 ml`" is "Your answer: Tea 150 ml". */
const plain = (line: string) => line.replace(/[\u00a0\ufeff]/g, ' ').replace(/\\([^\w\s])/g, '$1').replace(/[*`]/g, '').replace(/^[\s>]+|\s+$/g, '');

/** "### 1. “Vegetables”", or without the marks: then the quotes tell it from any other numbered line. */
const QUESTION = /^(?:#+\s*(\d+)[.)]\s*(.+)|(\d+)[.)]\s*[“"](.+)[”"])$/;
const ANSWER = /^#*\s*[“"]?your answer\W*?:(.*)$/i;

/** The lines with the questions: up to the next chapter, or all when its heading is gone. */
function questionLines(markdown: string): string[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n').map(plain);
  const heading = (text: string) => lines.findIndex((l) => l.replace(/^#+\s*/, '').toLowerCase() === text);
  const end = heading(NEXT_CHAPTER.toLowerCase());
  return lines.slice(Math.max(0, heading(QUESTIONS.toLowerCase())), end < 0 ? undefined : end);
}

/** The answers in a filled-in review file, by the text they are about. Empty where the owner wrote nothing. Throws where one could get lost. */
export function readAnswers(markdown: string): Answers {
  const found: { n: string; text: string; answer: string[] | null }[] = [];
  let open: (typeof found)[number] | null = null;
  for (const line of questionLines(markdown)) {
    const [asked, answer] = [line.match(QUESTION), line.match(ANSWER)];
    if (asked) found.push(open = { n: asked[1] ?? asked[3], text: bare(asked[2] ?? asked[4]), answer: null });
    else if (answer) {
      if (!open) throw new Error(`The answer “${bare(answer[1])}” is without a question above it. Put the heading of its question back, for example: ### 1. “Vegetables”`);
      if (open.answer) throw new Error(`Question ${open.n} (“${open.text}”) has two answers. The heading of the question below it may be gone. Put it back, for example: ### 1. “Vegetables”`);
      open.answer = [bare(answer[1])];
    } else if (line.startsWith('#')) open = null;
    else open?.answer?.push(bare(line));
  }
  const answers: Answers = new Map();
  for (const { n, text, answer } of found) {
    if (!answer) throw new Error(`Question ${n} (“${text}”) has no line that starts with “Your answer:”. Put it back, with the answer after it.`);
    const lines = answer.filter(Boolean);
    if (lines.length > 1) throw new Error(`The answer to “${text}” has more than one line: ${lines.join(' / ')}. Write one answer on one line.`);
    answers.set(answerKey(text), lines[0] ?? '');
  }
  if (found.length === 0 && !questionLines(markdown).includes('None.')) throw new Error('I can\'t find the questions in this file. They look like this: 1. “Vegetables”, with a line “Your answer:” under it. Is it the review file, and was all of it copied? If it comes from Word, save it there as plain text (.txt).');
  return answers;
}

/**
 * Every answer has to be about a text that is asked about. Throws when one may be lost: its heading was edited. Otherwise gives a line
 * for each answer that isn't needed any more, for example because a food was corrected. `all`: every question has to be in the file.
 */
export function checkAnswers({ questions }: Conversion, answers: Answers, all = false): string[] {
  const asked = new Set(questions.map((q) => answerKey(q.text)));
  const missing = questions.filter((q) => !answers.has(answerKey(q.text))).map((q) => `“${q.text}”`).join(', ');
  const extra = Array.from(answers.entries()).filter(([text, answer]) => answer && !asked.has(text));
  if (missing && extra.length > 0) {
    throw new Error(`${extra.map(([text, answer]) => `“${text}”, answered “${answer}”, is not asked about.`).join('\n')}\nThe file doesn't ask about ${missing}. If a heading was edited, put it back. If that question is no longer needed, take it out of the file.`);
  }
  if (missing && all) throw new Error(`The file doesn't ask about ${missing}. Run “review” on it first.`);
  return extra.map(([text, answer]) => `“${text}” isn't asked any more. Its answer was “${answer}”.`);
}
