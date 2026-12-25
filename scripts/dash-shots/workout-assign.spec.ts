/** Templates → Workouts: assigning replaces a client's whole plan, so a template that wasn't read, or is empty, must never be assigned. */
import { expect, test, type Page } from '@playwright/test';
import { ASHA_ID } from './fixtures';
import { coachPage } from './meal-page';

const coach = coachPage();

const choose = async (page: Page, name: string) => { await page.getByText(name, { exact: true }).click(); };
const title = (page: Page, text: string) => page.getByText(text, { exact: true });
const assignButton = (page: Page) => page.getByRole('button', { name: 'Assign', exact: true });
const assignToAsha = async (page: Page) => {
  await assignButton(page).click();
  const dialog = page.getByRole('dialog', { name: 'Assign Template' });
  await dialog.getByText('Asha Rao').click();
  await dialog.getByRole('button', { name: /^Assign/ }).click();
  await expect(dialog).toHaveCount(0);
};
const plan = () => coach.tables.workout_plans.filter((row) => row.user_id === ASHA_ID);
/** The read of one template's days fails until the returned function is called; the list of templates still loads. */
const breakDays = async (page: Page) => {
  let broken = true;
  await page.route((url) => url.pathname.endsWith('/rest/v1/workout_templates') && url.searchParams.get('select') === '*', (route) => (broken && route.request().method() === 'GET'
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"boom"}' })
    : route.fallback()));
  return () => { broken = false; };
};
const failed = (page: Page) => page.getByRole('alert').filter({ hasText: "Couldn't load this template." });
const nothingToDo = async (page: Page) => {
  for (const name of ['Assign', 'Save', 'Push to Global', 'Add Exercise', 'Day']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  await expect(page.getByPlaceholder('Exercise name')).toHaveCount(0);
};

test('a template that was read replaces the client’s plan with its days', async ({ page }) => {
  coach.allow('workout_plans', 'users');
  await page.goto('/coach/templates');
  await choose(page, 'Riya full body');
  await expect(page.getByPlaceholder('Exercise name').first()).toBeVisible();
  await assignToAsha(page);
  await expect(title(page, 'Assigned')).toBeVisible();
  expect(plan().map((row) => row.day_number)).toEqual([1, 2, 3]);
  expect(coach.writes.map((w) => `${w.method} ${w.table}`)).toEqual(['DELETE workout_plans', 'POST workout_plans', 'PATCH users']);
});

test('a template whose days can’t be read offers nothing, and comes back on Try again', async ({ page }) => {
  const mend = await breakDays(page);
  await page.goto('/coach/templates');
  await choose(page, 'Riya full body');
  await expect(failed(page)).toBeVisible();
  await nothingToDo(page);
  mend();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByPlaceholder('Exercise name').first()).toBeVisible();
  await expect(assignButton(page)).toBeVisible();
});

test('the days of the template shown before are not left under the name of one that can’t be read', async ({ page }) => {
  await page.goto('/coach/templates');
  await choose(page, 'Riya full body');
  await expect(page.getByPlaceholder('Exercise name').first()).toBeVisible();
  await breakDays(page);
  await choose(page, 'Riya upper lower');
  await expect(failed(page)).toBeVisible();
  await nothingToDo(page);
});

test('a template waiting for a connection offers nothing, and is read once it is back', async ({ page, context }) => {
  await page.goto('/coach/templates');
  await expect(title(page, 'Riya full body')).toBeVisible();
  await context.setOffline(true);
  await choose(page, 'Riya full body');
  await expect(page.getByText('Waiting for a connection.')).toBeVisible();
  await nothingToDo(page);
  await context.setOffline(false);
  await expect(page.getByPlaceholder('Exercise name').first()).toBeVisible();
});

test('an empty template is refused, and the client keeps their plan', async ({ page }) => {
  const before = plan();
  expect(before.length).toBeGreaterThan(0);
  await page.goto('/coach/templates');
  await expect(title(page, 'Riya full body')).toBeVisible();
  // Someone deletes it before it is opened: the editor offers the empty days of a new template.
  coach.tables.workout_templates = coach.tables.workout_templates.filter((row) => row.template_name !== 'Riya full body');
  await choose(page, 'Riya full body');
  await expect(assignButton(page)).toBeVisible();
  await assignToAsha(page);
  await expect(page.getByText("This template is empty, so it wasn't assigned. Your clients keep the plans they have.", { exact: true })).toBeVisible();
  expect(coach.writes).toEqual([]);
  expect(plan()).toEqual(before);
});

test('a template with only the days’ names, say a walk, can still be assigned', async ({ page }) => {
  coach.allow('workout_plans', 'users');
  coach.tables.workout_templates = coach.tables.workout_templates.map((row) => (row.template_name === 'Riya full body' ? { ...row, focus: '30 min walk', exercises: '[]' } : row));
  await page.goto('/coach/templates');
  await choose(page, 'Riya full body');
  await expect(page.getByRole('tab', { name: /30 min walk/ }).first()).toBeVisible();
  await assignToAsha(page);
  await expect(title(page, 'Assigned')).toBeVisible();
  expect(plan().map((row) => row.focus)).toEqual(['30 min walk', '30 min walk', '30 min walk']);
});
