// Fitting the amounts of the shared templates to their calories (docs/superpowers/plans/2026-12-25-meal-template-amounts.md, Task 3).
// With the trial values, which are test data only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { dayNutrients, roundNutrients } from '../client/src/lib/nutrition/compute';
import type { ClientDiet, Meal } from '../client/src/lib/nutrition/types';
import { seedTemplates, trialFoods } from './fixtures/template-foods';
import { convertTemplates } from './template-conversion/convert';
import { fitDay, fitDiet, inRuleUnits, readFitRules, type FitResult, type FitTarget } from './template-conversion/fit';
import { readAnswers } from './template-conversion/read-review';

const FOODS = trialFoods();
const { rules, protein } = readFitRules(FOODS);
const idOf = (name: string) => FOODS.find((f) => f.name === name)!.id;
const LEVELS = [1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800];
const DIETS: ClientDiet[] = ['Vegetarian', 'Eggetarian', 'Non-Vegetarian'];

const converted = convertTemplates(seedTemplates(), FOODS, readAnswers(readFileSync(join(import.meta.dirname, '../data/meal-templates/answers.md'), 'utf8')));
const daysOf = (diet: ClientDiet) => converted.templates.filter((t) => t.diet === diet).sort((a, b) => a.calories - b.calories)
  .map((t) => ({ calories: t.calories, meals: inRuleUnits(t.meals.map((m) => m.converted!), rules, FOODS) }));
const fitted = new Map(DIETS.map((diet) => [diet, fitDiet(daysOf(diet), protein.get(diet)!, rules)]));
const day = (diet: ClientDiet, calories: number) => { const r = fitted.get(diet)![LEVELS.indexOf(calories)]; assert.ok(r.ok, `${diet} ${calories}`); return r; };
const mealsOf = (r: FitResult) => (r.ok ? r.meals : r.closest);
const amounts = (meals: Meal[]) => new Map(meals.flatMap((m) => m.items.map((i) => [`${m.key}|${i.food_id}`, i.quantity] as const)));
const item = (key: Meal['key'], name: string, quantity: number): Meal => {
  const food = FOODS.find((f) => f.name === name)!;
  const [portion] = food.portions;
  return { key, title: '', items: [{ food_id: food.id, food_name: name, quantity, unit: portion?.label ?? food.serving_unit, unit_base_amount: portion?.base_amount ?? 1,
    base: { serving_size: food.serving_size, serving_unit: food.serving_unit, calories: food.calories, protein: food.protein, carbs: food.carbs, fats: food.fats } }] };
};

// ---------------------------------------------------------------- the 27 days
test('the trial days all pass', () => {
  for (const diet of DIETS) {
    assert.deepEqual(daysOf(diet).map((d) => d.calories), LEVELS);
    fitted.get(diet)!.forEach((r, i) => {
      const [kcal, name] = [LEVELS[i], `${diet} ${LEVELS[i]}`];
      assert.ok(r.ok, `${name}: ${r.ok ? '' : r.broken.join('; ')}`);
      assert.ok(r.changes.length <= 3, `${name}: ${r.changes.length} changes`);
      // The rules, worked out here once more from the meals themselves.
      const total = roundNutrients(dayNutrients(r.meals));
      assert.deepEqual(r.totals, total);
      const grams = protein.get(diet)!.get(kcal)!;
      const fat = (total.fats * 9) / total.calories;
      assert.ok(Math.abs(total.calories - kcal) <= kcal * 0.02, `${name}: ${total.calories} kcal`);
      assert.ok(total.protein >= grams * 0.97 && total.protein <= grams * 1.2, `${name}: ${total.protein} g protein for ${grams}`);
      assert.ok(fat >= (kcal === 1200 ? 0.18 : 0.2) && fat <= 0.3, `${name}: fat ${fat}`);
      const before = amounts(daysOf(diet)[i].meals);
      for (const m of r.meals) for (const x of m.items) {
        const rule = rules.get(x.food_id)!;
        if (x.quantity === before.get(`${m.key}|${x.food_id}`)) continue;
        assert.ok(!rule.fixed && x.quantity % rule.step === 0 && x.quantity >= rule.min && x.quantity <= rule.max, `${name}: ${x.food_name} ${x.quantity}`);
      }
      assert.deepEqual(r.changes.map((c) => [c.key, c.food, c.from, c.to]), r.meals.flatMap((m) => m.items.filter((x) => x.quantity !== before.get(`${m.key}|${x.food_id}`))
        .map((x) => [m.key, x.food_name, before.get(`${m.key}|${x.food_id}`), x.quantity])), `${name}: every change is listed`);
    });
  }
});

test('Non-Vegetarian 1800 cuts the breakfast bread from 4 slices to 2', () => {
  const { changes, totals } = day('Non-Vegetarian', 1800);
  assert.deepEqual(changes, [{ key: 'breakfast', food: 'Whole wheat bread', unit: 'slice', from: 4, to: 2 }]);
  assert.ok(Math.abs(totals.calories - 1804) <= 5, `${totals.calories}`);
});

