/** The coach's Today page: who needs them, what each card does, and what it says when there is nothing to show. */
import { expect, test, type Page } from '@playwright/test';
import { FAKE_SUPABASE, fakeSupabase } from './fake-supabase';
import { ADMIN_ID, COACH_ID, NOW, authSession } from './fixtures';
import { coachPage } from './meal-page';
import { pageErrors } from './page-errors';
import { designClient, designRoster } from './today-data';

const queue = (page: Page) => page.getByRole('region', { name: 'Needs you' });
const card = (page: Page, name: string) => queue(page).getByRole('article', { name, exact: true });
const nav = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true });
const tile = (page: Page, label: string) => page.getByRole('main').getByRole('link', { name: new RegExp(`^${label}`) });
const week = (page: Page) => page.getByRole('region', { name: 'This week' });
const activity = (page: Page) => page.getByRole('region', { name: 'Recent activity' });
const names = (page: Page) => queue(page).getByRole('article').getByRole('heading', { level: 3 });
const loading = (page: Page) => page.getByRole('status', { name: 'Loading your clients' });
const open = async (page: Page) => {
  await page.goto('/coach/today');
  await expect(page.getByRole('heading', { level: 1, name: 'Good morning, Riya' })).toBeVisible();
  await expect(loading(page)).toHaveCount(0);
};
/** Karan's newest weekly check-in, stamped as the database stamps: with microseconds. */
const STAMP = '2026-12-11T09:30:00.123456+00:00';

