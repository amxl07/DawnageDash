import { expect, test, type Page } from '@playwright/test';

import { log, plan, plannedRun, runId } from '../../src/features/running/runningFixture';
import { fakeSupabase, user, type RunningRows } from './fake-supabase';

// Thursday 17 September 2026, 10:15 in Asia/Kolkata: week 3 of the plan, the day of its second run.
const NOW = new Date('2026-09-17T04:45:00Z');

const withPlan = (): RunningRows => ({
  running_plans: [{ ...plan({ user_id: user.id, first_monday: '2026-08-31' }) }],
  run_logs: [[1, 1, '2026-09-01', 1640], [1, 2, '2026-09-03', 1660], [2, 1, '2026-09-08', 1625], [3, 1, '2026-09-15', 1590]]
    .map(([week, place, date, seconds]) => ({ ...log(Number(week), Number(place), { user_id: user.id, date: String(date), duration_seconds: Number(seconds) }) })),
  run_replies: [],
});

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Email' }).fill('alex@example.invalid');
  await page.getByRole('textbox', { name: 'Password' }).fill('fictional-password');
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

/** What is read or tapped and stands beyond the edge of the screen, but for a row that scrolls by itself. */
const beyondTheEdge = (page: Page) => page.evaluate(() => {
  const out = [...document.querySelectorAll<HTMLElement>('body *')].filter((element) => {
    const { width, left, right } = element.getBoundingClientRect();
    const says = element.matches('input, textarea, button, [role]') || [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    if (!says || !width || (right <= window.innerWidth + 1 && left >= -1)) return false;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) return false;
    return true;
  }).map((element) => element.getAttribute('aria-label') ?? element.textContent?.slice(0, 40) ?? element.tagName);
  return document.documentElement.scrollWidth > window.innerWidth ? [...out, 'the page itself'] : out;
});

async function fillIn(page: Page, km = '4,2') {
  await page.getByRole('textbox', { name: 'Distance in kilometres' }).click();
  await page.getByRole('textbox', { name: 'Distance in kilometres' }).fill(km);
  await page.getByRole('textbox', { name: 'Minutes' }).fill('26');
  await page.getByRole('textbox', { name: 'Seconds' }).fill('40');
  await page.getByRole('radio', { name: '4, easy, your target' }).click();
}

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(NOW); });

for (const width of [390, 320]) {
  test(`at ${width} px a client goes from Home to today's run, logs it, and sees it done`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { running } = await fakeSupabase(page, withPlan());
    await signIn(page);

    await expect(page.getByText('Today’s run')).toBeVisible();
    expect(await beyondTheEdge(page)).toEqual([]);
    await page.getByRole('button', { name: 'Log run' }).click();

    await expect(page.getByRole('heading', { name: 'Zone 2 run' })).toBeVisible();
    await expect(page.getByText('Run 2 · Thursday 17 Sep')).toBeVisible();
    expect(await beyondTheEdge(page)).toEqual([]);
    await page.getByTestId('log-this-run').click();

    await expect(page.getByRole('heading', { name: 'Log Run 2' })).toBeVisible();
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Where did it hurt? Optional' })).toBeVisible();
    expect(await beyondTheEdge(page)).toEqual([]);
    for (const button of await page.getByRole('radio').all()) {
      const box = await button.boundingBox();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    }
    // A screen reader hears what is chosen.
    await expect(page.getByRole('button', { name: 'Yes', exact: true, pressed: true })).toBeVisible();
    await page.getByRole('button', { name: 'No', exact: true }).click();
    await fillIn(page);
    await expect(page.getByRole('radio', { checked: true })).toHaveAccessibleName('4, easy, your target');
    await expect(page.getByRole('radio', { checked: false })).toHaveCount(9);
    await expect(page.getByRole('button', { name: /^Day of the run/, expanded: false })).toBeVisible();
    await expect(page.getByLabel('Average pace: 6:21 /km')).toBeVisible();
    await page.getByTestId('run-save').click();

    await expect(page.getByRole('heading', { name: 'Nice and easy.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Runs 2 of 2 this week' })).toBeVisible();
    expect(await beyondTheEdge(page)).toEqual([]);
    expect(running.run_logs.at(-1)).toMatchObject({ user_id: user.id, run_id: runId(3, 2), week_number: 3, planned: plannedRun(3, 2), date: '2026-09-17', distance_km: 4.2, duration_seconds: 1600, effort: 4, pain: 'none' });
    expect(running.run_logs).toHaveLength(5);

    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByText('Today’s run')).toBeHidden();
    await page.getByTestId('tab-training').click();
    await page.getByRole('button', { name: 'Running', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Week 3 of 8' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Running', exact: true, pressed: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Week \d/, pressed: true })).toHaveAccessibleName(/^Week 3, this week/);
    await expect(page.getByLabel('Runs in this week: Tuesday, done. Thursday, done.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'View run, Run 2 · Thursday' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Same effort, faster' })).toBeVisible();
    expect(await beyondTheEdge(page)).toEqual([]);
  });
}

