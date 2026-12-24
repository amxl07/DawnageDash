/**
 * Templates → Workouts: assigning deletes a client's whole plan and then writes the template's days, so an empty template must never be
 * assigned. What happens to a template that couldn't be read, and what a normal assign sends, is in workout-templates.spec.ts.
 */
import { expect, test, type Page } from '@playwright/test';
import { ASHA_ID } from './fixtures';
import { coachPage } from './meal-page';

const coach = coachPage();

const plan = () => coach.tables.workout_plans.filter((row) => row.user_id === ASHA_ID);
const assignToAsha = async (page: Page) => {
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: 'Asha Rao' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to 1 client' }).click();
};
const toast = (page: Page, text: string) => page.locator('li').filter({ hasText: text });

test('an empty template is refused, and the client keeps their plan', async ({ page }) => {
  const before = plan();
  expect(before.length).toBeGreaterThan(0);
  await page.goto('/coach/templates');
  await page.getByRole('button', { name: 'New template' }).click();
  const dialog = page.getByRole('dialog', { name: 'New workout template' });
  await dialog.getByRole('textbox', { name: 'Template name' }).fill('Not filled yet');
  await dialog.getByRole('combobox', { name: 'Workout type' }).click();
  await page.getByRole('option', { name: 'Gym Workout' }).click();
  await dialog.getByRole('spinbutton', { name: 'Days a week' }).fill('3');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await assignToAsha(page);
  await expect(toast(page, "This template is empty, so it wasn't assigned. Your clients keep the plans they have.")).toBeVisible();
  expect(coach.writes).toEqual([]);
  expect(plan()).toEqual(before);
});

test('a template with only the days’ names, say a walk, can still be assigned', async ({ page }) => {
  coach.allow('workout_plans', 'users');
  coach.tables.workout_templates = coach.tables.workout_templates.map((row) => (row.template_name === 'Riya full body' ? { ...row, focus: '30 min walk', exercises: '[]' } : row));
  await page.goto('/coach/templates');
  await page.getByRole('region', { name: 'Your templates' }).getByRole('button', { name: /^Riya full body/ }).click();
  await expect(page.getByTestId('template-day-1')).toContainText('30 min walk');
  await assignToAsha(page);
  await expect(toast(page, 'Assigned to 1 client')).toBeVisible();
  expect(plan().map((row) => row.focus)).toEqual(['30 min walk', '30 min walk', '30 min walk']);
});
