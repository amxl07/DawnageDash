/** The client page's Overview and Weekly feedback tabs. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FAKE_SUPABASE } from './fake-supabase';
import { ASHA_ID, authSession, isoDate, NOW } from './fixtures';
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

const values = async (scope: Locator) => scope.locator('dt').evaluateAll((terms) => terms.map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]));

test('each card shows Asha’s own facts', async ({ page }) => {
  await open(page);
  const weight = card(page, 'Weight');
  await expect(weight.getByRole('paragraph').filter({ hasText: 'kg' })).toHaveText('68.1kg−2.4 kg in 30 days');
  await expect(weight.getByRole('img', { name: 'Morning weight went from 72.2 kg on 25 Oct to 68.1 kg on 19 Dec, 51 weights' })).toBeVisible();
  await expect(weight.getByTestId('weight-last')).toHaveCount(1);
  await expect(card(page, 'Adherence')).toContainText('Average per week, last 4 weeks');
  await expect.poll(() => values(card(page, 'Adherence'))).toEqual([['Daily check-ins', '6.5 / 7'], ['Workouts', '4.8 / 3'], ['Nutrition score', '6.8 / 10']]);
  const weekly = weeklyCard(page);
  await expect(weekly).toContainText('Week of 13 December · sent Thursday 17 Dec, 7:40 pm');
  await expect(weekly).toContainText('To review');
  await expect.poll(() => values(weekly)).toEqual([['Wins this week', 'Bench up 2.5 kg, squats felt strong.'], ['Followed the meal plan', 'Mostly. One dinner out with friends.'],
    ['Overall feeling · stress', 'Good · 4 / 10'], ['Joint pain · missed sessions', 'None · None']]);
  const plans = card(page, 'Current plans');
  for (const text of ['Beginner gym · 3 days', 'Updated 3 days ago', '1,564 of 1,600 kcal', '141 g of 150 g protein', '9 g under', 'Creatine 5 g daily']) await expect(plans).toContainText(text);
  const today = card(page, "Today's check-in");
  await expect(today).toContainText('Saturday, 9:10 pm');
  await expect.poll(() => values(today)).toEqual([['Weight', '68.1 kg'], ['Sleep', '7.8 h'], ['Energy', 'High'], ['Stress', 'Low'], ['Workout', 'Done'], ['Nutrition', '6 / 10']]);
  const progress = card(page, 'Progress');
  await expect.poll(() => values(progress)).toEqual([['Waist since start', '−3.3 cm'], ['Last measured', '17 Dec']]);
  await expect(progress.getByRole('img', { name: 'Front' })).toHaveCount(2);
  await expect(progress.locator('figcaption')).toHaveText(['Week 5 · 19 Nov', 'Week 9 · 17 Dec']);
});

const asha = () => coach.tables.users.find((u) => u.id === ASHA_ID)!;
const changeAsha = (values: Record<string, unknown>) => { coach.tables.users = coach.tables.users.map((u) => (u.id === ASHA_ID ? { ...u, ...values } : u)); };

test('a renewed client’s photo weeks are the header’s weeks; a photo from before the package has only its date', async ({ page }) => {
  changeAsha({ package_start_date: isoDate(14) });
  await open(page);
  await expect(page.getByTestId('client-header')).toContainText('Week 3 of');
  await expect(card(page, 'Progress').locator('figcaption')).toHaveText(['19 Nov', 'Week 2 · 17 Dec']);
});

test('a client whose package starts later: “Starts …”, and no numbers', async ({ page }) => {
  nothingYet(coach.tables);
  changeAsha({ package_start_date: isoDate(-10) });
  await page.goto(overview);
  const adherence = card(page, 'Adherence');
  await expect(adherence).toContainText('Starts 29 Dec');
  await expect.poll(() => values(adherence)).toEqual([['Daily check-ins', '—'], ['Workouts', '—'], ['Nutrition score', '—']]);
  expect(await adherence.locator('[aria-hidden] > div').evaluateAll((bars) => bars.filter((bar) => bar.getBoundingClientRect().width > 0).length)).toBe(0);
});

const header = (page: Page) => page.getByTestId('client-header');

test('a renewal that starts later: the header says when, and a client who checks in keeps their averages', async ({ page }) => {
  changeAsha({ package_start_date: isoDate(-10) });
  await open(page);
  await expect(header(page)).toContainText('Package starts 29 Dec');
  await expect(header(page)).not.toContainText(/Week \d+ of/);
  await expect(card(page, 'Adherence')).toContainText('Average per week, last 4 weeks');
  await expect.poll(() => values(card(page, 'Adherence'))).toEqual([['Daily check-ins', '6.5 / 7'], ['Workouts', '4.8 / 3'], ['Nutrition score', '6.8 / 10']]);
});

test('the header’s weight waits with a skeleton, and says when it can’t be read', async ({ page }) => {
  let fail = () => {};
  const held = new Promise<void>((resolve) => { fail = resolve; });
  await page.route((url) => url.pathname.endsWith('/daily_check_ins') && url.searchParams.get('morning_weight') === 'not.is.null', async (route) => {
    await held;
    await route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"no"}' });
  });
  await page.goto(overview);
  const weight = header(page).locator('dt', { hasText: 'Weight' }).locator('xpath=following-sibling::dd');
  await expect(weight.getByTestId('header-weight-loading')).toBeVisible();
  await expect(weight).not.toContainText('—');
  fail();
  await expect(weight).toHaveText("Couldn't read");
});

test('a photo read that fails is not “no photos”: no status from half the facts', async ({ page }) => {
  await page.route((url) => url.pathname.endsWith('/weekly_progress_photos') && url.searchParams.get('select') === 'id,user_id,date', (route) =>
    route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"no"}' }));
  await page.goto(overview);
  await expect(header(page)).toContainText('Week 9 of 26');
  await expect(page.getByRole('alert').filter({ hasText: "Couldn't load adherence" })).toBeVisible();
  await expect(header(page)).not.toContainText(/On track|Watch|Needs attention|No progress photos/);
});

test('a client who started this week: “Since …”', async ({ page }) => {
  changeAsha({ package_start_date: isoDate(3), created_at: `${isoDate(3)}T09:00:00+05:30` });
  coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((r) => r.user_id !== ASHA_ID || String(r.date) >= isoDate(3));
  await open(page);
  await expect(card(page, 'Adherence').getByText('Since 16 Dec', { exact: true })).toBeVisible();
});

test('measurements without a waist: not “No measurements yet”', async ({ page }) => {
  coach.tables.body_measurements = coach.tables.body_measurements.map((r) => (r.user_id === ASHA_ID ? { ...r, waist: null } : r));
  await open(page);
  const progress = card(page, 'Progress');
  await expect(progress).toContainText('No waist measurement yet');
  await expect(progress).toContainText('Last measured17 Dec');
  await expect(progress).not.toContainText('No measurements yet');
});

const oneOldWeight = () => {
  coach.tables.daily_check_ins = [
    ...coach.tables.daily_check_ins.map((r) => (r.user_id === ASHA_ID ? { ...r, morning_weight: null } : r)).filter((r) => r.user_id !== ASHA_ID || r.date !== isoDate(77)),
    { id: '00000000-0000-4000-8000-0000000000dd', user_id: ASHA_ID, date: isoDate(77), morning_weight: 71.2, created_at: `${isoDate(77)}T07:00:00+05:30` },
  ];
};

test('a weight from long ago: the header and the Weight card say the same', async ({ page }) => {
  oneOldWeight();
  await open(page);
  const weight = card(page, 'Weight');
  await expect(weight).toContainText('71.2kg');
  await expect(weight).toContainText('Last weighed 3 Oct');
  await expect(weight).toContainText('No weights in the last 8 weeks');
  const header = page.getByTestId('client-header');
  await expect(header).toContainText('71.2 kg');
  await expect(header).toContainText('Not enough data');
  await expect(header).toContainText('Last weighed 3 Oct');
});

test('the assessment plan is called what it is', async ({ page }) => {
  changeAsha({ active_workout_plan: JSON.stringify({ level: 'Beginner', workoutType: 'ASSESSMENT', subCategory: '5_DAY_PLAN', daysPerWeek: 5 }) });
  await open(page);
  await expect(card(page, 'Current plans')).toContainText('Assessment plan · 5 days');
  await expect(card(page, 'Current plans')).toContainText('Given to every new client, not made for them.');
});

test('a meal without numbers: no total, and the meal is named as the builder names it', async ({ page }) => {
  coach.tables.meal_plans = coach.tables.meal_plans.map((r) => (r.user_id === ASHA_ID && r.meal_type === 'Mid Morning Snack' ? { ...r, calories: null } : r));
  await open(page);
  const plans = card(page, 'Current plans');
  await expect(plans).toContainText('Mid-morning snack lists no calories, so there’s no total.');
  await expect(plans).toContainText('Target 1,600 kcal');
  await expect(plans).not.toContainText('of 1,600 kcal');
});

test('a check-in from over two weeks ago reads “Not reviewed”', async ({ page }) => {
  await open(page, feedback);
  await expect(rows(page).nth(2)).toContainText('Not reviewed');
  await expect(rows(page).nth(1)).toContainText('To review');
});

test('every link on the Overview leads where it says', async ({ page }) => {
  for (const [name, path] of [['See all weekly check-ins', 'feedback'], ['Edit the training plan', 'training'], ['Edit the meal plan', 'nutrition'], ['Open progress', 'progress']]) {
    await open(page);
    await page.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/${ASHA_ID}/${path}$`));
  }
});

/** From now on reads of these tables wait; the writes don't. */
const holdReads = async (page: Page, table: string) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`${FAKE_SUPABASE}/rest/v1/${table}?*`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await held;
    await route.fallback();
  });
  return () => release();
};
const holdMark = async (page: Page, fail = false) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    await held;
    return fail ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ message: 'no' }) }) : route.fallback();
  });
  return () => release();
};
const nav = (page: Page, path: string) => page.locator(`nav a[href="${path}"]`).first().click();
const ashaRow = (page: Page) => page.getByRole('row', { name: /Asha Rao/ });

