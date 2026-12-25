// The sheet with every amount of the shared templates, for the head coach: what the text says, what the fitting step makes of it, and a
// column for the coach's own number. That number is used as it is written, and a rule it breaks is shown, never corrected.
import { dayNutrients, itemNutrients, roundNutrients } from '../../client/src/lib/nutrition/compute';
import { amountLabel } from '../../client/src/lib/nutrition/describe';
import { fromTemplateContent, toTemplateContent } from '../../client/src/lib/nutrition/plan-io';
import { formatAmount, formatKcal, MEAL_LABELS } from '../../client/src/lib/nutrition/summary';
import type { ClientDiet, Food, Meal, MealItem, MealKey, Nutrients } from '../../client/src/lib/nutrition/types';
import { parseCsv, parseCsvObjects, toCsv } from '../food-list/csv';
import { moves, type Conversion, type TemplateResult } from './convert';
import { amountsOf, dayRules, fatShare, fitDiet, inRuleUnits, minFatShare, readFitRules, type FitTarget, type UnitRule } from './fit';
import { codeIn } from './read-review';
import { checkCode } from './review';

const DIETS: ClientDiet[] = ['Vegetarian', 'Eggetarian', 'Non-Vegetarian'];

export interface SheetDay {
  /** "Vegetarian 1200": the templates of one level all have the same name. */
  label: string;
  template: TemplateResult;
  target: FitTarget;
  rules: Map<string, UnitRule>;
  /** As the text says, then in the unit of the rules, then with the fitted amounts. All three have the same foods in the same places. */
  written: Meal[]; start: Meal[]; fitted: Meal[];
  /** Why the fitting step found no day, when that isn't plain from the totals. */
  unfitted: string[];
  /** With the coach's own numbers. */
  meals: Meal[]; totals: Nutrients;
  coach: Map<string, number>;
  /** Every rule the day breaks, in words. */
  broken: string[];
  /** What is written beside the totals, and whether it is an "ok" to them. */
  words: string;
  okayed: boolean;
  /** An "ok" that was given for other totals, so it doesn't count. */
  early: boolean;
}

// ---------------------------------------------------------------- the days

const itemKey = (meal: MealKey, item: MealItem) => `${meal}|${item.food_id}`;
const place = (item: MealItem, meal: MealKey) => `${item.food_name} at ${MEAL_LABELS[meal].toLowerCase()}`;
const each = <T>(meals: Meal[], work: (item: MealItem, key: MealKey, meal: number, index: number) => T): T[] => meals.flatMap((m, i) => m.items.map((item, j) => work(item, m.key, i, j)));

/** Works out what the days break, level by level: an edited amount also counts for the level above. */
function judge(days: SheetDay[]): SheetDay[] {
  return days.map((day) => {
    const below = days.filter((d) => d.template.diet === day.template.diet && d.template.calories < day.template.calories).at(-1);
    const atLeast = below ? amountsOf(below.meals) : new Map<string, number>();
    const totals = roundNutrients(dayNutrients(day.meals));
    const rules = dayRules(totals, day.target).broken;
    const amounts = each(day.meals, (item, key) => {
      const { step, min, max, fixed, unit } = day.rules.get(item.food_id)!;
      const least = atLeast.get(itemKey(key, item)) ?? 0;
      const amount = amountLabel(item);
      const own = day.coach.has(itemKey(key, item));
      return [
        item.quantity < least && `${place(item, key)}: ${amount}, less than the ${amountLabel(item, least)} at ${formatKcal(below!.template.calories)} kcal`,
        own && fixed && item.quantity !== min && `${place(item, key)}: ${amount}, where the rules have ${amountLabel(item, min)} in every meal`,
        own && !fixed && (item.quantity < min || item.quantity > max) && `${place(item, key)}: ${amount} is not between ${amountLabel(item, min)} and ${amountLabel(item, max)}`,
        own && !fixed && Math.abs(item.quantity / step - Math.round(item.quantity / step)) > 1e-9 && `${place(item, key)}: ${amount} is not in steps of ${step} ${unit}`,
      ].filter((x): x is string => !!x);
    }).flat();
    return { ...day, totals, broken: [...rules, ...amounts, ...(rules.length === 0 && day.coach.size === 0 ? day.unfitted : [])] };
  });
}

