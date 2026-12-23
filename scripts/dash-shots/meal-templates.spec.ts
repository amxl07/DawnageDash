/**
 * Drives Templates → Meals against the fake Supabase (Task 12): the library, templates on the builder, saving without ever making a second
 * shared template, and giving one plan to several clients.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { toPointer, toSaveMeals, toTemplateContent } from '../../client/src/lib/nutrition/plan-io';
import type { MealPlanDraft } from '../../client/src/lib/nutrition/types';
import { phoneLines, phoneMeals } from '../fixtures/phone-reader';
import { FAKE_SUPABASE } from './fake-supabase';
import { COACH_ID, ITEM_PLAN, PRIYA_ID, SANA_ID, authSession, clientId, type Row } from './fixtures';
import { NO_PLAN_ID, RPC, addFood, amount, coachPage, day, holdPageCode, meal, open, row, storedDraft } from './meal-page';

const coach = coachPage();
const [VIKRAM_ID, RAHUL_ID] = [clientId(1), clientId(3)];

const library = (page: Page) => page.getByRole('list', { name: 'Templates' }).getByRole('listitem');
const card = (page: Page, name: string | RegExp) => page.getByRole('list', { name: 'Templates' }).getByRole('button', { name });
const header = (page: Page) => page.getByRole('region', { name: 'Meal template', exact: true });
const status = (page: Page) => header(page).getByRole('status').first();
const nameField = (page: Page) => page.getByRole('textbox', { name: 'Template name' });
const save = (page: Page) => page.getByRole('button', { name: 'Save template' });
const back = (page: Page) => page.getByRole('button', { name: 'All templates' });
const menu = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'More template options' }).click();
  await page.getByRole('menuitem', { name: item }).click();
};
const templatesPage = async (page: Page, scope: 'Yours' | 'Shared' = 'Yours') => {
  await page.goto('/coach/templates');
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await page.getByRole('tab', { name: scope }).click();
  await expect(library(page).first()).toBeVisible();
};
const setTargets = async (page: Page, calories: string, diet?: string) => {
  const dialog = page.getByRole('dialog', { name: 'Daily targets' });
  if (diet) {
    await dialog.getByLabel('Diet type').click();
    await page.getByRole('option', { name: diet, exact: true }).click();
  }
  await dialog.getByLabel('Calories').fill(calories);
  await dialog.getByRole('button', { name: 'Save targets' }).click();
};
const KEPT = 'kept on this device';
const TABLE = `${FAKE_SUPABASE}/rest/v1/meal_templates**`;

const templates = () => coach.tables.meal_templates;
const byName = (name: string) => templates().find((t) => t.name === name)!;
const sharedPairs = () => templates().filter((t) => t.coach_id === null).map((t) => `${t.calories_target} ${t.diet_type}`);
/** A shared template by another coach, as if saved this moment. */
const addShared = (over: Row) => { coach.tables.meal_templates = [...templates(), { ...byName('Option 1: ~1200 Kcals'), id: 'theirs', name: 'Theirs', coach_id: null, updated_at: '2026-12-19T04:40:00', ...over }]; };
const patch = (name: string, over: Row) => { coach.tables.meal_templates = templates().map((t) => (t.name === name ? { ...t, ...over } : t)); };
/** Riya's own template, made of foods. */
const ITEMS: MealPlanDraft = structuredClone(ITEM_PLAN);
const addItemTemplate = () => { coach.tables.meal_templates = [...templates(), { id: 'items', name: 'Riya canteen days', calories_target: 1750, diet_type: 'Eggetarian', coach_id: COACH_ID, content: toTemplateContent(ITEMS), created_at: '2026-12-01T10:00:00', updated_at: '2026-12-12T06:30:00' }]; };

// ------------------------------------------------------------------------------------------- the library

test('the library: yours first, totals on every card, filters and search', async ({ page }) => {
  await templatesPage(page);
  await expect(page.getByRole('tab', { name: 'Yours' })).toHaveAttribute('aria-selected', 'true');
  await expect(library(page)).toHaveText([/Riya lean 1400.*Yours.*Vegetarian/, /Riya lean 1600.*Yours.*Eggetarian/, /Riya high protein 1800.*Yours.*Non-vegetarian/]);
  await expect(library(page).first()).toContainText('1,400 kcal');
  await expect(library(page).first()).toContainText(/P 105 · C 140 · F 47/);
  await expect(library(page).first()).toContainText('For 1,400 kcal a day · written as text');

  await page.getByRole('tab', { name: 'Shared' }).click();
  await expect(library(page)).toHaveCount(18);
  await expect(library(page).filter({ hasText: 'Yours' })).toHaveCount(0);
  const counter = page.getByRole('region', { name: 'Meal templates' }).getByRole('status');
  await expect(counter).toHaveText('18 templates');
  await page.getByRole('combobox', { name: 'Filter by diet type' }).click();
  await page.getByRole('option', { name: 'Eggetarian' }).click();
  await expect(counter).toHaveText('6 of 18 templates');
  await page.getByRole('combobox', { name: 'Filter by calories' }).click();
  await page.getByRole('option', { name: '1,500 to 1,999 kcal' }).click();
  await expect(library(page)).toHaveText([/~1600/, /~1800/]);
  await page.getByRole('textbox', { name: 'Search templates' }).fill('1,800');
  await expect(library(page)).toHaveText([/~1800/]);
  await page.getByRole('textbox', { name: 'Search templates' }).fill('keto');
  await expect(page.getByText('No templates match this search.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear the search' }).click();
  await expect(library(page)).toHaveCount(18);
  expect(coach.writes).toEqual([]);
});

test('the Workouts tab is untouched, and its list of scopes is back after a look at the meals', async ({ page }) => {
  await templatesPage(page, 'Shared');
  await page.getByRole('tab', { name: 'Workout' }).click();
  await expect(page.getByText('Global Workout Templates')).toBeVisible();          // the choice of whose templates is one for both, as before
  await expect(page.getByRole('button', { name: 'New Template' })).toBeVisible();
  await page.getByRole('combobox').first().click();
  await page.getByRole('option', { name: 'My Templates' }).click();
  await expect(page.getByText('Riya full body')).toBeVisible();
});

test('with no templates of their own, a coach is shown the way to the shared ones; two shared for one pair are pointed out', async ({ page }) => {
  coach.tables.meal_templates = templates().filter((t) => t.coach_id === null);
  addShared({ calories_target: 1600, diet_type: 'Vegetarian' });
  await page.goto('/coach/templates');
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await expect(page.getByText('No templates of your own yet.')).toBeVisible();
  await page.getByRole('button', { name: 'See shared templates' }).click();
  await expect(page.getByRole('alert')).toContainText('Two shared templates for 1,600 kcal Vegetarian: “Option 3: ~1600 Kcals” and “Theirs”. Clients who rely on them see an error in the app.');
});

