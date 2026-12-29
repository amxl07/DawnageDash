/** The admin's Clients page: who has no coach, sorting and filters, opening a client, and what fails or has not arrived. */
import { expect, test, type Page, type Route } from '@playwright/test';
import { fakeSupabase, type FakeWrite } from './fake-supabase';
import { ASHA_ID, COACH_ID, FINISHED, NOT_CURRENT, NOW, RUNNER, RUNNER_LOG, RUNNER_MEAL, authSession, daysAgo, type Row } from './fixtures';
import { pageErrors } from './page-errors';

const PATH = '/admin/clients';
let errors: string[];
let writes: FakeWrite[];
let tables: Record<string, Row[]>;

test.beforeEach(async ({ page }) => {
  errors = await pageErrors(page);
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  const fake = await fakeSupabase(page, 'admin');
  writes = fake.writes;
  tables = fake.tables;
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
});
test.afterEach(() => { expect(errors).toEqual([]); expect(writes).toEqual([]); });

const main = (page: Page) => page.getByRole('main');
const table = (page: Page, name = 'With a coach') => main(page).getByRole('table', { name });
const row = (page: Page, name: string) => main(page).getByRole('row').filter({ hasText: name });
const names = (page: Page, name = 'With a coach') => table(page, name).locator('tbody th span.font-semibold').allTextContents();

/** Refuses the reads whose address matches, until the returned call. */
async function failing(page: Page, pattern: RegExp) {
  const match = (url: URL) => url.hostname === 'preview.invalid' && pattern.test(url.pathname + url.search);
  const answer = (route: Route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.abort('failed'));
  await page.route(match, answer);
  return () => page.unroute(match, answer);
}

/** A client nobody coaches, without a package or any check-in. */
const addWaiting = () => {
  tables.users = [...tables.users, { id: 'waiting', role: 'client', coach_id: null, full_name: 'Waiting Client', email: 'waiting.client@example.invalid', package_type: null }];
};

/** Two who finished the program and one who stopped early, all without a coach. */
const addFinished = () => { tables.users = [...tables.users, ...FINISHED]; };

/** Two on Riya's list who aren't coached now: Imran Sheikh finished, Leela Varma never began. */
const addNotCurrent = () => { tables.users = [...tables.users, ...NOT_CURRENT]; };

const choose = async (page: Page, filter: string, option: string) => {
  await main(page).getByRole('combobox', { name: filter }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};

test('clients without a coach come first, each with their facts in words', async ({ page }) => {
  addWaiting();
  await page.goto(PATH);
  await expect(main(page)).toContainText('15 clients · 1 waiting');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['Waiting for a coach (1)', 'With a coach (14)']);
  await expect(row(page, 'Waiting Client').getByRole('cell')).toHaveText(['–', 'No package', 'No check-ins in 60 days', 'None in 60 days', 'Unassigned', 'Open']);
  await expect(row(page, 'Asha Rao').getByRole('cell')).toHaveText(['Riya Menon', 'Elite', '93%Good', 'Sat 19 Dec', 'Active', 'Open']);
  tables.daily_check_ins = tables.daily_check_ins.filter((c) => String(c.date) < '2026-12-05' || c.user_id !== ASHA_ID);
  for (const table of ['weekly_check_ins', 'workout_logs', 'run_logs']) tables[table] = tables[table].filter((r) => r.user_id !== ASHA_ID);
  await page.reload();
  await expect(row(page, 'Asha Rao')).toContainText('Quiet for 14 days');
});

test('sorting applies inside each section', async ({ page }) => {
  addWaiting();
  await page.goto(PATH);
  const head = (name: string) => table(page).getByRole('columnheader', { name });
  await expect(head('Client')).toHaveAttribute('aria-sort', 'ascending');
  expect((await names(page))[0]).toBe('Arjun Mehta');
  await head('Client').getByRole('button').press('Enter');
  await expect(head('Client')).toHaveAttribute('aria-sort', 'descending');
  expect((await names(page))[0]).toBe('Zoya Ansari');
  await head('Compliance').getByRole('button').click();
  await expect(head('Compliance')).toHaveAttribute('aria-sort', 'ascending');
  expect((await names(page))[0]).toBe('Arjun Mehta');
  await head('Last check-in').getByRole('button').click();
  await expect(head('Last check-in')).toHaveAttribute('aria-sort', 'ascending');
  await expect(table(page).locator('tbody tr td:nth-of-type(4)')).toHaveText([
    'Mon 7 Dec', 'Thu 10 Dec', 'Sat 12 Dec', 'Sun 13 Dec', 'Tue 15 Dec', 'Wed 16 Dec', 'Thu 17 Dec', 'Fri 18 Dec', 'Fri 18 Dec',
    'Sat 19 Dec', 'Sat 19 Dec', 'Sat 19 Dec', 'Sat 19 Dec', 'Sat 19 Dec',
  ]);
  await head('Coach').getByRole('button').click();
  await expect(row(page, (await names(page))[0]).getByRole('cell').first()).toHaveText('Dev Patel');
  await expect(main(page).getByRole('heading', { level: 2 }).first()).toHaveText('Waiting for a coach (1)');
});

