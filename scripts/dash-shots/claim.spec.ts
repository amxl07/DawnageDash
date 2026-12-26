/** Claim clients: who is listed, what claiming writes, and what the page says while it reads, when it can't and when nobody waits. */
import { expect, test, type Page } from '@playwright/test';
import { COACH_ID, ADMIN_ID, FINISHED, OTHER_COACH_IDS, TODAY, type Row } from './fixtures';
import { coachPage } from './meal-page';

const WAITING: Row[] = [
  { id: 'waiting-1', role: 'client', coach_id: null, full_name: 'Nisha Pillai', email: 'nisha.pillai@example.invalid', created_at: '2026-12-12T09:00:00Z', country: 'India', package_type: 'elite', profile_data: { goal: 'Lose 8 kg' } },
  { id: 'waiting-2', role: 'client', coach_id: null, full_name: 'Farhan Qadri', email: 'farhan.qadri@example.invalid', created_at: '2026-12-15T09:00:00Z' },
];
/** Uses the app since March, and never had a package. */
const NO_PACKAGE: Row = { id: 'waiting-old', role: 'client', coach_id: null, full_name: 'Gita Raman', email: 'gita.raman@example.invalid', created_at: '2026-03-01T09:00:00Z', package_start_date: '2026-03-01', package_duration: null };
const WORKOUT = JSON.stringify({ level: 'Beginner', workoutType: 'ASSESSMENT', subCategory: '5_DAY_PLAN', daysPerWeek: 5 });

const dialog = (page: Page) => page.getByRole('dialog');
/** The claim button on a person's card. */
const claimOf = (page: Page, name: string) => page.getByRole('main').locator('.shadcn-card, li', { hasText: name }).getByRole('button', { name: /^Claim / });
const toasts = (page: Page) => page.getByRole('region', { name: /^Notifications/ });
const open = async (page: Page) => {
  await page.goto('/coach/claim');
  await expect(page.getByRole('heading', { level: 1, name: 'Claim clients' })).toBeVisible();
};

