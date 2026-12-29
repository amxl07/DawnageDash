/** A client's logged meals for their coach: the week, a day beside its plan, the photos, and what fails. */
import { expect, test, type Page } from '@playwright/test';
import { FAKE_SUPABASE } from './fake-supabase';
import { ASHA_ID, COACH_ID, NOW, OTHER_COACH_IDS, authSession } from './fixtures';
import { DOSA, MEAL_WEEK, mealLog, mealOf, plannedMeal, replyTo, typed } from './meal-log-data';
import { coachPage, NO_PLAN_ID } from './meal-page';

const coach = coachPage();
const nutrition = `/clients/${ASHA_ID}/nutrition`;
const at = (day: string) => `${nutrition}?day=${day}`;
const TODAY = '2026-12-19';
const logged = (page: Page) => page.getByRole('region', { name: 'Meals logged', exact: true });
const dayRow = (page: Page, day: string) => logged(page).getByRole('button', { name: new RegExp(`^${day}`) });
const meal = (page: Page, name: string) => logged(page).getByRole('article', { name, exact: true });
const photo = (page: Page, name: string) => logged(page).getByRole('button', { name: `Photo of ${name}`, exact: true });
/** Said only of a client who has never logged a meal: it is no answer to an empty week, and none to a week that can’t be read. */
const WHERE = 'Clients log meals in the web app. The phone app has it from its next version on.';
const SIGN = `${FAKE_SUPABASE}/storage/v1/object/sign/meal_photos`;
/** Counts the requests for addresses, and keeps the paths each asked for. */
const signed = (page: Page) => {
  const asked: string[][] = [];
  page.on('request', (r) => { if (r.url() === SIGN && r.method() === 'POST') asked.push((r.postDataJSON() as { paths: string[] }).paths); });
  return asked;
};
/** What sticks out of this section, or makes the page scroll sideways: nothing. (The meal plan's table below scrolls in its own frame.) */
const tooWide = (page: Page) => logged(page).evaluate((section) => {
  const edge = section.getBoundingClientRect().right + 1;
  return [
    ...Array.from(section.querySelectorAll('*')).filter((el) => el.getBoundingClientRect().right > edge).map((el) => `${el.tagName} ${el.className}`),
    ...(document.documentElement.scrollWidth > document.documentElement.clientWidth ? ['the page'] : []),
  ];
});

test.beforeEach(() => { coach.tables.meal_logs = [...MEAL_WEEK]; });

test('it opens every client’s Nutrition tab, with a plan and without', async ({ page }) => {
  for (const [id, plan] of [[ASHA_ID, '1,564'], [NO_PLAN_ID, 'No meal plan yet']]) {
    await page.goto(`/clients/${id}/nutrition`);
    await expect(logged(page)).toBeVisible();
    await expect(page.getByText(plan).first()).toBeVisible();
    await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toHaveText('Meals logged');
  }
  // Without a day in the address the week is there, and no day is open.
  await page.goto(nutrition);
  await expect(dayRow(page, 'Mon 14 Dec')).toContainText('4 of 5 on plan');
  await expect(logged(page).getByRole('button', { expanded: true })).toHaveCount(0);
});

