/** Completed clients: who finished the program or stopped early, finding one, and starting them again. */
import { expect, test, type Page } from '@playwright/test';
import { FINISHED, type Row } from './fixtures';
import { coachPage } from './meal-page';

const [IMRAN, TARA, MEENA] = FINISHED;
const WAITING: Row = { id: 'waiting-1', role: 'client', coach_id: null, full_name: 'Farhan Qadri', email: 'farhan.qadri@example.invalid', created_at: '2026-12-15T09:00:00Z' };

const main = (page: Page) => page.getByRole('main');
const cards = (page: Page) => main(page).getByRole('listitem');
const card = (page: Page, person: Row) => cards(page).filter({ hasText: person.full_name as string });
const search = (page: Page) => main(page).getByRole('searchbox', { name: 'Search by name or email' });
const open = async (page: Page) => {
  await page.goto('/coach/completed');
  await expect(page.getByRole('heading', { level: 1, name: 'Completed clients' })).toBeVisible();
};
const isUnassignedRead = (url: URL) => url.pathname.endsWith('/rest/v1/users') && url.search.includes('coach_id=is.null');

const coach = coachPage();
test.beforeEach(() => { coach.tables.users = [...coach.tables.users, WAITING, ...FINISHED]; });

test('who was in the program, those who stopped early first, then the latest to finish', async ({ page }) => {
  await open(page);
  await expect(main(page)).toContainText('3 people have finished their program');
  await expect(cards(page).getByRole('heading', { level: 2 })).toHaveText([TARA, MEENA, IMRAN].map((p) => p.full_name as string));
  await expect(card(page, TARA)).toContainText('Stopped early, was due to end 1 Mar 2027');
  await expect(card(page, MEENA)).toContainText('Finished 12 Dec 2026');
  for (const words of ['imran.sheikh@example.invalid', 'Finished 2 Sep 2026', 'Elite, 3 months', 'Goal: Lose 8 kg before the wedding']) await expect(card(page, IMRAN)).toContainText(words);
  await expect(card(page, MEENA)).toContainText('Student, 6 months');
  await expect(card(page, MEENA)).not.toContainText(/Goal|WhatsApp|–/);
  await expect(main(page)).not.toContainText(WAITING.full_name as string);
  await expect(main(page)).not.toContainText('Asha Rao');
});

test('one person is one person', async ({ page }) => {
  coach.tables.users = coach.tables.users.filter((u) => u.id !== TARA.id && u.id !== MEENA.id);
  await open(page);
  await expect(main(page)).toContainText('1 person has finished their program');
});

test('a message on WhatsApp, only with a number', async ({ page }) => {
  await open(page);
  const link = card(page, IMRAN).getByRole('link', { name: 'Message on WhatsApp' });
  await expect(link).toHaveAttribute('href', 'https://wa.me/919800000101');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(main(page).getByRole('link', { name: /WhatsApp/ })).toHaveCount(2);
});

test('finds someone by name or email, and says when nobody matches', async ({ page }) => {
  await open(page);
  await search(page).fill('TARA B');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText('Tara Bose');
  await search(page).fill('imran.sheikh@');
  await expect(cards(page)).toContainText('Imran Sheikh');
  await search(page).fill('  farhan ');
  await expect(cards(page)).toHaveCount(0);
  await expect(main(page)).toContainText('No completed client matches “farhan”.');
  await expect(main(page)).toContainText('3 people have finished their program');
});

test('nobody has finished yet', async ({ page }) => {
  coach.tables.users = coach.tables.users.filter((u) => !FINISHED.includes(u));
  await open(page);
  await expect(main(page)).toContainText('Nobody has finished a program yet.');
  await expect(main(page)).not.toContainText(/0 people|people have/);
  await expect(search(page)).toHaveCount(0);
});

test('skeletons while it reads, and a failed read offers Retry instead of saying nobody finished', async ({ page }) => {
  let fail = true;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(isUnassignedRead, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await held;
    return fail ? route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"no"}' }) : route.fallback();
  });
  await open(page);
  await expect(main(page).getByRole('status', { name: 'Loading completed clients' })).toBeVisible();
  await expect(main(page)).not.toContainText(/finished/);
  release();
  await expect(main(page).getByRole('alert')).toContainText('Couldn\'t load the completed clients');
  await expect(main(page)).not.toContainText(/finished/);
  fail = false;
  await main(page).getByRole('button', { name: 'Retry' }).click();
  await expect(main(page)).toContainText('Imran Sheikh');
});

test('Clients counts them beside Claim clients, and stays lit while the page is open', async ({ page }) => {
  await page.goto('/coach/clients');
  const link = main(page).getByRole('link', { name: 'Completed clients, 3', exact: true });
  await expect(link).toHaveText('Completed3');
  await expect(main(page).getByRole('link', { name: 'Claim clients, 1 without a coach' })).toBeVisible();
  await link.click();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Clients' })).toHaveAttribute('aria-current', 'page');
  await main(page).getByRole('link', { name: 'Back to Clients' }).click();
  await expect(page).toHaveURL(/\/coach\/clients$/);
});

test('without anyone, or when they can’t be read, the button on Clients has no number', async ({ page }) => {
  coach.tables.users = coach.tables.users.filter((u) => !FINISHED.includes(u));
  await page.goto('/coach/clients');
  const link = main(page).getByRole('link', { name: 'Completed clients', exact: true });
  await expect(link).toHaveText('Completed');
  coach.tables.users = [...coach.tables.users, ...FINISHED];
  await page.route(isUnassignedRead, (route) => route.abort('failed'));
  await page.reload();
  await expect(main(page).getByRole('table').getByRole('row').nth(1)).toBeVisible();
  await expect(link).toHaveText('Completed');
});

test('Claim clients and Completed clients lead to each other', async ({ page }) => {
  await page.goto('/coach/claim');
  await main(page).getByRole('link', { name: 'Completed clients' }).click();
  await expect(page).toHaveURL(/\/coach\/completed$/);
  await expect(cards(page)).toHaveCount(3);
  await main(page).getByRole('link', { name: 'Claim clients' }).click();
  await expect(page).toHaveURL(/\/coach\/claim$/);
  await expect(main(page)).toContainText('Farhan Qadri');
});

test('on a small phone everything is 44px and nothing scrolls sideways, here and on Clients', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const sideways = () => main(page).evaluate((el) => el.scrollWidth - el.clientWidth);
  await open(page);
  await expect(cards(page)).toHaveCount(3);
  const controls = [...await cards(page).getByRole('link').all(), ...await cards(page).getByRole('button').all(), search(page), main(page).getByRole('link', { name: 'Claim clients' })];
  for (const control of controls) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.goto('/coach/clients');
  for (const name of [/^Claim clients/, /^Completed clients/]) {
    const link = main(page).getByRole('link', { name });
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    // The words and the number stay inside the pill.
    expect(await link.evaluate((el) => {
      const words = document.createRange();
      words.selectNodeContents(el);
      return el.getBoundingClientRect().right - words.getBoundingClientRect().right;
    })).toBeGreaterThanOrEqual(8);
  }
  expect(await sideways()).toBeLessThanOrEqual(0);
});
