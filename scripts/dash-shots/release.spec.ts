/**
 * A tab that stays open across a release (F-I1, T12-20). The files of its pages are gone by then, and Vercel answers index.html for
 * them. Also: a page that fails to draw.
 */
import { expect, test, type Page } from '@playwright/test';
import { NOW, PRIYA_ID } from './fixtures';
import { RPC, amount, coachPage, meal, open, status, storedDraft } from './meal-page';

const coach = coachPage();

/** From now on the file of this page is gone. `until` puts it back, as the new release does once the app has reloaded. */
async function pageCodeGone(page: Page, name: string, answer: 'index.html' | 'no answer' = 'index.html') {
  const file = `**/assets/${name}-*.js`;
  await page.route(file, (route) => (answer === 'no answer' ? route.abort('failed') : route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><div id="root"></div>' })));
  return () => page.unroute(file);
}
/** How many times the app itself was loaded from here on. */
const countLoads = (page: Page, onLoad?: () => Promise<void>) => {
  const loads: string[] = [];
  page.on('request', (request) => {
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
    loads.push(new URL(request.url()).pathname);
    void onLoad?.();
  });
  return loads;
};
const clientsLink = (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Clients', exact: true });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const roster = (page: Page) => page.getByText('Vikram Shah').first();
const notice = (page: Page) => page.getByRole('main').getByRole('alert');
const editRice = async (page: Page) => {
  await open(page, PRIYA_ID, 'Rice, raw');
  await amount(page, 'Rice, raw').fill('80');
  await expect(status(page)).toHaveText('Unpublished changes · kept on this device');
};
const leave = (page: Page, answer: string) => page.getByRole('dialog').getByRole('button', { name: answer }).click();
const holdPublish = async (page: Page) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await route.fallback(); });
  return () => release();
};

test('the page the coach asked for opens after one reload, and what was kept on the device is still there', async ({ page }) => {
  await editRice(page);
  const kept = await storedDraft(page, PRIYA_ID);
  const back = await pageCodeGone(page, 'CoachClientsPage');
  const loads = countLoads(page, back);
  await clientsLink(page).click();
  await leave(page, 'Keep for later');
  await expect(roster(page)).toBeVisible();
  expect(loads).toEqual(['/coach/clients']);
  expect(await storedDraft(page, PRIYA_ID)).toEqual(kept);
  await page.goBack();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
});