test('templates that do not load offer Retry, and one that cannot be read can only be deleted', async ({ page }) => {
  coach.allow('meal_templates');
  patch('Riya lean 1400', { content: '{"breakfast":' });
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_templates**`, (route) => route.abort('failed'));
  await page.goto('/coach/templates');
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await expect(page.getByText("Couldn't load the templates.")).toBeVisible();
  await page.unroute(`${FAKE_SUPABASE}/rest/v1/meal_templates**`);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(library(page).first()).toContainText("Can't be read");
  await card(page, /Riya lean 1400/).click();
  await expect(page.getByRole('heading', { name: '“Riya lean 1400” can\'t be read' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete template' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete template' }).click();
  await expect(library(page)).toHaveCount(2);
  expect(byName('Riya lean 1400')).toBeUndefined();
});

// ------------------------------------------------------------------------------------------- a template on the builder

test('a text template opens as written meals, converts in place, and is saved as the phone reads it', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await expect(page.getByTestId('written-meal')).toHaveCount(5);
  await expect(day(page)).toContainText('1,600 / 1,600');
  await expect(status(page)).toHaveText(/^Saved /);
  await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(header(page)).toContainText('Clients with a 1,600 kcal Vegetarian target and no plan of their own see this template in the app.');
  // Nothing about a client, and no way to publish.
  await expect(page.getByText(/^About /)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Publish/ })).toHaveCount(0);
  await expect(page.getByText('Check allergy')).toHaveCount(0);

  await page.getByRole('button', { name: 'Convert mid-morning snack to items' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm 2 matches' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Convert mid-morning snack' }).click();
  await expect(amount(meal(page, 'mid_morning_snack'), 'Almonds')).toHaveValue('10');
  await addFood(page, 'Mid-morning snack', '1 banana');
  await expect(status(page)).toHaveText(`Unsaved changes · ${KEPT}`);
  expect(coach.writes).toEqual([]);
  await save(page).click();
  await expect(status(page)).toHaveText('Saved just now');
  await expect(save(page)).toHaveAttribute('aria-disabled', 'true');

  // One update of that row and nothing else; the pair is the same, and there is still one for it.
  expect(coach.writes.map((w) => [w.table, w.method])).toEqual([['meal_templates', 'PATCH']]);
  expect(Object.keys(coach.writes[0].body as object).sort()).toEqual(['calories_target', 'content', 'diet_type', 'name', 'updated_at']);
  expect(new Set(sharedPairs()).size).toBe(18);
  const snack = (await phoneMeals({ calories: 1600, dietType: 'Vegetarian' }, { meal_templates: templates() }))[1];
  expect(phoneLines(snack.description)).toEqual({ first: 'Apple and Almonds', rest: ['Apple — 1 medium (150 g)', 'Almonds — 10 almonds (12 g)', 'Banana — 1 medium (118 g)'] });
  expect(snack.calories).toBe(255);
  const breakfast = (await phoneMeals({ calories: 1600, dietType: 'Vegetarian' }, { meal_templates: templates() }))[0];
  expect(breakfast).toEqual({ meal_type: 'Breakfast', description: 'Wheat Bread (2 pcs), Low Fat Paneer (100g), Vegetables', calories: 384, protein: 28.8, carbs: 38.4, fats: 12.8 });

  await back(page).click();
  await expect(card(page, /~1600 Kcals.*Vegetarian/).first()).toBeFocused();
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await expect(amount(meal(page, 'mid_morning_snack'), 'Banana')).toHaveValue('1');
});

test('unsaved changes: leaving asks, keeping brings them back, and discarding can be undone', async ({ page }) => {
  coach.allow('meal_templates');
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await expect(status(page)).toHaveText('Saved 12 Dec');
  await amount(page, 'Rice, raw').fill('80');
  await nameField(page).fill('Canteen, more rice');
  const question = page.getByRole('dialog', { name: 'Unsaved changes' });

  for (const leave of [() => back(page).click(), () => page.getByRole('tab', { name: 'Workout' }).click(), () => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Clients', exact: true }).click()]) {
    await leave();
    await expect(question).toContainText('“Canteen, more rice” has changes that aren\'t saved. Save now, keep for later, or discard?');
    await expect(question).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  }
  await back(page).click();
  await question.getByRole('button', { name: 'Keep for later' }).click();
  await expect(card(page, /Riya canteen days/)).toContainText('Unsaved changes');
  await page.reload();                                                   // also after the tab was closed
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await card(page, /Riya canteen days/).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(nameField(page)).toHaveValue('Canteen, more rice');
  await expect(status(page)).toHaveText(`Unsaved changes · ${KEPT}`);

  await menu(page, 'Discard unsaved changes');
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  await expect(nameField(page)).toHaveValue('Riya canteen days');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(nameField(page)).toHaveValue('Canteen, more rice');
  expect(coach.writes).toEqual([]);
  // And "Save now" saves, and then leaves.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Clients', exact: true }).click();
  await question.getByRole('button', { name: 'Save now' }).click();
  await expect(page).toHaveURL(/\/coach\/clients$/);
  expect(byName('Canteen, more rice')).toMatchObject({ id: 'items', calories_target: 1750, coach_id: COACH_ID });
});

test('Back in the browser loses nothing, and discarding on the way out throws the changes away', async ({ page }) => {
  addItemTemplate();
  await page.goto('/coach/clients');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Templates' }).click();
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await card(page, /Riya canteen days/).click();
  await amount(page, 'Rice, raw').fill('80');
  await page.goBack();
  await expect(page).toHaveURL(/\/coach\/clients$/);
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await back(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
  await expect(card(page, /Riya canteen days/)).not.toContainText('Unsaved');
  await card(page, /Riya canteen days/).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  expect(coach.writes).toEqual([]);
});

test('a new template reaches nobody before it is saved', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page);
  await page.getByRole('button', { name: 'New template' }).click();
  await page.getByRole('dialog', { name: 'Daily targets' }).getByRole('button', { name: 'Save targets' }).click();
  await expect(page.getByText('Choose a diet type, so the diet warnings work.')).toBeVisible();
  await setTargets(page, '1500', 'Vegetarian');
  await expect(status(page)).toHaveText(`Not saved yet · ${KEPT}`);
  await expect(nameField(page)).toHaveValue('1,500 kcal Vegetarian');
  await expect(nameField(page)).toBeFocused();
  await page.keyboard.type('Light days');
  await addFood(page, 'Breakfast', '2 roti');
  expect(coach.writes).toEqual([]);
  await back(page).click();
  await page.getByRole('dialog', { name: 'Not saved yet' }).getByRole('button', { name: 'Keep for later' }).click();
  await expect(card(page, /Light days/)).toContainText('Not saved yet');
  await card(page, /Light days/).click();
  await save(page).click();
  await expect(status(page)).toHaveText('Saved just now');
  expect(byName('Light days')).toMatchObject({ calories_target: 1500, diet_type: 'Vegetarian', coach_id: COACH_ID });
  expect(coach.writes).toHaveLength(1);
  // One that is thrown away leaves nothing behind.
  await back(page).click();
  await page.getByRole('button', { name: 'New template' }).click();
  await setTargets(page, '1500', 'Vegetarian');
  await menu(page, 'Delete template');
  await expect(page.getByRole('dialog')).toContainText('It was never saved, so nothing of it is left.');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete template' }).click();
  await expect(library(page)).toHaveCount(4);
  expect(coach.writes).toHaveLength(1);
});

test('a save that fails keeps everything and offers Retry', async ({ page }) => {
  coach.allow('meal_templates');
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await amount(page, 'Rice, raw').fill('80');
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_templates**`, (route) => (route.request().method() === 'PATCH' ? route.abort('failed') : route.fallback()));
  await save(page).click();
  await expect(header(page).getByRole('alert')).toContainText("Couldn't save the template. Your changes are kept on this device.");
  await expect(status(page)).toHaveText(`Unsaved changes · ${KEPT}`);
  await amount(page, 'Whole egg').fill('3');                              // edited since: Retry saves what is on screen
  await page.unroute(`${FAKE_SUPABASE}/rest/v1/meal_templates**`);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(status(page)).toHaveText('Saved just now');
  await expect(header(page).getByRole('alert')).toHaveCount(0);
  const content = JSON.parse(byName('Riya canteen days').content as string);
  expect([content.lunch.items[0].quantity, content.breakfast.items[0].quantity]).toEqual([80, 3]);
});

// ------------------------------------------------------------------------------------------- never two shared templates for one pair

