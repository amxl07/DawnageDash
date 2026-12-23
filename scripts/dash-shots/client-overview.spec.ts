/** The client page's Overview and Weekly feedback tabs. */
import { expect, test, type Page } from '@playwright/test';
import { FAKE_SUPABASE } from './fake-supabase';
import { ASHA_ID, authSession, isoDate } from './fixtures';
import { coachPage } from './meal-page';
import { allReviewed, latestWeekly, nothingYet, overviewDesign } from './overview-data';

const coach = coachPage();
test.beforeEach(() => overviewDesign(coach.tables));

const overview = `/clients/${ASHA_ID}/overview`;
const feedback = `/clients/${ASHA_ID}/feedback`;
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const weeklyCard = (page: Page) => card(page, 'Latest weekly check-in');
const markButtons = (page: Page) => page.getByRole('button', { name: 'Mark reviewed' });
const feedbackTab = (page: Page) => page.getByRole('tab', { name: /^Weekly feedback/ });
const notices = (page: Page) => page.getByRole('region', { name: /^Notifications/ });
const marks = () => coach.writes.filter((w) => w.table === 'rpc/mark_weekly_reviewed').map((w) => w.body);
const RPC = `${FAKE_SUPABASE}/rest/v1/rpc/mark_weekly_reviewed`;
const rows = (page: Page) => page.locator('h3[data-orientation]');
const signInAs = async (page: Page, role: 'admin' | 'client') => {
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession(role));
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(authSession(role).user) }));
};
const open = async (page: Page, path = overview) => {
  await page.goto(path);
  await expect(page.getByText(path === overview ? 'Wins this week' : 'in total')).toBeVisible();
};

test('each card shows Asha’s own facts', async ({ page }) => {
  await open(page);
  const weight = card(page, 'Weight');
  await expect(weight).toContainText('Morning weight from daily check-ins · 8 weeks');
  await expect(weight).toContainText(/\d\d(\.\d)?\s*kg/);
  await expect(weight).toContainText(/−\d+\.\d kg in 30 days/);
  await expect(weight.getByRole('img', { name: /^Morning weight went from .* to .*, \d+ weights$/ })).toBeVisible();
  await expect(weight.getByTestId('weight-last')).toHaveCount(1);
  const adherence = card(page, 'Adherence');
  await expect(adherence).toContainText('Average per week, last 4 weeks');
  await expect(adherence).toContainText(/Daily check-ins\d\.\d \/ 7/);
  await expect(adherence).toContainText(/Workouts\d\.\d \/ 3/);
  await expect(adherence).toContainText(/Nutrition score\d\.\d \/ 10/);
  const weekly = weeklyCard(page);
  await expect(weekly).toContainText(/Week of \d+ December · sent \w+day \d+ Dec, 7:40 pm/);
  await expect(weekly).toContainText('To review');
  await expect(weekly).toContainText('Bench up 2.5 kg, squats felt strong.');
  await expect(weekly).toContainText('Mostly. One dinner out with friends.');
  await expect(weekly).toContainText('Good · 4 / 10');
  await expect(weekly).toContainText('None · None');
  const plans = card(page, 'Current plans');
  await expect(plans).toContainText('Beginner gym · 3 days');
  await expect(plans).toContainText('Updated 3 days ago');
  await expect(plans).toContainText('1,564 of 1,600 kcal');
  await expect(plans).toContainText('141 g of 150 g protein');
  await expect(plans).toContainText('9 g under');
  await expect(plans).toContainText('Creatine 5 g daily');
  const today = card(page, "Today's check-in");
  for (const label of ['Weight', 'Sleep', 'Energy', 'Stress', 'Workout', 'Nutrition']) await expect(today.getByText(label, { exact: true })).toBeVisible();
  const progress = card(page, 'Progress');
  await expect(progress).toContainText(/Waist since start[−+]?\d+(\.\d)? cm/);
  await expect(progress).toContainText('Last measured');
  await expect(progress.getByRole('img', { name: 'Front' })).toHaveCount(2);
  await expect(progress).toContainText(/Week \d+ · \d+ \w{3}/);
});

