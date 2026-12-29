/** The admin's Coaches page: the writes that give people rights, its numbers, sorting, and what fails or has not arrived. */
import { expect, test, type Page, type Route } from '@playwright/test';
import { EMPTY_CLIENT } from '../fixtures/roster';
import { fakeSupabase, type FakeWrite } from './fake-supabase';
import { ADMIN_ID, COACH_ID, FINISHED, NOT_CURRENT, NOW, OTHER_COACH_IDS, authSession, type Row } from './fixtures';
import { pageErrors } from './page-errors';

const PATH = '/admin/coaches';
let errors: string[];
let writes: FakeWrite[];
let tables: Record<string, Row[]>;

test.beforeEach(async ({ page }) => {
  errors = await pageErrors(page);
  await page.clock.setFixedTime(NOW);
  // The table needs 1440; narrower screens have cards.
  await page.setViewportSize({ width: 1440, height: 900 });
  const fake = await fakeSupabase(page, 'admin');
  writes = fake.writes;
  tables = fake.tables;
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
});
test.afterEach(() => { expect(errors).toEqual([]); });

const main = (page: Page) => page.getByRole('main');
const table = (page: Page) => main(page).getByRole('table', { name: 'Coaches' });
const row = (page: Page, name: string) => table(page).getByRole('row').filter({ hasText: name });
const value = (page: Page, label: string) => main(page).getByRole('group', { name: label, exact: true }).getByTestId('tile-value');
const names = (page: Page) => table(page).locator('tbody th span.block.font-semibold').first();
const order = (page: Page) => table(page).locator('tbody th span.block.font-semibold').allTextContents();

/** Refuses the reads whose address matches, until the returned call. */
async function failing(page: Page, pattern: RegExp) {
  const match = (url: URL) => url.hostname === 'preview.invalid' && pattern.test(url.pathname + url.search);
  const answer = (route: Route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.abort('failed'));
  await page.route(match, answer);
  return () => page.unroute(match, answer);
}

const addRequest = () => {
  tables.users = [...tables.users, { id: 'asks', role: 'client', coach_id: null, full_name: 'Nisha Pillai', email: 'nisha.pillai@example.invalid', profile_data: { requested_role: 'coach', goal: 'Coach others' } }];
};

const NUMBERS: [string, string][] = [
  ['Coaches', '3'], ['Clients', '14'], ['Compliance', '72%Fair'], ['Retention', '100%Good'],
  ['Needs attention', '4'], ['Workout rate', '100%Good'], ['Satisfaction', '90%Good'], ['Packages ending', '3'],
];
const expectNumbers = async (page: Page) => { for (const [label, number] of NUMBERS) await expect(value(page, label)).toHaveText(number); };

test('under Clients: how many wait for a coach and how many completed, without a part that is 0', async ({ page }) => {
  const clients = main(page).getByRole('group', { name: 'Clients', exact: true });
  await page.goto(PATH);
  await expect(clients.getByTestId('tile-value')).toHaveText('14');
  await expect(clients).not.toContainText(/waiting|completed/);
  tables.users = [...tables.users, ...FINISHED];
  await page.reload();
  await expect(clients).toContainText('3 completed');
  await expect(clients).not.toContainText('waiting');
  addRequest();
  await page.reload();
  await expect(clients).toContainText('1 waiting · 3 completed');
});

