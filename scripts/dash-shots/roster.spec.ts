/** What the coach's roster reads and listens to: whole lists, however long, and changes on every visit. */
import { expect, test, type Page } from '@playwright/test';
import { FAKE_SUPABASE } from './fake-supabase';
import { ASHA_ID, COACH_ID, NOW, OTHER_COACH_IDS, RUNNER, RUNNER_LOG, RUNNER_MEAL, authSession, clientId, daysAgo, type Row } from './fixtures';
import { coachPage } from './meal-page';
import { addNotCurrent, designRoster, DHRUV, ISHAAN, takeOn, ZOYA } from './today-data';

const coach = coachPage();
const nav = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true });
/** How the list says a last check-in that many days ago. */
const shown = (ago: number) => (ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : `${ago} days ago`);

test('a roster with more than 1000 check-ins shows every client’s last check-in', async ({ page }) => {
  const extra = Array.from({ length: 12 }, (_, n): Row => ({
    ...coach.tables.users.find((u) => u.id === ASHA_ID)!, id: clientId(100 + n), full_name: `Extra Client ${n + 1}`, email: `extra.${n + 1}@example.invalid`,
  }));
  coach.tables.users = [...coach.tables.users, ...extra];
  const mine = coach.tables.users.filter((u) => u.coach_id === COACH_ID);
  const lastGap = (n: number) => n % 6;
  // Oldest first, as a table fills up: a read that stops at 1000 rows loses the newest.
  const checkIns: Row[] = [];
  for (let ago = 59; ago >= 0; ago--) {
    mine.forEach((user, n) => {
      if (ago >= lastGap(n)) checkIns.push({ id: `check-${String(checkIns.length).padStart(6, '0')}`, user_id: user.id, date: daysAgo(ago), workout_status: 'done' });
    });
  }
  expect(checkIns.length).toBeGreaterThan(1000);
  coach.tables.daily_check_ins = checkIns;

  await page.goto('/coach/clients');
  for (const [n, user] of mine.entries()) {
    const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: user.full_name as string, exact: true }) });
    await expect(row, String(user.full_name)).toContainText(shown(lastGap(n)));
  }
});

type Join = { topic: string; tables: string[] };

/** Records each join, and answers it, a leave and a heartbeat as the server does. `changed` tells every listener of a table that a row was added. */
async function listen(page: Page) {
  const joins: Join[] = [];
  const listeners: { table: string; tell: () => void }[] = [];
  await page.routeWebSocket(/preview\.invalid/, (socket) => socket.onMessage((raw) => {
    const message = JSON.parse(String(raw));
    const answer = (response: unknown) => socket.send(JSON.stringify({ ...message, event: 'phx_reply', payload: { status: 'ok', response } }));
    if (message.event === 'heartbeat' || message.event === 'phx_leave') answer({});
    if (message.event !== 'phx_join') return;
    const changes: { table: string }[] = message.payload.config?.postgres_changes ?? [];
    joins.push({ topic: message.topic, tables: changes.map((c) => c.table).sort() });
    changes.forEach(({ table }, id) => listeners.push({ table, tell: () => socket.send(JSON.stringify({
      topic: message.topic, event: 'postgres_changes', ref: null,
      payload: { ids: [id + 1], data: { schema: 'public', table, type: 'INSERT', commit_timestamp: '2026-12-19T04:45:00Z', columns: [], record: {}, errors: null } },
    })) }));
    answer({ postgres_changes: changes.map((c, id) => ({ ...c, id: id + 1 })) });
  }));
  return { joins, changed: (table: string) => listeners.filter((l) => l.table === table).forEach((l) => l.tell()) };
}

