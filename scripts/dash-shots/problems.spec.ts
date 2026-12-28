/** The dashboard reports its own problems, and an admin reads them on the page "Problems". */
import { expect, test, type Page } from '@playwright/test';
import { fakeSupabase, type FakeFaults, type FakeWrite } from './fake-supabase';
import { ADMIN_ID, ASHA_ID, COACH_ID, NOW, PRIYA_ID, PROBLEMS, RUNNING_PLAN, authSession, type Row } from './fixtures';
import { pageErrors } from './page-errors';

interface Signed { writes: FakeWrite[]; problems: Row[]; tables: Record<string, Row[]>; faults: FakeFaults }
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
    expect(told).toMatchObject({ p_kind: 'page', p_page: '/clients/:id/nutrition', p_path: `/clients/${PRIYA_ID}/nutrition`, p_version: '0a1b2c3' });
    expect(told.p_message).toMatch(/^TypeError: /);
    expect(told.p_detail).toMatch(/\/assets\/[\w-]+\.js:\d+:\d+/);
    expect(`${told.p_message} ${told.p_detail}`).not.toContain(PRIYA_ID);
  });

  /** The menu, header and bell come with the first file; one of them fails before anything is on the screen. */
  const breakTheShell = (page: Page) => page.addInitScript(() => {
    const real = window.matchMedia;
    window.matchMedia = (query) => { if (query.includes('max-width')) throw new TypeError('no such screen'); return real.call(window, query); };
  });
  test('a problem while the whole dashboard is drawn for the first time', async ({ page }) => {
    const { problems } = await signedIn(page, 'coach');
    await breakTheShell(page);
    await page.goto('/coach/today');
    await expect(page.getByText('Something went wrong')).toBeVisible();
    await expect.poll(() => problems.map((p) => [p.p_kind, p.p_page, p.p_message])).toEqual([['page', '/coach/today', 'TypeError: no such screen']]);
  });
  // While it is drawn: nothing after it runs. Afterwards: the address has just changed from /login to /, and the message is for the new one.
  for (const when of ['while it is drawn', 'just after it, as the address changes'] as const) {
    test(`a dashboard that breaks right after signing in, ${when}`, async ({ page }) => {
      await page.clock.setFixedTime(NOW);
      const { problems } = await fakeSupabase(page, 'coach');
      await page.addInitScript((atOnce) => {
        const real = window.matchMedia;
        window.matchMedia = (query) => { if (query.includes('min-width') && (atOnce || location.pathname !== '/login')) throw new TypeError('no such screen'); return real.call(window, query); };
      }, when === 'while it is drawn');
      await page.goto('/login');
      await page.getByLabel('Email', { exact: true }).fill('riya@example.invalid');
      await page.getByLabel('Password', { exact: true }).fill('fictional');
      await page.getByRole('button', { name: /sign in/i }).click();
      await expect(page.getByRole('alert')).toContainText('Something went wrong');
      await expect(page.getByRole('button', { name: 'Reload' })).toBeEnabled();
      await expect.poll(() => problems.map((p) => [p.p_kind, p.p_message])).toEqual([['page', 'TypeError: no such screen']]);
    });
  }
  test('in a browser that can’t look behind in a pattern, as an iPad before iOS 16.4', async ({ page }) => {
    const { problems } = await signedIn(page, 'coach');
    await page.addInitScript(() => {
      const Real = RegExp;
      window.RegExp = new Proxy(Real, { construct: (target, [source, flags]) => {
        if (/\(\?<[!=]/.test(String(source))) throw new SyntaxError('Invalid regular expression: invalid group specifier name');
        return new target(source, flags);
      } });
    });
    await breakTheShell(page);
    await page.goto('/coach/today');
    await expect(page.getByText('Something went wrong')).toBeVisible();
    await expect.poll(() => problems.length).toBe(1);
  });

  /** The app loads itself again once, and then says that it couldn't open the page. */
  const openCoaches = async (page: Page, file: { contentType: string; body: string }) => {
    await page.route('**/assets/AdminCoachesPage-*.js', (route) => route.fulfill(file));
    await page.goto('/admin/clients');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Coaches' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText("Couldn't open this page");
  };
  test('a page whose code comes and doesn’t run', async ({ page }) => {
    const { problems } = await signedIn(page, 'admin');
    await openCoaches(page, { contentType: 'text/javascript', body: 'throw new TypeError("a broken file")' });
    await expect.poll(() => problems.at(-1)).toMatchObject({ p_kind: 'page', p_page: '/admin/coaches', p_message: 'TypeError: a broken file' });
  });
  test('not a page whose file went away with a release', async ({ page }) => {
    const { problems } = await signedIn(page, 'admin');
    await openCoaches(page, { contentType: 'text/html; charset=utf-8', body: '<!doctype html><div id="root"></div>' });
    await quiet(page);
    expect(problems).toEqual([]);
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

  test('a copy that lost its connection half way: the page has already said so', async ({ page }) => {
    const { problems } = await signedIn(page, 'coach');
    await page.route('**/rest/v1/users?id=eq.*', (route) => (route.request().method() !== 'PATCH' ? route.fallback()
      : route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, json: { code: 'PGRST001', details: null, hint: null, message: 'Database client error. Retrying the connection.' } })));
    await page.goto(`/clients/${PRIYA_ID}/nutrition`);
    await page.getByRole('button', { name: 'Copy notes to another client' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: 'Neha Kapoor' }).click();
    await dialog.getByRole('button', { name: /^Copy to \d/ }).click();
    await expect(page.getByText("Couldn't copy", { exact: true })).toBeVisible();
    await expect(dialog).toBeVisible();
    await quiet(page);
    expect(problems).toEqual([]);
  });

  test('a running plan that changed meanwhile: the page says so and what to do', async ({ page }) => {
    const { problems, tables } = await signedIn(page, 'coach');
    await page.goto(`/clients/${PRIYA_ID}/training?view=running`);
    await page.getByRole('button', { name: 'Create running plan' }).click();
    await page.getByRole('button', { name: 'Tuesday' }).click();
    await page.getByLabel('Number of weeks').fill('1');
    await page.getByRole('button', { name: 'Set up weeks' }).click();
    await page.getByLabel('Type').fill('Easy');
    await page.getByLabel('Length').fill('20');
    tables.running_plans = [...tables.running_plans, { ...RUNNING_PLAN, id: '00000000-0000-4000-8000-000000000999', user_id: PRIYA_ID }];
    await page.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'The plan changed while you were editing' })).toBeVisible();
    await quiet(page);
    expect(problems).toEqual([]);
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