test('the numbers, the charts’ words and each coach’s row', async ({ page }) => {
  await page.goto(PATH);
  await expect(main(page).getByRole('heading', { level: 1, name: 'Coaches' })).toBeVisible();
  await expect(main(page)).toContainText('3 coaches · 14 clients');
  await expectNumbers(page);
  await expect(main(page).getByRole('img', { name: /^Compliance and retention by coach/ })).toHaveAccessibleName(/Meera Joshi\. Compliance: 79%, Retention: 100%/);
  await expect(main(page).getByRole('region', { name: 'Attention levels' }).getByRole('listitem')).toHaveText(['Low (good) 2 · 67%', 'Medium 1 · 33%']);
  const riya = row(page, 'Riya Menon');
  await expect(riya).toContainText('Can edit shared templates');
  await expect(riya).toContainText('8 of 8 ever assigned');
  await expect(riya).toContainText('3 clients');
  await expect(riya).toContainText('MediumScore 25, lower is better');
  await expect(row(page, 'Dev Patel')).toContainText('Own templates only');
  await expect(main(page).getByRole('heading', { name: /Coach requests/ })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('approving a request makes them a coach and drops only the request', async ({ page }) => {
  addRequest();
  await page.goto(PATH);
  const requests = main(page).getByRole('region', { name: 'Coach requests (1)' });
  await expect(requests).toContainText('Waiting for approval');
  await expect(requests).toContainText('nisha.pillai@example.invalid');
  await requests.getByRole('button', { name: 'Make coach' }).click();
  await expect.poll(() => writes).toEqual([{ table: 'users', method: 'PATCH', body: { role: 'coach', profile_data: { goal: 'Coach others' } } }]);
  expect(tables.users.filter((u) => u.role === 'coach')).toHaveLength(4);
  expect(tables.users.find((u) => u.id === 'asks')!.role).toBe('coach');
  await expect(requests).toHaveCount(0);
  await expect(row(page, 'Nisha Pillai')).toBeVisible();
});

test('the shared-template permission is switched for that coach only, and back', async ({ page }) => {
  await page.goto(PATH);
  await row(page, 'Riya Menon').getByRole('button', { name: 'Stop shared editing for Riya Menon' }).click();
  await expect.poll(() => writes).toEqual([{ table: 'users', method: 'PATCH', body: { can_edit_global_templates: false } }]);
  expect(tables.users.filter((u) => u.role === 'coach' && u.can_edit_global_templates)).toHaveLength(0);
  await expect(row(page, 'Riya Menon')).toContainText('Own templates only');
  await row(page, 'Dev Patel').getByRole('button', { name: 'Allow shared editing for Dev Patel' }).click();
  await expect(row(page, 'Dev Patel')).toContainText('Can edit shared templates');
  expect(writes[1]).toEqual({ table: 'users', method: 'PATCH', body: { can_edit_global_templates: true } });
  expect(tables.users.filter((u) => u.role === 'coach' && u.can_edit_global_templates).map((u) => u.full_name)).toEqual(['Dev Patel']);
  await expect(page).toHaveURL(new RegExp(`${PATH}$`));
});

for (const [how, open] of [
  ['the button, by keyboard', (page: Page) => row(page, 'Riya Menon').getByRole('button', { name: 'View as coach Riya Menon' }).press('Enter')],
  ['the row', (page: Page) => row(page, 'Riya Menon').getByRole('cell').first().click()],
] as const) {
  test(`view as coach from ${how}`, async ({ page }) => {
    await page.goto(PATH);
    await open(page);
    await expect(page).toHaveURL(/\/coach\/today$/);
    expect(await page.evaluate(() => sessionStorage.getItem('dawnage_viewed_coach_id'))).toBe(COACH_ID);
    expect(writes).toEqual([]);
  });
}

/** Signed up 200 days ago, and nobody has coached them yet: only the day they are taken on makes them a current client. */
const LATE_CLAIM: Row = { ...EMPTY_CLIENT, id: 'late-claim', coach_id: null, full_name: 'Farhan Qadri', email: 'farhan.qadri@example.invalid', created_at: '2026-06-02T09:00:00+05:30' };

test('a claim is known on the admin pages at once', async ({ page }) => {
  tables.users = [...tables.users, LATE_CLAIM];
  const asked: string[] = [];
  page.on('request', (r) => { if (r.method() === 'GET' && r.url().includes('/rest/v1/coach_client_history')) asked.push(r.url()); });
  await page.goto(PATH);
  await expect(row(page, 'Riya Menon').getByRole('cell').first()).toContainText('8 current');
  await row(page, 'Riya Menon').getByRole('button', { name: 'View as coach Riya Menon' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Clients/ }).click();
  await main(page).getByRole('link', { name: /^Claim clients/ }).click();
  await main(page).getByRole('button', { name: 'Claim Farhan Qadri' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm & Claim' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes.map((w) => w.table)).toEqual(['users', 'coach_client_history']);
  // The coach's own pages read the rows of one coach; the admin's read them all.
  const ofEveryone = () => asked.filter((url) => !url.includes('coach_id=eq.')).length;
  const before = ofEveryone();
  await page.getByRole('button', { name: 'Back to admin' }).click();
  await expect(page).toHaveURL(new RegExp(`${PATH}$`));
  await expect(row(page, 'Riya Menon').getByRole('cell').first()).toContainText('9 current');
  await expect.poll(() => ofEveryone() - before).toBe(1);
});

test('sorting from the headers, and search', async ({ page }) => {
  await page.goto(PATH);
  await expect(names(page)).toHaveText('Riya Menon');
  const head = (name: string) => table(page).getByRole('columnheader', { name });
  await expect(head('Clients')).toHaveAttribute('aria-sort', 'descending');
  await head('Coach').getByRole('button').click();
  await expect(head('Coach')).toHaveAttribute('aria-sort', 'descending');
  expect(await order(page)).toEqual(['Riya Menon', 'Meera Joshi', 'Dev Patel']);
  await head('Coach').getByRole('button').press('Enter');
  await expect(head('Coach')).toHaveAttribute('aria-sort', 'ascending');
  expect(await order(page)).toEqual(['Dev Patel', 'Meera Joshi', 'Riya Menon']);
  await table(page).getByRole('button', { name: 'Compliance' }).click();
  expect(await order(page)).toEqual(['Meera Joshi', 'Dev Patel', 'Riya Menon']);
  await table(page).getByRole('button', { name: 'Needs attention' }).click();
  expect((await order(page))[0]).toBe('Riya Menon');
  await head('Coach').getByRole('button').click();   // another order first, so that Score has something to change
  expect(await order(page)).toEqual(['Riya Menon', 'Meera Joshi', 'Dev Patel']);
  await table(page).getByRole('button', { name: 'Score', exact: true }).click();
  expect(await order(page)).toEqual(['Riya Menon', 'Dev Patel', 'Meera Joshi']);
  // The other way round: the order the coaches were read in is the one above, so only this shows that the column sorts.
  await table(page).getByRole('button', { name: 'Score', exact: true }).click();
  expect(await order(page)).toEqual(['Meera Joshi', 'Dev Patel', 'Riya Menon']);
  await expect(table(page).getByRole('button', { name: 'Attention', exact: true })).toHaveCount(0);
  await main(page).getByRole('searchbox', { name: 'Search coaches by name or email' }).fill('dev.patel@');
  expect(await order(page)).toEqual(['Dev Patel']);
  await main(page).getByRole('searchbox').fill('nobody');
  await expect(main(page)).toContainText('No coaches match "nobody"');
});

test('a coach without clients or history has “–”, not 0', async ({ page }) => {
  tables.users = [...tables.users, { id: 'new', role: 'coach', coach_id: null, full_name: 'Omar Sheikh', email: 'omar.sheikh@example.invalid' }];
  await page.goto(PATH);
  const cells = row(page, 'Omar Sheikh').getByRole('cell');
  await expect(cells.nth(1)).toHaveText('–');
  await expect(cells.nth(2)).toHaveText('–No history yet');
  await expect(cells.nth(3)).toHaveText('–');
  await expect(value(page, 'Compliance')).toHaveText('72%Fair');
});

const addNotCurrent = () => { tables.users = [...tables.users, ...NOT_CURRENT]; };
const LINE = 'Compliance and attention are about current clients: in a program now, new to their coach, or heard from in the last 14 days.';

test('clients who aren’t current change nothing but the number of clients', async ({ page }) => {
  addNotCurrent();
  await page.goto(PATH);
  for (const [label, number] of NUMBERS) await expect(value(page, label)).toHaveText(label === 'Clients' ? '16' : number);
  await expect(row(page, 'Riya Menon').getByRole('cell').first()).toHaveText(/^108 current/);
  await expect(row(page, 'Riya Menon')).toContainText('3 clients');
  await expect(row(page, 'Dev Patel').getByRole('cell').first()).toHaveText(/^33 current/);
  await expect(main(page).getByRole('group', { name: 'Compliance', exact: true })).toContainText('Average by coach, current clients, last 30 days');
  await expect(main(page).getByRole('group', { name: 'Needs attention', exact: true })).toContainText('Current clients with high attention');
  await expect(main(page)).toContainText(LINE);
  await expect(main(page)).toContainText('Compliance is of current clients, over 30 days. Retention is the clients kept of those ever assigned.');
  await expect(main(page)).toContainText('Coaches with current clients, by their average');
});

test('the admin’s number is the coach’s own', async ({ page }) => {
  addNotCurrent();
  await page.goto(PATH);
  const said = row(page, 'Riya Menon').getByRole('cell').nth(5);
  await expect(said).toHaveText(/^\d+ clients?/);
  const number = parseInt((await said.textContent())!, 10);
  await row(page, 'Riya Menon').getByRole('button', { name: 'View as coach Riya Menon' }).click();
  await expect(page).toHaveURL(/\/coach\/today$/);
  await expect(main(page).getByRole('link', { name: /^Needs attention/ })).toHaveText(new RegExp(`^Needs attention${number}\\D`));
});

/** Imran Sheikh, who had finished, trains again: from now on he is current, and needs attention. */
const imranTrains = () => { tables.workout_logs = [...tables.workout_logs, { ...tables.workout_logs[0], id: 'again', user_id: NOT_CURRENT[0].id, date: '2026-12-19' }]; };

/** The tables read from now on. */
const readsOf = (page: Page) => {
  const read = new Set<string>();
  page.on('request', (request) => {
    const table = new URL(request.url()).pathname.match(/\/rest\/v1\/(?:rpc\/)?(\w+)$/)?.[1];
    if (table && (request.method() === 'GET' || table === 'recent_meals')) read.add(table);
  });
  return read;
};

test('what came in since is there on the way back from the coach’s Today, and both say the same', async ({ page }) => {
  addNotCurrent();
  await page.goto(PATH);
  const said = row(page, 'Riya Menon').getByRole('cell').nth(5);
  await expect(said).toHaveText(/^3 clients/);
  imranTrains();
  await row(page, 'Riya Menon').getByRole('button', { name: 'View as coach Riya Menon' }).click();
  await expect(main(page).getByRole('link', { name: /^Needs attention/ })).toHaveText(/^Needs attention4\D/);
  await page.goBack();
  await expect(said).toHaveText(/^4 clients/);
});

test('coming back to the tab reads everything the numbers rest on again, at most once a minute', async ({ page }) => {
  addNotCurrent();
  await page.goto(PATH);
  const said = row(page, 'Riya Menon').getByRole('cell').nth(5);
  await expect(said).toHaveText(/^3 clients/);
  await page.waitForLoadState('networkidle');
  imranTrains();
  tables.users = [...tables.users, { id: 'new', role: 'coach', coach_id: null, full_name: 'Omar Sheikh', email: 'omar.sheikh@example.invalid' }];
  const read = readsOf(page);
  const comeBack = () => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await comeBack();
  await page.waitForTimeout(300);
  expect([...read]).toEqual([]);
  await page.clock.setFixedTime(new Date(NOW.getTime() + 2 * 60_000));
  await comeBack();
  await expect(said).toHaveText(/^4 clients/);
  await expect(value(page, 'Coaches')).toHaveText('4');
  await expect.poll(() => [...read].sort()).toEqual(['body_measurements', 'coach_certificates', 'coach_client_history', 'coach_profiles', 'daily_check_ins', 'recent_meals', 'run_logs', 'users', 'weekly_check_ins', 'weekly_progress_photos', 'workout_logs']);
});

test('past midnight everything the attention rests on is read again, not only who is current', async ({ page }) => {
  await page.goto(PATH);
  await expect(row(page, 'Riya Menon').getByRole('cell').nth(5)).toHaveText(/^\d+ clients/);
  await page.waitForLoadState('networkidle');
  const read = readsOf(page);
  await page.clock.setFixedTime(new Date('2026-12-19T20:00:00Z'));   // 20 December, 1:30 in India
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => [...read].sort()).toEqual(['body_measurements', 'daily_check_ins', 'recent_meals', 'run_logs', 'weekly_check_ins', 'weekly_progress_photos', 'workout_logs']);
});

test('a coach without current clients', async ({ page }) => {
  tables.users = [...tables.users, { id: 'new', role: 'coach', coach_id: null, full_name: 'Omar Sheikh', email: 'omar.sheikh@example.invalid' }, { ...NOT_CURRENT[0], coach_id: 'new' }];
  await page.goto(PATH);
  const cells = row(page, 'Omar Sheikh').getByRole('cell');
  await expect(cells.first()).toHaveText('10 currentElite 1');
  await expect(cells.nth(1)).toHaveText('–No current clients');
  await expect(cells.nth(5)).toHaveText('–No current clients');
  await expect(row(page, 'Omar Sheikh')).not.toContainText(/0%|All good|Low/);
  for (const [label, number] of NUMBERS) {
    if (label !== 'Coaches' && label !== 'Clients' && label !== 'Retention') await expect(value(page, label)).toHaveText(number);
  }
  await expect(main(page).getByRole('region', { name: 'Attention levels' }).getByRole('listitem')).toHaveText(['Low (good) 2 · 67%', 'Medium 1 · 33%']);
  await expect(main(page).getByRole('img', { name: /^Compliance and retention by coach/ })).toHaveAccessibleName(/Omar Sheikh\. Compliance: –, Retention: –$/);
  // From high to low those without a number are last, whatever the order they were read in.
  for (const column of ['Compliance', 'Score']) {
    await table(page).getByRole('button', { name: column, exact: true }).click();
    expect((await order(page)).at(-1), column).toBe('Omar Sheikh');
  }
});

test('nobody has a current client: “–” with the reason, not 0', async ({ page }) => {
  tables.users = [...tables.users.filter((u) => u.role !== 'client'), ...NOT_CURRENT];
  await page.goto(PATH);
  await expect(value(page, 'Compliance')).toHaveText('–');
  await expect(main(page).getByRole('group', { name: 'Compliance', exact: true })).toContainText('No current clients');
  await expect(value(page, 'Needs attention')).toHaveText('0');
  await expect(main(page).getByRole('region', { name: 'Attention levels' })).toContainText('No current clients');
});

test('workouts that can’t be read: nobody is called finished, compliance and attention are “–”, the rest stands, and Retry brings them', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/workout_logs/);
  await page.goto(PATH);
  for (const label of ['Compliance', 'Needs attention']) {
    await expect(value(page, label)).toContainText('–');
    await expect(value(page, label)).not.toContainText(/\d/);
    await expect(value(page, label).getByRole('button', { name: /^Retry/ })).toBeVisible();
  }
  for (const [label, number] of NUMBERS) if (['Retention', 'Satisfaction', 'Workout rate'].includes(label)) await expect(value(page, label)).toHaveText(number);
  const cells = row(page, 'Riya Menon').getByRole('cell');
  await expect(cells.first()).toHaveText(/^8Elite/);
  await expect(cells.nth(1)).toHaveText('–');
  await expect(cells.nth(5)).toHaveText('–');
  await expect(main(page)).not.toContainText(/\d current|No current clients/);
  await expect(main(page)).toContainText('Couldn\'t load some of the coaches’ numbers');
  await mend();
  await main(page).getByRole('button', { name: 'Retry the coaches’ numbers' }).click();
  await expectNumbers(page);
  await expect(cells.first()).toHaveText(/^88 current/);
  await expect(main(page)).not.toContainText('Couldn\'t load');
});

test('no history at all: retention is “–” with the reason', async ({ page }) => {
  tables.coach_client_history = [];
  await page.goto(PATH);
  await expect(value(page, 'Retention')).toHaveText('–');
  await expect(main(page).getByRole('group', { name: 'Retention' })).toContainText('No history yet');
  await expect(main(page).getByRole('img', { name: /^Compliance and retention/ })).toHaveAccessibleName(/Compliance: 79%, Retention: –/);
});

test('no feedback yet: satisfaction is “–” with the reason', async ({ page }) => {
  tables.weekly_check_ins = [];
  await page.goto(PATH);
  await expect(value(page, 'Satisfaction')).toHaveText('–');
  await expect(main(page).getByRole('group', { name: 'Satisfaction' })).toContainText('No feedback yet');
});

test('check-ins that can’t be read are not 0, and come back with Retry', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/daily_check_ins/);
  await page.goto(PATH);
  for (const label of ['Compliance', 'Needs attention', 'Workout rate']) {
    await expect(value(page, label)).toContainText('–');
    await expect(value(page, label)).not.toContainText(/\d/);
  }
  await expect(value(page, 'Retention')).toHaveText('100%Good');
  await expect(main(page)).toContainText('Couldn\'t load the coaches’ rates');
  await expect(main(page)).toContainText('Couldn\'t load some of the coaches’ numbers');
  await expect(row(page, 'Riya Menon').getByRole('cell').nth(1)).toHaveText('–');
  await expect(row(page, 'Riya Menon').getByRole('cell').nth(5)).toHaveText('–');
  await mend();
  await main(page).getByRole('button', { name: 'Retry compliance' }).click();
  await expectNumbers(page);
  await expect(row(page, 'Riya Menon')).toContainText('3 clients');
  await expect(main(page).getByRole('img', { name: /^Compliance and retention/ })).toBeVisible();
  await expect(main(page)).not.toContainText('Couldn\'t load');
});

