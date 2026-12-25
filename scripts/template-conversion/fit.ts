// Changes as few amounts as it can, so that a day adds up to its calories. The foods, the meals and their order stay as they are.
// Pure, but for readFitRules, which reads the two files of rules.
import fs from 'node:fs';
import { dayNutrients, roundNutrients } from '../../client/src/lib/nutrition/compute';
import { formatAmount, formatKcal } from '../../client/src/lib/nutrition/summary';
import type { ClientDiet, Food, Meal, MealKey, Nutrients } from '../../client/src/lib/nutrition/types';
import { itemFromFood, unitOptions } from '../../client/src/lib/nutrition/units';
import { TEMPLATE_FOODS, templateFoodsFromCsv } from '../food-import/template-foods';

export interface AmountRule { step: number; min: number; max: number; fixed?: boolean }
export interface FitTarget { calories: number; protein: number; minFatShare: number }   // 0.18 at 1200, else 0.20
export interface AmountChange { key: MealKey; food: string; unit: string; from: number; to: number }
export type FitResult =
  | { ok: true; meals: Meal[]; changes: AmountChange[]; totals: Nutrients }
  | { ok: false; closest: Meal[]; totals: Nutrients; broken: string[] };

const MOST_CHANGES = 6;
const MAX_FAT_SHARE = 0.3;
export const minFatShare = (calories: number) => (calories <= 1200 ? 0.18 : 0.2);

// ---------------------------------------------------------------- the rules of a day

const kcalRange = (t: FitTarget) => [t.calories * 0.98, t.calories * 1.02] as const;
const proteinRange = (t: FitTarget) => [t.protein * 0.97, t.protein * 1.2] as const;
/** From the numbers the app shows, so whoever checks a sheet gets the same. */
export const fatShare = (n: Nutrients) => (n.calories > 0 ? (n.fats * 9) / n.calories : 0);
const percent = (share: number) => `${Math.round(share * 100)}%`;
/** How far outside the range, as a part of the nearest end; 0 inside it. The 1e-9 is for sums like 2000 * 1.02. */
const outside = (value: number, [low, high]: readonly [number, number]) => (value < low - 1e-9 ? (low - value) / low : value > high + 1e-9 ? (value - high) / high : 0);

/** What is wrong with a day's totals (as rounded for the app), and by how much in all. */
export function dayRules(totals: Nutrients, target: FitTarget): { broken: string[]; off: number } {
  const [kcal, protein, fat] = [kcalRange(target), proteinRange(target), [target.minFatShare, MAX_FAT_SHARE] as const];
  const share = fatShare(totals);
  const checks: [number, string][] = [
    [outside(totals.calories, kcal), `${formatKcal(totals.calories)} kcal, and it should be ${formatKcal(Math.ceil(kcal[0]))} to ${formatKcal(Math.floor(kcal[1]))}`],
    [outside(totals.protein, protein), `${formatAmount(totals.protein)} g of protein, and it should be ${formatAmount(Math.ceil(protein[0] * 10) / 10)} to ${formatAmount(Math.floor(protein[1] * 10) / 10)} g`],
    [outside(share, fat), `${percent(share)} of the calories from fat, and it should be ${percent(fat[0])} to ${percent(fat[1])}`],
  ];
  return { broken: checks.filter(([off]) => off > 0).map(([, words]) => words), off: checks.reduce((sum, [off]) => sum + off, 0) };
}

// ---------------------------------------------------------------- one day

interface Slot {
  meal: number; item: number;
  today: number;
  /** Today's amount, or that of the level below when that is more. */
  start: number;
  /** Every other amount it may get, from low to high. A raised one may also stay at `start`. */
  choices: number[];
  /** For 1 unit. */
  per: { calories: number; protein: number; fats: number };
}
const PARTS = ['calories', 'protein', 'fats'] as const;

const withAmounts = (meals: Meal[], slots: Slot[], amounts: number[]): Meal[] => {
  const out = meals.map((m) => ({ ...m, items: [...m.items] }));
  slots.forEach((s, i) => { out[s.meal].items[s.item] = { ...out[s.meal].items[s.item], quantity: amounts[i] }; });
  return out;
};
const totalsOf = (meals: Meal[]) => roundNutrients(dayNutrients(meals));

