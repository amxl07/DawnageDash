/** A client's own pages around the meal plan: the list of clients after a publish, the private note, and the Profile tab. */
import { expect, test, type Page } from '@playwright/test';
import { ASHA_ID, PRIYA_ID, authSession } from './fixtures';
import { amount, coachPage, open, status } from './meal-page';

const coach = coachPage();
const clientsLink = (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Clients', exact: true });
const summary = (page: Page) => page.getByRole('region', { name: /summary$/ });
const noteField = (page: Page) => page.getByRole('textbox', { name: 'Private note' });
/** From the list of clients to a client's page, without loading the app again. */
const openFromList = async (page: Page, name: string) => {
  await page.getByRole('row').filter({ hasText: name }).getByRole('button').last().click();
  await page.getByRole('menuitem', { name: 'View Dashboard' }).click();
};
const NOTES = '**/rest/v1/coach_notes*';

test('M1: the list of clients shows the plan that was just published', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await page.goto('/coach/clients');
  const priya = page.getByRole('row').filter({ hasText: 'Priya Nair' });
  await expect(priya).toContainText('1750 cal');
  await openFromList(page, 'Priya Nair');
  await page.getByRole('tab', { name: 'Nutrition', exact: true }).click();
  await expect(amount(page, 'Rice, raw')).toBeVisible();
  await page.getByRole('button', { name: 'Edit targets' }).click();
  await page.getByRole('dialog').getByLabel('Calories').fill('1400');
  await page.getByRole('dialog').getByRole('button', { name: 'Save targets' }).click();
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await expect(status(page)).toContainText('Published');
  await clientsLink(page).click();
  await expect(priya).toContainText('1400 cal');
});

test('the private note: when it can’t be read again, no old note is offered for editing', async ({ page }) => {
  coach.allow('coach_notes');
  coach.tables.coach_notes = [{ client_id: PRIYA_ID, note: 'Old note', updated_at: '2026-12-10T00:00:00Z' }];
  await open(page, PRIYA_ID, 'Rice, raw');
  await expect(summary(page)).toContainText('Old note');
  // Someone writes a newer one, and this browser can't read it.
  coach.tables.coach_notes = [{ client_id: PRIYA_ID, note: 'Newer note, from the phone', updated_at: '2026-12-19T00:00:00Z' }];
  await page.route(NOTES, (route) => route.abort('failed'));
  await summary(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(summary(page).getByRole('alert')).toHaveText("Couldn't read the latest note, so it can't be edited yet.");
  await expect(noteField(page)).toHaveCount(0);
  await page.unroute(NOTES);
  await summary(page).getByRole('button', { name: 'Try again' }).click();
  await expect(noteField(page)).toHaveValue('Newer note, from the phone');
  await expect(summary(page).getByRole('alert')).toHaveCount(0);
});

test('the private note: one that was never read isn’t called empty, also without a connection', async ({ page, context }) => {
  coach.tables.coach_notes = [{ client_id: PRIYA_ID, note: 'Knee surgery in March', updated_at: '2026-12-10T00:00:00Z' }];
  await page.route(NOTES, (route) => route.abort('failed'));
  await open(page, PRIYA_ID, 'Rice, raw');
  await expect(summary(page).getByRole('alert')).toHaveText("Couldn't read the note.");
  await expect(summary(page)).not.toContainText('No note yet.');
  await context.setOffline(true);
  await summary(page).getByRole('button', { name: 'Try again' }).click();
  await expect(summary(page).getByRole('alert')).toBeVisible();
  await expect(summary(page).getByRole('button', { name: 'Try again' })).toBeEnabled();   // it doesn't wait for the connection in silence
  await context.setOffline(false);
  await page.unroute(NOTES);
  await summary(page).getByRole('button', { name: 'Try again' }).click();
  await expect(summary(page)).toContainText('Knee surgery in March');
  await summary(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(noteField(page)).toHaveValue('Knee surgery in March');
});
