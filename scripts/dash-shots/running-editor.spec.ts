/** Making, changing and ending a running plan: the first step, the weeks, what is missing, copying, who else changed it, and leaving. */
import { expect, test, type Page } from '@playwright/test';
import { FAKE_SUPABASE } from './fake-supabase';
import { ASHA_ID, PRIYA_ID, RUNNING_PLAN, RUN_ID, RUN_LOGS, runAlert, type Row } from './fixtures';
import { coachPage } from './meal-page';

const coach = coachPage();
const running = (id: string) => `/clients/${id}/training?view=running`;
const button = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('button', { name, exact: typeof name === 'string' });
const view = (page: Page) => page.getByRole('region', { name: 'Running plan', exact: true });
const week = (page: Page, n: number) => button(page, new RegExp(`^Week ${n} ·`));
/** The fields of one run, in the open week that has it. */
const run = (page: Page, n: number, day: string) => page.getByRole('region', { name: new RegExp(`^Week ${n} ·`) }).getByRole('group', { name: `${day}'s run` });
const written = () => coach.writes.map((w) => `${w.method} ${w.table}`);
type Weeks = { note: string | null; runs: Row[] }[];
const planOfClient = (id: string) => coach.tables.running_plans.filter((p) => p.user_id === id);
const planOf = () => coach.tables.running_plans.find((p) => p.status === 'active') as Row & { weeks: Weeks };

const fill = async (page: Page, n: number, day: string, type: string, amount: string, unit?: 'min' | 'km') => {
  await run(page, n, day).getByLabel('Type').fill(type);
  await run(page, n, day).getByLabel('Length').fill(amount);
  if (unit) await run(page, n, day).getByLabel('Minutes or kilometres').selectOption(unit);
};
/** The first step for Priya, who has no plan. */
const setUp = async (page: Page, days: string[], weeks?: string) => {
  await page.goto(running(PRIYA_ID));
  await button(page, 'Create running plan').click();
  if (weeks) await page.getByLabel('Number of weeks').fill(weeks);
  for (const day of days) await button(page, day).click();
  await button(page, 'Set up weeks').click();
};
const change = async (page: Page) => {
  await page.goto(running(ASHA_ID));
  await button(page, 'Change plan').click();
  await expect(page.getByRole('heading', { name: 'Change running plan' })).toBeFocused();
};

test('an 8-week plan in two minutes', async ({ page }) => {
  coach.allow('rpc/start_running_plan');
  await page.goto(running(PRIYA_ID));
  await expect(view(page)).toContainText('No running plan yet');
  await button(page, 'Create running plan').click();
  const monday = page.getByLabel('First Monday');
  await expect(monday).toHaveValue('2026-12-21');   // next week's
  await expect(monday.getByRole('option')).toHaveCount(9);
  await expect(monday.getByRole('option').first()).toHaveText('Mon 14 Dec (this week)');
  await expect(page.getByLabel('Number of weeks')).toHaveValue('8');
  await expect(page.getByRole('main').getByRole('button', { pressed: true })).toHaveCount(0);
  await button(page, 'Tuesday').click();
  await button(page, 'Thursday').click();
  await button(page, 'Set up weeks').click();

  await expect(button(page, /^Week \d ·/)).toHaveCount(8);
  await expect(week(page, 1)).toContainText('Week 1 · 21–27 Dec');
  await expect(week(page, 1)).toHaveAttribute('aria-expanded', 'true');
  await expect(run(page, 1, 'Tuesday').getByLabel('Type')).toBeFocused();
  await fill(page, 1, 'Tuesday', 'Zone 2', '25');
  await run(page, 1, 'Tuesday').getByLabel('Intensity').fill('Easy enough to talk');
  await run(page, 1, 'Tuesday').getByLabel('Target effort').selectOption('4');
  await fill(page, 1, 'Thursday', 'Hill repeats', '7.5', 'km');   // any word
  await button(page, 'Copy week 1 to all weeks').click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);   // the others were empty
  await expect(page.getByRole('status').filter({ hasText: 'Copied to weeks 2 to 8' })).toBeVisible();
  await expect(page.getByText('Clients see it in the web app. The phone app shows it from its next version on.')).toBeVisible();
  await expect(page.getByText('Clients can\'t see running plans yet.')).toHaveCount(0);
  await expect(page.getByText('This ends the current plan.')).toHaveCount(0);
  await button(page, 'Publish').click();

  await expect(view(page)).toContainText('Starts Mon 21 Dec');
  await expect(view(page)).toContainText('Hill repeats');
  await expect(view(page).getByRole('heading', { name: 'Running plan' })).toBeFocused();
  expect(written()).toEqual(['POST rpc/start_running_plan']);
  const sent = coach.writes[0].body as { p_client: string; p_first_monday: string; p_weeks: Weeks; p_replaces: string | null };
  expect([sent.p_client, sent.p_first_monday, sent.p_weeks.length, sent.p_replaces]).toEqual([PRIYA_ID, '2026-12-21', 8, null]);
  const runs = sent.p_weeks.flatMap((w) => w.runs);
  expect(runs).toHaveLength(16);
  expect(new Set(runs.map((r) => r.id)).size).toBe(16);
  for (const r of runs) expect(r.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  for (const w of sent.p_weeks) {
    expect(w).toEqual({ note: null, runs: [
      { id: w.runs[0].id, day: 2, type: 'Zone 2', minutes: 25, km: null, intensity: 'Easy enough to talk', effort: 4, note: null },
      { id: w.runs[1].id, day: 4, type: 'Hill repeats', minutes: null, km: 7.5, intensity: null, effort: null, note: null },
    ] });
  }
});