test('Non-Vegetarian 2400 needs no change', () => {
  assert.deepEqual(day('Non-Vegetarian', 2400).changes, []);
});

test('a higher level never has less', () => {
  for (const diet of DIETS) fitted.get(diet)!.slice(1).forEach((r, i) => {
    const lower = amounts(mealsOf(fitted.get(diet)![i]));
    for (const [key, amount] of amounts(mealsOf(r))) if (lower.has(key)) assert.ok(amount >= lower.get(key)!, `${diet} ${LEVELS[i + 1]}: ${key} ${amount} is less than ${lower.get(key)}`);
  });
});

test('nothing is added, removed or moved', () => {
  const shape = (meals: Meal[]) => meals.map((m) => [m.key, m.items.map((i) => [i.food_id, i.unit, i.unit_base_amount, i.base])]);
  for (const diet of DIETS) fitted.get(diet)!.forEach((r, i) => assert.deepEqual(shape(mealsOf(r)), shape(daysOf(diet)[i].meals), `${diet} ${LEVELS[i]}`));
});

test('"Banana (100g)" is 1 medium banana, and nothing else is counted in another unit', () => {
  const [day] = daysOf('Vegetarian');
  const [banana] = day.meals[1].items;
  assert.deepEqual([banana.quantity, banana.unit, Math.round(dayNutrients([day.meals[1]]).calories)], [1, 'medium', 107]);
  const cup = item('evening_snack', 'Low fat milk', 1);
  cup.items[0] = { ...cup.items[0], unit: 'cup', unit_base_amount: 240 };
  assert.throws(() => inRuleUnits([cup], rules, FOODS), /Low fat milk.*cup.*ml/);
});

// ---------------------------------------------------------------- one day by itself
const TARGET: FitTarget = { calories: 2000, protein: 100, minFatShare: 0.2 };

test('a day that cannot be reached says so', () => {
  const r = fitDay([item('breakfast', 'Apple', 1)], TARGET, rules, new Map());
  assert.ok(!r.ok);
  assert.equal(r.closest[0].items[0].quantity, 1, 'a fixed food stays');
  assert.deepEqual(r.totals, { calories: 95, protein: 0.5, carbs: 25.1, fats: 0.3 });
  assert.equal(r.broken.length, 3);
  assert.match(r.broken.join('\n'), /95 kcal.*1,960 to 2,040[\s\S]*0\.5 g of protein.*97 to 120[\s\S]*3% of the calories from fat.*20% to 30%/);
});

test('a day that cannot be reached gives the closest one it can', () => {
  const r = fitDay([item('lunch', 'White rice (raw)', 40)], TARGET, rules, new Map());
  assert.ok(!r.ok);
  assert.equal(r.closest[0].items[0].quantity, 120, 'the most rice there may be');
});

test('a full day that cannot be reached is found out quickly', () => {
  const start = Date.now();
  const meals = daysOf('Non-Vegetarian').at(-1)!.meals;
  assert.equal(fitDay(meals, { calories: 2800, protein: 260, minFatShare: 0.2 }, rules, new Map()).ok, false);
  assert.equal(fitDay(meals, { calories: 1000, protein: 90, minFatShare: 0.2 }, rules, new Map()).ok, false);
  assert.ok(Date.now() - start < 20_000, `${Date.now() - start} ms`);
});

test('an amount below the level under it goes up to it, and that is a change', () => {
  // 1 slice, 81 kcal, is enough by itself; the level below has 2.
  const bread = [item('breakfast', 'Whole wheat bread', 1), item('lunch', 'Chicken breast (raw)', 100)];
  const target: FitTarget = { calories: 282, protein: 30.5, minFatShare: 0.1 };
  const r = fitDay(bread, target, rules, new Map([[`breakfast|${idOf('Whole wheat bread')}`, 2]]));
  assert.ok(r.ok, r.ok ? '' : r.broken.join());
  assert.deepEqual(r.changes, [{ key: 'breakfast', food: 'Whole wheat bread', unit: 'slice', from: 1, to: 2 }]);
});

test('an amount that is not on a step stays while nothing has to change', () => {
  const r = fitDay([item('breakfast', 'Oats (dry)', 65)], { calories: 246, protein: 8.6, minFatShare: 0.1 }, rules, new Map());
  assert.ok(r.ok);
  assert.deepEqual([r.changes, r.meals[0].items[0].quantity], [[], 65]);
});

test('a food without a rule is an error, not left out', () => {
  const [meal] = [item('lunch', 'White rice (raw)', 40)];
  meal.items[0] = { ...meal.items[0], food_id: 'other', food_name: 'Dal' };
  assert.throws(() => fitDay([meal], TARGET, rules, new Map()), /Dal/);
});
