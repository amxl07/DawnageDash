/**
 * Drives the real meal plan builder against the fake Supabase (Task 11, ruling T11-14).
 * A test fails when the page writes to a table the test didn't name with `allow`.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { toPointer, toSaveMeals } from '../../client/src/lib/nutrition/plan-io';
import type { MealPlanDraft } from '../../client/src/lib/nutrition/types';
import { itemFromFood, unitOptions } from '../../client/src/lib/nutrition/units';
import { foods } from '../fixtures/meal-plan-asha';
import { FAKE_SUPABASE, type FakeWrite } from './fake-supabase';
import { ASHA_ID, ITEM_PLAN, PRIYA_ID, authSession, type Row } from './fixtures';
import { NO_PLAN_ID, RPC, addField, addFood, amount, coachPage, day, draftKey, draftWrites, meal, open, publishAnyway, row, startBlank, status, storedDraft } from './meal-page';

const DRAFT_KEY = draftKey(PRIYA_ID);
const coach = coachPage();
const { allow } = coach;
let writes: FakeWrite[];
let tables: Record<string, Row[]>;
test.beforeEach(() => { ({ writes, tables } = coach); });

const openItemPlan = (page: Page) => open(page, PRIYA_ID, '124 kcal under');
const publishButton = (page: Page) => page.getByRole('button', { name: 'Publish to Priya' });
const stored = (page: Page) => storedDraft(page, PRIYA_ID);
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
  allow('food_items');
  await openItemPlan(page);
  const snack = meal(page, 'evening_snack');
  await addField(page, 'Evening snack').fill('2 besan chilla');
  await snack.getByRole('option', { name: 'Add “2 besan chilla” as a custom food' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a custom food' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Besan chilla');
  await expect(dialog.getByLabel('Unit (optional)')).toHaveAttribute('placeholder', 'cup');   // the custom food dialog suggests cup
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
  allow('rpc/save_meal_plan');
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
  allow('rpc/save_meal_plan');
  await openItemPlan(page);
  await makeEdits(page);
  // The plan is read once before it is sent; from then on every read fails.
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_plans**`, (route) => (writes.length === 0 ? route.fallback() : route.abort('failed')));
  await publishButton(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  expect(await stored(page)).toBeNull();
});

test('a failed publish keeps the changes and offers Retry', async ({ page }) => {
  allow('rpc/save_meal_plan');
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

test('a client without a plan starts blank, with the targets and the diet type first', async ({ page }) => {
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await page.getByRole('button', { name: 'Start blank' }).click();
  const dialog = page.getByRole('dialog', { name: 'Daily targets' });
  await expect(dialog.getByLabel('Calories')).toHaveValue('');       // nobody has chosen any, so none are filled in
  await dialog.getByRole('button', { name: 'Save targets' }).click();
  await expect(dialog.getByText('Choose a diet type, so the diet warnings work.')).toBeVisible();
  await expect(dialog.getByText('Enter the calories for the day, for example 1750.')).toBeVisible();
  await expect(dialog.getByLabel('Diet type')).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('No meal plan yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start blank' })).toBeFocused();
  expect(await draftWrites(page)).toEqual([]);
  await startBlank(page, '1500', 'Vegetarian');
  await expect(day(page)).toContainText('0 / 1,500');
  await expect(page.getByText('No foods yet')).toHaveCount(5);
  await expect(page.getByRole('heading', { name: 'Meal plan', exact: true })).toBeFocused();
  // The plan is vegetarian, so eggs are hidden until the coach changes that.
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

// ------------------------------------------------------------------------------------------- fix round 1 (task 11a review)

/** Changes this page's copy of one food. */
const changeFood = (id: string, patch: Row) => { tables.food_items = tables.food_items.map((f) => (f.id === id ? { ...f, ...patch } : f)); };
const pickDiet = async (page: Page, diet: string) => {
  await page.getByRole('combobox', { name: 'Diet type' }).click();
  await page.getByRole('option', { name: diet, exact: true }).click();
};
const answers = (value: object) => {
  tables.onboarding_questionnaire = tables.onboarding_questionnaire.map((r) => (r.user_id === PRIYA_ID ? { ...r, answers: JSON.stringify(value) } : r));
};
/** Clearing a field and leaving it must give back exactly the amount the row shows, and typing must replace it. */
async function keepsItsOwnAmount(field: Locator, value: string) {
  await expect(field).toHaveValue(value);
  await field.focus();
  await field.press('Backspace');
  await expect(field).toHaveValue('');
  await field.blur();
  await expect(field).toHaveValue(value);
}