test.describe('as the coach', () => {
  const coach = coachPage();
  test.beforeEach(() => { coach.tables.users = [...coach.tables.users, ...WAITING]; });
  const user = (id: string) => coach.tables.users.find((u) => u.id === id)!;

  test('who waits, with their email, and the way back to Clients', async ({ page }) => {
    await open(page);
    const main = page.getByRole('main');
    for (const person of WAITING) {
      await expect(main).toContainText(person.full_name as string);
      await expect(main).toContainText(person.email as string);
    }
    await expect(main).not.toContainText('Asha Rao');
    await page.getByRole('link', { name: 'Back to Clients' }).click();
    await expect(page).toHaveURL(/\/coach\/clients$/);
  });

  test('closing the dialog puts the focus back on the card’s button, or on the heading once the card has left', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await open(page);
    const button = claimOf(page, 'Farhan Qadri');
    await button.click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
    await button.click();
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(button).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Claim clients' })).toBeFocused();
  });

  test('someone who completed the program is not here', async ({ page }) => {
    coach.tables.users = [...coach.tables.users, ...FINISHED];
    await open(page);
    await expect(page.getByRole('main')).toContainText('2 clients waiting for a coach');
    for (const person of FINISHED) await expect(page.getByRole('main')).not.toContainText(person.full_name as string);
    await expect(page.getByRole('main').getByRole('button', { name: /^Claim / })).toHaveCount(2);
  });

  test('the number on Clients is the length of this list', async ({ page }) => {
    coach.tables.users = [...coach.tables.users, ...FINISHED, NO_PACKAGE];
    await page.goto('/coach/clients');
    await page.getByRole('link', { name: 'Claim clients, 3 without a coach' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: /^Claim / })).toHaveCount(3);
    await expect(page.getByRole('main')).toContainText('3 clients waiting for a coach');
  });

  test('a card says why someone with half a package is here', async ({ page }) => {
    coach.tables.users = [...coach.tables.users, NO_PACKAGE, { ...WAITING[1], id: 'waiting-left', full_name: 'Om Prakash', package_type: 'elite', package_duration: 3 }];
    await open(page);
    const card = (name: string) => page.getByRole('main').getByRole('listitem').filter({ hasText: name });
    await expect(card('Gita Raman')).toContainText('Uses the app, never had a package');
    await expect(card('Om Prakash')).toContainText('Had a coach before, never started');
    await expect(card('Farhan Qadri')).not.toContainText(/never/);
  });

  test('a client with an old start date starts today', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    coach.tables.users = [...coach.tables.users, NO_PACKAGE];
    await open(page);
    await claimOf(page, 'Gita Raman').click();
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(toasts(page)).toContainText('Gita Raman is on your list now, with the Standard package for 3 months.');
    expect(coach.writes[0]).toEqual({ table: 'users', method: 'PATCH', body: { coach_id: COACH_ID, package_type: 'standard', package_duration: 3, package_start_date: TODAY, active_workout_plan: WORKOUT } });
  });

  test('a new client is claimed without a start date, and a start to come is kept', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    coach.tables.users = [...coach.tables.users, { ...WAITING[1], id: 'waiting-later', full_name: 'Leela Das', package_type: 'elite', package_start_date: '2026-12-28', package_duration: 6 }];
    await open(page);
    for (const name of ['Farhan Qadri', 'Leela Das']) {
      await claimOf(page, name).click();
      await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
      await expect(toasts(page)).toContainText(`${name} is on your list now`);
      await expect(dialog(page)).toHaveCount(0);
    }
    const claims = coach.writes.filter((w) => w.table === 'users').map((w) => w.body as Row);
    expect(claims).toHaveLength(2);
    for (const body of claims) expect(body).not.toHaveProperty('package_start_date');
    expect(user('waiting-later')).toMatchObject({ coach_id: COACH_ID, package_start_date: '2026-12-28' });
  });

  test('the header counts who waits', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Claim clients');
    await expect(page.getByRole('main')).toContainText('2 clients waiting for a coach');
    coach.tables.users = coach.tables.users.filter((u) => u.id !== 'waiting-2');
    await page.reload();
    await expect(page.getByRole('main')).toContainText('1 client is waiting for a coach');
    coach.tables.users = coach.tables.users.filter((u) => u.id !== 'waiting-1');
    await page.reload();
    await expect(page.getByRole('main')).toContainText('Nobody is waiting for a coach');
  });

  test('a card says when they joined, their goal and package, and leaves out what the row lacks', async ({ page }) => {
    await open(page);
    const card = (name: string) => page.getByRole('main').getByRole('listitem').filter({ hasText: name });
    await expect(card('Nisha Pillai')).toContainText('Joined 12 Dec 2026');
    await expect(card('Nisha Pillai')).toContainText('Goal: Lose 8 kg');
    await expect(card('Nisha Pillai')).toContainText('Last package: Elite');
    await expect(card('Nisha Pillai')).toContainText('India');
    await expect(card('Farhan Qadri')).toContainText('Joined 15 Dec 2026');
    await expect(card('Farhan Qadri')).not.toContainText(/Goal|Package|–/);
    await expect(page.getByRole('button', { name: 'Claim Farhan Qadri' })).toHaveText('Claim');
  });

  test('skeletons while it reads, and a failed read offers Retry instead of saying nobody waits', async ({ page }) => {
    let fail = true;
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(/\/rest\/v1\/users\?.*coach_id=is\.null/, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      await held;
      return fail ? route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"no"}' }) : route.fallback();
    });
    await open(page);
    const main = page.getByRole('main');
    await expect(main.getByRole('status', { name: 'Loading waiting clients' })).toBeVisible();
    await expect(main).not.toContainText(/waiting for a coach|No unassigned/);
    release();
    await expect(main.getByRole('alert')).toContainText('Couldn\'t load the clients waiting for a coach');
    await expect(main).not.toContainText(/No unassigned|Nobody is waiting/);
    fail = false;
    await main.getByRole('button', { name: 'Retry' }).click();
    await expect(main).toContainText('Nisha Pillai');
  });

  test('on a phone the claim buttons are 44px and nothing scrolls sideways', async ({ page }) => {
    coach.tables.users = [...coach.tables.users, { ...WAITING[1], id: 'waiting-3', full_name: 'Lakshminarayanan Venkatasubramanian', email: 'lakshminarayanan.venkatasubramanian@example.invalid' }];
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page);
    const buttons = page.getByRole('main').getByRole('button', { name: /^Claim / });
    await expect(buttons).toHaveCount(3);
    for (const button of await buttons.all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    expect(await page.getByRole('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('claiming with the chosen package and length writes the client and the history', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await open(page);
    const patch = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().includes('/rest/v1/users'));
    await claimOf(page, 'Farhan Qadri').click();
    await expect(dialog(page)).toContainText('Claim Client: Farhan Qadri');
    await expect(dialog(page)).toContainText('Select a coaching package and duration for this client.');
    await expect(dialog(page).getByRole('radio', { name: /Standard Package/ })).toBeChecked();
    await dialog(page).getByRole('radio', { name: /Elite Package/ }).click();
    await dialog(page).getByText('6 Months').click();
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(toasts(page)).toContainText('Client claimed');
    await expect(toasts(page)).toContainText('Farhan Qadri is on your list now, with the Elite package for 6 months.');
    await expect(toasts(page)).not.toContainText('!');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText('Farhan Qadri');
    await expect(page.getByRole('main')).toContainText('Nisha Pillai');
    expect(coach.writes).toEqual([
      { table: 'users', method: 'PATCH', body: { coach_id: COACH_ID, package_type: 'elite', package_duration: 6, active_workout_plan: WORKOUT } },
      { table: 'coach_client_history', method: 'POST', body: { coach_id: COACH_ID, client_id: 'waiting-2', event_type: 'assigned', package_type: 'elite', package_duration: 6 } },
    ]);
    expect(user('waiting-2').coach_id).toBe(COACH_ID);
    expect(user('waiting-1').coach_id).toBe(null);
    // Only while nobody coaches them, and the count of what changed is asked for.
    const sent = await patch;
    expect(new URL(sent.url()).search).toBe('?id=eq.waiting-2&coach_id=is.null');
    expect(sent.headers().prefer).toContain('count=exact');
  });

  test('a client another coach claimed meanwhile: it says so, and no history row is written', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await claimOf(page, 'Nisha Pillai').click();
    coach.tables.users = coach.tables.users.map((u) => (u.id === 'waiting-1' ? { ...u, coach_id: OTHER_COACH_IDS[0] } : u));
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(toasts(page)).toContainText('Nisha Pillai isn’t waiting any more');
    await expect(toasts(page)).toContainText('Another coach may have claimed them already.');
    await expect(toasts(page)).not.toContainText(/Client claimed|Error/);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText('Nisha Pillai');
    await expect(page.getByRole('main')).toContainText('Farhan Qadri');
    expect(coach.writes.map((w) => `${w.method} ${w.table}`)).toEqual(['PATCH users']);
    expect(user('waiting-1').coach_id).toBe(OTHER_COACH_IDS[0]);
  });

  test('a claimed client is in the lists for assigning next', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    const go = (path: string) => page.evaluate((to) => window.history.pushState({}, '', to), path);
    const assignList = async () => {
      await page.getByRole('region', { name: 'Your templates' }).getByRole('button', { name: /^Riya full body/ }).click();
      await page.getByRole('button', { name: 'Assign to clients' }).click();
      await expect(dialog(page).getByRole('listitem').first()).toBeVisible();
    };
    await page.goto('/coach/templates');
    await assignList();
    await expect(dialog(page)).not.toContainText('Farhan Qadri');
    await page.keyboard.press('Escape');
    await go('/coach/claim');
    await claimOf(page, 'Farhan Qadri').click();
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await go('/coach/templates');
    await assignList();
    await expect(dialog(page)).toContainText('Farhan Qadri');
  });

  const CORS = { 'access-control-allow-origin': '*' };
  /** The next claim of Farhan lands as sent (or as `saved`), and its answer is lost, or comes back without the count. */
  const claimLands = async (page: Page, answer: 'lost' | 'no count', saved: Row = {}) => {
    let first = true;
    await page.route('**/rest/v1/users?id=eq.waiting-2&coach_id=is.null', async (route) => {
      if (route.request().method() !== 'PATCH' || !first) return route.fallback();
      first = false;
      coach.tables.users = coach.tables.users.map((u) => (u.id === 'waiting-2' ? { ...u, ...route.request().postDataJSON(), ...saved } : u));
      return answer === 'lost' ? route.abort('failed') : route.fulfill({ status: 204, headers: CORS });
    });
  };
  const HISTORY = { table: 'coach_client_history', method: 'POST', body: { coach_id: COACH_ID, client_id: 'waiting-2', event_type: 'assigned', package_type: 'elite', package_duration: 6 } };

  test('a claim whose answer was lost: pressing again writes the history with what was saved', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await claimLands(page, 'lost');
    await open(page);
    await claimOf(page, 'Farhan Qadri').click();
    await dialog(page).getByRole('radio', { name: /Elite Package/ }).click();
    await dialog(page).getByText('6 Months').click();
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(page.getByText('Failed to claim client', { exact: true })).toBeVisible();
    // The lists are read again, so they aren't among the waiting any more; the dialog and the choice stay.
    await expect(page.getByRole('main', { includeHidden: true })).not.toContainText('Farhan Qadri');
    await expect(dialog(page).getByRole('radio', { name: /Elite Package/ })).toBeChecked();
    await dialog(page).getByRole('radio', { name: /Standard Package/ }).click();   // what is saved counts, not this
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(toasts(page)).toContainText('Farhan Qadri is on your list now, with the Elite package for 6 months.');
    await expect(toasts(page)).not.toContainText('isn’t waiting');
    await expect(dialog(page)).toHaveCount(0);
    expect(coach.writes.filter((w) => w.table === 'coach_client_history')).toEqual([HISTORY]);
    expect(user('waiting-2')).toMatchObject({ coach_id: COACH_ID, package_type: 'elite', package_duration: 6 });
  });

  test('a claim answered without a count: what is saved is read, and written to the history', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await claimLands(page, 'no count', { package_type: 'elite', package_duration: 6 });
    await open(page);
    await claimOf(page, 'Farhan Qadri').click();
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(toasts(page)).toContainText('Farhan Qadri is on your list now, with the Elite package for 6 months.');
    await expect(dialog(page)).toHaveCount(0);
    expect(coach.writes).toEqual([HISTORY]);
  });

  for (const why of ['refused', 'lost on the way'] as const) {
    test(`the claim is saved but its day is ${why}: it says so, and pressing again saves the day alone`, async ({ page }) => {
      coach.allow('users', 'coach_client_history');
      let first = true;
      await page.route('**/rest/v1/coach_client_history*', (route) => {
        if (route.request().method() !== 'POST' || !first) return route.fallback();
        first = false;
        return why === 'refused' ? route.fulfill({ status: 403, contentType: 'application/json', headers: CORS, body: JSON.stringify({ code: '42501', message: 'no' }) }) : route.abort('failed');
      });
      await open(page);
      await claimOf(page, 'Farhan Qadri').click();
      await dialog(page).getByRole('radio', { name: /Elite Package/ }).click();
      await dialog(page).getByText('6 Months').click();
      await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
      await expect(page.getByText('Not finished yet', { exact: true })).toBeVisible();   // the open dialog hides the rest from roles
      await expect(page.getByText('Farhan Qadri is on your list now, but the day you took them on wasn’t saved. Press the button again.', { exact: true })).toBeVisible();
      await expect(page.getByText('Client claimed', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('main', { includeHidden: true })).not.toContainText('Farhan Qadri');
      await dialog(page).getByRole('radio', { name: /Standard Package/ }).click();   // what is saved counts, not this
      await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
      await expect(toasts(page)).toContainText('Farhan Qadri is on your list now, with the Elite package for 6 months.');
      await expect(dialog(page)).toHaveCount(0);
      expect(coach.writes.filter((w) => w.table === 'coach_client_history')).toEqual([HISTORY]);
      expect(user('waiting-2')).toMatchObject({ coach_id: COACH_ID, package_type: 'elite', package_duration: 6 });
    });
  }

  test('nothing changed and whose client they are can’t be read: a failed claim, no history', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await claimOf(page, 'Nisha Pillai').click();
    coach.tables.users = coach.tables.users.map((u) => (u.id === 'waiting-1' ? { ...u, coach_id: OTHER_COACH_IDS[0] } : u));
    await page.route(/\/rest\/v1\/users\?select=coach_id/, (route) => (route.request().method() !== 'GET' ? route.fallback()
      : route.fulfill({ status: 500, headers: CORS, contentType: 'application/json', body: '{"message":"boom"}' })));
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(page.getByText('Failed to claim client', { exact: true })).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    expect(coach.writes.map((w) => w.table)).toEqual(['users']);
  });

  test('Cancel writes nothing, and a refused claim says so and keeps the dialog', async ({ page }) => {
    await open(page);
    await claimOf(page, 'Nisha Pillai').click();
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.route('**/rest/v1/users?id=eq.waiting-1&coach_id=is.null', (route) => (route.request().method() !== 'PATCH' ? route.fallback()
      : route.fulfill({ status: 403, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: '42501', message: 'no' }) })));
    await claimOf(page, 'Nisha Pillai').click();
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(page.getByText('Failed to claim client', { exact: true })).toBeVisible();   // the open dialog hides the rest from roles
    await expect(dialog(page)).toBeVisible();
  });

  test('nobody waiting says so', async ({ page }) => {
    coach.tables.users = coach.tables.users.filter((u) => !WAITING.includes(u));
    await open(page);
    await expect(page.getByRole('main')).toContainText('No unassigned clients at the moment.');
    await expect(page.getByRole('main').getByRole('button', { name: /^Claim / })).toHaveCount(0);
  });

  test('an admin viewing a coach claims for that coach', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await page.addInitScript((id) => sessionStorage.setItem('dawnage_viewed_coach_id', id), COACH_ID);
    await page.addInitScript((id) => {
      const stored = JSON.parse(localStorage.getItem('sb-preview-auth-token')!);
      stored.user = { ...stored.user, id, app_metadata: { ...stored.user.app_metadata, role: 'admin' }, user_metadata: { ...stored.user.user_metadata, role: 'admin' } };
      localStorage.setItem('sb-preview-auth-token', JSON.stringify(stored));
    }, ADMIN_ID);
    await open(page);
    await claimOf(page, 'Farhan Qadri').click();
    await dialog(page).getByRole('button', { name: 'Confirm & Claim' }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(user('waiting-2').coach_id).toBe(COACH_ID);
    // The day is written down for the coach, not for the admin.
    expect(coach.writes.filter((w) => w.table === 'coach_client_history')).toEqual([{ ...HISTORY, body: { ...HISTORY.body, package_type: 'standard', package_duration: 3 } }]);
  });
});