for (const width of [1440, 390]) {
  test(`the week at ${width}: each day against the plan, with its photos`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const asked = signed(page);
    await page.goto(at(TODAY));
    await expect(logged(page)).toContainText('14–20 Dec');
    await expect(dayRow(page, 'Mon 14 Dec')).toContainText('4 of 5 on plan');
    await expect(dayRow(page, 'Mon 14 Dec')).toContainText('1,502 of 1,600 kcal');
    await expect(dayRow(page, 'Mon 14 Dec')).toContainText('117 of 141 g protein');
    await expect(dayRow(page, 'Tue 15 Dec')).toContainText('1 of 5 on plan');
    await expect(dayRow(page, 'Tue 15 Dec')).toContainText('1 meal without protein');
    await expect(dayRow(page, 'Thu 17 Dec')).toContainText('1 meal without numbers');
    await expect(logged(page).getByText('Wed 16 Dec')).toBeVisible();
    await expect(logged(page).getByText('Nothing logged', { exact: true })).toHaveCount(1);
    await expect(logged(page)).not.toContainText('Sun 20 Dec');   // still to come
    // All the week's photos with one request: six of Thursday, and what the open day shows.
    for (const name of ['breakfast', 'mid-morning snack', 'lunch', 'evening snack', 'dinner', 'extra']) await expect(photo(page, `${name}, Thu 17 Dec`)).toBeVisible();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toHaveLength(MEAL_WEEK.filter((log) => log.photo).length);
    const box = (await photo(page, 'lunch, Thu 17 Dec').boundingBox())!;
    expect(Math.round(box.width)).toBe(Math.round(box.height));
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(await tooWide(page)).toEqual([]);
  });

  test(`a day opened at ${width}: each meal beside what was planned`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(at('2026-12-17'));
    await expect(logged(page).getByRole('article').getByRole('heading')).toHaveText(['Breakfast', 'Mid-morning snack', 'Lunch', 'Evening snack', 'Dinner', 'Extra']);
    await expect(meal(page, 'Breakfast')).toContainText('As planned');
    await expect(meal(page, 'Breakfast')).toContainText('Wheat Bread (2 pcs), Egg Whites (6 pcs)');
    await expect(meal(page, 'Breakfast')).toContainText('340 kcal · 36 g protein');
    await expect(meal(page, 'Breakfast')).toContainText('Logged 8:15 am');
    const lunch = meal(page, 'Lunch');
    await expect(lunch).toContainText('Close to plan');
    for (const words of ['Rice (60g), Dal (30g)', '420 kcal · 38 g protein', 'Rice, white, cooked', '1 cup', '205 kcal', 'Dal, cooked', '1 katori', '419 kcal · 18 g protein']) await expect(lunch).toContainText(words);
    await expect(lunch).not.toContainText('Typed in');
    const snack = meal(page, 'Evening snack');
    await expect(snack).toContainText('No numbers');
    await expect(snack).toContainText('No foods listed');
    await expect(snack).toContainText('Roasted chana from the stall, a paper cone of it.');
    await expect(snack).not.toContainText(/\b0 kcal/);
    const extra = meal(page, 'Extra');
    await expect(extra).toContainText('Birthday cake, small slice');
    await expect(extra).toContainText('Typed in by Asha');
    await expect(extra).not.toContainText('Planned');
    // The photos stand with their meals now, once each.
    await expect(photo(page, 'lunch, Thu 17 Dec')).toHaveCount(1);
    await expect(lunch.getByRole('button', { name: 'Photo of lunch, Thu 17 Dec' })).toBeVisible();
    expect(await tooWide(page)).toEqual([]);
  });
}

test('something else, and skipped', async ({ page }) => {
  await page.goto(at('2026-12-15'));
  const lunch = meal(page, 'Lunch');
  await expect(lunch).toContainText('Different');
  await expect(lunch).toContainText('714 kcal · protein not known');
  await expect(lunch.getByText('Typed in by Asha')).toHaveCount(2);
  await expect(lunch).toContainText('Team lunch at the office canteen.');
  const dinner = meal(page, 'Dinner');
  await expect(dinner).toContainText('Skipped');
  await expect(dinner).toContainText('Wheat Flour (50g)');
  await expect(dinner).not.toContainText('Eaten');
});

test('?day= opens that day in its week, with the focus on it', async ({ page }) => {
  coach.tables.meal_logs = [...MEAL_WEEK, mealLog('2026-12-08', 'Lunch', '13:00')];
  await page.goto(at('2026-12-08'));
  await expect(logged(page)).toContainText('7–13 Dec');
  await expect(dayRow(page, 'Tue 8 Dec')).toBeFocused();
  await expect(dayRow(page, 'Tue 8 Dec')).toHaveAttribute('aria-expanded', 'true');
  await expect(meal(page, 'Lunch')).toBeVisible();
  // The coach goes on by themselves: the address doesn't pull them back.
  await dayRow(page, 'Tue 8 Dec').click();
  await expect(dayRow(page, 'Tue 8 Dec')).toHaveAttribute('aria-expanded', 'false');
  await logged(page).getByRole('button', { name: 'Later' }).click();
  await expect(logged(page)).toContainText('14–20 Dec');
  await expect(dayRow(page, 'Mon 14 Dec')).toBeVisible();
  await expect(logged(page).getByRole('button', { name: 'Later' })).toBeFocused();
});