test('Mark reviewed on the Overview: the time as stored, the chip at once, the older ones, the dot, Today and Clients', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  // Today and Clients have been read before the mark.
  await page.goto('/coach/today');
  const tile = page.locator('a[href="/coach/clients?view=to_review"]').filter({ hasText: 'Check-ins to review' }).locator('span.text-4xl');
  await expect(tile).toHaveText(/^[1-9]\d*$/);
  const waiting = Number(await tile.textContent());
  await nav(page, '/coach/clients');
  await expect(ashaRow(page)).toContainText('To review');
  await ashaRow(page).getByRole('link', { name: 'Asha Rao' }).click();
  await expect(page.getByText('Wins this week')).toBeVisible();
  const release = await holdMark(page);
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
  // Their own reads of the reviews don't answer: what they show is what the mark left them.
  await holdReads(page, 'weekly_check_in_reviews');
  await nav(page, '/coach/clients');
  await expect(ashaRow(page)).toContainText('Reviewed');
  await expect(ashaRow(page)).not.toContainText('To review');
  await nav(page, '/coach/today');
  await expect(tile).toHaveText(String(waiting - 1));
});

test('a slow mark stays marked on the other tab, with no second button; then it lands', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  const release = await holdMark(page);
  await open(page);
  await markButtons(page).click();
  await page.getByRole('link', { name: 'See all weekly check-ins' }).click();
  await expect(page.getByText('in total')).toBeVisible();
  await page.waitForTimeout(300);   // the tab has read the reviews again, and the mark isn't saved yet
  await expect(page.getByRole('main').getByText('Reviewed', { exact: true })).toHaveCount(latestWeekly(coach.tables).length);
  await expect(markButtons(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Weekly feedback', exact: true })).toBeVisible();
  release();
  await expect.poll(marks).toHaveLength(1);
  await page.waitForTimeout(300);
  await expect(markButtons(page)).toHaveCount(0);
});

test('a slow mark that fails after the coach changed tabs: the chips go back there, with the message', async ({ page }) => {
  const release = await holdMark(page, true);
  await open(page);
  await markButtons(page).click();
  await page.getByRole('link', { name: 'See all weekly check-ins' }).click();
  await expect(page.getByText('in total')).toBeVisible();
  await expect(markButtons(page)).toHaveCount(0);
  release();
  await expect(notices(page)).toContainText(DROPPED);
  await expect(markButtons(page)).toHaveCount(latestWeekly(coach.tables).length);
  await expect(rows(page).first()).toContainText('To review');
});

test('two activations before the page draws again send one mark, and the other buttons wait', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  const release = await holdMark(page);
  await open(page, feedback);
  // Both clicks in one go: no button is disabled yet, so only the guard in `mark` stands between them.
  await markButtons(page).nth(1).evaluate((button: HTMLElement) => { button.click(); button.click(); });
  await expect(markButtons(page)).toHaveCount(1);
  await expect(markButtons(page)).toBeDisabled();
  release();
  await expect(markButtons(page)).toBeEnabled();
  expect(marks()).toHaveLength(1);
});