test('a phone: the Retry for the coaches’ numbers says what it reloads, and is 44px high', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const mend = await failing(page, /\/rest\/v1\/weekly_check_ins/);
  await page.goto(PATH);
  const retry = main(page).getByRole('button', { name: 'Retry the coaches’ numbers' });
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await mend();
  await retry.click();
  await expectNumbers(page);
});

test('history that alone can’t be read: retention is “–”, the rest stands, and Retry brings it', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/coach_client_history/);
  await page.goto(PATH);
  await expect(value(page, 'Retention')).toContainText('–');
  await expect(value(page, 'Retention')).not.toContainText(/\d/);
  // Who is current is only known with the history.
  await expect(value(page, 'Compliance')).toContainText('–');
  await expect(value(page, 'Compliance')).not.toContainText(/\d/);
  await expect(value(page, 'Satisfaction')).toHaveText('90%Good');
  await expect(row(page, 'Riya Menon').getByRole('cell').nth(2)).toHaveText('–');
  await mend();
  await main(page).getByRole('button', { name: /^Retry/ }).first().click();
  await expectNumbers(page);
  await expect(main(page)).not.toContainText('Couldn\'t load');
});

test('weekly reviews that alone can’t be read: satisfaction is “–”, the rest stands, and Retry brings it', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/weekly_check_ins/);
  await page.goto(PATH);
  await expect(value(page, 'Satisfaction')).toContainText('–');
  await expect(value(page, 'Satisfaction')).not.toContainText(/\d/);
  await expect(value(page, 'Retention')).toHaveText('100%Good');
  // Who is current is only known with the weekly check-ins.
  await expect(value(page, 'Compliance')).toContainText('–');
  await expect(value(page, 'Compliance')).not.toContainText(/\d/);
  await mend();
  await main(page).getByRole('button', { name: 'Retry the coaches’ numbers' }).click();
  await expectNumbers(page);
  await expect(main(page)).not.toContainText('Couldn\'t load');
});