test('?day= of a day without a meal, and of no day', async ({ page }) => {
  await page.goto(at('2026-12-16'));
  await expect(logged(page).getByText('Wed 16 Dec').locator('..')).toBeFocused();
  for (const wrong of ['2026-02-30', '2027-05-01', 'soon']) {
    await page.goto(at(wrong));
    await expect(logged(page)).toContainText('14–20 Dec');
    await expect(dayRow(page, 'Mon 14 Dec')).toBeVisible();
    await expect(logged(page).getByRole('button', { expanded: true })).toHaveCount(0);
  }
});

test('earlier and later: nothing after this week, nothing before the first meal', async ({ page }) => {
  coach.tables.meal_logs = [...MEAL_WEEK, mealLog('2026-12-02', 'Lunch', '13:00')];
  await page.goto(at(TODAY));
  const [earlier, later] = [logged(page).getByRole('button', { name: 'Earlier' }), logged(page).getByRole('button', { name: 'Later' })];
  await expect(later).toHaveAttribute('aria-disabled', 'true');
  await later.focus();   // it can be reached, and does nothing
  await page.keyboard.press('Enter');
  await expect(logged(page)).toContainText('14–20 Dec');
  await earlier.click();
  await expect(logged(page)).toContainText('7–13 Dec');
  await expect(logged(page)).toContainText('No meals logged this week');
  await expect(page.getByText(WHERE)).toHaveCount(0);
  await earlier.click();
  await expect(logged(page)).toContainText('30 Nov – 6 Dec');
  await expect(dayRow(page, 'Wed 2 Dec')).toContainText('1 of 5 on plan');
  await expect(logged(page).getByText('Nothing logged', { exact: true })).toHaveCount(6);
  await expect(earlier).toHaveAttribute('aria-disabled', 'true');
  await expect(earlier).toBeFocused();
});

/** The one read that tells "never" from "not this week". */
const isFirstMeal = (url: URL) => url.pathname.endsWith('/rest/v1/meal_logs') && url.searchParams.get('select') === 'date' && url.searchParams.get('limit') === '1';

test('never logged a meal: it says where clients do it, once that is known', async ({ page }) => {
  coach.tables.meal_logs = [];
  let known = () => {};
  const held = new Promise<void>((resolve) => { known = resolve; });
  await page.route(isFirstMeal, async (route) => { await held; await route.fallback(); });
  const week = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/rest/v1/meal_logs') && !isFirstMeal(new URL(response.url())));
  await page.goto(nutrition);
  await (await week).finished();
  await expect(page.getByText('1,564').first()).toBeVisible();
  // Everything else has come. That the week is empty isn't said yet, because more may have to be said.
  await expect(logged(page).getByRole('status', { name: 'Loading the meals' })).toBeVisible();
  await expect(logged(page)).not.toContainText('No meals logged');
  await expect(page.getByText(WHERE)).toHaveCount(0);
  known();
  await expect(logged(page)).toContainText('Asha hasn’t logged a meal yet.');
  await expect(logged(page).getByText(WHERE, { exact: true })).toBeVisible();
  await expect(logged(page)).not.toContainText('No meals logged this week');
  await expect(logged(page).getByRole('button', { name: 'Earlier' })).toHaveAttribute('aria-disabled', 'true');
});

test('it can’t tell whether there was ever a meal: only this week is empty', async ({ page }) => {
  coach.tables.meal_logs = [];
  await page.route(isFirstMeal, (route) => route.abort('failed'));
  await page.goto(nutrition);
  await expect(logged(page)).toContainText('No meals logged this week');
  await expect(logged(page)).not.toContainText('hasn’t logged a meal yet');
  await expect(page.getByText(WHERE)).toHaveCount(0);
});

