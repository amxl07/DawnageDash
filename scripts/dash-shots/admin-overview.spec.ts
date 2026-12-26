/** The admin's Overview: its numbers, viewing a coach from it, and what fails or has not arrived. */
import { expect, test, type Page } from '@playwright/test';
import { fakeSupabase } from './fake-supabase';
import { COACH_ID, FINISHED, NOT_CURRENT, NOW, authSession, type Row } from './fixtures';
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
  await expect(table(page).getByRole('columnheader')).toHaveText(['Coach', 'Clients', 'Current', 'Share of all clients', 'Retention', 'View']);
  const riya = table(page).getByRole('row').filter({ hasText: 'Riya Menon' });
  await expect(riya.getByRole('cell')).toHaveText(['8', '8', '57%', '100%', 'View as coach']);
  await expect(tile(page, 'Compliance')).toContainText('Current clients, last 30 days');
  await expect(card(page, 'Compliance and workout rate by coach')).toContainText('Compliance is of current clients over 30 days, workout rate over 60. Select a bar to view as that coach.');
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

test('clients who aren’t current don’t pull compliance down', async ({ page }) => {
  tables.users = [...tables.users, ...NOT_CURRENT];
  await page.goto(PATH);
  for (const [label, number] of NUMBERS) await expect(value(page, label)).toHaveText(label === 'Clients' ? '16' : number);
  await expect(table(page).getByRole('row').filter({ hasText: 'Riya Menon' }).getByRole('cell')).toHaveText(['10', '8', '63%', '100%', 'View as coach']);
});

test('a coach without current clients is at the end of the rates, with “–”', async ({ page }) => {
  tables.users = [...tables.users, { id: 'new', role: 'coach', coach_id: null, full_name: 'Omar Sheikh', email: 'omar.sheikh@example.invalid', created_at: '2026-12-01T09:00:00Z' }, { ...NOT_CURRENT[0], coach_id: 'new' }];
  await page.goto(PATH);
  await expect(card(page, 'Compliance and workout rate by coach').getByRole('img', { name: /^Compliance and workout rate/ })).toHaveAccessibleName(/Omar Sheikh\. Compliance: –, Workout rate: –$/);
  await expect(value(page, 'Compliance')).toHaveText('71%Fair');
  await expect(table(page).getByRole('row').filter({ hasText: 'Omar Sheikh' }).getByRole('cell')).toHaveText(['1', '0', '7%', '–', 'View as coach']);
});

test('workouts that can’t be read: compliance and who is current are “–”, the rest stands, and Retry brings them', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/workout_logs/);
  await page.goto(PATH);
  await expect(value(page, 'Compliance')).toContainText('–');
  await expect(value(page, 'Compliance')).not.toContainText(/\d/);
  await expect(tile(page, 'Compliance').getByRole('button', { name: 'Retry compliance' })).toBeVisible();
  for (const [label, number] of NUMBERS) if (label !== 'Compliance') await expect(value(page, label)).toHaveText(number);
  const riya = table(page).getByRole('row').filter({ hasText: 'Riya Menon' });
  await expect(riya.getByRole('cell')).toHaveText(['8', '–', '57%', '100%', 'View as coach']);
  await expect(card(page, 'Coach workload').getByRole('alert')).toContainText(/Couldn't load current clients/);
  await mend();
  await card(page, 'Coach workload').getByRole('button', { name: 'Retry' }).click();
  await expect(riya.getByRole('cell')).toHaveText(['8', '8', '57%', '100%', 'View as coach']);
  await expectNumbers(page);
});

test('while who is current is still being read, the column says so and shows no number', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => url.pathname.endsWith('/workout_logs'), async (route) => { await held; await route.fallback(); });
  await page.goto(PATH);
  const cells = table(page).getByRole('row').filter({ hasText: 'Riya Menon' }).getByRole('cell');
  await expect(cells.nth(1).getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(cells.nth(3)).toHaveText('100%');
  release();
  await expect(cells.nth(1)).toHaveText('8');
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

/** Someone signs up while the page is open, with a coach who is new too. */
const signUp = () => {
  tables.users = [...tables.users, { id: 'new', role: 'coach', coach_id: null, full_name: 'Omar Sheikh', email: 'omar.sheikh@example.invalid' },
    { ...NOT_CURRENT[1], id: 'just-now', coach_id: 'new', full_name: 'Nila Das', email: 'nila.das@example.invalid' }];
};

test('who signed up since is there when the admin comes back to the page', async ({ page }) => {
  await page.goto(PATH);
  await expect(value(page, 'Clients')).toHaveText('14');
  signUp();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Templates' }).click();
  await expect(main(page).getByRole('heading', { level: 1, name: 'Templates' })).toBeVisible();
  await nav.getByRole('link', { name: 'Overview', exact: true }).click();
  await expect(value(page, 'Clients')).toHaveText('15');
  await expect(value(page, 'Coaches')).toHaveText('4');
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
  // Who is current is only known with the history.
  await expect(riya.getByRole('cell')).toHaveText(['8', '–', '57%', '–', 'View as coach']);
  await expect(card(page, 'Coach workload').getByRole('alert')).toContainText('Couldn\'t load retention and current clients');
  await mend();
  await card(page, 'Coach workload').getByRole('button', { name: 'Retry' }).click();
  await expect(riya.getByRole('cell')).toHaveText(['8', '8', '57%', '100%', 'View as coach']);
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
  // The four facts are two rows of two.
  const facts = card(page, 'Coach workload').getByRole('listitem').first().locator('dl > div');
  await expect(facts).toHaveText(['Clients8', 'Current8', 'Share of all57%', 'Retention100%']);
  const at = await Promise.all((await facts.all()).map(async (fact) => { const box = (await fact.boundingBox())!; return [Math.round(box.x), Math.round(box.y)]; }));
  expect([at[0][1] === at[1][1], at[2][1] === at[3][1], at[0][0] === at[2][0], at[1][0] === at[3][0], at[2][1] > at[0][1]]).toEqual([true, true, true, true, true]);
  await expect(card(page, 'Compliance and workout rate by coach').locator('.recharts-bar-rectangle').first()).toBeVisible();
  const overflow = await page.evaluate(() => Math.max(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth,
  ));
  expect(overflow).toBe(0);
});

test('a phone: the Retry of the coach workload is 44px high', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await failing(page, /\/rest\/v1\/workout_logs/);
  await page.goto(PATH);
  const retry = card(page, 'Coach workload').getByRole('button', { name: 'Retry' });
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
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

test('only the last 60 days of weekly check-ins are read, and nothing of what they say; measurements and photos aren’t', async ({ page }) => {
  const asked: URL[] = [];
  page.on('request', (r) => { if (r.method() === 'GET') asked.push(new URL(r.url())); });
  await page.goto(PATH);
  await expectNumbers(page);
  await page.waitForLoadState('networkidle');
  const of = (name: string) => asked.filter((url) => url.pathname === `/rest/v1/${name}`);
  expect(of('weekly_check_ins').length).toBeGreaterThan(0);
  for (const { searchParams } of of('weekly_check_ins')) {
    // The start of 20 October in India.
    expect(searchParams.get('created_at')).toBe('gte.2026-10-19T18:30:00.000Z');
    expect(searchParams.get('select')).toBe('id,user_id,created_at');
  }
  expect([...of('body_measurements'), ...of('weekly_progress_photos')]).toEqual([]);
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