test('a client’s tab too', async ({ page }) => {
  await open(page, PRIYA_ID, 'Rice, raw');
  const loads = countLoads(page, await pageCodeGone(page, 'CheckIns'));
  await tab(page, 'Check-ins').click();
  await expect(page.getByRole('main').getByText(/Check-in/).nth(1)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(loads).toEqual([`/clients/${PRIYA_ID}/check-ins`]);
});

test('never a reload loop: when the file stays away there is one reload, then a message with the menu still there', async ({ page }) => {
  await open(page, PRIYA_ID, 'Rice, raw');
  const back = await pageCodeGone(page, 'CoachClientsPage');
  const loads = countLoads(page);
  await clientsLink(page).click();
  await expect(notice(page)).toContainText("Couldn't open this page");
  await expect(notice(page)).toContainText("There is a new version. Reload to open this page. If that doesn't help, try again in a few minutes.");
  await page.waitForTimeout(1500);
  expect(loads).toHaveLength(1);
  // The rest of the app still works, and coming back asks for nothing more than a press on Reload.
  await page.getByRole('navigation').getByRole('link', { name: 'Templates', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Meal Plan' })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await clientsLink(page).click();
  await expect(notice(page)).toBeVisible();
  expect(loads).toHaveLength(1);
  await back();
  await notice(page).getByRole('button', { name: 'Reload' }).click();
  await expect(roster(page)).toBeVisible();
  expect(loads).toHaveLength(2);
  // Minutes later there may be another release.
  await page.clock.setFixedTime(new Date(NOW).getTime() + 6 * 60_000);
  await open(page, PRIYA_ID, 'Rice, raw');
  const again = countLoads(page, await pageCodeGone(page, 'CoachClientsPage'));
  await clientsLink(page).click();
  await expect(roster(page)).toBeVisible();
  expect(again).toHaveLength(1);
});

test('no reload while a plan is on its way to a client', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await editRice(page);
  const back = await pageCodeGone(page, 'CoachClientsPage');
  const loads = countLoads(page);
  const release = await holdPublish(page);
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await clientsLink(page).click();
  await leave(page, 'Leave now');
  const reload = notice(page).getByRole('button', { name: 'Reload' });
  await expect(notice(page)).toContainText('A plan is still being sent. You can reload once that is done.');
  await expect(reload).toBeDisabled();
  release();
  await expect(reload).toBeEnabled();
  await expect(notice(page)).not.toContainText('still being sent');
  expect(coach.writes).toHaveLength(1);
  expect(loads).toEqual([]);
  await back();
  await reload.click();
  await expect(roster(page)).toBeVisible();
});

test('no reload over a message that a client doesn’t have the plan', async ({ page }) => {
  await editRice(page);
  await pageCodeGone(page, 'CoachClientsPage');
  const loads = countLoads(page);
  const code = await holdTemplates(page);
  await page.route(RPC, async (route) => { await code.asked; await route.abort('failed'); });
  await page.getByRole('button', { name: 'Publish to Priya' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Templates', exact: true }).click();
  await leave(page, 'Leave now');
  await expect(page.getByText("Couldn't publish Priya's plan.").first()).toBeVisible();
  code.release();
  await expect(page.getByRole('tab', { name: 'Meal Plan' })).toBeVisible();
  await clientsLink(page).click();
  await expect(notice(page)).toContainText("Couldn't open this page");
  await expect(page.getByText("Couldn't publish Priya's plan.").first()).toBeVisible();
  expect(loads).toEqual([]);
});
/** The templates page's code, held back until the coach is on their way there. */
async function holdTemplates(page: Page) {
  let [ask, release] = [() => {}, () => {}];
  const asked = new Promise<void>((resolve) => { ask = resolve; });
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/assets/TemplateBuilderPage-*.js', async (route) => { ask(); await held; await route.continue(); });
  return { asked, release: () => release() };
}

test('no reload while the only copy of the changes is on the screen', async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('dawnage-meal-draft')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  });
  await open(page, PRIYA_ID, 'Rice, raw');
  await amount(page, 'Rice, raw').fill('80');
  await expect(status(page)).toHaveText("Unpublished changes · not saved on this device");
  await pageCodeGone(page, 'Measurements');
  const loads = countLoads(page);
  // Back and Forward leave without a question.
  await page.evaluate((path) => history.pushState(null, '', path), `/clients/${PRIYA_ID}/progress`);
  await expect(notice(page)).toContainText("Couldn't open this page");
  expect(loads).toEqual([]);
});

test('without a connection there is a message, not the browser’s own error page', async ({ page }) => {
  await open(page, PRIYA_ID, 'Rice, raw');
  const back = await pageCodeGone(page, 'CoachClientsPage', 'no answer');
  await page.route('**/*', (route) => (new URL(route.request().url()).pathname === '/' ? route.abort('failed') : route.fallback()));
  const loads = countLoads(page);
  await clientsLink(page).click();
  await expect(notice(page)).toContainText("Couldn't open this page");
  await expect(notice(page)).toContainText('Check your connection, then reload.');
  expect(loads).toEqual([]);
  await back();
  await notice(page).getByRole('button', { name: 'Reload' }).click();
  await expect(roster(page)).toBeVisible();
});

test('a page that fails to draw says so, and the menu stays', async ({ page }) => {
  coach.tables.users = coach.tables.users.map((u) => (u.id === PRIYA_ID ? { ...u, phone_number: 9198000 } : u));
  await page.goto(`/clients/${PRIYA_ID}/nutrition`);
  await expect(notice(page)).toContainText('Something went wrong');
  await expect(notice(page)).toContainText("This page couldn't be shown. Reload it, or open another page.");
  await expect(notice(page).getByRole('button', { name: 'Reload' })).toBeVisible();
  await clientsLink(page).click();
  await expect(roster(page)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test('one tab that fails to draw leaves the client’s other tabs open', async ({ page }) => {
  await open(page, PRIYA_ID, 'Rice, raw');
  await page.route('**/assets/WeeklyFeedback-*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export default function Broken() { throw new Error("cannot draw"); }' }));
  await tab(page, 'Feedback').click();
  await expect(notice(page)).toContainText('Something went wrong');
  await tab(page, 'Nutrition').click();
  await expect(meal(page, 'lunch')).toBeVisible();
});