test('a day across two plans: breakfast keeps what was planned when it was eaten', async ({ page }) => {
  const newer = { meals: 4, calories: 1800, protein: 130 };
  coach.tables.meal_logs = [
    mealLog(TODAY, 'Breakfast', '08:30'),
    mealLog(TODAY, 'Lunch', '10:10', { planned: plannedMeal('Lunch', { description: 'Two rotis and rajma', calories: 510, protein: 22, day: newer }), calories: 510, protein: 22 }),
  ];
  await page.goto(at(TODAY));
  await expect(dayRow(page, 'Sat 19 Dec')).toContainText('2 of 4 on plan');
  await expect(dayRow(page, 'Sat 19 Dec')).toContainText('850 of 1,800 kcal');
  await expect(meal(page, 'Breakfast')).toContainText('Wheat Bread (2 pcs)');
  await expect(meal(page, 'Lunch')).toContainText('Two rotis and rajma');
});

test('a client without a plan: no "of", and nothing is judged', async ({ page }) => {
  const eaten = (time: string, name: 'Lunch' | 'Dinner', calories: number | null) => mealLog(TODAY, name, time, { status: 'other', planned: null, items: calories === null ? null : [typed('Khichdi', calories, 12)], calories, protein: calories === null ? null : 12, photo: calories === null ? true : null });
  coach.tables.meal_logs = [eaten('08:40', 'Lunch', 430), eaten('09:50', 'Dinner', null)];
  await page.goto(at(TODAY));
  await expect(dayRow(page, 'Sat 19 Dec')).toContainText('2 meals logged');
  await expect(dayRow(page, 'Sat 19 Dec')).toContainText('430 kcal');
  await expect(dayRow(page, 'Sat 19 Dec')).not.toContainText(' of ');
  await expect(meal(page, 'Lunch')).toContainText('430 kcal · 12 g protein');
  await expect(meal(page, 'Lunch')).not.toContainText(/Planned|plan\b|Different/);
});

test('an old week: the meals still read, and their photos were deleted after 60 days', async ({ page }) => {
  const asked = signed(page);
  const noted = mealLog('2026-10-06', 'Lunch', '13:00', { photo: true, photo_removed_at: '2026-12-06T02:00:00+00:00' });
  const halfway = mealLog('2026-10-06', 'Dinner', '20:00', { photo: true });   // deleted, and not noted yet
  coach.tables.meal_logs = [noted, halfway];
  coach.faults.noMealPhoto = [halfway.photo!];
  await page.goto(at('2026-10-06'));
  for (const name of ['Lunch', 'Dinner']) await expect(meal(page, name)).toContainText('Photo deleted after 60 days');
  await expect(logged(page).locator('img')).toHaveCount(0);
  await expect(logged(page).getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await dayRow(page, 'Tue 6 Oct').click();
  await expect(logged(page)).not.toContainText('unavailable');
  expect(asked).toEqual([[halfway.photo]]);
});

test('a strange name and a long note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const name = '<img src=x onerror=alert(1)> "Amma\'s" & co';
  const note = 'x'.repeat(500);
  coach.tables.users = coach.tables.users.map((u) => (u.id === ASHA_ID ? { ...u, full_name: `${'<b>Ash"a</b>'} Rao` } : u));
  coach.tables.meal_logs = [mealLog(TODAY, 'Lunch', '09:00', { status: 'other', items: [typed(name, 99999), typed('y'.repeat(120), 0)], calories: 99999, note, planned: plannedMeal('Lunch', { description: 'z'.repeat(1000) }) })];
  await page.goto(at(TODAY));
  await expect(meal(page, 'Lunch')).toContainText(name);
  await expect(meal(page, 'Lunch')).toContainText(note);
  await expect(meal(page, 'Lunch')).toContainText('Typed in by <b>Ash"a</b>');
  await expect(logged(page).locator('img, b')).toHaveCount(0);
  expect(await tooWide(page)).toEqual([]);
});