test('C1: after a keyboard Delete the next food keeps its own amount', async ({ page }) => {
  await openItemPlan(page);
  const bread = amount(page, 'Wheat bread');
  const milk = amount(page, 'Low fat milk');
  await bread.focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Delete');
  await expect(milk).toBeFocused();
  await page.keyboard.press('Backspace');                       // the amount is selected, so one key empties it
  await expect(milk).toHaveValue('');
  await page.keyboard.press('Tab');
  await expect(milk).toHaveValue('200');
  await amount(page, 'Whole egg').focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Delete');
  await expect(milk).toBeFocused();
  await page.keyboard.type('150');
  await page.keyboard.press('Tab');
  await expect(milk).toHaveValue('150');
  await expect(row(page, 'Low fat milk').getByTestId('item-kcal')).toHaveText('90 kcal');
});

test('C1: after "Refresh numbers" with a new base unit the field holds the new amount', async ({ page }) => {
  // The plan was saved when eggs were measured in pieces; the food list now has them in grams.
  const piece = { food_id: 'f-egg', food_name: 'Whole egg', quantity: 2, unit: 'pcs', unit_plural: 'pcs', unit_base_amount: 1, unit_grams: 50, unit_step: 1,
    base: { serving_size: 1, serving_unit: 'pcs', calories: 72, protein: 6.3, carbs: 0.4, fats: 4.8 } };
  const plan = structuredClone(ITEM_PLAN);
  plan.meals[0].items[0] = piece;
  const saved = toSaveMeals(plan);
  tables.meal_plans = tables.meal_plans.map((r) => (r.user_id === PRIYA_ID && r.meal_type === 'Breakfast' ? { ...r, ...saved[0] } : r));
  changeFood('f-egg', { portions: [] });
  await openItemPlan(page);
  const eggs = amount(page, 'Whole egg');
  for (const then of ['clear', 'type'] as const) {
    await expect(eggs).toHaveValue('2');
    await page.getByRole('button', { name: 'Refresh numbers' }).click();
    await expect(eggs).toHaveValue('100');
    await expect(eggs).toBeFocused();
    if (then === 'clear') await page.keyboard.press('Backspace'); else await page.keyboard.type('150');
    await page.keyboard.press('Tab');
    await expect(eggs).toHaveValue(then === 'clear' ? '100' : '150');
    if (then === 'clear') {
      await page.getByRole('button', { name: 'More plan options' }).click();
      await page.getByRole('menuitem', { name: 'Discard unpublished changes' }).click();
    }
  }
});

