// Turns the shared text templates into foods, with the convert dialog's own functions. Nothing is guessed: a part that the dialog's
// "Confirm matches" button would not confirm becomes a question for the owner, and its meal stays as written until it is answered.
import { dayNutrients, itemNutrients, mealNutrients, roundNutrients } from '../../client/src/lib/nutrition/compute';
import { convertedMeal, matchingParts, partItem, setPartState, startConvert, type ConvertPart } from '../../client/src/lib/nutrition/convert';
import { doubtfulValues } from '../../client/src/lib/nutrition/food-checks';
import { itemLine } from '../../client/src/lib/nutrition/describe';
import { partWarnings } from '../../client/src/lib/nutrition/guards';
import { splitLegacyDescription } from '../../client/src/lib/nutrition/legacy';
import { fromTemplateContent, toTemplateContent } from '../../client/src/lib/nutrition/plan-io';
import { DIET_LABELS } from '../../client/src/lib/nutrition/summary';
import type { ClientDiet, Food, LegacyMeal, Meal, Nutrients } from '../../client/src/lib/nutrition/types';
import { normalizeFoodName } from '../food-list/template-names';
import { applyAnswer, closestFoods, exampleAmount, wrongNumbers } from './answer';
import type { TemplateRow } from './input';

/** The owner's answers, by the text they are about (answerKey). */
export type Answers = Map<string, string>;
/** The same for "Baker's rice" and what a phone makes of it, and for "80 g" and "80g". */
export const answerKey = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/(\d)(?=[a-z])/g, '$1 ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

