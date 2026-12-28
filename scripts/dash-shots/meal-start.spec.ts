/**
 * Drives the ways into and out of the meal plan builder against the fake Supabase (Task 11b): starting a plan, starting over,
 * converting written meals, and leaving with unpublished changes. meal-builder.spec.ts covers the editor itself.
 */
import { expect, test, type Page } from '@playwright/test';
import { toPointer, toSaveMeals } from '../../client/src/lib/nutrition/plan-io';
import type { Food, MealPlanDraft } from '../../client/src/lib/nutrition/types';
import { itemFromFood, unitOptions } from '../../client/src/lib/nutrition/units';
import { foods } from '../fixtures/meal-plan-asha';
import { FAKE_SUPABASE } from './fake-supabase';
import { ASHA_ID, ITEM_PLAN, PRIYA_ID, SANA_ID, type Row } from './fixtures';
import { NO_PLAN_ID, RPC, addField, addFood, amount, coachPage, day, draftWrites, holdPageCode, meal, open, planMenu, publishAnyway, row, startBlank, status, storedDraft } from './meal-page';

const coach = coachPage();
const openItemPlan = (page: Page) => open(page, PRIYA_ID, '124 kcal under');
const templates = (page: Page) => page.getByRole('list', { name: 'Templates' }).getByRole('listitem');
const patchUser = (id: string, patch: Row) => { coach.tables.users = coach.tables.users.map((u) => (u.id === id ? { ...u, ...patch } : u)); };
const patchMeal = (id: string, type: string, patch: Row) => {
  coach.tables.meal_plans = coach.tables.meal_plans.map((r) => (r.user_id === id && r.meal_type === type ? { ...r, ...patch } : r));
};
const answers = (id: string, value: object) => {
  coach.tables.onboarding_questionnaire = coach.tables.onboarding_questionnaire.map((r) => (r.user_id === id ? { ...r, answers: JSON.stringify(value) } : r));
};
const UNPUBLISHED = 'Unpublished changes · kept on this device';
const payload = (id: string, plan: MealPlanDraft) => ({
  table: 'rpc/save_meal_plan', method: 'POST', body: JSON.parse(JSON.stringify({ p_client: id, p_pointer: JSON.parse(toPointer(plan)), p_meals: toSaveMeals(plan) })),
});
const item = (f: Food, unit: string, quantity: number) => itemFromFood(f, unitOptions(f).find((u) => u.id === unit)!, quantity);

/** Holds the next publish until the test lets it go. */
async function holdPublish(page: Page, answer: 'saves' | 'fails' = 'saves') {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await (answer === 'saves' ? route.fallback() : route.abort('failed')); }, { times: 1 });
  return () => release();
}

// ------------------------------------------------------------------------------------------- starting a plan

test('start from a template: nothing is published, and the plan takes the template’s targets when the client has none', async ({ page }) => {
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await expect(page.getByText('Fewest calories first.')).toBeVisible();
  await expect(templates(page)).toHaveCount(6);
  await expect(templates(page).first()).toContainText('Option 1: ~1200 Kcals');
  await expect(templates(page).first()).toContainText('1,200 kcal');
  await page.getByRole('button', { name: 'Show all 21 templates' }).click();
  await expect(templates(page)).toHaveCount(21);
  await page.getByRole('combobox', { name: 'Diet type of the templates' }).click();
  await page.getByRole('option', { name: 'Eggetarian' }).click();
  await expect(templates(page)).toHaveCount(7);
  await expect(page.getByRole('button', { name: /Show all/ })).toHaveCount(0);
  await expect(templates(page).filter({ hasText: 'Yours' })).toHaveText([/Riya lean 1600/]);
  await expect(templates(page).filter({ hasText: 'Shared' })).toHaveCount(6);
  expect(await draftWrites(page)).toEqual([]);

  await page.getByRole('button', { name: 'Use Riya lean 1600' }).click();
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  await expect(day(page)).toContainText('1,600 / 1,600');
  await expect(page.getByRole('combobox', { name: 'Diet type' })).toHaveText('Eggetarian');
  await expect(page.getByRole('heading', { name: 'Meal plan', exact: true })).toBeFocused();
  await expect(status(page)).toHaveText(UNPUBLISHED);
  expect(await storedDraft(page, NO_PLAN_ID)).toMatchObject({ dietType: 'Eggetarian', targets: { calories: 1600 } });
  await page.reload();
  await expect(status(page)).toHaveText(UNPUBLISHED);
  // Changed their mind: back to the choices, still with nothing published.
  await planMenu(page, 'Discard unpublished changes');
  await expect(page.getByText('No meal plan yet')).toBeVisible();
  expect(coach.writes).toEqual([]);
});

test('a client whose phone shows the shared template says so, and keeps their own targets', async ({ page }) => {
  patchUser(NO_PLAN_ID, { active_meal_plan: JSON.stringify({ calories: 1600, dietType: 'Eggetarian', protein: 120 }) });
  await open(page, NO_PLAN_ID, 'Neha currently sees the shared 1,600 kcal Eggetarian template in the app.');
  await expect(page.getByText('Closest to Neha\'s 1,600 kcal first.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Diet type of the templates' })).toHaveText('Eggetarian');
  await expect(templates(page)).toContainText([/~1600/, /Riya lean 1600/, /~(1400|1800)/, /~(1400|1800)/, /~(1200|2000)/, /~(1200|2000)/, /~2200/]);
  await expect(templates(page).first()).toContainText('On target');
  await expect(templates(page).nth(2)).toContainText(/2\d\d kcal (over|under)/);
  await page.getByRole('button', { name: 'Use Option 4: ~1800 Kcals' }).click();
  await expect(day(page)).toContainText('1,800 / 1,600');
  await expect(page.getByTestId('target-protein')).toContainText('/ 120 g');
  await expect(status(page)).toHaveText(UNPUBLISHED);
  expect(coach.writes).toEqual([]);
});

test('targets without a matching template: no plan shows in the app', async ({ page }) => {
  patchUser(NO_PLAN_ID, { active_meal_plan: JSON.stringify({ calories: 1750, dietType: 'Non-Vegetarian' }) });
  await open(page, NO_PLAN_ID, 'Neha has a target of 1,750 kcal, Non-vegetarian, but no plan shows in the app yet.');
  // Blank starts from the client's own targets, which can still be changed.
  await page.getByRole('button', { name: 'Start blank' }).click();
  const dialog = page.getByRole('dialog', { name: 'Daily targets' });
  await expect(dialog.getByLabel('Calories')).toHaveValue('1750');
  await expect(dialog.getByLabel('Diet type')).toHaveText('Non-vegetarian');
  await dialog.getByRole('button', { name: 'Save targets' }).click();
  await expect(day(page)).toContainText('0 / 1,750');
  expect(coach.writes).toEqual([]);
});

test('a template that cannot be read says so, and the others still work', async ({ page }) => {
  coach.tables.meal_templates = [
    { ...coach.tables.meal_templates[0], id: 'broken', name: 'Broken one', diet_type: 'Vegetarian', content: '{"breakfast":' },
    { ...coach.tables.meal_templates[0], id: 'null', name: 'Empty one', diet_type: 'Vegetarian', content: null },
    { ...coach.tables.meal_templates[0], id: 'junk', name: 'Odd one out', content: JSON.stringify({ breakfast: { name: 'as', calories: 0 } }) },
    ...coach.tables.meal_templates.filter((t) => t.diet_type === 'Vegetarian').slice(0, 2),
  ];
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await expect(templates(page)).toHaveText([/Option 1/, /Option 2/, /Odd one out.*Lists no calories/, /Broken one.*Can't be read, so it can't be used\./, /Empty one.*Can't be read/]);
  await expect(page.getByRole('button', { name: /^Use / })).toHaveCount(3);
  await page.getByRole('button', { name: 'Use Option 2: ~1400 Kcals' }).click();
  await expect(day(page)).toContainText('/ 1,400');
});

test('templates that do not load offer Retry', async ({ page }) => {
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_templates**`, (route) => route.abort('failed'));
  patchUser(NO_PLAN_ID, { active_meal_plan: JSON.stringify({ calories: 1600, dietType: 'Eggetarian' }) });
  await open(page, NO_PLAN_ID, "Couldn't load the templates.");
  await expect(page.getByText('in the app.')).toHaveCount(0);        // what the phone shows can't be known now, so nothing is claimed
  await page.unroute(`${FAKE_SUPABASE}/rest/v1/meal_templates**`);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(templates(page).first()).toBeVisible();
  await expect(page.getByText('Neha currently sees the shared 1,600 kcal Eggetarian template in the app.')).toBeVisible();
});

test('copy from another client: shown first, without locks, checked against this client, and published only by the button', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  const locked = structuredClone(ITEM_PLAN);
  locked.meals[0].items[2].locked = true;                             // milk
  patchMeal(PRIYA_ID, 'Breakfast', toSaveMeals(locked)[0] as unknown as Row);
  answers(NO_PLAN_ID, { q64: 'Milk' });
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await page.getByRole('tab', { name: 'From another client' }).click();
  const clients = page.getByRole('list', { name: 'Clients' });
  await expect(clients.getByRole('listitem')).toHaveCount(7);          // everyone but Neha
  await clients.getByRole('button', { name: 'Rahul Iyer' }).click();
  await expect(clients.getByText('Rahul has no meal plan to copy.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Find a client' }).fill('priya');
  await clients.getByRole('button', { name: 'Priya Nair' }).click();
  await expect(clients.getByRole('listitem')).toContainText('1,626 kcal');
  await expect(clients.getByRole('listitem')).toContainText('Eggetarian · published 12 Dec');
  expect(await draftWrites(page)).toEqual([]);
  await clients.getByRole('button', { name: "Copy Priya's plan" }).click();

  await expect(day(page)).toContainText('1,626 / 1,750');
  await expect(page.getByRole('button', { name: 'Lock amount of Low fat milk' })).toHaveAttribute('aria-pressed', 'false');
  await expect(row(page, 'Low fat milk')).toContainText('Check allergy: milk');
  await expect(status(page)).toHaveText(UNPUBLISHED);
  expect(coach.writes).toEqual([]);
  await page.getByRole('button', { name: 'Publish to Neha' }).click();
  await publishAnyway(page);                                          // Neha's allergy
  await expect(status(page)).toHaveText('Published just now · Neha will see it in the app');
  expect(coach.writes).toEqual([payload(NO_PLAN_ID, ITEM_PLAN)]);
});

test('a client’s plan that does not load offers Retry', async ({ page }) => {
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await page.getByRole('tab', { name: 'From another client' }).click();
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_plans**`, (route) => route.abort('failed'));
  await page.getByRole('button', { name: 'Priya Nair' }).click();
  await expect(page.getByText("Couldn't load Priya's plan.")).toBeVisible();
  await page.unroute(`${FAKE_SUPABASE}/rest/v1/meal_plans**`);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: "Copy Priya's plan" })).toBeVisible();
});

