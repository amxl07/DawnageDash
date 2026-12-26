/** The admin's Overview: its numbers, viewing a coach from it, and what fails or has not arrived. */
import { expect, test, type Page } from '@playwright/test';
import { fakeSupabase } from './fake-supabase';
import { COACH_ID, FINISHED, NOW, authSession, type Row } from './fixtures';
import { pageErrors } from './page-errors';

const PATH = '/admin/dashboard';
let errors: string[];
let writes: unknown[];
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
const tile = (page: Page, label: string) => main(page).getByRole('group', { name: label, exact: true });
const value = (page: Page, label: string) => tile(page, label).getByTestId('tile-value');
const card = (page: Page, name: string) => main(page).getByRole('region', { name, exact: true });
const table = (page: Page) => main(page).getByRole('table', { name: 'Coach workload' });

/** Refuses the reads whose address matches, until the returned call. */
async function failing(page: Page, pattern: RegExp) {
  const match = (url: URL) => url.hostname === 'preview.invalid' && pattern.test(url.pathname + url.search);
  const answer = (route: import('@playwright/test').Route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.abort('failed'));
  await page.route(match, answer);
  return () => page.unroute(match, answer);
}

const NUMBERS: [string, string][] = [
  ['Coaches', '3'], ['Clients', '14'], ['Unassigned', '0'], ['Check-ins today', '5'],
  ['New clients', '2'], ['Compliance', '71%Fair'], ['Workout rate', '100%Good'], ['Packages ending', '3'],
];
const expectNumbers = async (page: Page) => { for (const [label, number] of NUMBERS) await expect(value(page, label)).toHaveText(number); };

test('the numbers, what they count, the packages and each coach’s load', async ({ page }) => {
  await page.goto(PATH);
  await expect(main(page).getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
  await expectNumbers(page);
  await expect(tile(page, 'Unassigned')).toContainText('Waiting for a coach');
  await expect(tile(page, 'Workout rate')).toContainText('Workouts done, rest days left out, last 60 days');
  await expect(card(page, 'Packages').getByRole('listitem')).toHaveText(['Elite 5 · 36%', 'Standard 5 · 36%', 'Beginner 4 · 28%']);
  await expect(table(page).getByRole('columnheader')).toHaveText(['Coach', 'Clients', 'Share of all clients', 'Retention', 'View']);
  const riya = table(page).getByRole('row').filter({ hasText: 'Riya Menon' });
  await expect(riya.getByRole('cell')).toHaveText(['8', '57%', '100%', 'View as coach']);
  await expect(card(page, 'Clients over time').getByRole('list', { name: 'Legend' })).toHaveText('Clients in totalNew sign-ups');
  await expect(card(page, 'Compliance and workout rate by coach').getByRole('list', { name: 'Legend' })).toHaveText('ComplianceWorkout rate');
  await expect(card(page, 'Compliance and workout rate by coach')).toContainText('Meera Joshi');
  await expect(card(page, 'Check-ins per day').getByRole('img', { name: /^Check-ins per day/ })).toHaveAccessibleName(/last 60 days.*5 on 19 Dec/);
  await expect(main(page).getByRole('link', { name: 'Coaches', exact: true })).toHaveAttribute('href', '/admin/coaches');
  await expect(main(page).getByRole('link', { name: 'Clients', exact: true })).toHaveAttribute('href', '/admin/clients');
});

test('a client without a coach is counted as unassigned, and marked', async ({ page }) => {
  tables.users = [...tables.users, { id: 'waiting-1', role: 'client', coach_id: null, full_name: 'Nisha Pillai', email: 'nisha.pillai@example.invalid', created_at: '2026-12-12T09:00:00Z' }];
  await page.goto(PATH);
  await expect(value(page, 'Unassigned')).toHaveText('1');
  await expect(tile(page, 'Unassigned').locator('.bg-warning')).toHaveCount(1);
});

test('those who completed the program don’t wait for a coach', async ({ page }) => {
  tables.users = [...tables.users, ...FINISHED];
  await page.goto(PATH);
  await expect(value(page, 'Clients')).toHaveText('17');
  await expect(value(page, 'Unassigned')).toHaveText('0');
  await expect(tile(page, 'Unassigned').locator('.bg-warning')).toHaveCount(0);
});

test('view as coach from the table, by keyboard', async ({ page }) => {
  await page.goto(PATH);
  await table(page).getByRole('button', { name: 'View as coach Riya Menon' }).press('Enter');
  await expect(page).toHaveURL(/\/coach\/today$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Good morning, Riya' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('dawnage_viewed_coach_id'))).toBe(COACH_ID);
});

test('a bar of the coaches’ chart still opens that coach', async ({ page }) => {
  await page.goto(PATH);
  await card(page, 'Compliance and workout rate by coach').locator('.recharts-bar-rectangle').first().click();
  await expect(page).toHaveURL(/\/coach\/today$/);
});

test('today is the day in India, not in London', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T20:00:00Z'));   // 20 December, 1:30 in India
  const one = tables.daily_check_ins[0];
  tables.daily_check_ins = [...tables.daily_check_ins, { ...one, id: 'late', date: '2026-12-20' }];
  await page.goto(PATH);
  await expect(value(page, 'Check-ins today')).toHaveText('1');
  await expect(card(page, 'Check-ins per day').getByRole('img', { name: /^Check-ins per day/ })).toHaveAccessibleName(/1 on 20 Dec/);
});

test('left open past midnight, the check-ins are read again for the new day', async ({ page }) => {
  await page.goto(PATH);
  await expect(value(page, 'Check-ins today')).toHaveText('5');
  const one = tables.daily_check_ins[0];
  tables.daily_check_ins = [...tables.daily_check_ins, { ...one, id: 'next-day', date: '2026-12-20' }];
  await page.clock.setFixedTime(new Date('2026-12-19T20:00:00Z'));   // 20 December, 1:30 in India
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(value(page, 'Check-ins today')).toHaveText('1');
});

for (const [who, viewing] of [['admin', false], ['coach', true]] as const) {
  test(`at 1024 every label of the ${who}’s rail has room inside its pill`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    if (viewing) await page.addInitScript((id) => sessionStorage.setItem('dawnage_viewed_coach_id', id), COACH_ID);
    await page.goto(viewing ? '/coach/today' : PATH);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // Each label as it is when its page is the open one, which is the widest.
    const rooms = await nav.evaluate((el) => {
      const on = el.querySelector('a[data-active="true"]')!.className;
      return Array.from(el.querySelectorAll('a')).map((link) => {
        link.className = on;
        const pill = link.getBoundingClientRect();
        const words = link.querySelector('span')!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(link.querySelector('span')!);
        const drawn = Math.max(words.width, range.getBoundingClientRect().width);
        return [link.textContent, Math.floor((pill.width - drawn) / 2)] as const;
      });
    });
    expect(rooms.filter(([, room]) => room < 4)).toEqual([]);
  });
}