test('coming back to the page listens again, and no channel asks for the reviews', async ({ page }) => {
  const { joins } = await listen(page);
  const seven = ['body_measurements', 'daily_check_ins', 'run_logs', 'users', 'weekly_check_ins', 'weekly_progress_photos', 'workout_logs'];
  const roster = () => joins.filter((j) => j.tables.includes('daily_check_ins') || j.tables.includes('weekly_check_in_reviews'));
  const tables = () => roster().map((j) => j.tables.join()).sort();
  const once = [seven.join()];

  await page.goto('/coach/clients');
  await expect.poll(tables).toEqual(once);
  await nav(page, 'Templates').click();
  await expect(page.getByRole('tab', { name: 'Meal Plan' })).toBeVisible();
  await nav(page, 'Clients').click();
  await expect.poll(tables).toEqual([...once, ...once].sort());
  expect(new Set(roster().map((j) => j.topic)).size).toBe(2);
  expect(joins.flatMap((j) => j.tables)).not.toContain('weekly_check_in_reviews');
});

test('the fake marks check-ins reviewed as the database function does', async ({ page }) => {
  coach.allow('rpc/mark_weekly_reviewed');
  const at = (micros: string) => `2026-12-17T14:10:00.${micros}+00:00`;
  coach.tables.weekly_check_ins = [
    { id: 'first', user_id: ASHA_ID, created_at: at('000100') }, { id: 'second', user_id: ASHA_ID, created_at: at('000200') },
    { id: 'other', user_id: clientId(1), created_at: at('000000') },
  ];
  await page.goto('/coach/clients');
  const mark = (p_up_to: string) => page.evaluate(async ([url, token, body]) => {
    const response = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body });
    return response.json();
  }, [`${FAKE_SUPABASE}/rest/v1/rpc/mark_weekly_reviewed`, authSession('coach').access_token, JSON.stringify({ p_client: ASHA_ID, p_up_to })] as const);

  expect(await mark(at('000100'))).toBe(1);
  expect(await mark(at('000200'))).toBe(1);
  expect(await mark(at('000200'))).toBe(0);
  expect(coach.tables.weekly_check_in_reviews.map((r) => [r.weekly_check_in_id, r.client_id])).toEqual([['first', ASHA_ID], ['second', ASHA_ID]]);
  expect(coach.writes).toHaveLength(3);
});

