/** The dashboard reports its own problems, and an admin reads them on the page "Problems". */
import { expect, test, type Page } from '@playwright/test';
import { fakeSupabase, type FakeFaults } from './fake-supabase';
import { ASHA_ID, NOW, PRIYA_ID, authSession, type Row } from './fixtures';

interface Signed { problems: Row[]; tables: Record<string, Row[]>; faults: FakeFaults }
async function signedIn(page: Page, role: 'coach' | 'admin' | 'client'): Promise<Signed> {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  const fake = await fakeSupabase(page, role);
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession(role));
  return fake;
}
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
/** Throws in a file of the site itself, outside of React, as a timer or a click does. Of a script without an address the browser tells no details. */
async function throwLater(page: Page, message: string) {
  await page.route('**/assets/broken.js?*', (route) => route.fulfill({ contentType: 'text/javascript', body: `throw new TypeError(${JSON.stringify(message)});` }));
  await page.addScriptTag({ url: `/assets/broken.js?${message.replace(/\W/g, '')}` });
}
/** Long enough for a report that would be wrong to arrive. */
const quiet = (page: Page) => page.evaluate(() => new Promise((done) => setTimeout(done, 400)));

test.describe('what is reported', () => {
  test('a page that can’t be drawn: once, with the page and without the client’s id, and Reload doesn’t wait for the report', async ({ page }) => {
    const { problems, tables, faults } = await signedIn(page, 'coach');
    faults.reportProblem = 'hang';
    tables.users = tables.users.map((u) => (u.id === PRIYA_ID ? { ...u, phone_number: 9198000 } : u));
    await page.goto(`/clients/${PRIYA_ID}/nutrition`);
    const notice = page.getByRole('main').getByRole('alert');
    await expect(notice).toContainText('Something went wrong');
    await expect.poll(() => problems.length).toBe(1);
    await expect(notice.getByRole('button', { name: 'Reload' })).toBeEnabled();
    await expect(notice).not.toContainText('being saved');
    await quiet(page);
    expect(problems).toHaveLength(1);
    const [told] = problems;
    expect(told).toMatchObject({ p_kind: 'page', p_page: '/clients/:id/nutrition', p_path: `/clients/${PRIYA_ID}/nutrition`, p_version: null });
    expect(told.p_message).toMatch(/^TypeError: /);
    expect(told.p_detail).toMatch(/\/assets\/[\w-]+\.js:\d+:\d+/);
    expect(`${told.p_message} ${told.p_detail}`).not.toContain(PRIYA_ID);
  });

  test('a problem while the whole dashboard is drawn for the first time', async ({ page }) => {
    const { problems } = await signedIn(page, 'coach');
    // The menu, header and bell come with the first file; one of them fails before anything is on the screen.
    await page.addInitScript(() => {
      const real = window.matchMedia;
      window.matchMedia = (query) => { if (query.includes('max-width')) throw new TypeError('no such screen'); return real.call(window, query); };
    });
    await page.goto('/coach/today');
    await expect(page.getByText('Something went wrong')).toBeVisible();
    await expect.poll(() => problems.map((p) => [p.p_kind, p.p_page, p.p_message])).toEqual([['page', '/coach/today', 'TypeError: no such screen']]);
  });

  test('an error and a rejected promise that nobody handled', async ({ page }) => {
    const { problems } = await signedIn(page, 'admin');
    await page.goto('/admin/clients');
    await expect(heading(page, 'Clients')).toBeVisible();
    await throwLater(page, 'nobody handled this');
    await page.evaluate(() => { void Promise.reject(new RangeError('nor this')); });
    await expect.poll(() => problems.map((p) => [p.p_kind, p.p_page, p.p_message])).toEqual([
      ['script', '/admin/clients', 'TypeError: nobody handled this'], ['script', '/admin/clients', 'RangeError: nor this']]);
  });

  test('a list that can’t be read because of a mistake in the code, where the page only says "Couldn’t load"', async ({ page }) => {
    const { problems } = await signedIn(page, 'coach');
    await page.route('**/rest/v1/coach_notes?*', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: [null], headers: { 'access-control-allow-origin': '*' } }) : route.fallback()));
    await page.goto('/coach/clients');
    await expect(page.getByRole('main').getByRole('alert')).toContainText("Couldn't load");
    await expect.poll(() => problems.map((p) => [p.p_kind, p.p_page])).toEqual([['script', '/coach/clients']]);
    expect(problems[0].p_message).toMatch(/^TypeError: /);
  });

  test('a save the database refuses, and the page still says so itself', async ({ page }) => {
    const { problems } = await signedIn(page, 'coach');
    await page.route('**/rest/v1/coach_notes*', (route) => (['GET', 'OPTIONS'].includes(route.request().method()) ? route.fallback()
      : route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' }, json: { code: '42501', details: null, hint: null, message: 'new row violates row-level security policy for table "coach_notes"' } })));
    await page.goto(`/clients/${ASHA_ID}/overview`);
    await page.getByRole('region', { name: /summary$/ }).getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('textbox', { name: 'Private note' }).fill('Call on Friday');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/couldn.t|wasn.t|not saved/i).first()).toBeVisible();
    await expect.poll(() => problems.length).toBe(1);
    expect(problems[0]).toMatchObject({ p_kind: 'refused', p_page: '/clients/:id/overview', p_message: '42501 new row violates row-level security policy for table "coach_notes"', p_detail: expect.stringMatching(/^(POST|PATCH) \/rest\/v1\/coach_notes \(403\)$/) });
    expect(JSON.stringify(problems)).not.toContain('Call on Friday');
  });
});

test.describe('what is not', () => {
  test('a lost connection', async ({ page }) => {
    const { problems } = await signedIn(page, 'admin');
    await page.route('**/rest/v1/daily_check_ins*', (route) => route.abort('failed'));
    await page.goto('/admin/clients');
    await expect(page.getByText(/Couldn.t load/).first()).toBeVisible();
    await throwLater(page, 'afterwards');
    await expect.poll(() => problems.map((p) => p.p_message)).toEqual(['TypeError: afterwards']);
  });

  for (const [who, path] of [['a client', '/check-ins'], ['somebody who isn’t signed in', '/login']] as const) {
    test(`anything of ${who}`, async ({ page }) => {
      const { problems } = await signedIn(page, 'client');
      if (path === '/login') await page.addInitScript(() => localStorage.clear());
      await page.goto(path);
      await expect(page.locator('#root')).not.toBeEmpty();
      await throwLater(page, 'nobody is told');
      await quiet(page);
      expect(problems).toEqual([]);
    });
  }
});

test('before migration 22 the dashboard works as before: it asks once and then no more', async ({ page }) => {
  const { problems, faults } = await signedIn(page, 'coach');
  faults.reportProblem = 'missing';
  await page.goto('/coach/today');
  await expect(heading(page, 'Good morning, Riya')).toBeVisible();
  await throwLater(page, 'one');
  await expect.poll(() => problems.length).toBe(1);
  await quiet(page);
  await throwLater(page, 'two');
  await quiet(page);
  expect(problems).toHaveLength(1);
  await expect(heading(page, 'Good morning, Riya')).toBeVisible();
  await expect(page.getByRole('region', { name: /notification/i }).getByRole('status')).toHaveCount(0);
});