function slotsOf(meals: Meal[], rules: Map<string, AmountRule>, atLeast: Map<string, number>): Slot[] {
  return meals.flatMap((m, meal) => m.items.map((x, item): Slot => {
    const rule = rules.get(x.food_id);
    if (!rule) throw new Error(`There is no rule for ${x.food_name} in fit-rules.json.`);
    const start = Math.max(x.quantity, atLeast.get(`${m.key}|${x.food_id}`) ?? 0);
    const lowest = Math.max(rule.min, atLeast.get(`${m.key}|${x.food_id}`) ?? 0);
    const choices: number[] = [];
    if (!rule.fixed) for (let n = Math.ceil(lowest / rule.step); n * rule.step <= rule.max; n += 1) if (n * rule.step !== x.quantity) choices.push(n * rule.step);
    if (start !== x.quantity && !choices.includes(start)) choices.unshift(start);
    const one = dayNutrients([{ ...m, items: [{ ...x, quantity: 1 }] }]);
    return { meal, item, today: x.quantity, start, choices, per: { calories: one.calories, protein: one.protein, fats: one.fats } };
  }));
}

/** Every way to choose `n` of `from`, in order. */
function* choose(from: number[], n: number, first = 0): Generator<number[]> {
  if (n === 0) { yield []; return; }
  for (let i = first; i <= from.length - n; i += 1) for (const rest of choose(from, n - 1, i + 1)) yield [from[i], ...rest];
}

/** `atLeast`: the amounts of the level below, by `${mealKey}|${food_id}`. */
export function fitDay(meals: Meal[], target: FitTarget, rules: Map<string, AmountRule>, atLeast: Map<string, number>): FitResult {
  const slots = slotsOf(meals, rules, atLeast);
  const start = slots.map((s) => s.start);
  const raised = slots.flatMap((s, i) => (s.start !== s.today ? [i] : []));
  const free = slots.flatMap((s, i) => (s.start === s.today && s.choices.length > 0 ? [i] : []));

  // Ranges a sum has to end in, a little wider than the rules: the totals are rounded before they are checked.
  const kcal = kcalRange(target);
  const ranges = { calories: [kcal[0] - 1, kcal[1] + 1], protein: [proteinRange(target)[0] - 0.1, proteinRange(target)[1] + 0.1], fats: [(target.minFatShare * (kcal[0] - 1)) / 9 - 0.1, (MAX_FAT_SHARE * (kcal[1] + 1)) / 9 + 0.1] };

  let best: { amounts: number[]; change: number; away: number } | null = null;
  /** Every amount for the foods `chosen`. A branch ends as soon as the foods still to come can't bring the sum into its range. */
  const search = (chosen: number[]) => {
    const amounts = [...start];
    const chosenSet = new Set(chosen);
    const others = PARTS.map((part) => slots.reduce((sum, s, i) => (chosenSet.has(i) ? sum : sum + s.per[part] * s.start), 0));
    const toCome = [...chosen, -1].map((_, depth) => PARTS.map((part) => chosen.slice(depth).reduce(([low, high], i) => {
      const { choices, per } = slots[i];
      return [low + per[part] * choices[0], high + per[part] * choices[choices.length - 1]];
    }, [0, 0])));
    const step = (depth: number, sums: number[], change: number) => {
      if (best && change > best.change + 1e-9) return;
      if (PARTS.some((part, p) => sums[p] + toCome[depth][p][0] > ranges[part][1] || sums[p] + toCome[depth][p][1] < ranges[part][0])) return;
      if (depth === chosen.length) {
        const totals = totalsOf(withAmounts(meals, slots, amounts));
        if (dayRules(totals, target).broken.length > 0) return;
        const away = Math.abs(totals.calories - target.calories);
        if (!best || change < best.change - 1e-9 || away < best.away) best = { amounts: [...amounts], change, away };
        return;
      }
      const s = slots[chosen[depth]];
      for (const amount of s.choices) {
        amounts[chosen[depth]] = amount;
        step(depth + 1, sums.map((sum, p) => sum + s.per[PARTS[p]] * amount), change + Math.abs(amount - s.today) / s.today);
      }
    };
    step(0, others, 0);
  };
  for (let more = 0; !best && more <= free.length && (more === 0 || raised.length + more <= MOST_CHANGES); more += 1) {
    for (const extra of choose(free, more)) search([...raised, ...extra].sort((a, b) => a - b));
  }

  const found = best as { amounts: number[] } | null;   // set inside `search`, which TypeScript can't follow
  if (found) {
    const fitted = withAmounts(meals, slots, found.amounts);
    const changes = slots.flatMap((s, i): AmountChange[] => {
      const x = meals[s.meal].items[s.item];
      return found.amounts[i] === s.today ? [] : [{ key: meals[s.meal].key, food: x.food_name, unit: x.unit, from: s.today, to: found.amounts[i] }];
    });
    return { ok: true, meals: fitted, changes, totals: totalsOf(fitted) };
  }

  // The closest day, for the report: one amount at a time, always the change that helps most.
  let closest = start;
  let off = dayRules(totalsOf(withAmounts(meals, slots, closest)), target).off;
  for (let better = true; better;) {
    better = false;
    const from = closest;
    for (const [i, s] of slots.entries()) for (const amount of [s.start, ...s.choices]) {
      const next = from.map((a, j) => (j === i ? amount : a));
      const nextOff = dayRules(totalsOf(withAmounts(meals, slots, next)), target).off;
      if (nextOff < off - 1e-9) { closest = next; off = nextOff; better = true; }
    }
  }
  const result = withAmounts(meals, slots, closest);
  const totals = totalsOf(result);
  const { broken } = dayRules(totals, target);
  return { ok: false, closest: result, totals, broken: broken.length > 0 ? broken : [`No day passes with ${MOST_CHANGES} changes or fewer`] };
}

