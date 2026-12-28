/** A client's Training tab: the plan, the notes and the logged workouts, what a coach can do with them, what fails, and the client's own page. */
import { expect, test, type Page } from '@playwright/test';
import { ADMIN_ID, ASHA_ID, COACH_ID, NOW, PRIYA_ID, authSession } from './fixtures';
import { coachPage } from './meal-page';
import { FAKE_SUPABASE } from './fake-supabase';

const coach = coachPage();
const tab = `/clients/${ASHA_ID}/training`;
const plan = (page: Page) => page.getByRole('region', { name: 'Training plan' });
const notes = (page: Page) => page.getByRole('region', { name: 'Notes' });
const logs = (page: Page) => page.getByRole('region', { name: 'Workouts logged' });
const day = (page: Page, n: number) => page.getByTestId(`accordion-day-${n}`);
const openDay = async (page: Page, n: number) => { await day(page, n).getByRole('button', { name: new RegExp(`^Day ${n}`) }).click(); };
const pick = async (page: Page, label: string, option: string) => {
  await plan(page).getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};
const written = () => coach.writes.map((w) => `${w.method} ${w.table}`);
const names = (rows: unknown) => (rows as { exercises: string }[]).map((r) => (JSON.parse(r.exercises) as { name: string }[]).map((e) => e.name));

/** Every read of this table (with this in its address) fails until `mend` is called. */
const breakReads = async (page: Page, table: string, having = '') => {
  let broken = true;
  await page.route(`${FAKE_SUPABASE}/rest/v1/${table}?**`, (route) => (broken && route.request().method() === 'GET' && decodeURIComponent(route.request().url()).includes(having)
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"boom"}' })
    : route.fallback()));
  return () => { broken = false; };
};

test('three sections for the coach, the picker labelled, and the followed plan marked', async ({ page }) => {
  await page.goto(tab);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Training plan', 'Notes', 'Workouts logged']);
  for (const [label, value] of [['Level', 'Beginner'], ['Workout type', 'Gym Workout'], ['Category', '0 Experience'], ['Days per week', '3 days']]) {
    await expect(plan(page).getByRole('combobox', { name: label })).toContainText(value);
  }
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  await expect(plan(page).getByRole('button', { name: /confirm/i })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Notes' })).toHaveCount(0);
  await expect(day(page, 1)).toContainText('Full body A');
  await expect(day(page, 1)).toContainText('4 exercises');
  await openDay(page, 1);
  await expect(day(page, 1)).toContainText('Leg press');
  await expect(day(page, 1)).toContainText('3 × 10–12');
  await openDay(page, 2);   // one open at a time
  await expect(day(page, 1)).not.toContainText('Leg press');
});

test('another plan: what Asha follows is said, and Confirm sends the days first, then points Asha to them', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  await page.goto(tab);
  await pick(page, 'Level', 'Intermediate');
  await pick(page, 'Workout type', 'Gym Workout');
  await pick(page, 'Days per week', '4 days');
  await expect(plan(page)).toContainText('Asha follows Beginner · Gym Workout · 0 Experience · 3 days now.');
  await expect(plan(page).getByRole('button', { name: 'Copy to another client' })).toHaveCount(0);   // a template isn't theirs to copy
  await plan(page).getByRole('button', { name: 'Confirm plan' }).click();
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  expect(written()).toEqual(['POST workout_plans', 'PATCH users']);
  expect(coach.writes[1].body).toEqual({ active_workout_plan: JSON.stringify({ level: 'Intermediate', workoutType: 'GYM_WORKOUT', subCategory: '', daysPerWeek: 4 }) });
  expect(coach.writes[0].body).toHaveLength(4);
  await expect(page.getByText('Plan confirmed', { exact: true })).toBeVisible();
  await expect(page.getByText('Asha now follows this plan.', { exact: true })).toBeVisible();
});

/** Another plan chosen: Intermediate, Gym Workout, 4 days, which Asha has no rows of her own for. */
const another = async (page: Page) => {
  await pick(page, 'Level', 'Intermediate');
  await pick(page, 'Workout type', 'Gym Workout');
  await pick(page, 'Days per week', '4 days');
};
const confirmPlan = (page: Page) => plan(page).getByRole('button', { name: 'Confirm plan' });

test('a saved plan can be confirmed: the page then agrees that Asha follows it', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  await page.goto(tab);
  await another(page);
  await page.getByTestId('button-edit-plan').click();
  await page.getByTestId('button-save-plan').click();
  await expect(page.getByTestId('button-edit-plan')).toBeVisible();
  await expect(plan(page).getByRole('button', { name: 'Copy to another client' })).toBeVisible();   // the rows are Asha's now
  await confirmPlan(page).click();
  await expect(page.getByText('Asha now follows this plan.', { exact: true })).toBeVisible();
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  await expect(plan(page)).not.toContainText('Asha follows');
  await expect(confirmPlan(page)).toHaveCount(0);
  expect(written()).toEqual(['POST workout_plans', 'PATCH users']);
});