test('coaches that can’t be read are not “no coaches”, and come back with Retry', async ({ page }) => {
  const mend = await failing(page, /\/rest\/v1\/users\?.*role=eq\.coach/);
  await page.goto(PATH);
  await expect(value(page, 'Coaches')).toContainText('–');
  await expect(main(page)).toContainText('Couldn\'t load the coaches');
  await expect(table(page)).toHaveCount(0);
  await expect(main(page)).not.toContainText(/No coaches|0 coaches/);
  await mend();
  await main(page).getByRole('button', { name: 'Retry coaches' }).click();
  await expectNumbers(page);
  await expect(table(page).getByRole('row')).toHaveCount(4);
});

test('reads waiting for a connection show no numbers', async ({ page }) => {
  await page.goto('/coach/templates');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Coaches' })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByRole('navigation').getByRole('link', { name: 'Coaches' }).click();
  await expect(main(page).getByRole('heading', { level: 1, name: 'Coaches' })).toBeVisible();
  await expect(main(page).getByRole('status', { name: 'Loading the coaches', exact: true })).toBeVisible();
  for (const label of ['Coaches', 'Compliance', 'Needs attention']) await expect(value(page, label)).not.toContainText(/\d/);
  await expect(main(page)).not.toContainText(/No coaches|0 coaches/);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expectNumbers(page);
});

