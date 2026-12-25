/** The Food list: what a coach and an admin may see and change, every write it sends, and what it says when something fails. */
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { fakeSupabase, type FakeWrite } from './fake-supabase';
import { ADMIN_ID, COACH_ID, NOW, authSession, type Row } from './fixtures';
import { addFoods } from './food-data';
import { addField, meal } from './meal-page';
import { pageErrors } from './page-errors';

let errors: string[];
let writes: FakeWrite[];
let tables: Record<string, Row[]>;

async function signIn(page: Page, role: 'coach' | 'admin' | 'client', viewedCoachId?: string) {
  const fake = await fakeSupabase(page, role);
  writes = fake.writes;
  tables = fake.tables;
  addFoods(tables);
  await page.addInitScript(({ session, viewedCoachId }) => {
    localStorage.setItem('sb-preview-auth-token', JSON.stringify(session));
    if (viewedCoachId) sessionStorage.setItem('dawnage_viewed_coach_id', viewedCoachId);
  }, { session: authSession(role), viewedCoachId });
}
test.beforeEach(async ({ page }) => {
  errors = await pageErrors(page);
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(() => { expect(errors).toEqual([]); });

const main = (page: Page) => page.getByRole('main');
const table = (page: Page) => main(page).getByRole('table', { name: 'Foods' });
const row = (page: Page, name: string) => table(page).getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${name}`) }) });
const names = (page: Page) => table(page).locator('tbody th [data-food-name]').allTextContents();
const tab = (page: Page, name: string) => main(page).getByRole('tab', { name: new RegExp(`^${name}`) });
const search = (page: Page) => main(page).getByRole('searchbox', { name: 'Search foods' });
const edit = (page: Page, name: string) => main(page).getByRole('button', { name: `Edit ${name}`, exact: true });
const more = (page: Page, name: string) => main(page).getByRole('button', { name: `More actions for ${name}`, exact: true });
const item = (page: Page, name: RegExp) => page.getByRole('menuitem', { name });
const dialog = (page: Page) => page.getByRole('dialog');
const save = (page: Page) => dialog(page).getByRole('button', { name: 'Save changes' });
const stored = (name: string) => tables.food_items.find((f) => f.name === name)!;
const sent = () => writes.map((w) => [w.method, w.body]);

async function open(page: Page) {
  await page.goto('/foods');
  await expect(row(page, 'Besan chilla')).toBeVisible();
}

/** Answers the food list's requests of one method as told, until the returned call. */
async function answering(page: Page, method: string, answer: (route: Route) => unknown) {
  const match = (url: URL) => url.hostname === 'preview.invalid' && url.pathname === '/rest/v1/food_items';
  const handler = (route: Route) => (route.request().method() === method ? answer(route) : route.fallback());
  await page.route(match, handler);
  return () => page.unroute(match, handler);
}
const CORS = { 'access-control-allow-origin': '*' };

test.describe('coach', () => {
  test.beforeEach(({ page }) => signIn(page, 'coach'));

  test('the menu opens the list; own rows have actions, shared rows none, hidden rows are not there', async ({ page }) => {
    await page.goto('/coach/today');
    await page.getByRole('navigation').getByRole('link', { name: 'Food list' }).click();
    await expect(page).toHaveURL(/\/foods$/);
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Food list');
    await expect(table(page).getByRole('columnheader')).toHaveText(['Name', 'Per', 'kcal', 'Protein', 'Carbs', 'Fat', 'Diet', 'Units', 'Status', 'Actions']);
    await expect(row(page, 'Besan chilla').getByRole('cell')).toHaveText(['per 100 g', '190', '9.5', '24', '6', 'Veg', 'chilla 60 g', 'Verified', 'Edit']);
    await expect(row(page, 'Besan chilla')).toContainText('cheela');
    await expect(row(page, 'Besan chilla')).toContainText('Added by you');
    await expect(row(page, 'Blank bar').getByRole('cell').nth(1)).toHaveText('–');   // never a 0 for a number that isn't there
    await expect(row(page, 'Blank bar')).toContainText('Numbers missing');
    await expect(row(page, 'Mystery bar')).toContainText('Fails check');
    await expect(row(page, 'Mystery bar').getByTitle('The protein, carbs and fat add up to about 420 kcal, not 300.')).toBeVisible();
    await expect(row(page, 'Mystery bar').getByRole('button', { name: /^(Edit|More actions)/ })).toHaveCount(0);
    await expect(row(page, 'Besan chilla').getByRole('button')).toHaveCount(2);
    await expect(main(page)).not.toContainText('Old poha');
    await expect(main(page)).not.toContainText('Paneer tikka');   // another coach's
    await expect(tab(page, 'Hidden')).toHaveCount(0);
  });

  test('search, the filters with their counts, and the words when nothing is found', async ({ page }) => {
    await open(page);
    const all = await names(page);
    expect(all).toEqual([...all].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
    await expect(tab(page, 'Yours')).toHaveText('Yours2');
    await search(page).fill('cheela');
    await expect.poll(() => names(page)).toEqual(['Besan chilla']);
    await search(page).fill('');
    await tab(page, 'Yours').click();
    await expect.poll(() => names(page)).toEqual(['Besan chilla', 'Ragi ladoo']);
    await search(page).fill('ragi');
    await expect.poll(() => names(page)).toEqual(['Ragi ladoo']);
    await search(page).fill('mystery');
    await expect(main(page)).toContainText('No food matches “mystery” in Yours.');
    await main(page).getByRole('button', { name: 'Search all foods' }).click();
    await expect.poll(() => names(page)).toEqual(['Mystery bar']);
    await search(page).fill('2 sattu drink');
    await expect(main(page)).toContainText('No food matches “2 sattu drink”.');
    await main(page).getByRole('button', { name: 'Add “Sattu drink”' }).click();
    await expect(dialog(page).getByLabel('Name')).toHaveValue('Sattu drink');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await main(page).getByRole('button', { name: 'Add food' }).click();
    await expect(dialog(page).getByLabel('Name')).toHaveValue('');
    expect(writes).toEqual([]);
  });

  test('adds a food of their own, and the meal builder offers it without a reload', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { (window as unknown as { same: boolean }).same = true; });
    await main(page).getByRole('button', { name: 'Add food' }).click();
    await dialog(page).getByLabel('Name').fill('Sattu drink');
    for (const [label, value] of [['Calories', '80'], ['Protein', '5'], ['Carbs', '12'], ['Fat', '1.25']]) await dialog(page).getByLabel(label).fill(value);
    await dialog(page).getByLabel('Diet').click();
    await page.getByRole('option', { name: 'Vegan', exact: true }).click();
    await dialog(page).getByRole('button', { name: 'Add food' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(row(page, 'Sattu drink')).toContainText('Unverified');
    expect(sent()).toEqual([['POST', expect.objectContaining({ name: 'Sattu drink', coach_id: COACH_ID, verified: false, calories: 80, fats: 1.25, diet_tag: 'vegan', portions: [] })]]);
    await page.getByRole('navigation').getByRole('link', { name: 'Clients', exact: true }).click();
    await main(page).getByRole('link', { name: 'Priya Nair' }).click();
    await main(page).getByRole('tab', { name: 'Nutrition' }).click();
    await addField(page, 'Evening snack').fill('sattu');
    await expect(meal(page, 'evening_snack').getByRole('option', { name: /Sattu drink/ })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true);
  });

  test('edits an own verified food: told first, sent as unverified, only what changed', async ({ page }) => {
    await open(page);
    await edit(page, 'Besan chilla').click();
    await expect(dialog(page)).toContainText('An admin has checked this food. After your change it needs checking again.');
    await expect(dialog(page)).toContainText('Plans already saved keep their numbers.');
    await expect(dialog(page)).toContainText('The numbers below are for 100 g');
    await expect(dialog(page).getByLabel('Unit (optional)')).toHaveValue('chilla');
    await dialog(page).getByLabel('Fat').fill('7');
    await save(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(row(page, 'Besan chilla')).toContainText('Unverified');
    await expect(edit(page, 'Besan chilla')).toBeFocused();
    expect(sent()).toEqual([['PATCH', { fats: 7, verified: false }]]);
    expect(stored('Besan chilla')).toMatchObject({ aliases: ['cheela'], source: null, portions: [{ label: 'chilla', base_amount: 60, grams: 60 }] });
  });

  test('saving nothing writes nothing, and Cancel leaves nothing for the next food', async ({ page }) => {
    await open(page);
    await edit(page, 'Besan chilla').click();
    await save(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await edit(page, 'Besan chilla').click();
    await dialog(page).getByLabel('Name').fill('Typed and dropped');
    await dialog(page).getByLabel('Calories').fill('');
    await save(page).click();
    await expect(dialog(page)).toContainText('Enter a number, 0 or more.');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await edit(page, 'Ragi ladoo').click();
    await expect(dialog(page).getByLabel('Name')).toHaveValue('Ragi ladoo');
    await expect(dialog(page)).not.toContainText('Enter a number');
    await expect(dialog(page)).not.toContainText('An admin has checked');
    expect(writes).toEqual([]);
  });

  test('deletes an own food after being asked', async ({ page }) => {
    await open(page);
    await more(page, 'Ragi ladoo').click();
    await expect(page.getByRole('menuitem')).toHaveCount(1);
    await item(page, /^Delete/).click();
    const question = page.getByRole('alertdialog', { name: 'Delete Ragi ladoo?' });
    await expect(question).toContainText('Plans that already use it keep it, but their diet and allergy warnings can then only go by its name.');
    await question.getByRole('button', { name: 'Keep it' }).click();
    await expect(more(page, 'Ragi ladoo')).toBeFocused();
    expect(writes).toEqual([]);
    await more(page, 'Ragi ladoo').click();
    await item(page, /^Delete/).click();
    await question.getByRole('button', { name: 'Delete food' }).click();
    await expect(question).toHaveCount(0);
    await expect(row(page, 'Ragi ladoo')).toHaveCount(0);
    await expect(tab(page, 'Yours')).toHaveText('Yours1');
    expect(writes.map((w) => w.method)).toEqual(['DELETE']);
  });

  test('a refused change and a refused delete say so, and what was typed stays', async ({ page }) => {
    await open(page);
    await edit(page, 'Besan chilla').click();
    await dialog(page).getByLabel('Calories').fill('200');
    // Meanwhile it stops being theirs: the update matches no row, and that is no database error.
    stored('Besan chilla').coach_id = null;
    await save(page).click();
    await expect(dialog(page).getByRole('alert')).toHaveText("Couldn't save this food: It was changed or removed since the list was read. Close this and open it again to see it as it is now.");
    await expect(dialog(page).getByLabel('Calories')).toHaveValue('200');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    stored('Ragi ladoo').coach_id = null;
    await more(page, 'Ragi ladoo').click();
    await item(page, /^Delete/).click();
    await page.getByRole('button', { name: 'Delete food' }).click();
    await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText("You can't change this food.");
    expect(stored('Ragi ladoo')).toBeTruthy();
  });

  test('a dialog that is open when the list can’t be read again offers no Save and no Delete', async ({ page }) => {
    await open(page);
    let patches = 0;
    await answering(page, 'GET', (route) => route.abort('failed'));
    await answering(page, 'PATCH', (route) => { patches += 1; return route.fulfill({ status: 200, headers: CORS, json: [] }); });
    await edit(page, 'Besan chilla').click();
    await dialog(page).getByLabel('Calories').fill('200');
    await save(page).click();
    await expect(dialog(page).getByRole('alert')).toContainText('It was changed or removed since the list was read. Close this and open it again to see it as it is now.');
    await expect(dialog(page).getByRole('status')).toHaveText("Couldn't load the food list again, so it may be out of date.");
    await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
    await save(page).click({ force: true });
    await save(page).press('Enter');
    await expect(dialog(page).getByLabel('Calories')).toHaveValue('200');
    expect(patches).toBe(1);
  });

  test('a database error is shown with its message; a second click sends nothing while one is on its way', async ({ page }) => {
    await open(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    let asked = 0;
    const done = await answering(page, 'PATCH', async (route) => {
      asked += 1;
      await held;
      await route.fulfill({ status: 400, headers: CORS, json: { code: '23514', message: 'calories out of range', details: null, hint: null } });
    });
    await edit(page, 'Besan chilla').click();
    await dialog(page).getByLabel('Calories').fill('200');
    await save(page).dblclick();
    await expect(dialog(page).getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeVisible();
    release();
    await expect(dialog(page).getByRole('alert')).toHaveText("Couldn't save this food: calories out of range");
    await expect(dialog(page).getByLabel('Calories')).toHaveValue('200');
    expect(asked).toBe(1);
    await done();
    await save(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(row(page, 'Besan chilla')).toContainText('200');
  });

  test('a list that can’t be read says so and offers Retry, never “no foods”', async ({ page }) => {
    const done = await answering(page, 'GET', (route) => route.abort('failed'));
    await page.goto('/foods');
    await expect(main(page).getByRole('alert')).toContainText("Couldn't load the food list");
    await expect(main(page)).not.toContainText('No food');
    await expect(main(page).getByRole('tab')).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Add food' })).toHaveAttribute('aria-disabled', 'true');
    await done();
    await main(page).getByRole('button', { name: 'Retry the food list' }).click();
    await expect(row(page, 'Besan chilla')).toBeVisible();
  });

  test('a list that couldn’t be read again keeps what it had and offers no change until it has', async ({ page }) => {
    await open(page);
    const done = await answering(page, 'GET', (route) => route.abort('failed'));
    await more(page, 'Ragi ladoo').click();
    await item(page, /^Delete/).click();
    await page.getByRole('button', { name: 'Delete food' }).click();
    await expect(main(page).getByRole('alert')).toContainText("Couldn't load the food list again, so it may be out of date.");
    await expect(row(page, 'Besan chilla')).toBeVisible();
    await expect(edit(page, 'Besan chilla')).toHaveAttribute('aria-disabled', 'true');
    await edit(page, 'Besan chilla').click({ force: true });
    await expect(dialog(page)).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Add food' })).toHaveAttribute('aria-disabled', 'true');
    await done();
    await main(page).getByRole('button', { name: 'Retry the food list' }).click();
    await expect(edit(page, 'Besan chilla')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(row(page, 'Ragi ladoo')).toHaveCount(0);
  });

  test('a read that waits for a connection says what it waits for, and nothing can be saved meanwhile', async ({ page }) => {
    await open(page);
    await page.route('**/assets/CoachTodayPage-*.js', async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    await edit(page, 'Besan chilla').click();
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('navigation').getByRole('link', { name: 'Today' }).click();
    // Today itself, its file loaded, before the connection goes: until then the food list is only out of sight.
    await expect(page.getByRole('heading', { level: 1, name: /^Good / })).toBeVisible();
    await expect(table(page)).toHaveCount(0);
    await page.context().setOffline(true);
    await page.getByRole('navigation').getByRole('link', { name: 'Food list' }).click();
    await expect(main(page)).toContainText('Waiting for a connection to read the food list again.');
    await expect(edit(page, 'Besan chilla')).toHaveAttribute('aria-disabled', 'true');
    await expect(main(page).getByRole('button', { name: 'Add food' })).toHaveAttribute('aria-disabled', 'true');
    await page.context().setOffline(false);
    await expect(edit(page, 'Besan chilla')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(main(page)).not.toContainText('Waiting for a connection');
  });

  test('thousands of foods: sorted by name, 50 at a time', async ({ page }) => {
    const first = tables.food_items[0];
    tables.food_items = [...tables.food_items, ...Array.from({ length: 3200 }, (_, n) => ({ ...first, id: `many-${n}`, name: `Zz food ${String(n).padStart(4, '0')}` }))];
    await open(page);
    const total = tables.food_items.filter((f) => !f.hidden && (f.coach_id == null || f.coach_id === COACH_ID)).length.toLocaleString('en-US');
    await expect(main(page)).toContainText(`50 of ${total} foods`);
    expect(await names(page)).toHaveLength(50);
    await main(page).getByRole('button', { name: 'Show 50 more' }).click();
    await expect(main(page)).toContainText(`100 of ${total} foods`);
    expect(await names(page)).toHaveLength(100);
    await search(page).fill('zz food 3199');
    await expect.poll(() => names(page)).toEqual(['Zz food 3199']);
    await expect(main(page).getByRole('button', { name: 'Show 50 more' })).toHaveCount(0);
  });

  test('on a phone: cards with the same facts, 44px targets, no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/foods');
    const card = main(page).getByRole('article', { name: 'Besan chilla' });
    for (const words of ['100 g', '190', 'Veg', 'chilla 60 g', 'Verified', 'cheela']) await expect(card).toContainText(words);
    await expect(main(page).getByRole('table')).toHaveCount(0);
    await expect(main(page).getByRole('article', { name: 'Blank bar' })).toContainText('–');
    for (const control of [edit(page, 'Besan chilla'), more(page, 'Besan chilla'), search(page), main(page).getByRole('button', { name: 'Add food' })]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth)).toBeLessThanOrEqual(0);
    await edit(page, 'Besan chilla').click();
    await expect.poll(async () => (await save(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test('by keyboard: the menu, the dialog, and the focus back where it was', async ({ page }) => {
    await open(page);
    await edit(page, 'Besan chilla').focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(edit(page, 'Besan chilla')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(more(page, 'Besan chilla')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(item(page, /^Delete/)).toBeFocused();   // the only choice
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Keep it' })).toBeFocused();
    // A key pressed in the same instant the question appears, faster than a person can, is not yet heard.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('alertdialog')).toHaveCount(0, { timeout: 1000 });
    }).toPass();
    await expect(more(page, 'Besan chilla')).toBeFocused();
    expect(writes).toEqual([]);
  });
});

test.describe('admin', () => {
  test.beforeEach(({ page }) => signIn(page, 'admin'));

  test('the menu entry, every row with Edit, and a coach’s food named without who', async ({ page }) => {
    await page.goto('/admin/dashboard');
    await page.getByRole('navigation').getByRole('link', { name: 'Food list' }).click();
    await expect(row(page, 'Paneer tikka')).toContainText('Added by a coach');
    await expect(main(page)).not.toContainText(COACH_ID);
    await expect(main(page)).not.toContainText('@');
    await expect(edit(page, 'Mystery bar')).toBeVisible();
    await more(page, 'Paneer tikka').click();
    await expect(item(page, /^Delete/)).toHaveCount(0);   // only one's own
    await page.keyboard.press('Escape');
    await expect(tab(page, 'Yours')).toHaveText('Yours0');
    await expect(tab(page, 'Hidden')).toHaveText('Hidden1');
    await expect(row(page, 'Old poha')).toHaveCount(0);
  });

  test('verifies a food that passes; one that fails or shares a name says why and sends nothing', async ({ page }) => {
    await open(page);
    for (const [name, reason] of [['Mystery bar', 'The protein, carbs and fat add up to about 420 kcal, not 300.'], ['Blank bar', 'Numbers missing'], ['Twin dal', 'Another food has the same name.']]) {
      await more(page, name).first().click();
      await expect(item(page, /^Verify/)).toContainText(reason);
      await expect(item(page, /^Verify/)).toHaveAttribute('aria-disabled', 'true');
      await item(page, /^Verify/).press('Enter');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    expect(writes).toEqual([]);
    await more(page, 'Soaked poha').click();
    await item(page, /^Verify/).click();
    await expect(row(page, 'Soaked poha')).toContainText('Verified');
    await expect(row(page, 'Soaked poha')).not.toContainText('Unverified');
    expect(sent()).toEqual([['PATCH', { verified: true }]]);
  });

  test('a food changed since the list was read is not verified', async ({ page }) => {
    await open(page);
    stored('Soaked poha').calories = 999;
    await more(page, 'Soaked poha').click();
    await item(page, /^Verify/).click();
    await expect(main(page).getByRole('alert')).toContainText("Couldn't verify Soaked poha: It was changed or removed since the list was read. Check it and try again.");
    expect(stored('Soaked poha').verified).toBe(false);
    await expect(row(page, 'Soaked poha')).toContainText('999');
  });

  test('hides a food and shows it again', async ({ page }) => {
    await open(page);
    await more(page, 'Soaked poha').click();
    await expect(item(page, /^Hide/)).toContainText("It won't be offered in the builder. Plans that use it keep it.");
    await item(page, /^Hide/).click();
    await expect(row(page, 'Soaked poha')).toHaveCount(0);
    await tab(page, 'Hidden').click();
    await expect(row(page, 'Soaked poha')).toContainText('Hidden');
    await more(page, 'Soaked poha').click();
    await item(page, /^Show again/).click();
    await expect(row(page, 'Soaked poha')).toHaveCount(0);
    await tab(page, 'All').click();
    await expect(row(page, 'Soaked poha')).toContainText('Unverified');
    expect(sent()).toEqual([['PATCH', { hidden: true }], ['PATCH', { hidden: false }]]);
  });

  test('edits the units; a verified food that still passes stays verified', async ({ page }) => {
    await open(page);
    await edit(page, 'Besan chilla').click();
    await expect(dialog(page)).not.toContainText('An admin has checked');
    const unit = (n: number) => dialog(page).getByRole('group', { name: `Unit ${n}` });
    await expect(unit(1).getByLabel('Name')).toHaveValue('chilla');
    await dialog(page).getByRole('button', { name: 'Add a unit' }).click();
    await expect(unit(2).getByLabel('Name')).toBeFocused();
    await unit(2).getByLabel('Name').fill('katori');
    await save(page).click();
    await expect(unit(2)).toContainText('Enter an amount above 0.');
    await unit(2).getByLabel('Amount in g').fill('150');
    await expect(unit(2).getByLabel('Weight in g')).toHaveCount(0);   // in grams the amount is the weight
    await save(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(row(page, 'Besan chilla')).toContainText('chilla 60 g · katori 150 g');
    await expect(row(page, 'Besan chilla')).toContainText('Verified');
    expect(sent()).toEqual([['PATCH', { portions: [{ label: 'chilla', base_amount: 60, grams: 60 }, { label: 'katori', base_amount: 150, grams: 150 }] }]]);
    await edit(page, 'Besan chilla').click();
    await dialog(page).getByRole('button', { name: 'Remove unit chilla' }).click();
    await expect(unit(1).getByLabel('Name')).toHaveValue('katori');
    await dialog(page).getByLabel('Calories').fill('400');
    await expect(dialog(page)).toContainText('It will no longer be verified: The protein, carbs and fat add up to about 188 kcal, not 400.');
    await save(page).click();
    await expect(row(page, 'Besan chilla')).toContainText('Fails check');
    expect(sent()[1]).toEqual(['PATCH', { calories: 400, portions: [{ label: 'katori', base_amount: 150, grams: 150 }], verified: false }]);
  });

  test('at 1024 and 1280 the table fits, with its actions in sight', async ({ page }) => {
    for (const width of [1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      expect(await table(page).evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth), `at ${width}`).toBeLessThanOrEqual(0);
      const [a, b] = [await edit(page, 'Almonds').boundingBox(), await more(page, 'Almonds').boundingBox()];
      expect(Math.abs(a!.y + a!.height / 2 - (b!.y + b!.height / 2)), `Edit and More beside each other at ${width}`).toBeLessThan(2);
      expect(await row(page, 'Almonds').getByRole('cell').nth(5).evaluate((cell) => parseFloat(getComputedStyle(cell).paddingLeft)), 'a gap between Fat and Diet').toBeGreaterThanOrEqual(32);
    }
  });

  test('a weight is asked for only where it says something: a counted food', async ({ page }) => {
    tables.food_items = [...tables.food_items, { ...stored('Soaked poha'), id: 'pieces', name: 'Counted thing', serving_size: 1, serving_unit: 'pcs', portions: [{ label: 'ladoo', base_amount: 1, grams: 40 }] }];
    await open(page);
    await edit(page, 'Counted thing').click();
    await expect(dialog(page).getByRole('group', { name: 'Unit 1' }).getByLabel('Weight in g')).toHaveValue('40');
    await expect(dialog(page).getByRole('group', { name: 'Unit 1' }).getByLabel('How many pieces')).toHaveValue('1');
  });

  test('a food changed since it was read is not saved over, and what was typed stays', async ({ page }) => {
    await open(page);
    for (const change of [{ calories: 999 }, { verified: true }]) {
      await edit(page, 'Soaked poha').click();
      await dialog(page).getByLabel('Fat').fill('3');
      // Someone else gets there first: another number, or an admin who verifies it.
      Object.assign(stored('Soaked poha'), change);
      await save(page).click();
      await expect(dialog(page).getByRole('alert')).toHaveText("Couldn't save this food: It was changed or removed since the list was read. Close this and open it again to see it as it is now.");
      await expect(dialog(page).getByLabel('Fat')).toHaveValue('3');
      expect(stored('Soaked poha').fats).toBe(2);
      await dialog(page).getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog(page)).toHaveCount(0);
    }
  });

  test('a change to a food that fails the check is sent as unverified', async ({ page }) => {
    await open(page);
    await edit(page, 'Mystery bar').click();
    await dialog(page).getByLabel('Name').fill('Mystery bar 2');
    await save(page).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(sent()).toEqual([['PATCH', { name: 'Mystery bar 2', verified: false }]]);
  });

  test('a refusal far down the list is in sight, and its line goes with the next change that works', async ({ page }) => {
    await open(page);
    stored('Wheat bread').hidden = false;
    stored('Upma (Cooked)').verified = false;
    await page.reload();
    await main(page).getByRole('button', { name: 'Show 50 more' }).click();
    stored('Upma (Cooked)').calories = 999;
    await more(page, 'Upma (Cooked)').click();
    await item(page, /^Verify/).click();
    const toast = page.getByRole('region', { name: /^Notifications/ }).locator('li').filter({ hasText: "Couldn't verify Upma (Cooked)" });
    await expect(toast).toBeInViewport();
    await expect(main(page).getByRole('alert')).toContainText("Couldn't verify Upma (Cooked)");
    await edit(page, 'Soaked poha').click();
    await dialog(page).getByLabel('Fat').fill('3');
    await save(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(main(page).getByRole('alert')).toHaveCount(0);
  });

  test('why nothing can be changed is in sight far down the list', async ({ page }) => {
    await open(page);
    await main(page).getByRole('button', { name: 'Show 50 more' }).click();
    await answering(page, 'GET', (route) => route.abort('failed'));
    await more(page, 'Wheat bread').click();
    await item(page, /^Hide/).click();
    const why = main(page).getByRole('alert').filter({ hasText: "Couldn't load the food list again" });
    await expect(why).toBeInViewport();
    await expect(main(page).getByRole('button', { name: 'Retry the food list' })).toBeInViewport();
  });

  test('showing again a verified food whose name is taken by now takes “verified” off and says so', async ({ page }) => {
    tables.food_items = [...tables.food_items, { ...stored('Oats'), id: 'old-oats', hidden: true }];
    await open(page);
    await tab(page, 'Hidden').click();
    await more(page, 'Oats').click();
    await item(page, /^Show again/).click();
    await expect(page.getByRole('region', { name: /^Notifications/ }).locator('li').filter({ hasText: 'Oats is shown again, no longer verified' }))
      .toContainText('Another food has the same name.');
    expect(sent()).toEqual([['PATCH', { hidden: false, verified: false }]]);
  });

  test('“Verified” holds no food that says “Fails check”', async ({ page }) => {
    await open(page);
    await tab(page, 'Verified').click();
    await expect(row(page, 'Almonds')).toBeVisible();
    await expect(row(page, 'Full fat paneer')).toHaveCount(0);
    await expect(table(page)).not.toContainText('Fails check');
  });

  test('why a food fails can be opened in the table by keyboard, and is written on the phone', async ({ page }) => {
    const why = 'The protein, carbs and fat add up to about 420 kcal, not 300.';
    await open(page);
    await row(page, 'Mystery bar').getByRole('button', { name: /^Fails check/ }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveText(why);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    const line = main(page).getByRole('article', { name: 'Mystery bar' }).getByText(why);
    await expect(line).toBeVisible();
    expect((await line.boundingBox())!.width).toBeGreaterThan(100);   // on the card, not only for a screen reader
  });

  test('adding makes a food of their own, unverified', async ({ page }) => {
    await open(page);
    await main(page).getByRole('button', { name: 'Add food' }).click();
    await dialog(page).getByLabel('Name').fill('Admin mix');
    for (const [label, value] of [['Calories', '80'], ['Protein', '5'], ['Carbs', '12'], ['Fat', '1']]) await dialog(page).getByLabel(label).fill(value);
    await dialog(page).getByLabel('Diet').click();
    await page.getByRole('option', { name: 'Vegan', exact: true }).click();
    await dialog(page).getByRole('button', { name: 'Add food' }).click();
    await expect(row(page, 'Admin mix')).toContainText('Added by you');
    await expect(tab(page, 'Yours')).toHaveText('Yours1');
    expect(sent()).toEqual([['POST', expect.objectContaining({ coach_id: ADMIN_ID, verified: false })]]);
  });
});

test('an admin viewing as a coach keeps their own rights, and “Yours” is the signed-in person’s', async ({ page }) => {
  await signIn(page, 'admin', COACH_ID);
  await page.goto('/coach/today');
  await page.getByRole('navigation').getByRole('link', { name: 'Food list' }).click();
  await expect(tab(page, 'Yours')).toHaveText('Yours0');
  await expect(edit(page, 'Besan chilla')).toBeVisible();
  await expect(tab(page, 'Hidden')).toBeVisible();
});

test('a client gets no Food list page and no menu entry, and reads no foods', async ({ page }) => {
  await signIn(page, 'client');
  let reads = 0;
  page.on('request', (request) => { if (request.url().includes('/rest/v1/food_items')) reads += 1; });
  await page.goto('/foods');
  await expect(page.locator('body')).toContainText('Dawnage');
  await expect(page.getByText('Food list')).toHaveCount(0);
  expect(reads).toBe(0);
});