const REFUSED = "Only Asha's coach or an admin can mark this reviewed.";
const DROPPED = "Couldn't mark it reviewed. Check your connection and try again.";
const retry = (page: Page) => notices(page).getByRole('button', { name: 'Retry' });
const reviewsNow = () => coach.tables.weekly_check_in_reviews;

test('mark reviewed clears this and older check-ins', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  const older = latestWeekly(coach.tables).slice(2);
  coach.tables.weekly_check_in_reviews = [...reviewsNow(), ...older.map((c) => ({ weekly_check_in_id: c.id, client_id: ASHA_ID }))];
  await open(page, feedback);
  for (const n of [0, 1]) await expect(rows(page).nth(n)).toContainText('To review');
  const answer = page.waitForResponse((r) => r.url() === RPC && r.request().method() === 'POST');
  await markButtons(page).first().click();
  expect(await (await answer).json()).toBe(2);
  for (const n of [0, 1]) await expect(rows(page).nth(n).getByText('Reviewed', { exact: true })).toBeVisible();
  await page.reload();
  for (const n of [0, 1]) await expect(rows(page).nth(n).getByText('Reviewed', { exact: true })).toBeVisible();
});

test('a refused or offline Mark reviewed puts the chip back', async ({ page, context }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  const before = reviewsNow();
  const upTo = latestWeekly(coach.tables)[0].created_at;
  for (const [n, way] of (['refused', 'dropped', 'offline'] as const).entries()) {
    coach.tables.weekly_check_in_reviews = before;
    await open(page);
    await expect(markButtons(page)).toBeVisible();
    coach.faults.markReviewed = way === 'refused' ? 'refuse' : 'drop';
    if (way === 'offline') await context.setOffline(true);
    await markButtons(page).click();
    await expect(notices(page), way).toContainText("Asha Rao's weekly check-in");
    await expect(notices(page), way).toContainText(way === 'refused' ? REFUSED : DROPPED);
    await expect(weeklyCard(page).getByText('To review', { exact: true }), way).toBeVisible();
    await expect(retry(page)).toBeVisible();
    coach.faults.markReviewed = undefined;
    await context.setOffline(false);
    if (n === 0) {
      await page.waitForTimeout(6000);   // longer than a passing message stays
      await page.keyboard.press('F8');
      for (let tab = 0; tab < 3 && !(await retry(page).evaluate((b) => b === document.activeElement)); tab++) await page.keyboard.press('Tab');
      await expect(retry(page)).toBeFocused();
      await page.keyboard.press('Enter');
    } else await retry(page).click();
    await expect(weeklyCard(page).getByText('Reviewed', { exact: true }), way).toBeVisible();
    await expect(retry(page)).toHaveCount(0);
    await expect.poll(marks).toHaveLength(n + 1);
    expect(marks()[n]).toEqual({ p_client: ASHA_ID, p_up_to: upTo });
  }
});