test('a shared template can’t move to calories that are taken, on screen or by someone a moment ago', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Eggetarian/).first().click();
  const calories = async (value: string) => { await page.getByRole('button', { name: 'Edit targets' }).click(); await setTargets(page, value); };
  await calories('1800');
  await expect(header(page)).toContainText('“Option 4: ~1800 Kcals” is already the shared template for 1,800 kcal Eggetarian.');
  await save(page).click();
  const taken = page.getByRole('dialog', { name: '1,800 kcal Eggetarian already has a shared template' });
  await expect(taken).toContainText('“Option 3: ~1600 Kcals” for 1,600 kcal Eggetarian stays as it was saved.');
  await taken.getByRole('button', { name: 'Choose other calories' }).click();
  await setTargets(page, '1700');
  await expect(header(page)).not.toContainText('already the shared template');
  // Free on this page, but someone has just taken it.
  addShared({ calories_target: 1700, diet_type: 'Eggetarian' });
  await save(page).click();
  const move = page.getByRole('dialog', { name: 'Move “Option 3: ~1600 Kcals” to 1,700 kcal Eggetarian?' });
  await expect(move).toContainText('Clients with a 1,600 kcal Eggetarian target and no plan of their own see this template in the app. After this change they see no plan.');
  await move.getByRole('button', { name: 'Save template' }).click();
  const late = page.getByRole('dialog', { name: '1,700 kcal Eggetarian already has a shared template' });
  await expect(late).toContainText('That is “Theirs”.');
  await expect(late).toBeFocused();                                      // it listens for Escape from here on
  await page.keyboard.press('Escape');
  expect(coach.writes).toEqual([]);
  expect(new Set(sharedPairs()).size).toBe(19);
  // A free value works, once the coach has read what it does to clients.
  await calories('1650');
  await save(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save template' }).click();
  await expect(status(page)).toHaveText('Saved just now');
  expect(sharedPairs()).toContain('1650 Eggetarian');
  expect(sharedPairs()).not.toContain('1600 Eggetarian');
  expect(new Set(sharedPairs()).size).toBe(sharedPairs().length);
});

test('a new shared template for a taken pair can replace the one that is there', async ({ page }) => {
  coach.allow('meal_templates');
  const there = templates().find((t) => t.coach_id === null && t.calories_target === 1400 && t.diet_type === 'Vegetarian')!;
  await templatesPage(page, 'Shared');
  await page.getByRole('button', { name: 'New template' }).click();
  await setTargets(page, '1400', 'Vegetarian');
  await expect(header(page)).toContainText('“Option 2: ~1400 Kcals” is already the shared template for 1,400 kcal Vegetarian.');
  await nameField(page).fill('Better 1400');
  await addFood(page, 'Breakfast', '2 roti');
  await save(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Replace “Option 2: ~1400 Kcals”' }).click();
  await expect(status(page)).toHaveText(/^Saved /);
  await expect(nameField(page)).toHaveValue('Better 1400');
  expect(coach.writes.map((w) => w.method)).toEqual(['PATCH']);
  expect(templates().find((t) => t.id === there.id)).toMatchObject({ name: 'Better 1400', calories_target: 1400, diet_type: 'Vegetarian', coach_id: null });
  expect(sharedPairs()).toHaveLength(18);
  expect((await phoneMeals({ calories: 1400, dietType: 'Vegetarian' }, { meal_templates: templates() }))[0].description).toBe('Roti\nRoti (wheat flour) — 2 roti (60 g)');
  await back(page).click();
  await expect(library(page)).toHaveCount(18);
  await expect(page.getByText('Not saved yet')).toHaveCount(0);
});

test('T12-18: after a failed Replace, other calories and Retry are a new save: the other template keeps its place', async ({ page }) => {
  coach.allow('meal_templates');
  const there = { ...templates().find((t) => t.coach_id === null && t.calories_target === 1400 && t.diet_type === 'Vegetarian')! };
  await templatesPage(page, 'Shared');
  await page.getByRole('button', { name: 'New template' }).click();
  await setTargets(page, '1400', 'Vegetarian');
  await nameField(page).fill('Better 1400');
  await save(page).click();
  const fail = (route: Route) => (route.request().method() === 'GET' ? route.fallback() : route.abort('failed'));
  await page.route(TABLE, fail);
  await page.getByRole('dialog').getByRole('button', { name: 'Replace “Option 2: ~1400 Kcals”' }).click();
  await expect(header(page).getByRole('alert')).toContainText("Couldn't save the template.");
  // The same calories: Retry still replaces, because that is what the coach agreed to.
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(header(page).getByRole('alert')).toContainText("Couldn't save the template.");
  await page.unroute(TABLE, fail);
  await page.getByRole('button', { name: 'Edit targets' }).click();
  await setTargets(page, '1450');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(status(page)).toHaveText('Saved just now');
  expect(templates().find((t) => t.id === there.id)).toEqual(there);
  expect(byName('Better 1400')).toMatchObject({ calories_target: 1450, diet_type: 'Vegetarian', coach_id: null });
  expect(new Set(sharedPairs()).size).toBe(19);
  await expect(page.getByText('is now the shared template for 1,400 kcal Vegetarian')).toHaveCount(0);
});

test('replacing: when the shared one was moved in the meantime, nothing of it is taken', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await page.getByRole('button', { name: 'New template' }).click();
  await setTargets(page, '1400', 'Vegetarian');
  await nameField(page).fill('Better 1400');
  await save(page).click();
  await expect(page.getByRole('dialog', { name: '1,400 kcal Vegetarian already has a shared template' })).toBeFocused();
  const there = templates().find((t) => t.coach_id === null && t.calories_target === 1400 && t.diet_type === 'Vegetarian')!;
  coach.tables.meal_templates = templates().map((t) => (t.id === there.id ? { ...t, calories_target: 1450, updated_at: '2026-12-19T04:44:00' } : t));
  await page.getByRole('dialog').getByRole('button', { name: 'Replace “Option 2: ~1400 Kcals”' }).click();
  await expect(status(page)).toHaveText('Saved just now');                // 1,400 is free now, so it is simply saved
  expect(templates().find((t) => t.id === there.id)).toMatchObject({ name: 'Option 2: ~1400 Kcals', calories_target: 1450 });
  expect(byName('Better 1400')).toMatchObject({ calories_target: 1400, coach_id: null });
  expect(new Set(sharedPairs()).size).toBe(sharedPairs().length);
});

test('I1: a second shared template that couldn’t be taken back is not forgotten by Retry', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await page.getByRole('button', { name: 'New template' }).click();
  await setTargets(page, '1450', 'Vegetarian');
  await nameField(page).fill('Mine 1450');
  let offline = true;
  await page.route(TABLE, async (route) => {
    if (route.request().method() === 'DELETE' && offline) return route.abort('failed');
    if (route.request().method() === 'POST') addShared({ calories_target: 1450, diet_type: 'Vegetarian' });   // someone else, at the same moment
    return route.fallback();
  });
  await save(page).click();
  const alert = header(page).getByRole('alert');
  await expect(alert).toContainText('There are now two shared templates for 1,450 kcal Vegetarian: “Mine 1450” and “Theirs”.');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeEnabled();
  await expect(alert).toContainText('There are now two shared templates for 1,450 kcal Vegetarian');
  await expect(status(page)).not.toHaveText('Saved just now');
  offline = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('dialog', { name: '1,450 kcal Vegetarian already has a shared template' })).toContainText('That is “Theirs”.');
  expect(sharedPairs().filter((p) => p === '1450 Vegetarian')).toHaveLength(1);
  expect(byName('Mine 1450')).toBeUndefined();
});

test('I1: when the look after saving fails, that is said, and Retry looks again', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await page.getByRole('button', { name: 'New template' }).click();
  await setTargets(page, '1450', 'Vegetarian');
  await nameField(page).fill('Mine 1450');
  let offline = true;
  await page.route(TABLE, async (route) => (offline && route.request().method() === 'GET' && coach.writes.length > 0 ? route.abort('failed') : route.fallback()));
  await save(page).click();
  await expect(header(page).getByRole('alert')).toContainText('“Mine 1450” is saved, but we couldn\'t check whether someone else shared a template for 1,450 kcal Vegetarian at the same moment.');
  offline = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(status(page)).toHaveText('Saved just now');
  await expect(header(page).getByRole('alert')).toHaveCount(0);
  expect(coach.writes.map((w) => w.method)).toEqual(['POST']);
});