test('check-ins that can’t be read are not 0, and come back with Retry', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/daily_check_ins/);
  await page.goto(PATH);
  for (const label of ['Check-ins today', 'Compliance', 'Workout rate']) {
    await expect(value(page, label)).toContainText('–');
    await expect(value(page, label)).not.toContainText(/\d/);
    await expect(tile(page, label)).toContainText('Couldn\'t load');
  }
  await expect(value(page, 'Coaches')).toHaveText('3');
  await expect(card(page, 'Check-ins per day')).toHaveCount(0);
  await expect(main(page)).toContainText('Couldn\'t load check-ins per day');
  await expect(main(page)).toContainText('Couldn\'t load the coaches’ rates');
  await expect(table(page)).toBeVisible();
  await mend();
  await tile(page, 'Compliance').getByRole('button', { name: 'Retry' }).click();
  await expectNumbers(page);
  await expect(card(page, 'Check-ins per day').getByRole('img', { name: /^Check-ins per day/ })).toBeVisible();
  await expect(card(page, 'Compliance and workout rate by coach').locator('.recharts-bar-rectangle').first()).toBeVisible();
});

test('coaches and clients that can’t be read are not 0 either', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/users\?.*role=eq\.(coach|client)/);
  await page.goto(PATH);
  for (const [label] of NUMBERS) {
    await expect(value(page, label)).toContainText('–');
    await expect(tile(page, label)).toContainText('Couldn\'t load');
  }
  await expect(table(page)).toHaveCount(0);
  await expect(main(page)).toContainText('Couldn\'t load coach workload');
  await expect(main(page)).not.toContainText(/No coaches|No clients|No check-ins/);
  await mend();
  await tile(page, 'Clients').getByRole('button', { name: 'Retry' }).click();
  await tile(page, 'Coaches').getByRole('button', { name: 'Retry' }).click();
  await expectNumbers(page);
  await expect(table(page).getByRole('row')).toHaveCount(4);
});