export interface PartResult {
  /** As written. */
  text: string;
  /** The food it becomes ("Almonds — 10 pcs") with its calories; null while it is open. */
  food: string | null;
  kcal: number | null;
  /** The calories the written total counts for it: those of its food when that is sure, else what the other foods leave. null when that can't be told. */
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
  /** Each day it is in: how many times, and the calories of that day as written. */
  days: { uses: number; kcal: number }[];
  /** The calories the templates count for it today, in most of its meals; null when that can't be told. */
  today: number | null;
  /** Answers that can be given as they stand, with what they make of the text. */
  options: { answer: string; food: string; kcal: number; /** Its amount is only an example. */ example: boolean }[];
  /** Foods the text may mean as well, but whose numbers look wrong. */
  wrong: Food[];
  /** Foods in the list that this text may mean, but that a written meal can't reach because of the comma in their name. */
  comma: string[];
  /** The food the text names, when its numbers in the food list look wrong. */
  looksWrong: Food | null;
  /** The unit in the text, and whether the text has an amount at all. */
  unit: string | null; noAmount: boolean;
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

/** Why a template is left alone when it was converted before. */
export const HAS_FOODS = 'it already has its foods';

/** A day that differs by more than 2% is marked, so the owner looks at it. */
export const moves = (before: number, after: number) => Math.abs(after - before) > 0.02 * before;
const ODD_KCAL = 10;
/** Two sums that differ by rounding only. */
export const sameKcal = (a: number, b: number) => Math.abs(a - b) <= ODD_KCAL;

// ---------------------------------------------------------------- questions

/** The comma separates foods in a written meal, so "Rice, raw" is never one part of it (T12-10). "+" and "with" do the same. */
function behindAComma(name: string, foods: Food[]): string[] {
  const wanted = normalizeFoodName(name);
  const segments = (s: string) => splitLegacyDescription(s).map((p) => normalizeFoodName(p.name));
  return foods.filter((f) => !f.hidden && [f.name, ...f.aliases].some((n) => { const s = segments(n); return s.length > 1 && s.includes(wanted); })).map((f) => f.name);
}

function whyOpen(part: ConvertPart, diet: ClientDiet): string {
  const { food, note } = part;
  if (!food) return (note ?? '').startsWith('More than one') ? 'More than one food in the list has this name, with different values.' : 'No food in the list has exactly this name.';
  if (!partItem(part)) return note ?? "The amount isn't clear.";
  if (doubtfulValues(food)) return `The food list's numbers for ${food.name} look wrong: ${wrongNumbers(food)}. One of the two isn't right.`;
  return `${partWarnings(part.written, food, diet, null).join(', ')}, and it is in a ${DIET_LABELS[diet].toLowerCase()} template.`;
}

/** What the owner can answer. Each is tried first, so a suggestion never comes back as a problem. */
function suggest(part: ConvertPart, diets: ClientDiet[], foods: Food[]): Pick<Question, 'options' | 'wrong'> {
  const tried = (answer: string, example: boolean): Question['options'] => {
    const results = diets.map((diet) => applyAnswer(part, answer, foods, diet));
    const first = results[0];
    if (!first || !('part' in first) || results.some((x) => !x || 'problem' in x)) return [];
    const item = partItem(first.part)!;
    return [{ answer, food: itemLine(item), kcal: itemNutrients(item).calories, example }];
  };
  const { food } = part;
  if (food && !partItem(part)) return { options: tried(exampleAmount(food), true), wrong: [] };
  // For a food that is known but looks wrong, the last word says what it is: the other kinds of paneer.
  const closest = closestFoods(food ? food.name.split(' ').at(-1)! : part.written.name, foods).filter((f) => f.id !== food?.id);
  const usable = closest.filter((f) => !doubtfulValues(f)).flatMap((f) => { const asWritten = tried(f.name, false); return asWritten.length > 0 ? asWritten : tried(`${f.name} ${exampleAmount(f)}`, true); });
  // First a food that takes the amount in the text. Then, for a cup or a glass, one that is poured.
  const rank = (o: Question['options'][number]) => (!o.example ? 0 : /^(cup|glass)/i.test(part.written.unit ?? '') && o.answer.endsWith(' ml') ? 1 : 2);
  usable.sort((a, b) => rank(a) - rank(b));
  return { options: [...(food ? tried('yes', false) : []), ...usable.slice(0, 3)], wrong: closest.filter(doubtfulValues).slice(0, 3) };
}

// ---------------------------------------------------------------- the conversion

const isDiet = (v: string): v is ClientDiet => v in DIET_LABELS;

export function convertTemplates(rows: TemplateRow[], foods: Food[], answers: Answers): Conversion {
  const questions = new Map<string, Question>();
  const asked = new Map<string, { part: ConvertPart; diets: Set<ClientDiet> }>();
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
      text: part.written.text.trim(), why: whyOpen(part, diet), uses: 0, templates: [], days: [], today: null,
      options: [], wrong: [], comma: behindAComma(part.written.name, foods),
      looksWrong: part.food && doubtfulValues(part.food) ? part.food : null, unit: part.written.unit, noAmount: part.written.quantity === null, answer, becomes: null, problem: null,
    };
    const item = result && 'part' in result ? partItem(result.part) : null;
    asked.set(key, { part: asked.get(key)?.part ?? part, diets: (asked.get(key)?.diets ?? new Set()).add(diet) });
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
    // What each part counts for in the written total. A food that is sure says so itself. For any other, the rest of the meal does.
    const own = read.map((p) => { const item = partItem(p); return item ? itemNutrients(item).calories : null; });
    const others = (i: number) => own.reduce<number | null>((sum, kcal, j) => (j === i ? sum : sum === null || (kcal === null && read[j].written.quantity !== null) ? null : sum + (kcal ?? 0)), 0);
    const counted = own.map((kcal, i) => {
      const rest = others(i);
      if (sure.has(i) || rest === null) return kcal;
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
    if (!plan.meals.some((m) => m.legacy)) { leftAlone.push({ name: row.name, why: HAS_FOODS }); continue; }

    const { diet } = row as { diet: ClientDiet };
    const meals = plan.meals.filter((m) => m.legacy).map((m) => convertMeal(m, row, diet));
    const next = plan.meals.map((m) => meals.find((r) => r.meal === m)?.converted ?? m);
    const [before, after] = [dayNutrients(plan.meals), dayNutrients(next)].map(roundNutrients);
    templates.push({
      id: row.id, name: row.name, calories: row.calories, diet, old: row.content,
      // Calories and diet type are the row's own: they decide which clients see the template.
      content: meals.some((m) => m.converted) ? toTemplateContent({ dietType: diet, targets: { ...plan.targets, calories: row.calories }, meals: next }) : null,
      meals, before, after, moved: moves(before.calories, after.calories),
    });
  }

  const allMeals = templates.flatMap((t) => t.meals);
  for (const [key, q] of Array.from(questions.entries())) {
    const { part, diets } = asked.get(key)!;
    const uses = (meals: MealResult[]) => meals.flatMap((m) => m.parts).filter((p) => answerKey(p.text) === key);
    const counts = uses(allMeals).map((p) => p.counted).filter((n): n is number => n !== null);
    // What most of them agree on. The rest is rounding, or a written total that is wrong.
    const like = (n: number) => counts.filter((other) => sameKcal(n, other)).length + counts.filter((other) => Math.round(n) === Math.round(other)).length / 1000;
    questions.set(key, {
      ...q,
      becomes: q.problem ? null : q.becomes,
      ...suggest(part, Array.from(diets), foods),
      days: templates.map((t) => ({ uses: uses(t.meals).length, kcal: t.before.calories })).filter((d) => d.uses > 0),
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
