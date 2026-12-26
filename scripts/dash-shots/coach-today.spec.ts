/** The coach's Today page: who needs them, what each card does, and what it says when there is nothing to show. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FAKE_SUPABASE, fakeSupabase } from './fake-supabase';
import { ADMIN_ID, COACH_ID, NOW, authSession } from './fixtures';
import { coachPage } from './meal-page';
import { pageErrors } from './page-errors';
import { addNotCurrent, designClient, designRoster, DHRUV, ISHAAN, ZOYA } from './today-data';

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
    const button = karan.getByRole('button', { name: /^(Mark reviewed|Marking…)$/ });
    // Two activations before the page draws again: one request.
    await button.evaluate((b: HTMLElement) => { b.focus(); b.click(); b.click(); });
    await expect(button).toHaveText('Marking…');
    await expect(button).toBeDisabled();
    await expect(button).toBeFocused();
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

  for (const reread of ['held', 'lost'] as const) {
    test(`after the answer the card follows at once, also while reading the roster again is ${reread}`, async ({ page }) => {
      coach.allow('rpc/mark_weekly_reviewed');
      await open(page);
      await page.route(/\/rest\/v1\/(weekly_check_in_reviews|weekly_check_ins)\b/, (route) => (reread === 'lost' ? route.abort('failed') : new Promise<void>(() => {})));
      const karan = card(page, 'Karan Malhotra');
      await karan.getByRole('button', { name: 'Mark reviewed' }).click();
      await expect.poll(() => coach.writes.length).toBe(1);
      await expect(karan.getByRole('button', { name: /^(Mark reviewed|Marking…)$/ })).toHaveCount(0);
      await expect(karan).not.toContainText('Weekly check-in to review');
      expect(coach.writes).toHaveLength(1);
    });
  }

  test('after a Retry that works the button doesn’t come back while the roster is read again', async ({ page }) => {
    coach.allow('rpc/mark_weekly_reviewed');
    await open(page);
    const karan = card(page, 'Karan Malhotra');
    const retry = page.getByRole('region', { name: /^Notifications/ }).getByRole('button', { name: 'Retry' });
    coach.faults.markReviewed = 'drop';
    await karan.getByRole('button', { name: 'Mark reviewed' }).click();
    await expect(retry).toBeVisible();
    expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.waitForLoadState('networkidle');   // the reads that follow a failure are in
    await page.route(/\/rest\/v1\/(weekly_check_in_reviews|weekly_check_ins)\b/, () => new Promise<void>(() => {}));
    coach.faults.markReviewed = undefined;
    await retry.click();
    await expect.poll(() => coach.writes.length).toBe(1);
    await expect(karan.getByRole('button', { name: /^(Mark reviewed|Marking…)$/ })).toHaveCount(0);
    await expect(karan).not.toContainText('Weekly check-in to review');
  });

  test('two clients called Asha: each failure keeps its own Retry', async ({ page }) => {
    coach.allow('rpc/mark_weekly_reviewed');
    const karan = designClient('Karan').id;
    coach.tables.users = coach.tables.users.map((u) => (u.id === karan ? { ...u, full_name: 'Asha Menon' } : u));
    await open(page);
    const notices = page.getByRole('region', { name: /^Notifications/ });
    const retries = notices.getByRole('button', { name: 'Retry' });
    coach.faults.markReviewed = 'drop';
    for (const [n, name] of ['Asha Rao', 'Asha Menon'].entries()) {
      await card(page, name).getByRole('button', { name: 'Mark reviewed' }).click();
      await expect(retries).toHaveCount(n + 1);
    }
    await expect(notices).toContainText("Asha Rao's weekly check-in");
    await expect(notices).toContainText("Asha Menon's weekly check-in");
    coach.faults.markReviewed = undefined;
    await notices.locator('li').filter({ hasText: "Asha Rao's" }).getByRole('button', { name: 'Retry' }).click();
    await notices.locator('li').filter({ hasText: "Asha Menon's" }).getByRole('button', { name: 'Retry' }).click();
    await expect.poll(() => coach.writes.map((w) => (w.body as { p_client: string }).p_client).sort()).toEqual([designClient('Asha').id, karan].sort());
    await expect(retries).toHaveCount(0);
  });

  test('a mark on its way shows on the Clients page at once, and goes back when it fails', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`${FAKE_SUPABASE}/rest/v1/rpc/mark_weekly_reviewed`, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await held;
      await route.abort('failed');
    });
    await open(page);
    await card(page, 'Karan Malhotra').getByRole('button', { name: 'Mark reviewed' }).click();
    await nav(page, 'Clients').click();
    const row = page.getByRole('row', { name: /Karan Malhotra/ });
    await expect(row.getByText('Reviewed', { exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^To review/ })).toHaveText('To review3');
    release();
    await expect(row.getByText('To review', { exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^To review/ })).toHaveText('To review4');
  });

  test('a refused or offline Mark reviewed: the card and its chip stay, the message, and Retry', async ({ page, context }) => {
    coach.allow('rpc/mark_weekly_reviewed');
    const before = coach.tables.weekly_check_in_reviews;
    const karan = card(page, 'Karan Malhotra');
    const notices = page.getByRole('region', { name: /^Notifications/ });
    const retry = notices.getByRole('button', { name: 'Retry' });
    for (const [n, way] of (['refused', 'dropped', 'offline'] as const).entries()) {
      coach.tables.weekly_check_in_reviews = before;
      await open(page);
      coach.faults.markReviewed = way === 'refused' ? 'refuse' : 'drop';
      if (way === 'offline') await context.setOffline(true);
      const button = karan.getByRole('button', { name: 'Mark reviewed' });
      await button.click();
      await expect(notices, way).toContainText("Karan Malhotra's weekly check-in");
      await expect(notices, way).toContainText(way === 'refused' ? "Only Karan's coach or an admin can mark this reviewed." : "Couldn't mark it reviewed. Check your connection and try again.");
      await expect(karan, way).toContainText('Weekly check-in to review');
      await expect(button).toBeEnabled();
      coach.faults.markReviewed = undefined;
      await context.setOffline(false);
      await retry.click();
      await expect(karan, way).not.toContainText('Weekly check-in to review');
      await expect(retry).toHaveCount(0);
      expect(coach.writes.map((w) => w.body)).toEqual(Array.from({ length: n + 1 }, () => ({ p_client: designClient('Karan').id, p_up_to: STAMP })));
    }
  });

  test('Renew package starts the new term where the current one ends', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await card(page, 'Neha Kapoor').getByRole('button', { name: 'Renew package' }).click();
    const dialog = page.getByRole('dialog', { name: 'Renew package: Neha Kapoor' });
    await expect(dialog).toHaveAccessibleDescription('The current package ends on 24 December.');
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
    const notices = page.getByRole('region', { name: /^Notifications/ });
    await expect(notices).toContainText('Package updated');
    await expect(notices).toContainText('Neha Kapoor: Student Package, 1 month.');
  });

  test('a client whose package ended 5 days ago stays on Today until it is renewed', async ({ page }) => {
    coach.allow('users');
    const priya = designClient('Priya').id;
    // On track with nothing to review, so only the package puts them here.
    coach.tables.users = coach.tables.users.map((u) => (u.id === priya ? { ...u, package_duration: 1, package_start_date: '2026-11-14' } : u));
    await open(page);
    await page.getByRole('button', { name: /^Show \d+ more$/ }).click();
    const lapsed = card(page, 'Priya Nair');
    await expect(lapsed).toContainText('On track');
    await expect(lapsed).toContainText('Package ended Mon 14 Dec');
    await expect(page.getByText('7 clients need you today · 4 weekly check-ins to review')).toBeVisible();
    await expect(tile(page, 'Ending in 14 days')).toHaveText(/Ending in 14 days1Neha Kapoor · 24 Dec/);
    await lapsed.getByRole('button', { name: 'Renew package' }).click();
    const dialog = page.getByRole('dialog', { name: 'Renew package: Priya Nair' });
    await expect(dialog).toHaveAccessibleDescription('The current package ended on 14 December.');
    await expect(dialog.getByRole('textbox')).toHaveValue('14-12-2026');
    await dialog.getByRole('button', { name: 'Renew package' }).click();
    await expect(dialog).toHaveCount(0);
    expect(coach.writes).toEqual([{ table: 'users', method: 'PATCH', body: { package_type: 'elite', package_duration: 1, package_start_date: '2026-12-14' } }]);
    await expect(lapsed).toHaveCount(0);
    await expect(page.getByText('6 clients need you today · 4 weekly check-ins to review')).toBeVisible();
    await expect(tile(page, 'Ending in 14 days')).toContainText('1');
  });

  /** A client of the design whose card leaves the queue once reviewed, like Asha's and Sana's. */
  const awaitingReview = (first: string) => {
    const id = designClient(first).id;
    coach.tables.weekly_check_in_reviews = coach.tables.weekly_check_in_reviews.filter((r) => r.client_id !== id);
  };
  const newTerm = (page: Page) => page.getByRole('dialog', { name: 'Renew package: Neha Kapoor' });
  const openRenewal = async (page: Page) => { await card(page, 'Neha Kapoor').getByRole('button', { name: 'Renew package' }).click(); };
  const notices = (page: Page) => page.getByRole('region', { name: /^Notifications/ });
  const hold = () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    return { held, release: () => release() };
  };

  for (const size of [{ width: 1280, height: 640 }, { width: 390, height: 660 }]) {
    test(`on a ${size.width}×${size.height} window every part of the renewal dialog can be reached`, async ({ page }) => {
      coach.allow('users');
      coach.tables.users = coach.tables.users.map((u) => (u.id === designClient('Neha').id ? { ...u, package_duration: 1, package_start_date: '2026-11-24' } : u));
      await page.setViewportSize(size);
      await open(page);
      await openRenewal(page);
      const dialog = newTerm(page);
      const reach = async (part: Locator) => {
        await part.scrollIntoViewIfNeeded();
        await expect(part).toBeInViewport({ ratio: 1 });
        return part;
      };
      await reach(dialog.getByRole('heading', { name: 'Renew package: Neha Kapoor' }));
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      await (await reach(dialog.getByRole('button', { name: 'Close' }))).click();
      await expect(dialog).toHaveCount(0);
      await openRenewal(page);
      await (await reach(dialog.getByRole('button', { name: 'Cancel' }))).click();
      await expect(dialog).toHaveCount(0);
      await openRenewal(page);
      await (await reach(dialog.getByRole('button', { name: 'Renew package' }))).click();
      await expect(dialog).toHaveCount(0);
      expect(coach.writes).toHaveLength(1);
    });
  }

  test('an edited start date is what is saved, and the dialog’s sentence stays true', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await openRenewal(page);
    const date = newTerm(page).getByRole('textbox');
    await date.fill('02-01-2027');
    await date.blur();
    await expect(newTerm(page)).toHaveAccessibleDescription('The current package ends on 24 December.');
    await newTerm(page).getByRole('button', { name: 'Renew package' }).click();
    await expect(newTerm(page)).toHaveCount(0);
    expect(coach.writes.at(-1)).toMatchObject({ body: { package_start_date: '2027-01-02' } });
  });

  test('a package that has ended by the time the dialog opens says so', async ({ page }) => {
    await open(page);
    await page.clock.setFixedTime(new Date('2026-12-30T04:45:00Z'));
    await openRenewal(page);
    await expect(newTerm(page)).toHaveAccessibleDescription('The current package ended on 24 December.');
  });

  test('a renewal for a client who has moved to another coach is not reported as saved', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await openRenewal(page);
    const neha = designClient('Neha').id;
    coach.tables.users = coach.tables.users.map((u) => (u.id === neha ? { ...u, coach_id: ADMIN_ID } : u));
    await newTerm(page).getByRole('button', { name: 'Renew package' }).click();
    // The open dialog hides the rest of the page from roles, the toast with it.
    const said = page.getByRole('region', { name: /^Notifications/, includeHidden: true });
    await expect(said).toContainText("Couldn't update the package");
    await expect(said).toContainText('Try again in a moment.');
    await expect(said).not.toContainText('Package updated');
    await expect(newTerm(page)).toBeVisible();
    // The roster is read again: Neha has left the queue behind the dialog.
    await expect(page.getByRole('region', { name: 'Needs you', includeHidden: true }).getByRole('article', { name: 'Neha Kapoor', includeHidden: true })).toHaveCount(0);
    await newTerm(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(queue(page).getByRole('heading', { name: 'Needs you' })).toBeFocused();
  });

  test('a renewal saved for a client who had already left the queue: focus goes to the heading', async ({ page }) => {
    coach.allow('users');
    await open(page);
    await openRenewal(page);
    const neha = designClient('Neha').id;
    const move = (to: string) => { coach.tables.users = coach.tables.users.map((u) => (u.id === neha ? { ...u, coach_id: to } : u)); };
    move(ADMIN_ID);
    await newTerm(page).getByRole('button', { name: 'Renew package' }).click();
    await expect(page.getByRole('region', { name: 'Needs you', includeHidden: true }).getByRole('article', { name: 'Neha Kapoor', includeHidden: true })).toHaveCount(0);
    move(COACH_ID);   // the save works this time, and the new term takes Neha out of the queue for good
    coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((c) => c.user_id !== neha);
    coach.tables.users = coach.tables.users.map((u) => (u.id === neha ? { ...u, package_start_date: null } : u));
    await newTerm(page).getByRole('button', { name: 'Renew package' }).click();
    await expect(newTerm(page)).toHaveCount(0);
    await expect(queue(page).getByRole('heading', { name: 'Needs you' })).toBeFocused();
  });

  test('a refused mark whose card then leaves: the focus it held goes to the next card', async ({ page }) => {
    await open(page);
    const karan = designClient('Karan').id;
    coach.tables.users = coach.tables.users.map((u) => (u.id === karan ? { ...u, coach_id: ADMIN_ID } : u));
    await card(page, 'Karan Malhotra').getByRole('button', { name: 'Mark reviewed' }).press('Enter');
    await expect(card(page, 'Karan Malhotra')).toHaveCount(0);
    await expect(card(page, 'Rahul Iyer').locator('a, button').first()).toBeFocused();
  });

  test('the dialog stays while the renewal is being saved', async ({ page }) => {
    coach.allow('users');
    const save = hold();
    await page.route(`${FAKE_SUPABASE}/rest/v1/users*`, async (route) => { if (route.request().method() === 'PATCH') await save.held; await route.fallback(); });
    await open(page);
    await openRenewal(page);
    await newTerm(page).getByRole('button', { name: 'Renew package' }).click();
    await expect(newTerm(page).getByRole('button', { name: 'Renewing…' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await newTerm(page).getByRole('button', { name: 'Close' }).click();
    await expect(newTerm(page).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await page.waitForTimeout(500);
    await expect(newTerm(page)).toBeVisible();
    save.release();
    await expect(newTerm(page)).toHaveCount(0);
  });

  for (const order of [['Asha', 'Priya'], ['Priya', 'Asha']]) {
    test(`two quick marks, ${order[0]}’s answered first: focus goes to the card after the second`, async ({ page }) => {
      coach.allow('rpc/mark_weekly_reviewed');
      awaitingReview('Priya');
      const answers = { Asha: hold(), Priya: hold() } as Record<string, ReturnType<typeof hold>>;
      await page.route(`${FAKE_SUPABASE}/rest/v1/rpc/mark_weekly_reviewed`, async (route) => {
        if (route.request().method() === 'POST') await answers[route.request().postData()!.includes(designClient('Asha').id) ? 'Asha' : 'Priya'].held;
        await route.fallback();
      });
      await open(page);
      await page.getByRole('button', { name: /^Show / }).click();
      await card(page, 'Asha Rao').getByRole('button', { name: 'Mark reviewed' }).press('Enter');
      await card(page, 'Priya Nair').getByRole('button', { name: 'Mark reviewed' }).press('Enter');
      const full = { Asha: 'Asha Rao', Priya: 'Priya Nair' } as Record<string, string>;
      for (const who of order) {
        answers[who].release();
        await expect(card(page, full[who])).toHaveCount(0);
      }
      await expect(card(page, 'Sana Qureshi').getByRole('link', { name: 'Message' })).toBeFocused();
    });
  }

  test('after a mark that failed, a later change of that card leaves the focus alone', async ({ page }) => {
    await open(page);
    await page.route(`${FAKE_SUPABASE}/rest/v1/rpc/mark_weekly_reviewed`, (route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.abort('failed')));
    const reread = hold();
    await page.route(`${FAKE_SUPABASE}/rest/v1/weekly_check_in_reviews*`, async (route) => { await reread.held; await route.fallback(); });
    await card(page, 'Asha Rao').getByRole('button', { name: 'Mark reviewed' }).press('Enter');
    await expect(notices(page)).toContainText("Couldn't mark it reviewed");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    // Meanwhile it was reviewed somewhere else, as the roster that is being read again will say.
    const asha = designClient('Asha').id;
    coach.tables.weekly_check_in_reviews.push(...coach.tables.weekly_check_ins.filter((w) => w.user_id === asha).map((w) => ({ weekly_check_in_id: w.id, client_id: asha })));
    reread.release();
    await expect(card(page, 'Asha Rao')).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  test('a mark for a client who has moved away: the roster is read again and they leave', async ({ page }) => {
    await open(page);
    const karan = designClient('Karan').id;
    coach.tables.users = coach.tables.users.map((u) => (u.id === karan ? { ...u, coach_id: ADMIN_ID } : u));
    await card(page, 'Karan Malhotra').getByRole('button', { name: 'Mark reviewed' }).click();
    await expect(notices(page)).toContainText("Only Karan's coach or an admin can mark this reviewed.");
    await expect(card(page, 'Karan Malhotra')).toHaveCount(0);
  });

  test('no name in the greeting until the profile’s name is read', async ({ page }) => {
    const read = hold();
    await page.route(/\/rest\/v1\/users\?select=full_name&id=eq\./, async (route) => { await read.held; await route.fallback(); });
    await page.goto('/coach/today');
    await expect(card(page, 'Vikram Shah')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Good morning');
    read.release();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Good morning, Riya');
  });

  test('no name in the greeting when reading it fails', async ({ page }) => {
    await page.route(/\/rest\/v1\/users\?select=full_name&id=eq\./, (route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.abort('failed')));
    await page.goto('/coach/today');
    await expect(card(page, 'Vikram Shah')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Good morning');
  });

  test('at 390 wide a long e-mail stays inside its tile', async ({ page }) => {
    const email = `${'averylongclientaddress'.repeat(3)}@example.invalid`;
    const vikram = designClient('Vikram').id;
    coach.tables.users = coach.tables.users.map((u) => (u.id === vikram ? { ...u, full_name: null, email } : u));
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const box = tile(page, 'Needs attention');
    await expect(box).toContainText(email);
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.getByRole('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });

  test('each card’s controls are described by the client’s name', async ({ page }) => {
    await open(page);
    for (const [name, controls] of [['Vikram Shah', ['Message', 'Open client']], ['Karan Malhotra', ['Message', 'Review check-in', 'Mark reviewed']], ['Neha Kapoor', ['Renew package']]] as const) {
      for (const control of controls) await expect(card(page, name).getByText(control, { exact: true })).toHaveAccessibleDescription(name);
    }
  });

  for (const [who, sentence] of [[['Priya'], '1 client hasn\'t checked in for 3+ days.'], [['Priya', 'Neha'], '2 clients haven\'t checked in for 3+ days.']] as const) {
    test(`nobody in the queue but ${who.length} silent: said, with no praise`, async ({ page }) => {
      const ids = who.map((first) => designClient(first).id as string);
      coach.tables.users = coach.tables.users.filter((u) => u.role !== 'client' || ids.includes(u.id as string))
        .map((u) => (u.role === 'client' ? { ...u, package_duration: 12 } : u));
      coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((c) => String(c.date) <= '2026-12-16');
      await open(page);
      await expect(queue(page)).toContainText("Everyone's on track.");
      await expect(queue(page)).toContainText(sentence);
      await expect(queue(page)).not.toContainText('Nice work');
      await expect(queue(page).getByRole('link', { name: 'See who' })).toHaveAttribute('href', '/coach/clients?view=silent');
    });
  }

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
    await expect(nav(page, 'Claim clients')).toHaveCount(0);   // it is a button on Clients now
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
    await page.getByRole('main').getByRole('button', { name: 'View as coach Riya Menon' }).click();
    await expect(page).toHaveURL(/\/coach\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Good morning, Riya' })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('dawnage_viewed_coach_id'))).toBe(COACH_ID);
  });
});

test.describe('the message of a failed mark on a phone', () => {
  const coach = coachPage();
  test.beforeEach(() => { designRoster(coach.tables); });

  test('leaves the top bar in reach', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    coach.faults.markReviewed = 'drop';
    await card(page, 'Karan Malhotra').getByRole('button', { name: 'Mark reviewed' }).click();
    await expect(page.getByRole('region', { name: /^Notifications/ }).getByRole('button', { name: 'Retry' })).toBeVisible();
    await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('main')!.scrollTop = 0; });
    await page.waitForTimeout(500);   // it has slid in
    for (const name of ['Open menu', 'Search clients', /unread alerts/, 'Account menu']) {
      // trial: only asks whether a tap would reach it.
      await page.getByRole('button', { name }).first().click({ trial: true, timeout: 3000 });
    }
  });

  test('lies under the open menu, and works again once the menu is closed', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    coach.faults.markReviewed = 'drop';
    await card(page, 'Karan Malhotra').getByRole('button', { name: 'Mark reviewed' }).click();
    const retry = page.getByRole('region', { name: /^Notifications/ }).getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    await page.waitForTimeout(500);   // it has slid in
    await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.getByRole('dialog');
    await page.waitForTimeout(700);   // the menu has slid in
    // What is painted on top. While the menu is open the message ignores taps, so a plain hit test would look through it.
    const paintedOver = await page.evaluate(() => {
      const messages = [...document.querySelectorAll<HTMLElement>('[aria-label^="Notifications"] li')];
      messages.forEach((m) => { m.style.pointerEvents = 'auto'; });
      const drawer = document.querySelector('[role="dialog"]')!;
      const { left, right, top, bottom } = messages[0].getBoundingClientRect();
      const on = (x: number) => [top + 4, (top + bottom) / 2, bottom - 4].some((y) => messages[0].contains(document.elementFromPoint(x, y)));
      const found = { drawer: on((left + drawer.getBoundingClientRect().right) / 2), beside: on((drawer.getBoundingClientRect().right + right) / 2) };
      messages.forEach((m) => { m.style.pointerEvents = ''; });
      return found;
    });
    expect(paintedOver).toEqual({ drawer: false, beside: false });
    await menu.getByRole('link', { name: 'Clients', exact: true }).click({ timeout: 3000 });
    await expect(page).toHaveURL(/\/coach\/clients$/);
    await expect(menu).toHaveCount(0);
    coach.faults.markReviewed = undefined;
    coach.allow('rpc/mark_weekly_reviewed');
    const sent = page.waitForResponse((r) => r.url().includes('/rpc/mark_weekly_reviewed') && r.ok());
    await retry.click({ timeout: 3000 });
    await sent;
  });
});

for (const theme of ['light', 'dark'] as const) {
  for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]] as const) {
    test.describe(`current clients only, ${width} ${theme}`, () => {
      const coach = coachPage();
      const others = (page: Page) => page.getByRole('region', { name: 'Not on Today' });
      const COMING_BACK = 'They come back here when they check in, log a workout or renew.';
      test.beforeEach(async ({ page }) => {
        designRoster(coach.tables);
        await page.setViewportSize({ width, height });
        await page.addInitScript((t) => localStorage.setItem('dawnage-dash-theme', t), theme);
      });
      /** Nothing scrolls sideways, every link can be tapped, and the page is in the asked theme. */
      const fits = async (page: Page) => {
        expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(theme === 'dark');
        expect(await page.getByRole('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
        for (const link of await others(page).getByRole('link').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      };

      test('who never started or finished long ago is not in the queue, the tiles or this week', async ({ page }) => {
        addNotCurrent(coach.tables);
        await open(page);
        await expect(page.getByText('6 clients need you today · 4 weekly check-ins to review')).toBeVisible();
        for (const [label, count] of [['Needs attention', 2], ['Check-ins to review', 4], ['Silent 3\\+ days', 3], ['Ending in 14 days', 1]] as const) {
          await expect(tile(page, label)).toHaveText(new RegExp(`^${label}${count}\\D`));
        }
        await expect(week(page)).toContainText('Check-ins today2 of 8');
        await expect(week(page)).toContainText('Workouts logged16 of 31 planned');
        await page.getByRole('button', { name: 'Show 1 more' }).click();
        await expect(names(page)).toHaveText(['Vikram Shah', 'Karan Malhotra', 'Rahul Iyer', 'Neha Kapoor', 'Asha Rao', 'Sana Qureshi']);
        // Below the queue and its button, and quiet: it says how many, not who.
        const last = (await card(page, 'Sana Qureshi').boundingBox())!;
        expect((await others(page).boundingBox())!.y).toBeGreaterThanOrEqual(last.y + last.height);
        await expect(others(page)).toContainText(COMING_BACK);
        for (const { full_name } of [DHRUV, ISHAAN, ZOYA]) await expect(page.getByRole('main')).not.toContainText(String(full_name));
        await fits(page);
      });

      test('the two lines lead to their lists, and the numbers are the lengths of those lists', async ({ page }) => {
        addNotCurrent(coach.tables);
        await open(page);
        for (const [text, link, address, people] of [
          ["2 clients haven't started yet", "See who hasn't started yet", 'not_started', [ISHAAN, ZOYA]],
          ['1 client has finished', 'See who has finished', 'finished', [DHRUV]],
        ] as const) {
          const line = others(page).getByRole('listitem').filter({ hasText: text });
          await expect(line.getByText('See who', { exact: true })).toBeVisible();
          await line.getByRole('link', { name: link, exact: true }).click();
          await expect(page).toHaveURL(new RegExp(`/coach/clients\\?view=${address}$`));
          const listed = page.getByRole('main').getByRole('link', { name: /^(Dhruv|Ishaan|Zoya|Vikram|Asha) / });
          await expect(listed).toHaveText(people.map((p) => String(p.full_name)));
          await page.goBack();
          await expect(others(page)).toBeVisible();
        }
      });

      test('nobody is current', async ({ page }) => {
        coach.tables.users = coach.tables.users.filter((u) => u.role !== 'client');
        addNotCurrent(coach.tables);
        await open(page);
        await expect(queue(page)).toContainText('No active clients right now.');
        await expect(queue(page)).toContainText('Nobody on your list is in a program at the moment.');
        await expect(others(page)).toContainText("2 clients haven't started yet");
        await expect(others(page)).toContainText('1 client has finished');
        await expect(queue(page)).not.toContainText(/on track|Nice work|checked in for 3\+ days|No clients yet/);
        await expect(page.getByText('Nothing is waiting for you today')).toBeVisible();
        await expect(week(page)).toContainText('Check-ins today—');
        await fits(page);
      });

      test('everyone is current: no card about others', async ({ page }) => {
        await open(page);
        await expect(queue(page).getByRole('link', { name: 'All clients' })).toBeVisible();
        await expect(others(page)).toHaveCount(0);
        await expect(page.getByRole('main')).not.toContainText(COMING_BACK);
      });
    });
  }
}
