// The meal plan a client reads on the old website (F-I4, T12-23): each food on its own line, and no 0 for a number nobody wrote down.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';
import { clientMeals } from '../client/src/lib/client-meals';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');

/** The page's own component, as HTML. */
async function html(plan: ReturnType<typeof clientMeals>): Promise<string> {
  const { outputFiles } = await build({
    stdin: { contents: "export { MealPlan } from './client/src/components/MealPlan';", resolveDir: root, loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', packages: 'external', alias: { '@': path.join(root, 'client/src') },
  });
  const module = { exports: {} as { MealPlan: Parameters<typeof import('react').createElement>[0] } };
  new Function('require', 'module', 'exports', outputFiles[0].text)(require, module, module.exports);
  return require('react-dom/server').renderToStaticMarkup(require('react').createElement(module.exports.MealPlan, { plan }));
}
const row = (meal_type: string, over: Record<string, unknown> = {}) => ({ id: meal_type, day_of_week: 'Daily', meal_type, description: 'Dal', calories: 300, protein: '12.5', carbs: '40', fats: '8', ...over });

test('each food is on its own line, and a number that was never listed says so', async () => {
  const page = await html(clientMeals([
    row('Breakfast', { description: 'Eggs on toast\nWhole egg — 2 eggs (100 g)\nWheat bread — 2 slices (60 g)' }),
    row('Lunch', { calories: null, protein: null, carbs: null, fats: null }), row('Dinner', { calories: 0, fats: '0' }),
  ]));
  const meal = (key: string) => page.split(`data-testid="meal-${key}"`)[1].split('data-testid="meal-')[0];
  assert.match(meal('breakfast'), /<p class="[^"]*whitespace-pre-line[^"]*">Eggs on toast\nWhole egg — 2 eggs/);
  assert.match(meal('breakfast'), /300 cal.*P: 12\.5g.*C: 40g.*F: 8g/);
  assert.match(meal('lunch'), /Calories not listed.*P: not listed.*C: not listed.*F: not listed/);
  assert.doesNotMatch(meal('lunch'), /\b0(?: cal|g)/);
  assert.match(meal('dinner'), /0 cal.*F: 0g/);                             // a real zero stays one
  assert.match(page, /Daily Totals.*?300 cal.*?25g.*?80g.*?8g/s);
});

test('the rows a client’s plan is read from: daily ones first, then those of Monday', () => {
  const meals = clientMeals([row('Lunch', { day_of_week: 'Monday', description: 'Old' }), row('Lunch'), row('Dinner', { day_of_week: 'Monday' }), row('Dinner', { day_of_week: 'Tuesday', description: 'No' })]);
  assert.deepEqual([meals.lunch.name, meals.dinner.name, meals.breakfast.name, meals.breakfast.calories], ['Dal', 'Dal', '', null]);
});