test('search and the two filters, each section only when it has rows', async ({ page }) => {
  addWaiting();
  await page.goto(PATH);
  await choose(page, 'Coach', 'Dev Patel');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (3)']);
  await choose(page, 'Coach', 'Waiting for a coach');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['Waiting for a coach (1)']);
  await choose(page, 'Coach', 'Completed');
  await expect(main(page)).toContainText('No clients match your filters');
  await choose(page, 'Coach', 'All coaches');
  await choose(page, 'Package', 'Elite');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (5)']);
  await choose(page, 'Package', 'All packages');
  await main(page).getByRole('searchbox', { name: 'Search by name or email' }).fill('asha.rao@');
  expect(await names(page)).toEqual(['Asha Rao']);
  await main(page).getByRole('searchbox').fill('nobody');
  await expect(main(page)).toContainText('No clients match your filters');
});

test('those who completed the program are apart from those who wait', async ({ page }) => {
  addWaiting();
  addFinished();
  await page.goto(PATH);
  await expect(main(page)).toContainText('18 clients · 1 waiting · 3 completed');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['Waiting for a coach (1)', 'With a coach (14)', 'Completed (3)']);
  await expect(row(page, 'Imran Sheikh').getByRole('cell')).toHaveText(['–', 'Elite', 'No check-ins in 60 days', 'None in 60 days', 'Completed', 'Open']);
  await expect(row(page, 'Waiting Client')).toContainText('Unassigned');
  await main(page).getByRole('combobox', { name: 'Coach' }).click();
  await expect(page.getByRole('option')).toHaveText(['All coaches', 'Waiting for a coach', 'Completed', 'Riya Menon', 'Dev Patel', 'Meera Joshi']);
  await page.getByRole('option', { name: 'Completed', exact: true }).click();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['Completed (3)']);
  expect((await names(page, 'Completed')).sort()).toEqual(['Imran Sheikh', 'Kavya Nambiar', 'Meenakshisundaram Venkataraghavan']);
  await main(page).getByRole('combobox', { name: 'Coach' }).click();
  await page.getByRole('option', { name: 'Waiting for a coach' }).click();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['Waiting for a coach (1)']);
});

test('a client whose package ended stays with the coach they have', async ({ page }) => {
  tables.users = [...tables.users, { ...FINISHED[0], coach_id: COACH_ID }];
  await page.goto(PATH);
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (15)']);
  await expect(main(page)).toContainText('15 clients');
  await expect(main(page)).not.toContainText(/waiting|completed/i);
});

test('who isn’t current says so', async ({ page }) => {
  addNotCurrent();
  await page.goto(PATH);
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (16)']);
  await expect(row(page, 'Imran Sheikh').getByRole('cell').nth(4)).toHaveText('Finished');
  await expect(row(page, 'Leela Varma').getByRole('cell').nth(4)).toHaveText('Not started');
  await expect(row(page, 'Asha Rao').getByRole('cell').nth(4)).toHaveText('Active');
});

test('who trains without checking in is active, and not “quiet”', async ({ page }) => {
  tables.daily_check_ins = tables.daily_check_ins.filter((c) => c.user_id !== ASHA_ID);
  tables.weekly_check_ins = tables.weekly_check_ins.filter((c) => c.user_id !== ASHA_ID);
  await page.goto(PATH);
  await expect(row(page, 'Asha Rao').getByRole('cell')).toHaveText(['Riya Menon', 'Elite', 'No check-ins in 60 days', 'None in 60 days', 'Active', 'Open']);
});

test('a client who only runs is active', async ({ page }) => {
  tables.users = [...tables.users, { ...RUNNER }];
  tables.run_logs = [{ ...RUNNER_LOG }];
  await page.goto(PATH);
  await expect(row(page, 'Nitin Sawant').getByRole('cell').nth(4)).toHaveText('Active');
});

test('a client who only logs their meals is active, for 14 days', async ({ page }) => {
  tables.users = [...tables.users, { ...RUNNER }, { ...RUNNER, id: 'runner-2', full_name: 'Omkar Lele' }];
  tables.meal_logs = [{ ...RUNNER_MEAL }, { ...RUNNER_MEAL, id: 'too-long-ago', user_id: 'runner-2', date: daysAgo(15) }];
  await page.goto(PATH);
  await expect(row(page, 'Nitin Sawant').getByRole('cell').nth(4)).toHaveText('Active');
  await expect(row(page, 'Omkar Lele').getByRole('cell').nth(4)).toHaveText('Finished');
});