test('every link on the Overview leads where it says', async ({ page }) => {
  for (const [name, path] of [['See all weekly check-ins', 'feedback'], ['Edit the training plan', 'training'], ['Edit the meal plan', 'nutrition'], ['Open progress', 'progress']]) {
    await open(page);
    await page.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/${ASHA_ID}/${path}$`));
  }
});

test('Mark reviewed on the Overview: the time as stored, the chip at once, the older ones, the dot, Today and Clients', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await route.fallback(); });
  await open(page);
  await expect(page.getByRole('tab', { name: 'Weekly feedback, a check-in to review' })).toBeVisible();
  const upTo = latestWeekly(coach.tables)[0].created_at;
  await markButtons(page).focus();
  await page.keyboard.press('Enter');
  // Before the answer is there:
  await expect(weeklyCard(page)).toContainText('Reviewed');
  await expect(weeklyCard(page)).not.toContainText('To review');
  await expect(markButtons(page)).toHaveCount(0);
  await expect(weeklyCard(page).getByRole('heading')).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Weekly feedback', exact: true })).toBeVisible();
  release();
  await expect.poll(marks).toEqual([{ p_client: ASHA_ID, p_up_to: upTo }]);
  await feedbackTab(page).click();
  await expect(page.getByText('in total')).toBeVisible();
  await expect(markButtons(page)).toHaveCount(0);
  await expect(page.getByRole('main').getByText('Reviewed', { exact: true })).toHaveCount(latestWeekly(coach.tables).length);
  await page.locator('nav a[href="/coach/clients"]').first().click();
  const asha = page.getByRole('row', { name: /Asha Rao/ });
  await expect(asha).toContainText('Reviewed');
  await expect(asha).not.toContainText('To review');
  await page.locator('nav a[href="/coach/today"]').first().click();
  await expect(page.getByRole('heading', { name: /Good / })).toBeVisible();
  await expect(page.getByRole('link', { name: /Review check-in.*Asha/ })).toHaveCount(0);
});

test('a check-in that arrives while the coach is reading stays “To review”', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  await open(page);
  const [seen] = latestWeekly(coach.tables);
  coach.tables.weekly_check_ins = [...coach.tables.weekly_check_ins, { ...seen, id: '00000000-0000-4000-8000-0000000000cc', created_at: `${isoDate(0)}T09:00:00.000005+05:30`, weekly_wins: 'Sent just now' }];
  await markButtons(page).click();
  await expect.poll(marks).toEqual([{ p_client: ASHA_ID, p_up_to: seen.created_at }]);
  await expect(weeklyCard(page)).toContainText('Sent just now');
  await expect(weeklyCard(page)).toContainText('To review');
});

test('a mark that fails goes back, with a message, and the button takes the focus again', async ({ page }) => {
  await page.route(RPC, (route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ message: 'no' }) })));
  await open(page);
  await markButtons(page).click();
  await expect(notices(page)).toContainText("Couldn't mark it reviewed");
  await expect(notices(page)).toContainText('Try again in a moment.');
  await expect(weeklyCard(page)).toContainText('To review');
  await expect(markButtons(page)).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Weekly feedback, a check-in to review' })).toBeVisible();
});

test('Weekly feedback: newest open, every answer, and marking an older one leaves the newer to review', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  const [newest, second] = latestWeekly(coach.tables);
  coach.tables.weekly_check_ins = coach.tables.weekly_check_ins.map((r) => (r.id === newest.id ? { ...r, step_count: 'about 8000' } : r));
  await open(page, feedback);
  await expect(page.getByRole('heading', { name: "Asha's weekly check-ins" })).toBeVisible();
  const total = latestWeekly(coach.tables).length;
  await expect(page.getByText(`${total} in total`)).toBeVisible();
  await expect(rows(page)).toHaveCount(total);
  await expect(rows(page).first().getByRole('button')).toHaveAttribute('aria-expanded', 'true');
  await expect(rows(page).nth(1).getByRole('button')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('main')).toContainText('about 8000');
  await expect(page.getByRole('main')).not.toContainText('NaN');
  await expect(page.getByText('Also marks the older ones.')).toHaveCount(total - 1);
  await markButtons(page).nth(1).click();
  await expect.poll(marks).toEqual([{ p_client: ASHA_ID, p_up_to: second.created_at }]);
  await expect(rows(page).first()).toContainText('To review');
  await expect(rows(page).nth(1)).toContainText('Reviewed');
  await expect(rows(page).nth(1).getByRole('button')).toBeFocused();
  await expect(markButtons(page)).toHaveCount(1);
  await expect(page.getByText('Also marks the older ones.')).toHaveCount(0);
});

test('nothing to review: no button and no dot', async ({ page }) => {
  allReviewed(coach.tables);
  await open(page);
  await expect(weeklyCard(page)).toContainText('Reviewed');
  await expect(markButtons(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Weekly feedback', exact: true })).toBeVisible();
});

const FAILURES: [what: string, table: string, part: string, card: string][] = [
  ['the weight', 'daily_check_ins', 'select=date%2Cmorning_weight&', 'Weight'],
  ['adherence', 'daily_check_ins', 'nutrition_score', 'Adherence'],
  ["today's check-in", 'daily_check_ins', 'limit=1&order=date.desc', "Today's check-in"],
  ['the weekly check-in', 'weekly_check_ins', 'select=*', 'Latest weekly check-in'],
  ["whether it's reviewed", 'weekly_check_in_reviews', 'client_id', 'Latest weekly check-in'],
  ['the meal plan', 'meal_plans', 'select=*', 'Current plans'],
  ['progress', 'body_measurements', 'waist', 'Progress'],
];
for (const [what, table, part, name] of FAILURES) {
  test(`${what} can’t be read: it says so, the other cards stay, and Retry reads it`, async ({ page }) => {
    let fail = true;
    await page.route(`${FAKE_SUPABASE}/rest/v1/${table}?*`, (route) => {
      const url = new URL(route.request().url());
      const query = `${url.search}&`;
      const wanted = part === 'limit=1&order=date.desc' ? url.searchParams.get('limit') === '1' && url.searchParams.get('order')!.startsWith('date.desc') : decodeURIComponent(query).includes(decodeURIComponent(part));
      return fail && wanted && route.request().method() === 'GET' ? route.abort('failed') : route.fallback();
    });
    await page.goto(overview);
    const alert = page.getByRole('main').getByRole('alert').filter({ hasText: `Couldn't load ${what}` });
    await expect(alert).toBeVisible();
    for (const other of ['Weight', 'Adherence', 'Latest weekly check-in', 'Current plans', "Today's check-in", 'Progress']) {
      if (other !== name) await expect(card(page, other)).toBeVisible();
    }
    if (table === 'weekly_check_in_reviews') {
      await expect(weeklyCard(page)).not.toContainText('To review');
      await expect(markButtons(page)).toHaveCount(0);
    }
    fail = false;
    await alert.getByRole('button', { name: 'Retry' }).click();
    await expect(alert).toHaveCount(0);
    await expect(card(page, name)).toBeVisible();
  });
}

