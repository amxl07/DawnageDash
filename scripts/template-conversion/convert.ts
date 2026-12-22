// Turns the shared text templates into foods, with the convert dialog's own functions. Nothing is guessed: a part that the dialog's
// "Confirm matches" button would not confirm becomes a question for the owner, and its meal stays as written until it is answered.
import { dayNutrients, itemNutrients, mealNutrients, roundNutrients } from '../../client/src/lib/nutrition/compute';
import { chooseFood, convertedMeal, doubtfulValues, matchingParts, partItem, setPartState, startConvert, type ConvertPart } from '../../client/src/lib/nutrition/convert';
import { itemLine } from '../../client/src/lib/nutrition/describe';
import { partWarnings } from '../../client/src/lib/nutrition/guards';
import { foodsNamed, searchWords, splitLegacyDescription, suggestFood } from '../../client/src/lib/nutrition/legacy';
import { readNumber } from '../../client/src/lib/nutrition/numbers';
import { fromTemplateContent, toTemplateContent } from '../../client/src/lib/nutrition/plan-io';
import { searchFoods } from '../../client/src/lib/nutrition/search';
import { DIET_LABELS, formatAmount } from '../../client/src/lib/nutrition/summary';
import type { ClientDiet, Food, LegacyMeal, Meal, Nutrients } from '../../client/src/lib/nutrition/types';
import { normalizeFoodName } from '../food-list/template-names';
import type { TemplateRow } from './input';

/** The owner's answers, by the text they are about (answerKey). */
export type Answers = Map<string, string>;
export const answerKey = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

export interface PartResult {
  /** As written. */
  text: string;
  /** The food it becomes ("Almonds — 10 pcs") with its calories; null while it is open. */
  food: string | null;
  kcal: number | null;
  /** The calories the written total counts for it: its own food and amount, else what the other foods leave. null when that can't be told. */
  counted: number | null;
}

export interface MealResult {
  meal: Meal;
  written: LegacyMeal;
  parts: PartResult[];
  /** null: the meal stays as written, because a part is open. */
  converted: Meal | null;
  before: Nutrients;
  /** What it will list. The same as `before` while it stays as written. */
  after: Nutrients;
  /** What the foods as written add up to, without the owner's answers; null when one of them can't be told. */
  foodsKcal: number | null;
  /** The written total doesn't fit those foods. */
  oddTotal: boolean;
}

export interface TemplateResult {
  id: string; name: string; calories: number; diet: ClientDiet;
  /** The content as exported. */
  old: string;
  /** The new content; null when no meal of it converts. */
  content: string | null;
  meals: MealResult[];
  before: Nutrients; after: Nutrients;
  /** The day's calories move by more than 2%. */
  moved: boolean;
}

export interface Question {
  text: string;
  why: string;
  uses: number;
  templates: string[];
  /** The most often one template lists it in a day. */
  mostADay: number;
  /** The calories the templates count for it today, in most of its meals; null when that can't be told. */
  today: number | null;
  /** The food of that name, when there is one. */
  food: Food | null;
  closest: Food[];
  /** Foods in the list that this text may mean, but that a written meal can't reach because of the comma in their name. */
  comma: string[];
  /** The part has everything but a second look, so "yes" is enough. */
  yesIsEnough: boolean;
  answer: string;
  /** What the answer makes of it; null while there is no answer that can be used. */
  becomes: { food: string; kcal: number } | null;
  /** Why the answer can't be used. */
  problem: string | null;
}

export interface Conversion {
  templates: TemplateResult[];
  questions: Question[];
  leftAlone: { name: string; why: string }[];
}

const MOVES = 0.02;
const ODD_KCAL = 10;
/** Two sums that differ by rounding only. */
export const sameKcal = (a: number, b: number) => Math.abs(a - b) <= ODD_KCAL;

// ---------------------------------------------------------------- answers

const LEAVE = /^(leave|leave (it )?(as )?(text|written)|as (text|written)|no|none|-+)\.?$/i;
const YES = /^(yes|y|ok|okay|correct)\.?$/i;
/** "yes, Paneer 100 g": the owner has seen what is odd about it. */
const SURE = /^yes\b[\s,.:;–—-]*/i;
const AMOUNT = /^(.*?)[\s:–—(-]*(?<![\d/.,])(\d+\/[1-9]\d*|\d[\d.,]*)\s*([a-z][^)]*)?\)?$/i;