/** Fits every template of the conversion. In the order of the sheet: by diet, and the lowest calories first. */
export function planAmounts(conversion: Conversion, foods: Food[]): SheetDay[] {
  const open = conversion.questions.filter((q) => !q.becomes || q.problem);
  if (open.length > 0) throw new Error(`These texts have no answer that can be used yet, so their foods aren't known:\n${open.map((q) => `- “${q.text}”${q.problem ? `: ${q.problem}` : ''}`).join('\n')}`);
  const { rules, protein } = readFitRules(foods);
  return judge(DIETS.flatMap((diet) => {
    const templates = conversion.templates.filter((t) => t.diet === diet).sort((a, b) => a.calories - b.calories);
    const twice = templates.find((t, i) => templates[i + 1]?.calories === t.calories);
    if (twice) throw new Error(`${diet} ${twice.calories} is there twice. The phone app shows an error for that: remove one of the two templates first.`);
    const days = templates.map((t) => {
      const written = fromTemplateContent(t.content!).meals;
      return { t, written, start: inRuleUnits(written, rules, foods) };
    });
    const results = fitDiet(days.map(({ t, start }) => ({ calories: t.calories, meals: start })), protein.get(diet) ?? new Map(), rules);
    return days.map(({ t, written, start }, i): SheetDay => {
      const result = results[i];
      const fitted = result.ok ? result.meals : result.closest;
      const keys = each(start, (item, key) => itemKey(key, item));
      if (new Set(keys).size < keys.length) throw new Error(`${diet} ${t.calories} has the same food twice in one meal, and the sheet has one line for each food.`);
      return {
        label: `${diet} ${t.calories}`, template: t, target: { calories: t.calories, protein: protein.get(diet)!.get(t.calories)!, minFatShare: minFatShare(t.calories) }, rules,
        written, start, fitted, unfitted: result.ok ? [] : result.broken, meals: fitted, totals: result.totals, coach: new Map(), broken: [], words: '', okayed: false, early: false,
      };
    });
  }));
}

// ---------------------------------------------------------------- the sheet

const COLUMNS = ['template', 'meal', 'food', 'old_amount', 'new_amount', 'unit', 'kcal', 'changed', 'coach_amount', 'note'];
const DAY = 'DAY TOTAL';

/** What the old numbers got wrong. */
const OLD_FAULTS: Record<string, string> = {
  'Full fat paneer': 'the old text counted 100 kcal too many for every 100 g',
  'Low fat milk': 'the old text counted whole milk',
  'Chicken breast (raw)': 'the old text mixed the calories of raw chicken with the protein of cooked chicken',
  'Mixed vegetables (cooked)': 'the old text gave no amount and counted nothing',
};

const lineKey = (template: string, meal: string, food: string) => [template, meal, food].map((s) => s.trim()).join(', ').replace(/, $/, '');
const foodLine = (day: SheetDay, meal: MealKey, item: MealItem) => lineKey(day.label, MEAL_LABELS[meal], item.food_name);
const dayLine = (day: SheetDay) => lineKey(day.label, DAY, '');
/** Our own words go in brackets, so that what the coach writes beside them can be told apart. */
const note = (words: string, ours: string) => [words, ours && `[${ours}]`].filter(Boolean).join(' ');
const totalWords = ({ totals: n }: SheetDay) => `${formatKcal(n.calories)} kcal, protein ${formatAmount(n.protein)} g, carbs ${formatAmount(n.carbs)} g, fat ${formatAmount(n.fats)} g (${Math.round(fatShare(n) * 100)}%)`;

type Row = Record<string, string>;

/** Every line of the sheet but the last. `said`: what the coach wrote on a line. */
function rowsOf(days: SheetDay[], said: (key: string) => string = () => ''): Map<string, Row> {
  return new Map(days.flatMap((day): [string, Row][] => {
    const { template: t } = day;
    const foods = each(day.meals, (item, key, m, i): [string, Row] => {
      const [written, start, fitted] = [day.written, day.start, day.fitted].map((meals) => meals[m].items[i]);
      const noAmount = !/\d/.test(t.meals.find((x) => x.meal.key === key)?.parts[i]?.text ?? '1');
      const own = day.coach.get(itemKey(key, item));
      const line = foodLine(day, key, item);
      return [line, {
        template: day.label, meal: MEAL_LABELS[key], food: item.food_name, old_amount: noAmount ? 'no amount' : amountLabel(written), new_amount: amountLabel(fitted), unit: item.unit,
        kcal: String(Math.round(itemNutrients(item).calories)), changed: item.quantity !== start.quantity ? 'yes' : noAmount ? 'new' : written.unit !== start.unit ? 'unit' : '',
        coach_amount: own === undefined ? '' : formatAmount(own), note: note(said(line), OLD_FAULTS[item.food_name] ?? ''),
      }];
    });
    const words = said(dayLine(day));
    return [...foods, [dayLine(day), {
      template: day.label, meal: DAY, food: `Target ${formatKcal(t.calories)} kcal and ${day.target.protein} g protein`, old_amount: `${formatKcal(t.before.calories)} kcal written, ${formatKcal(t.after.calories)} real`,
      new_amount: totalWords(day), unit: '', kcal: String(day.totals.calories), changed: '', coach_amount: '', note: note(day.early ? words.replace(OK, '').replace(/^[\s.,!;:]+/, '') : words, day.broken.join('; ')),
    }]];
  }));
}