test('without a connection a run waits on the phone, and is sent once when the connection is back', async ({ page, context }) => {
  const server = await fakeSupabase(page, withPlan());
  await signIn(page);
  await page.getByRole('button', { name: 'Log run' }).click();
  await page.getByTestId('log-this-run').click();
  await fillIn(page);
  server.offline = true;
  await context.setOffline(true);
  await page.getByTestId('run-save').click();

  await expect(page.getByRole('heading', { name: 'Nice and easy.' })).toBeVisible();
  await expect(page.getByText('Saved on this phone. It will be sent when you’re online.')).toBeVisible();
  expect(server.running.run_logs).toHaveLength(4);

  server.offline = false;
  await context.setOffline(false);
  await expect(page.getByText('Saved on this phone. It will be sent when you’re online.')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Nice and easy.' })).toBeVisible();
  expect(server.running.run_logs.filter((run) => run.run_id === runId(3, 2))).toHaveLength(1);
});

test('the sheet stays in its place when the browser brings a field into view', async ({ page }) => {
  await fakeSupabase(page, withPlan());
  await signIn(page);
  await page.getByRole('button', { name: 'Log run' }).click();
  await page.getByTestId('log-this-run').click();
  const title = page.getByRole('heading', { name: 'Log Run 2' });
  const top = async () => (await title.boundingBox())!.y;
  // While it still opens the field is below the screen, so focus scrolls whatever can be scrolled.
  const distance = page.getByRole('textbox', { name: 'Distance in kilometres' });
  await distance.waitFor({ state: 'attached' });
  await distance.evaluate((field: HTMLElement) => field.focus());
  await page.waitForTimeout(1000);
  expect(await top()).toBeGreaterThan(844 * 0.1);
  await page.getByTestId('run-save').evaluate((button) => button.scrollIntoView({ block: 'start' }));
  expect(await top()).toBeGreaterThan(844 * 0.1);
});

test('typed numbers aren’t lost by mistake, and an odd pace is asked about', async ({ page }) => {
  const { running } = await fakeSupabase(page, withPlan());
  await signIn(page);
  await page.getByRole('button', { name: 'Log run' }).click();
  await page.getByTestId('log-this-run').click();
  await fillIn(page, '42');
  await page.getByRole('button', { name: 'Close Log Run 2' }).click();
  await expect(page.getByTestId('web-dialog')).toContainText('Discard this run?');
  await page.getByRole('button', { name: 'Keep editing' }).click();
  // A tap beside the sheet closes it at once; it comes back with everything in it.
  await page.mouse.click(195, 20);
  await expect(page.getByTestId('web-dialog')).toContainText('Discard this run?');
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('textbox', { name: 'Distance in kilometres' })).toHaveValue('42');
  await page.getByTestId('run-save').click();
  await expect(page.getByTestId('web-dialog')).toContainText('Check distance or time');
  await page.getByRole('button', { name: 'Change it' }).click();
  await page.getByRole('textbox', { name: 'Distance in kilometres' }).fill('4.2');
  await page.getByTestId('run-save').click();
  await expect(page.getByRole('heading', { name: 'Nice and easy.' })).toBeVisible();
  expect(running.run_logs.at(-1)).toMatchObject({ distance_km: 4.2 });
});

test('without a running plan nothing about running is on Home or Training', async ({ page }) => {
  await fakeSupabase(page);
  await signIn(page);
  await expect(page.getByText('Next session')).toBeVisible();
  await expect(page.getByText(/run(ning)?\b/i)).toHaveCount(0);
  await page.getByTestId('tab-training').click();
  await expect(page.getByRole('button', { name: 'Plan', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'History', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Running|Strength/ })).toHaveCount(0);
});
