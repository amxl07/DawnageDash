/** A client's Running view: the switch, the weeks, each run beside what was planned, pain, the coach's replies, and what fails. */
import { expect, test, type Page } from '@playwright/test';
import { FAKE_SUPABASE } from './fake-supabase';
import { ASHA_ID, COACH_ID, OTHER_COACH_IDS, RUNNING_PLAN, RUN_ID, RUN_LOGS, RUN_REPLIES, authSession, runAlert, type Row } from './fixtures';
import { coachPage } from './meal-page';

const coach = coachPage();
const training = `/clients/${ASHA_ID}/training`;
const running = `${training}?view=running`;
const plan = (page: Page) => page.getByRole('region', { name: 'Running plan', exact: true });
const earlier = (page: Page) => page.getByRole('region', { name: 'Earlier plans' });
const week = (page: Page, n: number) => plan(page).getByRole('button', { name: new RegExp(`^Week ${n} ·`) });
const run = (page: Page, name: string) => page.getByRole('article', { name, exact: true });
/** Asha's two logged runs: with pain and no reply, and without pain and with one. */
const SORE = 'Tue 15 Dec · Zone 2';
const FIRST = 'Tue 8 Dec · Zone 2';
const written = () => coach.writes.map((w) => `${w.method} ${w.table}`);
const changePlan = (over: Row) => { coach.tables.running_plans = [{ ...RUNNING_PLAN, ...over }]; };
const weeks = () => structuredClone(RUNNING_PLAN.weeks) as { note: string | null; runs: Row[] }[];

/** Every request of this kind to this table fails until `mend` is called. */
const breakTable = async (page: Page, table: string, method = 'GET') => {
  let broken = true;
  await page.route(`${FAKE_SUPABASE}/rest/v1/${table}?**`, (route) => (broken && route.request().method() === method
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"boom"}' })
    : route.fallback()));
  return () => { broken = false; };
};