// ------------------------------------------------------------------------------------------- starting over

test('"Start over": Cancel changes nothing, and Undo after it brings the plan back', async ({ page }) => {
  await openItemPlan(page);
  await planMenu(page, 'Start over from a template');
  const dialog = page.getByRole('dialog', { name: 'Start over' });
  await expect(dialog.getByText("Closest to Priya's 1,750 kcal first.")).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Diet type of the templates' })).toHaveText('Eggetarian');
  await dialog.getByRole('button', { name: 'Start blank' }).click();
  await page.getByRole('dialog', { name: 'Daily targets' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeVisible();                                  // cancelling the targets goes back to the choices
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More plan options' })).toBeFocused();
  await expect(status(page)).toHaveText('Published 12 Dec');
  expect(await draftWrites(page)).toEqual([]);

  await planMenu(page, 'Start over from a template');
  await dialog.getByRole('button', { name: 'Use Option 4: ~1800 Kcals' }).click();
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  await expect(day(page)).toContainText('1,800 / 1,750');              // Priya's own target stays
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await expect(page.getByText('Started over from Option 4: ~1800 Kcals.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(day(page)).toContainText('1,626 / 1,750');
  await expect(amount(page, 'Whole egg')).toHaveValue('2');
  await expect(status(page)).toHaveText('Published 12 Dec');
  await expect(page.getByRole('button', { name: 'More plan options' })).toBeFocused();
  expect(await storedDraft(page, PRIYA_ID)).toBeNull();
  expect(coach.writes).toEqual([]);
});

test('"Start over" brings back unpublished work too, blank or copied', async ({ page }) => {
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  await planMenu(page, 'Start over from a template');
  await startBlank(page, '1500', 'Vegetarian');
  await expect(day(page)).toContainText('0 / 1,500');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await planMenu(page, 'Start over from a template');
  await page.getByRole('tab', { name: 'From another client' }).click();
  await page.getByRole('button', { name: 'Asha Rao' }).click();
  await page.getByRole('button', { name: "Copy Asha's plan" }).click();
  await expect(day(page)).toContainText('1,564 / 1,750');
  await expect(page.getByText("Started over from Asha's plan.")).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(80);
});

test('targets borrowed from a template do not stick when starting over from another', async ({ page }) => {
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await page.getByRole('button', { name: 'Use Option 1: ~1200 Kcals' }).first().click();
  await expect(day(page)).toContainText('/ 1,200');
  await planMenu(page, 'Start over from a template');
  await page.getByRole('button', { name: 'Use Option 5: ~2000 Kcals' }).click();
  await expect(day(page)).toContainText('/ 2,000');                    // nobody chose 1,200 for Neha
});

// ------------------------------------------------------------------------------------------- converting a written meal

const BREAKFAST = 'Wheat Bread (2 pcs), Egg Whites (6 pcs), Whole Eggs, Vegetables (100g)';   // one without an amount, one without a match

test('convert a written meal: every part is the coach’s decision, and exactly that is published', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  patchMeal(ASHA_ID, 'Breakfast', { description: BREAKFAST });
  await open(page, ASHA_ID, 'Written meal');
  await page.getByRole('button', { name: 'Convert breakfast to items' }).click();
  const dialog = page.getByRole('dialog', { name: 'Convert breakfast to foods' });
  const part = (text: string) => dialog.getByRole('listitem', { name: text });
  const totals = dialog.getByRole('status').last();
  const convert = dialog.getByRole('button', { name: 'Convert breakfast' });
  await expect(totals).toContainText('340 kcal · P 36 · C 33 · F 8');
  await expect(totals).toContainText('4 parts are still to confirm or skip.');
  await expect(convert).toBeDisabled();

  await expect(part('Wheat Bread (2 pcs)').getByRole('textbox')).toHaveValue('2');
  await expect(part('Wheat Bread (2 pcs)')).toContainText('= 60 g · 140 kcal');
  await part('Wheat Bread (2 pcs)').getByRole('button', { name: 'Confirm' }).click();
  await expect(part('Egg Whites (6 pcs)').getByRole('button', { name: 'Confirm' })).toBeFocused();
  await page.keyboard.press('Enter');
  // No amount in the text: it stays empty and can't be confirmed until the coach gives one.
  const eggs = part('Whole Eggs');
  await expect(eggs).toContainText('The text gives no amount. Enter the amount and the unit.');
  await expect(eggs.getByRole('textbox', { name: 'Amount of Whole egg' })).toBeFocused();
  await expect(eggs.getByRole('textbox')).toHaveValue('');
  await expect(eggs.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  await page.keyboard.type('1');
  await expect(eggs.getByRole('button', { name: 'Confirm' })).toBeDisabled();       // 1 of what?
  await eggs.getByRole('combobox', { name: 'Unit for Whole egg' }).click();
  await page.getByRole('option', { name: 'egg', exact: true }).click();
  await expect(eggs).toContainText('= 50 g · 72 kcal');
  await eggs.getByRole('button', { name: 'Confirm' }).click();
  // No food of that name: the search is ready, and nothing is chosen until the coach does.
  const vegetables = part('Vegetables (100g)');
  await expect(vegetables.getByRole('combobox')).toBeFocused();
  await expect(vegetables.getByRole('option').first()).toContainText('Mixed vegetables');
  await expect(totals).toContainText('314 kcal');
  await page.keyboard.press('Enter');
  await expect(vegetables.getByRole('textbox')).toHaveValue('100');                  // 100 g from the text
  await vegetables.getByRole('button', { name: 'Confirm' }).click();
  await expect(totals).toContainText('344 kcal · P 35.4 · C 34.8 · F 7.6 (+4 kcal)');
  await expect(convert).toBeFocused();
  expect(await draftWrites(page)).toEqual([]);                                       // still only a question
  await convert.click();

  const breakfast = meal(page, 'breakfast');
  await expect(breakfast.getByTestId('meal-kcal')).toHaveText('344 kcal');
  await expect(page.getByTestId('written-meal')).toHaveCount(4);
  await expect(day(page)).toContainText('1,568 / 1,600');
  await expect(status(page)).toHaveText(UNPUBLISHED);
  // Undo, and once more.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(breakfast).toContainText(BREAKFAST);
  await expect(page.getByRole('button', { name: 'Convert breakfast to items' })).toBeFocused();
  await expect(status(page)).toHaveText('Published 10 Dec');
  await page.keyboard.press('Enter');
  for (const name of ['Wheat Bread (2 pcs)', 'Egg Whites (6 pcs)']) await part(name).getByRole('button', { name: 'Confirm' }).click();
  for (const name of ['Whole Eggs', 'Vegetables (100g)']) await part(name).getByRole('button', { name: 'Skip' }).click();
  await expect(totals).toContainText('Leaves the plan: Whole Eggs, Vegetables (100g).');
  await convert.click();
  await page.getByRole('button', { name: 'Publish to Asha' }).click();
  await expect(status(page)).toHaveText('Published just now · Asha will see it in the app');

  const rows = coach.writes[0].body as { p_meals: Row[] };
  expect(coach.writes).toHaveLength(1);
  expect(rows.p_meals[0]).toEqual(JSON.parse(JSON.stringify({
    meal_type: 'Breakfast', description: 'Wheat bread and Egg white\nWheat bread — 2 slices (60 g)\nEgg white — 6 egg whites (198 g)',
    calories: 242, protein: 27.6, carbs: 29.4, fats: 2.6, items: [item(foods.bread, 'slice', 2), item(foods.eggWhite, 'egg white', 6)],
  })));
  // The other four meals go out exactly as they were written.
  expect(rows.p_meals.slice(1)).toEqual([
    { meal_type: 'Mid Morning Snack', description: 'Apple (1 pcs), Whey Protein (1 scoop)', calories: 180, protein: 23.4, carbs: 24.1, fats: 2.1, items: null },
    { meal_type: 'Lunch', description: 'Rice (60g), Dal (30g), Low Fat Paneer (100g), Vegetables (100g)', calories: 420, protein: 38, carbs: 46, fats: 9.4, items: null },
    { meal_type: 'Evening Snack', description: 'Low Fat Curd (200g), Almond (10 pcs)', calories: 210, protein: 10, carbs: 12.4, fats: 13.2, items: null },
    { meal_type: 'Dinner', description: 'Wheat Flour (50g), Egg Whites (6 pcs), Whole Eggs (1 pcs), Vegetables (150g)', calories: 414, protein: 33.5, carbs: 41.2, fats: 12.6, items: null },
  ]);
});

test('convert: changing a food by search never brings an amount nobody gave', async ({ page }) => {
  patchMeal(ASHA_ID, 'Breakfast', { description: 'Almond (10 pcs), Vegetables' });
  await open(page, ASHA_ID, 'Written meal');
  await page.getByRole('button', { name: 'Convert breakfast to items' }).click();
  const dialog = page.getByRole('dialog');
  const almonds = dialog.getByRole('listitem', { name: 'Almond (10 pcs)' });
  await expect(almonds).toContainText('Almonds');
  await expect(almonds).toContainText('= 12 g · 70 kcal');             // not 6,229 kcal of almond butter
  await almonds.getByRole('button', { name: 'Change food' }).click();
  await expect(almonds.getByRole('combobox')).toBeFocused();
  await page.keyboard.type('peanut butter');
  await expect(almonds.getByRole('option').first()).toContainText('Peanut butter');
  await page.keyboard.press('Enter');
  await expect(almonds).toContainText('Check allergy: peanuts');        // Asha's own answer
  await expect(almonds).toContainText('The text says “10 pcs”, which is not a unit of Peanut butter. Enter the amount and the unit.');
  await expect(almonds.getByRole('textbox')).toHaveValue('');
  // With an amount typed in the search, that amount is taken.
  await almonds.getByRole('button', { name: 'Change food' }).click();
  await page.keyboard.type('almonds 15 g');
  await page.keyboard.press('Enter');
  await expect(almonds.getByRole('textbox')).toHaveValue('15');
  await expect(almonds.getByRole('button', { name: 'Confirm' })).toBeFocused();
  // Another unit keeps the amount of food.
  await almonds.getByRole('combobox', { name: 'Unit for Almonds' }).click();
  await page.getByRole('option', { name: 'almond', exact: true }).click();
  await expect(almonds.getByRole('combobox', { name: 'Unit for Almonds' })).toBeFocused();   // the picker gives the focus back a moment later
  await expect(almonds.getByRole('textbox')).toHaveValue('13');
  await almonds.getByRole('textbox').fill('0');
  await expect(almonds.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  // A click beside the dialog doesn't throw the work away; Escape closes the open list first, then the dialog.
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Find a food for Vegetables' }).focus();
  await expect(dialog.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Convert breakfast to items' })).toBeFocused();
  expect(await draftWrites(page)).toEqual([]);
});

test('convert: holding Enter confirms one part, not the next ones too', async ({ page }) => {
  await open(page, ASHA_ID, 'Written meal');
  await page.getByRole('button', { name: 'Convert breakfast to items' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Confirm' }).first().focus();
  for (let i = 0; i < 6; i++) await page.keyboard.down('Enter');       // auto-repeat after the first
  await page.keyboard.up('Enter');
  await expect(dialog.getByText('Confirmed')).toHaveCount(1);
});

test('convert: a meal with nothing written becomes an empty list to add foods to', async ({ page }) => {
  patchMeal(ASHA_ID, 'Lunch', { description: '', calories: null, protein: null, carbs: null, fats: null });
  await open(page, ASHA_ID, 'Written meal');
  await page.getByRole('button', { name: 'Convert lunch to items' }).click();
  await expect(page.getByRole('dialog')).toContainText('Calories not listed');
  await page.getByRole('button', { name: 'Convert lunch', exact: true }).click();
  await addFood(page, 'Lunch', '2 roti');
  await expect(amount(meal(page, 'lunch'), 'Roti (wheat flour)')).toHaveValue('2');
});

// ------------------------------------------------------------------------------------------- replacing the draft during a publish (review R1)

test('starting over during a publish stays the coach’s change', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await planMenu(page, 'Start over from a template');
  await page.getByRole('button', { name: 'Use Option 4: ~1800 Kcals' }).click();
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  release();
  await expect(page.getByRole('button', { name: 'Publish to Priya' })).toBeVisible();
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  await page.reload();
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  await planMenu(page, 'Discard unpublished changes');
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');            // the plan that was sent is the published one
});

test('converting during a publish stays the coach’s change', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await open(page, ASHA_ID, 'Written meal');
  await page.getByRole('combobox', { name: 'Diet type' }).click();
  await page.getByRole('option', { name: 'Non-vegetarian' }).click();
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Asha' }).click();
  await page.getByRole('button', { name: 'Convert mid-morning snack to items' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).first().click();
  await page.getByRole('button', { name: 'Convert mid-morning snack', exact: true }).click();
  await expect(page.getByTestId('written-meal')).toHaveCount(4);
  release();
  await expect(page.getByRole('button', { name: 'Publish to Asha' })).toBeVisible();
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await expect(page.getByTestId('written-meal')).toHaveCount(4);
});

for (const how of ['template', 'client', 'blank'] as const) {
  test(`starting again (${how}) after discarding a first plan that is still publishing keeps the new start`, async ({ page }) => {
    coach.allow('rpc/save_meal_plan');
    await open(page, NO_PLAN_ID, 'No meal plan yet');
    await startBlank(page, '1500', 'Vegetarian');
    await addFood(page, 'Breakfast', '2 roti');
    const release = await holdPublish(page);
    await page.getByRole('button', { name: 'Publish to Neha' }).click();
    await publishAnyway(page);
    await planMenu(page, 'Discard unpublished changes');
    if (how === 'template') await page.getByRole('button', { name: 'Use Option 1: ~1200 Kcals' }).first().click();
    else if (how === 'client') {
      await page.getByRole('tab', { name: 'From another client' }).click();
      await page.getByRole('button', { name: 'Priya Nair' }).click();
      await page.getByRole('button', { name: "Copy Priya's plan" }).click();
    } else await startBlank(page, '1700', 'Eggetarian');
    const target = { template: '/ 1,200', client: '/ 1,750', blank: '/ 1,700' }[how];
    await expect(day(page)).toContainText(target);
    release();
    await expect(page.getByRole('button', { name: 'Publish to Neha' })).toBeVisible();
    await expect(status(page)).toHaveText(UNPUBLISHED);
    await expect(day(page)).toContainText(target);
    await planMenu(page, 'Discard unpublished changes');
    await expect(amount(page, 'Roti (wheat flour)')).toHaveValue('2');   // what Neha has now
  });
}

// ------------------------------------------------------------------------------------------- leaving with unpublished changes (T11-11)

const prompt = (page: Page) => page.getByRole('dialog', { name: /^(Unpublished changes|Still publishing)$/ });
const tab = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}(,|$)`) });   // with or without a dot
const rice80 = () => { const plan = structuredClone(ITEM_PLAN); plan.meals[2].items[0].quantity = 80; return plan; };
const dirtyPlan = async (page: Page) => {
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  await expect(status(page)).toHaveText(UNPUBLISHED);
};

test('leaving: closing the question stays on the page', async ({ page }) => {
  await dirtyPlan(page);
  await tab(page, 'Training').click();
  await expect(prompt(page)).toContainText("Priya's plan has changes that Priya can't see yet. Publish now, keep for later, or discard?");
  await page.keyboard.press('Enter');                                  // no button has the focus, so a held Enter does nothing
  await expect(prompt(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(prompt(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/nutrition$/);
  await expect(tab(page, 'Training')).toBeFocused();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await amount(page, 'Rice, raw').fill('60');                          // the published amount: nothing to ask any more
  await tab(page, 'Training').click();
  await expect(page).toHaveURL(/\/training$/);
  expect(coach.writes).toEqual([]);
});

test('leaving: publish now', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  await tab(page, 'Training').click();
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${PRIYA_ID}/training$`));
  await expect(page.getByText('Published. Priya will see it in the app.', { exact: true })).toBeVisible();
  expect(coach.writes).toEqual([payload(PRIYA_ID, rice80())]);
  await expect(page.getByRole('region', { name: 'Meal plan', exact: true, includeHidden: true })).toHaveCount(0);   // really gone: until the next tab's code is there, going back finds the same page
  await tab(page, 'Nutrition').click();
  await expect(status(page)).toHaveText('Published 19 Dec');
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  expect(await storedDraft(page, PRIYA_ID)).toBeNull();
});

test('leaving: keep for later', async ({ page }) => {
  await dirtyPlan(page);
  await tab(page, 'Overview').click();
  await prompt(page).getByRole('button', { name: 'Keep for later' }).click();
  await expect(page).toHaveURL(/\/overview$/);
  expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(80);
  await tab(page, 'Nutrition').click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(status(page)).toHaveText(UNPUBLISHED);
  expect(coach.writes).toEqual([]);
});

test('leaving: discard', async ({ page }) => {
  await dirtyPlan(page);
  await tab(page, 'Overview').click();
  await prompt(page).getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/\/overview$/);
  expect(await storedDraft(page, PRIYA_ID)).toBeNull();
  await tab(page, 'Nutrition').click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  await expect(status(page)).toHaveText('Published 12 Dec');
  expect(coach.writes).toEqual([]);
});

test('leaving a client’s first plan: discard, and publish', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await tab(page, 'Overview').click();                                 // nothing started, nothing to ask
  await expect(page).toHaveURL(/\/overview$/);
  await tab(page, 'Nutrition').click();
  await startBlank(page, '1500', 'Vegetarian');
  await tab(page, 'Overview').click();
  await prompt(page).getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/\/overview$/);
  expect(await storedDraft(page, NO_PLAN_ID)).toBeNull();
  await tab(page, 'Nutrition').click();
  await expect(page.getByText('No meal plan yet')).toBeVisible();
  await startBlank(page, '1500', 'Vegetarian');
  await addFood(page, 'Breakfast', '2 roti');
  await expect(amount(page, 'Roti (wheat flour)')).toHaveValue('2');
  await tab(page, 'Overview').click();
  await prompt(page).getByRole('button', { name: 'Publish anyway' }).click();
  await expect(page).toHaveURL(/\/overview$/);
  expect(coach.writes).toHaveLength(1);
  expect(await storedDraft(page, NO_PLAN_ID)).toBeNull();
});