test('nothing scrolls sideways at 320, and what is pressed is 44px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(at('2026-12-17'));
  await expect(meal(page, 'Lunch')).toBeVisible();
  expect(await tooWide(page)).toEqual([]);
  for (const button of await logged(page).getByRole('button').all()) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height), await button.getAttribute('aria-label') ?? await button.innerText()).toBeGreaterThanOrEqual(44);
  }
});

for (const [table, what] of [['meal_logs?select=*', 'the meals'], ['meal_replies', 'the replies']] as const) {
  test(`${what} can’t be read: it says so, never "none", and Retry brings them`, async ({ page }) => {
    let broken = true;
    await page.route((url) => decodeURIComponent(url.href).startsWith(`${FAKE_SUPABASE}/rest/v1/${table}`), (route) => (broken ? route.abort('failed') : route.fallback()));
    await page.goto(at(TODAY));
    await expect(logged(page).getByRole('alert')).toContainText('Couldn\'t load Asha\'s meals');
    await expect(logged(page)).not.toContainText(/No meals|hasn’t|Nothing logged|web app/);
    await expect(page.getByRole('region', { name: 'Meal plan', exact: true })).toBeVisible();
    broken = false;
    await logged(page).getByRole('button', { name: 'Retry' }).click();
    await expect(dayRow(page, 'Sat 19 Dec')).toHaveAttribute('aria-expanded', 'true');
    await expect(logged(page).getByRole('alert')).toHaveCount(0);
  });
}

test('a photo without an address: the others stand, and Retry brings it', async ({ page }) => {
  coach.faults.noMealPhoto = [mealOf('2026-12-17', 'Lunch').photo!];
  await page.goto(at('2026-12-17'));
  await expect(meal(page, 'Lunch')).toContainText('Photo unavailable');
  await expect(photo(page, 'dinner, Thu 17 Dec')).toBeVisible();
  await dayRow(page, 'Thu 17 Dec').click();   // closed, the row says so too
  await expect(logged(page).getByText('Photo unavailable')).toHaveCount(1);
  await expect(photo(page, 'dinner, Thu 17 Dec')).toBeVisible();
  coach.faults.noMealPhoto = [];
  await logged(page).getByRole('button', { name: 'Retry' }).click();
  await expect(photo(page, 'lunch, Thu 17 Dec')).toBeVisible();
  await expect(logged(page)).not.toContainText('unavailable');
});

test('a photo that doesn’t arrive: the others stand, and Retry asks for it again', async ({ page }) => {
  const lunch = mealOf('2026-12-17', 'Lunch').photo!;
  let broken = true;
  await page.route(`${SIGN}/${lunch}?**`, (route) => (broken ? route.abort('failed') : route.fallback()));
  await page.goto(at('2026-12-17'));
  await expect(meal(page, 'Lunch')).toContainText('Photo unavailable');
  await expect(meal(page, 'Dinner').locator('img')).toBeVisible();
  broken = false;
  await meal(page, 'Lunch').getByRole('button', { name: 'Retry' }).click();
  await expect(meal(page, 'Lunch').locator('img')).toBeVisible();
  await expect(photo(page, 'lunch, Thu 17 Dec')).toBeFocused();
});

test('no photo has an address: the meals stand, and one Retry is enough', async ({ page }) => {
  let broken = true;
  await page.route(SIGN, (route) => (broken && route.request().method() === 'POST' ? route.abort('failed') : route.fallback()));
  await page.goto(at(TODAY));
  await expect(meal(page, 'Breakfast')).toContainText('340 kcal');
  await expect(meal(page, 'Breakfast')).toContainText('Photo unavailable');
  await expect(logged(page).getByText('6 photos unavailable')).toBeVisible();   // Thursday's
  broken = false;
  await meal(page, 'Breakfast').getByRole('button', { name: 'Retry' }).click();
  await expect(photo(page, 'lunch, Thu 17 Dec')).toBeVisible();
  await expect(logged(page)).not.toContainText('unavailable');
});