test('the first step: what is missing, and a first Monday of one’s own', async ({ page }) => {
  await page.goto(running(PRIYA_ID));
  await button(page, 'Create running plan').click();
  await page.getByLabel('Number of weeks').fill('30');
  await button(page, 'Set up weeks').click();
  await expect(page.getByLabel('Number of weeks')).toBeFocused();
  await expect(page.getByRole('main')).toContainText('Give a whole number from 1 to 24');
  await expect(page.getByRole('main')).toContainText('Choose at least one day');
  await page.getByLabel('Number of weeks').fill('2');
  await expect(page.getByRole('main')).not.toContainText('Give a whole number');
  await page.getByLabel('First Monday').selectOption('2026-12-14');
  await button(page, 'Saturday').click();
  await button(page, 'Set up weeks').click();
  await expect(week(page, 1)).toContainText('14–20 Dec');
  await expect(button(page, /^Week \d ·/)).toHaveCount(2);
  // The day can still be changed here, and the weeks follow.
  await page.getByLabel('First Monday').selectOption('2026-12-28');
  await expect(week(page, 1)).toContainText('28 Dec – 3 Jan');
});

test('what is missing is said at its field, and the first one gets the focus', async ({ page }) => {
  coach.allow('rpc/start_running_plan');
  await setUp(page, ['Tuesday', 'Thursday'], '3');
  await fill(page, 1, 'Tuesday', 'Easy', '');
  await button(page, 'Publish').click();
  const tuesday = run(page, 1, 'Tuesday');
  await expect(tuesday.getByLabel('Length')).toBeFocused();
  await expect(tuesday.getByLabel('Length')).toHaveAccessibleDescription('Say how long or how far');
  await expect(run(page, 1, 'Thursday').getByLabel('Type')).toHaveAccessibleDescription('Say what kind of run it is');
  await expect(run(page, 3, 'Thursday').getByLabel('Type')).toHaveAccessibleDescription('Say what kind of run it is');   // the weeks that need something are open
  await expect(week(page, 2)).toContainText('To finish');
  expect(coach.writes).toEqual([]);

  await fill(page, 1, 'Tuesday', 'Easy', 'half an hour');
  await expect(tuesday).toContainText('Give whole minutes, from 1 to 600');
  await tuesday.getByLabel('Length').fill('30');
  await expect(tuesday).not.toContainText('Give whole minutes');
  await run(page, 1, 'Thursday').getByLabel('Day').selectOption('Tuesday');
  await expect(page.getByText('There is already a run on Tuesday').first()).toBeVisible();
  await page.getByRole('region', { name: /^Week 1 ·/ }).getByRole('button', { name: 'Remove run' }).last().click();
  await expect(page.getByText('There is already a run on Tuesday')).toHaveCount(0);
  await button(page, 'Copy week 1 to all weeks').click();
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('Starts Mon 21 Dec');
  expect((coach.writes[0].body as { p_weeks: Weeks }).p_weeks.map((w) => w.runs.length)).toEqual([1, 1, 1]);
});

