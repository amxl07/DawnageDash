/** The coach's Clients page: its views, search and order, what each row and card does, and what it says when there is nothing to show. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FAKE_SUPABASE, fakeSupabase } from './fake-supabase';
import { ADMIN_ID, COACH_ID, NOW, authSession, type Row } from './fixtures';
import { coachPage } from './meal-page';
import { pageErrors } from './page-errors';
import { addNotCurrent, designClient, designRoster } from './today-data';

const main = (page: Page) => page.getByRole('main');
const table = (page: Page) => page.getByRole('table', { name: 'Clients' });
const row = (page: Page, name: string) => table(page).getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
const names = (page: Page) => table(page).locator('tbody th a');
const view = (page: Page, label: string) => page.getByRole('tab', { name: new RegExp(`^${label.replace('+', '\\+')} ?\\d`) });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search by name or email' });
const claim = (page: Page) => main(page).getByRole('link', { name: /^Claim clients/ }).first();
const notices = (page: Page) => page.getByRole('region', { name: /^Notifications/ });
const loading = (page: Page) => page.getByRole('status', { name: 'Loading your clients' });
const noteIcon = (scope: Locator, name: string) => scope.getByRole('button', { name: `Note about ${name}` });
const notePanel = (page: Page, name: string) => page.getByRole('dialog', { name: `Private note about ${name}` });
const noteField = (page: Page) => page.getByRole('textbox', { name: 'Private note' });
const actions = (page: Page, name: string) => page.getByRole('button', { name: `Actions for ${name}` });
const menuItem = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const choose = async (page: Page, client: string, item: string) => {
  await actions(page, client).click();
  await menuItem(page, item).click();
};
/** A click beside what has just opened. The library behind it takes such a click only from a moment after it opens. */
const clickBeside = async (page: Page, opened: Locator) => {
  await expect(opened).toBeVisible();
  await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
  await page.mouse.click(400, 500);
};
const open = async (page: Page, path = '/coach/clients') => {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
  await expect(loading(page)).toHaveCount(0);
};
const onList = (page: Page) => expect(page).toHaveURL(/\/coach\/clients(\?view=\w+)?$/);
const hold = () => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  return { held, release: () => release() };
};
const unclaimed = (n: number): Row[] => Array.from({ length: n }, (_, i): Row => ({
  id: `00000000-0000-4000-0099-00000000000${i}`, role: 'client', coach_id: null, full_name: `Waiting Client ${i + 1}`, email: `waiting.${i + 1}@example.invalid`,
}));
const first = (who: string) => designClient(who).full_name!;
const id = (who: string) => designClient(who).id;

const ALL = ['Vikram Shah', 'Karan Malhotra', 'Rahul Iyer', 'Arjun Mehta', 'Neha Kapoor', 'Asha Rao', 'Priya Nair', 'Sana Qureshi'];
const VIEWS: [view: string, label: string, rows: string[]][] = [
  ['attention', 'Needs attention', ['Vikram Shah', 'Karan Malhotra']],
  ['watch', 'Watch', ['Rahul Iyer']],
  ['to_review', 'To review', ['Karan Malhotra', 'Rahul Iyer', 'Asha Rao', 'Sana Qureshi']],
  ['silent', 'Silent 3+ days', ['Vikram Shah', 'Karan Malhotra', 'Sana Qureshi']],
  ['ending', 'Ending soon', ['Neha Kapoor']],
  ['new', 'New', ['Arjun Mehta']],
];