for (const [what, method] of [
  ['the days that are there can’t be read', 'GET'],
  ['the new days can’t be written', 'POST'],
] as const) {
  test(`confirming when ${what}: said, Asha isn’t pointed to it, and the button stays`, async ({ page }) => {
    coach.allow('users', 'workout_plans');
    await page.goto(tab);
    await another(page);
    await expect(day(page, 4)).toBeVisible();
    await page.route(`${FAKE_SUPABASE}/rest/v1/workout_plans**`, (route) => (route.request().method() === method
      ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"boom"}' })
      : route.fallback()));
    await confirmPlan(page).click();
    await expect(page.getByText('The days weren\'t saved. Press Confirm plan again.', { exact: true })).toBeVisible();
    await expect(page.getByText('Error', { exact: true })).toBeVisible();
    await expect(page.getByText('Plan confirmed', { exact: true })).toHaveCount(0);
    await expect(confirmPlan(page)).toBeVisible();
    await expect(plan(page).getByText('Current plan')).toHaveCount(0);
    expect(written()).toEqual([]);
  });
}

test('the copy dialog that can’t read the clients says so, and Retry brings them', async ({ page }) => {
  const mend = await breakReads(page, 'users', 'coach_id=eq.');
  await page.goto(tab);
  await notes(page).getByRole('button', { name: 'Copy to another client' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toContainText('Couldn\'t load your clients.');
  await expect(dialog).not.toContainText('No other clients to copy to');
  mend();
  await dialog.getByRole('button', { name: 'Retry' }).click();
  await expect(dialog).toContainText('Priya Nair');
});

test('offline, the copy dialog waits: it doesn’t say there is nobody to copy to', async ({ page, context }) => {
  await page.goto(tab);
  await expect(notes(page).getByRole('textbox', { name: 'Training notes' })).toBeVisible();
  await context.setOffline(true);
  await notes(page).getByRole('button', { name: 'Copy to another client' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('status', { name: 'Loading clients' })).toContainText('Waiting for a connection.');
  await expect(dialog).not.toContainText('No other clients to copy to');
  await context.setOffline(false);
  await expect(dialog).toContainText('Priya Nair');
});

test('copied training notes are what the other client’s tab shows next', async ({ page }) => {
  coach.allow('users');
  const go = (id: string) => page.evaluate((to) => window.history.pushState({}, '', to), `/clients/${id}/training`);
  const note = notes(page).getByRole('textbox', { name: 'Training notes' });
  await page.goto(`/clients/${PRIYA_ID}/training`);
  await expect(note).toBeVisible();
  const before = await note.inputValue();
  await go(ASHA_ID);
  await expect(note).toHaveValue(/Start with machines/);
  const source = await note.inputValue();
  expect(before).not.toBe(source);
  await notes(page).getByRole('button', { name: 'Copy to another client' }).click();
  await page.getByRole('dialog').getByText('Priya Nair').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Copy to 1 Client' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await go(PRIYA_ID);
  await expect(note).toHaveValue(source);
});

test('a template changed under Templates is what Asha’s Training tab offers next', async ({ page }) => {
  coach.allow('workout_templates');
  await page.goto(tab);
  await another(page);
  await openDay(page, 1);
  await expect(day(page, 1)).not.toContainText('Changed focus');
  await page.getByRole('navigation').getByRole('link', { name: 'Templates' }).click();
  await page.getByRole('region', { name: 'Your templates' }).getByRole('button', { name: /^Riya upper lower/ }).click();
  await page.getByRole('textbox', { name: 'Focus of day 1' }).fill('Changed focus');
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByText('Template saved', { exact: true })).toBeVisible();
  await page.evaluate((to) => window.history.pushState({}, '', to), tab);
  await another(page);
  await expect(day(page, 1)).toContainText('Changed focus');
});

test('edit, change and save sends the whole plan; cancel sends nothing', async ({ page }) => {
  coach.allow('workout_plans');
  await page.goto(tab);
  await page.getByTestId('button-edit-plan').click();
  await openDay(page, 1);
  await day(page, 1).getByRole('textbox', { name: 'Exercise name' }).first().fill('Hack squat');
  await page.getByTestId('button-cancel-edit').click();
  await expect(day(page, 1)).toContainText('Leg press');
  expect(written()).toEqual([]);

  const stored = coach.tables.workout_plans.filter((r) => r.user_id === ASHA_ID);
  await page.getByTestId('button-edit-plan').click();
  await day(page, 1).getByRole('button', { name: 'Edit day 1' }).click();
  await page.getByRole('textbox', { name: 'Focus of day 1' }).fill('Legs');
  await day(page, 1).getByRole('textbox', { name: 'Exercise name' }).first().fill('Hack squat');
  await day(page, 1).getByRole('button', { name: 'Remove Plank' }).click();
  await page.getByTestId('button-save-plan').click();
  await expect(page.getByTestId('button-edit-plan')).toBeVisible();
  expect(written()).toEqual(['POST workout_plans']);
  const rows = coach.writes[0].body as { id: string; focus: string; day_number: number; sub_category: string }[];
  expect(rows.map((r) => r.id)).toEqual(stored.map((r) => r.id));   // written over the days that were there
  expect(rows.map((r) => [r.day_number, r.focus, r.sub_category])).toEqual([[1, 'Legs', '0_EXPERIENCE'], [2, 'Full body B', '0_EXPERIENCE'], [3, 'Full body C', '0_EXPERIENCE']]);
  expect(names(rows)[0]).toEqual(['Hack squat', 'Chest press machine', 'Seated cable row']);
});

test('the keyboard moves an exercise by its named handle', async ({ page }) => {
  coach.allow('workout_plans');
  await page.goto(tab);
  await page.getByTestId('button-edit-plan').click();
  await openDay(page, 1);
  const handle = day(page, 1).getByRole('button', { name: 'Move Leg press', exact: true });
  await handle.focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  await expect(day(page, 1).getByRole('textbox', { name: 'Exercise name' }).first()).toHaveValue('Chest press machine');
  await page.getByTestId('button-save-plan').click();
  await expect(page.getByTestId('button-edit-plan')).toBeVisible();
  expect(names(coach.writes[0].body)[0].slice(0, 2)).toEqual(['Chest press machine', 'Leg press']);
});

test('both copy dialogs open', async ({ page }) => {
  await page.goto(tab);
  for (const section of [plan(page), notes(page)]) {
    await section.getByRole('button', { name: 'Copy to another client' }).click();
    await expect(page.getByRole('dialog')).toContainText('Priya Nair');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('the training note saves, and cardio and steps save together in one write', async ({ page }) => {
  coach.allow('users');
  await page.goto(tab);
  const note = notes(page).getByRole('textbox', { name: 'Training notes' });
  await expect(note).toHaveValue(/Start with machines/);
  await note.fill('Deload this week');
  await notes(page).getByRole('button', { name: 'Save notes' }).click();
  await notes(page).getByRole('textbox', { name: 'Cardio' }).fill('30 min walk');
  await notes(page).getByRole('textbox', { name: 'Steps target' }).fill('9000');
  await notes(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => coach.writes.length).toBe(2);
  expect(coach.writes.map((w) => w.body)).toEqual([{ training_note: 'Deload this week' }, { cardio_note: '30 min walk', steps_note: '9000' }]);
});

for (const [what, having, message, save, field] of [
  ['training note', 'select=training_note', "Couldn't load the training notes", 'Save notes', 'Training notes'],
  ['cardio and steps', 'select=cardio_note', "Couldn't load cardio and steps", 'Save', 'Cardio'],
]) {
  test(`the ${what} can’t be read: no empty box to save over it, and Retry brings it back`, async ({ page }) => {
    const mend = await breakReads(page, 'users', having);
    await page.goto(tab);
    await expect(notes(page)).toContainText(message);
    await expect(notes(page).getByRole('textbox', { name: field })).toHaveCount(0);
    await expect(notes(page).getByRole('button', { name: save, exact: true })).toBeDisabled();
    mend();
    await notes(page).getByRole('button', { name: 'Retry' }).click();
    await expect(notes(page).getByRole('textbox', { name: field })).toBeVisible();
    await expect(notes(page)).not.toContainText(message);
  });
}

test('the plan can’t be read: nothing to edit or confirm, and Retry brings the days', async ({ page }) => {
  const mend = await breakReads(page, 'workout_plans');
  await page.goto(tab);
  await expect(plan(page)).toContainText("Couldn't load Asha's training plan");
  await expect(page.getByTestId('button-edit-plan')).toHaveCount(0);
  await expect(plan(page).getByRole('button', { name: /confirm|copy/i })).toHaveCount(0);
  await expect(day(page, 1)).toHaveCount(0);
  mend();
  await plan(page).getByRole('button', { name: 'Retry' }).click();
  await expect(day(page, 1)).toContainText('Full body A');
  await expect(page.getByTestId('button-edit-plan')).toBeVisible();
});

test('the coach’s own templates can’t be read: no shared plan in their place, and Retry brings theirs', async ({ page }) => {
  const mend = await breakReads(page, 'workout_templates', 'coach_id=eq.');
  await page.goto(tab);
  await pick(page, 'Level', 'Intermediate');   // Asha has no rows of her own for this one
  await pick(page, 'Workout type', 'Gym Workout');
  await pick(page, 'Days per week', '4 days');
  await expect(plan(page)).toContainText("Couldn't load Asha's training plan");
  await expect(page.getByTestId('button-edit-plan')).toHaveCount(0);
  await expect(plan(page).getByRole('button', { name: /confirm|copy/i })).toHaveCount(0);
  await expect(day(page, 1)).toHaveCount(0);
  mend();
  await plan(page).getByRole('button', { name: 'Retry' }).click();
  await expect(day(page, 1)).toContainText('Full body A');
  await expect(day(page, 1)).toContainText('4 exercises');
  await expect(plan(page).getByRole('button', { name: 'Confirm plan' })).toBeVisible();
});

test('offline, a plan not yet read is not an empty plan: nothing to edit or confirm until it arrives', async ({ page, context }) => {
  await page.goto(tab);
  await expect(day(page, 1)).toContainText('Full body A');
  await context.setOffline(true);
  await pick(page, 'Level', 'Intermediate');
  await pick(page, 'Workout type', 'Gym Workout');
  await pick(page, 'Days per week', '4 days');
  await expect(plan(page).getByRole('status', { name: 'Loading the training plan' })).toBeVisible();
  await expect(page.getByTestId('button-edit-plan')).toHaveCount(0);
  await expect(plan(page).getByRole('button', { name: /confirm|copy/i })).toHaveCount(0);
  await expect(day(page, 1)).toHaveCount(0);
  await context.setOffline(false);
  await expect(day(page, 1)).toContainText('Full body A');
  await expect(plan(page).getByRole('button', { name: 'Confirm plan' })).toBeVisible();
});

test('the followed plan can’t be read: it says so, and Retry brings the picker', async ({ page }) => {
  const mend = await breakReads(page, 'users', 'select=active_workout_plan,active_meal_plan');
  await page.goto(tab);
  await expect(plan(page)).toContainText("Couldn't load Asha's training plan");
  await expect(plan(page).getByRole('combobox')).toHaveCount(0);
  mend();
  await plan(page).getByRole('button', { name: 'Retry' }).click();
  await expect(plan(page).getByRole('combobox', { name: 'Level' })).toContainText('Beginner');
  await expect(day(page, 1)).toBeVisible();
});

test('logged workouts: weeks, what each was, details, and Edit opens the log', async ({ page }) => {
  await page.goto(tab);
  await expect(logs(page).getByRole('button', { name: /14–20 Dec · 3 workouts/ })).toContainText('This week');
  const log = logs(page).getByRole('listitem').filter({ hasText: 'Fri 18 Dec' });
  await expect(log).toContainText('4 exercises · 12 sets');
  await expect(log).toContainText('effort 7');
  await expect(log).not.toContainText('Edit plan');
  const view = log.getByRole('button', { name: /View details/ });
  await expect(view).toHaveAttribute('aria-expanded', 'false');
  await view.click();
  await expect(log.getByRole('table').first()).toBeVisible();
  await log.getByRole('button', { name: /Hide details/ }).click();
  await expect(log.getByRole('table')).toHaveCount(0);
  await log.getByRole('button', { name: /^Edit/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Log Workout');
});

test('the log cards line up with the headings, and a fact doesn’t break inside', async ({ page }) => {
  await page.goto(tab);
  const card = logs(page).getByRole('listitem').filter({ hasText: 'Fri 18 Dec' });
  await expect(card).toBeVisible();
  const heading = (await logs(page).getByRole('heading', { level: 2 }).boundingBox())!;
  const box = (await card.boundingBox())!;
  const section = (await logs(page).boundingBox())!;
  expect([Math.round(box.x), Math.round(box.width)]).toEqual([Math.round(heading.x), Math.round(section.width)]);
  // Nothing between the card and the section cuts its shadow off at the sides.
  expect(await card.evaluate((li) => {
    for (let el = li.parentElement; el && el.tagName !== 'SECTION'; el = el.parentElement) {
      const cut = getComputedStyle(el).overflowX !== 'visible';
      if (cut && li.getBoundingClientRect().left - el.getBoundingClientRect().left < 24) return el.className;
    }
    return null;
  })).toBeNull();
  const facts = await card.locator('p.tabular-nums').textContent();
  expect(facts).toContain('4\u00a0exercises · 12\u00a0sets');
  expect(facts).toMatch(/[\d,.]+\u00a0kg/);
});

test('a coach logs a first workout: the header shows week 1', async ({ page }) => {
  coach.allow('workout_logs');
  const start = (date: string | null) => { coach.tables.users = coach.tables.users.map((u) => (u.id === ASHA_ID ? { ...u, package_start_date: date } : u)); };
  start(null);
  coach.tables.workout_logs = [];
  // The database starts the program with the first workout (migration 20). The fake has no triggers, so the test does it.
  await page.route(`${FAKE_SUPABASE}/rest/v1/workout_logs**`, (route) => {
    if (route.request().method() === 'POST') start((route.request().postDataJSON() as { date: string }).date);
    return route.fallback();
  });
  await page.goto(tab);
  const header = page.getByTestId('client-header');
  await expect(header).toContainText('Asha');
  await expect(header).not.toContainText(/Week \d/);
  await logs(page).getByRole('button', { name: 'Log workout' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('spinbutton').first().fill('40');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  expect(written()).toEqual(['POST workout_logs']);
  await expect(header).toContainText(/Week 1 of \d+/);
});

test('a coach logs a workout of a finished client: the header no longer says “Finished”', async ({ page }) => {
  coach.allow('workout_logs');
  coach.tables.users = coach.tables.users.map((u) => (u.id === ASHA_ID ? { ...u, created_at: '2026-01-10T09:00:00+05:30', package_start_date: '2026-01-12', package_duration: 3 } : u));
  for (const table of ['daily_check_ins', 'weekly_check_ins', 'workout_logs', 'run_logs', 'coach_client_history']) coach.tables[table] = coach.tables[table].filter((r) => ![r.user_id, r.client_id].includes(ASHA_ID));
  await page.goto(tab);
  const header = page.getByTestId('client-header');
  await expect(header.getByText('Finished', { exact: true })).toBeVisible();
  await logs(page).getByRole('button', { name: 'Log workout' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('spinbutton').first().fill('40');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(header.getByText('Needs attention', { exact: true })).toBeVisible();
  await expect(header.getByText('Finished', { exact: true })).toHaveCount(0);
});

test('the workouts can’t be read: not “none”, and Retry brings them', async ({ page }) => {
  const mend = await breakReads(page, 'workout_logs');
  await page.goto(tab);
  await expect(logs(page)).toContainText("Couldn't load Asha's workouts");
  await expect(logs(page)).not.toContainText('No workouts');
  await expect(logs(page).getByRole('button', { name: 'Log workout' })).toBeVisible();
  mend();
  await logs(page).getByRole('button', { name: 'Retry' }).click();
  await expect(logs(page)).toContainText('14–20 Dec');
});

test('a client’s own workout logs: the page title, then the weeks, then each workout', async ({ page }) => {
  const session = authSession('client');
  const user = { ...session.user, app_metadata: { ...session.user.app_metadata, role: 'trial' }, user_metadata: { ...session.user.user_metadata, role: 'trial' } };
  await page.addInitScript((value) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(value)), { ...session, user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(user) }));
  await page.goto('/workout-logs');
  const main = page.getByRole('main');
  await expect(main.getByRole('listitem').first()).toBeVisible();
  const levels = await main.locator('h1, h2, h3, h4').evaluateAll((all) => all.map((h) => Number(h.tagName[1])));
  expect(levels.slice(0, 3)).toEqual([1, 2, 3]);
  expect(levels.every((level, i) => i === 0 || level - levels[i - 1] <= 1)).toBe(true);
});

test('a client’s own page: the plan and notes to read, with nothing to change', async ({ page }) => {
  // The shots build sends a client's sign-in to the new app; a role that is neither coach's nor admin's gets a client's pages.
  const session = authSession('client');
  const user = { ...session.user, app_metadata: { ...session.user.app_metadata, role: 'trial' }, user_metadata: { ...session.user.user_metadata, role: 'trial' } };
  await page.addInitScript((value) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(value)), { ...session, user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(user) }));
  await page.goto('/plans');
  await expect(page.getByTestId('text-plans-title')).toBeVisible();
  await expect(day(page, 1)).toContainText('Full body A');
  await expect(notes(page).getByRole('textbox', { name: 'Training notes' })).toBeDisabled();
  await expect(notes(page).getByRole('textbox', { name: 'Cardio' })).toBeDisabled();
  await expect(plan(page).getByRole('combobox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /edit|confirm|copy|save/i })).toHaveCount(0);
  await expect(page.getByTestId('tab-meal')).toBeVisible();
});

/** A second template for Intermediate, Gym Workout, 4 days: saved before the newest one, its ids above and below that one's. */
const templateRows = (name: string | null, coachId: string | null, savedOn: string, ids: number[]) => ids.map((id, n) => ({
  id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`, coach_id: coachId, template_name: name, level: 'Intermediate', workout_type: 'GYM_WORKOUT', sub_category: null,
  days_per_week: 4, day_number: n + 1, focus: `${name ?? 'Unnamed'} ${n + 1}`, exercises: JSON.stringify([{ name: `${name ?? 'Unnamed'} move ${n + 1}`, sets: 3, reps: '10' }]), created_at: savedOn,
}));

test('two templates for one choice: every day is the newest one’s, the tab says which, and Confirm writes only those', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  coach.tables.workout_templates = [
    ...templateRows('Older split', COACH_ID, '2026-10-01T09:00:00+00:00', [999999999991, 2, 999999999993, 4]),
    ...templateRows('Newest split', COACH_ID, '2026-12-01T09:00:00+00:00', [1, 999999999992, 3, 999999999994]),
  ];
  await page.goto(tab);
  await expect(plan(page)).not.toContainText('From ');   // Asha's own rows come from no template
  await another(page);
  for (const n of [1, 2, 3, 4]) await expect(day(page, n)).toContainText(`Newest split ${n}`);
  await expect(plan(page).getByText('From your template “Newest split”. You have 1 other for this choice under Templates.', { exact: true })).toBeVisible();
  await confirmPlan(page).click();
  await expect(page.getByText('Asha now follows this plan.', { exact: true })).toBeVisible();
  expect(names(coach.writes[0].body)).toEqual([1, 2, 3, 4].map((n) => [`Newest split move ${n}`]));
});

test('shared templates are named as shared, one without a name too', async ({ page }) => {
  coach.tables.workout_templates = [
    ...templateRows('Gym starter', null, '2026-10-01T09:00:00+00:00', [11, 12, 13, 14]),
  ];
  await page.goto(tab);
  await another(page);
  await expect(plan(page).getByText('From the shared template “Gym starter”.', { exact: true })).toBeVisible();
  coach.tables.workout_templates = [...coach.tables.workout_templates, ...templateRows(null, null, '2026-12-01T09:00:00+00:00', [21, 22, 23, 24])];
  await page.reload();
  await another(page);
  await expect(plan(page).getByText('From a shared template. There is 1 other for this choice under Templates.', { exact: true })).toBeVisible();
  await expect(day(page, 1)).toContainText('Unnamed 1');
});

test('a client’s own page gets the same whole template, and nothing about templates is said', async ({ page }) => {
  coach.tables.workout_templates = [
    ...templateRows('Older split', null, '2026-10-01T09:00:00+00:00', [999999999991, 2, 999999999993, 4]),
    ...templateRows('Newest split', null, '2026-12-01T09:00:00+00:00', [1, 999999999992, 3, 999999999994]),
  ];
  coach.tables.users = coach.tables.users.map((u) => (u.id === ASHA_ID ? { ...u, active_workout_plan: JSON.stringify({ level: 'Intermediate', workoutType: 'GYM_WORKOUT', subCategory: '', daysPerWeek: 4 }) } : u));
  const session = authSession('client');
  const user = { ...session.user, app_metadata: { ...session.user.app_metadata, role: 'trial' }, user_metadata: { ...session.user.user_metadata, role: 'trial' } };
  await page.addInitScript((value) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(value)), { ...session, user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(user) }));
  await page.goto('/plans');
  for (const n of [1, 2, 3, 4]) await expect(day(page, n)).toContainText(`Newest split ${n}`);
  await expect(plan(page)).not.toContainText(/template/i);
});

test('“Confirm plan” with an edit not yet saved: what was typed stays, and the plan is the current one', async ({ page }) => {
  coach.allow('users');
  // An earlier plan of Asha's, kept without exercise ids, and another plan is the one followed now.
  coach.tables.workout_plans = coach.tables.workout_plans.map((r) => ({ ...r, exercises: JSON.stringify((JSON.parse(r.exercises as string) as { id?: string }[]).map(({ id, ...rest }) => rest)) }));
  coach.tables.users = coach.tables.users.map((u) => (u.id === ASHA_ID ? { ...u, active_workout_plan: JSON.stringify({ level: 'Intermediate', workoutType: 'GYM_WORKOUT', subCategory: '', daysPerWeek: 4 }) } : u));
  await page.goto(tab);
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  await pick(page, 'Level', 'Beginner');
  await pick(page, 'Workout type', 'Gym Workout');
  await pick(page, 'Category', '0 Experience');
  await pick(page, 'Days per week', '3 days');
  await page.getByTestId('button-edit-plan').click();
  await openDay(page, 1);
  const name = day(page, 1).getByRole('textbox', { name: 'Exercise name' }).first();
  await name.fill('Box squat');
  await page.clock.setFixedTime(new Date(NOW.getTime() + 60_000));   // a second read gives the exercises without an id new ones
  await confirmPlan(page).click();
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  await page.waitForLoadState('networkidle');   // whatever is read again has arrived
  await expect(name).toHaveValue('Box squat');
  expect(written()).toEqual(['PATCH users']);
});

test('a copied plan is what the other client’s tab says they follow', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  coach.tables.users = coach.tables.users.map((u) => (u.id === PRIYA_ID ? { ...u, active_workout_plan: JSON.stringify({ level: 'Intermediate', workoutType: 'GYM_WORKOUT', subCategory: '', daysPerWeek: 4 }) } : u));
  const go = (id: string) => page.evaluate((to) => window.history.pushState({}, '', to), `/clients/${id}/training`);
  await page.goto(`/clients/${PRIYA_ID}/training`);
  await expect(plan(page).getByRole('combobox', { name: 'Level' })).toContainText('Intermediate');
  await go(ASHA_ID);
  await plan(page).getByRole('button', { name: 'Copy to another client' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: 'Priya Nair' }).click();
  await dialog.getByRole('button', { name: /^Copy to 1/ }).click();
  await expect(page.getByText('Workout plan copied', { exact: true })).toBeVisible();
  await go(PRIYA_ID);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Priya');
  await expect(plan(page).getByRole('combobox', { name: 'Level' })).toContainText('Beginner');
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  await expect(plan(page)).not.toContainText('follows');
});

const exerciseName = (page: Page) => day(page, 1).getByRole('textbox', { name: 'Exercise name' }).first();
const editFirstName = async (page: Page, value: string) => {
  await page.getByTestId('button-edit-plan').click();
  await openDay(page, 1);
  await exerciseName(page).fill(value);
};
const planFor4 = { level: 'Intermediate', workoutType: 'GYM_WORKOUT', subCategory: '', daysPerWeek: 4 };
/** Another moment: days read again get new ids where the exercises have none. */
const later = (page: Page) => page.clock.setFixedTime(new Date(NOW.getTime() + 60_000));
/** A copy goes to these clients. */
const copyTo = async (page: Page, ...who: string[]) => {
  await plan(page).getByRole('button', { name: 'Copy to another client' }).click();
  const dialog = page.getByRole('dialog');
  for (const name of who) await dialog.getByRole('checkbox', { name }).click();
  await dialog.getByRole('button', { name: /^Copy to \d/ }).click();
};
const withoutIds = () => {
  coach.tables.workout_plans = coach.tables.workout_plans.map((r) => ({ ...r, exercises: JSON.stringify((JSON.parse(r.exercises as string) as { id?: string }[]).map(({ id, ...rest }) => rest)) }));
};

test('a template edited and not saved: “Confirm plan” keeps what was typed, and “Save plan” saves it for this choice', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  await page.goto(tab);
  await another(page);
  await editFirstName(page, 'Box squat');
  await confirmPlan(page).click();
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  await page.waitForLoadState('networkidle');   // the copied days have been read
  await expect(exerciseName(page)).toHaveValue('Box squat');
  await expect(page.getByTestId('button-save-plan')).toBeVisible();
  const before = coach.writes.length;
  await page.getByTestId('button-save-plan').click();
  await expect(page.getByTestId('button-edit-plan')).toBeVisible();
  expect(written().slice(before)).toEqual(['POST workout_plans']);
  const rows = coach.writes.at(-1)!.body as Record<string, unknown>[];
  const copied = coach.writes[before - 2].body as Record<string, unknown>[];   // what Confirm wrote, before it pointed Asha to it
  expect(rows.map(({ exercises, created_at, ...rest }) => rest)).toEqual(copied.map(({ exercises, created_at, ...rest }) => ({ ...rest, sub_category: null })));
  expect(names(rows)).toEqual(names(copied).map((list, d) => (d ? list : ['Box squat', ...list.slice(1)])));
  expect(rows[0]).toMatchObject({ user_id: ASHA_ID, level: 'Intermediate', workout_type: 'GYM_WORKOUT', days_per_week: 4 });
  await expect(page.getByTestId('button-edit-plan')).toBeEnabled();   // the saved days, which have new ids, have been read
  await expect(day(page, 1)).toContainText('Box squat');   // and the day stays open
});

test('after “Save plan” the days read again are shown, and “Cancel” shows them too', async ({ page }) => {
  coach.allow('workout_plans');
  await page.goto(tab);
  await editFirstName(page, 'Box squat');
  await page.getByTestId('button-save-plan').click();
  await expect(page.getByTestId('button-edit-plan')).toBeEnabled();   // the saved days have been read
  await expect(day(page, 1)).toContainText('Box squat');   // the day stays open
  await page.getByTestId('button-edit-plan').click();
  await exerciseName(page).fill('Front squat');
  await page.getByTestId('button-cancel-edit').click();
  await expect(day(page, 1)).toContainText('Box squat');
  await expect(day(page, 1)).not.toContainText('Front squat');
});

test('“Cancel” after a confirm during an edit shows the confirmed days', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  await page.goto(tab);
  await another(page);
  await editFirstName(page, 'Box squat');
  await confirmPlan(page).click();
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(exerciseName(page)).toHaveValue('Box squat');
  await page.getByTestId('button-cancel-edit').click();
  await expect(day(page, 1)).toContainText('Leg press');   // the day stays open
  await expect(day(page, 1)).not.toContainText('Box squat');
});

test('a plan being edited stays as typed when it is copied to another client', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  withoutIds();
  await page.goto(tab);
  await editFirstName(page, 'Box squat');
  await later(page);
  await copyTo(page, 'Priya Nair');
  await expect(page.getByText('Workout plan copied', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(exerciseName(page)).toHaveValue('Box squat');
});

test('while the days are being read again “Edit plan” waits, so that an edit starts from the newest', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  await page.goto(tab);
  const edit = page.getByTestId('button-edit-plan');
  await expect(edit).toBeEnabled();
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(new RegExp(`/rest/v1/workout_plans\\?select=.*${ASHA_ID}`), async (route) => { await gate; await route.fallback(); });
  // Someone else changes the plan; the copy makes the page read it again.
  coach.tables.workout_plans = coach.tables.workout_plans.map((r) => (r.user_id === ASHA_ID && r.day_number === 1 ? { ...r, focus: 'Changed since' } : r));
  await copyTo(page, 'Priya Nair');
  await expect(page.getByText('Workout plan copied', { exact: true })).toBeVisible();
  await expect(edit).toBeDisabled();
  release();
  await expect(day(page, 1)).toContainText('Changed since');
  await expect(edit).toBeEnabled();
});

test('another choice or client during an edit starts fresh: their days, nothing typed', async ({ page }) => {
  const go = (id: string) => page.evaluate((to) => window.history.pushState({}, '', to), `/clients/${id}/training`);
  const five = () => pick(page, 'Days per week', '5 days');
  const fresh = async () => {
    await expect(page.getByTestId('button-edit-plan')).toBeVisible();
    await expect(page.getByTestId('button-save-plan')).toHaveCount(0);
    await expect(plan(page)).not.toContainText('Box squat');
  };
  // Priya follows the same choice as the one typed into below. Both are read once first, so that going back to them is at once.
  coach.tables.users = coach.tables.users.map((u) => (u.id === PRIYA_ID ? { ...u, active_workout_plan: JSON.stringify(planFor4) } : u));
  await page.goto(`/clients/${PRIYA_ID}/training`);
  await expect(day(page, 4)).toBeVisible();
  await go(ASHA_ID);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Asha');
  await another(page);
  await expect(day(page, 4)).toBeVisible();
  await five();
  await expect(day(page, 5)).toBeVisible();
  await pick(page, 'Days per week', '4 days');
  await editFirstName(page, 'Box squat');
  await five();   // only the days change, so nothing else takes the editor down
  await expect(day(page, 5)).toBeVisible();
  await fresh();
  await pick(page, 'Days per week', '4 days');
  await editFirstName(page, 'Box squat');
  await go(PRIYA_ID);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Priya');
  await expect(day(page, 4)).toBeVisible();
  await fresh();
});

test('a copy that failed part way: those who got the plan show it', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  coach.tables.users = coach.tables.users.map((u) => (u.id === PRIYA_ID ? { ...u, active_workout_plan: JSON.stringify(planFor4) } : u));
  const go = (id: string) => page.evaluate((to) => window.history.pushState({}, '', to), `/clients/${id}/training`);
  const neha = coach.tables.users.find((u) => u.full_name === 'Neha Kapoor')!;
  await page.route(`${FAKE_SUPABASE}/rest/v1/users?id=eq.${neha.id}`, (route) => (route.request().method() !== 'PATCH' ? route.fallback()
    : route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"boom"}' })));
  await page.goto(`/clients/${PRIYA_ID}/training`);
  await expect(plan(page).getByRole('combobox', { name: 'Level' })).toContainText('Intermediate');
  await go(ASHA_ID);
  // The dialog is told of the failure by a rejection it doesn't catch; that is as it was, and not what this test is about.
  await page.evaluate(() => window.addEventListener('unhandledrejection', (e) => e.preventDefault()));
  await copyTo(page, 'Priya Nair', 'Neha Kapoor');
  await expect(page.getByText('boom', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await go(PRIYA_ID);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Priya');
  await expect(plan(page).getByRole('combobox', { name: 'Level' })).toContainText('Beginner');
});

test('an admin viewing as the coach: the coach’s own template comes first, and the line says which', async ({ page }) => {
  coach.tables.workout_templates = [
    ...templateRows('Coach split', COACH_ID, '2026-10-01T09:00:00+00:00', [31, 32, 33, 34]),
    ...templateRows('Gym starter', null, '2026-12-01T09:00:00+00:00', [41, 42, 43, 44]),
  ];
  coach.tables.users = coach.tables.users.map((u) => (u.id === ASHA_ID ? { ...u, active_workout_plan: JSON.stringify(planFor4) } : u));
  await page.addInitScript((id) => sessionStorage.setItem('dawnage_viewed_coach_id', id), COACH_ID);
  await page.addInitScript((id) => {
    const stored = JSON.parse(localStorage.getItem('sb-preview-auth-token')!);
    stored.user = { ...stored.user, id, app_metadata: { ...stored.user.app_metadata, role: 'admin' }, user_metadata: { ...stored.user.user_metadata, role: 'admin' } };
    localStorage.setItem('sb-preview-auth-token', JSON.stringify(stored));
  }, ADMIN_ID);
  await page.goto(tab);
  await expect(day(page, 1)).toContainText('Coach split 1');
  await expect(plan(page).getByText('From your template “Coach split”.', { exact: true })).toBeVisible();
});