/** What each food has in each meal, for the level above. */
export const amountsOf = (meals: Meal[]): Map<string, number> => new Map(meals.flatMap((m) => m.items.map((i) => [`${m.key}|${i.food_id}`, i.quantity] as const)));

/** One diet, lowest calories first; each result is the next level's `atLeast`. */
export function fitDiet(days: { calories: number; meals: Meal[] }[], protein: Map<number, number>, rules: Map<string, AmountRule>): FitResult[] {
  let atLeast = new Map<string, number>();
  return days.map(({ calories, meals }) => {
    const grams = protein.get(calories);
    if (grams === undefined) throw new Error(`There is no protein target for ${formatKcal(calories)} kcal in fit-rules.json.`);
    const result = fitDay(meals, { calories, protein: grams, minFatShare: minFatShare(calories) }, rules, atLeast);
    atLeast = amountsOf(result.ok ? result.meals : result.closest);
    return result;
  });
}

// ---------------------------------------------------------------- the rules file

export const FIT_RULES = 'data/meal-templates/fit-rules.json';
export type UnitRule = AmountRule & { unit: string };
export interface FitRules { rules: Map<string, UnitRule>; protein: Map<ClientDiet, Map<number, number>> }

/** The rules by food id. The file has the names of template-foods.csv, which says the source each of them has in the food list. */
export function readFitRules(foods: Food[]): FitRules {
  const file = JSON.parse(fs.readFileSync(FIT_RULES, 'utf8')) as { protein: Record<ClientDiet, Record<string, number>>; foods: Record<string, UnitRule> };
  const list = templateFoodsFromCsv(fs.readFileSync(TEMPLATE_FOODS, 'utf8'));
  const rules = Object.entries(file.foods).map(([name, rule]) => {
    const source = list.find((f) => f.name === name)?.source;
    const food = foods.find((f) => (source ? f.source === source : f.name === name));
    if (!food) throw new Error(`${name} is not in the food list. Run the small import (template-foods.ts) first, and export the foods again.`);
    return [food.id, rule] as const;
  });
  return { rules: new Map(rules), protein: new Map(Object.entries(file.protein).map(([diet, levels]) => [diet as ClientDiet, new Map(Object.entries(levels).map(([kcal, grams]) => [Number(kcal), grams]))])) };
}

/** A food with one fixed amount is counted in its rule's unit: "Banana (100g)" is 1 medium banana. Any other unit is an error, so nothing is guessed. */
export function inRuleUnits(meals: Meal[], rules: Map<string, UnitRule>, foods: Food[]): Meal[] {
  return meals.map((m) => ({ ...m, items: m.items.map((x) => {
    const rule = rules.get(x.food_id);
    if (!rule || x.unit === rule.unit) return x;
    const food = foods.find((f) => f.id === x.food_id);
    const unit = food && unitOptions(food).find((u) => u.id === rule.unit);
    if (!rule.fixed || !unit) throw new Error(`${x.food_name} is counted in ${x.unit} in the template, and in ${rule.unit} in fit-rules.json.`);
    return itemFromFood(food, unit, rule.min);
  }) }));
}