/** What the owner's answer makes of a part: complete, or why it can't be used. null when the text is to stay as it is. */
function applyAnswer(part: ConvertPart, answer: string, foods: Food[], diet: ClientDiet): { part: ConvertPart } | { problem: string } | null {
  if (!answer.trim() || LEAVE.test(answer.trim())) return null;
  if (YES.test(answer.trim())) return partItem(part) ? { part } : { problem: `“${part.written.text}” needs a food and an amount, for example “${part.food?.name ?? 'Rice'} 100 g”.` };

  const sure = SURE.test(answer.trim());
  const said = answer.trim().replace(SURE, '');
  const named = foodsNamed(said, foods).length > 0;   // a food's own name may end in a number
  const m = named ? null : said.match(AMOUNT);
  const name = (m ? m[1] : said).trim().replace(/[,;:]$/, '');
  const food = name ? suggestFood({ name }, foods) : part.food;
  if (!food) {
    if (!name) return { problem: `Say which food “${part.written.text}” is.` };
    const closest = closestFoods(name, foods).map((f) => f.name).join(', ');
    return { problem: foodsNamed(name, foods).length > 1
      ? `More than one food in the list is called “${name}”, with different values.`
      : `No food in the list is called “${name}”.${closest ? ` Closest: ${closest}.` : ''}` };
  }
  if (m && !m[3]) return { problem: `“${said}” needs a unit, for example “${m[2]} ${food.serving_unit}”.` };
  // The answer's own amount, or the one the template already gives.
  const quantity = m ? readNumber(m[2]) : null;
  const next = chooseFood(m ? { ...part, written: { text: said, name: name || food.name, quantity, unit: m[3].trim() } } : part, food, null);
  if (!partItem(next)) return { problem: `${food.name}: ${(next.note ?? "the amount isn't clear.").replace('The text says', 'the amount is').replace(/^The/, 'the')}` };
  const offDiet = partWarnings({ text: food.name, name: food.name, quantity: null, unit: null }, food, diet, null);
  if (offDiet.length > 0) return { problem: `${food.name} can't go in a ${DIET_LABELS[diet].toLowerCase()} template (${offDiet.join(', ').toLowerCase()}).` };
  if (doubtfulValues(food) && !sure) return { problem: `${wrongNumbers(food)} Correct that food in the food list first, or name another food. If its numbers are right after all, answer “yes, ${said}”.` };
  return { part: { ...next, written: part.written } };
}

// ---------------------------------------------------------------- questions

function closestFoods(name: string, foods: Food[]): Food[] {
  const words = searchWords(name);
  const find = (text: string, limit: number) => searchFoods(foods, text, 'Non-Vegetarian', { limit }).map((m) => m.food);
  const all = find(words, 3);
  return all.length > 0 ? all : Array.from(new Set(words.split(' ').filter((w) => w.length > 2).flatMap((w) => find(w, 2))));
}

/** The comma separates foods in a written meal, so "Rice, raw" is never one part of it (T12-10). "+" and "with" do the same. */
function behindAComma(name: string, foods: Food[]): string[] {
  const wanted = normalizeFoodName(name);
  const segments = (s: string) => splitLegacyDescription(s).map((p) => normalizeFoodName(p.name));
  return foods.filter((f) => !f.hidden && [f.name, ...f.aliases].some((n) => { const s = segments(n); return s.length > 1 && s.includes(wanted); })).map((f) => f.name);
}

const computed = (f: Food) => Math.round(4 * f.protein + 4 * f.carbs + 9 * f.fats);
export const perServing = (f: Food) => `${formatAmount(f.calories)} kcal per ${formatAmount(f.serving_size)} ${f.serving_unit}`;

const wrongNumbers = (f: Food) => `The food list's numbers for ${f.name} look wrong: ${perServing(f)}, but its protein, carbs and fat add up to ${computed(f)} kcal.`;

function whyOpen(part: ConvertPart, diet: ClientDiet): string {
  const { food, note } = part;
  if (!food) return (note ?? '').startsWith('More than one') ? 'More than one food in the list has this name, with different values.' : 'No food in the list has exactly this name.';
  if (!partItem(part)) return note ?? "The amount isn't clear.";
  if (doubtfulValues(food)) return wrongNumbers(food);
  return `${partWarnings(part.written, food, diet, null).join(', ')}, and it is in a ${DIET_LABELS[diet].toLowerCase()} template.`;
}

// ---------------------------------------------------------------- the conversion

const isDiet = (v: string): v is ClientDiet => v in DIET_LABELS;

