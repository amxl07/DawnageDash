/**
 * Drives the real meal plan builder against the fake Supabase (Task 11, ruling T11-14).
 * Every test ends with `noOtherWrites`: only the writes it names may have been made.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { toPointer, toSaveMeals } from '../../client/src/lib/nutrition/plan-io';
import type { MealPlanDraft } from '../../client/src/lib/nutrition/types';
import { itemFromFood, unitOptions } from '../../client/src/lib/nutrition/units';
import { foods } from '../fixtures/meal-plan-asha';
import { FAKE_SUPABASE, fakeSupabase, type FakeWrite } from './fake-supabase';
import { ASHA_ID, ITEM_PLAN, NOW, PRIYA_ID, authSession, clientId } from './fixtures';

const DRAFT_KEY = `dawnage-meal-draft:${PRIYA_ID}`;
const NO_PLAN_ID = clientId(6);   // Neha Kapoor: no meal plan
const RPC = '**/rest/v1/rpc/save_meal_plan';

let errors: string[];
let writes: FakeWrite[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  writes = (await fakeSupabase(page, 'coach')).writes;
  await page.addInitScript((session) => {
    localStorage.setItem('sb-preview-auth-token', JSON.stringify(session));
    // Records every change to a stored draft, so a test can say that nothing was written.
    const log: string[] = [];
    (window as unknown as { draftWrites: string[] }).draftWrites = log;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('dawnage-meal-draft')) log.push(key);
      return set.call(this, key, value);
    };
  }, authSession('coach'));
});
test.afterEach(() => expect(errors, 'page errors').toEqual([]));

const open = async (page: Page, id: string, ready: string | RegExp) => {
  await page.goto(`/clients/${id}/nutrition`);
  await expect(page.getByText(ready).first()).toBeVisible();
};
const openItemPlan = (page: Page) => open(page, PRIYA_ID, '124 kcal under');

const meal = (page: Page, key: string) => page.getByTestId(`meal-${key}`);
const row = (scope: Page | Locator, food: string) => scope.getByRole('group', { name: food, exact: true });
const amount = (scope: Page | Locator, food: string) => scope.getByRole('spinbutton', { name: `Amount of ${food}` });
const addField = (page: Page, label: string) => page.getByRole('combobox', { name: `Add food to ${label}` });
const day = (page: Page) => page.getByTestId('target-calories');
const status = (page: Page) => page.getByRole('region', { name: 'Meal plan', exact: true }).getByRole('status');
const publishButton = (page: Page) => page.getByRole('button', { name: 'Publish to Priya' });
const stored = (page: Page): Promise<MealPlanDraft | null> => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), DRAFT_KEY);
const draftWrites = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { draftWrites: string[] }).draftWrites);
const kcalOf = async (scope: Locator) => Number((await scope.innerText()).replace(/[^\d]/g, ''));

/** Presses Tab through the whole page once, focusing and blurring everything on the way. */
async function tabThrough(page: Page) {
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 140; i++) await page.keyboard.press('Tab');
}

test('opening and tabbing through a saved plan changes nothing', async ({ page }) => {
  await openItemPlan(page);
  await expect(day(page)).toContainText('1,626 / 1,750');
  await expect(page.getByTestId('target-protein')).toContainText('13 g under');
  await expect(status(page)).toHaveText('Published 12 Dec');
  await expect(page.getByLabel('Verified food')).toHaveCount(14);
  await tabThrough(page);
  await expect(status(page)).toHaveText('Published 12 Dec');
  await expect(publishButton(page)).toHaveAttribute('aria-disabled', 'true');
  expect(await draftWrites(page)).toEqual([]);
  expect(writes).toEqual([]);
});

