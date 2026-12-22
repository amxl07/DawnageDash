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
