/** Completed clients: who finished the program or stopped early, finding one, and starting them again. */
import { expect, test, type Page } from '@playwright/test';
import { COACH_ID, FINISHED, OTHER_COACH_IDS, TODAY, type Row } from './fixtures';
import { coachPage } from './meal-page';

const [IMRAN, KAVYA, MEENA] = FINISHED;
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
  await expect(cards(page).getByRole('heading', { level: 2 })).toHaveText([KAVYA, MEENA, IMRAN].map((p) => p.full_name as string));
  await expect(card(page, KAVYA)).toContainText('Stopped early, was due to end 1 Mar 2027');
  await expect(card(page, MEENA)).toContainText('Finished 12 Dec 2026');
  for (const words of ['imran.sheikh@example.invalid', 'Finished 2 Sep 2026', 'Elite, 3 months', 'Goal: Lose 8 kg before the wedding']) await expect(card(page, IMRAN)).toContainText(words);
  await expect(card(page, MEENA)).toContainText('Student, 6 months');
  await expect(card(page, MEENA)).not.toContainText(/Goal|WhatsApp|–/);
  await expect(main(page)).not.toContainText(WAITING.full_name as string);
  await expect(main(page)).not.toContainText('Asha Rao');
});

test('one person is one person', async ({ page }) => {
  coach.tables.users = coach.tables.users.filter((u) => u.id !== KAVYA.id && u.id !== MEENA.id);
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
  await search(page).fill('KAVYA');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText('Kavya Nambiar');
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

test.describe('Start again', () => {
  const CORS = { 'access-control-allow-origin': '*' };
  const WORKOUT = JSON.stringify({ level: 'Beginner', workoutType: 'ASSESSMENT', subCategory: '5_DAY_PLAN', daysPerWeek: 5 });
  const dialog = (page: Page) => page.getByRole('dialog');
  const date = (page: Page) => dialog(page).getByPlaceholder('DD-MM-YYYY');
  const toasts = (page: Page) => page.getByRole('region', { name: /^Notifications/ });
  const user = (person: Row) => coach.tables.users.find((u) => u.id === person.id)!;
  const press = async (page: Page, person: Row) => {
    await card(page, person).getByRole('button', { name: `Start again: ${person.full_name}` }).click();
    await expect(dialog(page)).toContainText(`Start again: ${person.full_name}`);
  };
  const start = async (page: Page, person: Row) => { await open(page); await press(page, person); };
  const confirm = (page: Page) => dialog(page).getByRole('button', { name: 'Start again', exact: true }).click();
  const claimOf = (person: Row, packageType: string, months: number, day: string) => [
    { table: 'users', method: 'PATCH', body: { coach_id: COACH_ID, package_type: packageType, package_duration: months, package_start_date: day, active_workout_plan: WORKOUT } },
    { table: 'coach_client_history', method: 'POST', body: { coach_id: COACH_ID, client_id: person.id, event_type: 'assigned', package_type: packageType, package_duration: months } },
  ];

  test('starts again today', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await start(page, IMRAN);
    await expect(dialog(page)).toContainText('Choose the package and the day the new one starts.');
    // As their last one was, from today.
    await expect(dialog(page).getByRole('radio', { name: /Elite Package/ })).toBeChecked();
    await expect(dialog(page).getByRole('radio', { name: '3 Months' })).toBeChecked();
    await expect(date(page)).toHaveValue('19-12-2026');
    await confirm(page);
    await expect(toasts(page)).toContainText('Imran Sheikh is on your list again. Their new package starts 19 Dec 2026.');
    await expect(dialog(page)).toHaveCount(0);
    await expect(card(page, IMRAN)).toHaveCount(0);
    await expect(main(page)).toContainText('2 people have finished their program');
    expect(coach.writes).toEqual(claimOf(IMRAN, 'elite', 3, TODAY));
    expect(user(IMRAN)).toMatchObject({ coach_id: COACH_ID, package_start_date: TODAY });
  });

  test('starts on a chosen day', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await start(page, MEENA);
    await expect(dialog(page).getByRole('radio', { name: /Student Package/ })).toBeChecked();
    await expect(dialog(page).getByRole('radio', { name: '6 Months' })).toBeChecked();
    await dialog(page).getByRole('radio', { name: /Standard Package/ }).click();
    await date(page).fill('04-01-2027');
    await confirm(page);
    await expect(toasts(page)).toContainText('Their new package starts 4 Jan 2027.');
    expect(coach.writes).toEqual(claimOf(MEENA, 'standard', 6, '2027-01-04'));
  });

  test('an emptied date counts as today, and a length without a button is kept', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    coach.tables.users = coach.tables.users.map((u) => (u.id === IMRAN.id ? { ...u, package_duration: 1 } : u));
    await start(page, IMRAN);
    await expect(dialog(page).getByRole('radio', { name: '1 Month' })).toBeChecked();
    await date(page).fill('');
    await confirm(page);
    await expect(toasts(page)).toContainText('Their new package starts 19 Dec 2026.');
    expect(coach.writes).toEqual(claimOf(IMRAN, 'elite', 1, TODAY));
  });

  test('a date that can’t be read is not saved as another day', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await start(page, IMRAN);
    for (const text of ['04/01/2027', '04-01', '31-02-2027', '04-01-27', 'tomorrow']) {
      await date(page).fill(text);
      await confirm(page);
      await expect(date(page), text).toHaveAccessibleDescription(/Type the start date as DD-MM-YYYY, for example 19-12-2026\./);
      await expect(date(page), text).toHaveAttribute('aria-invalid', 'true');
      await expect(date(page), text).toBeFocused();
      await expect(date(page), text).toHaveValue(text);
    }
    expect(coach.writes).toEqual([]);
    await date(page).fill('4-1-2027');
    await expect(dialog(page)).not.toContainText('for example 19-12-2026');
    await confirm(page);
    await expect(toasts(page)).toContainText('Their new package starts 4 Jan 2027.');
    expect(coach.writes).toEqual(claimOf(IMRAN, 'elite', 3, '2027-01-04'));
  });

  test('a package that would be over already is not started', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await start(page, IMRAN);
    await date(page).fill('04-01-2026');   // last year's January, typed for the next one
    await confirm(page);
    await expect(date(page)).toHaveAccessibleDescription(/A package of 3 months from this day is over already\./);
    expect(coach.writes).toEqual([]);
    // Its last day is today: it still counts.
    await date(page).fill('19-09-2026');
    await confirm(page);
    await expect(toasts(page)).toContainText('Their package began on 19 Sep 2026.');
  });

  test('someone who stopped early goes on from their old start date', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await start(page, KAVYA);
    await expect(dialog(page)).toContainText('Their last package isn’t over: it began on 1 Dec 2026 and ends on 1 Mar 2027. Keep this start date to go on with it, or choose a later one for a new package.');
    await expect(dialog(page).getByRole('radio', { name: /Standard Package/ })).toBeChecked();
    await expect(dialog(page).getByRole('radio', { name: '3 Months' })).toBeChecked();
    await expect(date(page)).toHaveValue('01-12-2026');
    await confirm(page);
    await expect(toasts(page)).toContainText('Kavya Nambiar is on your list again. Their package began on 1 Dec 2026.');
    expect(coach.writes).toEqual(claimOf(KAVYA, 'standard', 3, '2026-12-01'));
    await page.goto(`/clients/${KAVYA.id}/overview`);
    await expect(page.getByText('Week 3 of 13')).toBeVisible();
  });

  test('someone who stopped early can begin a new package instead', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await start(page, KAVYA);
    await date(page).fill('19-12-2026');
    await confirm(page);
    await expect(toasts(page)).toContainText('Kavya Nambiar is on your list again. Their new package starts 19 Dec 2026.');
    expect(coach.writes).toEqual(claimOf(KAVYA, 'standard', 3, TODAY));
  });

  test('for someone who stopped early an emptied date counts as the old one, and the next person’s dialog has today again', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await start(page, KAVYA);
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await press(page, IMRAN);
    await expect(date(page)).toHaveValue('19-12-2026');
    await expect(dialog(page)).toContainText('Choose the package and the day the new one starts.');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await press(page, KAVYA);
    await date(page).fill('');
    await confirm(page);
    await expect(toasts(page)).toContainText('Their package began on 1 Dec 2026.');
    expect(coach.writes).toEqual(claimOf(KAVYA, 'standard', 3, '2026-12-01'));
  });

  test('closing the dialog puts the focus back on the card’s button, or on the heading once the card has left', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    const button = card(page, MEENA).getByRole('button', { name: /^Start again/ });
    await open(page);
    for (const close of [() => page.keyboard.press('Escape'), () => dialog(page).getByRole('button', { name: 'Cancel' }).click()]) {
      await button.click();
      await expect(dialog(page)).toBeVisible();
      await close();
      await expect(dialog(page)).toHaveCount(0);
      await expect(button).toBeFocused();
    }
    await button.click();
    await confirm(page);
    await expect(card(page, MEENA)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Completed clients' })).toBeFocused();
  });

  test('another coach was faster', async ({ page }) => {
    coach.allow('users');
    await start(page, IMRAN);
    coach.tables.users = coach.tables.users.map((u) => (u.id === IMRAN.id ? { ...u, coach_id: OTHER_COACH_IDS[0], package_start_date: '2026-12-18' } : u));
    await confirm(page);
    await expect(toasts(page)).toContainText('Imran Sheikh isn’t waiting any more');
    await expect(toasts(page)).toContainText('Another coach may have claimed them already.');
    await expect(toasts(page)).not.toContainText('on your list');
    await expect(dialog(page)).toHaveCount(0);
    await expect(card(page, IMRAN)).toHaveCount(0);
    expect(coach.writes.map((w) => w.table)).toEqual(['users']);
    expect(user(IMRAN)).toMatchObject({ coach_id: OTHER_COACH_IDS[0], package_start_date: '2026-12-18' });
  });

  test('an answer that was lost', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    let first = true;
    await page.route(`**/rest/v1/users?id=eq.${IMRAN.id}&coach_id=is.null`, async (route) => {
      if (route.request().method() !== 'PATCH' || !first) return route.fallback();
      first = false;
      coach.tables.users = coach.tables.users.map((u) => (u.id === IMRAN.id ? { ...u, ...route.request().postDataJSON() } : u));
      return route.abort('failed');
    });
    await start(page, IMRAN);
    await date(page).fill('04-01-2027');
    await confirm(page);
    await expect(page.getByText('Couldn’t start Imran Sheikh again', { exact: true })).toBeVisible();
    await expect(date(page)).toHaveValue('04-01-2027');
    // What was saved counts, not what is chosen now.
    await date(page).fill('19-12-2026');
    await dialog(page).getByRole('radio', { name: /Standard Package/ }).click();
    await confirm(page);
    await expect(toasts(page)).toContainText('Imran Sheikh is on your list again. Their new package starts 4 Jan 2027.');
    await expect(dialog(page)).toHaveCount(0);
    expect(coach.writes.filter((w) => w.table === 'coach_client_history')).toEqual([claimOf(IMRAN, 'elite', 3, '')[1]]);
    expect(user(IMRAN)).toMatchObject({ coach_id: COACH_ID, package_type: 'elite', package_start_date: '2027-01-04' });
  });

  test('the day they started again isn’t saved: it says so, and pressing again saves it', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    let first = true;
    await page.route('**/rest/v1/coach_client_history*', (route) => {
      if (route.request().method() !== 'POST' || !first) return route.fallback();
      first = false;
      return route.fulfill({ status: 403, contentType: 'application/json', headers: CORS, body: JSON.stringify({ code: '42501', message: 'no' }) });
    });
    await start(page, IMRAN);
    await date(page).fill('04-01-2027');
    await confirm(page);
    await expect(page.getByText('Imran Sheikh is on your list now, but the day you took them on wasn’t saved. Press the button again.', { exact: true })).toBeVisible();
    await expect(page.getByText('Started again', { exact: true })).toHaveCount(0);
    await confirm(page);
    await expect(toasts(page)).toContainText('Imran Sheikh is on your list again. Their new package starts 4 Jan 2027.');
    await expect(dialog(page)).toHaveCount(0);
    expect(coach.writes.filter((w) => w.table === 'coach_client_history')).toEqual([claimOf(IMRAN, 'elite', 3, '')[1]]);
  });

  test('a refused save keeps the dialog', async ({ page }) => {
    await page.route(`**/rest/v1/users?id=eq.${IMRAN.id}&coach_id=is.null`, (route) => (route.request().method() !== 'PATCH' ? route.fallback()
      : route.fulfill({ status: 403, contentType: 'application/json', headers: CORS, body: JSON.stringify({ code: '42501', message: 'no' }) })));
    await start(page, IMRAN);
    await dialog(page).getByText('6 Months').click();
    await date(page).fill('04-01-2027');
    await confirm(page);
    await expect(page.getByText('Couldn’t start Imran Sheikh again', { exact: true })).toBeVisible();
    await expect(dialog(page).getByRole('radio', { name: '6 Months' })).toBeChecked();
    await expect(date(page)).toHaveValue('04-01-2027');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(card(page, IMRAN)).toBeVisible();
  });

  test('the client then reads Week 1', async ({ page }) => {
    coach.allow('users', 'coach_client_history');
    await start(page, IMRAN);
    await confirm(page);
    await expect(toasts(page)).toContainText('is on your list again');
    await page.goto(`/clients/${IMRAN.id}/overview`);
    await expect(page.getByText('Week 1 of 13')).toBeVisible();
  });
});