test('Retry marks the same check-in for the same client, also after the coach has opened another one', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  const upTo = latestWeekly(coach.tables)[0].created_at;
  await open(page);
  coach.faults.markReviewed = 'drop';
  await markButtons(page).click();
  await expect(retry(page)).toBeVisible();
  coach.faults.markReviewed = undefined;
  await nav(page, '/coach/clients');
  await page.getByRole('row').getByRole('link', { name: 'Priya Nair', exact: true }).click();
  await expect(page.getByTestId('client-header')).toContainText('Priya Nair');
  await expect(notices(page)).toContainText("Asha Rao's weekly check-in");
  await retry(page).click();
  await expect.poll(marks).toEqual([{ p_client: ASHA_ID, p_up_to: upTo }]);
});

test('Retry goes away once a mark works, whichever button made it', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  await open(page, feedback);
  coach.faults.markReviewed = 'drop';
  await markButtons(page).first().click();
  await expect(retry(page)).toBeVisible();
  coach.faults.markReviewed = undefined;
  await markButtons(page).first().click();
  await expect.poll(marks).toHaveLength(1);
  await expect(retry(page)).toHaveCount(0);
});

test('signing out takes the message with it, and a mark that fails afterwards says nothing', async ({ page }) => {
  const signOut = async () => {
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);
  };
  await open(page);
  coach.faults.markReviewed = 'drop';
  await markButtons(page).click();
  await expect(retry(page)).toBeVisible();
  await signOut();
  await expect(retry(page)).toHaveCount(0);
  await expect(page.getByText("Asha Rao's weekly check-in")).toHaveCount(0);

  coach.faults.markReviewed = undefined;
  await open(page);
  const release = await holdMark(page, true);
  await markButtons(page).click();
  await signOut();
  const failed = page.waitForResponse((r) => r.url() === RPC && r.status() === 500);
  release();
  await failed;
  await page.waitForTimeout(300);
  await expect(page.getByText("Asha Rao's weekly check-in")).toHaveCount(0);
});