export function convertTemplates(rows: TemplateRow[], foods: Food[], answers: Answers): Conversion {
  const questions = new Map<string, Question>();
  const leftAlone: Conversion['leftAlone'] = [];
  const templates: TemplateResult[] = [];

  /** Every part of a meal, settled where the text or an answer is enough. What isn't becomes a question. */
  const settle = (part: ConvertPart, sure: boolean, row: TemplateRow, diet: ClientDiet): ConvertPart => {
    if (sure) return setPartState(part, 'confirmed');
    const key = answerKey(part.written.text);
    const answer = answers.get(key) ?? '';
    const result = applyAnswer(part, answer, foods, diet);
    const problem = result && 'problem' in result ? result.problem : null;
    const q = questions.get(key) ?? {
      text: part.written.text.trim(), why: whyOpen(part, diet), uses: 0, templates: [], mostADay: 0, today: null, food: part.food,
      closest: part.food ? [] : closestFoods(part.written.name, foods), comma: behindAComma(part.written.name, foods),
      yesIsEnough: partItem(part) !== null, answer, becomes: null, problem: null,
    };
    const item = result && 'part' in result ? partItem(result.part) : null;
    questions.set(key, { ...q, becomes: item ? { food: itemLine(item), kcal: itemNutrients(item).calories } : q.becomes, uses: q.uses + 1, templates: q.templates.includes(row.id) ? q.templates : [...q.templates, row.id], problem: q.problem ?? problem });
    return result && 'part' in result ? setPartState(result.part, 'confirmed') : part;
  };

  const convertMeal = (meal: Meal, row: TemplateRow, diet: ClientDiet): MealResult => {
    const written = meal.legacy!;
    const read = startConvert(written, foods);
    const sure = new Set(matchingParts(read, { diet, allergies: null, allergiesUnknown: false }));
    const parts = read.map((p, i) => settle(p, sure.has(i), row, diet));
    const converted = parts.length > 0 && parts.every((p) => p.state === 'confirmed') ? convertedMeal(meal, parts) : null;
    const before = roundNutrients(mealNutrients(meal));
    const after = converted ? roundNutrients(mealNutrients(converted)) : before;
    // What each part counts for in the written total. Its food as written says so. When there is none, the other foods do.
    const own = read.map((p) => { const item = partItem(p); return item ? itemNutrients(item).calories : null; });
    const others = (i: number) => own.reduce<number | null>((sum, kcal, j) => (j === i ? sum : sum === null || (kcal === null && read[j].written.quantity !== null) ? null : sum + (kcal ?? 0)), 0);
    const counted = own.map((kcal, i) => {
      const rest = others(i);
      if (kcal !== null || rest === null) return kcal;
      return before.calories - rest <= ODD_KCAL ? 0 : before.calories - rest;
    });
    return {
      meal, written, converted, before, after, foodsKcal: null, oddTotal: false,   // the last two once every meal has been read
      parts: parts.map((p, i) => {
        const item = p.state === 'confirmed' ? partItem(p) : null;
        return { text: p.written.text, food: item && itemLine(item), kcal: item && itemNutrients(item).calories, counted: counted[i] };
      }),
    };
  };

  for (const row of rows) {
    if (row.coachId) { leftAlone.push({ name: row.name, why: "a coach's own template, not a shared one" }); continue; }
    if (!isDiet(row.diet)) { leftAlone.push({ name: row.name, why: `its diet type “${row.diet}” isn't one the app knows` }); continue; }
    let plan;
    try { plan = fromTemplateContent(row.content, { dietType: row.diet, calories: row.calories }); } catch { leftAlone.push({ name: row.name, why: "its content can't be read" }); continue; }
    if (!plan.meals.some((m) => m.legacy)) { leftAlone.push({ name: row.name, why: 'it already has its foods' }); continue; }

    const { diet } = row as { diet: ClientDiet };
    const meals = plan.meals.filter((m) => m.legacy).map((m) => convertMeal(m, row, diet));
    const next = plan.meals.map((m) => meals.find((r) => r.meal === m)?.converted ?? m);
    const [before, after] = [dayNutrients(plan.meals), dayNutrients(next)].map(roundNutrients);
    templates.push({
      id: row.id, name: row.name, calories: row.calories, diet, old: row.content,
      // Calories and diet type are the row's own: they decide which clients see the template.
      content: meals.some((m) => m.converted) ? toTemplateContent({ dietType: diet, targets: { ...plan.targets, calories: row.calories }, meals: next }) : null,
      meals, before, after, moved: Math.abs(after.calories - before.calories) > MOVES * before.calories,
    });
  }

  const allMeals = templates.flatMap((t) => t.meals);
  for (const [key, q] of Array.from(questions.entries())) {
    const uses = (meals: MealResult[]) => meals.flatMap((m) => m.parts).filter((p) => answerKey(p.text) === key);
    const counts = uses(allMeals).map((p) => p.counted).filter((n): n is number => n !== null);
    const like = (n: number) => counts.filter((other) => sameKcal(n, other)).length;
    questions.set(key, {
      ...q,
      becomes: q.problem ? null : q.becomes,
      mostADay: Math.max(...templates.map((t) => uses(t.meals).length)),
      today: counts.length === 0 ? null : counts.reduce((best, n) => (like(n) > like(best) ? n : best)),
    });
  }
  for (const m of allMeals) {
    // One meal can't say what a food without numbers counts for (its total may be the odd one), so that comes from all of them.
    const counted = m.parts.map((p) => { const q = questions.get(answerKey(p.text)); return q ? q.today : p.counted; });
    if (counted.length === 0 || counted.includes(null)) continue;
    m.foodsKcal = Math.round((counted as number[]).reduce((sum, n) => sum + n, 0));
    m.oddTotal = !sameKcal(m.foodsKcal, m.before.calories);
  }
  return { templates, questions: Array.from(questions.values()).sort((a, b) => b.uses - a.uses || a.text.localeCompare(b.text)), leftAlone };
}
