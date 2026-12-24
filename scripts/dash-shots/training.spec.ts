/** A client's Training tab: the plan, the notes and the logged workouts, what a coach can do with them, what fails, and the client's own page. */
import { expect, test, type Page } from '@playwright/test';
import { ASHA_ID, authSession } from './fixtures';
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

test('another plan: what Asha follows is said, and Confirm sends the same writes', async ({ page }) => {
  coach.allow('users', 'workout_plans');
  await page.goto(tab);
  await pick(page, 'Level', 'Intermediate');
  await pick(page, 'Workout type', 'Gym Workout');
  await pick(page, 'Days per week', '4 days');
  await expect(plan(page)).toContainText('Asha follows Beginner · Gym Workout · 0 Experience · 3 days now.');
  await expect(plan(page).getByRole('button', { name: 'Copy to another client' })).toHaveCount(0);   // a template isn't theirs to copy
  await plan(page).getByRole('button', { name: 'Confirm plan' }).click();
  await expect(plan(page).getByText('Current plan')).toBeVisible();
  expect(written()).toEqual(['PATCH users', 'DELETE workout_plans', 'POST workout_plans']);
  expect(coach.writes[0].body).toEqual({ active_workout_plan: JSON.stringify({ level: 'Intermediate', workoutType: 'GYM_WORKOUT', subCategory: '', daysPerWeek: 4 }) });
  expect(coach.writes[2].body).toHaveLength(4);
  await expect(page.getByText('Plan confirmed', { exact: true })).toBeVisible();
  await expect(page.getByText('Asha now follows this plan.', { exact: true })).toBeVisible();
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

  await page.getByTestId('button-edit-plan').click();
  await day(page, 1).getByRole('button', { name: 'Edit day 1' }).click();
  await page.getByRole('textbox', { name: 'Focus of day 1' }).fill('Legs');
  await day(page, 1).getByRole('textbox', { name: 'Exercise name' }).first().fill('Hack squat');
  await day(page, 1).getByRole('button', { name: 'Remove Plank' }).click();
  await page.getByTestId('button-save-plan').click();
  await expect(page.getByTestId('button-edit-plan')).toBeVisible();
  expect(written()).toEqual(['DELETE workout_plans', 'POST workout_plans']);
  const rows = coach.writes[1].body as { focus: string; day_number: number; sub_category: string }[];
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
  expect(names(coach.writes[1].body)[0].slice(0, 2)).toEqual(['Chest press machine', 'Leg press']);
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