test('without a name: “their”, and “Weekly check-in”', async ({ page }) => {
  changeAsha({ full_name: null });
  await open(page, feedback);
  coach.faults.markReviewed = 'refuse';
  await markButtons(page).first().click();
  await expect(notices(page)).toContainText('Only their coach or an admin can mark this reviewed.');
  await expect(notices(page).getByText('Weekly check-in', { exact: true })).toBeVisible();
});

for (const [where, path] of [['the Overview', overview], ['the Clients page', '/coach/clients']]) {
  test(`a review made elsewhere shows on ${where} when the coach comes back to the tab`, async ({ page }) => {
    await page.goto(path);
    const chip = path === overview ? weeklyCard(page) : ashaRow(page);
    await expect(chip).toContainText('To review');
    await page.waitForLoadState('networkidle');
    coach.tables.weekly_check_in_reviews = [...reviewsNow(), ...latestWeekly(coach.tables).map((c) => ({ weekly_check_in_id: c.id, client_id: ASHA_ID }))];
    await page.clock.setFixedTime(new Date(NOW.getTime() + 61_000));
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await expect(chip).toContainText('Reviewed');
    await expect(chip).not.toContainText('To review');
  });
}

test('a failed mark in the Weekly feedback tab: the message, the chip and the button are back, with the focus', async ({ page }) => {
  const release = await holdMark(page, true);
  await open(page, feedback);
  await markButtons(page).nth(1).click();
  await expect(rows(page).nth(1)).toContainText('Reviewed');
  await holdReads(page, 'weekly_check_in_reviews');
  release();
  await expect(notices(page)).toContainText(DROPPED);
  await expect(rows(page).nth(1)).toContainText('To review');
  await expect(markButtons(page)).toHaveCount(latestWeekly(coach.tables).length);
  await expect(markButtons(page).nth(1)).toBeFocused();
});