test('leaving: a publish that fails keeps the coach on the page with their changes', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  await page.route(RPC, (route) => route.abort('failed'));
  await tab(page, 'Training').click();
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();
  await expect(prompt(page).getByRole('alert')).toContainText("Couldn't publish. Your changes are kept on this device.");
  await expect(page).toHaveURL(/\/nutrition$/);
  expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(80);
  await page.keyboard.press('Escape');
  await expect(prompt(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/nutrition$/);
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await expect(page.getByRole('alert')).toContainText("Couldn't publish.");   // Retry is in the header too
  // Trying again from the question works, and then leaves.
  await page.unroute(RPC);
  await tab(page, 'Training').click();
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();
  await expect(page).toHaveURL(/\/training$/);
  expect(coach.writes).toEqual([payload(PRIYA_ID, rice80())]);
});

test('leaving by the sidebar, the search and an alert asks too, and then does all that the click does', async ({ page }) => {
  await dirtyPlan(page);
  const viewed = () => page.evaluate(() => sessionStorage.getItem('dawnage_viewed_user_id'));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Clients', exact: true }).click();
  await expect(prompt(page)).toBeVisible();
  expect(await viewed()).toBe(PRIYA_ID);                               // the link's own work waits for the answer
  await prompt(page).getByRole('button', { name: 'Close' }).click();

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Search clients by name or email').fill('asha');
  await expect(page.getByRole('option').first()).toContainText('Asha Rao');
  await page.keyboard.press('Enter');
  await expect(prompt(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${PRIYA_ID}/nutrition$`));
  await prompt(page).getByRole('button', { name: 'Close' }).click();
  await amount(page, 'Whole egg').click();                             // the page works as before after "stay"
  await expect(amount(page, 'Whole egg')).toBeFocused();

  await page.getByTestId('button-notifications').click();
  coach.allow('notifications');                                        // opening the list marks the alerts as read
  await page.getByRole('button', { name: /clients haven't checked in/ }).click();
  await expect(prompt(page)).toBeVisible();
  await prompt(page).getByRole('button', { name: 'Close' }).click();

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Search clients by name or email').fill('asha');
  await page.keyboard.press('Enter');
  await prompt(page).getByRole('button', { name: 'Keep for later' }).click();
  await expect(page).toHaveURL(new RegExp(`${ASHA_ID}/overview$`));
  await page.goBack();                                                 // Back never asks: the draft is on this device
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Clients', exact: true }).click();
  await prompt(page).getByRole('button', { name: 'Keep for later' }).click();
  await expect(page).toHaveURL(/\/coach\/clients$/);
  expect(await viewed()).toBeNull();
  expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(80);
});

test('signing out asks first, and staying leaves the page usable', async ({ page }) => {
  await dirtyPlan(page);
  await page.getByTestId('button-account-menu').click();
  await page.getByTestId('button-sign-out').click();
  await prompt(page).getByRole('button', { name: 'Close' }).click();
  await amount(page, 'Whole egg').click();
  await page.keyboard.type('3');
  await expect(amount(page, 'Whole egg')).toHaveValue('3');
  await page.getByTestId('button-account-menu').click();
  await page.getByTestId('button-sign-out').click();
  await prompt(page).getByRole('button', { name: 'Keep for later' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await storedDraft(page, PRIYA_ID))?.meals[0].items[0].quantity).toBe(3);
});

test('leaving on a phone: the menu drawer asks as well', async ({ page }) => {
  await dirtyPlan(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('button-sidebar-toggle').click();
  const templatesLink = page.getByRole('link', { name: 'Templates' });
  await templatesLink.click();
  await prompt(page).getByRole('button', { name: 'Keep for later' }).click();
  await expect(page).toHaveURL(/\/coach\/templates$/);
  await expect(templatesLink).toHaveCount(0);                          // the drawer closed, as it does without the question
});

test('a click that opens a new tab passes through', async ({ page, context }) => {
  await dirtyPlan(page);
  const opened = context.waitForEvent('page');
  await tab(page, 'Training').click({ modifiers: ['ControlOrMeta'] });
  await (await opened).close();
  await expect(prompt(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/nutrition$/);
  await tab(page, 'Nutrition').click();                                // the page already open
  await expect(prompt(page)).toHaveCount(0);
});

test('leaving while a publish is on its way can wait for it, and there is nothing to discard', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await tab(page, 'Training').click();
  const dialog = page.getByRole('dialog', { name: 'Still publishing' });
  await expect(dialog.getByRole('button', { name: 'Discard' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Wait' }).click();
  await expect(dialog.getByRole('button', { name: 'Publishing…' })).toBeDisabled();
  await expect(page).toHaveURL(/\/nutrition$/);
  release();
  await expect(page).toHaveURL(/\/training$/);
  expect(coach.writes).toEqual([payload(PRIYA_ID, rice80())]);         // once, not twice
});

test('staying while it publishes from the question does not leave later', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page);
  await tab(page, 'Training').click();
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();
  await page.keyboard.press('Escape');
  await expect(prompt(page)).toHaveCount(0);
  release();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  await expect(page).toHaveURL(/\/nutrition$/);
});

test('an edit made while it publishes is asked about again, not left behind', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page);
  await tab(page, 'Training').click();
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();
  await page.keyboard.press('Escape');
  await amount(page, 'Rice, raw').fill('90');
  await tab(page, 'Training').click();
  await expect(prompt(page).getByRole('button', { name: 'Publishing…' })).toBeVisible();
  release();
  await expect(prompt(page).getByRole('button', { name: 'Publish now' })).toBeEnabled();
  await expect(page).toHaveURL(/\/nutrition$/);
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();
  await expect(page).toHaveURL(/\/training$/);
  const plan = rice80();
  plan.meals[2].items[0].quantity = 90;
  expect(coach.writes).toEqual([payload(PRIYA_ID, rice80()), payload(PRIYA_ID, plan)]);
});

test('when the browser cannot keep the changes, leaving says they would be lost', async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('dawnage-meal-draft')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  });
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  await tab(page, 'Training').click();
  await expect(prompt(page)).toContainText("This browser can't keep them, so leaving without publishing loses them.");
  await expect(prompt(page).getByRole('button', { name: 'Keep for later' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // Closing the tab would lose them too, so the browser asks.
  const asked = page.waitForEvent('dialog');
  void page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await Promise.all([page.waitForEvent('close'), dialog.accept()]);
});

// ------------------------------------------------------------------------------------------- diet and allergies of what was started (T11-16, T11-17)

test('foods nobody has reviewed: chicken is flagged by its name, Goat Cheese is only counted', async ({ page }) => {
  const plain = (id: string, name: string): Food => ({ ...foods.rice, id, name, verified: false, diet_tag: null });
  const [chicken, cheese] = [plain('x-chicken', 'Chicken Breast'), plain('x-goat', 'Goat Cheese')];
  coach.tables.food_items = [...coach.tables.food_items, { ...chicken, hidden: false }, { ...cheese, hidden: false }] as Row[];
  const plan = structuredClone(ITEM_PLAN);
  plan.dietType = 'Vegetarian';
  plan.meals[4].items = [item(chicken, 'g', 100), item(cheese, 'g', 50)];
  patchUser(PRIYA_ID, { active_meal_plan: toPointer(plan) });
  coach.tables.meal_plans = coach.tables.meal_plans.map((r) => (r.user_id === PRIYA_ID ? { ...r, diet_type: 'Vegetarian' } : r));
  patchMeal(PRIYA_ID, 'Dinner', toSaveMeals(plan)[4] as unknown as Row);
  await open(page, PRIYA_ID, 'Goat Cheese');
  await expect(row(page, 'Chicken Breast')).toContainText('Not vegetarian');
  await expect(row(page, 'Goat Cheese')).not.toContainText('Not vegetarian');
  await expect(page.getByText("1 food in this plan hasn't had its diet type checked.")).toBeVisible();
  await addField(page, 'Dinner').fill('chicken');
  await expect(page.getByText('No foods match “chicken”.')).toBeVisible();   // search hides it for the same reason
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Diet type' }).click();
  await page.getByRole('option', { name: 'Non-vegetarian' }).click();
  await expect(page.getByText(/diet type checked/)).toHaveCount(0);
  await expect(row(page, 'Chicken Breast')).not.toContainText('Not');
});

test('a written template is checked against this client’s allergies and diet', async ({ page }) => {
  answers(NO_PLAN_ID, { q64: 'Allergic to almonds' });
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await page.getByRole('combobox', { name: 'Diet type of the templates' }).click();
  await page.getByRole('option', { name: 'Eggetarian' }).click();
  await page.getByRole('button', { name: 'Use Option 1: ~1200 Kcals' }).click();
  await expect(meal(page, 'mid_morning_snack')).toContainText('Check allergy: almonds');
  await expect(meal(page, 'dinner')).not.toContainText('Check allergy');
  await page.getByRole('combobox', { name: 'Diet type' }).click();
  await page.getByRole('option', { name: 'Vegetarian', exact: true }).click();
  await expect(meal(page, 'lunch')).toContainText('Not vegetarian');
});

test('clients that do not load are not called "none"', async ({ page }) => {
  await page.route(`${FAKE_SUPABASE}/rest/v1/users?select=id%2Cfull_name%2Cemail%2Ccoach_id**`, (route) => route.abort('failed'));
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await page.getByRole('tab', { name: 'From another client' }).click();
  await expect(page.getByText("Couldn't load your clients.")).toBeVisible();
  await page.unroute(`${FAKE_SUPABASE}/rest/v1/users?select=id%2Cfull_name%2Cemail%2Ccoach_id**`);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('list', { name: 'Clients' }).getByRole('listitem')).toHaveCount(7);
});

// ------------------------------------------------------------------------------------------- fix round 1 (task 11b review)

const convertDialog = async (page: Page, meal: string) => {
  await page.getByRole('button', { name: `Convert ${meal} to items` }).click();
  return page.getByRole('dialog', { name: `Convert ${meal} to foods` });
};

test('I1: a number in the written name never becomes an amount', async ({ page }) => {
  patchMeal(ASHA_ID, 'Breakfast', { description: 'Banana 1-2 pcs, Low Fat Milk 2%, 2% Curd, 1/2 cup Oats' });
  await open(page, ASHA_ID, 'Written meal');
  const dialog = await convertDialog(page, 'breakfast');
  const part = (text: string) => dialog.getByRole('listitem', { name: text });
  await expect(part('Banana 1-2 pcs')).toContainText("The amount isn't clear from the text.");
  await expect(part('Banana 1-2 pcs').getByRole('textbox')).toHaveValue('');
  for (const [text, food] of [['Low Fat Milk 2%', 'Low fat milk'], ['2% Curd', 'Curd (dahi)']]) {
    await part(text).getByRole('combobox', { name: `Find a food for ${text}` }).focus();
    await expect(part(text).getByRole('option').first()).toContainText(food);
    await page.keyboard.press('Enter');
    await expect(part(text).getByRole('textbox', { name: `Amount of ${food}` })).toHaveValue('');
    await expect(part(text).getByRole('button', { name: /^Confirm/ })).toBeDisabled();
  }
  await expect(part('1/2 cup Oats')).toContainText('The text says “1/2 cup”, which is not a unit of Oats.');
});

test('I2: one cornet is not one gram, and doubtful values are said before confirming', async ({ page }) => {
  const add = (id: string, patch: Partial<Food>) => ({ ...foods.rice, id, verified: false, portions: [], aliases: [], hidden: false, ...patch }) as unknown as Row;
  coach.tables.food_items = [...coach.tables.food_items,
    add('x-cone', { name: 'Kwality walls cornetto', serving_size: 72, serving_unit: 'g(1cone)', calories: 250, protein: 3, carbs: 32, fats: 12 }),
    add('x-pine', { name: 'Pine Nuts', serving_size: 1, serving_unit: 'pc (11g)', calories: 673, protein: 14, carbs: 13, fats: 7.5 }),
  ];
  patchMeal(ASHA_ID, 'Breakfast', { description: 'Kwality walls cornetto (1 pc), Pine Nuts (5 pcs), Wheat Bread (2 pcs)' });
  await open(page, ASHA_ID, 'Written meal');
  const dialog = await convertDialog(page, 'breakfast');
  const part = (text: string) => dialog.getByRole('listitem', { name: text });
  const doubt = "This food's values look wrong. Check them before you confirm.";
  await expect(part('Kwality walls cornetto (1 pc)').getByRole('textbox')).toHaveValue('');
  await expect(part('Kwality walls cornetto (1 pc)')).toContainText('The text says “1 pc”, which is not a unit of Kwality walls cornetto.');
  await expect(part('Pine Nuts (5 pcs)')).toContainText(doubt);
  await expect(part('Wheat Bread (2 pcs)')).not.toContainText(doubt);
});

test('I3, M9: a written meal is checked inside its brackets, on the card and while converting', async ({ page }) => {
  answers(ASHA_ID, { q64: 'Allergic to peanuts and prawns' });
  patchMeal(ASHA_ID, 'Breakfast', { description: 'Oats (50 g with peanut butter), Curry (150 g chicken)' });
  patchMeal(ASHA_ID, 'Lunch', { description: 'Hot Dog (1 pc)' });
  for (const type of ['Mid Morning Snack', 'Evening Snack', 'Dinner']) patchMeal(ASHA_ID, type, { description: 'Banana (100 g)' });
  await open(page, ASHA_ID, 'Written meal');
  await expect(meal(page, 'breakfast')).toContainText('Check allergy: peanuts');
  await expect(meal(page, 'breakfast')).toContainText('Not eggetarian');
  await expect(page.getByText("1 food in this plan hasn't had its diet type checked.")).toBeVisible();
  const dialog = await convertDialog(page, 'breakfast');
  await expect(dialog.getByRole('listitem', { name: 'Oats (50 g with peanut butter)' })).toContainText('Check allergy: peanuts');
  await expect(dialog.getByRole('listitem', { name: 'Curry (150 g chicken)' })).toContainText('Not eggetarian');
  await expect(dialog.getByRole('listitem', { name: 'Oats (50 g with peanut butter)' })).toContainText('The text says “50 g with peanut butter”, which is more than an amount.');
});

for (const way of ['tab', 'Back'] as const) {
  test(`I5: edits made after coming back (left by ${way}) survive the publish that was still running`, async ({ page }) => {
    coach.allow('rpc/save_meal_plan');
    await page.goto(`/clients/${PRIYA_ID}/overview`);
    await tab(page, 'Nutrition').click();
    await amount(page, 'Rice, raw').fill('80');
    const release = await holdPublish(page);
    await page.getByRole('button', { name: 'Publish to Priya' }).click();
    await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
    if (way === 'tab') {
      await tab(page, 'Overview').click();
      await page.getByRole('dialog').getByRole('button', { name: /^(Leave now|Keep for later)$/ }).click();
    } else await page.goBack();
    await expect(page).toHaveURL(/\/overview$/);
    await tab(page, 'Nutrition').click();
    await expect(amount(page, 'Rice, raw')).toHaveValue('80');
    await amount(page, 'Rice, raw').fill('90');
    await amount(page, 'Whole egg').fill('3');
    const saved = page.waitForEvent('requestfinished', (r) => r.url().includes('save_meal_plan') && r.method() === 'POST');
    release();
    await saved;
    await expect(page.getByRole('button', { name: 'Publish to Priya' })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(status(page)).toHaveText(UNPUBLISHED);
    expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(90);   // what the page says is kept, is kept
    await page.reload();
    await expect(amount(page, 'Rice, raw')).toHaveValue('90');
    await expect(amount(page, 'Whole egg')).toHaveValue('3');
    await planMenu(page, 'Discard unpublished changes');
    await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  });
}

test('T11-23: an editor that comes back waits for the running publish, so the newer plan is the last to land', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await tab(page, 'Overview').click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Leave now|Keep for later)$/ }).click();
  await tab(page, 'Nutrition').click();
  await expect(page.getByRole('button', { name: 'Publishing…' })).toHaveAttribute('aria-disabled', 'true');   // it knows
  await amount(page, 'Rice, raw').fill('90');
  await page.getByRole('button', { name: 'Publishing…' }).click({ force: true });   // off while the first one runs
  // Leaving with the newer edit: "Publish now" waits for its turn.
  await tab(page, 'Overview').click();
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();
  await page.waitForTimeout(200);
  expect(coach.writes).toEqual([]);
  release();
  await expect(page).toHaveURL(/\/overview$/);
  const plan = rice80();
  plan.meals[2].items[0].quantity = 90;
  expect(coach.writes).toEqual([payload(PRIYA_ID, rice80()), payload(PRIYA_ID, plan)]);
  await tab(page, 'Nutrition').click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('90');
  await expect(status(page)).toHaveText('Published 19 Dec');
  expect(await storedDraft(page, PRIYA_ID)).toBeNull();
});

test('coming back to a publish that is still running shows how it ends', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await page.evaluate(() => history.pushState(null, '', location.pathname.replace('nutrition', 'overview')));
  await tab(page, 'Nutrition').click();
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  release();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(await storedDraft(page, PRIYA_ID)).toBeNull();
});

test('M7: while the plan is being published, the question says so and offers to wait or leave', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page, 'fails');
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await tab(page, 'Training').click();
  const dialog = page.getByRole('dialog', { name: 'Still publishing' });
  await expect(dialog).toContainText("Priya's plan is being published. Wait for it, or leave now?");
  await expect(dialog.getByRole('button', { name: /Keep for later|Discard|Publish now/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Leave now' }).click();
  await expect(page).toHaveURL(/\/training$/);
  // It fails after the coach has gone: they hear about it where they are.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Templates' }).click();
  release();
  // The message on screen: a copy of its text for screen readers is on the page for its first second.
  const message = page.getByRole('region', { name: /^Notifications/ }).getByRole('status').filter({ hasText: "Couldn't publish Priya's plan." });
  await expect(message).toContainText("The changes are kept on this device, in Priya's Nutrition tab.");
  await page.waitForTimeout(6000);
  await expect(message).toBeVisible();                                 // not gone before it is read
  await expect(message.getByRole('button')).toHaveCSS('opacity', '1'); // and it can be closed on a phone, where nothing hovers
  await open(page, PRIYA_ID, UNPUBLISHED);
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  expect(coach.writes).toEqual([]);
});

test('M7: a publish that fails under the coach’s finger never turns "Leave now" into "Discard"', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page, 'fails');
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await tab(page, 'Training').click();
  const box = (await prompt(page).getByRole('button', { name: 'Leave now' }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // The question that comes in its place: Discard can't be pressed until the coach has had a moment to see it.
  const watcher = await page.evaluateHandle(() => ({ early: new Promise<boolean | null>((resolve) => {
    new MutationObserver((_, o) => {
      const discard = Array.from(document.querySelectorAll('[role=dialog] button')).find((b) => b.textContent === 'Discard') as HTMLButtonElement | undefined;
      if (discard) { o.disconnect(); resolve(discard.disabled); }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
    setTimeout(() => resolve(null), 5000);
  }) }));
  release();
  expect(await watcher.evaluate(({ early }) => early)).toBe(true);
  await expect(prompt(page).getByRole('alert')).toContainText("Couldn't publish.");
  await page.mouse.up();
  await expect(prompt(page)).toBeVisible();
  await expect(page).toHaveURL(/\/nutrition$/);
  expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(80);
  await prompt(page).getByRole('button', { name: 'Discard' }).click();     // and after that moment it works
  await expect(page).toHaveURL(/\/training$/);
  expect(await storedDraft(page, PRIYA_ID)).toBeNull();
});

test('M7: with the plan open again, a failure shows there and not as a message too', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page, 'fails');
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await tab(page, 'Training').click();
  await page.getByRole('button', { name: 'Leave now' }).click();
  await tab(page, 'Nutrition').click();
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toContainText("Couldn't publish. Your changes are kept on this device.");
  await expect(page.getByText("Couldn't publish Priya's plan.")).toHaveCount(0);
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
});

test('T11-17: the client’s own diet type stays, so their warnings stay on', async ({ page }) => {
  // Sana's targets say Vegetarian; Priya's plan has eggs.
  const sanaDiet = (value: string) => patchUser(SANA_ID, { active_meal_plan: JSON.stringify({ calories: 1600, dietType: value }) });
  sanaDiet('Vegetarian');
  await open(page, SANA_ID, 'No meal plan yet');
  await expect(page.getByText("Only the meals are used. Sana's targets and diet type stay as they are.")).toBeVisible();
  await page.getByRole('tab', { name: 'From another client' }).click();
  await page.getByRole('button', { name: 'Priya Nair' }).click();
  await page.getByRole('button', { name: "Copy Priya's plan" }).click();
  await expect(page.getByRole('combobox', { name: 'Diet type' })).toHaveText('Vegetarian');
  await expect(row(page, 'Whole egg')).toContainText('Not vegetarian');
  await expect(row(page, 'Egg white')).toContainText('Not vegetarian');
  // The same for a template of another diet, when starting over.
  await planMenu(page, 'Start over from a template');
  await page.getByRole('combobox', { name: 'Diet type of the templates' }).click();
  await page.getByRole('option', { name: 'Non-vegetarian' }).click();
  await page.getByRole('button', { name: /^Use / }).first().click();
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  await expect(page.getByRole('combobox', { name: 'Diet type' })).toHaveText('Vegetarian');
  await expect(meal(page, 'lunch')).toContainText('Not vegetarian');       // chicken
  // The picker is still the coach's.
  await page.getByRole('combobox', { name: 'Diet type' }).click();
  await page.getByRole('option', { name: 'Non-vegetarian' }).click();
  await expect(meal(page, 'lunch')).not.toContainText('Not vegetarian');
});

test('T11-17: a diet type borrowed from a template does not stick, one the coach picked does', async ({ page }) => {
  await open(page, NO_PLAN_ID, 'No meal plan yet');                        // Neha: no targets, no diet type
  await expect(page.getByText('Only the meals are used.')).toHaveCount(0);
  const pick = async (diet: string) => {
    await page.getByRole('combobox', { name: 'Diet type of the templates' }).click();
    await page.getByRole('option', { name: diet, exact: true }).click();
    await page.getByRole('button', { name: /^Use / }).first().click();
  };
  const shown = page.getByRole('combobox', { name: 'Diet type', exact: true });
  await pick('Non-vegetarian');
  await expect(shown).toHaveText('Non-vegetarian');
  await planMenu(page, 'Start over from a template');
  await pick('Eggetarian');
  await expect(shown).toHaveText('Eggetarian');                            // nobody chose Non-vegetarian for Neha
  await shown.click();
  await page.getByRole('option', { name: 'Vegetarian', exact: true }).click();
  await planMenu(page, 'Start over from a template');
  await pick('Non-vegetarian');
  await expect(shown).toHaveText('Vegetarian');                            // this one the coach did choose
});

test('T11-22: "Confirm N matches" confirms what came whole from the text, after the last part', async ({ page }) => {
  answers(ASHA_ID, { q64: 'milk' });
  patchMeal(ASHA_ID, 'Breakfast', {
    description: 'Wheat Bread (2 pcs), Whole Eggs, Almond (10 pcs), Low Fat Milk (200ml), Vegetables (100g), Apple (1 pcs)', calories: 340,
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, ASHA_ID, 'Written meal');
  const dialog = await convertDialog(page, 'breakfast');
  const part = (text: string) => dialog.getByRole('listitem', { name: text });
  const all = dialog.getByRole('button', { name: /^Confirm \d+ match/ });
  await expect(all).toHaveText('Confirm 3 matches');                    // not the eggs, the vegetables, nor the milk Asha is allergic to
  await expect(all).not.toBeInViewport();                               // the coach passes every part to reach it
  await part('Apple (1 pcs)').getByRole('textbox').fill('2');           // touched: the coach's own now
  await expect(all).toHaveText('Confirm 2 matches');
  await part('Almond (10 pcs)').getByRole('button', { name: /^Change food/ }).click();
  await expect(all).toHaveText('Confirm 1 match');
  await part('Almond (10 pcs)').getByRole('button', { name: 'Keep Almonds' }).click();
  await expect(all).toHaveText('Confirm 1 match');                      // looked at, so confirmed by hand
  await all.click();
  await expect(part('Wheat Bread (2 pcs)')).toContainText('Wheat bread, 2 slices = 60 g · 140 kcal');
  await expect(part('Wheat Bread (2 pcs)').getByRole('button', { name: 'Change Wheat Bread (2 pcs)' })).toBeVisible();
  await expect(dialog.getByText('Confirmed', { exact: true })).toHaveCount(1);
  await expect(all).toHaveCount(0);
  await expect(part('Whole Eggs').getByRole('textbox')).toBeFocused();  // the first part that is left
  await expect(dialog.getByRole('button', { name: 'Convert breakfast' })).toBeDisabled();
  expect(await draftWrites(page)).toEqual([]);
});

test('T11-22: when every part matches, the focus goes to Convert, which is still a step of its own', async ({ page }) => {
  patchMeal(ASHA_ID, 'Breakfast', { description: 'Wheat Bread (2 pcs), Almond (10 pcs)', calories: 210 });
  await open(page, ASHA_ID, 'Written meal');
  const dialog = await convertDialog(page, 'breakfast');
  await dialog.getByRole('button', { name: 'Confirm 2 matches' }).click();
  await expect(dialog.getByRole('button', { name: 'Convert breakfast' })).toBeFocused();
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('written-meal')).toHaveCount(4);
  await expect(meal(page, 'breakfast').getByTestId('meal-kcal')).toHaveText('210 kcal');
});

test('T11-22: without a readable allergy answer there is nothing to confirm in one go', async ({ page }) => {
  coach.tables.onboarding_questionnaire = coach.tables.onboarding_questionnaire.map((r) => (r.user_id === ASHA_ID ? { ...r, answers: 'not json' } : r));
  patchMeal(ASHA_ID, 'Breakfast', { description: 'Wheat Bread (2 pcs), Almond (10 pcs)' });
  await open(page, ASHA_ID, 'Written meal');
  const dialog = await convertDialog(page, 'breakfast');
  await expect(dialog.getByRole('button', { name: 'Confirm Wheat Bread (2 pcs)' })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: /^Confirm \d+ match/ })).toHaveCount(0);
});

test('M3, M8: two foods with one name, and buttons that say what they are for', async ({ page }) => {
  coach.tables.food_items = [...coach.tables.food_items, ...[43, 11].map((calories, n) => ({ ...foods.rice, id: `x-p${n}`, name: 'Star fruit', calories, protein: 0.5, carbs: calories / 4, fats: 0, verified: false, hidden: false }) as unknown as Row)];
  patchMeal(ASHA_ID, 'Breakfast', { description: 'Star fruit (100 g), Wheat Bread (2 pcs), Whole Eggs (1 pcs)' });
  await open(page, ASHA_ID, 'Written meal');
  const dialog = await convertDialog(page, 'breakfast');
  await expect(dialog.getByRole('listitem', { name: 'Star fruit (100 g)' })).toContainText('More than one food has this name. Choose one.');
  const names = await dialog.getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') ?? b.textContent));
  expect(names.slice(0, 7)).toEqual([
    'Skip Star fruit (100 g)',
    'Confirm Wheat Bread (2 pcs)', 'Change food for Wheat Bread (2 pcs)', 'Skip Wheat Bread (2 pcs)',
    'Confirm Whole Eggs (1 pcs)', 'Change food for Whole Eggs (1 pcs)', 'Skip Whole Eggs (1 pcs)',
  ]);
  expect(new Set(names).size).toBe(names.length);
});

test('M4: closing the convert dialog keeps what was already checked', async ({ page }) => {
  await open(page, ASHA_ID, 'Written meal');
  const dialog = await convertDialog(page, 'breakfast');
  const part = (text: string) => dialog.getByRole('listitem', { name: text });
  await part('Wheat Bread (2 pcs)').getByRole('button', { name: /^Confirm/ }).click();
  await part('Whole Eggs (1 pcs)').getByRole('button', { name: /^Skip/ }).click();
  await part('Egg Whites (6 pcs)').getByRole('textbox').fill('4');
  for (const close of ['Escape', 'Cancel', 'Close']) {
    if (close === 'Escape') { await part('Egg Whites (6 pcs)').getByRole('textbox').focus(); await page.keyboard.press('Escape'); } else await dialog.getByRole('button', { name: close, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await convertDialog(page, 'breakfast');
    await expect(dialog.getByText('Confirmed', { exact: true }), close).toHaveCount(1);
    await expect(dialog.getByText('Skipped', { exact: true })).toHaveCount(1);
    await expect(part('Egg Whites (6 pcs)').getByRole('textbox')).toHaveValue('4');
  }
  expect(await draftWrites(page)).toEqual([]);
});

test('M5: totals that do not fit stand out before converting', async ({ page }) => {
  patchMeal(ASHA_ID, 'Breakfast', { description: 'Almond (100 pcs)', calories: 340 });
  await open(page, ASHA_ID, 'Written meal');
  const dialog = await convertDialog(page, 'breakfast');
  await dialog.getByRole('button', { name: /^Confirm Almond/ }).click();
  await expect(dialog.getByText('360 kcal more than written. Check the foods and amounts before you convert.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Convert breakfast' })).toBeEnabled();   // a warning, not a wall
});

test('M6: with many clients the first few show, and the search finds the rest', async ({ page }) => {
  const one = coach.tables.users.find((u) => u.id === ASHA_ID)!;
  coach.tables.users = [...coach.tables.users, ...Array.from({ length: 150 }, (_, n) => ({ ...one, id: `many-${n}`, full_name: `Client ${String(n).padStart(3, '0')}`, email: `c${n}@example.invalid` }))];
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await page.getByRole('tab', { name: 'From another client' }).click();
  const list = page.getByRole('list', { name: 'Clients' }).getByRole('listitem');
  await expect(list).toHaveCount(6);
  await page.getByRole('textbox', { name: 'Find a client' }).fill('client 14');
  await expect(list).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'Show all 10 clients' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Find a client' }).fill('client 149');
  await expect(list).toHaveText([/Client 149/]);
  await page.getByRole('textbox', { name: 'Find a client' }).fill('');
  await page.getByRole('button', { name: 'Show all 157 clients' }).click();
  await expect(list).toHaveCount(157);
});

// ------------------------------------------------------------------------------------------- re-review of 11b

/** Lets the page's timers run ahead, once it has loaded. */
const skip = (page: Page, seconds: number) => page.clock.runFor(seconds * 1000);

test('N2: a save that never gets an answer ends after 20 seconds, says it is not sure, and lets the next one go', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await page.clock.install({ time: new Date('2026-12-19T04:45:00Z') });
  await dirtyPlan(page);
  await page.route(RPC, () => {}, { times: 1 });                       // no answer, ever
  const sent = page.waitForRequest(RPC);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await sent;
  await skip(page, 19);
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  await skip(page, 2);
  await expect(page.getByRole('alert')).toContainText("Couldn't confirm that the plan was saved. Your changes are kept on this device.");
  await expect(status(page)).toHaveText(UNPUBLISHED);                  // read again: the client still has the old plan
  expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(80);
  await page.getByRole('alert').getByRole('button', { name: 'Retry' }).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(coach.writes).toEqual([payload(PRIYA_ID, rice80())]);
});

test('N2: when the save did land but its answer was lost, the page finds out', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await page.clock.install({ time: new Date('2026-12-19T04:45:00Z') });
  await dirtyPlan(page);
  await page.route(RPC, (route) => {                                    // the database saves; nobody tells the page
    const sent = route.request().postDataJSON() as { p_pointer: Row; p_meals: Row[] };
    coach.tables.meal_plans = [...coach.tables.meal_plans.filter((r) => r.user_id !== PRIYA_ID), ...sent.p_meals.map((m, n) => ({
      ...m, id: `late-${n}`, user_id: PRIYA_ID, day_of_week: 'Daily', calories_target: sent.p_pointer.calories, diet_type: sent.p_pointer.dietType, updated_at: '2026-12-19T04:45:00Z',
    }))];
  }, { times: 1 });
  const sent = page.waitForRequest(RPC);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await sent;
  await skip(page, 21);
  await expect(status(page)).toHaveText('Published 19 Dec');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  expect(await storedDraft(page, PRIYA_ID)).toBeNull();
});

test('N2: a publish is done once it is saved, also while the page is still refreshing', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  let reads = 0;
  await page.route((url) => url.pathname.endsWith('/rest/v1/meal_plans') && url.searchParams.get('user_id') === `eq.${PRIYA_ID}`, (route) => (++reads % 2 ? route.fallback() : undefined));   // read before each publish; the refresh after it hangs
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  await expect(page.getByRole('button', { name: 'Publish to Priya' })).toBeVisible();
  await expect.poll(() => reads).toBe(2);
  await amount(page, 'Rice, raw').fill('90');
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await expect.poll(() => coach.writes.length).toBe(2);
  const plan = rice80();
  plan.meals[2].items[0].quantity = 90;
  expect(coach.writes).toEqual([payload(PRIYA_ID, rice80()), payload(PRIYA_ID, plan)]);
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(await storedDraft(page, PRIYA_ID)).toBeNull();
});

/** The plan with 80 g is on its way, the coach has changed it to 90 g since, and asks to leave. */
async function leaveWithNewerEdits(page: Page, answer: 'saves' | 'fails') {
  await dirtyPlan(page);
  const release = await holdPublish(page, answer);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await amount(page, 'Rice, raw').fill('90');
  await tab(page, 'Training').click();
  await expect(prompt(page).getByRole('button', { name: 'Publish now' })).toBeEnabled();
  return release;
}
/** Where these are once what holds them has stopped moving: a menu or a question that still opens is smaller, and elsewhere. */
const boxes = async (page: Page, role: 'button' | 'menuitem', names: string[]) => {
  await page.getByRole(role, { name: names[0], exact: true }).evaluate(async (element) => {
    for (let at: Element | null = element; at; at = at.parentElement) {
      await Promise.allSettled(at.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished));
    }
  });
  return Promise.all(names.map(async (name) => ({ name, ...(await page.getByRole(role, { name, exact: true }).boundingBox())! })));
};

for (const width of [390, 1440]) {
  test(`N3: a failure that appears in the leave question moves no button (${width})`, async ({ page }) => {
    coach.allow('rpc/save_meal_plan');
    await page.setViewportSize({ width, height: 844 });
    const release = await leaveWithNewerEdits(page, 'fails');
    const before = await boxes(page, 'button', ['Discard', 'Keep for later', 'Publish now']);
    release();
    await expect(prompt(page).getByRole('alert')).toContainText("Couldn't publish.");
    await expect(prompt(page).getByRole('alert')).toBeInViewport({ ratio: 1 });
    expect(await boxes(page, 'button', ['Discard', 'Keep for later', 'Publish now'])).toEqual(before);
  });
}

test('N3: for a moment after the question changes, nothing in it publishes or throws away', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  const release = await leaveWithNewerEdits(page, 'fails');
  // Whether the two buttons can be pressed at the moment the message appears.
  // The watcher is in place before the answer is let go: after the message nothing else would wake it.
  const watcher = await page.evaluateHandle(() => ({ early: new Promise<Record<string, boolean>>((resolve) => {
    new MutationObserver((_, o) => {
      if (!document.querySelector('[role=dialog] [role=alert]')) return;
      o.disconnect();
      resolve(Object.fromEntries(Array.from(document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')).map((b) => [b.textContent!, b.disabled])));
    }).observe(document.body, { subtree: true, childList: true });
  }) }));
  release();
  expect(await watcher.evaluate(({ early }) => early)).toMatchObject({ Discard: true, 'Keep for later': false, 'Publish now': true });
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();      // and after that moment it works
  await expect(page).toHaveURL(/\/training$/);
  expect(coach.writes).toHaveLength(1);
});

for (const width of [390, 1440]) {
  test(`N5: the ⋯ menu keeps its items in place when a publish lands (${width})`, async ({ page }) => {
    coach.allow('rpc/save_meal_plan');
    await page.setViewportSize({ width, height: 844 });
    await dirtyPlan(page);
    const release = await holdPublish(page);
    await page.getByRole('button', { name: 'Publish to Priya' }).click();
    await page.getByRole('button', { name: 'More plan options' }).click();
    const items = ['Discard unpublished changes', 'Start over from a template', 'Clear plan'];
    await expect(page.getByRole('menuitem', { name: items[0] })).toBeEnabled();
    const before = await boxes(page, 'menuitem', items);
    release();
    await expect(page.getByText('Published just now · Priya will see it in the app')).toBeVisible();
    await expect(page.getByRole('menuitem', { name: items[0] })).toBeDisabled();
    expect(await boxes(page, 'menuitem', items)).toEqual(before);
  });
}

test('N5: the targets of a blank start stay open when a discarded first plan lands', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await startBlank(page, '1500', 'Vegetarian');
  await addFood(page, 'Breakfast', '2 roti');
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Neha' }).click();
  await publishAnyway(page);
  await planMenu(page, 'Discard unpublished changes');
  await page.getByRole('button', { name: 'Start blank' }).click();
  const dialog = page.getByRole('dialog', { name: 'Daily targets' });
  await dialog.getByLabel('Calories').fill('1700');
  const landed = page.waitForEvent('requestfinished', (r) => r.url().includes('save_meal_plan') && r.method() === 'POST');
  release();
  await landed;
  await page.waitForTimeout(300);
  await expect(dialog.getByLabel('Calories')).toHaveValue('1700');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(amount(page, 'Roti (wheat flour)')).toHaveValue('2');   // then the plan that Neha has now
  await expect(status(page)).toHaveText(/^Published/);
  await expect(page.getByRole('heading', { name: 'Meal plan', exact: true })).toBeFocused();
});

test('N4: once a plan is published, its diet type and targets are the client’s own', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  coach.tables.meal_plans = coach.tables.meal_plans.map((r) => (r.user_id === PRIYA_ID ? { ...r, diet_type: 'Non-Vegetarian' } : r));
  patchUser(PRIYA_ID, { active_meal_plan: JSON.stringify({ calories: 1750, dietType: 'Non-Vegetarian', protein: 110 }) });
  await open(page, NO_PLAN_ID, 'No meal plan yet');                        // Neha: no targets, no diet type
  await page.getByRole('combobox', { name: 'Diet type of the templates' }).click();
  await page.getByRole('option', { name: 'Vegetarian', exact: true }).click();
  await page.getByRole('button', { name: 'Use Option 1: ~1200 Kcals' }).click();
  await page.getByRole('button', { name: 'Publish to Neha' }).click();
  await expect(status(page)).toHaveText('Published just now · Neha will see it in the app');
  await planMenu(page, 'Start over from a template');
  await expect(page.getByText("Only the meals are used. Neha's targets and diet type stay as they are.")).toBeVisible();
  await page.getByRole('tab', { name: 'From another client' }).click();
  await page.getByRole('button', { name: 'Priya Nair' }).click();
  await page.getByRole('button', { name: "Copy Priya's plan" }).click();
  await expect(day(page)).toContainText('/ 1,200');
  await expect(page.getByRole('combobox', { name: 'Diet type', exact: true })).toHaveText('Vegetarian');
  await expect(row(page, 'Whole egg')).toContainText('Not vegetarian');
});

test('N6: a publish that fails while the next page is still loading says so, and other messages don’t replace it', async ({ page }) => {
  coach.allow('rpc/save_meal_plan', 'users');
  await dirtyPlan(page);
  const release = await holdPublish(page, 'fails');
  const loaded = await holdPageCode(page, 'CheckIns');
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await tab(page, 'Check-ins').click();
  await prompt(page).getByRole('button', { name: 'Leave now' }).click();
  await expect(page).toHaveURL(/\/check-ins$/);
  release();
  const messages = page.getByRole('region', { name: /^Notifications/ }).getByRole('status');
  await expect(messages.filter({ hasText: "Couldn't publish Priya's plan." })).toBeVisible();
  loaded();
  // Something else to say, on another client's page.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Search clients by name or email').fill('asha');
  await page.keyboard.press('Enter');
  await tab(page, 'Nutrition').click();
  await page.getByRole('button', { name: 'Copy supplements to another client' }).click();
  await page.getByRole('dialog').getByRole('checkbox').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Copy to 1 Client' }).click();
  await expect(messages.filter({ hasText: 'Supplements copied' })).toBeVisible();
  await expect(messages.filter({ hasText: "Couldn't publish Priya's plan." })).toBeVisible();
});

test('N8: a click made while the page that was left is still loading its successor is not asked about again', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  const loaded = await holdPageCode(page, 'OverviewTab');
  await page.evaluate(() => history.pushState(null, '', location.pathname.replace('nutrition', 'overview')));
  await tab(page, 'Nutrition').click();                                    // the coach is not on the plan any more: nothing to ask
  await expect(prompt(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/nutrition$/);
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  release();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  loaded();
});

// ------------------------------------------------------------------------------- what the second look at N5, N6 and N8 left

test('N5: on a narrow phone the menu moves when a publish lands: it stays at its button, and a press just then clears nothing', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await page.setViewportSize({ width: 360, height: 780 });
  await dirtyPlan(page);
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await page.getByRole('button', { name: 'More plan options' }).click();
  await expect(page.getByRole('menuitem', { name: 'Clear plan' })).toBeVisible();
  await page.getByRole('menu').evaluate((menu) => Promise.all(menu.getAnimations().map((a) => a.finished)));
  // As soon as the status has changed: how far the menu is from its button, and a press on "Clear plan", which has come under the coach's thumb.
  const watcher = await page.evaluateHandle(() => {
    const gap = () => Math.round(document.querySelector('[role=menu]')!.getBoundingClientRect().top - document.querySelector('[aria-label="More plan options"]')!.getBoundingClientRect().top);
    const before = gap();
    return { landed: new Promise<{ before: number; after: number }>((resolve) => {
      new MutationObserver((_, o) => {
        if (!document.body.textContent!.includes('Published just now')) return;
        o.disconnect();
        setTimeout(() => {
          const after = gap();
          Array.from(document.querySelectorAll<HTMLElement>('[role=menuitem]')).find((item) => item.textContent === 'Clear plan')!.click();
          resolve({ before, after });
        }, 100);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    }) };
  });
  release();
  const { before, after } = await watcher.evaluate(({ landed }) => landed);
  expect(after).toBe(before);
  await page.waitForTimeout(800);
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await page.getByRole('menuitem', { name: 'Clear plan' }).click();        // and after that moment it works
  await expect(page.getByText('Plan cleared.')).toBeVisible();
});

test('N6: a publish that fails just after "Leave now", before the page has changed, says so', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page, 'fails');
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await tab(page, 'Check-ins').click();
  // The answer comes in while the question is closing.
  await page.exposeFunction('answerNow', release);
  await page.evaluate(() => document.addEventListener('click', () => { void (window as unknown as { answerNow: () => void }).answerNow(); }, true));
  await prompt(page).getByRole('button', { name: 'Leave now' }).click();
  await expect(page).toHaveURL(/\/check-ins$/);
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText("Couldn't publish Priya's plan.");
});

test('R1: once a plan is published, the message that it couldn’t be goes', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await dirtyPlan(page);
  const release = await holdPublish(page, 'fails');
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await tab(page, 'Training').click();
  await prompt(page).getByRole('button', { name: 'Leave now' }).click();
  await expect(page).toHaveURL(/\/training$/);
  release();
  const messages = page.getByRole('region', { name: /^Notifications/ });
  await expect(messages).toContainText("Couldn't publish Priya's plan.");
  await page.unroute(RPC);
  await tab(page, 'Nutrition').click();
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  await expect(messages).not.toContainText("Couldn't publish");
});

test('R2: a second press on "Keep for later" still leaves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });             // the question takes a moment to close
  await dirtyPlan(page);
  await tab(page, 'Training').click();
  await prompt(page).getByRole('button', { name: 'Keep for later' }).evaluate((button: HTMLElement) => { button.click(); setTimeout(() => button.click(), 40); });
  await expect(page).toHaveURL(/\/training$/);
  await expect(prompt(page)).toHaveCount(0);
});

test('R3: Back while the question is open takes the question away too, also when the page it goes to is still loading', async ({ page }) => {
  await dirtyPlan(page);
  const loaded = await holdPageCode(page, 'CheckIns');
  await page.evaluate(() => { const here = location.pathname; history.replaceState(null, '', here.replace('nutrition', 'check-ins')); history.pushState(null, '', here); });
  await tab(page, 'Training').click();
  await expect(prompt(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/check-ins$/);
  await expect(prompt(page)).toHaveCount(0);
  await tab(page, 'Nutrition').click();                                    // the page is not locked, and the changes are kept
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await tab(page, 'Training').click();                                     // and the question works again
  await prompt(page).getByRole('button', { name: 'Keep for later' }).click();
  await expect(page).toHaveURL(/\/training$/);
  loaded();
});