test('retention that can’t be read is “–” with Retry, and the rest of the table stands', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/coach_client_history/);
  await page.goto(PATH);
  const riya = table(page).getByRole('row').filter({ hasText: 'Riya Menon' });
  await expect(riya.getByRole('cell')).toHaveText(['8', '57%', '–', 'View as coach']);
  await mend();
  await card(page, 'Coach workload').getByRole('button', { name: 'Retry' }).click();
  await expect(riya.getByRole('cell')).toHaveText(['8', '57%', '100%', 'View as coach']);
});

test('reads waiting for a connection show no numbers', async ({ page }) => {
  await page.goto('/coach/templates');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Overview' })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByRole('navigation').getByRole('link', { name: 'Overview' }).click();
  await expect(main(page).getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
  // The top bar's search has read the clients already, so their number is known; the coaches and check-ins are not.
  await expect(value(page, 'Clients')).toHaveText('14');
  for (const label of ['Coaches', 'Check-ins today', 'Compliance']) {
    await expect(value(page, label).getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(value(page, label)).not.toContainText(/\d/);
  }
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expectNumbers(page);
});

test('no clients yet: counts are 0, rates are “–”', async ({ page }) => {
  tables.users = tables.users.filter((u) => u.role !== 'client');
  await page.goto(PATH);
  await expect(value(page, 'Clients')).toHaveText('0');
  await expect(value(page, 'Check-ins today')).toHaveText('0');
  await expect(value(page, 'Compliance')).toHaveText('–');
  await expect(value(page, 'Workout rate')).toHaveText('–');
  await expect(card(page, 'Packages')).toContainText('No clients yet');
});

test('a phone: nothing scrolls sideways, and each coach can be viewed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PATH);
  await expectNumbers(page);
  await expect(card(page, 'Coach workload').getByRole('button', { name: 'View as coach Riya Menon' })).toBeVisible();
  await expect(card(page, 'Compliance and workout rate by coach').locator('.recharts-bar-rectangle').first()).toBeVisible();
  const overflow = await page.evaluate(() => Math.max(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth,
  ));
  expect(overflow).toBe(0);
});

test('more than 1000 check-ins: every one is counted, and nobody who sends theirs is “quiet”', async ({ page }) => {
  // The older ones first, so that today’s come after the first 1000 rows, which is all one read answers with.
  const [recent, older] = [tables.daily_check_ins.filter((c) => c.date === '2026-12-19'), tables.daily_check_ins.filter((c) => c.date !== '2026-12-19')];
  const filler = Array.from({ length: 1100 }, (_, n) => ({ ...older[0], id: `00000000-0000-4000-7000-${String(n).padStart(12, '0')}`, date: '2026-11-20' }));
  tables.daily_check_ins = [...filler, ...older, ...recent.map((c, n) => ({ ...c, id: `ffffffff-0000-4000-8000-${String(n).padStart(12, '0')}` }))];
  await page.goto(PATH);
  await expect(value(page, 'Check-ins today')).toHaveText('5');
  await page.goto('/admin/clients');
  const asha = main(page).getByRole('row').filter({ hasText: 'Asha Rao' });
  await expect(asha).toContainText('Sat 19 Dec');
  await expect(asha).not.toContainText('Quiet for 14 days');
});

test('the weekly check-ins, which nothing here shows, aren’t read', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/rest/v1/weekly_check_ins')) asked.push(r.url()); });
  await page.goto(PATH);
  await expectNumbers(page);
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
});

for (const [what, name, column, filler] of [
  ['weekly check-ins', 'weekly_check_ins', 'created_at', { created_at: '2026-09-01T09:00:00+00:00' }],
  ['measurements', 'body_measurements', 'date', { date: '2026-09-01' }],
  ['progress photos', 'weekly_progress_photos', 'date', { date: '2026-09-01' }],
  ['rows of the coaches’ history', 'coach_client_history', 'created_at', { created_at: '2026-09-01T09:00:00+00:00' }],
] as const) {
  test(`more than 1000 ${what} are read in pages, newest first`, async ({ page }) => {
    const one = tables[name][0];
    tables[name] = [...tables[name], ...Array.from({ length: 1100 }, (_, n) => ({ ...one, ...filler, id: `00000000-0000-4000-7100-${String(n).padStart(12, '0')}` }))];
    const asked: string[] = [];
    page.on('request', (r) => { const url = new URL(r.url()); if (r.method() === 'GET' && url.pathname === `/rest/v1/${name}` && url.searchParams.has('order')) asked.push(`${url.searchParams.get('order')} ${url.searchParams.get('offset')}`); });
    await page.goto('/admin/coaches');
    await expect.poll(() => asked).toEqual(expect.arrayContaining([`${column}.desc,id.asc 0`, `${column}.desc,id.asc 1000`]));
  });
}