for (const [where, path] of [['the Overview', overview], ['the Weekly feedback tab', feedback]]) {
  test(`a mark that fails on ${where} leaves the focus where the coach has gone meanwhile`, async ({ page }) => {
    const release = await holdMark(page, true);
    await open(page, path);
    await markButtons(page).first().click();
    const elsewhere = page.getByRole('link', { name: 'Message on WhatsApp' });
    await elsewhere.focus();
    release();
    await expect(notices(page)).toContainText(DROPPED);
    await expect(markButtons(page).first()).toBeVisible();
    await page.waitForTimeout(200);
    await expect(elsewhere).toBeFocused();
  });
}

test('each Mark reviewed says which week it is for, and only the newest one is the main action', async ({ page }) => {
  await open(page, feedback);
  await expect(markButtons(page).nth(0)).toHaveAccessibleDescription('Week of 13 December');
  await expect(markButtons(page).nth(1)).toHaveAccessibleDescription('Week of 6 December');
  await expect(markButtons(page).nth(0)).toHaveClass(/bg-primary/);
  await expect(markButtons(page).nth(1)).not.toHaveClass(/bg-primary/);
});

test('390 wide: the open tab is in view in its strip, on opening and on change, and the page doesn’t move', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const inStrip = () => page.getByRole('tab', { selected: true }).evaluate((tab) => {
    const [t, strip] = [tab.getBoundingClientRect(), tab.parentElement!.getBoundingClientRect()];
    return t.left >= strip.left - 1 && t.right <= strip.right + 1;
  });
  const moved = () => page.evaluate(() => [window.scrollX, window.scrollY, document.querySelector('main')!.scrollTop]);
  await open(page, feedback);
  await expect.poll(inStrip).toBe(true);
  expect(await moved()).toEqual([0, 0, 0]);
  await page.getByRole('tab', { name: 'Profile' }).dispatchEvent('click');
  await expect(page.getByRole('tab', { name: 'Profile', selected: true })).toBeVisible();
  await expect.poll(inStrip).toBe(true);
  expect(await moved()).toEqual([0, 0, 0]);
});

test('a check-in that arrives while the coach is reading stays “To review”', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  await open(page);
  await page.waitForLoadState('networkidle');   // every first read is in: what the card shows is what the coach is reading
  const [seen] = latestWeekly(coach.tables);
  coach.tables.weekly_check_ins = [...coach.tables.weekly_check_ins, { ...seen, id: '00000000-0000-4000-8000-0000000000cc', created_at: `${isoDate(0)}T09:00:00.000005+05:30`, weekly_wins: 'Sent just now' }];
  await markButtons(page).click();
  await expect.poll(marks).toEqual([{ p_client: ASHA_ID, p_up_to: seen.created_at }]);
  await expect(weeklyCard(page)).toContainText('Sent just now');
  await expect(weeklyCard(page)).toContainText('To review');
});