test('before migration 23 the dashboard works as before: it asks once and then no more', async ({ page }) => {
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

test.describe('the page "Problems"', () => {
  const main = (page: Page) => page.getByRole('main');
  const list = (page: Page, name: 'Open' | 'Fixed') => main(page).getByRole('region', { name, exact: true });
  const problem = (page: Page, name: string) => main(page).getByRole('article', { name, exact: true });
  const NUTRITION = "A client's Nutrition couldn't be shown";
  const CLIENTS = 'The database refused something on Clients';
  const PAYOUTS = 'Something failed on Payouts';
  const titles = (page: Page, name: 'Open' | 'Fixed') => list(page, name).getByRole('heading', { level: 3 });
  let errors: string[];
  test.beforeEach(async ({ page }) => { errors = await pageErrors(page); });
  test.afterEach(() => { expect(errors).toEqual([]); });

  async function openPage(page: Page, change?: (tables: Record<string, Row[]>) => void) {
    const fake = await signedIn(page, 'admin');
    change?.(fake.tables);
    await page.goto('/admin/problems');
    await expect(heading(page, 'Problems')).toBeVisible();
    return fake;
  }

  test('open ones first, the latest at the top, each with whom, how often and when', async ({ page }) => {
    await openPage(page);
    await expect(titles(page, 'Open')).toHaveText([NUTRITION, CLIENTS]);
    await expect(titles(page, 'Fixed')).toHaveText([PAYOUTS]);
    await expect(main(page)).toContainText('2 open');
    await expect(problem(page, NUTRITION)).toContainText('Riya Menon and 1 other · 4 times');
    await expect(problem(page, NUTRITION)).toContainText('Last: today, 10:00');
    await expect(problem(page, NUTRITION)).toContainText("TypeError: Cannot read properties of undefined (reading 'map')");
    await expect(problem(page, CLIENTS)).toContainText('Dev Patel · once');
    await expect(problem(page, CLIENTS)).toContainText('Last: yesterday, 23:50');
    // The database's words don't always say what was asked, as in "canceling statement due to statement timeout".
    await expect(problem(page, CLIENTS)).toContainText('POST /rest/v1/coach_notes (403)');
    await expect(problem(page, NUTRITION)).not.toContainText('/assets/');
    await expect(problem(page, PAYOUTS)).toContainText('Dawnage Admin · 12 times');
    await expect(problem(page, PAYOUTS)).toContainText('Last: Mon 7 Dec, 10:15');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Problems' })).toHaveAttribute('aria-current', 'page');
  });

  test('"Open this client" goes to the page it happened on, and is only there for a client’s page', async ({ page }) => {
    await openPage(page);
    await expect(main(page).getByRole('link', { name: 'Open this client' })).toHaveCount(1);
    await problem(page, NUTRITION).getByRole('link', { name: 'Open this client' }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/${PRIYA_ID}/nutrition$`));
    await expect(heading(page, 'Priya Nair')).toBeVisible();
  });

  test('Copy report puts a text without names or ids on the clipboard, and says so', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPage(page);
    await problem(page, NUTRITION).getByRole('button', { name: 'Copy report' }).click();
    await expect(page.getByText('Report copied', { exact: true })).toBeVisible();
    await expect(page.getByText("It doesn't say who it happened to. Paste it to whoever fixes the dashboard.", { exact: true })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.split('\n').slice(0, 6)).toEqual(['Dawnage dashboard: a problem', NUTRITION, 'Page: /clients/:id/nutrition',
      'Happened: 4 times, for 2 people. First 2026-12-17 05:10 UTC, last 2026-12-19 04:30 UTC.', 'Version: 0a1b2c3', "Message: TypeError: Cannot read properties of undefined (reading 'map')"]);
    for (const name of [PRIYA_ID, COACH_ID, 'Riya', 'Priya']) expect(copied).not.toContain(name);
  });

  test('a browser that keeps the clipboard closed: it says what to do', async ({ page }) => {
    await page.addInitScript(() => { Clipboard.prototype.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')); });
    await openPage(page);
    await problem(page, NUTRITION).getByRole('button', { name: 'Copy report' }).click();
    await expect(page.getByText("Couldn't copy the report", { exact: true })).toBeVisible();
  });

  test('"Mark as fixed" moves it to Fixed, "Open again" brings it back, and the focus isn’t lost', async ({ page }) => {
    const { writes } = await openPage(page);
    await problem(page, CLIENTS).getByRole('button', { name: 'Mark as fixed' }).click();
    await expect(titles(page, 'Open')).toHaveText([NUTRITION]);
    await expect(titles(page, 'Fixed')).toHaveText([CLIENTS, PAYOUTS]);
    await expect(main(page)).toContainText('1 open');
    await expect(page.getByText('Marked as fixed', { exact: true })).toBeVisible();
    await expect(heading(page, 'Problems')).toBeFocused();
    await problem(page, CLIENTS).getByRole('button', { name: 'Open again' }).click();
    await expect(titles(page, 'Open')).toHaveText([NUTRITION, CLIENTS]);
    await expect(titles(page, 'Fixed')).toHaveText([PAYOUTS]);
    expect(writes.map((w) => [w.table, w.method, w.body])).toEqual([['app_problems', 'PATCH', { fixed_at: 'now' }], ['app_problems', 'PATCH', { fixed_at: null }]]);
  });

  test('a change that doesn’t reach the database says so and leaves it as it was', async ({ page }) => {
    await openPage(page);
    await page.route('**/rest/v1/app_problems*', (route) => (route.request().method() === 'PATCH' ? route.abort('failed') : route.fallback()));
    await problem(page, CLIENTS).getByRole('button', { name: 'Mark as fixed' }).click();
    await expect(page.getByText("Couldn't mark it as fixed", { exact: true })).toBeVisible();
    await expect(titles(page, 'Open')).toHaveText([NUTRITION, CLIENTS]);
    await expect(problem(page, CLIENTS).getByRole('button', { name: 'Mark as fixed' })).toBeEnabled();
  });

  test('one that was deleted in the meantime goes away, without a false "fixed"', async ({ page }) => {
    const { tables } = await openPage(page);
    await expect(titles(page, 'Open')).toHaveCount(2);
    tables.app_problems = tables.app_problems.filter((row) => row.page !== '/coach/clients');
    await problem(page, CLIENTS).getByRole('button', { name: 'Mark as fixed' }).click();
    await expect(titles(page, 'Open')).toHaveText([NUTRITION]);
    await expect(page.getByText('Marked as fixed', { exact: true })).toHaveCount(0);
  });

  test('without any problem, and with all of them fixed', async ({ page }) => {
    const { tables } = await openPage(page, (all) => { all.app_problems = []; });
    await expect(main(page)).toContainText('No problems');
    await expect(main(page)).toContainText('None open');
    await expect(list(page, 'Fixed')).toHaveCount(0);
    tables.app_problems = PROBLEMS.map((row) => ({ ...row, fixed_at: row.last_at }));
    await page.reload();
    await expect(list(page, 'Open')).toContainText('No open problems');
    await expect(titles(page, 'Fixed')).toHaveCount(3);
  });

  test('somebody whose account is gone, and names that can’t be read, leave the rest as it is', async ({ page }) => {
    await openPage(page, (tables) => { tables.app_problems = tables.app_problems.map((row, n) => (n === 0 ? { ...row, people: ['00000000-0000-4000-8000-00000000dead'] } : row)); });
    await expect(problem(page, NUTRITION)).toContainText('Someone · 4 times');
    await page.route(/\/rest\/v1\/users\?select=id%2Cfull_name%2Cemail&id=in/, (route) => route.abort('failed'));
    await page.reload();
    await expect(problem(page, NUTRITION)).toContainText('– · 4 times');
  });

  test('a list that can’t be read has Retry; before migration 23 it says that it isn’t switched on', async ({ page }) => {
    await signedIn(page, 'admin');
    let answer: 'lost' | 'missing' | null = 'lost';
    await page.route('**/rest/v1/app_problems*', (route) => (route.request().method() !== 'GET' || !answer ? route.fallback() : answer === 'lost' ? route.abort('failed')
      : route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, json: { code: 'PGRST205', details: null, hint: null, message: "Could not find the table 'public.app_problems' in the schema cache" } })));
    await page.goto('/admin/problems');
    await expect(main(page).getByRole('alert')).toContainText("Couldn't load the problems");
    answer = 'missing';
    await main(page).getByRole('button', { name: 'Retry' }).click();
    await expect(main(page).getByRole('alert')).toContainText('Not switched on yet');
    await expect(main(page).getByRole('alert')).toContainText('once migration 23 has been applied');
    answer = null;
    await main(page).getByRole('button', { name: 'Check again' }).click();
    await expect(titles(page, 'Open')).toHaveText([NUTRITION, CLIENTS]);
  });

  test('a coach who types the address comes to their own page', async ({ page }) => {
    await signedIn(page, 'coach');
    await page.goto('/admin/problems');
    await expect(heading(page, 'Good morning, Riya')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Problems' })).toHaveCount(0);
  });

  test('the alert in the bell opens the page', async ({ page }) => {
    const { tables } = await signedIn(page, 'admin');
    tables.notifications = [{ id: 'n1', user_id: ADMIN_ID, kind: 'problem', title: 'Something went wrong for Riya Menon', body: 'Open Problems to see where.', data: { url: '/admin/problems', problem_id: 'x' }, created_at: '2026-12-19T04:30:00Z', read_at: null }];
    await page.goto('/admin/clients');
    await expect(heading(page, 'Clients')).toBeVisible();
    await page.getByRole('button', { name: '1 unread alerts' }).click();
    await page.getByRole('button', { name: /Something went wrong for Riya Menon/ }).click();
    await expect(heading(page, 'Problems')).toBeVisible();
  });

  test('an alert that comes while the page is open: the list has it at once, and a click on the alert reads it again', async ({ page }) => {
    let tell = () => {};
    const { tables } = await signedIn(page, 'admin');
    await page.routeWebSocket(/preview\.invalid/, (socket) => socket.onMessage((raw) => {
      const message = JSON.parse(String(raw));
      const answer = (response: unknown) => socket.send(JSON.stringify({ ...message, event: 'phx_reply', payload: { status: 'ok', response } }));
      if (message.event === 'heartbeat' || message.event === 'phx_leave') answer({});
      if (message.event !== 'phx_join') return;
      const changes: { table: string }[] = message.payload.config?.postgres_changes ?? [];
      if (changes.some((c) => c.table === 'notifications')) tell = () => socket.send(JSON.stringify({ topic: message.topic, event: 'postgres_changes', ref: null,
        payload: { ids: [1], data: { schema: 'public', table: 'notifications', type: 'INSERT', commit_timestamp: '2026-12-19T04:45:00Z', columns: [], record: {}, errors: null } } }));
      answer({ postgres_changes: changes.map((c, id) => ({ ...c, id: id + 1 })) });
      joined += changes.some((c) => c.table === 'notifications') ? 1 : 0;
    }));
    let joined = 0;
    tables.app_problems = [];
    tables.notifications = [];
    await page.goto('/admin/problems');
    await expect(main(page)).toContainText('No problems');
    await expect.poll(() => joined).toBe(1);
    tables.app_problems = [PROBLEMS[0]];
    tables.notifications = [{ id: 'n1', user_id: ADMIN_ID, kind: 'problem', title: 'Something went wrong for Riya Menon', body: 'Open Problems to see where.', data: { url: '/admin/problems', problem_id: 'x' }, created_at: '2026-12-19T04:30:00Z', read_at: null }];
    tell();
    await expect(titles(page, 'Open')).toHaveText([NUTRITION]);
    // Without the live connection the list can be older than the alert.
    tables.app_problems = PROBLEMS;
    await page.getByRole('button', { name: '1 unread alerts' }).click();
    await page.getByRole('button', { name: /Something went wrong for Riya Menon/ }).click();
    await expect(titles(page, 'Open')).toHaveText([NUTRITION, CLIENTS]);
  });

  test('on a phone nothing goes past the edge and every button is big enough', async ({ page }) => {
    await openPage(page, (tables) => { tables.app_problems = tables.app_problems.map((row) => ({ ...row, message: `TypeError: ${'averylongnamewithoutanyspace'.repeat(8)}` })); });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(problem(page, NUTRITION)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const boxes = await main(page).locator('article button, article a').evaluateAll((all) => all.map((el) => { const box = el.getBoundingClientRect(); return [box.height, box.right]; }));
    expect(boxes).toHaveLength(7);
    for (const [height, right] of boxes) { expect(height).toBeGreaterThanOrEqual(44); expect(right).toBeLessThanOrEqual(390); }
    await page.route('**/rest/v1/app_problems*', (route) => route.abort('failed'));
    await page.reload();
    expect((await main(page).getByRole('button', { name: 'Retry' }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});