test('a plan without any run', async ({ page }) => {
  await setUp(page, ['Tuesday'], '1');
  await expect(button(page, /^Copy week/)).toHaveCount(0);   // there is no other week
  await button(page, /^Remove run/).click();
  await button(page, 'Publish').click();
  await expect(page.getByText('Add at least one run')).toBeVisible();
  await expect(button(page, 'Add run')).toBeFocused();
  await button(page, 'Add run').click();
  await expect(run(page, 1, 'Monday').getByLabel('Type')).toBeFocused();   // the first free day
  for (let i = 0; i < 6; i++) await button(page, 'Add run').click();
  await expect(run(page, 1, 'Sunday')).toBeVisible();
  await expect(button(page, 'Add run')).toHaveCount(0);   // seven runs
});

test('weeks can be added and removed at the end', async ({ page }) => {
  await setUp(page, ['Tuesday'], '1');
  await expect(button(page, 'Remove last week')).toHaveCount(0);   // a plan has at least one
  await button(page, 'Add a week').click();
  await expect(run(page, 2, 'Tuesday').getByLabel('Type')).toBeFocused();   // on the days of the week before
  await button(page, 'Remove last week').click();
  await expect(button(page, /^Week \d ·/)).toHaveCount(1);
  await expect(button(page, 'Add a week')).toBeFocused();
  for (let i = 0; i < 23; i++) await button(page, 'Add a week').click();
  await expect(button(page, /^Week \d+ ·/)).toHaveCount(24);
  await expect(button(page, 'Add a week')).toHaveCount(0);
});