test('T12-22: the database’s refusal of a second shared one is the question who has the pair', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await page.getByRole('button', { name: 'New template' }).click();
  await setTargets(page, '1450', 'Vegetarian');
  await page.route(TABLE, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    addShared({ calories_target: 1450, diet_type: 'Vegetarian' });
    return route.fulfill({ status: 409, json: { code: '23505', details: null, hint: null, message: 'duplicate key value violates unique constraint "meal_templates_one_shared_per_pair"' } });
  });
  await save(page).click();
  await expect(page.getByRole('dialog', { name: '1,450 kcal Vegetarian already has a shared template' })).toContainText('That is “Theirs”.');
});

test('sharing a copy: refused for a taken pair, with a free value it goes, and the coach’s own stays', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page);
  const own = { ...byName('Riya lean 1600') };
  await card(page, /Riya lean 1600/).click();
  await menu(page, 'Share a copy with all coaches');
  await page.getByRole('dialog').getByRole('button', { name: 'Share a copy' }).click();
  const taken = page.getByRole('dialog', { name: '1,600 kcal Eggetarian already has a shared template' });
  await expect(taken).toBeVisible();
  expect(coach.writes).toEqual([]);
  await taken.getByRole('button', { name: 'Choose other calories' }).click();
  await setTargets(page, '1550');
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText('is now the shared template for 1,550 kcal Eggetarian.');
  await expect(day(page)).toContainText('/ 1,600');
  expect(coach.writes.map((w) => w.method)).toEqual(['POST']);
  expect(templates().filter((t) => t.name === 'Riya lean 1600').map((t) => [t.coach_id, t.calories_target])).toEqual([[COACH_ID, 1600], [null, 1550]]);
  expect(templates().find((t) => t.id === own.id)).toEqual(own);
  expect(new Set(sharedPairs()).size).toBe(19);
});

test('a coach’s own food: sharing says that other coaches’ checks only see its name', async ({ page }) => {
  coach.allow('meal_templates');
  addItemTemplate();
  const food = ITEMS.meals.flatMap((m) => m.items)[0];
  coach.tables.food_items = coach.tables.food_items.map((f) => (f.id === food.food_id ? { ...f, coach_id: COACH_ID } : f));
  const note = `${food.food_name} is a coach's own food. Other coaches' diet and allergy checks see only its name, so they can miss what is in it.`;
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await expect(header(page)).not.toContainText(note);                      // it is only the coach's own so far
  await menu(page, 'Share a copy with all coaches');
  await expect(page.getByRole('dialog')).toContainText(note);
  await page.getByRole('dialog').getByRole('button', { name: 'Share a copy' }).click();
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText('is now the shared template');
  await back(page).click();
  await page.getByRole('tab', { name: 'Shared' }).click();
  await card(page, /Riya canteen days/).click();
  await expect(header(page)).toContainText(note);
});

test('a template someone else changed or deleted meanwhile is never overwritten without a word', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await nameField(page).fill('Mine');
  const id = templates().find((t) => t.coach_id === null && t.calories_target === 1600 && t.diet_type === 'Vegetarian')!.id;
  const change = (over: Row) => { coach.tables.meal_templates = templates().map((t) => (t.id === id ? { ...t, ...over } : t)); };
  change({ name: 'Meera’s version', updated_at: '2026-12-19T04:44:00' });
  await save(page).click();
  const changed = page.getByRole('dialog', { name: '“Meera’s version” was changed by someone else' });
  await expect(changed).toContainText('Theirs: “Meera’s version”, for 1,600 kcal Vegetarian');
  expect(coach.writes).toEqual([]);
  await changed.getByRole('button', { name: 'Keep editing' }).click();
  await expect(nameField(page)).toHaveValue('Mine');
  // Kept for later, the change is pointed out as soon as it is opened again.
  await back(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Keep for later' }).click();
  await card(page, /Meera’s version/).click();
  await expect(page.getByText('Someone changed this template after you started these changes.')).toBeVisible();
  await page.getByRole('button', { name: 'Compare' }).click();
  await changed.getByRole('button', { name: 'Save yours over it' }).click();
  await expect(status(page)).toHaveText('Saved just now');
  expect(templates().find((t) => t.id === id)!.name).toBe('Mine');
  // Deleted: the changes here are still in the list, and can be saved again as the same template.
  await nameField(page).fill('Mine again');
  coach.tables.meal_templates = templates().filter((t) => t.id !== id);
  await back(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Keep for later' }).click();
  await card(page, /Mine again/).click();
  await expect(page.getByText('Someone deleted this template after you started these changes.')).toBeVisible();
  await save(page).click();
  await page.getByRole('dialog', { name: '“Mine again” was deleted' }).getByRole('button', { name: 'Save it again' }).click();
  await expect(status(page)).toHaveText('Saved just now');
  expect(templates().find((t) => t.id === id)).toMatchObject({ name: 'Mine again', coach_id: null });
});

test('deleting a shared template says what clients lose', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await menu(page, 'Delete template');
  const ask = page.getByRole('dialog', { name: 'Delete “Option 3: ~1600 Kcals”?' });
  await expect(ask).toContainText('Clients with a 1,600 kcal Vegetarian target and no plan of their own see this template in the app. Once it is deleted, they see no plan.');
  await expect(ask).toBeFocused();
  await page.keyboard.press('Enter');                                     // nothing has the focus, so a held Enter deletes nothing
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect(coach.writes).toEqual([]);
  await menu(page, 'Delete template');
  await ask.getByRole('button', { name: 'Delete template' }).click();
  await expect(library(page)).toHaveCount(17);
  expect(coach.writes.map((w) => w.method)).toEqual(['DELETE']);
  expect(sharedPairs()).not.toContain('1600 Vegetarian');
});

test('minor 5: with two shared templates for a pair, deleting one is said to repair it', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  addShared({ calories_target: 1600, diet_type: 'Vegetarian' });
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await menu(page, 'Delete template');
  await expect(page.getByRole('dialog')).toContainText('Once this one is deleted, they see “Theirs”.');
  await expect(page.getByRole('dialog')).not.toContainText('they see no plan');
});

test('minor 1: "Save yours over it" says what clients lose when that moves the shared template', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await nameField(page).fill('Mine');
  patch('Option 3: ~1600 Kcals', {});
  coach.tables.meal_templates = templates().map((t) => (t.coach_id === null && t.calories_target === 1600 && t.diet_type === 'Vegetarian' ? { ...t, calories_target: 1650, updated_at: '2026-12-19T04:44:00' } : t));
  await save(page).click();
  await expect(page.getByRole('dialog', { name: /was changed by someone else$/ })).toContainText('Saving yours over it moves the template to 1,600 kcal Vegetarian. Clients with a 1,650 kcal Vegetarian target and no plan of their own see this template in the app. After this change they see no plan.');
});