test('the table fits its box at 1440, so no action is off screen', async ({ page }) => {
  await page.goto(PATH);
  await expect(row(page, 'Riya Menon')).toContainText('3 clients');
  expect(await table(page).evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBe(0);
});

test('a phone: cards, 44px buttons, sorting from a list, nothing scrolls sideways', async ({ page }) => {
  addRequest();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PATH);
  await expect(main(page).getByRole('article', { name: 'Riya Menon' })).toContainText('8 of 8 ever assigned');
  await expect(table(page)).toHaveCount(0);
  await expect(main(page).getByRole('combobox', { name: 'Sort by' }).locator('option')).toContainText(['Needs attention', 'Score']);
  await main(page).getByRole('combobox', { name: 'Sort by' }).selectOption('name');
  await expect(main(page).getByRole('article').first()).toHaveAttribute('aria-label', 'Riya Menon');
  await main(page).getByRole('button', { name: 'Descending order. Turn it round' }).click();
  await expect(main(page).getByRole('article').first()).toHaveAttribute('aria-label', 'Dev Patel');
  for (const name of ['Make coach', 'View as coach Riya Menon', 'Stop shared editing for Riya Menon']) {
    expect((await main(page).getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const overflow = await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth);
  expect(overflow).toBe(0);
  await main(page).getByRole('article', { name: 'Riya Menon' }).getByRole('button', { name: 'View as coach Riya Menon' }).click();
  await expect(page).toHaveURL(/\/coach\/today$/);
});

test('who has a profile, and whose certificates wait for a check', async ({ page }) => {
  await page.goto(PATH);
  await expect(row(page, 'Riya Menon')).toContainText('Photo · about · 3 certificates');
  await expect(row(page, 'Riya Menon')).toContainText('1 to check');
  await expect(row(page, 'Dev Patel')).toContainText('No photo · about · 1 certificate');
  await expect(row(page, 'Dev Patel')).toContainText('1 to check');
  await expect(row(page, 'Meera Joshi')).toContainText('No profile yet');
  await expect(row(page, 'Meera Joshi')).not.toContainText('to check');
  await row(page, 'Dev Patel').getByRole('link', { name: 'Profile of Dev Patel' }).click();
  await expect(page).toHaveURL(new RegExp(`${PATH}/${OTHER_COACH_IDS[0]}/profile$`));
  expect(await page.evaluate(() => sessionStorage.getItem('dawnage_viewed_coach_id'))).toBeNull();   // not "View as coach"
  // Checked there, it no longer waits here.
  await main(page).getByRole('region', { name: 'Certifications' }).getByRole('button', { name: /^Running coach, level 2/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as checked' }).click();
  await expect(page.getByRole('dialog')).toContainText('Checked on 19 Dec 2026');
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Coaches' }).click();
  await expect(row(page, 'Dev Patel')).toContainText('1 certificate');
  await expect(row(page, 'Dev Patel')).not.toContainText('to check');
});

test('a coach without a name, but with a profile, isn’t called one without', async ({ page }) => {
  tables.users = tables.users.map((user) => (user.id === OTHER_COACH_IDS[0] ? { ...user, full_name: null } : user));
  await page.goto(PATH);
  await expect(row(page, 'dev.patel@')).toContainText('No photo · about · 1 certificate');
});

for (const read of ['coach_profiles', 'coach_certificates']) {
  test(`${read} that can’t be read, or aren’t there yet: “–” under each coach, and the rest of the page as it is`, async ({ page }) => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    await page.route(new RegExp(`/rest/v1/${read}`), async (route) => { await held; await route.abort('failed'); });
    await page.goto(PATH);
    await expectNumbers(page);   // they don't wait for it
    const under = row(page, 'Riya Menon').getByTestId('coach-profile');
    await expect(under.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(main(page)).not.toContainText(/No profile yet|to check/);
    answer();
    await expect(under).toHaveText('–');
    await expect(main(page)).not.toContainText(/No profile yet|to check|Couldn't load/);
    await expectNumbers(page);
    await expect(row(page, 'Riya Menon').getByRole('link', { name: 'Profile of Riya Menon' })).toBeVisible();
  });
}

for (const width of [390, 320]) {
  test(`a card at ${width}: the profile’s line, the chip and a button of 44 px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(PATH);
    const card = main(page).getByRole('article', { name: 'Riya Menon' });
    await expect(card).toContainText('Photo · about · 3 certificates');
    await expect(card).toContainText('1 to check');
    expect((await card.getByRole('link', { name: 'Profile of Riya Menon' }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth)).toBe(0);
    await card.getByRole('link', { name: 'Profile of Riya Menon' }).click();
    await expect(page).toHaveURL(new RegExp(`${COACH_ID}/profile$`));
  });
}

test('an alert about a certificate, pressed on this page, brings what waits', async ({ page }) => {
  const alert = { id: '00000000-0000-4000-0027-000000000001', user_id: ADMIN_ID, kind: 'certificate', title: 'Meera Joshi added a certificate', body: '', data: { url: `${PATH}/${OTHER_COACH_IDS[1]}/profile`, coach_id: OTHER_COACH_IDS[1] }, created_at: NOW.toISOString(), read_at: null };
  tables.notifications = [alert];
  await page.goto(PATH);
  await expect(row(page, 'Meera Joshi')).toContainText('No profile yet');
  tables.coach_certificates = [...tables.coach_certificates, { ...tables.coach_certificates.at(-1)!, id: '00000000-0000-4000-0026-000000000060', coach_id: OTHER_COACH_IDS[1] }];
  await page.getByTestId('button-notifications').click();
  await page.getByRole('button', { name: /Meera Joshi added a certificate/ }).click();
  await expect(page).toHaveURL(new RegExp(`${OTHER_COACH_IDS[1]}/profile$`));
  await page.goBack();
  await expect(row(page, 'Meera Joshi')).toContainText('No photo · 1 certificate');
  await expect(row(page, 'Meera Joshi')).toContainText('1 to check');
});