test('C1: every other way a row changes leaves each amount its own', async ({ page }) => {
  await openItemPlan(page);
  const breakfast = meal(page, 'breakfast');
  const lunch = meal(page, 'lunch');
  const milk = amount(breakfast, 'Low fat milk');
  // Arrow keys: the new amount is selected, so typing replaces it.
  await milk.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('90');
  await expect(milk).toHaveValue('90');
  await milk.fill('200');
  // Removed with the mouse.
  await page.getByRole('button', { name: 'Remove Wheat bread' }).click();
  await keepsItsOwnAmount(milk, '200');
  // Duplicate, into a meal and next to its own rows.
  await page.getByRole('button', { name: 'More options for Rice, raw' }).click();
  await page.getByRole('menuitem', { name: 'Breakfast' }).click();
  await expect(lunch.getByRole('button', { name: 'More options for Rice, raw' })).toBeFocused();   // the menu gives the focus back a moment after it closes
  await keepsItsOwnAmount(amount(breakfast, 'Rice, raw'), '60');
  await keepsItsOwnAmount(milk, '200');
  // Replace: focus goes to the new food's amount.
  await page.getByRole('button', { name: 'More options for Curd (dahi)' }).click();
  await page.getByRole('menuitem', { name: 'Replace food…' }).click();
  await expect(page.getByRole('dialog').getByRole('combobox')).toBeFocused();
  await page.keyboard.type('low fat paneer');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Replace' }).click();
  const paneer = amount(lunch, 'Low fat paneer');
  await expect(paneer).toBeFocused();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await expect(paneer).toHaveValue('35');
  // Scale, then Undo.
  await page.getByRole('button', { name: 'Edit targets' }).click();
  await page.getByLabel('Calories').fill('2400');
  await page.getByRole('button', { name: 'Save targets' }).click();
  await page.getByRole('button', { name: 'Scale to target' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(milk).not.toHaveValue('200');
  const scaled = await milk.inputValue();
  await page.getByRole('button', { name: 'Undo' }).click();
  await keepsItsOwnAmount(milk, '200');
  await page.getByRole('button', { name: 'Scale to target' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await keepsItsOwnAmount(milk, scaled);
});

test('I1: a hidden food keeps its warnings but is never offered again', async ({ page }) => {
  changeFood('f-egg', { hidden: true });
  changeFood('f-almonds', { hidden: true });                    // "badam" is one of its other names
  answers({ q64: 'badam' });
  await openItemPlan(page);
  await expect(row(page, 'Almonds')).toContainText('Check allergy: badam');
  await pickDiet(page, 'Vegetarian');
  await expect(row(page, 'Whole egg')).toContainText('Not vegetarian');
  await pickDiet(page, 'Eggetarian');
  const snack = meal(page, 'mid_morning_snack');
  await addField(page, 'Mid-morning snack').click();
  await expect(snack.getByRole('option')).toHaveText([/^Banana/]);  // not in "often used"
  await addField(page, 'Mid-morning snack').fill('almond');
  await expect(snack.getByText('No foods match “almond”.')).toBeVisible();
});

const CREDIT = 'Food data: USDA FoodData Central; Indian Nutrient Databank (Vijayakumar et al., 2024).';

test('the search shows the source label and the credit line', async ({ page }) => {
  await openItemPlan(page);
  const snack = meal(page, 'evening_snack');
  await expect(addField(page, 'Evening snack')).toHaveAttribute('placeholder', 'Add food — try “2 slices bread” or “chicken breast 150 g”');
  await addField(page, 'Evening snack').click();
  await expect(snack.getByText(CREDIT)).toHaveCount(0);                 // only with foods to credit
  for (const [text, food, source] of [['rice', 'Rice, raw', 'USDA'], ['masoor', 'Masoor dal, cooked', 'INDB'], ['mixed veg', 'Mixed vegetables', 'Dawnage recipe'], ['tofu', 'Tofu', null]] as const) {
    await addField(page, 'Evening snack').fill(text);
    const first = snack.getByRole('option').first();
    await expect(first).toContainText(food);
    if (source) await expect(first.getByText(`Source: ${source}`)).toBeVisible();
    else await expect(first.getByText(/Source:/)).toHaveCount(0);
    await expect(snack.getByText(CREDIT)).toBeVisible();
  }
  await addField(page, 'Evening snack').fill('2 slices bread');
  await expect(snack.getByRole('option').first()).toContainText('2 slices');
});

test('a food list without imported foods credits nobody', async ({ page }) => {
  tables.food_items = tables.food_items.map((f) => ({ ...f, source: null }));
  await openItemPlan(page);
  await addField(page, 'Evening snack').fill('rice');
  await expect(meal(page, 'evening_snack').getByRole('option').first()).toContainText('Rice, raw');
  await expect(page.getByText(/Food data:|Source:/)).toHaveCount(0);
});

test('a saved plan with a hidden food keeps its values', async ({ page }) => {
  // What the food import does: the old food is hidden, and a new one with other values takes its place in the search.
  const old = tables.food_items.find((f) => f.id === foods.rice.id)!;
  changeFood(foods.rice.id, { hidden: true, source: null });
  tables.food_items = [...tables.food_items, { ...old, id: 'f-new-rice', name: 'Rice, white, dry', aliases: [], calories: 999, source: 'usda-fdc:1', hidden: false }];
  await openItemPlan(page);
  await expect(day(page)).toContainText('1,626 / 1,750');
  await expect(row(page, 'Rice, raw').getByTestId('item-kcal')).toHaveText('213 kcal');
  await expect(page.getByText('no longer in the search')).toHaveCount(1);
  await expect(row(page, 'Rice, raw')).toContainText('no longer in the search');
  await tabThrough(page);
  await expect(status(page)).toHaveText('Published 12 Dec');
  expect(await draftWrites(page)).toEqual([]);
  await amount(page, 'Rice, raw').fill('120');
  await expect(row(page, 'Rice, raw').getByTestId('item-kcal')).toHaveText('426 kcal');   // its own values, also after a change
  await addField(page, 'Evening snack').fill('rice');
  const found = meal(page, 'evening_snack').getByRole('option');
  await expect(found.first()).toContainText('Rice, white, dry');
  await expect(found.filter({ hasText: 'Rice, raw' })).toHaveCount(0);
});

test('a food in grams can be counted in ounces', async ({ page }) => {
  await openItemPlan(page);
  await addField(page, 'Evening snack').fill('4 oz rice');
  await expect(meal(page, 'evening_snack').getByRole('option').first()).toContainText('4 oz · 403 kcal');
  await page.keyboard.press('Enter');
  await expect(amount(meal(page, 'evening_snack'), 'Rice, raw')).toHaveValue('4');
  await expect(row(meal(page, 'evening_snack'), 'Rice, raw')).toContainText('= 113.4 g');
});

test('I1: a food that is gone says it cannot be checked', async ({ page }) => {
  tables.food_items = tables.food_items.filter((f) => f.id !== 'f-egg');
  await openItemPlan(page);
  await expect(row(page, 'Whole egg')).toContainText("Not in the food list, so it can't be checked against the diet and allergies.");
  await expect(row(page, 'Wheat bread')).not.toContainText('Not in the food list');
  await expect(row(page, 'Whole egg').getByTestId('item-kcal')).toHaveText('144 kcal');
});

test('I2: says when warnings are off because the food list did not load', async ({ page }) => {
  let asked = 0;
  await page.route(`${FAKE_SUPABASE}/rest/v1/food_items**`, (route) => { asked += 1; return route.abort('failed'); });
  await openItemPlan(page);
  const notice = page.getByRole('alert').filter({ hasText: "Couldn't load the food list, so diet and allergy warnings are off." });
  await expect(notice).toBeVisible();
  await expect(page.getByText('unverified')).toHaveCount(0);
  await expect(page.getByText('Not in the food list')).toHaveCount(0);
  const before = asked;
  await notice.getByRole('button', { name: 'Retry' }).click();
  await expect.poll(() => asked).toBeGreaterThan(before);
  await expect(notice.getByRole('button', { name: 'Retry', exact: true })).toBeFocused();   // still failing, still said, still in place
  await page.unroute(`${FAKE_SUPABASE}/rest/v1/food_items**`);
  await notice.getByRole('button', { name: 'Retry' }).click();
  await expect(notice).toHaveCount(0);
  await pickDiet(page, 'Vegetarian');
  await expect(row(page, 'Whole egg')).toContainText('Not vegetarian');
});

/** Publishes, runs `during` while the save is on its way, then lets it finish. */
async function whilePublishing(page: Page, during: () => Promise<void>) {
  allow('rpc/save_meal_plan');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await route.fallback(); });
  await publishButton(page).click();
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  await during();
  release();
  await expect(publishButton(page)).toBeVisible();
}

test('I3: going back to the old amount during a publish stays an unpublished change', async ({ page }) => {
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  await whilePublishing(page, async () => {
    await amount(page, 'Rice, raw').fill('60');
    await expect.poll(async () => (await stored(page))?.meals[2].items[0].quantity).toBe(60);   // kept even if the tab closes now
  });
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  expect((await stored(page))?.meals[2].items[0].quantity).toBe(60);
  await page.reload();
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
});

test('I3: Undo and Discard during a publish stay unpublished changes', async ({ page }) => {
  await openItemPlan(page);
  await page.getByRole('button', { name: 'Scale to target' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await whilePublishing(page, () => page.getByRole('button', { name: 'Undo' }).click());
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  await expect(amount(page, 'Low fat milk')).toHaveValue('200');

  await amount(page, 'Rice, raw').fill('90');
  await page.unroute(RPC);
  await whilePublishing(page, async () => {
    await page.getByRole('button', { name: 'More plan options' }).click();
    await page.getByRole('menuitem', { name: 'Discard unpublished changes' }).click();
  });
  // Discard went back to the plan that was live then: the scaled one.
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  await expect(amount(page, 'Rice, raw')).not.toHaveValue('90');
  await expect(amount(page, 'Low fat milk')).not.toHaveValue('200');
});

test('I3: a publish that fails after going back leaves the plan as it was', async ({ page }) => {
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await route.abort('failed'); });
  await publishButton(page).click();
  await amount(page, 'Rice, raw').fill('60');
  release();
  await expect(publishButton(page)).toBeVisible();
  await expect(status(page)).toHaveText('Published 12 Dec');
  expect(await stored(page)).toBeNull();
});

test('I4: the row keys are explained on screen while a row has the focus', async ({ page }) => {
  await openItemPlan(page);
  const hint = page.getByText('From the unit, the right arrow goes to lock, more options and remove.');
  await expect(hint).toBeHidden();
  await amount(page, 'Whole egg').focus();
  await expect(hint).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Tab');                                // the unit
  await expect(hint).toBeInViewport({ ratio: 1 });
  const before = await meal(page, 'dinner').boundingBox();
  await page.getByRole('button', { name: 'Lock amount of Whole egg' }).focus();
  await expect(hint).toBeHidden();
  expect((await meal(page, 'dinner').boundingBox())!.y).toBe(before!.y);   // it takes no space, so nothing jumps
});

for (const [width, height] of [[1440, 900], [1024, 768]]) {
  test(`I4: tabbing through every row, the hint never covers the focused field (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openItemPlan(page);
    await amount(page, 'Whole egg').focus();
    const seen: string[] = [];
    const covered: string[] = [];
    for (let i = 0; i < 60 && seen.length < 28; i++) {
      const at = await page.evaluate(async () => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const field = document.activeElement as HTMLElement;
        if (!field.hasAttribute('data-row-keys')) return null;
        const hint = document.getElementById('meal-builder-row-keys')!.getBoundingClientRect();
        const f = field.getBoundingClientRect();
        return { name: field.getAttribute('aria-label')!, clear: hint.height > 0 && (hint.top >= f.bottom || hint.bottom <= f.top), hint: Math.round(hint.top), field: Math.round(f.top) };
      });
      if (at) { seen.push(at.name); if (!at.clear) covered.push(JSON.stringify(at)); }
      await page.keyboard.press('Tab');
    }
    expect(seen).toHaveLength(28);                                  // 14 foods, amount and unit
    expect(covered).toEqual([]);
  });
}

test('I4: clicking a field at the bottom of the screen does not put the hint over it', async ({ page }) => {
  await openItemPlan(page);
  const field = amount(page, 'Rice, raw');
  // Clicking doesn't scroll, so put the field exactly where the hint would be.
  await field.evaluate((el) => { document.querySelector('main')!.scrollBy(0, el.getBoundingClientRect().top - (window.innerHeight - 65)); });
  const f = (await field.boundingBox())!;
  await page.mouse.click(f.x + f.width / 2, f.y + 8);
  await expect(field).toBeFocused();
  const hint = page.getByText('From the unit, the right arrow goes to lock, more options and remove.');
  await expect(hint).toBeInViewport({ ratio: 1 });
  const h = (await hint.boundingBox())!;
  expect((await field.boundingBox())!.y).toBe(f.y);
  expect(h.y >= f.y + f.height || h.y + h.height <= f.y, JSON.stringify({ hint: h, field: f })).toBe(true);
});

test('M1, M10: allergies are marked before a food is chosen, and Escape closes only the list', async ({ page }) => {
  answers({ q64: 'almonds, milk' });
  await openItemPlan(page);
  await addField(page, 'Mid-morning snack').click();
  await expect(meal(page, 'mid_morning_snack').getByRole('option', { name: /Almonds/ })).toContainText('Check allergy: almonds');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'More options for Curd (dahi)' }).click();
  await page.getByRole('menuitem', { name: 'Replace food…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Replace Curd (dahi)' });
  await expect(dialog.getByRole('combobox')).toBeFocused();
  await page.keyboard.type('milk');
  await expect(dialog.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('option')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('status').last()).toContainText('Check allergy: milk');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('M2: the About panel keeps the published plan’s diet, and says that is what it is', async ({ page }) => {
  await openItemPlan(page);
  await pickDiet(page, 'Non-vegetarian');
  const about = page.getByRole('region', { name: 'About Priya' });
  await expect(about).toContainText('Published plan');
  await expect(about).toContainText('Eggetarian');
  await expect(about).not.toContainText(/non-vegetarian/i);
});

test('M4: a refused amount says why', async ({ page }) => {
  await openItemPlan(page);
  const rice = amount(page, 'Rice, raw');
  await rice.fill('12000');
  await expect(row(page, 'Rice, raw').getByRole('status')).toHaveText('The most is 9,999.');
  await rice.blur();
  await expect(rice).toHaveValue('60');
  await expect(row(page, 'Rice, raw').getByRole('status')).toHaveText('Still 60 g. The most is 9,999.');
  await rice.fill('70');
  await expect(row(page, 'Rice, raw').getByRole('status')).toHaveText('');
});

test('M6: an old failure does not come back after Discard', async ({ page }) => {
  await openItemPlan(page);
  await amount(page, 'Rice, raw').fill('80');
  await page.route(RPC, (route) => route.abort('failed'));
  await publishButton(page).click();
  await expect(page.getByText("Couldn't publish.")).toBeVisible();
  await page.getByRole('button', { name: 'More plan options' }).click();
  await page.getByRole('menuitem', { name: 'Discard unpublished changes' }).click();
  await amount(page, 'Rice, raw').fill('70');
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  await expect(page.getByText("Couldn't publish.")).toHaveCount(0);
});

test('M7, M13: at 1024 and 1280 scale lines and long titles are never cut', async ({ page }) => {
  const plan = structuredClone(ITEM_PLAN);
  plan.meals[4].items[1].quantity = 9;
  tables.meal_plans = tables.meal_plans.map((r) => (r.user_id === PRIYA_ID && r.meal_type === 'Dinner' ? { ...r, ...toSaveMeals(plan)[4] } : r));
  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, PRIYA_ID, 'Targets');
    const title = page.getByRole('textbox', { name: 'Dinner title' });
    await expect(title).toHaveValue('Roti, egg whites and vegetables');
    const cut = (el: Element) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1;
    expect(await title.evaluate(cut), `title at ${width}`).toBe(false);
    await page.getByRole('button', { name: 'Edit targets' }).click();
    await page.getByLabel('Calories').fill('1400');
    await page.getByRole('button', { name: 'Save targets' }).click();
    await page.getByRole('button', { name: 'Scale to target' }).click();
    const lines = page.getByRole('list', { name: 'Amounts that change' }).getByRole('listitem');
    await expect(lines.filter({ hasText: 'egg whites →' })).toBeVisible();
    expect(await lines.evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent)), `lines at ${width}`).toEqual([]);
    await page.evaluate((key) => localStorage.removeItem(key), DRAFT_KEY);
  }
});

test('M11: a written meal without calories shows no share, and the total says it is missing', async ({ page }) => {
  tables.meal_plans = tables.meal_plans.map((r) => (r.user_id === ASHA_ID && r.meal_type === 'Lunch' ? { ...r, calories: null } : r));
  await open(page, ASHA_ID, 'Written meal');
  await expect(meal(page, 'lunch').getByTestId('meal-kcal')).toHaveText('Not listed');
  await expect(meal(page, 'lunch')).not.toContainText('% of day');
  await expect(meal(page, 'dinner')).toContainText('% of day');
  await expect(day(page)).toContainText('Lunch lists no calories, so it is not in this total.');
});

test('a click elsewhere works the first time while a food list is open', async ({ page }) => {
  await openItemPlan(page);
  await page.setViewportSize({ width: 1440, height: 1200 });
  await addField(page, 'Breakfast').fill('paneer');
  await expect(meal(page, 'breakfast').getByRole('option').first()).toBeVisible();
  const more = page.getByRole('button', { name: 'More Banana' });
  await more.scrollIntoViewIfNeeded();
  const box = (await more.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(60);                                   // a real press takes time; the list must not move the button away
  await page.mouse.up();
  await expect(amount(page, 'Banana')).toHaveValue('1.5');
  await expect(meal(page, 'breakfast').getByRole('option')).toHaveCount(0);
});

// ------------------------------------------------------------------------------------------- re-review of the 11a fixes

/** Neha's first plan (2 roti), published while the test does something else. */
async function firstPublish(page: Page, answer: 'saves' | 'fails', during: () => Promise<void>) {
  allow('rpc/save_meal_plan');
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await startBlank(page, '1500', 'Vegetarian');
  await addFood(page, 'Breakfast', '2 roti');
  await expect(amount(page, 'Roti (wheat flour)')).toHaveValue('2');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await (answer === 'saves' ? route.fallback() : route.abort('failed')); });
  await page.getByRole('button', { name: 'Publish to Neha' }).click();
  await publishAnyway(page);
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  await during();
  const answered = page.waitForEvent(answer === 'saves' ? 'requestfinished' : 'requestfailed', (r) => r.url().includes('save_meal_plan') && r.method() === 'POST');
  release();
  await answered;
}
const discardChanges = async (page: Page) => {
  await page.getByRole('button', { name: 'More plan options' }).click();
  await page.getByRole('menuitem', { name: 'Discard unpublished changes' }).click();
};

test('R1: Discard during a first publish shows the plan that was saved', async ({ page }) => {
  await firstPublish(page, 'saves', async () => {
    await discardChanges(page);
    await expect(page.getByText('No meal plan yet')).toBeVisible();
  });
  await expect(status(page)).toHaveText('Published just now · Neha will see it in the app');
  await expect(amount(page, 'Roti (wheat flour)')).toHaveValue('2');
  await expect(page.getByText('No meal plan yet')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), draftKey(NO_PLAN_ID))).toBeNull();
});

test('R1: Discard during a first publish that fails leaves no plan, and no old failure for the next one', async ({ page }) => {
  await firstPublish(page, 'fails', () => discardChanges(page));
  await expect(page.getByText('No meal plan yet')).toBeVisible();
  await startBlank(page, '1500', 'Vegetarian');
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
  await expect(page.getByText("Couldn't publish.")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('R2: scrolling the page leaves an open food list open, a tap elsewhere closes it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openItemPlan(page);
    const snack = meal(page, 'evening_snack');
    await addField(page, 'Evening snack').tap();
    await addField(page, 'Evening snack').fill('roti');
    await expect(snack.getByRole('option').first()).toBeVisible();
    // A real finger: the browser cancels the press once it becomes a scroll.
    const heading = snack.getByRole('heading', { name: 'Evening snack' });
    const box = (await heading.boundingBox())!;
    const cancelled = page.evaluate(() => new Promise<boolean>((resolve) => {
      document.addEventListener('pointercancel', () => resolve(true), { once: true });
      setTimeout(() => resolve(false), 4000);
    }));
    const cdp = await page.context().newCDPSession(page);
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + 10, y }] });
    await finger('touchStart', box.y + 5);
    for (let step = 1; step <= 6; step++) await finger('touchMove', box.y + 5 - step * 15);
    await finger('touchEnd', 0);
    expect(await cancelled, 'the finger scrolled').toBe(true);
    await page.waitForTimeout(150);
    await expect(snack.getByRole('option').first()).toBeVisible();
    await heading.tap();
    await expect(snack.getByRole('option')).toHaveCount(0);
  });
});