test('a photo opens whole, by keyboard, and gives the focus back', async ({ page }) => {
  await page.goto(at(TODAY));
  const small = photo(page, 'lunch, Tue 15 Dec');
  await small.focus();
  await page.keyboard.press('Enter');
  const large = page.getByRole('dialog', { name: 'Lunch · Tue 15 Dec' });
  await expect(large.locator('img')).toBeVisible();
  const { shown, whole } = await large.locator('img').evaluate((img: HTMLImageElement) => ({ shown: img.clientWidth / img.clientHeight, whole: img.naturalWidth / img.naturalHeight }));
  expect(shown).toBeCloseTo(whole, 1);
  const box = (await large.locator('img').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(900);
  await page.keyboard.press('Escape');
  await expect(large).toHaveCount(0);
  await expect(small).toBeFocused();
});

test('coming back to the window reads the meals again, and no address of a photo is kept', async ({ page }) => {
  await page.goto(at(TODAY));
  await expect(dayRow(page, 'Sat 19 Dec')).toContainText('1 of 5 on plan');
  coach.tables.meal_logs = [...MEAL_WEEK, mealLog(TODAY, 'Mid Morning Snack', '10:14')];
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(dayRow(page, 'Sat 19 Dec')).toContainText('2 of 5 on plan');
  await expect(photo(page, 'lunch, Tue 15 Dec').locator('img')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('meal_photos');
});

test('an address lasts an hour: the photos get new ones before that', async ({ page }) => {
  await page.clock.install({ time: NOW });
  const asked = signed(page);
  await page.goto(at(TODAY));
  await page.clock.runFor(2000);
  await expect(photo(page, 'lunch, Tue 15 Dec').locator('img')).toBeVisible();
  const before = asked.length;
  await page.clock.runFor(52 * 60_000);
  await expect.poll(() => asked.length).toBeGreaterThan(before);
});

/** The coach's answer to Tuesday's lunch. */
const answer = () => { const row = coach.tables.meal_replies.find((r) => r.meal_log_id === DOSA.id); return row && { client_id: row.client_id, coach_id: row.coach_id, liked: row.liked, body: row.body }; };
const mine = { client_id: ASHA_ID, coach_id: COACH_ID };
const like = (page: Page) => meal(page, 'Lunch').getByRole('button', { name: 'Like Asha\'s lunch', exact: true });
const replyButton = (page: Page) => meal(page, 'Lunch').getByRole('button', { name: 'Reply to Asha\'s lunch', exact: true });
const box = (page: Page) => meal(page, 'Lunch').getByRole('textbox', { name: /eply to Asha$/ });
const breakWrites = async (page: Page) => {
  let broken = true;
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_replies?**`, (route) => (broken && route.request().method() !== 'GET'
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"boom"}' }) : route.fallback()));
  return () => { broken = false; };
};

test('like, then reply, then delete the reply: the like stays', async ({ page }) => {
  coach.allow('meal_replies');
  await page.goto(at('2026-12-15'));
  await expect(like(page)).toHaveAttribute('aria-pressed', 'false');
  await like(page).click();
  await expect(like(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(like(page)).toBeFocused();
  await expect.poll(answer).toEqual({ ...mine, liked: true, body: null });

  await expect(box(page)).toHaveCount(0);
  await replyButton(page).click();
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveAttribute('maxlength', '1000');
  await box(page).fill('  Dosa is fine once a week.\nTake the sambar with it. ');
  await meal(page, 'Lunch').getByRole('button', { name: 'Send reply' }).click();
  await expect(meal(page, 'Lunch')).toContainText('Your reply');
  await expect(meal(page, 'Lunch').getByRole('button', { name: 'Edit' })).toBeFocused();
  await expect(replyButton(page)).toHaveCount(0);
  expect(answer()).toEqual({ ...mine, liked: true, body: 'Dosa is fine once a week.\nTake the sambar with it.' });

  await meal(page, 'Lunch').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog', { name: 'Delete your reply?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(box(page)).toBeFocused();
  expect(answer()).toEqual({ ...mine, liked: true, body: null });
  await expect(like(page)).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(like(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(meal(page, 'Lunch')).not.toContainText('Your reply');
});

test('a reply without a like, deleted, leaves nothing behind', async ({ page }) => {
  coach.allow('meal_replies');
  coach.tables.meal_replies = [replyTo(DOSA)];
  await page.goto(at('2026-12-15'));
  await meal(page, 'Lunch').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(box(page)).toBeFocused();
  expect(coach.tables.meal_replies).toEqual([]);
});

test('unlike: without words the row goes, with words they stay', async ({ page }) => {
  coach.allow('meal_replies');
  const breakfast = mealOf('2026-12-15', 'Breakfast');
  coach.tables.meal_replies = [replyTo(DOSA, { liked: true }), replyTo(breakfast, { liked: true, body: null })];
  await page.goto(at('2026-12-15'));
  await like(page).click();
  await expect(like(page)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(answer).toEqual({ ...mine, liked: false, body: 'Dosa is fine once a week. Take the sambar with it.' });
  await expect(meal(page, 'Lunch')).toContainText('Dosa is fine once a week.');
  await meal(page, 'Breakfast').getByRole('button', { name: 'Like Asha\'s breakfast' }).click();
  await expect.poll(() => coach.tables.meal_replies.length).toBe(1);
  await expect(meal(page, 'Breakfast').getByRole('button', { name: 'Like Asha\'s breakfast' })).toHaveAttribute('aria-pressed', 'false');
});

test('a like shows at once, and goes back with a message when it can’t be saved', async ({ page }) => {
  coach.allow('meal_replies');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let broken = true;
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_replies?**`, async (route) => { if (!broken || route.request().method() === 'GET') return route.fallback(); await held; return route.abort('failed'); });
  await page.goto(at('2026-12-15'));
  await like(page).click();
  await expect(like(page)).toHaveAttribute('aria-pressed', 'true');
  release();
  await expect(like(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(meal(page, 'Lunch').getByRole('alert')).toContainText('Couldn\'t save your like. Check your connection and try again.');
  await expect(like(page)).toBeFocused();
  broken = false;
  await like(page).click();
  await expect(meal(page, 'Lunch').getByRole('alert')).toHaveCount(0);
  await expect.poll(answer).toEqual({ ...mine, liked: true, body: null });
});

test('pressed again while the first is still on its way: it ends as the coach left it', async ({ page }) => {
  coach.allow('meal_replies');
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_replies?**`, async (route) => { if (route.request().method() !== 'GET') await new Promise((r) => { setTimeout(r, 300); }); return route.fallback(); });
  await page.goto(at('2026-12-15'));
  await like(page).click();
  await like(page).click();
  await expect(like(page)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => coach.writes.map((w) => w.method)).toEqual(['POST', 'DELETE']);
  expect(coach.tables.meal_replies).toEqual([]);
  await expect(like(page)).toHaveAttribute('aria-pressed', 'false');
});

test('an unlike that the database doesn’t do is not shown as done', async ({ page }) => {
  coach.tables.meal_replies = [replyTo(DOSA, { liked: true })];
  // Row security refuses without an error: nothing was matched.
  await page.route(`${FAKE_SUPABASE}/rest/v1/meal_replies?**`, (route) => (route.request().method() === 'GET' ? route.fallback() : route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '[]' })));
  await page.goto(at('2026-12-15'));
  await like(page).click();
  await expect(meal(page, 'Lunch').getByRole('alert')).toContainText('Couldn\'t save your like.');
  await expect(like(page)).toHaveAttribute('aria-pressed', 'true');
});

test('a reply that can’t be saved keeps its words, also when the day is closed', async ({ page }) => {
  coach.allow('meal_replies');
  const mend = await breakWrites(page);
  await page.goto(at('2026-12-15'));
  await replyButton(page).click();
  await box(page).fill('Dosa is fine once a week.');
  await meal(page, 'Lunch').getByRole('button', { name: 'Send reply' }).click();
  await expect(meal(page, 'Lunch').getByRole('alert')).toContainText('Couldn\'t send your reply. Your words are still here.');
  await expect(box(page)).toHaveValue('Dosa is fine once a week.');
  await dayRow(page, 'Tue 15 Dec').click();
  await expect(box(page)).toHaveCount(0);
  await dayRow(page, 'Tue 15 Dec').click();
  await expect(box(page)).toHaveValue('Dosa is fine once a week.');
  mend();
  await meal(page, 'Lunch').getByRole('button', { name: 'Send reply' }).click();
  await expect(meal(page, 'Lunch')).toContainText('Your reply');
  expect(answer()).toEqual({ ...mine, liked: false, body: 'Dosa is fine once a week.' });
});

test('a reply begun and given up: the box closes, and is empty the next time', async ({ page }) => {
  await page.goto(at('2026-12-15'));
  await replyButton(page).click();
  await box(page).fill('Dosa');
  await meal(page, 'Lunch').getByRole('button', { name: 'Cancel' }).click();
  await expect(box(page)).toHaveCount(0);
  await expect(replyButton(page)).toBeFocused();
  await replyButton(page).click();
  await expect(box(page)).toHaveValue('');
});

test('the answer of the coach before', async ({ page }) => {
  coach.tables.meal_replies = [replyTo(DOSA, { liked: true, coach_id: OTHER_COACH_IDS[0] })];
  await page.goto(at('2026-12-15'));
  await expect(meal(page, 'Lunch')).toContainText('Reply from another coach');
  await expect(like(page)).toHaveAttribute('aria-pressed', 'true');
});

test('the alert opens the day, from Today and from the bell', async ({ page }) => {
  coach.allow('notifications');
  coach.tables.notifications = [{ id: 'm1', user_id: COACH_ID, kind: 'meals_logged', title: 'Asha Rao logged meals', body: '', data: { client_id: ASHA_ID, url: at('2026-12-15') }, created_at: '2026-12-19T04:30:00+00:00', read_at: null }];
  await page.goto('/');
  const alert = page.getByRole('region', { name: 'Recent activity' }).getByRole('listitem').filter({ hasText: 'Asha Rao logged meals' });
  await expect(alert.locator('svg.lucide-utensils')).toBeVisible();
  await alert.getByRole('link').click();
  await expect(dayRow(page, 'Tue 15 Dec')).toBeFocused();
  await expect(meal(page, 'Lunch')).toContainText('Masala dosa');

  // A meal that came in while the week was open: the alert must not lead to a day that doesn't have it.
  coach.tables.meal_logs = [...MEAL_WEEK, mealLog('2026-12-16', 'Dinner', '20:00')];
  coach.tables.notifications = [{ ...coach.tables.notifications[0], id: 'm2', title: 'Asha Rao logged meals again', data: { client_id: ASHA_ID, url: at('2026-12-16') } }];
  await page.getByTestId('button-notifications').click();
  await page.getByRole('button', { name: /^Asha Rao logged meals again/ }).click();
  await expect(meal(page, 'Dinner').last()).toContainText('Planned and eaten');
  await expect(dayRow(page, 'Wed 16 Dec')).toHaveAttribute('aria-expanded', 'true');
});

test('an admin sees the same, and doesn’t answer', async ({ page }) => {
  await page.route(`${FAKE_SUPABASE}/auth/v1/user`, (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(authSession('admin').user) }));
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
  coach.tables.meal_replies = [replyTo(DOSA, { liked: true })];
  await page.goto(at('2026-12-15'));
  await expect(meal(page, 'Lunch')).toContainText('Masala dosa');
  await expect(meal(page, 'Lunch')).toContainText('Liked by the coach');
  await expect(meal(page, 'Lunch')).toContainText('Reply from the coach');
  await expect(meal(page, 'Lunch')).toContainText('Dosa is fine once a week.');
  await expect(logged(page).getByRole('textbox')).toHaveCount(0);
  await expect(logged(page).getByRole('button', { name: /Like|Reply|Edit|Delete/ })).toHaveCount(0);
});