/** `sheet`: the one that came back, for what the coach wrote in it. */
export function writeAmounts(conversion: Conversion, days: SheetDay[], sheet?: AmountsSheet): string {
  const rows = Array.from(rowsOf(days, (key) => sheet?.lines.get(key)?.words ?? '').values(), (row) => COLUMNS.map((c) => row[c]));
  const code = `Check code: ${checkCode(fittedConversion(conversion, days))}. It shows that the totals belong to the amounts, so please leave this line in.`;
  return toCsv([COLUMNS, ...rows, [code, ...COLUMNS.slice(1).map(() => '')]]);
}

// ---------------------------------------------------------------- the sheet that came back

export interface AmountsSheet {
  /** By "Vegetarian 1200, Lunch, White rice (raw)" and "Vegetarian 1200, DAY TOTAL". */
  lines: Map<string, { coach: number | null; words: string; row: Row }>;
  code: string;
}

/** "ok", "Okay, they train twice a day"; not "not ok" and "ok?", nor an "ok" with a condition or an amount: "ok, but 50 g of rice". */
const OK = /^(?:yes,?\s+)?ok(?:ay)?(?=$|[\s.,!;:])(?!.*(?:\?|\b(?:but|except|if|only|once|when|after|until|unless|without|not|don['’]t|instead|change|make)\b|\d\s*(?:g|ml|kcal|slices?|pieces?|scoops?|cups?|medium)\b))/i;

/** The words of the coach: a note without ours, which stand in brackets. Those of a day change with its totals, so there it is any brackets. */
const wordsIn = (row: Row) => (row.meal.trim() === DAY ? row.note.replace(/\[[^\]]*\]/g, ' ') : row.note.replace(`[${OLD_FAULTS[row.food.trim()] ?? ''}]`, ' ')).replace(/\s+/g, ' ').trim();

/** Reads the sheet back. Throws where a number of the coach could get lost. */
export function readAmounts(csv: string): AmountsSheet {
  const rows = parseCsvObjects(csv);
  const missing = COLUMNS.filter((c) => !(c in (rows[0] ?? {})));
  if (missing.length > 0) throw new Error(`This isn't the sheet with the amounts: it has no columns ${missing.join(', ')}. Was it saved as CSV, with commas between the columns?`);
  const [head, ...cells] = parseCsv(csv);
  const loose = cells.flatMap((row) => row.filter((v, i) => v.trim() && !COLUMNS.includes((head[i] ?? '').trim())));
  if (loose.length > 0) throw new Error(`The sheet has a column that isn't read, with “${loose[0].trim()}” in it. Put what it says in the column note, and take the column out.`);
  const lines: AmountsSheet['lines'] = new Map();
  let code: string | null = null;
  for (const row of rows) {
    if (Object.values(row).every((v) => !v.trim())) continue;
    if (/^\s*check code/i.test(row.template)) { code = codeIn(row.template); continue; }
    const key = lineKey(row.template, row.meal, row.meal.trim() === DAY ? '' : row.food);
    if (lines.has(key)) throw new Error(`“${key}” is in the sheet twice. Take one of the two lines out.`);
    const typed = row.coach_amount.trim();
    const [, number, unit] = typed.match(/^(\d+(?:\.\d+)?)\s*([a-z]*)$/i) ?? [];
    const own = row.unit.trim().toLowerCase();
    if (typed && (row.meal.trim() === DAY || !(Number(number) > 0) || (unit && ![own, `${own}s`].includes(unit.toLowerCase())))) {
      throw new Error(`“${key}” has “${typed}” as the coach's amount. ${row.meal.trim() === DAY ? 'A day has no amount: write it beside a food.' : `Write one number above 0, in ${row.unit}, with a point and not a comma: 2 or 62.5.`}`);
    }
    lines.set(key, { coach: typed ? Number(number) : null, words: wordsIn(row), row });
  }
  if (!code) throw new Error('The line with the check code, the last one in the sheet, is missing. Put it back.');
  return { lines, code };
}

/** What the coach's amounts don't change. A day's target is in its column food. */
const FIXED = (row: Row) => (row.meal === DAY ? ['food', 'old_amount'] : ['old_amount', 'new_amount', 'unit']);

/** Every line has to be there, with the amounts this run gives. Throws when one was taken out, added, renamed or typed over. */
export function checkSheet(days: SheetDay[], { lines }: AmountsSheet): void {
  const expected = rowsOf(days);
  const start = 'If the exports or the rules have changed since this sheet was made, move it away and make a new one.';
  const problems = [
    ...Array.from(expected.keys()).filter((key) => !lines.has(key)).map((key) => `“${key}” isn't there.`),
    ...Array.from(lines.keys()).filter((key) => !expected.has(key)).map((key) => `“${key}” is not in the templates.`),
    ...Array.from(expected).flatMap(([key, row]) => FIXED(row).filter((c) => lines.has(key) && lines.get(key)!.row[c].trim() !== row[c]).map((c) => `“${key}” has “${lines.get(key)!.row[c].trim()}” in ${c}, and this run gives “${row[c]}”. ${c === 'food' ? 'The protein targets are in data/meal-templates/fit-rules.json.' : "The coach's own number goes in the column coach_amount."}`)),
  ];
  if (problems.length > 0) throw new Error(`The sheet can't be used:\n${problems.slice(0, 12).map((p) => `- ${p}`).join('\n')}${problems.length > 12 ? `\n- and ${problems.length - 12} more` : ''}\n${start}`);
}

/**
 * What the sheet says that no amount was changed for: words, other than an “ok” that counts, and totals that were typed over. `planned`
 * are the days without the coach's numbers: until the first run with them, those are the totals in the sheet.
 */
export function remarks(planned: SheetDay[], days: SheetDay[], { lines }: AmountsSheet): string[] {
  const [before, now] = [rowsOf(planned), rowsOf(days)];
  const settled = new Set(days.filter((d) => d.okayed || d.early).map(dayLine));
  return Array.from(now).flatMap(([key, row]) => {
    const line = lines.get(key)!;
    const was = before.get(key)!;
    const marks = row.meal === DAY ? (line.row.note.match(/\[[^\]]*\]/g) ?? []).filter((mark) => ![was.note, row.note].includes(mark)) : [];
    return [
      ...(line.words && !settled.has(key) ? [`${key}: “${line.words}”`] : []),
      ...marks.map((mark) => `${key}: “${mark}”`),
      ...['new_amount', 'kcal', 'changed'].filter((c) => ![was[c], row[c]].includes(line.row[c].trim())).map((c) => `${key}, ${c}: “${line.row[c].trim()}” in the sheet, “${row[c]}” in this run`),
    ];
  });
}

/** The days with the coach's numbers, as they are written. Nothing else in the day is changed for them. */
export function withCoachAmounts(days: SheetDay[], { lines }: AmountsSheet): SheetDay[] {
  return judge(days.map((day) => {
    const coach = new Map(each(day.fitted, (item, key) => [itemKey(key, item), lines.get(foodLine(day, key, item))?.coach ?? null] as const).filter((x): x is readonly [string, number] => x[1] !== null));
    return { ...day, coach, meals: day.fitted.map((m) => ({ ...m, items: m.items.map((item) => ({ ...item, quantity: coach.get(itemKey(m.key, item)) ?? item.quantity })) })) };
  })).map((day) => {
    const line = lines.get(dayLine(day));
    const said = OK.test(line?.words ?? '');
    const seen = line?.row.new_amount.trim() === totalWords(day);
    return { ...day, okayed: said && seen, early: said && !seen, words: line?.words ?? '' };
  });
}

/** The conversion with the amounts of the sheet: what the check code stands for, and what the SQL is made from. */
export function fittedConversion(conversion: Conversion, days: SheetDay[]): Conversion {
  const templates = conversion.templates.map((t): TemplateResult => {
    const day = days.find((d) => d.template.id === t.id);
    if (!day) throw new Error(`${t.diet} ${t.calories} is not in the sheet.`);
    return {
      ...t, after: day.totals, moved: moves(t.before.calories, day.totals.calories),
      // The targets of the text came from its numbers, which were wrong. Calories and protein are those the sheet shows; for carbs and fat
      // nobody has set one, so they are what the day has.
      content: toTemplateContent({ dietType: t.diet, targets: { ...day.totals, calories: t.calories, protein: day.target.protein }, meals: day.meals }),
      meals: t.meals.map((m) => { const now = day.meals.find((x) => x.key === m.meal.key)!; return { ...m, converted: now, after: roundNutrients(dayNutrients([now])) }; }),
    };
  });
  return { ...conversion, templates };
}