test.describe('as the coach', () => {
  const coach = coachPage();
  test.beforeEach(() => {
    designRoster(coach.tables);
    const karan = designClient('Karan').id;
    coach.tables.weekly_check_ins = coach.tables.weekly_check_ins.map((row) => (row.user_id === karan && String(row.created_at).startsWith('2026-12-11') ? { ...row, created_at: STAMP } : row));
  });
  const karanCheckIn = () => coach.tables.weekly_check_ins.find((row) => row.created_at === STAMP)!;

  test('the greeting, the line under it and the four tiles', async ({ page }) => {
    await open(page);
    await expect(page.getByText('6 clients need you today · 4 weekly check-ins to review')).toBeVisible();
    await expect(tile(page, 'Needs attention')).toHaveText(/Needs attention2Vikram, Karan/);
    await expect(tile(page, 'Check-ins to review')).toHaveText(/Check-ins to review4Oldest sent 8 days ago/);
    await expect(tile(page, 'Silent 3\\+ days')).toHaveText(/Silent 3\+ days3No daily check-in since Wednesday/);
    await expect(tile(page, 'Ending in 14 days')).toHaveText(/Ending in 14 days1Neha Kapoor · 24 Dec/);
    for (const [label, view] of [['Needs attention', 'attention'], ['Check-ins to review', 'to_review'], ['Silent', 'silent'], ['Ending', 'ending']]) {
      await expect(tile(page, label)).toHaveAttribute('href', `/coach/clients?view=${view}`);
    }
    await tile(page, 'Needs attention').click();
    await expect(page).toHaveURL(/\/coach\/clients\?view=attention$/);
  });

  test('the queue: who is first, what each card says, and Show 1 more', async ({ page }) => {
    await open(page);
    await expect(names(page)).toHaveText(['Vikram Shah', 'Karan Malhotra', 'Rahul Iyer', 'Neha Kapoor', 'Asha Rao']);
    const vikram = card(page, 'Vikram Shah');
    await expect(vikram).toContainText('Standard · Strength');
    await expect(vikram).toContainText('Needs attention');
    await expect(vikram).toContainText('Joint pain: Left knee, sharp on squats');
    await expect(vikram).toContainText('Weekly check-in 12 days ago');
    await expect(card(page, 'Karan Malhotra')).toContainText('Weekly check-in to review · sent 8 days ago');
    await expect(card(page, 'Asha Rao')).toContainText('Weekly check-in to review · sent Thursday');
    await expect(card(page, 'Neha Kapoor')).toContainText('Package ends Thu 24 Dec');

    const message = vikram.getByRole('link', { name: 'Message' });
    await expect(message).toHaveAttribute('href', `https://wa.me/${designClient('Vikram').phone_number!.replace('+', '')}`);
    await expect(message).toHaveAttribute('target', '_blank');
    await expect(message).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(vikram.getByRole('button', { name: 'Mark reviewed' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Show 1 more' }).press('Enter');
    await expect(names(page)).toHaveText(['Vikram Shah', 'Karan Malhotra', 'Rahul Iyer', 'Neha Kapoor', 'Asha Rao', 'Sana Qureshi']);
    await expect(page.getByRole('button', { name: /^Show / })).toHaveCount(0);
    await expect(card(page, 'Sana Qureshi').locator('a, button').first()).toBeFocused();
    await queue(page).getByRole('link', { name: 'All clients' }).click();
    await expect(page).toHaveURL(/\/coach\/clients$/);
  });

  test('no Message without a number', async ({ page }) => {
    coach.tables.users = coach.tables.users.map((u) => (u.id === designClient('Vikram').id ? { ...u, phone_number: null } : u));
    await open(page);
    await expect(card(page, 'Vikram Shah').getByRole('link', { name: 'Open client' })).toBeVisible();
    await expect(card(page, 'Vikram Shah').getByRole('link', { name: 'Message' })).toHaveCount(0);
  });

  test('Open client goes to the overview, Review check-in to the feedback tab', async ({ page }) => {
    await open(page);
    await card(page, 'Vikram Shah').getByRole('link', { name: 'Open client' }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/${designClient('Vikram').id}/overview$`));
    await nav(page, 'Today').click();
    await card(page, 'Karan Malhotra').getByRole('link', { name: 'Review check-in' }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/${designClient('Karan').id}/feedback$`));
  });

  test('Mark reviewed sends the time as stored, the card follows, and focus stays on it', async ({ page }) => {
    coach.allow('rpc/mark_weekly_reviewed');
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`${FAKE_SUPABASE}/rest/v1/rpc/mark_weekly_reviewed`, async (route) => { if (route.request().method() === 'POST') await held; await route.fallback(); });
    await open(page);
    const karan = card(page, 'Karan Malhotra');
    const button = karan.getByRole('button', { name: 'Mark reviewed' });
    await button.click();
    await expect(button).toBeDisabled();
    await button.click({ force: true });
    release();
    await expect(karan).not.toContainText('Weekly check-in to review');
    await expect(button).toHaveCount(0);
    // Karan still needs attention, so the card stays, and focus goes to what there is to do next.
    await expect(karan.getByRole('link', { name: 'Open client' })).toBeFocused();
    expect(coach.writes.map((w) => w.body)).toEqual([{ p_client: designClient('Karan').id, p_up_to: STAMP }]);
    expect(coach.tables.weekly_check_in_reviews.some((r) => r.weekly_check_in_id === karanCheckIn().id)).toBe(true);
    await expect(tile(page, 'Check-ins to review')).toContainText('3');
    await expect(page.getByText('6 clients need you today · 3 weekly check-ins to review')).toBeVisible();
  });

  test('when the card leaves, focus goes to the next one; after the last, to the heading', async ({ page }) => {
    coach.allow('rpc/mark_weekly_reviewed');
    await open(page);
    await card(page, 'Asha Rao').getByRole('button', { name: 'Mark reviewed' }).press('Enter');
    await expect(card(page, 'Asha Rao')).toHaveCount(0);
    await expect(card(page, 'Sana Qureshi').getByRole('link', { name: 'Message' })).toBeFocused();
    await card(page, 'Sana Qureshi').getByRole('button', { name: 'Mark reviewed' }).press('Enter');
    await expect(card(page, 'Sana Qureshi')).toHaveCount(0);
    await expect(queue(page).getByRole('heading', { name: 'Needs you' })).toBeFocused();
  });

  test('Mark reviewed stays off until the roster is read again', async ({ page }) => {
    coach.allow('rpc/mark_weekly_reviewed');
    await open(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`${FAKE_SUPABASE}/rest/v1/weekly_check_in_reviews*`, async (route) => { await held; await route.fallback(); });
    const button = card(page, 'Karan Malhotra').getByRole('button', { name: 'Mark reviewed' });
    await button.click();
    await expect.poll(() => coach.writes.length).toBe(1);
    await expect(button).toBeDisabled();
    await button.click({ force: true });
    release();
    await expect(button).toHaveCount(0);
    expect(coach.writes).toHaveLength(1);
  });

  test('a Mark reviewed that fails says so, and the card stays', async ({ page }) => {
    await page.route(`${FAKE_SUPABASE}/rest/v1/rpc/mark_weekly_reviewed`, (route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.abort('failed')));
    await open(page);
    const button = card(page, 'Karan Malhotra').getByRole('button', { name: 'Mark reviewed' });
    await button.click();
    const notices = page.getByRole('region', { name: /^Notifications/ });
    await expect(notices).toContainText("Couldn't mark it reviewed");
    await expect(notices).toContainText('Check your connection and try again.');
    await expect(card(page, 'Karan Malhotra')).toContainText('Weekly check-in to review');
    await expect(button).toBeEnabled();
  });

  test('Renew package starts the new term where the current one ends', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await card(page, 'Neha Kapoor').getByRole('button', { name: 'Renew package' }).click();
    const dialog = page.getByRole('dialog', { name: 'Renew package: Neha Kapoor' });
    await expect(dialog).toContainText('The new term starts when the current one ends, on 24 December.');
    await expect(dialog.getByRole('radio', { name: /Student Package/ })).toBeChecked();
    await expect(dialog.getByRole('radio', { name: '3 Months' })).toBeChecked();
    await expect(dialog.getByRole('textbox')).toHaveValue('24-12-2026');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(card(page, 'Neha Kapoor').getByRole('button', { name: 'Renew package' })).toBeFocused();
    await card(page, 'Neha Kapoor').getByRole('button', { name: 'Renew package' }).click();
    await dialog.getByRole('button', { name: 'Renew package' }).click();
    await expect(dialog).toHaveCount(0);
    expect(coach.writes).toEqual([{ table: 'users', method: 'PATCH', body: { package_type: 'beginner', package_duration: 3, package_start_date: '2026-12-24' } }]);
    await expect(card(page, 'Neha Kapoor')).toHaveCount(0);
    await expect(tile(page, 'Ending in 14 days')).toContainText('0');
    // Neha's card was fourth: the one that took its place has the focus.
    await expect(card(page, 'Asha Rao').locator('a, button').first()).toBeFocused();
  });

  test('a renewal keeps a length the dialog has no button for', async ({ page }) => {
    coach.allow('users');
    coach.tables.users = coach.tables.users.map((u) => (u.id === designClient('Neha').id ? { ...u, package_duration: 1, package_start_date: '2026-11-24' } : u));
    await open(page);
    await card(page, 'Neha Kapoor').getByRole('button', { name: 'Renew package' }).click();
    const dialog = page.getByRole('dialog', { name: 'Renew package: Neha Kapoor' });
    await expect(dialog.getByRole('radio', { name: '1 Month' })).toBeChecked();
    await dialog.getByRole('button', { name: 'Renew package' }).click();
    await expect(dialog).toHaveCount(0);
    expect(coach.writes.at(-1)).toMatchObject({ body: { package_duration: 1, package_start_date: '2026-12-24' } });
  });

  test('this week and recent activity', async ({ page }) => {
    await open(page);
    await expect(week(page)).toContainText('Check-ins today2 of 8');
    await expect(week(page)).toContainText('Workouts logged16 of 31 planned');
    await expect(week(page)).toContainText('Avg nutrition score7.6 /10');
    await expect(week(page)).toContainText('Roster consistency57 %');

    const items = activity(page).getByRole('listitem');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toHaveText("3 clients haven't checked in for 3+ daysToday, 7:00 am");
    await expect(items.nth(1)).toHaveText('Asha Rao sent their weekly check-inThursday, 6:10 pm');
    await expect(items.nth(2)).toHaveText('1 client package ends within 7 daysMonday, 7:00 am');
    await expect(items.nth(0).getByRole('link')).toHaveAttribute('href', '/coach/clients?view=silent');
    await expect(items.nth(1).getByRole('link')).toHaveAttribute('href', `/clients/${designClient('Asha').id}/overview`);
    await expect(items.nth(2).getByRole('link')).toHaveAttribute('href', '/coach/clients?view=ending');
  });

  test('only the newest five alerts, the coach’s own, and a new one shows as it does in the bell', async ({ page }) => {
    const other = (n: number, user_id: string) => ({ id: `n-${user_id}-${n}`, user_id, kind: 'other', title: `Alert ${n}`, body: '', data: {}, created_at: `2026-12-1${n}T07:00:00+05:30`, read_at: null });
    coach.tables.notifications = [...[1, 2, 3, 4, 5, 6].map((n) => other(n, COACH_ID)), other(8, ADMIN_ID)];
    await open(page);
    const items = activity(page).getByRole('listitem');
    await expect(items).toHaveCount(5);
    await expect(items.first()).toContainText('Alert 6');
    await expect(activity(page)).not.toContainText('Alert 8');
    await expect(items.first().getByRole('link')).toHaveCount(0);
    // Opening the bell marks them read, which makes every "notifications" read run again.
    coach.allow('notifications');
    coach.tables.notifications = [other(7, COACH_ID), ...coach.tables.notifications];
    await page.getByTestId('button-notifications').click();
    await expect(items.first()).toContainText('Alert 7');
  });

  test('no alerts yet, and a failed read of them leaves the rest of the page', async ({ page }) => {
    coach.tables.notifications = [];
    await open(page);
    await expect(activity(page)).toContainText('No alerts yet.');
    let fail = true;
    await page.route(`${FAKE_SUPABASE}/rest/v1/notifications*`, (route) => (fail && route.request().method() === 'GET' && route.request().url().includes('user_id=eq.') ? route.abort('failed') : route.fallback()));
    await page.reload();
    await expect(activity(page)).toContainText("Couldn't load your alerts.");
    await expect(card(page, 'Vikram Shah')).toBeVisible();
    fail = false;
    await activity(page).getByRole('button', { name: 'Retry' }).click();
    await expect(activity(page)).toContainText('No alerts yet.');
  });

  test('while the roster is being read there are no zeros and no praise', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`${FAKE_SUPABASE}/rest/v1/weekly_progress_photos*`, async (route) => { await held; await route.fallback(); });
    await page.goto('/coach/today');
    await expect(loading(page)).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/on track|need you|Needs attention|No clients|Nothing is waiting/);
    await expect(page.getByRole('main').getByRole('article')).toHaveCount(0);
    release();
    await expect(card(page, 'Vikram Shah')).toBeVisible();
    await expect(loading(page)).toHaveCount(0);
  });

  test('a read that fails: a card with Retry, then the page', async ({ page }) => {
    let fail = true;
    await page.route(`${FAKE_SUPABASE}/rest/v1/body_measurements*`, (route) => (fail && route.request().method() === 'GET' ? route.abort('failed') : route.fallback()));
    await open(page);
    await expect(page.getByRole('alert')).toContainText("Couldn't load your clients");
    await expect(page.getByRole('main')).not.toContainText(/on track|need you|Needs attention|No clients/);
    fail = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(card(page, 'Vikram Shah')).toBeVisible();
  });

  test('no clients', async ({ page }) => {
    coach.tables.users = coach.tables.users.filter((u) => u.role !== 'client');
    coach.tables.notifications = [];
    await open(page);
    await expect(queue(page)).toContainText('No clients yet');
    await expect(queue(page).getByRole('link', { name: 'Claim clients' })).toHaveAttribute('href', '/coach/claim');
    for (const label of ['Needs attention', 'Check-ins to review', 'Silent 3\\+ days', 'Ending in 14 days']) await expect(tile(page, label)).toContainText('0');
    await expect(week(page)).toContainText('Check-ins today—');
    await expect(week(page)).toContainText('Avg nutrition score—');
    await expect(week(page)).toContainText('Roster consistency—');
    await expect(week(page)).not.toContainText('of 0');
    await expect(page.getByRole('main')).not.toContainText(/on track|Nice work/);
  });

  test('nobody needs them', async ({ page }) => {
    coach.tables.users = coach.tables.users.filter((u) => u.role !== 'client' || u.id === designClient('Priya').id);
    await open(page);
    await expect(queue(page)).toContainText("Everyone's on track. Nice work.");
    await expect(queue(page).getByRole('link', { name: 'Go to Clients' })).toHaveAttribute('href', '/coach/clients');
    await expect(page.getByText('Nothing is waiting for you today')).toBeVisible();
    await expect(tile(page, 'Needs attention')).toContainText('Nobody right now');
    await expect(tile(page, 'Check-ins to review')).toContainText('All caught up');
  });

  test('at 390 wide a long answer is cut in its chip and nothing scrolls sideways', async ({ page }) => {
    const long = `Left knee ${'hurts badly on every deep squat and lunge '.repeat(6)}${'x'.repeat(80)}`.trim();
    const vikram = designClient('Vikram').id;
    coach.tables.weekly_check_ins = coach.tables.weekly_check_ins.map((row) => (row.user_id === vikram ? { ...row, joint_pain: long } : row));
    coach.tables.users = coach.tables.users.map((u) => (u.id === vikram ? { ...u, profile_data: { goal: `Strength ${'and more '.repeat(20)}` } } : u));
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const chip = card(page, 'Vikram Shah').getByTitle(`Joint pain: ${long}`);
    await expect(chip).toBeVisible();
    expect(await chip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await page.getByRole('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const box = (await chip.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    for (const control of await card(page, 'Karan Malhotra').locator('a, button').all()) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test('the coach lands on Today from /, and the sidebar’s Today clears the client they were viewing', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/coach\/today$/);
    await expect(nav(page, 'Today')).toHaveAttribute('aria-current', 'page');
    const viewed = () => page.evaluate(() => sessionStorage.getItem('dawnage_viewed_user_id'));
    await page.evaluate((id) => sessionStorage.setItem('dawnage_viewed_user_id', id), designClient('Asha').id);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect.poll(viewed).toBeNull();
    await expect(nav(page, 'Claim clients')).toBeVisible();
    await nav(page, 'Clients').click();
    await nav(page, 'Today').click();
    await expect(page).toHaveURL(/\/coach\/today$/);
  });
});