test('the filter by status, which works together with the others', async ({ page }) => {
  addNotCurrent();
  addWaiting();
  tables.users = [...tables.users, { ...FINISHED[1] }];
  await page.goto(PATH);
  const headings = main(page).getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(['Waiting for a coach (1)', 'With a coach (16)', 'Completed (1)']);
  await main(page).getByRole('combobox', { name: 'Status' }).click();
  await expect(page.getByRole('option')).toHaveText(['All statuses', 'Current', 'Not started', 'Finished']);
  await page.getByRole('option', { name: 'Finished' }).click();
  await expect(headings).toHaveText(['With a coach (1)']);
  expect(await names(page)).toEqual(['Imran Sheikh']);
  await choose(page, 'Status', 'Not started');
  expect(await names(page)).toEqual(['Leela Varma']);
  await choose(page, 'Status', 'Current');
  await expect(headings).toHaveText(['With a coach (14)']);
  await choose(page, 'Coach', 'Dev Patel');
  await expect(headings).toHaveText(['With a coach (3)']);
  await choose(page, 'Coach', 'Waiting for a coach');
  await expect(main(page)).toContainText('No clients match your filters');
  await choose(page, 'Status', 'All statuses');
  await expect(headings).toHaveText(['Waiting for a coach (1)']);
});

for (const [what, read] of [['workouts', 'workout_logs'], ['runs', 'run_logs'], ['meals', 'rpc/recent_meals']]) test(`${what} that can’t be read: no status with a coach, the rest stands, and Retry brings them`, async ({ page }) => {
  addNotCurrent();
  addWaiting();
  const mend = await failing(page, new RegExp(`/rest/v1/${read}`));
  await page.goto(PATH);
  await expect(main(page)).toContainText('Couldn\'t load the statuses');
  await expect(main(page)).not.toContainText('Couldn\'t load check-ins');
  await expect(row(page, 'Asha Rao').getByRole('cell')).toHaveText(['Riya Menon', 'Elite', '93%Good', 'Sat 19 Dec', '–', 'Open']);
  await expect(row(page, 'Imran Sheikh').getByRole('cell').nth(4)).toHaveText('–');
  await expect(row(page, 'Waiting Client')).toContainText('Unassigned');
  await expect(table(page)).not.toContainText(/Active|Quiet|Finished|Not started|No check-ins yet/);
  await expect(main(page).getByRole('combobox', { name: 'Status' })).toBeDisabled();
  await mend();
  await main(page).getByRole('button', { name: 'Retry the statuses' }).click();
  await expect(row(page, 'Asha Rao')).toContainText('Active');
  await expect(row(page, 'Imran Sheikh')).toContainText('Finished');
  await expect(main(page).getByRole('combobox', { name: 'Status' })).toBeEnabled();
  await expect(main(page)).not.toContainText('Couldn\'t load');
});

/** Someone signs up while the page is open, with a coach who is new too. */
const signUp = () => {
  tables.users = [...tables.users, { id: 'new', role: 'coach', coach_id: null, full_name: 'Omar Sheikh', email: 'omar.sheikh@example.invalid' },
    { ...NOT_CURRENT[1], id: 'just-now', coach_id: 'new', full_name: 'Nila Das', email: 'nila.das@example.invalid' }];
};

test('who signed up since is there when the admin comes back to the page', async ({ page }) => {
  await page.goto(PATH);
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (14)']);
  signUp();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Templates' }).click();
  await expect(main(page).getByRole('heading', { level: 1, name: 'Templates' })).toBeVisible();
  await nav.getByRole('link', { name: 'Clients', exact: true }).click();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (15)']);
  await expect(row(page, 'Nila Das')).toContainText('Omar Sheikh');
  await expect(row(page, 'Nila Das')).toContainText('Not started');
});

test('a new day reads who is current again: until then everyone is listed, and the choice comes back', async ({ page }) => {
  addNotCurrent();
  await page.goto(PATH);
  await choose(page, 'Status', 'Finished');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (1)']);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => url.pathname.endsWith('/workout_logs'), async (route) => { await held; await route.fallback(); });
  await page.clock.setFixedTime(new Date('2026-12-19T20:00:00Z'));   // 20 December, 1:30 in India
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const status = main(page).getByRole('combobox', { name: 'Status' });
  await expect(status).toBeDisabled();
  await expect(status).toHaveText('All statuses');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (16)']);
  release();
  await expect(status).toHaveText('Finished');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(['With a coach (1)']);
});