test('"Save now" while leaving asks first when clients would lose a template, and stays', async ({ page }) => {
  coach.allow('meal_templates');
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await page.getByRole('button', { name: 'Edit targets' }).click();
  await setTargets(page, '1650');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Clients', exact: true }).click();
  await page.getByRole('dialog', { name: 'Unsaved changes' }).getByRole('button', { name: 'Save now' }).click();
  await expect(page.getByRole('dialog', { name: 'Move “Option 3: ~1600 Kcals” to 1,650 kcal Vegetarian?' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page).toHaveURL(/\/coach\/templates$/);
  await page.getByRole('dialog').getByRole('button', { name: 'Save template' }).click();
  await expect(status(page)).toHaveText('Saved just now');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Clients', exact: true }).click();
  await expect(page).toHaveURL(/\/coach\/clients$/);
});

test('a save that is still on its way: leaving says so, and a failure is told wherever the coach is', async ({ page }) => {
  coach.allow('meal_templates');
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await amount(page, 'Rice, raw').fill('80');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_templates**`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    await held;
    return route.abort('failed');
  });
  await save(page).click();
  await back(page).click();
  const still = page.getByRole('dialog', { name: 'Still saving' });
  await expect(still).toContainText('“Riya canteen days” is being saved. Wait for it, or leave now?');
  await still.getByRole('button', { name: 'Leave now' }).click();
  await expect(card(page, /Riya canteen days/)).toBeVisible();
  release();
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText('Couldn\'t save “Riya canteen days”.');
  await card(page, /Riya canteen days/).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
});

test('a coach without the permission can use a shared template but not change it', async ({ page }) => {
  mayNotShare();
  await templatesPage(page, 'Shared');
  await expect(page.getByRole('button', { name: 'New template' })).toHaveCount(0);
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await expect(page.getByRole('heading', { name: 'Option 3: ~1600 Kcals' })).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Assign to clients' })).toBeVisible();
  await page.getByRole('button', { name: 'Copy to your templates' }).click();
  await expect(nameField(page)).toHaveValue('Option 3: ~1600 Kcals (copy)');
  await expect(header(page)).toContainText('Yours');
  await expect(status(page)).toHaveText(`Not saved yet · ${KEPT}`);
  await page.getByRole('button', { name: 'More template options' }).click();
  await expect(page.getByRole('menuitem', { name: 'Share a copy with all coaches' })).toBeDisabled();
  expect(coach.writes).toEqual([]);
});

/** The answer to "may this coach change shared templates" fails until `ok` is called. */
const permissionFails = async (page: Page) => {
  let failing = true;
  await page.route(/\/rest\/v1\/users\?select=can_edit_global_templates/, (route) => (failing ? route.abort('failed') : route.fallback()));
  return { ok: () => { failing = false; } };
};
const mayNotShare = () => { coach.tables.users = coach.tables.users.map((u) => (u.id === COACH_ID ? { ...u, can_edit_global_templates: false } : u)); };
/** A new shared template with a food in it, not saved, and the library after a reload. */
const unsavedShared = async (page: Page) => {
  await templatesPage(page, 'Shared');
  await page.getByRole('button', { name: 'New template' }).click();
  await setTargets(page, '1450', 'Vegetarian');
  await nameField(page).fill('Mine 1450');
  await addFood(page, 'Lunch', 'rice raw');
  await expect(status(page)).toHaveText(`Not saved yet · ${KEPT}`);
};

test('minor 3: what another coach has not saved on this computer isn’t in the library, and stays theirs', async ({ page }) => {
  await unsavedShared(page);
  const theirs = 'dawnage-template-draft:someone-else';
  await page.evaluate(([mine, other]) => {                                 // as if another coach had made it here
    const key = Object.keys(localStorage).find((k) => k.startsWith(mine))!;
    localStorage.setItem(`${other}:${key.slice(mine.length)}`, localStorage.getItem(key)!);
  }, [`dawnage-template-draft:${COACH_ID}:`, theirs]);
  await back(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
  await expect(library(page)).toHaveCount(18);
  await expect(card(page, /Mine 1450/)).toHaveCount(0);
  expect(await page.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)).length, theirs)).toBe(1);
});

test('I9: when the permission can’t be read, an unsaved shared template isn’t called deleted, and Retry opens it', async ({ page }) => {
  await unsavedShared(page);
  const permission = await permissionFails(page);
  await templatesPage(page, 'Shared');
  const notice = page.getByRole('alert').filter({ hasText: 'We couldn\'t check whether you can change shared templates.' });
  await expect(notice).toBeVisible();                                      // it says why "New template" is missing
  await expect(page.getByRole('button', { name: 'New template' })).toHaveCount(0);
  await card(page, /Mine 1450.*Not saved yet/).click();
  await expect(page.getByRole('heading', { name: '“Mine 1450” isn\'t saved yet' })).toBeVisible();
  await expect(notice).toContainText('Your changes are still kept on this device.');
  await expect(page.getByText(/Someone deleted it|doesn't exist any more/)).toHaveCount(0);
  permission.ok();
  await notice.getByRole('button', { name: 'Retry' }).click();
  await expect(nameField(page)).toHaveValue('Mine 1450');
  await expect(amount(page, 'Rice, raw')).toBeVisible();
  await back(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Keep for later' }).click();
  await expect(page.getByRole('button', { name: 'New template' })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test('I9: a shared template with unsaved changes says that they are there, and Retry brings them back', async ({ page }) => {
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await nameField(page).fill('Renamed 1600');
  const permission = await permissionFails(page);
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Unsaved changes/).click();
  await expect(page.getByRole('heading', { name: 'Option 3: ~1600 Kcals' })).toBeVisible();
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('We couldn\'t check whether you can change shared templates. Your changes are still kept on this device.');
  permission.ok();
  await notice.getByRole('button', { name: 'Retry' }).click();
  await expect(nameField(page)).toHaveValue('Renamed 1600');
});

test('I9: changes to a shared template by a coach who may no longer change it can be copied, and are not lost', async ({ page }) => {
  coach.allow('meal_templates');
  await unsavedShared(page);
  await back(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Keep for later' }).click();
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  await nameField(page).fill('Renamed 1600');
  mayNotShare();
  await templatesPage(page, 'Shared');
  await card(page, /Mine 1450.*Not saved yet/).click();
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('You can\'t change shared templates. Your changes are still kept on this device: copy them to go on with a template of your own.');
  await notice.getByRole('button', { name: 'Copy to your templates' }).click();
  await expect(nameField(page)).toHaveValue('Mine 1450 (copy)');
  await expect(amount(page, 'Rice, raw')).toBeVisible();
  await save(page).click();
  await expect(status(page)).toHaveText('Saved just now');
  expect(byName('Mine 1450 (copy)')).toMatchObject({ coach_id: COACH_ID, calories_target: 1450 });
  await back(page).click();
  await page.getByRole('tab', { name: 'Shared' }).click();
  await expect(card(page, /~1600 Kcals.*Unsaved changes/)).toBeVisible();
  await expect(card(page, /Mine 1450/)).toHaveCount(0);                    // it lives on as the copy
  // One that is saved: what everyone has is shown, and the changes can be copied.
  await card(page, /~1600 Kcals.*Unsaved changes/).click();
  await expect(page.getByRole('heading', { name: 'Option 3: ~1600 Kcals' })).toBeVisible();
  await notice.getByRole('button', { name: 'Copy to your templates' }).click();
  await expect(nameField(page)).toHaveValue('Renamed 1600 (copy)');
});

// ------------------------------------------------------------------------------------------- assigning

const pick = async (page: Page, ...names: string[]) => {
  const dialog = page.getByRole('dialog');
  for (const name of names) await dialog.getByRole('checkbox', { name }).click();
  await dialog.getByRole('button', { name: `Check ${names.length} client${names.length === 1 ? '' : 's'}` }).click();
};
const listed = (page: Page, name: string) => page.getByRole('dialog').getByRole('listitem', { name });
const sentTo = () => coach.writes.filter((w) => w.table === 'rpc/save_meal_plan').map((w) => (w.body as { p_client: string }).p_client);
/** The database answers that it didn't save. */
const failFor = (page: Page, id: string, times = 1) => {
  let left = times;
  return page.route(RPC, (route) => ((route.request().postDataJSON() as { p_client: string }).p_client === id && left-- > 0
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, json: { code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null } }) : route.fallback()));
};

test('assigning to three clients: whose plan goes is shown first, one fails, and Retry sends only that one', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Each client gets these meals, with its targets (1,750 kcal, 110 g protein) and diet type (Eggetarian).');
  await pick(page, 'Priya Nair', 'Rahul Iyer', 'Neha Kapoor');
  await expect(dialog).toContainText('This replaces the current plan of 1 client; 2 clients have none yet.');
  await expect(listed(page, 'Priya Nair')).toContainText('Now: 1,750 kcal Eggetarian, published 12 Dec. It will be replaced.');
  await expect(listed(page, 'Rahul Iyer')).toContainText('No plan of their own yet.');
  expect(coach.writes).toEqual([]);

  await failFor(page, RAHUL_ID);
  await dialog.getByRole('button', { name: 'Assign to 3 clients' }).click();
  await expect(dialog.getByRole('status').first()).toHaveText('2 of 3 clients have the new plan. Nothing changed for Rahul Iyer.');
  await expect(listed(page, 'Rahul Iyer')).toContainText('Nothing changed');
  await expect(listed(page, 'Priya Nair')).toContainText('Has the new plan');
  await expect(page.getByText(/Couldn't publish/)).toHaveCount(0);           // one summary, not a message for each
  expect(sentTo().sort()).toEqual([NO_PLAN_ID, PRIYA_ID].sort());
  await dialog.getByRole('button', { name: 'Retry 1 client' }).click();
  await expect(dialog.getByRole('status').first()).toHaveText('3 clients have the new plan.');
  expect(sentTo().sort()).toEqual([NO_PLAN_ID, PRIYA_ID, RAHUL_ID].sort());   // nobody twice
  for (const write of coach.writes) {
    expect(write.body).toEqual({ p_client: expect.any(String), p_pointer: JSON.parse(toPointer(ITEMS)), p_meals: JSON.parse(JSON.stringify(toSaveMeals(ITEMS))) });
  }
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Assign to clients' })).toBeFocused();
});

test('assigning works with the keyboard alone', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).focus();
  await page.keyboard.press('Enter');
  await expect(back(page)).toBeFocused();
  await page.getByRole('button', { name: 'Assign to clients' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Find a client' })).toBeFocused();
  await page.keyboard.type('neha');
  await page.keyboard.press('Tab');                                      // all that match
  await page.keyboard.press('Tab');
  await expect(page.getByRole('checkbox', { name: 'Neha Kapoor' })).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Check 1 client' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('None of the chosen clients has a plan of their own yet.')).toBeFocused();   // read out first
  await expect(page.getByRole('button', { name: 'Assign to 1 client' })).toBeEnabled();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Leave out Neha Kapoor' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByText('Neha Kapoor has the new plan.')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Assign to clients' })).toBeFocused();
  expect(sentTo()).toEqual([NO_PLAN_ID]);
});

test('an old text template is assigned as it was written, snack included', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await templatesPage(page);
  await card(page, /Riya lean 1600/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await pick(page, 'Neha Kapoor');
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to 1 client' }).click();
  await expect(page.getByRole('dialog').getByRole('status').first()).toHaveText('Neha Kapoor has the new plan.');
  const { p_pointer, p_meals } = coach.writes[0].body as { p_pointer: Row; p_meals: Row[] };
  expect(p_pointer).toMatchObject({ calories: 1600, dietType: 'Eggetarian' });
  expect(p_meals.map((m) => m.meal_type)).toEqual(['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner']);
  expect(p_meals[1]).toEqual({ meal_type: 'Mid Morning Snack', description: 'Apple (1 pcs), Almond (10 pcs)', calories: 192, protein: 14.4, carbs: 19.2, fats: 6.4, items: null });
});

test('warnings by name: an allergy, another diet type, and changes kept on this device', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  coach.tables.onboarding_questionnaire = coach.tables.onboarding_questionnaire.map((r) => (r.user_id === NO_PLAN_ID ? { ...r, answers: 'not json' } : r));
  addItemTemplate();
  patch('Riya canteen days', { content: toTemplateContent({ ...ITEMS, meals: ITEMS.meals.map((m) => (m.key === 'dinner' ? { key: m.key, title: '', items: [], legacy: { description: 'Prawns (100 g), Rice (60 g)', calories: 400, protein: 20, carbs: 50, fats: 4 } } : m)) }) });
  await open(page, PRIYA_ID, '124 kcal under');
  await amount(page, 'Rice, raw').fill('90');
  await expect.poll(async () => (await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(90);
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await pick(page, 'Asha Rao', 'Sana Qureshi', 'Priya Nair', 'Neha Kapoor', 'Vikram Shah');
  // The prawns in an Eggetarian plan concern everyone, whether their diet type is that one (Priya) or not known (Vikram).
  const first = page.getByRole('region', { name: 'Check these first (5)' });
  await expect(first.getByRole('listitem')).toHaveText([/Asha Rao/, /Neha Kapoor/, /Priya Nair/, /Sana Qureshi/, /Vikram Shah/]);
  await expect(page.getByRole('dialog').getByText('Labelled Eggetarian, but has Prawns (100 g).')).toBeVisible();
  await expect(listed(page, 'Priya Nair')).toContainText('Not eggetarian: Prawns (100 g)');
  await expect(listed(page, 'Asha Rao')).toContainText('Allergic to prawns: Prawns (100 g)');
  await expect(listed(page, 'Neha Kapoor')).toContainText("Allergies couldn't be read, so they aren't checked");
  await expect(listed(page, 'Sana Qureshi')).toContainText('Vegetarian now, this plan is Eggetarian: Whole egg, Prawns (100 g)');
  await expect(listed(page, 'Priya Nair')).toContainText('Your unpublished changes for them stay on this device.');
  // Leave out the one it would hurt, and go on without going back.
  await page.getByRole('button', { name: 'Leave out Asha Rao' }).click();
  await expect(listed(page, 'Asha Rao')).toHaveCount(0);
  await page.getByRole('button', { name: 'Assign to 4 clients' }).click();
  await expect(page.getByRole('dialog').getByRole('status').first()).toHaveText('4 clients have the new plan.');
  expect(sentTo().sort()).toEqual([PRIYA_ID, SANA_ID, NO_PLAN_ID, VIKRAM_ID].sort());
  expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(90);   // still there, as promised
});

test('T12-12, T12-14: allergies by family, the client’s own words, and nobody unanswered under "No warnings"', async ({ page }) => {
  const long = `Lactose intolerant. ${'It started when I was small and comes back every winter. '.repeat(4)}Penicillin too.`;
  const said: [string, string][] = [[VIKRAM_ID, 'Nuts'], [RAHUL_ID, long], [SANA_ID, 'dust,\npenicillin'], [NO_PLAN_ID, 'Not that I know of']];
  coach.tables.onboarding_questionnaire = said.map(([user_id, q64], n) => ({ id: `q${n}`, user_id, created_at: '2026-12-01T10:00:00', answers: JSON.stringify({ q64 }) }));
  coach.tables.users = coach.tables.users.map((u) => (u.id === SANA_ID ? { ...u, active_meal_plan: null } : u));
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await pick(page, 'Vikram Shah', 'Rahul Iyer', 'Sana Qureshi', 'Priya Nair', 'Neha Kapoor');
  await expect(page.getByRole('region', { name: 'Check these first (3)' }).getByRole('listitem')).toHaveText([/Rahul Iyer/, /Vikram Shah/, /Sana Qureshi/]);
  await expect(page.getByRole('region', { name: 'No allergy answer on file (1)' }).getByRole('listitem')).toHaveText([/Priya Nair/]);
  await expect(page.getByRole('region', { name: 'No warnings (1)' }).getByRole('listitem')).toHaveText([/Neha Kapoor/]);
  await expect(listed(page, 'Vikram Shah')).toContainText('Allergic to nuts: Almonds');
  await expect(listed(page, 'Vikram Shah')).toContainText('Wrote “Nuts” about allergies.');
  await expect(listed(page, 'Sana Qureshi')).toContainText('Wrote “dust, penicillin” about allergies. No food here matches by name.');
  await expect(listed(page, 'Rahul Iyer')).toContainText('Allergic to lactose: Low fat milk, Curd (dahi)');
  await expect(listed(page, 'Rahul Iyer')).not.toContainText('Penicillin');
  await listed(page, 'Rahul Iyer').getByRole('button', { name: 'Show all' }).click();
  await expect(listed(page, 'Rahul Iyer')).toContainText('Penicillin too.” about allergies.');
});

test('T12-15: a plan labelled Vegetarian with chicken in it is pointed out, to read and to assign', async ({ page }) => {
  coach.tables.meal_templates = templates().map((t) => (t.name === 'Option 3: ~1600 Kcals' && t.diet_type === 'Vegetarian'
    ? { ...t, content: JSON.stringify({ breakfast: { description: 'Chicken Breast (100 g), Egg Whites (2 pcs)', calories: 200, protein: 40, carbs: 1, fats: 3 } }) } : t));
  coach.tables.users = coach.tables.users.map((u) => ({ ...u, ...(u.id === SANA_ID ? { active_meal_plan: JSON.stringify({ calories: 1600, dietType: 'Vegetarian' }) } : {}), can_edit_global_templates: false }));
  await templatesPage(page, 'Shared');
  await card(page, /~1600 Kcals.*Vegetarian/).first().click();
  const says = 'Labelled Vegetarian, but has Chicken Breast (100 g) and Egg Whites (2 pcs).';
  await expect(page.getByRole('region', { name: 'Meals' })).toContainText(says);
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await pick(page, 'Sana Qureshi', 'Neha Kapoor');
  await expect(page.getByRole('dialog').getByText(says)).toBeVisible();
  await expect(listed(page, 'Sana Qureshi')).toContainText('Not vegetarian: Chicken Breast (100 g), Egg Whites (2 pcs)');
  await expect(listed(page, 'Neha Kapoor')).toContainText('Not vegetarian: Chicken Breast (100 g), Egg Whites (2 pcs)No diet type on file.');
});

test('the answer of a save is lost: the client’s own plan decides who has it', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await pick(page, 'Rahul Iyer', 'Neha Kapoor');
  // Rahul's save lands, but the connection drops before the answer. After Neha's, nothing can be read either.
  await page.route(RPC, async (route) => {
    const sent = route.request().postDataJSON() as { p_client: string; p_pointer: Row; p_meals: Row[] };
    if (sent.p_client === RAHUL_ID) {
      coach.tables.meal_plans = [...coach.tables.meal_plans, ...sent.p_meals.map((m, n) => ({ ...m, id: `r${n}`, user_id: RAHUL_ID, day_of_week: 'Daily', calories_target: sent.p_pointer.calories, diet_type: sent.p_pointer.dietType }))];
      coach.tables.users = coach.tables.users.map((u) => (u.id === RAHUL_ID ? { ...u, active_meal_plan: JSON.stringify(sent.p_pointer) } : u));
    } else await page.route((url) => url.pathname.endsWith('/users') && url.searchParams.get('id') === `eq.${NO_PLAN_ID}`, (r) => r.abort('failed'));
    await route.abort('failed');
  });
  await page.getByRole('button', { name: 'Assign to 2 clients' }).click();
  await expect(page.getByRole('dialog').getByRole('status').first()).toHaveText("1 of 2 clients has the new plan. We couldn't confirm that Neha Kapoor has the new plan.");
  await expect(listed(page, 'Rahul Iyer')).toContainText('Has the new plan');
  await expect(page.getByRole('button', { name: 'Retry 1 client' })).toBeEnabled();
});

test('T12-16: a lost connection is never "Nothing changed", also when a Retry is stopped', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  const five = ['Vikram Shah', 'Karan Malhotra', 'Rahul Iyer', 'Neha Kapoor', 'Arjun Mehta'];
  await pick(page, ...five);
  const dialog = page.getByRole('dialog');
  await page.route(RPC, (route) => route.abort('failed'));
  await dialog.getByRole('button', { name: 'Assign to 5 clients' }).click();
  await expect(dialog.getByRole('status').first()).toHaveText(/^We couldn't confirm that .* have the new plan\.$/);
  await expect(dialog.getByText('Nothing changed')).toHaveCount(0);
  await expect(dialog.getByRole('listitem').filter({ hasText: "Couldn't confirm that they have it" })).toHaveCount(5);
  // Three go out again and wait. The coach stops: those three still end, and nobody knows more about the other two.
  const held: (() => Promise<void>)[] = [];
  await page.unroute(RPC);
  await page.route(RPC, (route) => { held.push(() => route.fallback()); });
  await dialog.getByRole('button', { name: 'Retry 5 clients' }).click();
  await expect.poll(() => held.length).toBe(3);
  await dialog.getByRole('button', { name: 'Stop' }).click();
  await Promise.all(held.map((go) => go()));
  await expect(dialog.getByRole('status').first()).toHaveText(/^3 of 5 clients have the new plan\. We couldn't confirm that .* have the new plan\.$/);
  await expect(dialog.getByRole('listitem').filter({ hasText: "Couldn't confirm that they have it" }).filter({ hasText: 'Not sent again: you stopped it.' })).toHaveCount(2);
  await expect(dialog.getByText('Nothing changed')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Retry 2 clients' })).toBeEnabled();
});

test('nothing goes out before everything about the clients has been read', async ({ page }) => {
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await page.route(`${FAKE_SUPABASE}/rest/v1/onboarding_questionnaire**`, (route) => route.abort('failed'));
  await pick(page, 'Asha Rao');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('nothing can be checked. Nothing has been changed.');
  await expect(page.getByRole('button', { name: 'Assign to 1 client' })).toBeDisabled();
  await page.unroute(`${FAKE_SUPABASE}/rest/v1/onboarding_questionnaire**`);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(listed(page, 'Asha Rao')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Assign to 1 client' })).toBeEnabled();
  expect(coach.writes).toEqual([]);
});

test('I3: a run that ends while the next page is still loading says how it ended', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  addItemTemplate();
  await page.addInitScript(() => {                                       // the clients page comes before this one, and its code isn't loaded yet
    if (location.pathname !== '/coach/templates' || history.state === 'here') return;
    history.replaceState(null, '', '/coach/clients');
    history.pushState('here', '', '/coach/templates');
  });
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await pick(page, 'Rahul Iyer');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await route.abort('failed'); });
  const loaded = await holdPageCode(page, 'CoachClientsPage');
  await page.getByRole('button', { name: 'Assign to 1 client' }).click();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/coach\/clients$/);
  release();
  await expect(page.getByText("We couldn't confirm that Rahul Iyer has the new plan.").first()).toBeVisible();
  loaded();
  await expect(page.getByRole('heading', { name: 'Clients', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText("We couldn't confirm that Rahul Iyer has the new plan.");
});

test('150 clients: search, choose all that match, a few at a time, stop, and one message when the coach has left', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  const one = coach.tables.users.find((u) => u.id === RAHUL_ID)!;
  const many = Array.from({ length: 150 }, (_, n) => ({ ...one, id: `00000000-0000-4000-0009-${String(n).padStart(12, '0')}`, full_name: `Client ${String(n).padStart(3, '0')}`, email: `c${n}@example.invalid` }));
  coach.tables.users = [...coach.tables.users, ...many];
  addItemTemplate();
  await page.goto('/coach/clients');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Templates' }).click();
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('All 158 clients')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Find a client' }).fill('client 14');
  await dialog.getByText('All 10 that match').click();
  await expect(dialog.getByRole('status')).toHaveText('10 chosen');
  await expect(dialog.getByRole('checkbox', { name: 'All 10 that match' })).toBeChecked();
  await dialog.getByRole('textbox', { name: 'Find a client' }).fill('');
  await expect(dialog.getByRole('checkbox', { name: 'All 158 clients' })).toHaveAttribute('aria-checked', 'false');   // ten are not all
  await dialog.getByText('All 158 clients').click();
  await expect(dialog.getByRole('button', { name: 'Check 158 clients' })).toBeInViewport();
  await dialog.getByRole('button', { name: 'Check 158 clients' }).click();
  await expect(dialog.getByRole('button', { name: 'Assign to 158 clients' })).toBeInViewport();

  let now = 0;
  let most = 0;
  await page.route(RPC, async (route) => { now += 1; most = Math.max(most, now); await new Promise((r) => setTimeout(r, 40)); now -= 1; await route.fallback(); });
  await dialog.getByRole('button', { name: 'Assign to 158 clients' }).click();
  await expect(dialog.getByRole('status').first()).toHaveText(/^\d+ of 158 clients have the new plan so far\.$/);
  await page.keyboard.press('Escape');                                   // it can't be closed by accident while it runs
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Stop' }).click();
  await expect(dialog.getByRole('button', { name: /^Retry \d+ clients$/ })).toBeVisible();
  const done = sentTo().length;
  expect(done).toBeLessThan(158);
  await expect(dialog.getByRole('status').first()).toContainText(`${done} of 158 clients have the new plan.`);
  await expect(dialog.getByRole('listitem').first()).toContainText('Not sent: you stopped it.');
  await dialog.getByRole('button', { name: `Retry ${158 - done} clients` }).click();
  await expect(dialog.getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.goBack();                                                   // it goes on, and says how it ended
  await expect(page).toHaveURL(/\/coach\/clients$/);
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText('158 clients have the new plan.', { timeout: 30_000 });
  expect(most).toBeLessThanOrEqual(3);
  expect(new Set(sentTo()).size).toBe(158);
  expect(sentTo()).toHaveLength(158);                                    // nobody twice
});

test('minor 2: a chosen client who left the coach’s list doesn’t hold up the others', async ({ page }) => {
  addItemTemplate();
  await templatesPage(page);
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  const dialog = page.getByRole('dialog');
  for (const name of ['Priya Nair', 'Rahul Iyer', 'Neha Kapoor']) await dialog.getByRole('checkbox', { name }).click();
  coach.tables.users = coach.tables.users.filter((u) => u.id !== RAHUL_ID);
  await dialog.getByRole('button', { name: 'Check 3 clients' }).click();
  await expect(dialog.getByRole('alert')).toContainText('A client you chose isn\'t in your list any more. Go back: they are left out there.');
  await expect(dialog.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(dialog.getByText('2 chosen')).toBeVisible();
  await dialog.getByRole('button', { name: 'Check 2 clients' }).click();
  await expect(dialog.getByRole('button', { name: 'Assign to 2 clients' })).toBeEnabled();
});

test('minor 4: once the coach has signed out, no message names a client', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  addItemTemplate();
  await page.goto('/coach/clients');
  await expect(page.getByText('Priya Nair').first()).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Templates', exact: true }).click();
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await card(page, /Riya canteen days/).click();
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await pick(page, 'Priya Nair', 'Rahul Iyer');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; return route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, json: { code: '42501', message: 'permission denied', details: null, hint: null } }); });
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to 2 clients' }).click();
  await page.goBack();
  await expect(page).toHaveURL(/\/coach\/clients$/);
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  release();
  const messages = page.getByRole('region', { name: /^Notifications/ });
  await expect(messages).toContainText('Not every client has the new plan');
  await expect(messages).toContainText('Nothing changed for 2 clients.');
  await expect(page.locator('body')).not.toContainText(/Priya|Rahul/);
});

test('minor 4: a message that names a client goes when the coach signs out', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await open(page, PRIYA_ID, '124 kcal under');
  await amount(page, 'Rice, raw').fill('80');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; return route.abort('failed'); });
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Clients', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave now' }).click();
  await expect(page).toHaveURL(/\/coach\/clients$/);
  release();
  const messages = page.getByRole('region', { name: /^Notifications/ });
  await expect(messages).toContainText('Couldn\'t publish Priya');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('body')).not.toContainText('Priya');
});

// ------------------------------------------------------------------------------------------- from a client's plan

test('"Save as template" makes the coach’s own, without the client’s name', async ({ page }) => {
  coach.allow('meal_templates');
  await open(page, PRIYA_ID, '124 kcal under');
  await page.getByRole('button', { name: 'Lock amount of Low fat milk' }).click();
  await amount(page, 'Rice, raw').fill('80');
  await page.getByRole('button', { name: 'Save as template' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save as template' });
  await expect(dialog.getByLabel('Template name')).toHaveValue('1,750 kcal Eggetarian');
  await dialog.getByLabel('Template name').fill('Office lunch 1750');
  await dialog.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText('Saved to your templates');
  await expect(page.getByRole('button', { name: 'Save as template' })).toBeFocused();
  const made = byName('Office lunch 1750');
  expect(made).toMatchObject({ coach_id: COACH_ID, calories_target: 1750, diet_type: 'Eggetarian' });
  expect(JSON.stringify(made)).not.toContain('Priya');
  const content = JSON.parse(made.content as string);
  expect(content.lunch.items[0].quantity).toBe(80);                      // the plan as it is on screen
  expect(JSON.stringify(content)).not.toContain('locked');
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');             // and Priya's changes are still hers
});

test('"Copy to clients": the source isn’t in the list, and an allergy the plan breaks is named first', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await open(page, PRIYA_ID, '124 kcal under');
  await addFood(page, 'Dinner', 'peanut butter');
  await page.getByRole('button', { name: 'Copy to clients' }).click();
  const dialog = page.getByRole('dialog', { name: "Copy Priya's plan to clients" });
  await expect(dialog.getByRole('listitem')).toHaveCount(7);
  await expect(dialog.getByRole('checkbox', { name: 'Priya Nair' })).toHaveCount(0);
  await pick(page, 'Asha Rao', 'Neha Kapoor');
  await expect(page.getByRole('region', { name: 'Check these first (1)' })).toContainText('Allergic to peanuts: Peanut butter');
  await expect(listed(page, 'Asha Rao')).toContainText('Now: 1,600 kcal Eggetarian, published 10 Dec. It will be replaced.');
  await expect(page.getByRole('dialog')).toContainText("This includes changes to Priya's plan that aren't published yet.");   // M2
  await page.getByRole('button', { name: 'Back' }).click();
  await dialog.getByRole('checkbox', { name: 'Asha Rao' }).click();
  await dialog.getByRole('button', { name: 'Check 1 client' }).click();
  await page.getByRole('button', { name: 'Copy to 1 client' }).click();
  await expect(page.getByRole('dialog').getByRole('status').first()).toHaveText('Neha Kapoor has the new plan.');
  expect(sentTo()).toEqual([NO_PLAN_ID]);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(row(page, 'Peanut butter')).toBeVisible();                // Priya's own draft is as it was
  await open(page, NO_PLAN_ID, 'Published 19 Dec');
  await expect(row(page, 'Peanut butter')).toBeVisible();
  await expect(day(page)).toContainText('/ 1,750');
});

test('"Copy to clients" of a plan as it is published says nothing about changes', async ({ page }) => {
  await open(page, PRIYA_ID, '124 kcal under');
  await page.getByRole('button', { name: 'Copy to clients' }).click();
  await pick(page, 'Neha Kapoor');
  await expect(listed(page, 'Neha Kapoor')).toBeVisible();
  await expect(page.getByRole('dialog')).not.toContainText("aren't published yet");
});

test('an admin viewing a coach can use that coach’s templates, but not change them', async ({ page }) => {
  await page.addInitScript(([session, id]) => {
    localStorage.setItem('sb-preview-auth-token', session);
    sessionStorage.setItem('dawnage_viewed_coach_id', id);
  }, [JSON.stringify(authSession('admin')), COACH_ID] as const);
  await page.route(`${FAKE_SUPABASE}/auth/v1/user`, (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(authSession('admin').user) }));
  await page.goto('/coach/templates');
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await page.getByRole('tab', { name: 'Yours' }).click();
  await expect(library(page)).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'New template' })).toHaveCount(0);
  await card(page, /Riya lean 1400/).click();
  await expect(page.getByText('Only the coach it belongs to can change it.')).toBeVisible();
  await expect(save(page)).toHaveCount(0);
});
