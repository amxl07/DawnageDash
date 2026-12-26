// Test data for the shared templates' foods: the names and units of data/food-import/template-foods.csv with the values of the trial in
// docs/superpowers/plans/2026-12-25-meal-template-amounts.md. The trial values never go to a database. The ids are made up.
import fs from 'node:fs';
import path from 'node:path';
import { toCsv } from '../food-list/csv';
import { TEMPLATE_FOODS, templateFoodsFromCsv } from '../food-import/template-foods';
import { portionsFrom } from '../food-import/select';
import { foodsFromCsv, templatesFromCsv, type TemplateRow } from '../template-conversion/input';

/** Per unit: grams (or ml), kcal, protein, carbs, fat. The weight only turns them into values for 100. */
const TRIAL: Record<string, [grams: number, kcal: number, protein: number, carbs: number, fat: number]> = {
  'Whole wheat bread': [32.1, 81, 4, 13.7, 1.1], 'Egg white (raw)': [33, 17, 3.6, 0.24, 0.06], 'Whole egg (raw)': [50, 72, 6.3, 0.36, 4.8], Banana: [115, 107, 1.3, 27.4, 0.4],
  Apple: [182, 95, 0.5, 25.1, 0.3], 'White rice (raw)': [1, 3.65, 0.071, 0.8, 0.0066], 'Whole wheat flour (chapati)': [1, 3.4, 0.132, 0.72, 0.025], 'Oats (dry)': [1, 3.79, 0.132, 0.677, 0.065],
  'Chicken breast (raw)': [1, 1.2, 0.225, 0, 0.026], 'Low fat paneer': [1, 1.7, 0.21, 0.045, 0.08], 'Full fat paneer': [1, 2.96, 0.185, 0.035, 0.23], 'Plain yogurt (curd)': [1, 0.61, 0.035, 0.047, 0.033],
  'Low fat milk': [1, 0.43, 0.035, 0.051, 0.01], 'Cheese slice': [21, 62, 4, 0.3, 5], 'Whey protein powder': [30, 120, 24, 3, 1.5], 'Soy chunks (dry)': [1, 3.45, 0.52, 0.33, 0.005],
  Almonds: [1.2, 6.95, 0.254, 0.259, 0.599], Cashews: [1.5, 8.6, 0.28, 0.47, 0.68], 'Peanut butter': [1, 5.9, 0.22, 0.22, 0.51], 'Mixed vegetables (cooked)': [150, 45, 2.5, 9, 0.4],
  'Green tea': [240, 2, 0, 0, 0], 'Tea or coffee (no milk)': [240, 2, 0, 0, 0],
};

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const root = path.resolve(import.meta.dirname, '../..');

/** The food list as it is exported after the small import. */
export const trialFoodsCsv = (): string => toCsv([['id', 'name', 'serving_size', 'serving_unit', 'calories', 'protein', 'carbs', 'fats', 'verified', 'hidden', 'coach_id', 'diet_tag', 'aliases', 'portions', 'source'],
  ...templateFoodsFromCsv(fs.readFileSync(path.join(root, TEMPLATE_FOODS), 'utf8')).map((f, i) => {
    const [grams, ...values] = TRIAL[f.name];
    const portions = f.unit === 'g' || f.unit === 'ml' ? [] : portionsFrom([{ label: f.unit, grams }], f.name);
    return [uuid(100 + i), f.name, '100', f.unit === 'ml' ? 'ml' : 'g', ...values.map((v) => String((v / grams) * 100)), 'true', 'false', '', f.dietTag, '{}', JSON.stringify(portions), f.source || `label:trial-food-${i}`];
  })]);
export const trialFoods = () => foodsFromCsv(trialFoodsCsv());

/** The 27 shared templates, from the repo's own seed files. `live`: with the two snacks, the drinks and the spelling ("40 g", not "40g") of the live rows. */
export function seedTemplates({ live = false } = {}): TemplateRow[] {
  const seeds = ['insert_meal_templates.sql', 'insert_meal_templates_part2.sql'].map((f) => fs.readFileSync(path.join(root, 'sqlmigrationfiles', f), 'utf8')).join('\n');
  const rows = Array.from(seeds.matchAll(/\('([^']+)', (\d+), '([^']+)', '((?:[^']|'')*)'::text\)/g), ([, name, kcal, diet, content]) => [name, kcal, diet, content.replaceAll("''", "'")]);
  const asLive = (content: string) => {
    const { breakfast, lunch, dinner, snacks } = JSON.parse(content);
    const [mid, evening] = snacks.map(({ id: _id, ...snack }: { id: string }) => snack);
    breakfast.name += ', Green Tea (1 cup)';
    evening.name += ', Tea/Coffee (1 cup)';
    return JSON.stringify({ breakfast, mid_morning_snack: mid, lunch, evening_snack: evening, dinner }, null, 2).replace(/\((\d+)(g|ml)\)/g, '($1 $2)');
  };
  return templatesFromCsv(toCsv([['id', 'name', 'calories_target', 'diet_type', 'content', 'coach_id'], ...rows.map(([name, kcal, diet, content], i) => [uuid(i + 1), name, kcal, diet, live ? asLive(content) : content, ''])]));
}