test.describe('as the coach', () => {
  const coach = coachPage();
  test.beforeEach(() => { designRoster(coach.tables); });
  const userRow = (who: string) => coach.tables.users.find((u) => u.id === id(who))!;
  const change = (who: string, values: Row) => { coach.tables.users = coach.tables.users.map((u) => (u.id === id(who) ? { ...u, ...values } : u)); };

  test('the header, the views with their counts, and the rows of each', async ({ page }) => {
    await open(page);
    await expect(main(page).getByText('8 active')).toBeVisible();
    await expect(view(page, 'All')).toHaveText('All8');
    await expect(view(page, 'All')).toHaveAttribute('aria-selected', 'true');
    await expect(names(page)).toHaveText(ALL);
    for (const [name, label, rows] of VIEWS) {
      await expect(view(page, label)).toHaveText(`${label}${rows.length}`);
      await view(page, label).click();
      await expect(page).toHaveURL(new RegExp(`/coach/clients\\?view=${name}$`));
      await expect(view(page, label)).toHaveAttribute('aria-selected', 'true');
      await expect(names(page)).toHaveText(rows);
    }
    await view(page, 'All').click();
    await expect(page).toHaveURL(/\/coach\/clients$/);
    await expect(names(page)).toHaveText(ALL);
  });

  test('what a row says', async ({ page }) => {
    await open(page);
    const vikram = row(page, 'Vikram Shah');
    await expect(vikram).toContainText('Standard · Strength');
    await expect(vikram.getByRole('button', { name: 'Needs attention: Joint pain: Left knee, sharp on squats' })).toBeVisible();
    await expect(vikram).toContainText('6 days ago');
    await expect(vikram.getByRole('img', { name: 'Checked in on 0 of 6 days this week' })).toBeVisible();
    await expect(vikram).toContainText('0/4 workouts');
    await expect(vikram).toContainText('−0.4 kg');
    await expect(vikram).toContainText('Overdue · 12 days');
    await expect(vikram).toContainText('Ends 21 Feb');
    await expect(row(page, 'Rahul Iyer')).toContainText('+0.7 kg');
    await expect(row(page, 'Rahul Iyer')).toContainText('To review');
    await expect(row(page, 'Neha Kapoor')).toContainText('Ends Thu 24 Dec');
    await expect(row(page, 'Neha Kapoor')).toContainText('Reviewed');
    const arjun = row(page, 'Arjun Mehta');
    for (const text of ['Standard · No plan yet', 'New', 'On track', 'Yesterday', 'Joined Wednesday', 'Not enough data', 'None yet']) await expect(arjun).toContainText(text);
    await expect(arjun.getByRole('img', { name: 'Checked in on 2 of 4 days this week' })).toBeVisible();
    await expect(noteIcon(arjun, 'Arjun Mehta')).toHaveCount(0);
    await expect(noteIcon(vikram, 'Vikram Shah')).toHaveCount(1);
    await expect(main(page)).toContainText('Dots show daily check-ins Monday to Sunday. Click a client to open their page.');
    await vikram.getByRole('button', { name: /^Needs attention/ }).focus();
    await expect(page.getByRole('tooltip')).toHaveText('Joint pain: Left knee, sharp on squats');
  });

  test('who isn’t current: last in the list, a view for each, and how many of all are active', async ({ page }) => {
    addNotCurrent(coach.tables);
    await open(page);
    await expect(main(page).getByText('8 active of 11', { exact: true })).toBeVisible();
    await expect(names(page)).toHaveText([...ALL, 'Dhruv Pillai', 'Ishaan Bhat', 'Zoya Ansari']);
    await expect(page.getByRole('tab')).toHaveText(['All11', 'Needs attention2', 'Watch1', 'To review4', 'Silent 3+ days3', 'Ending soon1', 'New1', 'Not started2', 'Finished1']);
    for (const [name, label, rows] of [...VIEWS, ['not_started', 'Not started', ['Ishaan Bhat', 'Zoya Ansari']], ['finished', 'Finished', ['Dhruv Pillai']]] as typeof VIEWS) {
      await view(page, label).click();
      await expect(page).toHaveURL(new RegExp(`/coach/clients\\?view=${name}$`));
      await expect(names(page)).toHaveText(rows);
    }
    const dhruv = row(page, 'Dhruv Pillai');
    await expect(dhruv).toContainText('Finished');
    await expect(dhruv).toContainText('Not due');
    await expect(dhruv).toContainText('Nothing expected');
    await expect(dhruv.getByRole('button', { name: /^Finished/ })).toHaveCount(0);   // no reason to open
    const week = dhruv.getByRole('img', { name: 'No check-ins expected this week' });
    await expect(week).toBeVisible();
    await expect(week.locator('[data-mark="missed"]')).toHaveCount(0);
  });

  for (const width of [1440, 1024, 390]) {
    test(`the views and lists at ${width}: the last view can be chosen, and only the row of views scrolls sideways`, async ({ page }) => {
      addNotCurrent(coach.tables);
      await page.setViewportSize({ width, height: 844 });
      await open(page);
      const strip = page.getByRole('tablist', { name: 'Views' });
      await view(page, 'All').focus();
      await page.keyboard.press('End');
      await expect(view(page, 'Finished')).toHaveAttribute('aria-selected', 'true');
      await expect(view(page, 'Finished')).toBeFocused();
      await expect(view(page, 'Finished')).toBeInViewport({ ratio: 1 });
      if (width < 1440) expect(await strip.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);
      expect(await main(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const box = (await strip.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      for (const tab of width < 1440 ? await page.getByRole('tab').all() : []) expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(width < 1024 ? 44 : 36);
      const client = width < 1024 ? page.getByRole('article', { name: 'Dhruv Pillai', exact: true }) : row(page, 'Dhruv Pillai');
      await expect(client).toContainText('Finished');
      const inTable = () => page.getByTestId('roster-table').evaluate((el) => el.scrollWidth - el.clientWidth);
      if (width >= 1024) expect(await inTable()).toBe(0);
      await page.goBack();
      await expect(view(page, 'All')).toBeInViewport({ ratio: 1 });
      await expect(client).toContainText('None in 60 days');
      if (width >= 1024) expect(await inTable()).toBe(0);
    });
  }

  test('a photo where there is one, initials otherwise or when it can’t be loaded', async ({ page }) => {
    await page.route('**/broken.png', (route) => route.fulfill({ status: 404, body: '' }));
    change('Vikram', { avatar_url: 'http://127.0.0.1:4321/broken.png' });
    await open(page);
    await expect(row(page, 'Vikram Shah').locator('th')).toContainText('VS');
  });

  const sortBox = (page: Page) => page.getByRole('combobox', { name: 'Sort' });
  const popTo = (page: Page, path: string) => page.evaluate((to) => window.history.pushState({}, '', to), path);

  test('the view comes from the address: from Today’s tiles, and Back walks through the views', async ({ page }) => {
    await page.goto('/coach/today');
    await main(page).getByRole('link', { name: /^Silent 3\+ days/ }).click();
    await expect(names(page)).toHaveText(['Vikram Shah', 'Karan Malhotra', 'Sana Qureshi']);
    await view(page, 'Watch').click();
    await view(page, 'Ending soon').click();
    await view(page, 'Ending soon').click();   // the same view again adds nothing
    await page.goBack();
    await expect(page).toHaveURL(/\/coach\/clients\?view=watch$/);
    await expect(view(page, 'Watch')).toHaveAttribute('aria-selected', 'true');
    await expect(view(page, 'Watch')).toBeFocused();   // the focus goes with the chosen view
    await expect(names(page)).toHaveText(['Rahul Iyer']);
    await page.goBack();
    await expect(view(page, 'Silent 3+ days')).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/coach\/today$/);
  });

  test('the sort is in the address: defaults left out, the view kept, and Back from a client has both', async ({ page }) => {
    await page.goto('/coach/today');
    await popTo(page, '/coach/clients');
    await expect(names(page)).toHaveText(ALL);
    await sortBox(page).selectOption({ label: 'Package end' });
    await expect(page).toHaveURL(/\/coach\/clients\?sort=ending$/);
    await view(page, 'To review').click();
    await expect(page).toHaveURL(/\/coach\/clients\?view=to_review&sort=ending$/);
    await sortBox(page).selectOption({ label: 'Name A–Z' });   // replaces: no step of its own
    await expect(page).toHaveURL(/\?view=to_review&sort=name$/);
    await search(page).fill('a');
    await expect(page).toHaveURL(/\?view=to_review&sort=name$/);   // what was searched for is never in the address
    await search(page).fill('');
    await names(page).first().click();
    await expect(page).toHaveURL(/\/clients\/[^/]+\/overview$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/coach\/clients\?view=to_review&sort=name$/);
    await expect(sortBox(page)).toHaveValue('name');
    await expect(view(page, 'To review')).toHaveAttribute('aria-selected', 'true');
    await expect(names(page)).toHaveText(['Asha Rao', 'Karan Malhotra', 'Rahul Iyer', 'Sana Qureshi']);
    await page.goBack();   // to All, with the sort it had then
    await expect(page).toHaveURL(/\/coach\/clients\?sort=ending$/);
    await sortBox(page).selectOption({ label: 'Attention' });
    await expect(page).toHaveURL(/\/coach\/clients$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/coach\/today$/);
  });

  test('a view or sort the address doesn’t know means all, by attention', async ({ page }) => {
    await open(page, '/coach/clients?view=nonsense&sort=nonsense');
    await expect(view(page, 'All')).toHaveAttribute('aria-selected', 'true');
    await expect(sortBox(page)).toHaveValue('attention');
    await expect(names(page)).toHaveText(ALL);
  });

  test('search by name and email, within the view', async ({ page }) => {
    await open(page);
    await search(page).fill('  kARAN ');
    await expect(names(page)).toHaveText(['Karan Malhotra']);
    await search(page).fill('qureshi@example');
    await expect(names(page)).toHaveText(['Sana Qureshi']);
    await expect(view(page, 'All')).toHaveText('All8');   // the counts stay the whole roster's
    await view(page, 'Silent 3+ days').click();
    await expect(names(page)).toHaveText(['Sana Qureshi']);

    await search(page).fill('xyz');
    await expect(main(page)).toContainText('No client matches “xyz”');
    await expect(table(page)).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Search all clients' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Clear search' }).click();
    await expect(search(page)).toHaveValue('');
    await expect(search(page)).toBeFocused();
    await expect(names(page)).toHaveCount(3);

    // Someone outside the view matches.
    await search(page).fill('priya');
    await expect(main(page)).toContainText('No client matches “priya”');
    await main(page).getByRole('button', { name: 'Search all clients' }).click();
    await expect(page).toHaveURL(/\/coach\/clients$/);
    await expect(search(page)).toHaveValue('priya');
    await expect(names(page)).toHaveText(['Priya Nair']);
  });

  test('each sort order', async ({ page }) => {
    await open(page);
    const sort = page.getByRole('combobox', { name: 'Sort' });
    await expect(sort).toHaveValue('attention');
    await sort.selectOption({ label: 'Name A–Z' });
    await expect(names(page)).toHaveText([...ALL].sort());
    await sort.selectOption({ label: 'Last check-in' });
    await expect(names(page)).toHaveText(['Vikram Shah', 'Karan Malhotra', 'Sana Qureshi', 'Rahul Iyer', 'Arjun Mehta', 'Neha Kapoor', 'Asha Rao', 'Priya Nair']);
    await sort.selectOption({ label: 'Package end' });
    await expect(names(page)).toHaveText(['Neha Kapoor', 'Rahul Iyer', 'Vikram Shah', 'Arjun Mehta', 'Karan Malhotra', 'Sana Qureshi', 'Asha Rao', 'Priya Nair']);
    await sort.selectOption({ label: 'Attention' });
    await expect(names(page)).toHaveText(ALL);
  });

  test('a click in a row opens the client, and the name is a real link', async ({ page }) => {
    await open(page);
    const link = row(page, 'Karan Malhotra').getByRole('link', { name: 'Karan Malhotra' });
    await expect(link).toHaveAttribute('href', `/clients/${id('Karan')}/overview`);
    const [opened] = await Promise.all([page.context().waitForEvent('page'), link.click({ button: 'middle' })]);
    await opened.close();
    await onList(page);
    await link.click();
    await expect(page).toHaveURL(`/clients/${id('Karan')}/overview`);
    await page.goBack();
    await row(page, 'Karan Malhotra').locator('td').nth(1).click();   // the last check-in
    await expect(page).toHaveURL(`/clients/${id('Karan')}/overview`);
  });

  test('nothing in the menu, the note or a dialog opens the client', async ({ page }) => {
    await open(page);
    const vikram = row(page, 'Vikram Shah');
    await vikram.getByRole('button', { name: /^Needs attention/ }).click();
    await onList(page);
    await actions(page, 'Vikram Shah').click();
    // A click on the menu itself, not on an item: the menu is elsewhere in the document, but React bubbles it to the row.
    await page.getByRole('menu').getByRole('separator').dispatchEvent('click');
    await onList(page);
    await menuItem(page, 'Edit package').click();
    const dialog = page.getByRole('dialog', { name: 'Edit Package: Vikram Shah' });
    await dialog.getByRole('heading').click();
    await dialog.getByRole('textbox').click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await onList(page);
    await choose(page, 'Vikram Shah', 'Unassign');
    await page.getByRole('alertdialog').getByRole('heading').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    await onList(page);
    await noteIcon(vikram, 'Vikram Shah').click();
    await notePanel(page, 'Vikram Shah').getByText('Travelling for work most weeks.').click();
    await notePanel(page, 'Vikram Shah').getByRole('button', { name: 'Edit' }).click();
    await noteField(page).click();
    await onList(page);
    await notePanel(page, 'Vikram Shah').getByRole('button', { name: 'Cancel' }).click();
    await onList(page);
    // A click outside, on another row, only closes what was open.
    await noteIcon(vikram, 'Vikram Shah').click();
    await clickBeside(page, notePanel(page, 'Vikram Shah'));
    await expect(notePanel(page, 'Vikram Shah')).toHaveCount(0);
    await actions(page, 'Vikram Shah').click();
    await clickBeside(page, page.getByRole('menu'));
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.waitForTimeout(300);
    await onList(page);
  });

  test('the menu: what it offers, and Message only with a number', async ({ page }) => {
    change('Karan', { phone_number: null });
    await open(page);
    await actions(page, 'Vikram Shah').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Edit package', 'Message on WhatsApp', 'Unassign']);
    const message = menuItem(page, 'Message on WhatsApp');
    await expect(message).toHaveAttribute('href', `https://wa.me/${designClient('Vikram').phone_number!.replace('+', '')}`);
    await expect(message).toHaveAttribute('target', '_blank');
    await expect(message).toHaveAttribute('rel', 'noopener noreferrer');
    await page.keyboard.press('Escape');
    await actions(page, 'Karan Malhotra').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Edit package', 'Add a private note', 'Unassign']);
  });

  test('edit package: the client’s own values, saved, and focus back on the menu button', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await choose(page, 'Neha Kapoor', 'Edit package');
    const dialog = page.getByRole('dialog', { name: 'Edit Package: Neha Kapoor' });
    await expect(dialog.getByRole('radio', { name: /Student Package/ })).toBeChecked();
    await expect(dialog.getByRole('radio', { name: '3 Months' })).toBeChecked();
    await expect(dialog.getByRole('textbox')).toHaveValue('24-09-2026');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(actions(page, 'Neha Kapoor')).toBeFocused();
    await choose(page, 'Neha Kapoor', 'Edit package');
    await expect(dialog.getByRole('button', { name: 'Choose the start date' })).toBeVisible();
    await dialog.getByText('6 Months').click();
    await dialog.getByRole('button', { name: 'Update Package' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(notices(page)).toContainText('Neha Kapoor: Student Package, 6 months.');
    await expect(row(page, 'Neha Kapoor')).toContainText('Ends 24 Mar');
    await expect(actions(page, 'Neha Kapoor')).toBeFocused();
    expect(coach.writes).toEqual([{ table: 'users', method: 'PATCH', body: { package_type: 'beginner', package_duration: 6, package_start_date: '2026-09-24' } }]);
    await choose(page, 'Vikram Shah', 'Edit package');   // the page takes clicks again
    await expect(page.getByRole('dialog', { name: 'Edit Package: Vikram Shah' })).toBeVisible();
  });

  test('edit package: the row leaves the view, and focus goes to a place that makes sense', async ({ page }) => {
    coach.allow('users');
    await open(page, '/coach/clients?view=ending');
    await choose(page, 'Neha Kapoor', 'Edit package');
    const dialog = page.getByRole('dialog');
    await dialog.getByText('6 Months').click();
    await dialog.getByRole('button', { name: 'Update Package' }).click();
    await expect(main(page)).toContainText('No clients in “Ending soon” right now.');
    await expect(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeFocused();
  });

  test('edit package: it stays while it saves', async ({ page }) => {
    coach.allow('users');
    const save = hold();
    await page.route(`${FAKE_SUPABASE}/rest/v1/users*`, async (route) => { if (route.request().method() === 'PATCH') await save.held; await route.fallback(); });
    await open(page);
    await choose(page, 'Neha Kapoor', 'Edit package');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Update Package' }).click();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await page.waitForTimeout(400);
    await expect(dialog).toBeVisible();
    save.release();
    await expect(dialog).toHaveCount(0);
  });

  test('edit package of a client who has moved away: not reported as saved, and the list is read again', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await choose(page, 'Neha Kapoor', 'Edit package');
    change('Neha', { coach_id: ADMIN_ID });
    await page.getByRole('dialog').getByRole('button', { name: 'Update Package' }).click();
    const said = page.getByRole('region', { name: /^Notifications/, includeHidden: true });
    await expect(said).toContainText("Couldn't update the package");
    await expect(said).toContainText('Try again in a moment.');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(row(page, 'Neha Kapoor')).toHaveCount(0);
    await expect(main(page).getByText('7 active')).toBeVisible();
  });

  test('unassign, kept: nothing is written and focus is back on the menu button', async ({ page }) => {
    await open(page);
    await choose(page, 'Vikram Shah', 'Unassign');
    const dialog = page.getByRole('alertdialog', { name: 'Unassign Vikram Shah?' });
    await expect(dialog).toHaveAccessibleDescription('Vikram Shah leaves your list, and their package stops early. Every coach finds them on Completed clients and can start them again with a new package.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(actions(page, 'Vikram Shah')).toBeFocused();
    await expect(row(page, 'Vikram Shah')).toHaveCount(1);
  });

  test('unassign says where the client goes: Completed clients once their package is over, Claim clients when it never began', async ({ page }) => {
    change('Neha', { package_start_date: '2026-06-01', package_duration: 3 });
    change('Vikram', { package_start_date: null });
    change('Rahul', { package_start_date: '2027-01-05' });
    await open(page);
    const words = { 'Neha Kapoor': 'Neha Kapoor leaves your list. Every coach finds them on Completed clients and can start them again with a new package.', 'Vikram Shah': 'Vikram Shah leaves your list, and other coaches can claim them.', 'Rahul Iyer': 'Rahul Iyer leaves your list, and other coaches can claim them.' };
    for (const [name, text] of Object.entries(words)) {
      await choose(page, name, 'Unassign');
      const dialog = page.getByRole('alertdialog', { name: `Unassign ${name}?` });
      await expect(dialog).toHaveAccessibleDescription(text);
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toHaveCount(0);
    }
  });

  test('edit package: a date that can’t be read is not saved as the old one', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await choose(page, 'Neha Kapoor', 'Edit package');
    const date = page.getByRole('dialog').getByPlaceholder('DD-MM-YYYY');
    await date.fill('04/01/2027');
    await page.getByRole('dialog').getByRole('button', { name: 'Update Package' }).click();
    await expect(date).toHaveAccessibleDescription(/Type the start date as DD-MM-YYYY/);
    expect(coach.writes).toEqual([]);
  });

  test('an unassigned client is gone from the lists for assigning', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    const go = (path: string) => page.evaluate((to) => window.history.pushState({}, '', to), path);
    const list = page.getByRole('dialog', { name: 'Assign to clients' });
    const assignList = async () => {
      await page.getByRole('region', { name: 'Your templates' }).getByRole('button', { name: /^Riya full body/ }).click();
      await page.getByRole('button', { name: 'Assign to clients' }).click();
      await expect(list.getByRole('listitem').first()).toBeVisible();
    };
    await page.goto('/coach/templates');
    await assignList();
    await expect(list).toContainText('Karan Malhotra');
    await page.keyboard.press('Escape');
    await go('/coach/clients');
    await choose(page, 'Karan Malhotra', 'Unassign');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
    await expect(row(page, 'Karan Malhotra')).toHaveCount(0);
    await go('/coach/templates');
    await assignList();
    await expect(list).not.toContainText('Karan Malhotra');
  });

  test('unassign: the client leaves, with a history row, and focus moves to the next row', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await open(page);
    await choose(page, 'Karan Malhotra', 'Unassign');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
    await expect(notices(page)).toContainText('Karan Malhotra unassigned');
    await expect(row(page, 'Karan Malhotra')).toHaveCount(0);
    await expect(main(page).getByText('7 active')).toBeVisible();
    await expect(actions(page, 'Rahul Iyer')).toBeFocused();
    expect(userRow('Karan').coach_id).toBeNull();
    expect(coach.writes.at(-1)).toMatchObject({ table: 'coach_client_history', body: { coach_id: COACH_ID, client_id: id('Karan'), event_type: 'unassigned', package_type: 'beginner', package_duration: 6 } });
  });

  test('unassign: focus moves to the next row also when the list is read just as the question leaves the page', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    // The focus is given back one tick after the dialog is gone. That tick is held, so the list's last read lands in between.
    await page.addInitScript(() => {
      const real = window.setTimeout.bind(window);
      const held: (() => void)[] = [];
      (window as unknown as { heldFocus: (() => void)[] }).heldFocus = held;
      window.setTimeout = ((run: TimerHandler, ms?: number, ...args: unknown[]) => {
        if (typeof run === 'function' && !ms && String(run).includes('CustomEvent') && document.body.dataset.holdFocus && !document.querySelector('[role="alertdialog"]')) {
          held.push(() => run(...args));
          return 0;
        }
        return real(run, ms, ...args);
      }) as typeof window.setTimeout;
    });
    await open(page);
    const photos = hold();
    await page.route('**/rest/v1/weekly_progress_photos?*', async (route) => { await photos.held; await route.fallback(); });
    await choose(page, 'Karan Malhotra', 'Unassign');
    const question = page.getByRole('alertdialog');
    await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();   // the menu is gone and its own focus work done
    await page.evaluate(() => { document.body.dataset.holdFocus = 'yes'; });
    await question.getByRole('button', { name: 'Unassign' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { heldFocus: unknown[] }).heldFocus.length)).toBeGreaterThan(0);
    await expect(row(page, 'Karan Malhotra')).toHaveCount(1);   // the old list still stands
    photos.release();
    await expect(row(page, 'Karan Malhotra')).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { heldFocus: (() => void)[] }).heldFocus.forEach((run) => run()));
    await expect(actions(page, 'Rahul Iyer')).toBeFocused();
  });

  test('unassign of a client who has moved away meanwhile: nothing is written', async ({ page }) => {
    await open(page);
    await choose(page, 'Vikram Shah', 'Unassign');
    change('Vikram', { coach_id: ADMIN_ID });
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
    await expect(notices(page)).toContainText('Vikram Shah is no longer on your list');
    await expect(row(page, 'Vikram Shah')).toHaveCount(0);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(coach.writes).toEqual([]);
    expect(userRow('Vikram').coach_id).toBe(ADMIN_ID);
  });

  test('unassign of a client who moves away between the read and the write: no history row', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    let prefer = '';
    await page.route('**/rest/v1/users?*', (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      prefer = route.request().headers().prefer ?? '';
      coach.tables.users = coach.tables.users.map((u) => (u.id === id('Priya') ? { ...u, coach_id: ADMIN_ID } : u));
      return route.fallback();
    });
    await open(page);
    await choose(page, 'Priya Nair', 'Unassign');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
    await expect(notices(page)).toContainText('Priya Nair is no longer on your list');
    await expect(row(page, 'Priya Nair')).toHaveCount(0);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(coach.writes.map((w) => w.table)).toEqual(['users']);
    // Only the count is asked for: the row is not read back, which row security might refuse.
    expect(prefer).toBe('count=exact');
  });

  test('unassign that fails says so, and the question stays', async ({ page }) => {
    await page.route(`${FAKE_SUPABASE}/rest/v1/users*`, (route) => (route.request().method() === 'PATCH' ? route.abort('failed') : route.fallback()));
    await open(page);
    await choose(page, 'Vikram Shah', 'Unassign');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
    await expect(page.getByRole('region', { name: /^Notifications/, includeHidden: true })).toContainText("Couldn't unassign Vikram Shah");
    await expect(page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' })).toBeEnabled();
  });

  const notes = () => coach.tables.coach_notes;
  const NOTES = `${FAKE_SUPABASE}/rest/v1/coach_notes*`;

  test('the note: shown on hover, read whole, edited after it is read again', async ({ page }) => {
    coach.allow('coach_notes');
    await open(page);
    const icon = noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah');
    await icon.hover();
    await expect(page.getByRole('tooltip')).toHaveText('Travelling for work most weeks.');
    await icon.click();
    const panel = notePanel(page, 'Vikram Shah');
    await expect(panel).toContainText('Travelling for work most weeks.');
    // Someone writes a newer one meanwhile.
    coach.tables.coach_notes = notes().map((n) => (n.client_id === id('Vikram') ? { ...n, note: 'Newer, from the phone' } : n));
    await panel.getByRole('button', { name: 'Edit' }).click();
    await expect(noteField(page)).toHaveValue('Newer, from the phone');
    await expect(noteField(page)).toBeFocused();
    await noteField(page).fill('Back on Monday');
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(notices(page)).toContainText('Note saved');
    await expect(panel).toHaveCount(0);
    await expect(icon).toBeFocused();
    expect(coach.writes.at(-1)).toMatchObject({ table: 'coach_notes', body: { client_id: id('Vikram'), note: 'Back on Monday' } });
    await icon.click();
    await expect(panel).toContainText('Back on Monday');
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(icon).toBeFocused();
  });

  test('the note that can’t be read again is not offered for editing', async ({ page }) => {
    await open(page);
    await noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah').click();
    await page.route(NOTES, (route) => route.abort('failed'));
    const panel = notePanel(page, 'Vikram Shah');
    await panel.getByRole('button', { name: 'Edit' }).click();
    await expect(panel.getByRole('alert')).toHaveText("Couldn't read the latest note, so it can't be edited yet.");
    await expect(noteField(page)).toHaveCount(0);
    await page.unroute(NOTES);
    await panel.getByRole('button', { name: 'Try again' }).click();
    await expect(noteField(page)).toHaveValue('Travelling for work most weeks.');
  });

  test('a save that fails keeps the text and the editor', async ({ page }) => {
    coach.allow('coach_notes');
    await page.route(NOTES, (route) => (route.request().method() === 'POST' ? route.abort('failed') : route.fallback()));
    await open(page);
    await noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah').click();
    const panel = notePanel(page, 'Vikram Shah');
    await panel.getByRole('button', { name: 'Edit' }).click();
    await noteField(page).fill('Typed and not lost');
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('region', { name: /^Notifications/, includeHidden: true })).toContainText("Couldn't save the note");
    await expect(noteField(page)).toHaveValue('Typed and not lost');
    await expect(panel.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  test('what was typed stays through a click outside and Escape; only Cancel drops it', async ({ page }) => {
    await open(page);
    const icon = noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah');
    await icon.click();
    const panel = notePanel(page, 'Vikram Shah');
    await panel.getByRole('button', { name: 'Edit' }).click();
    await noteField(page).fill('Half a sentence');
    await page.keyboard.press('Escape');
    await page.mouse.click(400, 500);
    await page.mouse.click(5, 5);
    await expect(noteField(page)).toHaveValue('Half a sentence');
    await onList(page);
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await expect(panel).toHaveCount(0);
    await expect(icon).toBeFocused();
    await icon.click();
    await expect(panel).toContainText('Travelling for work most weeks.');
  });

  test('what was typed stays when the table gives way to the cards', async ({ page }) => {
    await open(page, '/coach/clients?view=silent');
    await noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah').click();
    await notePanel(page, 'Vikram Shah').getByRole('button', { name: 'Edit' }).click();
    await noteField(page).fill('Still being written');
    // A window made narrower, as when a tablet is turned: the table gives way to the cards.
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(page.locator('table')).toHaveCount(0);   // by tag: the open note hides it from roles
    await expect(page.locator('article')).toHaveCount(3);
    await expect(noteField(page)).toHaveValue('Still being written');
  });

  test('what was typed stays when the data changes and the row leaves the view', async ({ page }) => {
    await open(page, '/coach/clients?view=silent');
    await noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah').click();
    await notePanel(page, 'Vikram Shah').getByRole('button', { name: 'Edit' }).click();
    await noteField(page).fill('Still being written');
    // Vikram checks in, and the roster is read again, as after the connection comes back.
    coach.tables.daily_check_ins = [...coach.tables.daily_check_ins, { id: 'new-today', user_id: id('Vikram'), date: '2026-12-19', created_at: NOW.toISOString() }];
    await page.evaluate(() => { window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); });
    await expect(page.locator(`tr[data-client="${id('Vikram')}"]`)).toHaveCount(0);
    await expect(noteField(page)).toHaveValue('Still being written');
    await expect(notePanel(page, 'Vikram Shah')).toBeInViewport({ ratio: 1 });
  });

  test('the open editor stays on the screen when the window narrows and widens', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 844 });
    await open(page);
    await choose(page, 'Sana Qureshi', 'Add a private note');   // the last one: its card is far down the page
    await noteField(page).fill('Typed');
    for (const width of [768, 1024, 800, 1024, 600, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator('table')).toHaveCount(width < 1024 ? 0 : 1);   // by tag: the open note hides it from roles
      await expect(notePanel(page, 'Sana Qureshi'), `at ${width}`).toBeInViewport({ ratio: 1 });
    }
    await expect(noteField(page)).toHaveValue('Typed');
  });

  // ----------------------------------------------------------------------- a note that isn't saved, and leaving

  const question = (page: Page) => page.getByRole('alertdialog', { name: "This note isn't saved yet" });
  const startNote = async (page: Page, text: string) => {
    await noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah').click();
    await notePanel(page, 'Vikram Shah').getByRole('button', { name: 'Edit' }).click();
    await noteField(page).fill(text);
  };
  const searchFor = async (page: Page, name: string) => {
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder('Search clients by name or email').fill(name);
    await page.keyboard.press('Enter');
  };
  const sidebar = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true });
  /** To Clients from Today, so that Back goes to another page of the app. Then Back with a note half typed, and to Clients again. */
  const leaveByBack = async (page: Page, text: string) => {
    await page.goto('/coach/today');
    await sidebar(page, 'Clients').click();
    await expect(row(page, 'Vikram Shah')).toBeVisible();
    await startNote(page, text);
    await page.goBack();
    await expect(page).toHaveURL(/\/coach\/today$/);
    await expect(question(page)).toHaveCount(0);
    await sidebar(page, 'Clients').click();
    await expect(row(page, 'Vikram Shah')).toBeVisible();
  };
  const reopen = (page: Page) => noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah').click();

  test('a half-typed note: picking a client with Ctrl+K asks first', async ({ page }) => {
    await open(page);
    await startNote(page, 'Half a thought');
    await searchFor(page, 'Karan');
    await expect(question(page).getByRole('button', { name: 'Keep writing' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(question(page)).toHaveCount(0);
    await onList(page);
    await expect(noteField(page)).toHaveValue('Half a thought');
    await expect(noteField(page)).toBeFocused();
    await searchFor(page, 'Karan');
    await question(page).getByRole('button', { name: 'Leave without saving' }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/${id('Karan')}/overview$`));
    await sidebar(page, 'Clients').click();
    await reopen(page);
    await expect(notePanel(page, 'Vikram Shah')).toContainText('Travelling for work most weeks.');
    await expect(noteField(page)).toHaveCount(0);
  });

  test('a half-typed note: a link that leaves asks first', async ({ page }) => {
    await open(page);
    await startNote(page, 'Half a thought');
    // The open note keeps the pointer to itself; a click made any other way still reaches the link.
    await page.locator('nav a[href="/coach/templates"]').first().dispatchEvent('click');
    await expect(question(page)).toBeVisible();
    await onList(page);
    await question(page).getByRole('button', { name: 'Leave without saving' }).click();
    await expect(page).toHaveURL(/\/coach\/templates/);
  });

  test('a half-typed note: Back leaves at once, and the note is there when opened again', async ({ page }) => {
    coach.allow('coach_notes');
    await leaveByBack(page, 'Half a thought');
    await reopen(page);
    const panel = notePanel(page, 'Vikram Shah');
    await expect(noteField(page)).toHaveValue('Half a thought');
    await expect(panel).toContainText("You haven't saved this yet.");
    await expect(panel).not.toContainText('The saved note has changed since');
    // It is private: kept in memory only.
    expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('Half a thought');
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(panel).toHaveCount(0);
    await reopen(page);
    await expect(panel).toContainText('Half a thought');
    await expect(noteField(page)).toHaveCount(0);
  });

  test('a note just saved is there when it is opened again, also while the list is still being read', async ({ page }) => {
    coach.allow('coach_notes');
    await open(page);
    await startNote(page, 'Back from travelling');
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(NOTES, async (route) => { if (route.request().method() === 'GET') await held; await route.fallback(); });
    const panel = notePanel(page, 'Vikram Shah');
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(panel).toHaveCount(0);
    await reopen(page);
    await expect(panel).toContainText('Back from travelling');
    release();
    await expect(panel).toContainText('Back from travelling');
  });

  test('a kept note when the saved one has changed meanwhile: both are shown, and Cancel drops the kept one', async ({ page }) => {
    await leaveByBack(page, 'Half a thought');
    coach.tables.coach_notes = coach.tables.coach_notes.map((n) => (n.client_id === id('Vikram') ? { ...n, note: 'Written on the phone' } : n));
    await reopen(page);
    const panel = notePanel(page, 'Vikram Shah');
    await expect(noteField(page)).toHaveValue('Half a thought');
    await expect(panel).toContainText('The saved note has changed since:');
    await expect(panel).toContainText('Written on the phone');
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await reopen(page);
    await expect(panel.getByRole('button', { name: 'Edit' })).toBeVisible();
    await expect(panel).not.toContainText("You haven't saved this yet.");
  });

  test('a kept note whose fresh read fails stays kept', async ({ page }) => {
    await leaveByBack(page, 'Half a thought');
    await page.route(NOTES, (route) => route.abort('failed'));
    await reopen(page);
    const panel = notePanel(page, 'Vikram Shah');
    await expect(panel.getByRole('alert')).toContainText("Couldn't read the latest note");
    await expect(panel).toContainText('Half a thought');
    await expect(noteField(page)).toHaveCount(0);
    await page.unroute(NOTES);
    await panel.getByRole('button', { name: 'Try again' }).click();
    await expect(noteField(page)).toHaveValue('Half a thought');
  });

  /** Holds the save of a note back, as a slow connection does, and then lets it through or fails it. */
  const slowNoteSave = async (page: Page) => {
    const save = hold();
    let fail = false;
    await page.route(NOTES, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await save.held;
      return fail ? route.abort('failed') : route.fallback();
    });
    return { succeed: () => save.release(), fail: () => { fail = true; save.release(); } };
  };
  const stillSaving = (page: Page) => page.getByRole('alertdialog', { name: 'Still saving' });
  const saveThenLeave = async (page: Page, text: string) => {
    await open(page);
    await startNote(page, text);
    await notePanel(page, 'Vikram Shah').getByRole('button', { name: 'Save' }).click();
    await page.locator('nav a[href="/coach/templates"]').first().dispatchEvent('click');
    await expect(stillSaving(page)).toBeVisible();
    await expect(stillSaving(page)).not.toContainText(/lost/i);
  };

  test('leaving while the note is being saved: nothing is called lost, and the coach goes on once it is saved', async ({ page }) => {
    coach.allow('coach_notes');
    const save = await slowNoteSave(page);
    await saveThenLeave(page, 'Back on Monday');
    await onList(page);
    save.succeed();
    await expect(page).toHaveURL(/\/coach\/templates/);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(coach.writes.at(-1)).toMatchObject({ table: 'coach_notes', body: { client_id: id('Vikram'), note: 'Back on Monday' } });
  });

  test('leaving while the note is being saved, and the save fails: the question is back, and the text', async ({ page }) => {
    coach.allow('coach_notes');
    const save = await slowNoteSave(page);
    await saveThenLeave(page, 'Back on Monday');
    save.fail();
    await expect(question(page)).toBeVisible();
    await onList(page);
    await question(page).getByRole('button', { name: 'Keep writing' }).click();
    await expect(noteField(page)).toHaveValue('Back on Monday');
    await expect(noteField(page)).toBeFocused();
  });

  test('“Leave now” while the note is being saved: a save that then fails leaves the text to come back to', async ({ page }) => {
    coach.allow('coach_notes');
    const save = await slowNoteSave(page);
    await saveThenLeave(page, 'Back on Monday');
    await stillSaving(page).getByRole('button', { name: 'Leave now' }).click();
    await expect(page).toHaveURL(/\/coach\/templates/);
    save.fail();
    await expect(page.getByRole('region', { name: /^Notifications/ })).toContainText("Couldn't save the note about Vikram Shah");
    await sidebar(page, 'Clients').click();
    await reopen(page);
    await expect(noteField(page)).toHaveValue('Back on Monday');
  });

  test('the open editor stays where it is when a live change re-sorts the list', async ({ page }) => {
    await open(page);
    await startNote(page, 'Still being written');
    const panel = notePanel(page, 'Vikram Shah');
    const before = await panel.boundingBox();
    const order = page.locator('table tbody th a');   // by tag: the open note hides them from roles
    await expect(order.first()).toHaveText('Vikram Shah');
    coach.tables.daily_check_ins = [...coach.tables.daily_check_ins, { id: 'new-today', user_id: id('Vikram'), date: '2026-12-19', created_at: NOW.toISOString() }];
    await page.evaluate(() => { window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); });
    await expect(order.first()).not.toHaveText('Vikram Shah');
    await page.waitForTimeout(300);
    expect(await panel.boundingBox()).toEqual(before);
    await expect(noteField(page)).toHaveValue('Still being written');
  });

  test('“You haven\'t saved this yet” is not said when the text is the saved note', async ({ page }) => {
    await leaveByBack(page, 'Half a thought');
    coach.tables.coach_notes = coach.tables.coach_notes.map((n) => (n.client_id === id('Vikram') ? { ...n, note: 'Half a thought' } : n));
    await reopen(page);
    const panel = notePanel(page, 'Vikram Shah');
    await expect(noteField(page)).toHaveValue('Half a thought');
    await expect(panel).not.toContainText("You haven't saved this yet.");
    await noteField(page).fill('Half a thought and more');
    await expect(panel).toContainText("You haven't saved this yet.");
    await noteField(page).fill('Half a thought');
    await expect(panel).not.toContainText("You haven't saved this yet.");
  });

  test('a note saved empty: the focus goes to the client’s menu button when the icon leaves', async ({ page }) => {
    coach.allow('coach_notes');
    await open(page);
    await startNote(page, '');
    await notePanel(page, 'Vikram Shah').getByRole('button', { name: 'Save' }).click();
    await expect(noteIcon(row(page, 'Vikram Shah'), 'Vikram Shah')).toHaveCount(0);
    await expect(actions(page, 'Vikram Shah')).toBeFocused();
  });

  // ----------------------------------------------------------------------- the status and its reason

  const missed = () => { coach.tables.weekly_check_ins = coach.tables.weekly_check_ins.map((w) => (w.user_id === id('Priya') ? { ...w, missed_sessions: '2' } : w)); };

  test('a client on track shows their top reason too, in the table and on the card', async ({ page }) => {
    missed();
    await open(page);
    await expect(row(page, 'Priya Nair').getByRole('button', { name: 'On track: Missed sessions: 2' })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('article', { name: 'Priya Nair' })).toContainText('Missed sessions: 2');
  });

  test('a click on an open tooltip doesn’t open the client', async ({ page }) => {
    await open(page);
    await row(page, 'Vikram Shah').getByRole('button', { name: /^Needs attention/ }).hover();
    const bubble = page.locator('[data-radix-popper-content-wrapper]');
    await expect(bubble).toBeVisible();
    await bubble.click();
    await page.waitForTimeout(300);
    await onList(page);
  });

  test.describe('by touch', () => {
    test.use({ hasTouch: true });
    test('a tap on the status shows the reason', async ({ page }) => {
      await open(page);
      await row(page, 'Vikram Shah').getByRole('button', { name: /^Needs attention/ }).tap();
      await expect(page.locator('[data-radix-popper-content-wrapper]')).toContainText('Joint pain');
      await page.waitForTimeout(500);   // and it stays
      await expect(page.locator('[data-radix-popper-content-wrapper]')).toBeVisible();
      await onList(page);
    });
  });

  test('a first note, from the menu', async ({ page }) => {
    coach.allow('coach_notes');
    await open(page);
    await choose(page, 'Karan Malhotra', 'Add a private note');
    const panel = notePanel(page, 'Karan Malhotra');
    await expect(noteField(page)).toHaveValue('');
    await expect(noteField(page)).toBeFocused();
    await noteField(page).fill('Ask about the knee');
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(panel).toHaveCount(0);
    await expect(noteIcon(row(page, 'Karan Malhotra'), 'Karan Malhotra')).toBeVisible();
    await expect(actions(page, 'Karan Malhotra')).toBeFocused();
    expect(notes().find((n) => n.client_id === id('Karan'))).toMatchObject({ note: 'Ask about the knee' });
  });

  test('the claim badge: how many wait, and none for 0 or a failed read', async ({ page }) => {
    await open(page);
    await expect(claim(page)).toHaveAttribute('href', '/coach/claim');
    await expect(claim(page)).toHaveText('Claim clients');
    coach.tables.users = [...coach.tables.users, ...unclaimed(3)];
    await page.getByRole('navigation').getByRole('link', { name: 'Templates' }).click();
    await expect(page.getByRole('tab', { name: 'Meal Plan' })).toBeVisible();
    await page.getByRole('navigation').getByRole('link', { name: 'Clients' }).click();
    await expect(claim(page)).toHaveText('Claim clients3');
    await expect(claim(page)).toHaveAccessibleName('Claim clients, 3 without a coach');
    await claim(page).click();
    await expect(page.getByRole('heading', { name: 'Claim Clients' })).toBeVisible();
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Clients' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Claim clients' })).toHaveCount(0);
    await main(page).getByRole('link', { name: 'Back to Clients' }).click();
    await onList(page);
    await page.route((url) => url.pathname.endsWith('/rest/v1/users') && url.search.includes('coach_id=is.null'), (route) => route.abort('failed'));
    await page.reload();
    await expect(names(page)).toHaveCount(8);
    await expect(claim(page)).toHaveText('Claim clients');
  });

  test('loading: no counts and no empty words', async ({ page }) => {
    const read = hold();
    await page.route(`${FAKE_SUPABASE}/rest/v1/weekly_progress_photos*`, async (route) => { await read.held; await route.fallback(); });
    await page.goto('/coach/clients');
    await expect(loading(page)).toBeVisible();
    await expect(main(page)).not.toContainText(/active|No clients|All\d/);
    read.release();
    await expect(names(page)).toHaveCount(8);
  });

  test('a read that fails: Retry, then the list', async ({ page }) => {
    let fail = true;
    await page.route(`${FAKE_SUPABASE}/rest/v1/body_measurements*`, (route) => (fail && route.request().method() === 'GET' ? route.abort('failed') : route.fallback()));
    await open(page);
    await expect(page.getByRole('alert')).toContainText("Couldn't load your clients");
    await expect(main(page)).not.toContainText(/active|No clients/);
    fail = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(names(page)).toHaveCount(8);
  });

  test('no clients, and an empty view', async ({ page }) => {
    coach.tables.users = coach.tables.users.filter((u) => u.role !== 'client' || u.id === id('Priya'));
    await open(page, '/coach/clients?view=watch');
    await expect(main(page)).toContainText('No clients in “Watch” right now.');
    await main(page).getByRole('button', { name: 'Show all clients' }).click();
    await expect(names(page)).toHaveText(['Priya Nair']);
    await expect(view(page, 'All')).toBeFocused();

    coach.tables.users = coach.tables.users.filter((u) => u.role !== 'client');
    await open(page);
    await expect(main(page)).toContainText('No clients yet');
    await expect(main(page).getByText('0 active')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Claim clients' }).last()).toHaveAttribute('href', '/coach/claim');
    await expect(table(page)).toHaveCount(0);
  });

  test('keyboard only: every control is reached and used, and focus returns', async ({ page }) => {
    coach.allow('users');
    await open(page);
    /** Tabs on until the control has the focus. */
    const tabTo = async (target: Locator) => {
      for (let i = 0; i < 80; i++) {
        if (await target.evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      await expect(target).toBeFocused();
    };
    await tabTo(search(page));
    await page.keyboard.type('a');
    await page.keyboard.press('Backspace');
    await tabTo(claim(page));
    await tabTo(view(page, 'All'));
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/view=attention$/);
    await expect(view(page, 'Needs attention')).toBeFocused();
    await page.keyboard.press('Home');
    await onList(page);
    const sort = page.getByRole('combobox', { name: 'Sort' });
    await tabTo(sort);
    await page.keyboard.press('n');
    await expect(sort).toHaveValue('name');
    await tabTo(row(page, 'Arjun Mehta').getByRole('link', { name: 'Arjun Mehta' }));
    await tabTo(row(page, 'Arjun Mehta').getByRole('button', { name: /^On track/ }).or(actions(page, 'Arjun Mehta')).first());
    await tabTo(actions(page, 'Arjun Mehta'));
    await page.keyboard.press('Enter');
    await expect(menuItem(page, 'Edit package')).toBeFocused();
    await page.keyboard.press('Enter');
    // A dialog takes Escape a moment after it takes the focus; a key pressed by a script can fall between the two.
    const edit = page.getByRole('dialog', { name: 'Edit Package: Arjun Mehta' });
    await expect(edit.locator(':focus')).toHaveCount(1);
    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(edit).toHaveCount(0, { timeout: 1000 });
    }).toPass();
    await expect(actions(page, 'Arjun Mehta')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await expect(menuItem(page, 'Unassign')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(actions(page, 'Arjun Mehta')).toBeFocused();
    const icon = noteIcon(row(page, 'Rahul Iyer'), 'Rahul Iyer');
    await tabTo(icon);
    await page.keyboard.press('Enter');
    await tabTo(notePanel(page, 'Rahul Iyer').getByRole('button', { name: 'Edit' }));
    await page.keyboard.press('Enter');
    await expect(noteField(page)).toBeFocused();
    await tabTo(notePanel(page, 'Rahul Iyer').getByRole('button', { name: 'Cancel' }));
    await page.keyboard.press('Enter');
    await expect(icon).toBeFocused();
    await tabTo(actions(page, 'Vikram Shah'));
    await page.keyboard.press('Enter');
    await expect(menuItem(page, 'Edit package')).toBeFocused();
    await expect(async () => {   // As above.
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0, { timeout: 1000 });
    }).toPass();
    await expect(actions(page, 'Vikram Shah')).toBeFocused();
  });

  for (const width of [1440, 1024, 390]) {
    test(`nothing scrolls sideways at ${width} with a very long name, email and goal`, async ({ page }) => {
      const long = 'Venkatanarasimharajuvaripeta Subramaniam Chandrasekharan Balakrishnan';
      change('Vikram', { full_name: long, email: `${'x'.repeat(120)}@example.invalid`, profile_data: { goal: `Strength ${'and more '.repeat(20)}` } });
      await page.setViewportSize({ width, height: 844 });
      await open(page);
      await expect(main(page).getByRole('link', { name: long })).toBeVisible();
      expect(await main(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      if (width >= 1024) {
        expect(await page.getByTestId('roster-table').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
        // The design's names are whole, and its chips and times on one line.
        for (const name of ALL.slice(1)) expect(await row(page, name).getByRole('link', { name }).evaluate((el) => el.scrollHeight - el.clientHeight + el.scrollWidth - el.clientWidth)).toBe(0);
        expect((await row(page, 'Karan Malhotra').getByText('4 days ago').boundingBox())!.height).toBeLessThan(24);
        for (const name of ['Karan Malhotra', 'Rahul Iyer']) expect((await row(page, name).boundingBox())!.height, name).toBeLessThanOrEqual(66);
      } else {
        await expect(table(page)).toHaveCount(0);
        const card = page.getByRole('article', { name: first('Karan'), exact: true });
        for (const text of ['Beginner · Fat loss', 'Needs attention', 'Missed sessions: 2', '4 days ago', '1/3 workouts', '−1.6 kg', 'To review', 'Ends 18 Mar']) await expect(card).toContainText(text);
        await expect(card.getByRole('img', { name: 'Checked in on 2 of 6 days this week' })).toBeVisible();
        const controls = [...await card.locator('a, button').all(), ...await page.getByRole('tab').all(), search(page), claim(page), page.getByRole('combobox', { name: 'Sort' })];
        for (const control of controls) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    });
  }

  test('cards: the same actions, and a click on a card opens the client', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/coach/clients?view=new');
    await expect(view(page, 'New')).toBeInViewport({ ratio: 1 });   // the chosen view is in sight
    const card = (name: string) => page.getByRole('article', { name, exact: true });
    await expect(card('Arjun Mehta').getByRole('link', { name: 'Arjun Mehta' })).toHaveAttribute('href', `/clients/${id('Arjun')}/overview`);
    await view(page, 'All').click();
    await noteIcon(card('Vikram Shah'), 'Vikram Shah').click();
    await expect(notePanel(page, 'Vikram Shah')).toContainText('Travelling for work most weeks.');
    await page.keyboard.press('Escape');
    await choose(page, 'Vikram Shah', 'Edit package');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(actions(page, 'Vikram Shah')).toBeFocused();
    await choose(page, 'Vikram Shah', 'Unassign');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
    await expect(card('Vikram Shah')).toHaveCount(0);
    await expect(actions(page, 'Karan Malhotra')).toBeFocused();
    await onList(page);
    await card('Karan Malhotra').getByText('4 days ago').click();
    await expect(page).toHaveURL(`/clients/${id('Karan')}/overview`);
  });
});

test.describe('as an admin viewing a coach', () => {
  let errors: string[] = [];
  test.beforeEach(async ({ page }) => {
    errors = await pageErrors(page);
    await page.clock.setFixedTime(NOW);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(([session, coachId]) => {
      localStorage.setItem('sb-preview-auth-token', session);
      sessionStorage.setItem('dawnage_viewed_coach_id', coachId);
    }, [JSON.stringify(authSession('admin')), COACH_ID] as const);
  });
  test.afterEach(() => { expect(errors, 'page errors').toEqual([]); });

  test('unassigning is seen in the admin’s own list of clients', async ({ page }) => {
    const fake = await fakeSupabase(page, 'admin');
    designRoster(fake.tables);
    const goTo = (path: string) => page.evaluate((to) => window.history.pushState({}, '', to), path);
    const priya = page.getByRole('row').filter({ hasText: 'Priya Nair' });
    await open(page);
    await goTo('/admin/clients');
    await expect(priya).toContainText('Riya Menon');
    await goTo('/coach/clients');
    await choose(page, 'Priya Nair', 'Unassign');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
    await expect(row(page, 'Priya Nair')).toHaveCount(0);
    await goTo('/admin/clients');
    // Her package had begun, so she is with those who were in the program, not with those who wait for a first coach.
    await expect(priya).toContainText('Completed');
    await expect(priya).not.toContainText('Riya Menon');
  });

  test('the coach’s list, and unassigning writes the coach’s history', async ({ page }) => {
    const fake = await fakeSupabase(page, 'admin');
    designRoster(fake.tables);
    await open(page);
    await expect(page.getByText('Viewing as Riya Menon')).toBeVisible();
    await expect(names(page)).toHaveText(ALL);
    await choose(page, 'Priya Nair', 'Unassign');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(row(page, 'Priya Nair')).toHaveCount(0);
    expect(fake.writes.map((w) => w.table)).toEqual(['users', 'coach_client_history']);
    expect(fake.writes[1].body).toMatchObject({ coach_id: COACH_ID, client_id: id('Priya') });
  });
});