test('a client with nothing: calm words everywhere', async ({ page }) => {
  nothingYet(coach.tables);
  await page.goto(overview);
  await expect(card(page, 'Weight')).toContainText('No weights yet');
  await expect(card(page, 'Latest weekly check-in')).toContainText('No weekly check-in yet');
  await expect(card(page, 'Current plans')).toContainText('No training plan yet');
  await expect(card(page, 'Current plans')).toContainText('No meal plan yet');
  await expect(card(page, 'Current plans')).toContainText('None set');
  await expect(card(page, "Today's check-in")).toContainText('No check-ins yet');
  await expect(card(page, 'Progress')).toContainText('No measurements yet');
  await expect(card(page, 'Progress')).toContainText('No photos yet');
  await expect(card(page, 'Adherence')).toContainText('Daily check-ins0.0 / 7');
  await expect(card(page, 'Adherence')).toContainText('Nutrition score—');
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|Invalid|Infinity/);
  await feedbackTab(page).click();
  await expect(page.getByRole('main')).toContainText('No weekly check-in yet');
});

test('no check-in today: the latest one, with its date', async ({ page }) => {
  coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((r) => !(r.user_id === ASHA_ID && r.date === isoDate(0)));
  await open(page);
  const today = card(page, "Today's check-in");
  await expect(today).toContainText('No check-in yet today');
  await expect(today).toContainText(/Last check-in: \w+day \d+ Dec/);
  await expect(today).toContainText('Weight');
});

test('an admin opens a client: the same Overview', async ({ page }) => {
  await signInAs(page, 'admin');
  await open(page);
  await expect(weeklyCard(page)).toContainText('To review');
  await expect(markButtons(page)).toBeVisible();
});

// The shots build sends a client's sign-in to the new app. A role that is neither coach's nor admin's gets the same pages a client
// gets without that setting, so their own page can be opened.
test('a client’s own weekly feedback: their words, no chips, and no request for reviews', async ({ page }) => {
  const session = authSession('client');
  const user = { ...session.user, app_metadata: { ...session.user.app_metadata, role: 'trial' }, user_metadata: { ...session.user.user_metadata, role: 'trial' } };
  await page.addInitScript((value) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(value)), { ...session, user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(user) }));
  const asked: string[] = [];
  page.on('request', (request) => { if (request.url().includes('weekly_check_in_reviews')) asked.push(request.url()); });
  await page.goto('/weekly-feedback');
  await expect(page.getByText(/Viewing My's weekly check-ins/)).toBeVisible();
  await page.getByRole('button', { name: /Week \d+ Submitted/ }).first().click();
  await expect(page.locator('body')).toContainText('Bench up 2.5 kg, squats felt strong.');
  await expect(page.locator('body')).not.toContainText(/To review|Not reviewed|Reviewed|Mark reviewed/);
  expect(asked).toEqual([]);
});

test('390 wide with very long answers: nothing scrolls sideways', async ({ page }) => {
  const long = 'Averylongwordwithoutanyspaces'.repeat(8);
  const [newest] = latestWeekly(coach.tables);
  coach.tables.weekly_check_ins = coach.tables.weekly_check_ins.map((r) => (r.id === newest.id
    ? { ...r, weekly_wins: long, nutrition_adherence: long, joint_pain: long, step_count: long, training_questions: long, feedback: long } : r));
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [overview, feedback]) {
    await open(page, path);
    await expect(page.getByRole('main')).toContainText(long);
    expect(await page.evaluate(() => Math.max(...Array.from(document.querySelectorAll('main, main *'), (el) => (el.closest('[role=tablist]') ? 0 : el.getBoundingClientRect().right)))), path).toBeLessThanOrEqual(390);
  }
});