test('a coach’s changes from the list: the package, the note, and unassigning with its history', async ({ page }) => {
  coach.allow('users', 'coach_notes', 'coach_client_history');
  await page.goto('/coach/clients');
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Vikram Shah', exact: true }) });
  const notices = page.getByRole('region', { name: /^Notifications/ });
  const menu = async (item: string) => {
    await row.getByRole('button', { name: 'Actions for Vikram Shah' }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };
  const vikram = () => coach.tables.users.find((u) => u.id === clientId(1))!;

  await menu('Edit package');
  await page.getByRole('dialog').getByRole('button', { name: 'Update Package' }).click();
  await expect(notices).toContainText('Package updated');
  await expect(notices).toContainText('Vikram Shah: Standard Package, 3 months.');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(coach.writes.at(-1)).toMatchObject({ table: 'users', method: 'PATCH', body: { package_type: 'standard', package_duration: 3 } });

  await row.getByRole('button', { name: 'Note about Vikram Shah' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('textbox', { name: 'Private note' }).fill('Back on Monday');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(notices).toContainText('Note saved');
  expect(coach.writes.at(-1)).toMatchObject({ table: 'coach_notes', body: { client_id: clientId(1), note: 'Back on Monday' } });

  await menu('Unassign');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Unassign' }).click();
  await expect(notices).toContainText('Vikram Shah unassigned');
  await expect(row).toHaveCount(0);
  expect(vikram().coach_id).toBeNull();
  expect(coach.writes.at(-1)).toMatchObject({ table: 'coach_client_history', body: { coach_id: COACH_ID, client_id: clientId(1), event_type: 'unassigned', package_type: 'standard', package_duration: 3 } });
});

const rowOf = (page: Page, name: string) => page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
const thisWeek = (page: Page) => page.getByRole('region', { name: 'This week' });

test('a workout that arrives brings a finished client back', async ({ page }) => {
  designRoster(coach.tables);
  addNotCurrent(coach.tables);
  const { joins, changed } = await listen(page);
  await page.goto('/coach/clients');
  await expect(rowOf(page, 'Dhruv Pillai')).toContainText('Finished');
  await expect.poll(() => joins.length).toBeGreaterThan(0);
  // Saved 14 days ago while offline, and sent today: the last day that counts.
  coach.tables.workout_logs = [...coach.tables.workout_logs, { id: 'late', user_id: DHRUV.id, date: '2026-12-05', title: 'Full body', content: '{}' }];
  changed('workout_logs');
  await expect(rowOf(page, 'Dhruv Pillai')).toContainText('Needs attention');
  await expect(rowOf(page, 'Ishaan Bhat')).toContainText('Not started');
});

test('a client who only runs is current', async ({ page }) => {
  coach.tables.users = [...coach.tables.users, { ...RUNNER }];
  const { joins, changed } = await listen(page);
  await page.goto('/coach/clients');
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Finished');
  await expect.poll(() => joins.length).toBeGreaterThan(0);
  coach.tables.run_logs = [{ ...RUNNER_LOG }];
  changed('run_logs');
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Needs attention');
  await expect(rowOf(page, 'Nitin Sawant')).not.toContainText('Finished');
  // Also in the header of their page.
  await page.goto('/clients/runner/profile');
  const header = page.getByTestId('client-header');
  await expect(header.getByRole('heading', { name: 'Nitin Sawant' })).toBeVisible();
  await expect(header.getByText('Needs attention')).toBeVisible();
  await expect(header).not.toContainText('Finished');
});

test('a run counts for 14 days, as a workout does', async ({ page }) => {
  coach.tables.users = [...coach.tables.users, { ...RUNNER }, { ...RUNNER, id: 'runner-2', full_name: 'Omkar Lele' }];
  coach.tables.run_logs = [{ ...RUNNER_LOG, date: daysAgo(14) }, { ...RUNNER_LOG, id: 'too-long-ago', user_id: 'runner-2', date: daysAgo(15) }];
  await page.goto('/coach/clients');
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Needs attention');
  await expect(rowOf(page, 'Omkar Lele')).toContainText('Finished');
});

test('runs that can’t be read: nobody is called finished, and Retry brings them', async ({ page }) => {
  coach.tables.users = [...coach.tables.users, { ...RUNNER }];
  coach.tables.run_logs = [{ ...RUNNER_LOG }];
  await page.route(/\/rest\/v1\/run_logs\b/, (route) => route.abort('failed'));
  await page.goto('/coach/clients');
  await expect(page.getByText('Couldn\'t load your clients')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('Finished');
  await page.unroute(/\/rest\/v1\/run_logs\b/);
  await page.getByRole('main').getByRole('button', { name: 'Retry' }).click();
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Needs attention');
});

/** A client whose package is long over. */
const addRunner = (id = 'runner', full_name = 'Nitin Sawant') => { coach.tables.users = [...coach.tables.users, { ...RUNNER, id, full_name }]; };

test('a client who only logged a meal yesterday is current: in Clients, on Today and on their own page', async ({ page }) => {
  designRoster(coach.tables);
  addRunner();
  await page.goto('/coach/today');
  await expect(thisWeek(page)).toContainText('Check-ins today2 of 8');
  coach.tables.meal_logs = [{ ...RUNNER_MEAL }];
  await page.reload();
  await expect(thisWeek(page)).toContainText('Check-ins today2 of 9');
  await nav(page, 'Clients').click();
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Needs attention');
  await expect(rowOf(page, 'Nitin Sawant')).not.toContainText('Finished');
  await page.goto('/clients/runner/profile');
  const header = page.getByTestId('client-header');
  await expect(header.getByRole('heading', { name: 'Nitin Sawant' })).toBeVisible();
  await expect(header.getByText('Needs attention')).toBeVisible();
  await expect(header).not.toContainText('Finished');
});

test('a meal counts for 14 days, as a workout does, and the newest one decides', async ({ page }) => {
  addRunner();
  addRunner('runner-2', 'Omkar Lele');
  coach.tables.meal_logs = [
    { ...RUNNER_MEAL, id: 'older', date: daysAgo(40) }, { ...RUNNER_MEAL, date: daysAgo(14) }, { ...RUNNER_MEAL, id: 'too-long-ago', user_id: 'runner-2', date: daysAgo(15) },
  ];
  await page.goto('/coach/clients');
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Needs attention');
  await expect(rowOf(page, 'Omkar Lele')).toContainText('Finished');
  await page.goto('/clients/runner-2/profile');
  await expect(page.getByTestId('client-header').getByText('Finished')).toBeVisible();
});

test('meals aren’t listened to: coming back to the window reads them, at most once a minute', async ({ page }) => {
  addRunner();
  const { joins } = await listen(page);
  await page.goto('/coach/clients');
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Finished');
  await expect.poll(() => joins.length).toBeGreaterThan(0);
  expect(joins.flatMap((j) => j.tables)).not.toContain('meal_logs');
  coach.tables.meal_logs = [{ ...RUNNER_MEAL }];
  await page.clock.setFixedTime(new Date(NOW.getTime() + 2 * 60_000));
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Needs attention');
});

test('meals that can’t be read: nobody is called finished, and Retry brings them', async ({ page }) => {
  addRunner();
  coach.tables.meal_logs = [{ ...RUNNER_MEAL }];
  await page.route(/\/rpc\/recent_meals\b/, (route) => route.abort('failed'));
  await page.goto('/coach/clients');
  await expect(page.getByText('Couldn\'t load your clients')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('Finished');
  await nav(page, 'Today').click();
  await expect(page.getByRole('main').getByRole('button', { name: /Try again|Retry/ }).first()).toBeVisible();
  await nav(page, 'Clients').click();
  await expect(page.getByText('Couldn\'t load your clients')).toBeVisible();
  await page.unroute(/\/rpc\/recent_meals\b/);
  await page.getByRole('main').getByRole('button', { name: 'Retry' }).click();
  await expect(rowOf(page, 'Nitin Sawant')).toContainText('Needs attention');
});

test('“This week” is about current clients: a workout today adds its client', async ({ page }) => {
  designRoster(coach.tables);
  addNotCurrent(coach.tables);
  const { joins, changed } = await listen(page);
  await page.goto('/coach/today');
  await expect(thisWeek(page)).toContainText('Check-ins today2 of 8');
  await expect(thisWeek(page)).toContainText('Roster consistency57 %');
  await expect.poll(() => joins.length).toBeGreaterThan(0);
  coach.tables.workout_logs = [...coach.tables.workout_logs, { id: 'today', user_id: DHRUV.id, date: '2026-12-19', title: 'Full body', content: '{}' }];
  changed('workout_logs');
  await expect(thisWeek(page)).toContainText('Check-ins today2 of 9');
});

test('only this coach’s own record counts', async ({ page }) => {
  designRoster(coach.tables);
  addNotCurrent(coach.tables);
  // Another coach took Ishaan on last week; this one took Zoya on again, and Dhruv has just left somebody's list.
  takeOn(coach.tables, ISHAAN, '2026-12-12T10:00:00+05:30', OTHER_COACH_IDS[0]);
  takeOn(coach.tables, ZOYA, '2026-12-12T10:00:00+05:30');
  coach.tables.coach_client_history = [...coach.tables.coach_client_history, { id: 'left', coach_id: COACH_ID, client_id: DHRUV.id, event_type: 'unassigned', created_at: '2026-12-12T10:00:00+05:30' }];
  await page.goto('/coach/clients');
  await expect(rowOf(page, 'Zoya Ansari')).toContainText('Needs attention');
  await expect(rowOf(page, 'Ishaan Bhat')).toContainText('Not started');
  await expect(rowOf(page, 'Dhruv Pillai')).toContainText('Finished');
});

for (const table of ['workout_logs', 'run_logs', 'coach_client_history']) {
  test(`while ${table} can’t be read nobody is judged`, async ({ page }) => {
    designRoster(coach.tables);
    addNotCurrent(coach.tables);
    await page.route(new RegExp(`/rest/v1/${table}\\b`), (route) => route.abort('failed'));
    await page.goto('/coach/clients');
    await expect(page.getByRole('main').getByRole('button', { name: /Try again|Retry/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('row')).toHaveCount(0);
    await page.unroute(new RegExp(`/rest/v1/${table}\\b`));
  });
}