test('a mark that fails goes back, with a message, and the button takes the focus again', async ({ page }) => {
  const release = await holdMark(page, true);
  await open(page);
  await markButtons(page).click();
  await expect(weeklyCard(page)).not.toContainText('To review');
  // Nothing is read again: the chip comes back by itself.
  await holdReads(page, 'weekly_check_in_reviews');
  release();
  await expect(notices(page)).toContainText(DROPPED);
  await expect(notices(page)).toContainText("Asha Rao's weekly check-in");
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
  const answers = rows(page).first().locator('xpath=..');
  await expect(answers.getByRole('heading', { level: 3 }).filter({ hasNotText: 'Week of' })).toHaveText(['Weekly overview', 'Nutrition', 'Training', 'Wellbeing', 'Client feedback']);
  await expect.poll(() => values(answers)).toEqual([
    ['Overall feeling', 'Good'], ['Weekly wins', 'Bench up 2.5 kg, squats felt strong.'],
    ['Adherence', 'Mostly. One dinner out with friends.'], ['Digestion', 'Good'], ['Enjoying meals', 'Yes'], ['Hunger', 'Manageable'],
    ['Progress', 'Yes'], ['Enjoying', 'Yes'], ['Missed sessions', 'None'], ['Joint pain', 'None'], ['Average steps', 'about 8000'],
    ['Recovery issues', 'No'], ['Water (L)', '3'], ['Stress', '4/10'], ['Overall experience', 'Very good'],
    ['Suggestions', 'Feeling stronger. Dinner portions are filling.'],
  ]);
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

test('no check-in today: the latest one, with its date and its values', async ({ page }) => {
  coach.tables.daily_check_ins = coach.tables.daily_check_ins.filter((r) => !(r.user_id === ASHA_ID && r.date === isoDate(0)));
  await open(page);
  const today = card(page, "Today's check-in");
  await expect(today).toContainText('No check-in yet today');
  await expect(today).toContainText('Last check-in: Friday 18 Dec');
  await expect.poll(() => values(today)).toEqual([['Weight', '68.2 kg'], ['Sleep', '7.2 h'], ['Energy', 'Steady'], ['Stress', 'Manageable'], ['Workout', 'Rest day'], ['Nutrition', '7 / 10']]);
});

test('an admin opens a client: the same Overview', async ({ page }) => {
  await signInAs(page, 'admin');
  await open(page);
  await expect(weeklyCard(page)).toContainText('To review');
  await expect(markButtons(page)).toBeVisible();
});

// The shots build sends a client's sign-in to the new app. A role that is neither coach's nor admin's gets the same pages a client
// gets without that setting, so their own pages can be opened.
const signInAsClient = async (page: Page) => {
  const session = authSession('client');
  const user = { ...session.user, app_metadata: { ...session.user.app_metadata, role: 'trial' }, user_metadata: { ...session.user.user_metadata, role: 'trial' } };
  await page.addInitScript((value) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(value)), { ...session, user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(user) }));
};

test('a client’s own weekly feedback: their words, no chips, and no request for reviews', async ({ page }) => {
  await signInAsClient(page);
  const asked: string[] = [];
  page.on('request', (request) => { if (request.url().includes('weekly_check_in_reviews')) asked.push(request.url()); });
  await page.goto('/weekly-feedback');
  await expect(page.getByText(/Viewing My's weekly check-ins/)).toBeVisible();
  await page.getByRole('button', { name: /Week \d+ Submitted/ }).first().click();
  await expect(page.locator('body')).toContainText('Bench up 2.5 kg, squats felt strong.');
  await expect(page.locator('body')).not.toContainText(/To review|Not reviewed|Reviewed|Mark reviewed/);
  expect(asked).toEqual([]);
});

test('the old Dashboard that clients keep at “/” still opens, with its weight chart and week numbers', async ({ page }) => {
  await signInAsClient(page);
  await page.goto('/');
  await expect(page.getByTestId('card-weight-chart')).toContainText('Weight Trend');
  await expect(page.getByTestId('card-weight-chart').locator('.recharts-line-curve')).toHaveCount(1);
  await expect(page.getByText(/Day \d+ • Week \d+/).first()).toBeVisible();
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
