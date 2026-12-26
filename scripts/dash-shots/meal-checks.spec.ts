/**
 * What the meal plan builder does about mistakes: amounts that can't be right, foods against an allergy, a day far from its target.
 * It asks and points; it never stops the coach (spec §10.7).
 */
import { expect, test, type Page } from '@playwright/test';
import { mealNutrients, roundNutrients } from '../../client/src/lib/nutrition/compute';
import type { MealItem } from '../../client/src/lib/nutrition/types';
import { ASHA_ID, COACH_ID, FINISHED, PRIYA_ID, authSession, type Row } from './fixtures';
import { FAKE_SUPABASE } from './fake-supabase';
import { RPC, addField, addFood, amount, coachPage, day, meal, open, row, status } from './meal-page';

const coach = coachPage();
const openPlan = (page: Page) => open(page, PRIYA_ID, '124 kcal under');
const publish = (page: Page) => page.getByRole('button', { name: 'Publish to Priya' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Check before you publish' });
const toCheck = (page: Page) => page.getByRole('region', { name: 'To check' });
const published = () => coach.writes.filter((w) => w.table.includes('save_meal_plan')).length;
const plain = (name: string, extra: object = {}) => ({ id: `f-${name}`, name, serving_size: 100, serving_unit: 'g', calories: 146, protein: 4, carbs: 30, fats: 1, verified: false, diet_tag: 'veg', aliases: [], portions: [], coach_id: null, hidden: false, ...extra });
/** The tables are shared with the tests that run after this one: a new list, never a change in the old one. */
const addToList = (...foods: Row[]) => { coach.tables.food_items = [...coach.tables.food_items, ...foods]; };
const mark = 'Check the amount';

test('"2 uttapam" adds the usual amount, never 2 g, and says why', async ({ page }) => {
  addToList(plain('Uttapam'));
  await openPlan(page);
  await addField(page, 'Breakfast').fill('2 uttapam');
  const first = meal(page, 'breakfast').getByRole('option').first();
  await expect(first).toContainText('100 g · 146 kcal');
  await expect(first).toContainText('typed amount not used');
  await addField(page, 'Breakfast').press('Enter');
  const added = row(meal(page, 'breakfast'), 'Uttapam');
  await expect(amount(page, 'Uttapam')).toHaveValue('100');
  await expect(amount(page, 'Uttapam')).toBeFocused();
  await expect(added.getByText("You typed 2, but the weight of one isn't known. Check the grams.")).toBeVisible();
  await page.keyboard.type('80');                                   // the amount is selected: typing puts it right
  await expect(amount(page, 'Uttapam')).toHaveValue('80');
  await expect(added.getByText(/You typed 2/)).toHaveCount(0);
  await addFood(page, 'Dinner', '2 roti');                          // a food that is counted in pieces has nothing to say
  await expect(amount(meal(page, 'dinner'), 'Roti (wheat flour)').last()).toHaveValue('2');
  await expect(page.getByText(/You typed/)).toHaveCount(0);
});

test('an amount that looks wrong is marked once it stays, and nothing on the page moves', async ({ page }) => {
  await openPlan(page);
  await expect(page.getByText(mark)).toHaveCount(0);
  await expect(toCheck(page)).toHaveCount(0);
  const rice = row(page, 'Rice, raw');
  const field = amount(page, 'Rice, raw');
  const place = async () => JSON.stringify([await rice.boundingBox(), await row(page, 'Masoor dal, cooked').boundingBox(), await field.boundingBox()]);
  await field.click();
  const before = await place();
  await page.keyboard.type('250', { delay: 120 });                  // "2" on the way to 250 is not a mistake
  expect(await page.getByText(mark).count()).toBe(0);
  await page.waitForTimeout(900);
  expect(await page.getByText(mark).count()).toBe(0);
  await field.fill('2');
  await expect(rice.getByText(mark)).toBeVisible();
  expect(await place()).toBe(before);
  const line = toCheck(page).getByRole('button', { name: 'Lunch · Rice, raw: 2 g is only 7 kcal.' });
  await expect(line).toBeVisible();
  await page.getByRole('heading', { name: 'Meal plan', exact: true }).focus();
  await line.click();
  await expect(field).toBeFocused();
  await field.fill('60');
  await expect(rice.getByText(mark)).toHaveCount(0);
  await expect(toCheck(page)).toHaveCount(0);
});

test('publishing asks about it first, and once', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await openPlan(page);
  await amount(page, 'Rice, raw').fill('2');
  await publish(page).click();
  await expect(question(page)).toContainText('Lunch · Rice, raw: 2 g is only 7 kcal.');
  await expect(question(page)).toContainText('Priya will see the plan like this.');
  await question(page).getByRole('button', { name: 'Go back' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(amount(page, 'Rice, raw')).toBeFocused();
  expect(published()).toBe(0);
  await publish(page).click();
  await question(page).getByRole('button', { name: 'Publish anyway' }).click();
  await expect(status(page)).toContainText('Published just now');
  await expect(publish(page)).toBeFocused();
  expect(published()).toBe(1);
  // The coach has said that this amount is meant. Another change goes out without the same question.
  await amount(page, 'Low fat milk').fill('250');
  await publish(page).click();
  await expect(status(page)).toContainText('Published just now');
  expect(published()).toBe(2);
  await amount(page, 'Rice, raw').fill('3');
  await publish(page).click();
  await expect(question(page)).toContainText('3 g is only 11 kcal');
});

test('a plan with nothing odd in it is published without a question', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await openPlan(page);
  await amount(page, 'Rice, raw').fill('70');
  await publish(page).click();
  await expect(status(page)).toContainText('Published just now');
  await expect(question(page)).toHaveCount(0);
});

test('a retry after a failure does not ask again', async ({ page }) => {
  await openPlan(page);
  await page.route(RPC, (route) => route.abort('failed'));
  await amount(page, 'Rice, raw').fill('2');
  await publish(page).click();
  await question(page).getByRole('button', { name: 'Publish anyway' }).click();
  await expect(page.getByRole('alert')).toContainText("Couldn't publish.");
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText("Couldn't publish.");
});

test('a food against an allergy, and a day far from its target, are asked about too', async ({ page }) => {
  coach.tables.users = coach.tables.users.map((u) => (u.id === PRIYA_ID ? { ...u, profile_data: { ...(u.profile_data as object), allergies: 'Peanuts' } } : u));
  await openPlan(page);
  await addFood(page, 'Evening snack', 'peanut butter 300 g');
  await publish(page).click();
  await expect(question(page).getByRole('listitem')).toHaveText([
    'Evening snack · Peanut butter: 300 g is 1,920 kcal.', 'Evening snack · Peanut butter: check allergy: peanuts.', /^The day is 3,546 kcal, 1,796 over the target of 1,750\.$/,
  ]);
});

test('leaving asks with the same list', async ({ page }) => {
  await openPlan(page);
  await amount(page, 'Rice, raw').fill('2');
  await page.getByRole('link', { name: 'Clients' }).first().click();
  const leave = page.getByRole('dialog', { name: 'Unpublished changes' });
  await expect(leave.getByRole('listitem')).toHaveText(['Lunch · Rice, raw: 2 g is only 7 kcal.']);
  await expect(leave.getByRole('button', { name: 'Publish anyway' })).toBeVisible();
  await expect(leave.getByRole('button', { name: 'Publish now' })).toHaveCount(0);
});

test('targets nobody can mean are said while they are typed, and can still be saved', async ({ page }) => {
  await openPlan(page);
  await page.getByRole('button', { name: 'Edit targets' }).click();
  const dialog = page.getByRole('dialog', { name: 'Daily targets' });
  const save = dialog.getByRole('button', { name: 'Save targets' });
  // The dialog grows a little as it opens: where the button is counts once it stands still.
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const at = await save.boundingBox();
  await dialog.getByLabel('Calories').fill('175');
  await expect(dialog.getByText('175 kcal is very low for a whole day.')).toBeVisible();
  expect(await save.boundingBox()).toEqual(at);
  await dialog.getByLabel('Calories').fill('1750');
  await expect(dialog.getByText(/very low/)).toHaveCount(0);
  await dialog.getByLabel('Calories').fill('175');
  await save.click();
  await expect(day(page)).toContainText('/ 175');
});

test("a food whose values don't add up says so in the search and in the plan", async ({ page }) => {
  addToList(plain('Rava upma', { calories: 130, carbs: 164 }), plain('Rava kesari'));
  await openPlan(page);
  await addField(page, 'Breakfast').fill('rava');
  const options = meal(page, 'breakfast').getByRole('option');
  await expect(options.filter({ hasText: 'Rava upma' })).toContainText('values look wrong');
  await expect(options.filter({ hasText: 'Rava kesari' })).toContainText('unverified');
  await options.filter({ hasText: 'Rava upma' }).click();
  await expect(row(page, 'Rava upma')).toContainText('values look wrong');
  await expect(toCheck(page)).toContainText("Rava upma has values that don't add up, so the totals may be wrong.");
});

test('scaling and replacing show an amount that would be wrong', async ({ page }) => {
  addToList(plain('Cucumber', { calories: 15, protein: 0.7, carbs: 3, fats: 0.1 }));
  await openPlan(page);
  await row(page, 'Rice, raw').getByRole('button', { name: 'More options for Rice, raw' }).click();
  await page.getByRole('menuitem', { name: /Replace/ }).click();
  const replace = page.getByRole('dialog', { name: 'Replace Rice, raw' });
  await replace.getByRole('combobox').fill('cucumber');
  await replace.getByRole('option').first().click();
  await expect(replace.getByText('1420 g')).toBeVisible();
  await expect(replace.getByText(/Check the amount/)).toHaveCount(0);
  await replace.getByRole('button', { name: 'Replace', exact: true }).click();
  await page.getByRole('button', { name: 'More options for Lunch' }).click();
  await page.getByRole('menuitem', { name: /Scale this meal/ }).click();
  await page.getByLabel('Calories for lunch').fill('1000');
  await expect(page.getByRole('listitem').filter({ hasText: 'Cucumber' })).toContainText('check');
});

test('copying a plan to other clients names the amount', async ({ page }) => {
  await openPlan(page);
  await amount(page, 'Rice, raw').fill('2');
  await page.getByRole('button', { name: 'Copy to clients' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: 'Neha Kapoor' }).click();
  await dialog.getByRole('button', { name: 'Check 1 client' }).click();
  await expect(dialog.getByText('Check the amount. Lunch · Rice, raw: 2 g is only 7 kcal.')).toBeVisible();
});

test('a custom food that the list already has is pointed out', async ({ page }) => {
  await openPlan(page);
  await addField(page, 'Lunch').fill('tofu');
  await page.getByRole('option', { name: /as a custom food/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a custom food' });
  await expect(dialog.getByText('“Tofu” is already in the food list.')).toBeVisible();
  await dialog.getByLabel('Name').fill('Tofu, home made');
  await expect(dialog.getByText(/already in the food list/)).toHaveCount(0);
});

test('on a phone the note under the amount stays inside the screen', async ({ page }) => {
  addToList(plain('Uttapam'));
  await page.setViewportSize({ width: 375, height: 740 });
  await openPlan(page);
  await addFood(page, 'Breakfast', '2 uttapam');
  const box = (await page.getByText(/You typed 2, but/).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('a written meal is checked as well', async ({ page }) => {
  await open(page, ASHA_ID, 'Meal plan');
  await expect(day(page)).toBeVisible();
  // Asha is allergic to peanuts and prawns, and her plan is written by hand.
  await page.getByRole('button', { name: 'Edit targets' }).click();
  await page.getByRole('dialog').getByLabel('Calories').fill('7500');
  await page.getByRole('dialog').getByRole('button', { name: 'Save targets' }).click();
  await expect(toCheck(page)).toContainText('The target is 7,500 kcal, which is very high for a whole day.');
});

/** Gives a client Priya's published plan with 2 g of rice in it. */
function giveWrongPlan(id: string) {
  const { users, meal_plans } = coach.tables;
  const rows = meal_plans.filter((r) => r.user_id === PRIYA_ID).map((r) => {
    if (r.meal_type !== 'Lunch') return { ...r, id: `${r.id}-${id}`, user_id: id };
    const items = (r.items as MealItem[]).map((i) => (i.food_name === 'Rice, raw' ? { ...i, quantity: 2 } : i));
    return { ...r, id: `${r.id}-${id}`, user_id: id, items, ...roundNutrients(mealNutrients({ key: 'lunch', title: '', items })) };
  });
  coach.tables.meal_plans = [...meal_plans.filter((r) => r.user_id !== id), ...rows];
  const plan = users.find((u) => u.id === PRIYA_ID)!.active_meal_plan;
  coach.tables.users = users.map((u) => (u.id === id ? { ...u, active_meal_plan: plan } : u));
}

test("the templates page lists clients' plans that already have such an amount", async ({ page }) => {
  await page.goto('/coach/templates');
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await expect(page.getByRole('button', { name: /New template/ }).first()).toBeVisible();
  await expect(page.getByText(/Client plans to check/)).toHaveCount(0);
  giveWrongPlan(PRIYA_ID);
  await page.reload();
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  const list = page.getByRole('region', { name: 'Client plans to check (1)' });
  await expect(list.getByRole('listitem')).toHaveText(/Priya.*Lunch · Rice, raw: 2 g is only 7 kcal\./);
  await list.getByRole('link').click();
  await expect(toCheck(page)).toContainText('Rice, raw: 2 g is only 7 kcal.');
});

test('and says so when it could not look', async ({ page }) => {
  await page.route('**/rest/v1/meal_plans*', (route) => route.abort('failed'));
  await page.goto('/coach/templates');
  await page.getByRole('tab', { name: 'Meal Plan' }).click();
  await expect(page.getByRole('alert')).toContainText("Couldn't check your clients' plans for odd amounts.");
  await page.unroute('**/rest/v1/meal_plans*');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

for (const [who, viewed, names] of [['every coach’s clients', null, ['Priya Nair', 'Tara Bose']], ['the clients of the coach they are viewing', COACH_ID, ['Priya Nair']]] as const) {
  test(`an admin sees ${who} there, and no completed client`, async ({ page }) => {
    coach.tables.users = [...coach.tables.users, ...FINISHED];
    const idOf = (name: string) => coach.tables.users.find((u) => u.full_name === name)!.id as string;
    [PRIYA_ID, idOf('Tara Bose'), idOf('Imran Sheikh')].forEach(giveWrongPlan);      // Riya's, another coach's, and one without a coach
    const session = JSON.stringify(authSession('admin'));
    await page.addInitScript(([token, id]) => {
      localStorage.setItem('sb-preview-auth-token', token!);
      if (id) sessionStorage.setItem('dawnage_viewed_coach_id', id);
    }, [session, viewed]);
    await page.route(`${FAKE_SUPABASE}/auth/v1/user`, (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(authSession('admin').user) }));
    await page.goto(viewed ? '/coach/templates' : '/admin/templates');
    await page.getByRole('tab', { name: 'Meal Plan' }).click();
    await expect(page.getByRole('region', { name: `Client plans to check (${names.length})` }).getByRole('link')).toHaveText([...names]);
  });
}