test('copy a week in the middle: it asks, and the logged run stays', async ({ page }) => {
  coach.allow('running_plans');
  // Asha has already done a run of week 3, on its Sunday.
  coach.tables.run_logs = [...RUN_LOGS, { ...RUN_LOGS[1], id: 'early', week_number: 3, run_id: RUN_ID(3, 2), planned: (RUNNING_PLAN.weeks as Weeks)[2].runs[1] }];
  await change(page);
  await expect(week(page, 2)).toHaveAttribute('aria-expanded', 'true');   // the current week
  await expect(button(page, 'Copy week 8 to later weeks')).toHaveCount(0);
  await button(page, 'Copy week 2 to later weeks').click();
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('This replaces the runs in weeks 3 to 8. Logged runs stay.');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(button(page, 'Copy week 2 to later weeks')).toBeFocused();
  await button(page, 'Copy week 2 to later weeks').click();
  await question.getByRole('button', { name: 'Replace runs' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Copied to weeks 3 to 8' })).toBeVisible();
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('Week 2 of 8');
  const [first, second, third, ...rest] = (coach.writes[0].body as { weeks: Weeks }).weeks;
  const was = RUNNING_PLAN.weeks as Weeks;
  expect([first, second]).toEqual(was.slice(0, 2));
  expect(third.runs[1]).toEqual(was[2].runs[1]);
  expect(third.runs[0]).toEqual({ ...was[1].runs[0], id: third.runs[0].id });
  expect(third.runs[0].id).not.toBe(was[1].runs[0].id);
  for (const w of rest) expect(w.runs.map((r) => [r.day, r.minutes, r.km])).toEqual([[2, 25, null], [7, null, 5]]);
});

test('a logged run is shown and can’t be changed, and neither can the first Monday', async ({ page }) => {
  await change(page);
  const card = page.getByRole('region', { name: /^Week 2 ·/ });
  await expect(card).toContainText('Tuesday · Zone 2');
  await expect(card).toContainText('Logged');
  await expect(run(page, 2, 'Tuesday')).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Remove run' })).toHaveCount(1);   // Sunday's
  await expect(page.getByLabel('First Monday')).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText('First Monday: Mon 7 Dec. It can\'t change once a run is logged.');
});

test('the last week with a logged run stays', async ({ page }) => {
  coach.tables.running_plans = [{ ...RUNNING_PLAN, weeks: (RUNNING_PLAN.weeks as Weeks).slice(0, 3) }];
  await change(page);
  await button(page, 'Remove last week').click();
  await expect(button(page, /^Week \d ·/)).toHaveCount(2);
  await expect(button(page, 'Remove last week')).toHaveCount(0);
});

test('change a week and publish: one update, of the plan that was read', async ({ page }) => {
  coach.allow('running_plans');
  const addresses: string[] = [];
  page.on('request', (r) => { if (r.method() === 'PATCH') addresses.push(decodeURIComponent(r.url())); });
  await change(page);
  await run(page, 2, 'Sunday').getByLabel('Length').fill('6.5');
  await run(page, 2, 'Sunday').getByLabel('Note').fill('Take water.');
  await page.getByRole('region', { name: /^Week 2 ·/ }).getByLabel('Note for the week').fill('');
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('6.5 km');
  await expect(view(page)).toContainText('Take water.');
  expect(written()).toEqual(['PATCH running_plans']);
  expect(addresses).toHaveLength(1);
  expect(addresses[0]).toContain(`id=eq.${RUNNING_PLAN.id}`);
  expect(addresses[0]).toContain('revision=eq.1');
  const was = structuredClone(RUNNING_PLAN.weeks) as Weeks;
  was[1] = { note: null, runs: [was[1].runs[0], { ...was[1].runs[1], km: 6.5, note: 'Take water.' }] };
  expect(coach.writes[0].body).toEqual({ weeks: was });
  // A second change starts from what is saved now.
  await button(page, 'Change plan').click();
  await run(page, 2, 'Sunday').getByLabel('Length').fill('7');
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('7 km');
  expect(addresses[1]).toContain('revision=eq.2');
});

test('a plan nobody has logged a run of can start on another Monday', async ({ page }) => {
  coach.allow('running_plans');
  coach.tables.run_logs = [];
  await change(page);
  await expect(page.getByLabel('First Monday')).toHaveValue('2026-12-07');
  await page.getByLabel('First Monday').selectOption('2026-12-28');
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('Starts Mon 28 Dec');
  expect(coach.writes[0].body).toMatchObject({ first_monday: '2026-12-28' });
});

test('changed by somebody else: nothing is overwritten, and the newest plan can be loaded', async ({ page }) => {
  coach.allow('running_plans');
  await change(page);
  await run(page, 2, 'Sunday').getByLabel('Length').fill('6.5');
  const theirs = structuredClone(RUNNING_PLAN.weeks) as Weeks;
  theirs[1].runs[1].km = 9;
  coach.tables.running_plans = [{ ...RUNNING_PLAN, weeks: theirs, revision: 2 }];
  await button(page, 'Publish').click();
  const said = page.getByRole('alert').filter({ hasText: 'The plan changed while you were editing' });
  await expect(said).toBeVisible();
  await expect(run(page, 2, 'Sunday').getByLabel('Length')).toHaveValue('6.5');
  expect(planOf().weeks).toEqual(theirs);
  await said.getByRole('button', { name: 'Keep editing' }).click();
  await expect(said).toHaveCount(0);
  await expect(run(page, 2, 'Sunday').getByLabel('Length')).toHaveValue('6.5');
  await button(page, 'Publish').click();
  await said.getByRole('button', { name: 'Load the newest plan' }).click();
  await expect(run(page, 2, 'Sunday').getByLabel('Length')).toHaveValue('9');
  await run(page, 2, 'Sunday').getByLabel('Length').fill('8');
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('8 km');
  expect(planOf().revision).toBe(3);
});

test('a run logged meanwhile: the save is refused, what was typed stays, and the newest plan shows it as logged', async ({ page }) => {
  coach.allow('running_plans');
  await change(page);
  await run(page, 2, 'Sunday').getByLabel('Length').fill('6.5');
  coach.tables.run_logs = [...RUN_LOGS, { ...RUN_LOGS[1], id: 'now', run_id: RUN_ID(2, 2), planned: (RUNNING_PLAN.weeks as Weeks)[1].runs[1], date: '2026-12-19' }];
  await button(page, 'Publish').click();
  const said = page.getByRole('alert').filter({ hasText: 'The plan changed while you were editing' });
  await expect(said).toBeVisible();
  await expect(run(page, 2, 'Sunday').getByLabel('Length')).toHaveValue('6.5');
  expect(planOf()).toEqual(RUNNING_PLAN);
  // The logs arrive after the plan: the editor waits for both.
  await page.route(`${FAKE_SUPABASE}/rest/v1/run_logs?**`, async (route) => { await new Promise((resolve) => { setTimeout(resolve, 400); }); await route.fallback(); });
  await said.getByRole('button', { name: 'Load the newest plan' }).click();
  await expect(page.getByRole('region', { name: /^Week 2 ·/ })).toContainText('Sunday · Long');
  await expect(run(page, 2, 'Sunday')).toHaveCount(0);
});

test('ended by somebody else meanwhile: loading the newest plan shows that there is none', async ({ page }) => {
  coach.allow('running_plans');
  await change(page);
  await run(page, 2, 'Sunday').getByLabel('Length').fill('6.5');
  coach.tables.running_plans = [{ ...RUNNING_PLAN, status: 'ended', ended_on: '2026-12-19', revision: 2 }];
  await button(page, 'Publish').click();
  await button(page, 'Load the newest plan').click();
  await expect(view(page)).toContainText('No running plan now');
  await expect(page.getByRole('region', { name: 'Earlier plans' })).toContainText('Ended 19 Dec');
});

test('publishing fails: what was typed stays, and the second try works', async ({ page }) => {
  coach.allow('rpc/start_running_plan');
  let broken = true;
  await page.route(`${FAKE_SUPABASE}/rest/v1/rpc/start_running_plan`, (route) => (broken && route.request().method() === 'POST' ? route.abort('failed') : route.fallback()));
  await setUp(page, ['Tuesday'], '1');
  await fill(page, 1, 'Tuesday', 'Easy', '20');
  await button(page, 'Publish').click();
  await expect(page.getByRole('alert')).toContainText('Couldn\'t publish the plan. Everything you typed is still here.');
  await expect(run(page, 1, 'Tuesday').getByLabel('Length')).toHaveValue('20');
  broken = false;
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('Starts Mon 21 Dec');
  expect(written()).toEqual(['POST rpc/start_running_plan']);
});

test('a new plan in place of the current one says so before', async ({ page }) => {
  coach.allow('rpc/start_running_plan');
  await page.goto(running(ASHA_ID));
  await button(page, 'New plan').click();
  await button(page, 'Monday').click();
  await button(page, 'Set up weeks').click();
  await expect(page.getByText('This ends the current plan. Logged runs stay.')).toBeVisible();
  await fill(page, 1, 'Monday', 'Easy', '20');
  await button(page, 'Copy week 1 to all weeks').click();
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('Starts Mon 21 Dec');
  const earlier = page.getByRole('region', { name: 'Earlier plans' });
  await expect(earlier).toContainText('Ended 19 Dec');
  expect(coach.tables.running_plans.map((p) => p.status)).toEqual(['ended', 'active']);
  expect(coach.writes[0].body).toMatchObject({ p_replaces: RUNNING_PLAN.id });
  expect(coach.tables.run_logs).toEqual(RUN_LOGS);
});

test('the answer to a new plan gets lost: publishing again finds it and makes no second one', async ({ page }) => {
  coach.allow('rpc/start_running_plan');
  coach.faults.loseAnswer = 'start_running_plan';
  await setUp(page, ['Tuesday'], '1');
  await fill(page, 1, 'Tuesday', 'Easy', '20');
  await button(page, 'Publish').click();
  await expect(page.getByRole('alert')).toContainText('Everything you typed is still here.');
  expect(planOfClient(PRIYA_ID)).toHaveLength(1);   // it was saved
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('Starts Mon 21 Dec');
  await expect(page.getByRole('region', { name: 'Earlier plans' })).toHaveCount(0);
  expect(planOfClient(PRIYA_ID)).toHaveLength(1);
});

test('the answer to a change gets lost: publishing again finds it and blames nobody', async ({ page }) => {
  coach.allow('running_plans');
  coach.faults.loseAnswer = 'running_plans';
  await change(page);
  await run(page, 2, 'Sunday').getByLabel('Length').fill('6.5');
  await button(page, 'Publish').click();
  await expect(page.getByRole('alert')).toContainText('Everything you typed is still here.');
  await button(page, 'Publish').click();
  await expect(view(page)).toContainText('6.5 km');
  await expect(page.getByText('The plan changed while you were editing')).toHaveCount(0);
  expect(planOf().revision).toBe(2);
});

test('somebody else made a plan meanwhile: it isn’t ended unseen', async ({ page }) => {
  coach.allow('rpc/start_running_plan');
  await setUp(page, ['Tuesday'], '1');
  await fill(page, 1, 'Tuesday', 'Easy', '20');
  const theirs = { ...RUNNING_PLAN, id: '00000000-0000-4000-8000-000000000999', user_id: PRIYA_ID };
  coach.tables.running_plans = [...coach.tables.running_plans, theirs];
  await button(page, 'Publish').click();
  const said = page.getByRole('alert').filter({ hasText: 'The plan changed while you were editing' });
  await expect(said).toBeVisible();
  expect(planOfClient(PRIYA_ID)).toEqual([theirs]);
  await expect(run(page, 1, 'Tuesday').getByLabel('Length')).toHaveValue('20');
  await said.getByRole('button', { name: 'Load the newest plan' }).click();
  await expect(page.getByRole('heading', { name: 'Change running plan' })).toBeFocused();
  await expect(button(page, /^Week \d ·/)).toHaveCount(8);
});

test('an alert opens its run also when the editor is open and nothing was changed', async ({ page }) => {
  coach.allow('notifications');
  coach.tables.notifications = [runAlert(RUN_LOGS[0])];
  await change(page);
  await page.getByTestId('button-notifications').click();
  await page.getByRole('button', { name: /^Asha Rao logged a run/ }).click();
  await expect(page.getByRole('article', { name: 'Tue 8 Dec · Zone 2' }).getByRole('heading')).toBeFocused();
  // The address still names that run, and the editor can be opened again.
  await button(page, 'Change plan').click();
  await expect(page.getByRole('heading', { name: 'Change running plan' })).toBeFocused();
});

test('leaving asks first: by the menu, by a tab, by the switch, by an alert, and with Cancel', async ({ page }) => {
  coach.allow('notifications');
  coach.tables.notifications = [runAlert(RUN_LOGS[0])];
  await change(page);
  const question = page.getByRole('alertdialog', { name: 'Leave without publishing?' });
  const length = run(page, 2, 'Sunday').getByLabel('Length');
  const closing = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  expect(await closing()).toBe(false);
  await length.fill('6.5');
  expect(await closing()).toBe(true);

  const alert = async () => { await page.getByTestId('button-notifications').click(); await page.getByRole('button', { name: /^Asha Rao logged a run/ }).click(); };
  for (const go of [
    () => page.getByRole('link', { name: 'Clients', exact: true }).first().click(),
    () => page.getByRole('tab', { name: 'Check-ins', exact: true }).click(),
    () => page.getByRole('tab', { name: 'Strength' }).click(),
    () => page.getByRole('tab', { name: /^Training/ }).click(),
    alert,
    () => button(page, 'Cancel').click(),
  ]) {
    await go();
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);   // the focus is where it was
    await expect(page).toHaveURL(new RegExp('view=running$'));
    await expect(length).toHaveValue('6.5');
  }

  // An alert about the same client: the address changes only after the question mark, and the editor still makes way.
  await alert();
  await question.getByRole('button', { name: 'Leave without publishing' }).click();
  await expect(page.getByRole('article', { name: 'Tue 8 Dec · Zone 2' }).getByRole('heading')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Change running plan' })).toHaveCount(0);

  await button(page, 'Change plan').click();
  await length.fill('6.5');
  await page.getByRole('tab', { name: 'Strength' }).click();
  await question.getByRole('button', { name: 'Leave without publishing' }).click();
  await expect(page.getByRole('region', { name: 'Training plan' })).toBeVisible();
  expect(coach.writes.filter((w) => w.table === 'running_plans')).toEqual([]);
});

test('nothing changed: nothing is asked', async ({ page }) => {
  await change(page);
  await button(page, 'Cancel').click();
  await expect(view(page)).toContainText('Week 2 of 8');
  await expect(view(page).getByRole('heading', { name: 'Running plan' })).toBeFocused();
  await button(page, 'New plan').click();
  await page.getByRole('tab', { name: 'Strength' }).click();
  await expect(page.getByRole('region', { name: 'Training plan' })).toBeVisible();
});

test('a read that fails while the coach types doesn\'t take the editor away', async ({ page }) => {
  let fail = () => {};
  const answer = new Promise<void>((resolve) => { fail = resolve; });
  // The days of their workouts, counted beside the runs, are asked for by date.
  await page.route(`${FAKE_SUPABASE}/rest/v1/workout_logs?select=id%2Cdate*`, async (route) => { await answer; await route.fulfill({ status: 400, json: { code: 'XX000', message: 'no' } }); });
  await change(page);
  await run(page, 2, 'Sunday').getByLabel('Length').fill('6.5');
  const failed = page.waitForResponse((r) => r.url().includes('/workout_logs?select=id%2Cdate') && r.status() === 400);
  fail();
  await failed;
  await page.waitForTimeout(500);
  await expect(run(page, 2, 'Sunday').getByLabel('Length')).toHaveValue('6.5');
  await button(page, 'Cancel').click();
  await page.getByRole('button', { name: 'Leave without publishing' }).click();
  await expect(page.getByRole('main')).toContainText('Couldn\'t load Asha\'s running plan');   // now it is said
});

test('end the plan', async ({ page }) => {
  coach.allow('running_plans');
  await page.goto(running(ASHA_ID));
  await button(page, 'End plan').click();
  const question = page.getByRole('alertdialog', { name: 'End this plan?' });
  await expect(question).toContainText('Asha keeps the runs they logged.');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(button(page, 'End plan')).toBeFocused();
  await button(page, 'End plan').click();
  await question.getByRole('button', { name: 'End plan' }).click();
  await expect(view(page)).toContainText('No running plan now');
  await expect(button(page, 'Create running plan')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Earlier plans' })).toContainText('7 Dec – 31 Jan 2027');
  expect(coach.writes).toEqual([{ table: 'running_plans', method: 'PATCH', body: { status: 'ended' } }]);
});

test('ending a plan that somebody changed: it isn’t ended, and the page shows theirs', async ({ page }) => {
  coach.allow('running_plans');
  await page.goto(running(ASHA_ID));
  await expect(view(page)).toContainText('Week 2 of 8');
  coach.tables.running_plans = [{ ...RUNNING_PLAN, weeks: (RUNNING_PLAN.weeks as Weeks).slice(0, 4), revision: 2 }];
  await button(page, 'End plan').click();
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'End plan' }).click();
  await expect(question.getByRole('alert')).toContainText('Somebody changed this plan meanwhile, so it wasn\'t ended.');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(view(page)).toContainText('Week 2 of 4');
  expect(planOf().status).toBe('active');
});

test('by keyboard: a run added and filled in without a mouse', async ({ page }) => {
  coach.allow('running_plans');
  await change(page);
  const card = page.getByRole('region', { name: /^Week 2 ·/ });
  await card.getByRole('button', { name: 'Add run' }).focus();
  await page.keyboard.press('Enter');
  const monday = run(page, 2, 'Monday');
  await expect(monday.getByLabel('Type')).toBeFocused();
  await page.keyboard.type('Recovery');
  await page.keyboard.press('Tab');
  await page.keyboard.type('15');
  await page.keyboard.press('Tab');
  await expect(monday.getByLabel('Minutes or kilometres')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.type('2');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Very easy');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Stop when it hurts.');
  await button(page, 'Publish').focus();
  await page.keyboard.press('Enter');
  await expect(view(page)).toContainText('Mon 14 Dec · Recovery');
  expect((coach.writes[0].body as { weeks: Weeks }).weeks[1].runs[0]).toMatchObject({ day: 1, type: 'Recovery', minutes: 15, effort: 2, intensity: 'Very easy', note: 'Stop when it hurts.' });
});

for (const width of [390, 1024, 1440]) {
  test(`nothing scrolls sideways at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const main = page.getByRole('main');
    const fits = async () => expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await page.goto(running(ASHA_ID));
    const top = async (name: string) => (await button(page, name).boundingBox())!.y;
    expect(await top('End plan')).toBe(await top('Change plan'));   // on one line
    await button(page, 'New plan').click();
    await fits();
    await button(page, 'Tuesday').click();
    await button(page, 'Set up weeks').click();
    await button(page, 'Publish').click();   // with its messages
    await expect(page.getByText('Say how long or how far').first()).toBeVisible();
    await fits();
    // The bar with Publish keeps its distance from what is above it, once the page is scrolled to its end.
    await main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const above = (await button(page, 'Add a week').boundingBox())!;
    const bar = (await button(page, 'Publish').locator('xpath=ancestor::div[contains(@class, "shadow-float")]').boundingBox())!;
    expect(bar.y - (above.y + above.height)).toBeGreaterThanOrEqual(12);
    if (width === 390) {
      const lefts = await run(page, 1, 'Tuesday').locator('input, textarea').evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().left))).size);
      expect(lefts).toBe(1);   // one below the other
      const controls = page.getByRole('region', { name: 'New running plan' }).locator('input, textarea, select, button');
      for (const el of await controls.all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
}