test('typing "2 roti" and Enter adds the food with its amount selected', async ({ page }) => {
  await openItemPlan(page);
  const snack = meal(page, 'evening_snack');
  await addField(page, 'Evening snack').click();
  await page.keyboard.type('2');
  await page.waitForTimeout(300);
  await expect(snack.getByRole('option')).toHaveCount(0);           // an amount alone finds nothing, and says nothing
  await expect(snack.getByText(/No foods match/)).toHaveCount(0);
  await page.keyboard.type(' roti');
  await expect(row(snack, 'Roti (wheat flour)')).toHaveCount(0);   // nothing is added until Enter
  await expect(snack.getByRole('option').first()).toContainText('2 roti · 210 kcal · P 5.4 g');
  await expect(snack.getByRole('option').first()).toContainText('Enter to add');
  await page.keyboard.press('Enter');
  await expect(amount(snack, 'Roti (wheat flour)')).toHaveValue('2');
  await expect(amount(snack, 'Roti (wheat flour)')).toBeFocused();
  await expect(day(page)).toContainText('1,836');
  await expect(day(page)).toContainText('On target (+86 kcal)');
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  await page.keyboard.type('3');                                    // the amount was selected, so typing replaces it
  await expect(amount(snack, 'Roti (wheat flour)')).toHaveValue('3');
  await expect(day(page)).toContainText('1,941');
  // Enter right after typing, before the list has caught up, still adds what was typed.
  await addField(page, 'Dinner').click();
  await page.keyboard.type('low fat paneer 100 g');
  await page.keyboard.press('Enter');
  await expect(amount(meal(page, 'dinner'), 'Low fat paneer')).toHaveValue('100');
  expect(writes).toEqual([]);
});

test('search hides foods outside the diet, shows them on request, and Escape closes the list', async ({ page }) => {
  await openItemPlan(page);
  const lunch = meal(page, 'lunch');
  const field = addField(page, 'Lunch');
  await field.click();
  await expect(lunch.getByRole('listbox', { name: 'Foods you use often here' }).getByRole('option')).toHaveCount(4);
  await field.fill('chicken');
  await expect(lunch.getByText('No foods match “chicken”.')).toBeVisible();
  await expect(lunch.getByRole('option')).toHaveText(['Show all foods', 'Add “chicken” as a custom food']);
  await field.press('Enter');                                        // no food matched, so Enter does nothing
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await field.press('ArrowDown');
  await field.press('Enter');
  await expect(lunch.getByRole('option', { name: /Chicken breast, raw/ })).toContainText('Not eggetarian');
  await field.press('Escape');
  await expect(lunch.getByRole('option')).toHaveCount(0);
  expect(await draftWrites(page)).toEqual([]);
  // One click on a usual food adds it in its usual amount.
  await field.fill('');
  await lunch.getByRole('option', { name: /Rice, raw/ }).click();
  await expect(amount(lunch, 'Rice, raw')).toHaveCount(2);
  await expect(amount(lunch, 'Rice, raw').last()).toHaveValue('60');
});

test('amounts change by typing and with the arrow keys', async ({ page }) => {
  await openItemPlan(page);
  const rice = amount(page, 'Rice, raw');
  await rice.click();
  await page.keyboard.type('80');
  await expect(day(page)).toContainText('1,697');
  await rice.press('ArrowUp');
  await expect(rice).toHaveValue('90');
  await rice.press('ArrowDown');
  await rice.press('ArrowDown');
  await expect(rice).toHaveValue('70');
  await expect(row(page, 'Rice, raw').getByTestId('item-kcal')).toHaveText('248 kcal');
  await page.getByRole('button', { name: 'More Whole egg' }).click();
  await expect(amount(page, 'Whole egg')).toHaveValue('3');
  await page.getByRole('button', { name: 'Less Whole egg' }).click();
  await expect(amount(page, 'Whole egg')).toHaveValue('2');
});

test('changing the unit keeps the food and barely moves the calories', async ({ page }) => {
  await openItemPlan(page);
  const dal = row(page, 'Masoor dal, cooked');
  const before = await kcalOf(day(page).locator('.font-display'));
  await page.getByRole('combobox', { name: 'Unit for Masoor dal, cooked' }).click();
  await page.getByRole('option', { name: 'g', exact: true }).click();
  await expect(amount(page, 'Masoor dal, cooked')).toHaveValue('150');
  await expect(dal.getByTestId('item-kcal')).toHaveText('237 kcal');
  await page.getByRole('combobox', { name: 'Unit for Low fat milk' }).click();
  await page.getByRole('option', { name: 'glass' }).click();
  await expect(amount(page, 'Low fat milk')).toHaveValue('1');
  await expect(row(page, 'Low fat milk')).toContainText('= 200 ml');
  expect(Math.abs((await kcalOf(day(page).locator('.font-display'))) - before)).toBeLessThanOrEqual(2);
});