test.describe('as an admin viewing a coach', () => {
  let errors: string[] = [];
  let writes: unknown[] = [];
  let reads: string[] = [];
  test.beforeEach(async ({ page }) => {
    errors = await pageErrors(page);
    reads = [];
    await page.clock.setFixedTime(NOW);
    await page.setViewportSize({ width: 1440, height: 900 });
    const fake = await fakeSupabase(page, 'admin');
    writes = fake.writes;
    designRoster(fake.tables);
    page.on('request', (request) => { if (request.url().includes('/rest/v1/notifications') && request.url().includes('user_id=')) reads.push(request.url()); });
    await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
  });
  test.afterEach(() => { expect(errors).toEqual([]); expect(writes).toEqual([]); });

  test('“View as coach” opens their Today, greeted by the coach’s name, without reading anybody’s alerts', async ({ page }) => {
    await page.goto('/admin/coaches');
    await page.getByRole('row').filter({ hasText: 'Riya Menon' }).click();
    await expect(page).toHaveURL(/\/coach\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Good morning, Riya' })).toBeVisible();
    await expect(card(page, 'Vikram Shah')).toBeVisible();
    await expect(activity(page)).toContainText('Only Riya can see their alerts.');
    await expect(activity(page).getByRole('listitem')).toHaveCount(0);
    expect(reads).toEqual([]);
    await page.goto('/');
    await expect(page).toHaveURL(/\/coach\/today$/);
  });

  test('from the admin dashboard too', async ({ page }) => {
    await page.goto('/admin/dashboard');
    await page.getByRole('main').getByText('Riya Menon', { exact: true }).click();
    await expect(page).toHaveURL(/\/coach\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Good morning, Riya' })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('dawnage_viewed_coach_id'))).toBe(COACH_ID);
  });
});