test('the switch is on the Training tab, and “Strength” is the tab as it was', async ({ page }) => {
  const views = page.getByRole('tablist', { name: 'Training' });
  await page.goto(training);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Training plan', 'Notes', 'Workouts logged']);
  await expect(views.getByRole('tab')).toHaveText(['Strength', 'Running']);
  await expect(views.getByRole('tab', { name: 'Strength' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Running plan')).toHaveCount(0);

  await views.getByRole('tab', { name: 'Running' }).click();
  await expect(page).toHaveURL(new RegExp(`${training}\\?view=running$`));
  await expect(plan(page)).toBeVisible();
  await expect(views.getByRole('tab', { name: 'Running' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: 'Training plan' })).toHaveCount(0);

  await views.getByRole('tab', { name: 'Strength' }).click();
  await expect(page).toHaveURL(new RegExp(`${training}$`));
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Training plan', 'Notes', 'Workouts logged']);
  await expect(views.getByRole('tab', { name: 'Strength' })).toHaveAttribute('aria-selected', 'true');
});

test('a week in progress: its facts, one run done and one to do', async ({ page }) => {
  await page.goto(running);
  await expect(plan(page)).toContainText('7 Dec – 31 Jan 2027');
  await expect(plan(page)).toContainText('Week 2 of 8');
  await expect(plan(page).getByRole('button', { name: /^Week \d+ ·/ })).toHaveCount(8);
  await expect(plan(page).getByRole('button', { name: /^Week \d+ ·/, expanded: true })).toHaveCount(1);
  await expect(week(page, 2)).toHaveAttribute('aria-expanded', 'true');
  await expect(week(page, 2)).toContainText('Week 2 · 14–20 Dec');
  for (const fact of ['1 of 2 runs', '4 km', 'Effort 5', 'Strength 3 of 3']) await expect(week(page, 2)).toContainText(fact);
  await expect(plan(page)).toContainText('Same as last week. Slow down before you skip a run.');
  await expect(plan(page).getByRole('article')).toHaveCount(2);
  await expect(run(page, SORE)).toContainText('Done');

  const toDo = run(page, 'Sun 20 Dec · Long');
  for (const words of ['To do', '5 km', 'Target effort 5']) await expect(toDo).toContainText(words);
  await expect(toDo.getByRole('textbox')).toHaveCount(0);   // nothing to reply to yet
});

test('a run not logged: today, missed and to do', async ({ page }) => {
  const with_today = weeks();
  with_today[1].runs[1] = { ...with_today[1].runs[1], day: 6 };
  changePlan({ weeks: with_today });
  await page.goto(running);
  await expect(run(page, 'Sat 19 Dec · Long')).toContainText('Today');
  await week(page, 1).click();
  await expect(week(page, 1)).toContainText('1 of 2 runs');
  await expect(run(page, 'Sun 13 Dec · Long')).toContainText('Missed');
  await week(page, 3).click();
  await expect(week(page, 3)).toContainText('0 of 2 runs');
  await expect(week(page, 3)).not.toContainText('Strength');   // it hasn't begun
  const next = run(page, 'Tue 22 Dec · Zone 2');
  for (const words of ['To do', '30 min', 'Easy enough to talk', 'Target effort 4', 'Flat route. Walk when you need to.']) await expect(next).toContainText(words);
});

test('planned beside done, from the log’s own copy of the plan', async ({ page }) => {
  // The plan says something else by now, as after a change from an older copy of the page: the log keeps what Asha was asked.
  const later = weeks();
  later[1].runs[0] = { ...later[1].runs[0], minutes: 45, effort: 8, type: 'Tempo' };
  changePlan({ weeks: later });
  await page.goto(running);
  const done = run(page, SORE);
  for (const [label, value] of [['Planned', '25 min'], ['Done', '4 km in 27:00'], ['Pace', '6:45 /km'], ['Effort', '5, target 4'], ['Heart rate', '148 bpm']]) {
    await expect(done.getByRole('definition').and(done.locator(`dt:text-is("${label}") + dd`))).toHaveText(value);
  }
  await expect(done).toContainText('Easy enough to talk');
  await expect(done).toContainText('Fine until the last kilometre, then the shin got sore.');
  await expect(done).not.toContainText('Done on');   // it was the planned day

  await week(page, 1).click();
  const first = run(page, FIRST);
  await expect(first).toContainText('Done on');
  await expect(first).toContainText('Wed 9 Dec');
  await expect(first).toContainText('3.5 km in 25:10');
  await expect(first).not.toContainText('Heart rate');
});

test('pain is said: where and how bad, on the run and on its week', async ({ page }) => {
  await page.goto(running);
  await expect(week(page, 2)).toContainText('Pain reported');
  await expect(run(page, SORE)).toContainText('PainModerate · Left shin');
  await expect(week(page, 1)).not.toContainText('Pain');
  await week(page, 1).click();
  await expect(run(page, FIRST)).not.toContainText('Pain');
});

test('a run no longer in the plan stands last in its week, also when the week is gone', async ({ page }) => {
  const without = weeks().slice(0, 3);
  without[1].runs = without[1].runs.slice(1);
  changePlan({ weeks: without });
  coach.tables.run_logs = [...RUN_LOGS, { ...RUN_LOGS[0], id: 'far', run_id: RUN_ID(5, 1), week_number: 5, date: '2026-12-18' }];
  await page.goto(running);
  await expect(plan(page)).toContainText('Week 2 of 3');
  await expect(plan(page).getByRole('article')).toHaveCount(2);
  await expect(plan(page).getByRole('article').last()).toContainText('Zone 2');
  await expect(plan(page).getByRole('article').last()).toContainText('Not in the plan any more');
  await expect(plan(page).getByRole('article').first()).not.toContainText('Not in the plan any more');
  await expect(week(page, 2)).toContainText('1 of 2 runs');
  await week(page, 5).click();
  await expect(run(page, 'Tue 5 Jan · Zone 2')).toContainText('Not in the plan any more');
});

test('reply, edit, delete', async ({ page }) => {
  coach.allow('run_replies');
  await page.goto(running);
  const done = run(page, SORE);
  const box = done.getByRole('textbox', { name: 'Reply to Asha' });
  const send = done.getByRole('button', { name: 'Send reply' });
  await expect(send).toBeDisabled();   // nothing written
  await box.fill('   ');
  await expect(send).toBeDisabled();
  await box.fill('  Rest the shin until Sunday.\nTell me how it feels.  ');
  await send.click();
  await expect(done).toContainText('Your reply');
  await expect(done).toContainText('Rest the shin until Sunday.');
  await expect(box).toHaveCount(0);
  const reply = { run_log_id: RUN_LOGS[1].id, client_id: ASHA_ID, coach_id: COACH_ID };
  expect(coach.writes[0]).toEqual({ table: 'run_replies', method: 'POST', body: { ...reply, body: 'Rest the shin until Sunday.\nTell me how it feels.' } });

  await done.getByRole('button', { name: 'Edit' }).click();
  const edit = done.getByRole('textbox', { name: 'Your reply to Asha' });
  await expect(edit).toBeFocused();
  await expect(edit).toHaveValue('Rest the shin until Sunday.\nTell me how it feels.');
  await edit.fill('Something else');
  await done.getByRole('button', { name: 'Cancel' }).click();
  await expect(done).toContainText('Rest the shin until Sunday.');
  await expect(done.getByRole('button', { name: 'Edit' })).toBeFocused();
  await done.getByRole('button', { name: 'Edit' }).click();
  await edit.fill('Rest until Monday.');
  await done.getByRole('button', { name: 'Save reply' }).click();
  await expect(done.getByRole('textbox')).toHaveCount(0);
  await expect(done).toContainText('Rest until Monday.');
  expect(coach.writes[1].body).toEqual({ ...reply, body: 'Rest until Monday.' });
  expect(coach.tables.run_replies).toHaveLength(2);

  await done.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog', { name: 'Delete your reply?' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(done.getByRole('button', { name: 'Delete' })).toBeFocused();
  await done.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog', { name: 'Delete your reply?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('');
  expect(written()).toEqual(['POST run_replies', 'POST run_replies', 'DELETE run_replies']);
  expect(coach.tables.run_replies).toEqual(RUN_REPLIES);
});

test('a reply that didn’t save keeps its words', async ({ page }) => {
  coach.allow('run_replies');
  const mend = await breakTable(page, 'run_replies', 'POST');
  await page.goto(running);
  const done = run(page, SORE);
  const box = done.getByRole('textbox', { name: 'Reply to Asha' });
  await box.fill('Rest the shin until Sunday.');
  await done.getByRole('button', { name: 'Send reply' }).click();
  await expect(done.getByRole('alert')).toContainText('Couldn\'t send your reply. Your words are still here.');
  await expect(box).toHaveValue('Rest the shin until Sunday.');
  mend();
  await done.getByRole('button', { name: 'Send reply' }).click();
  await expect(box).toHaveCount(0);
  await expect(done).toContainText('Your reply');
  await expect(done.getByRole('alert')).toHaveCount(0);
});

test('a reply that couldn’t be deleted is still there', async ({ page }) => {
  await breakTable(page, 'run_replies', 'DELETE');
  await page.goto(running);
  await week(page, 1).click();
  const first = run(page, FIRST);
  await first.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(first.getByRole('alert')).toContainText('Couldn\'t delete your reply');
  await expect(first).toContainText('Good start. Keep this pace next week too.');
});

test('words not sent yet stay when the week is closed, and on another tab', async ({ page }) => {
  await page.goto(running);
  const box = run(page, SORE).getByRole('textbox', { name: 'Reply to Asha' });
  await box.fill('Rest the shin');
  await week(page, 2).click();
  await expect(box).toHaveCount(0);
  await week(page, 2).click();
  await expect(box).toHaveValue('Rest the shin');
  await page.getByRole('tab', { name: 'Check-ins', exact: true }).click();
  await expect(page).toHaveURL(/check-ins$/);
  await page.goBack();
  await expect(box).toHaveValue('Rest the shin');
  expect(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })).toBe(true);
});

test('the reply of the coach before', async ({ page }) => {
  coach.allow('run_replies');
  coach.tables.run_replies = [{ ...RUN_REPLIES[0], coach_id: OTHER_COACH_IDS[0] }];
  await page.goto(running);
  await week(page, 1).click();
  const first = run(page, FIRST);
  await expect(first).toContainText('Reply from another coach');
  await first.getByRole('button', { name: 'Edit' }).click();
  await first.getByRole('button', { name: 'Save reply' }).click();
  await expect(first.getByRole('textbox')).toHaveCount(0);
  await expect(first).toContainText('Your reply');   // it is theirs from now on
});

test('an admin can’t reply', async ({ page }) => {
  await page.route(`${FAKE_SUPABASE}/auth/v1/user`, (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(authSession('admin').user) }));
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
  await page.goto(running);
  await expect(run(page, SORE)).toContainText('4 km in 27:00');
  await expect(plan(page).getByRole('textbox')).toHaveCount(0);
  await week(page, 1).click();
  await expect(run(page, FIRST)).toContainText('Good start. Keep this pace next week too.');
  await expect(run(page, FIRST)).toContainText('Reply from the coach');
  await expect(run(page, FIRST).getByRole('button')).toHaveCount(0);
  await expect(trainingTab(page, false)).toBeVisible();   // nor is there one for them to reply to
});

