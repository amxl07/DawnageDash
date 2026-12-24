/** A client's Check-ins tab: what a coach sees, what a client can still do, and what isn't made up. */
import { expect, test, type Page } from '@playwright/test';
import { ASHA_ID, authSession, isoDate } from './fixtures';
import { coachPage } from './meal-page';

const coach = coachPage();
const tab = `/clients/${ASHA_ID}/check-ins`;
const trends = (page: Page) => page.getByTestId('card-checkin-trends');
const weeks = (page: Page) => page.getByRole('table');
const ashasRows = () => coach.tables.daily_check_ins.filter((r) => r.user_id === ASHA_ID);
const dropDay = (date: string) => { coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((r) => !(r.user_id === ASHA_ID && r.date === date)); };
const setDay = (date: string, over: Record<string, unknown>) => {
  coach.tables.daily_check_ins = coach.tables.daily_check_ins.map((r) => (r.user_id === ASHA_ID && r.date === date ? { ...r, ...over } : r));
};

// The shots build sends a client's sign-in to the new app. A role that is neither coach's nor admin's gets the same pages a client
// gets without that setting, so their own pages can be opened.
const signInAsClient = async (page: Page) => {
  const session = authSession('client');
  const user = { ...session.user, app_metadata: { ...session.user.app_metadata, role: 'trial' }, user_metadata: { ...session.user.user_metadata, role: 'trial' } };
  await page.addInitScript((value) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(value)), { ...session, user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(user) }));
};

test('a coach: Asha by name, no add button, and a row opens nothing', async ({ page }) => {
  await page.goto(tab);
  await expect(page.getByTestId('text-checkins-title')).toHaveText('Check-ins');
  await expect(page.getByRole('heading', { level: 2, name: 'Check-ins' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText("Asha's daily check-ins");
  await expect(weeks(page).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /log .*check-in|the check-in for/i })).toHaveCount(0);
  await weeks(page).first().getByRole('row').nth(1).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The newest week first, its days oldest to newest, today last.
  await expect(weeks(page).first().locator('tbody th').last()).toHaveText('Average');
  await expect(weeks(page).first().locator('tbody tr').nth(-2)).toContainText('Sat 19 Dec');
  await expect(page.getByRole('heading', { level: 3, name: /–19 Dec$/ })).toBeVisible();
});

test('words with their numbers, a missed day in its place, and a column for every fact', async ({ page }) => {
  setDay(isoDate(1), { energy_level: 7, stress_level: 8, hunger_level: 9, digestion: 'diarrhea', workout_status: 'no' });
  dropDay(isoDate(3));
  await page.goto(tab);
  const table = weeks(page).first();
  const day = table.getByRole('row').filter({ hasText: 'Fri 18 Dec' });
  for (const words of ['Good 7', 'Elevated 8', 'Very hungry 9', 'Unsettled', 'Not today']) await expect(day).toContainText(words);
  await expect(table.getByRole('row').filter({ hasText: 'Wed 16 Dec' })).toContainText('No check-in');
  await expect(table.getByRole('columnheader')).toHaveCount(13);
});

for (const width of [1440, 1280, 1024]) {
  test(`${width} wide: the page doesn’t scroll sideways, and the table ${width > 1024 ? 'fits' : 'scrolls in its own box'}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(tab);
    await expect(weeks(page).first()).toBeVisible();
    const sizes = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      const over = (el: Element) => el.scrollWidth - el.clientWidth;
      // A cell whose words don't fit its column spills over its neighbour.
      const spilt = Array.from(document.querySelectorAll('table th, table td')).filter((cell) => over(cell) > 1).map((cell) => cell.textContent);
      return { page: over(main), tables: Math.max(...Array.from(document.querySelectorAll('table'), (t) => over(t.parentElement!))), spilt };
    });
    expect(sizes.page).toBe(0);
    expect(sizes.spilt).toEqual([]);
    if (width > 1024) expect(sizes.tables).toBe(0);
  });
}

test('390 wide: a missed day is there as one line, and nothing scrolls sideways', async ({ page }) => {
  dropDay(isoDate(3));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(tab);
  const missed = page.getByRole('listitem').filter({ hasText: 'Wed 16 Dec' });
  await expect(missed).toContainText('No check-in');
  await expect(missed.locator('dl')).toHaveCount(0);
  expect(await page.evaluate(() => { const main = document.querySelector('main')!; return main.scrollWidth - main.clientWidth; })).toBe(0);
});

test('the chart draws a day without a weight as a gap, never as 0 kg', async ({ page }) => {
  dropDay(isoDate(3));
  setDay(isoDate(2), { morning_weight: null });
  await page.goto(tab);
  const weights = ashasRows().flatMap((r) => (r.morning_weight ? [Number(r.morning_weight)] : []));
  const chart = trends(page).getByRole('img', { name: /^Morning weight/ });
  await expect(chart).toHaveAccessibleName(new RegExp(`lowest ${Math.min(...weights)} kg, highest ${Math.max(...weights)} kg`));
  const ticks = await chart.locator('.recharts-yAxis .recharts-cartesian-axis-tick').allTextContents();
  expect(Math.min(...ticks.map(Number))).toBeGreaterThan(60);
  await expect(chart.locator('.recharts-line-curve')).toHaveCount(1);
  await page.getByTestId('tab-wellness').click();
  await expect(trends(page).getByRole('list', { name: 'Legend' })).toHaveText('Sleep, hStress, out of 10Energy, out of 10Water, l');
  await page.getByTestId('tab-activity').click();
  await expect(trends(page).getByRole('img', { name: /^Daily steps/ })).toBeVisible();
});

test('a failed read says so, and Retry reads again', async ({ page }) => {
  // The page's own read; the header's reads of the same table go through.
  const own = (url: URL) => url.pathname.endsWith('/daily_check_ins') && url.searchParams.get('select') === '*' && url.searchParams.get('order') === 'date.desc' && !url.searchParams.has('limit');
  await page.route(own, (route) => route.abort('failed'));
  await page.goto(tab);
  const alert = page.getByRole('alert').filter({ hasText: "Couldn't load Asha's check-ins" });
  await expect(alert).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('No check-ins yet');
  await page.unroute(own);
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(weeks(page).first()).toBeVisible();
});

test('a client with no check-ins: the coach is told whose are missing', async ({ page }) => {
  coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((r) => r.user_id !== ASHA_ID);
  await page.goto(tab);
  await expect(page.getByRole('main')).toContainText("Asha hasn't sent a daily check-in.");
  await expect(page.getByRole('button', { name: /log .*check-in|the check-in for/i })).toHaveCount(0);
});

test('a client’s own page: their words, and they can still add one and edit one', async ({ page }) => {
  coach.allow('daily_check_ins');
  await signInAsClient(page);   // Asha herself
  dropDay(isoDate(0));
  await page.goto('/check-ins');
  await expect(page.getByRole('heading', { level: 1, name: 'Check-ins' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Your daily check-ins');
  await expect(page.getByRole('main')).not.toContainText('Asha');
  await page.getByRole('button', { name: 'Log check-in' }).click();
  await expect(page.getByRole('dialog', { name: 'Daily Check-In' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Edit the check-in for Fri 18 Dec' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Edit Check-In' });
  await expect(dialog).toBeVisible();
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toHaveCount(0);
  expect(coach.writes.map((w) => [w.table, w.method, (w.body as { date: string }).date])).toEqual([['daily_check_ins', 'PATCH', '2026-12-18']]);
});