test('scaling leaves a locked food alone, and Undo puts everything back', async ({ page }) => {
  await openItemPlan(page);
  const lock = page.getByRole('button', { name: 'Lock amount of Rice, raw' });
  await lock.click();
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Scale to target' }).click();
  const preview = page.getByRole('region', { name: 'Scale to 1,750 kcal' });
  await expect(preview.getByTestId('scale-summary')).toHaveText(/^1,626 → 1,7\d\d kcal \(\+\d+%\)\. Protein 97 → \d+ g\.$/);
  await expect(preview.getByRole('listitem').filter({ hasText: 'Low fat milk' })).toContainText('200 ml →');
  await expect(preview.getByRole('listitem').filter({ hasText: 'Rice, raw' })).toHaveCount(0);
  await expect(amount(page, 'Low fat milk')).toHaveValue('200');      // nothing changes before Apply
  await preview.getByRole('button', { name: 'Apply' }).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  await expect(amount(page, 'Low fat milk')).not.toHaveValue('200');
  await expect(day(page)).toContainText('On target');
  await expect(page.getByText('Plan scaled to target.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(amount(page, 'Low fat milk')).toHaveValue('200');
  await expect(day(page)).toContainText('124 kcal under');
  await expect(lock).toHaveAttribute('aria-pressed', 'true');
  await lock.click();
  await expect(status(page)).toHaveText('Published 12 Dec');          // locking and unlocking leaves no trace
});

test('an edit after scaling ends the undo, so it can never be thrown away', async ({ page }) => {
  await openItemPlan(page);
  await page.getByRole('button', { name: 'Scale to target' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  await amount(page, 'Whole egg').click();
  await page.keyboard.type('1');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
});

test('one meal scales to its own calories', async ({ page }) => {
  await openItemPlan(page);
  const lunch = meal(page, 'lunch');
  await page.getByRole('button', { name: 'More options for Lunch' }).click();
  await page.getByRole('menuitem', { name: 'Scale this meal to … kcal' }).click();
  await expect(page.getByLabel('Calories for lunch')).toBeFocused();
  await page.keyboard.type('700');
  await expect(lunch.getByTestId('scale-summary')).toContainText('539 →');
  await lunch.getByRole('button', { name: 'Apply' }).click();
  const kcal = await kcalOf(lunch.getByTestId('meal-kcal'));
  expect(Math.abs(kcal - 700)).toBeLessThanOrEqual(35);
  await expect(meal(page, 'dinner').getByTestId('meal-kcal')).toHaveText('308 kcal');
  await lunch.getByRole('button', { name: 'Undo' }).click();
  await expect(lunch.getByTestId('meal-kcal')).toHaveText('539 kcal');
});

test('an emptied amount keeps its last value, however it was emptied', async ({ page }) => {
  await openItemPlan(page);
  const milk = amount(page, 'Low fat milk');
  await milk.fill('');
  await expect(day(page)).toContainText('1,626');
  await milk.blur();
  await expect(milk).toHaveValue('200');
  await milk.focus();
  await page.keyboard.press('End');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');   // 200, 20, 2, empty
  await expect(milk).toHaveValue('');
  await milk.blur();
  await expect(milk).toHaveValue('200');
  await milk.fill('0');
  await milk.blur();
  await expect(milk).toHaveValue('200');
  await expect(status(page)).toHaveText('Published 12 Dec');
});

test('the keyboard: Tab, Enter, → and Delete', async ({ page }) => {
  await openItemPlan(page);
  const breakfast = meal(page, 'breakfast');
  await amount(page, 'Whole egg').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', { name: 'Unit for Whole egg' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(amount(page, 'Wheat bread')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(amount(page, 'Low fat milk')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(addField(page, 'Breakfast')).toBeFocused();
  await page.keyboard.press('Escape');
  // The rest of the row, from the unit.
  await page.getByRole('combobox', { name: 'Unit for Whole egg' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Lock amount of Whole egg' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Lock amount of Whole egg' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'More options for Whole egg' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');                                   // remove
  await expect(row(breakfast, 'Whole egg')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove Wheat bread' })).toBeFocused();
  // Delete in an emptied amount removes the row.
  await amount(page, 'Wheat bread').focus();
  await page.keyboard.press('Delete');
  await expect(row(breakfast, 'Wheat bread')).toHaveCount(1);
  await page.keyboard.press('Delete');
  await expect(row(breakfast, 'Wheat bread')).toHaveCount(0);
  await expect(amount(page, 'Low fat milk')).toBeFocused();
});

test('replace, duplicate and the default title', async ({ page }) => {
  await openItemPlan(page);
  const lunch = meal(page, 'lunch');
  await page.getByRole('button', { name: 'More options for Curd (dahi)' }).click();
  await page.getByRole('menuitem', { name: 'Replace food…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Replace Curd (dahi)' });
  await expect(dialog.getByRole('combobox')).toBeFocused();
  await page.keyboard.type('milk');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('status').last()).toContainText('Protein 3.8 → 3.3 g (−0.5 g)');
  expect(await draftWrites(page)).toEqual([]);                           // not replaced yet
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await expect(row(lunch, 'Curd (dahi)')).toHaveCount(0);
  await expect(amount(lunch, 'Low fat milk')).toHaveValue('100');
  await expect(amount(lunch, 'Low fat milk')).toBeFocused();

  await page.getByRole('button', { name: 'More options for Banana' }).click();
  await page.getByRole('menuitem', { name: 'Dinner' }).click();
  await expect(row(meal(page, 'dinner'), 'Banana')).toHaveCount(1);
  await expect(page.getByText('Banana copied to dinner', { exact: true })).toBeVisible();

  const title = page.getByRole('textbox', { name: 'Breakfast title' });
  await expect(title).toHaveValue('Eggs on toast with milk');
  await title.fill('');
  await title.blur();
  await expect(title).toHaveValue('Whole egg and Wheat bread');
});

test('"Refresh numbers" is the only thing that takes new food values', async ({ page }) => {
  await page.route(`${FAKE_SUPABASE}/rest/v1/food_items**`, async (route) => {
    const response = foodRows().map((f) => (f.id === 'f-rice' ? { ...f, calories: 400 } : f));
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: response });
  });
  await openItemPlan(page);
  const rice = row(page, 'Rice, raw');
  await expect(rice).toContainText('Food values updated');
  await expect(rice.getByTestId('item-kcal')).toHaveText('213 kcal');
  await expect(status(page)).toHaveText('Published 12 Dec');
  await rice.getByRole('button', { name: 'Refresh numbers' }).click();
  await expect(rice.getByTestId('item-kcal')).toHaveText('240 kcal');
  await expect(rice).not.toContainText('Food values updated');
  await expect(amount(page, 'Rice, raw')).toBeFocused();
});
const foodRows = () => Object.values(foods).map((f) => ({ ...f, hidden: false }));

test('allergies are marked in words, and an unreadable answer is not "none"', async ({ page }) => {
  const answer = (answers: string) => page.route(`${FAKE_SUPABASE}/rest/v1/onboarding_questionnaire**`, (route) =>
    route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: [{ answers }] }));
  await answer(JSON.stringify({ q64: 'Allergic to almonds and milk', v2_digestion: 'Yes', q84: 4 }));
  await openItemPlan(page);
  await expect(row(page, 'Almonds')).toContainText('Check allergy: almonds');
  await expect(row(page, 'Low fat milk')).toContainText('Check allergy: milk');
  await expect(page.getByRole('region', { name: 'About Priya' })).toContainText('Bloating 4 of 5');
  await answer('not json');
  await page.reload();
  await expect(page.getByText('124 kcal under')).toBeVisible();
  await expect(page.getByRole('region', { name: 'About Priya' })).toContainText("Couldn't read allergies");
});

test('a custom food is saved to the coach’s list, unverified, and added', async ({ page }) => {
  await openItemPlan(page);
  const snack = meal(page, 'evening_snack');
  await addField(page, 'Evening snack').fill('2 besan chilla');
  await snack.getByRole('option', { name: 'Add “2 besan chilla” as a custom food' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a custom food' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Besan chilla');
  await dialog.getByRole('button', { name: 'Add food' }).click();
  await expect(dialog.getByText('Enter a number, 0 or more.')).toHaveCount(4);
  await expect(dialog.getByLabel('Calories')).toBeFocused();              // the first thing to fix
  await dialog.getByLabel('Calories').fill('190');
  await dialog.getByLabel('Protein').fill('9.5');
  await dialog.getByLabel('Carbs').fill('24');
  await dialog.getByLabel('Fat').fill('6');
  await dialog.getByLabel('Diet').click();
  await page.getByRole('option', { name: 'Vegetarian', exact: true }).click();
  await dialog.getByLabel('Unit (optional)').fill('chilla');
  await dialog.getByLabel('Weight of one unit').fill('60');
  await dialog.getByRole('button', { name: 'Add food' }).click();
  await expect(amount(snack, 'Besan chilla')).toHaveValue('2');
  await expect(amount(snack, 'Besan chilla')).toBeFocused();
  await expect(addField(page, 'Evening snack')).toHaveValue('');
  await expect(row(snack, 'Besan chilla')).toContainText('unverified');
  await expect(row(snack, 'Besan chilla')).toContainText('= 120 g');
  expect(writes).toEqual([{ table: 'food_items', method: 'POST', body: expect.objectContaining({
    name: 'Besan chilla', serving_size: 100, serving_unit: 'g', calories: 190, protein: 9.5, carbs: 24, fats: 6, diet_tag: 'veg', verified: false,
    coach_id: authSession('coach').user.id, portions: [{ label: 'chilla', base_amount: 60, grams: 60 }],
  }) }]);
});

test('targets: calories cannot be emptied, protein can be suggested', async ({ page }) => {
  await openItemPlan(page);
  await page.getByRole('button', { name: 'Edit targets' }).click();
  const dialog = page.getByRole('dialog', { name: 'Daily targets' });
  const calories = dialog.getByLabel('Calories');
  await calories.fill('');
  await dialog.getByRole('button', { name: 'Save targets' }).click();
  await expect(dialog.getByText('Enter the calories for the day, for example 1750.')).toBeVisible();
  await expect(day(page)).toContainText('/ 1,750');
  await calories.fill('1730');
  await calories.press('ArrowUp');
  await expect(calories).toHaveValue('1750');
  await calories.press('ArrowDown');
  await expect(calories).toHaveValue('1700');
  await dialog.getByRole('button', { name: 'Suggest 105 g' }).click();
  await dialog.getByLabel('Fat (optional)').fill('35');
  await dialog.getByRole('button', { name: 'Save targets' }).click();
  await expect(day(page)).toContainText('/ 1,700');
  await expect(page.getByTestId('target-protein')).toContainText('/ 105 g');
  await expect(page.getByText('On target', { exact: true })).toBeVisible();   // fat, 35 of 35 g
  await expect(page.getByRole('button', { name: 'Edit targets' })).toBeFocused();
});

test('an unpublished change survives a reload', async ({ page }) => {
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  expect((await stored(page))?.meals[2].items[0].quantity).toBe(80);
  await page.reload();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  // Discarding can be taken back too.
  await page.getByRole('button', { name: 'More plan options' }).click();
  await page.getByRole('menuitem', { name: 'Discard unpublished changes' }).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  expect(await stored(page)).toBeNull();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
});

/** The plan the tests publish: rice 80 g, and 2 roti added to the evening snack. */
function editedPlan(): MealPlanDraft {
  const plan = structuredClone(ITEM_PLAN);
  plan.meals[2].items[0].quantity = 80;
  plan.meals[3].items.push(itemFromFood(foods.roti, unitOptions(foods.roti).find((u) => u.id === 'roti')!, 2));
  return plan;
}
const payload = (plan: MealPlanDraft) => JSON.parse(JSON.stringify({ p_client: PRIYA_ID, p_pointer: JSON.parse(toPointer(plan)), p_meals: toSaveMeals(plan) }));
async function makeEdits(page: Page) {
  await amount(page, 'Rice, raw').fill('80');
  await addField(page, 'Evening snack').fill('2 roti');
  await addField(page, 'Evening snack').press('Enter');
  await expect(amount(meal(page, 'evening_snack'), 'Roti (wheat flour)')).toHaveValue('2');
}

test('publishing sends the exact plan and clears the unpublished state', async ({ page }) => {
  await openItemPlan(page);
  await makeEdits(page);
  await publishButton(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(writes).toEqual([{ table: 'rpc/save_meal_plan', method: 'POST', body: payload(editedPlan()) }]);
  await expect(publishButton(page)).toHaveAttribute('aria-disabled', 'true');
  expect(await stored(page)).toBeNull();
  await page.reload();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(status(page)).toHaveText('Published 19 Dec');
  expect(await stored(page)).toBeNull();
});

test('a saved plan is never called unpublished, even when the refresh after it fails', async ({ page }) => {
  await openItemPlan(page);
  await makeEdits(page);
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_plans**`, (route) => route.abort('failed'));
  await publishButton(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  expect(await stored(page)).toBeNull();
});

test('a failed publish keeps the changes and offers Retry', async ({ page }) => {
  await openItemPlan(page);
  await makeEdits(page);
  await page.route(RPC, (route) => route.abort('failed'));
  await publishButton(page).click();
  await expect(page.getByRole('alert')).toContainText("Couldn't publish. Your changes are kept on this device.");
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  expect((await stored(page))?.meals[2].items[0].quantity).toBe(80);
  expect(writes).toEqual([]);
  await page.unroute(RPC);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(publishButton(page)).toBeFocused();
  expect(writes).toEqual([{ table: 'rpc/save_meal_plan', method: 'POST', body: payload(editedPlan()) }]);
});

test('says so when the browser cannot keep the changes', async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('dawnage-meal-draft')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  });
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  await expect(status(page)).toHaveText('Unpublished changes · not saved on this device');
});

test('a written plan shows its saved text and numbers, and opening it writes nothing', async ({ page }) => {
  await open(page, ASHA_ID, 'Written meal');
  await expect(day(page)).toContainText('1,564 / 1,600');
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  const breakfast = meal(page, 'breakfast');
  await expect(breakfast).toContainText('Wheat Bread (2 pcs), Egg Whites (6 pcs), Whole Eggs (1 pcs), Vegetables (100g)');
  await expect(breakfast).toContainText('P 36 · C 33 · F 8');
  await expect(breakfast.getByTestId('meal-kcal')).toHaveText('340 kcal');
  await expect(status(page)).toHaveText('Published 10 Dec');
  await tabThrough(page);
  await page.getByRole('button', { name: 'Scale to target' }).click();
  await expect(page.getByText('Written meals keep their saved numbers, so there is nothing to scale.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply' })).toHaveCount(0);
  await expect(page.getByText('Unpublished changes')).toHaveCount(0);
  expect(await draftWrites(page)).toEqual([]);
  expect(writes).toEqual([]);
});

test('a client without a plan starts blank, with the targets first', async ({ page }) => {
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  expect(await draftWrites(page)).toEqual([]);
  await page.getByRole('button', { name: 'Start blank' }).click();
  const dialog = page.getByRole('dialog', { name: 'Daily targets' });
  await dialog.getByLabel('Calories').fill('1500');
  await dialog.getByRole('button', { name: 'Save targets' }).click();
  await expect(day(page)).toContainText('0 / 1,500');
  await expect(page.getByText('No foods yet')).toHaveCount(5);
  // A blank plan is vegetarian until the coach says otherwise, so eggs are hidden first.
  await addField(page, 'Breakfast').fill('2 eggs');
  await expect(page.getByText('No foods match “2 eggs”.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Diet type' }).click();
  await page.getByRole('option', { name: 'Eggetarian' }).click();
  await addField(page, 'Breakfast').click();
  await expect(meal(page, 'breakfast').getByRole('option').first()).toContainText('Whole egg');
  await addField(page, 'Breakfast').press('Enter');
  await expect(day(page)).toContainText('144 / 1,500');
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  expect(writes).toEqual([]);
});

test('a plan that cannot be read offers Retry', async ({ page }) => {
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_plans**`, (route) => route.abort('failed'));
  await open(page, PRIYA_ID, "Couldn't load the meal plan");
  await page.unroute(`${FAKE_SUPABASE}/rest/v1/meal_plans**`);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('124 kcal under')).toBeVisible();
});