test('before the start, after the end, no plan', async ({ page }) => {
  coach.tables.run_logs = [];
  coach.tables.run_replies = [];
  changePlan({ first_monday: '2026-12-28' });
  await page.goto(running);
  await expect(plan(page)).toContainText('Starts Mon 28 Dec');
  await expect(week(page, 1)).toHaveAttribute('aria-expanded', 'true');

  changePlan({ first_monday: '2026-10-05' });
  await page.reload();
  await expect(plan(page)).toContainText('Plan complete');
  await expect(week(page, 8)).toHaveAttribute('aria-expanded', 'true');
  await expect(plan(page).getByRole('button', { name: /^Week \d+ ·/, expanded: true })).toHaveCount(1);

  coach.tables.running_plans = [];
  await page.reload();
  await expect(plan(page)).toContainText('No running plan yet');
  await expect(earlier(page)).toHaveCount(0);
});

for (const [table, what] of [['running_plans', 'the plan'], ['run_logs', 'the logs'], ['run_replies', 'the replies'], ['workout_logs', 'the workouts']] as const) {
  test(`${what} can’t be read: no run is called missed, and Retry brings them`, async ({ page }) => {
    const mend = await breakTable(page, table);
    await page.goto(running);
    await expect(page.getByText('Couldn\'t load Asha\'s running plan')).toBeVisible();
    for (const words of ['Missed', 'To do', 'No running plan']) await expect(page.getByRole('main').getByText(words, { exact: false })).toHaveCount(0);
    mend();
    await page.getByRole('main').getByRole('button', { name: 'Retry' }).last().click();
    await expect(run(page, SORE)).toContainText('4 km in 27:00');
  });
}