for (const [how, open] of [
  ['the Open button, by keyboard', (page: Page) => main(page).getByRole('button', { name: 'Open Asha Rao' }).press('Enter')],
  ['the row', (page: Page) => row(page, 'Asha Rao').getByRole('cell').first().click()],
] as const) {
  test(`${how} opens the client, with their coach set first`, async ({ page }) => {
    await page.goto(PATH);
    await open(page);
    await expect(page).toHaveURL(new RegExp(`/clients/${ASHA_ID}/overview$`));
    expect(await page.evaluate(() => sessionStorage.getItem('dawnage_viewed_coach_id'))).toBe(COACH_ID);
  });
}

test('a client without a coach opens without setting one', async ({ page }) => {
  addWaiting();
  await page.goto(PATH);
  await main(page).getByRole('button', { name: 'Open Waiting Client' }).click();
  await expect(page).toHaveURL(/\/clients\/waiting\/overview$/);
  expect(await page.evaluate(() => sessionStorage.getItem('dawnage_viewed_coach_id'))).toBeNull();
});

test('check-ins that can’t be read are not 0 % or “quiet”, and come back with Retry', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/daily_check_ins/);
  await page.goto(PATH);
  await expect(main(page)).toContainText('Couldn\'t load check-ins');
  await expect(main(page)).not.toContainText('Couldn\'t load the statuses');
  await expect(row(page, 'Asha Rao').getByRole('cell')).toHaveText(['Riya Menon', 'Elite', '–', '–', '–', 'Open']);
  await expect(main(page)).not.toContainText(/0%|Quiet|No check-ins|None in/);
  await mend();
  await main(page).getByRole('button', { name: 'Retry check-ins' }).click();
  await expect(row(page, 'Asha Rao').getByRole('cell')).toHaveText(['Riya Menon', 'Elite', '93%Good', 'Sat 19 Dec', 'Active', 'Open']);
});

test('coach names that can’t be read are not “Unknown”, and come back with Retry', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/users\?.*role=eq\.coach/);
  await page.goto(PATH);
  await expect(row(page, 'Asha Rao').getByRole('cell').first()).toHaveText('–');
  await expect(main(page)).not.toContainText('Unknown');
  await mend();
  await main(page).getByRole('button', { name: 'Retry coach names' }).click();
  await expect(row(page, 'Asha Rao').getByRole('cell').first()).toHaveText('Riya Menon');
});

test('clients that can’t be read are not “no clients”, and come back with Retry', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/users\?.*role=eq\.client/);
  await page.goto(PATH);
  await expect(main(page)).toContainText('Couldn\'t load the clients');
  await expect(main(page)).not.toContainText(/No clients|0 clients/);
  await mend();
  await main(page).getByRole('button', { name: 'Retry' }).click();
  await expect(row(page, 'Asha Rao')).toBeVisible();
});

test('check-ins still being read show no status and no 0 %', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => url.pathname.endsWith('/daily_check_ins'), async (route) => { await held; await route.fallback(); });
  await page.goto(PATH);
  await expect(row(page, 'Asha Rao').getByRole('status', { name: 'Loading' })).toHaveCount(3);
  await expect(main(page)).not.toContainText(/0%|Quiet|Active/);
  release();
  await expect(row(page, 'Asha Rao')).toContainText('Active');
});

test('every table fits its box at 1024', async ({ page }) => {
  addWaiting();
  addFinished();
  tables.users = [...tables.users, NOT_CURRENT[1]];
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(PATH);
  await expect(row(page, 'Asha Rao')).toContainText('Active');
  await expect(row(page, 'Leela Varma')).toContainText('Not started');
  for (const name of ['Waiting for a coach', 'With a coach', 'Completed']) {
    expect(await table(page, name).evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBe(0);
  }
});

test('a phone: cards with the package, last check-in and status, sorting, nothing scrolls sideways', async ({ page }) => {
  addWaiting();
  addNotCurrent();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PATH);
  const asha = main(page).getByRole('article', { name: 'Asha Rao' });
  for (const words of ['Riya Menon', 'Elite', '93%', 'Sat 19 Dec', 'Active']) await expect(asha).toContainText(words);
  await expect(main(page).getByRole('article').first()).toHaveAttribute('aria-label', 'Waiting Client');
  await main(page).getByRole('button', { name: 'Ascending order. Turn it round' }).click();
  await expect(main(page).getByRole('article').nth(1)).toHaveAttribute('aria-label', 'Zoya Ansari');
  for (const control of [main(page).getByRole('searchbox'), main(page).getByRole('combobox', { name: 'Coach' }), main(page).getByRole('combobox', { name: 'Package' }), main(page).getByRole('combobox', { name: 'Status' }), asha.getByRole('button', { name: 'Open Asha Rao' })]) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth)).toBe(0);
  await asha.getByRole('button', { name: 'Open Asha Rao' }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${ASHA_ID}/overview$`));
});