test('a run logged while the page is open shows when the coach comes back to it', async ({ page }) => {
  coach.tables.run_logs = [RUN_LOGS[0]];
  await page.goto(running);
  await expect(run(page, SORE)).toContainText('To do');
  coach.tables.run_logs = RUN_LOGS;
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(run(page, SORE)).toContainText('4 km in 27:00');
});

test('an alert opens its run: that week is open and the run has the focus', async ({ page }) => {
  await page.goto(`${running}&run=${RUN_LOGS[0].run_id}`);
  await expect(week(page, 1)).toHaveAttribute('aria-expanded', 'true');
  await expect(week(page, 2)).toHaveAttribute('aria-expanded', 'true');   // the current week too
  await expect(run(page, FIRST).getByRole('heading')).toBeFocused();
  await expect(run(page, FIRST)).toBeInViewport();
  // The focus isn't taken a second time.
  await week(page, 1).click();
  await week(page, 1).click();
  await expect(run(page, FIRST)).toBeVisible();
  await expect(week(page, 1)).toBeFocused();
  // Another alert about the same client, while the page is open.
  await page.evaluate((to) => { window.history.pushState({}, '', to); }, `${running}&run=${RUN_LOGS[1].run_id}`);
  await expect(run(page, SORE).getByRole('heading')).toBeFocused();
  await expect(run(page, SORE)).toBeInViewport();
});

test('a reply sent from another device leaves the words that are being written', async ({ page }) => {
  await page.goto(running);
  const box = run(page, SORE).getByRole('textbox');
  await box.fill('Rest the shin');
  coach.tables.run_replies = [...RUN_REPLIES, { ...RUN_REPLIES[0], run_log_id: RUN_LOGS[1].id, body: 'From the phone' }];
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(run(page, SORE).getByRole('button', { name: 'Save reply' })).toBeVisible();
  await expect(box).toHaveValue('Rest the shin');
  await run(page, SORE).getByRole('button', { name: 'Cancel' }).click();
  await expect(run(page, SORE)).toContainText('From the phone');
});

test('earlier plans: closed, by their dates, and a run in one can still be answered', async ({ page }) => {
  const old = { ...RUNNING_PLAN, id: 'old', first_monday: '2026-10-05', status: 'ended', ended_on: '2026-10-14', weeks: weeks().slice(0, 4) };
  (old.weeks[0].runs as Row[])[0].id = 'old-run';   // every plan has runs of its own
  const older = { ...RUNNING_PLAN, id: 'older', first_monday: '2025-03-03', status: 'ended', ended_on: '2025-04-20', created_at: '2025-03-01T08:00:00+05:30' };
  coach.tables.running_plans = [older, { ...old, created_at: '2026-10-01T08:00:00+05:30' }, RUNNING_PLAN];
  coach.tables.run_logs = [...RUN_LOGS, { ...RUN_LOGS[1], id: 'old-log', plan_id: 'old', week_number: 1, run_id: 'old-run', date: '2026-10-06' }];
  await page.goto(running);
  await expect(earlier(page).getByRole('button')).toHaveText([/^5 Oct – 1 Nov/, /^3 Mar – 27 Apr 2025/]);
  await expect(earlier(page).getByRole('article')).toHaveCount(0);
  await earlier(page).getByRole('button', { name: /^5 Oct/ }).click();
  await expect(earlier(page)).toContainText('Ended 14 Oct');
  await earlier(page).getByRole('button', { name: /^Week 2 ·/ }).click();
  await expect(run(page, 'Tue 13 Oct · Zone 2')).toContainText('Not done');   // it ended in that week
  await earlier(page).getByRole('button', { name: /^Week 1 ·/ }).click();
  await expect(run(page, 'Sun 11 Oct · Long')).toContainText('Missed');
  await expect(run(page, 'Tue 6 Oct · Zone 2').getByRole('textbox', { name: 'Reply to Asha' })).toBeVisible();

  await page.goto(`${running}&run=old-run`);
  await expect(run(page, 'Tue 6 Oct · Zone 2').getByRole('heading')).toBeFocused();
});

for (const width of [390, 1024, 1440]) {
  test(`nothing scrolls sideways at ${width}, with long words`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const long = 'Kilometreslowerthaneverbecauseofthehillsandthewind'.repeat(2);
    coach.tables.run_logs = [RUN_LOGS[0], { ...RUN_LOGS[1], notes: long, pain_where: long.slice(0, 90), planned: { ...(RUN_LOGS[1].planned as Row), note: long, type: long.slice(0, 40), intensity: long } }];
    coach.tables.run_replies = [...RUN_REPLIES, { ...RUN_REPLIES[0], run_log_id: RUN_LOGS[1].id, body: long }];
    await page.goto(running);
    await expect(plan(page).getByRole('article').first()).toContainText('4 km in 27:00');
    const main = page.getByRole('main');
    expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    const wide = await plan(page).evaluate((el) => Array.from(el.querySelectorAll('*')).filter((e) => e.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).length);
    expect(wide).toBe(0);
    if (width === 390) {
      for (const button of await plan(page).getByRole('button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
}

// ------------------------------------------------------------------ alerts, and the dot on "Training"
const trainingTab = (page: Page, dot: boolean) => page.getByRole('tab', { name: dot ? 'Training, a run to reply to' : 'Training', exact: true });

test('an alert on Today leads to the run', async ({ page }) => {
  const about = RUN_LOGS[0];
  coach.tables.notifications = [runAlert(about)];
  await page.goto('/coach/today');
  const alert = page.getByRole('listitem').filter({ hasText: 'Asha Rao logged a run' });
  await expect(alert.locator('svg.lucide-footprints')).toBeVisible();
  await alert.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`run=${about.run_id}$`));
  await expect(run(page, FIRST).getByRole('heading')).toBeFocused();
});

test('the dot comes and goes with the reply', async ({ page }) => {
  coach.allow('run_replies');
  await page.goto(`/clients/${ASHA_ID}/overview`);
  await expect(trainingTab(page, true)).toBeVisible();   // on every tab of the client's page
  await page.goto(running);
  await expect(trainingTab(page, true)).toBeVisible();
  // Every read of the replies from here on hangs: the dot goes by what was sent, not by what is read again.
  let hold = true;
  await page.route(`${FAKE_SUPABASE}/rest/v1/run_replies?**`, (route) => (hold && route.request().method() === 'GET' ? undefined : route.fallback()));
  await run(page, SORE).getByRole('textbox').fill('Rest until Thursday.');
  await run(page, SORE).getByRole('button', { name: 'Send reply' }).click();
  await expect(trainingTab(page, false)).toBeVisible();
  hold = false;
  await run(page, SORE).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(trainingTab(page, true)).toBeVisible();
});

test('a run of 15 days ago has no dot, and one of 14 days ago has', async ({ page }) => {
  coach.tables.run_logs = [{ ...RUN_LOGS[1], date: '2026-12-04' }];
  const read = () => page.waitForResponse((r) => r.url().includes('/run_logs?select=id%2Cdate') && r.request().method() === 'GET');
  await Promise.all([read(), page.goto(running)]);
  await expect(plan(page)).toBeVisible();
  await expect(trainingTab(page, false)).toBeVisible();
  coach.tables.run_logs = [{ ...RUN_LOGS[1], date: '2026-12-05' }];
  await page.goto(running);
  await expect(trainingTab(page, true)).toBeVisible();
});

for (const table of ['run_logs', 'run_replies']) {
  test(`no dot when ${table} can’t be read`, async ({ page }) => {
    await breakTable(page, table);
    await page.goto(`/clients/${ASHA_ID}/overview`);
    const failed = await page.waitForResponse((r) => r.url().includes(`/${table}?`) && r.status() === 500);
    await failed.finished();
    await expect(page.getByRole('region', { name: /./ }).first()).toBeVisible();
    await expect(trainingTab(page, false)).toBeVisible();
  });
}
