import { expect, test, type Page } from '@playwright/test';

import { foodRow } from '../../src/features/meals/foodFixture';
import { dayPlan, mealId, mealLog, plannedMeal, reply, TODAY } from '../../src/features/meals/mealFixture';
import type { LoggedMealType, MealLog } from '../../../shared/meal-log';
import { beyondTheEdge, signIn } from './client-page';
import type { MealRows } from './fake-meals';
import { fakeSupabase, user } from './fake-supabase';

// Tuesday 29 December 2026, 1:15 pm in Asia/Kolkata.
const NOW = new Date('2026-12-29T07:45:00Z');
const WAITS = 'Saved on this phone. It will be sent when you’re online.';
/** The browser keeps a photo only as long as its page is open, so a meal with one says this instead. */
const PAGE_WAITS = 'Keep this page open until the photo is sent.';

/** The coach's plan as the table has it: five meals of 1,445 kcal for a day of 1,800. Only lunch is made of foods, 150 g of rice. */
const planRows = () => dayPlan().meals.map((meal, index) => ({ id: index + 1, user_id: user.id, calories_target: 1800, diet_type: 'Vegetarian', day_of_week: 'Daily', ...meal }));
const LIST = [
  foodRow(1, { name: 'Dal, cooked', calories: 105, protein: 6.2, carbs: 15, fats: 2.4 }),
  foodRow(2, { name: 'Apple', calories: 52, protein: 0.3, carbs: 13.8, fats: 0.2 }),
];
/** A meal of today that was logged earlier, as planned. */
const logged = (n: number, meal_type: LoggedMealType, change: Partial<MealLog> = {}) => {
  const { description, items, calories, protein, carbs, fats } = dayPlan().meals.find((meal) => meal.meal_type === meal_type)!;
  return { ...mealLog({ id: mealId(n), user_id: user.id, meal_type, planned: plannedMeal({ description, items, calories, protein, carbs, fats }), calories, protein, carbs, fats, ...change }) };
};
const SKIPPED = { status: 'skipped', calories: null, protein: null, carbs: null, fats: null } as const;

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const summary = (page: Page) => page.getByTestId('day-summary');
/** Nothing has to be scrolled sideways, once what moves has come to rest. */
const fits = (page: Page) => expect.poll(() => beyondTheEdge(page)).toEqual([]);

async function open(page: Page, { width = 390, ...given }: Partial<MealRows> & { width?: number } = {}) {
  await page.setViewportSize({ width, height: 844 });
  const server = await fakeSupabase(page, undefined, { name: 'Riya Menon' }, { food_items: LIST, now: NOW, ...given });
  await signIn(page);
  return server;
}

/** A photo as the gallery has it, drawn here: 2,400 by 1,600, its left half green and its right half orange. */
async function choosePhoto(page: Page) {
  const drawn = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [2400, 1600];
    const context = canvas.getContext('2d')!;
    ['#2f7d4f', '#d98a3d'].forEach((colour, half) => { context.fillStyle = colour; context.fillRect(half * 1200, 0, 1200, 1600); });
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await button(page, 'Add a photo').click();
  await expect(page.getByTestId('web-dialog')).toBeVisible();
  await fits(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose from library' }).click();
  await (await chooser).setFiles({ name: 'lunch.png', mimeType: 'image/png', buffer: Buffer.from(drawn, 'base64') });
  await expect(page.getByTestId('meal-picture')).toBeVisible();
}

/** What is to be seen in a file: how large it is, and the colour in the middle of each half. */
const lookAt = (page: Page, { type, bytes }: { type: string; bytes: Buffer }) => page.evaluate(async (address) => {
  const image = new Image();
  image.src = address;
  await image.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  const colourAt = (share: number) => Array.from(context.getImageData(canvas.width * share, canvas.height / 2, 1, 1).data.slice(0, 3));
  return { size: [canvas.width, canvas.height], left: colourAt(0.25), right: colourAt(0.75) };
}, `data:${type};base64,${bytes.toString('base64')}`);

/** The rows of these meals, in this order: the server has them in the order in which they came, and one with a photo may come last. */
const rowsOf = ({ meal_logs }: MealRows, ...meals: LoggedMealType[]) => meals.map((meal) => meal_logs.find(({ meal_type }) => meal_type === meal));

/**
 * The read of the coach's answers that follows a change of a meal, to its end. A page that is opened joins a read that is under way, so a
 * reply that comes during one would only be seen with the read after that.
 */
async function answersAfterChange(page: Page) {
  await page.waitForRequest((request) => request.method() === 'PATCH' && request.url().includes('/rest/v1/meal_logs'));
  const read = await page.waitForRequest((request) => request.method() === 'GET' && request.url().includes('/rest/v1/meal_replies'));
  await (await read.response())?.finished();
}

/** Starts the app anew without a meal on the phone: none waits to be sent, and the last reads that it keeps are taken away. So what it shows comes from the server. */
async function openAnew(page: Page) {
  await expect.poll(() => page.evaluate(() => localStorage.getItem('meal-outbox'))).toBe('[]');
  // Taken away as the new page begins, because the old one may write them again until it is gone.
  await page.addInitScript(() => localStorage.removeItem('dawnage-gym-pack'));
  await page.reload();
}

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(NOW); });

for (const width of [390, 320]) {
  test(`at ${width} px a client goes from Home through a day: as planned, something else with a photo, and skipped`, async ({ page }) => {
    const { meals, writes } = await open(page, { width, meal_plans: planRows() });
    await expect(page.getByTestId('home-meals')).toContainText('0 of 5 meals logged · 0 on plan');
    await fits(page);
    await button(page, 'Log, Breakfast').click();
    await button(page, 'Ate as planned, Breakfast').click();
    await expect(summary(page)).toHaveAccessibleName('1 of 5 on plan. 400 of 1,800 kcal. 20 of 100 g protein. Your coach sees your meals.');
    await fits(page);

    // Lunch isn't next, so its card has to be opened. Nobody has to say again what the plan already says.
    await button(page, /^Lunch\./).click();
    await button(page, 'Something else, Lunch').click();
    await button(page, 'More Rice, white, cooked').click();
    await button(page, 'Amount of Rice, white, cooked: 160 g').click();
    await expect(page.getByRole('radiogroup', { name: 'Unit of Rice, white, cooked' })).toBeVisible();
    await fits(page);
    await button(page, 'Add food').click();
    await page.getByPlaceholder('Search foods').fill('200 g dal');
    await expect(button(page, 'Add Dal, cooked, 200 g, 210 kcal')).toBeVisible();
    await fits(page);
    await button(page, 'Not on the list? Type it in').click();
    await expect(page.getByRole('textbox', { name: 'Calories' })).toBeVisible();
    await fits(page);
    await button(page, 'Close Type in a food').click();
    await button(page, 'Add Dal, cooked, 200 g, 210 kcal').click();
    await page.getByRole('radio', { name: '1 tbsp' }).click();
    await choosePhoto(page);
    await expect(page.getByText('538 kcal · 17 g protein')).toBeVisible();
    await fits(page);
    await page.getByTestId('meal-save').click();
    await expect(page.getByText('Your coach will see this meal.')).toBeVisible();
    await fits(page);
    await button(page, 'Back to meals').click();

    await button(page, /^Dinner\./).click();
    await button(page, 'Skipped, Dinner').click();
    const day = '1 of 5 on plan. 938 of 1,800 kcal. 37 of 100 g protein. Your coach sees your meals.';
    await expect(page.getByText('3 of 5 logged')).toBeVisible();
    await expect(summary(page)).toHaveAccessibleName(day);
    await fits(page);

    // The page says a meal is logged as soon as the phone has it, so the server may have it a moment later.
    await expect.poll(() => rowsOf(meals, 'Breakfast', 'Lunch', 'Dinner')).toMatchObject([
      { user_id: user.id, date: TODAY, meal_type: 'Breakfast', status: 'as_planned', planned: { calories: 400, day: { meals: 5, calories: 1800, protein: 100 } }, items: null, calories: 400, photo: null },
      { meal_type: 'Lunch', status: 'other', planned: { calories: 195 }, items: [{ food_name: 'Rice, white, cooked', quantity: 160 }, { food_name: 'Dal, cooked', quantity: 200 }, { food_name: 'Cooking oil', quantity: 1, unit: 'tbsp' }], calories: 538.2 },
      { meal_type: 'Dinner', status: 'skipped', items: null, calories: null, photo: null },
    ]);
    expect(writes.filter(({ table }) => table === 'meal_logs')).toHaveLength(3);

    // One picture was uploaded, small, and it is the one that was chosen. WebP where the browser can write that, else JPEG.
    const canWrite = await page.evaluate(() => document.createElement('canvas').toDataURL('image/webp').split(/[:;]/)[1]);
    const type = canWrite === 'image/webp' ? 'image/webp' : 'image/jpeg';
    expect([...meals.photos.keys()]).toEqual([rowsOf(meals, 'Lunch')[0]!.photo]);
    const [[path, file]] = meals.photos;
    expect(path).toMatch(new RegExp(`^${user.id}/${TODAY}/lunch_\\d+\\.${type === 'image/webp' ? 'webp' : 'jpg'}$`));
    expect(file.type).toBe(type);
    expect(file.bytes.toString('latin1', 0, 12)).toMatch(type === 'image/webp' ? /^RIFF.{4}WEBP$/s : /^\xff\xd8\xff/);
    const seen = await lookAt(page, file);
    expect(seen.size).toEqual([1080, 720]);
    for (const [colour, drawn] of [[seen.left, [47, 125, 79]], [seen.right, [217, 138, 61]]]) {
      expect(Math.max(...colour.map((part, index) => Math.abs(part - drawn[index]))), `${colour}, drawn as ${drawn}`).toBeLessThan(20);
    }

    // From the server alone: the same day, and the photo from its signed address.
    await openAnew(page);
    await expect(summary(page)).toHaveAccessibleName(day);
    const small = page.getByTestId('meal-Lunch').getByTestId('meal-photo').locator('img');
    await expect(small).toHaveAttribute('src', new RegExp(`/object/sign/meal_photos/${path}`));
    await expect.poll(() => small.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1080);
    await page.getByTestId('tab-home').click();
    await expect(page.getByTestId('home-meals')).toContainText('3 of 5 meals logged · 1 on plan');
    await fits(page);
  });

  test(`at ${width} px a client changes a logged meal, and reads what the coach says about it`, async ({ page }) => {
    const { meals } = await open(page, { width, meal_plans: planRows(), meal_logs: [logged(1, 'Breakfast')] });
    await page.getByTestId('tab-nutrition').click();
    await button(page, /^Breakfast\. As planned: Oats with milk, 400 kcal\.$/).click();
    await expect(page.getByText('Your coach will see this meal.')).toBeVisible();

    await button(page, 'Change').click();
    await expect(page.getByRole('heading', { name: 'Change breakfast' })).toBeVisible();
    await fits(page);
    await button(page, 'Close Change breakfast').click();
    await button(page, 'Add a note').click();
    await page.getByRole('textbox', { name: 'Note for your coach' }).fill('With a little honey.');
    await fits(page);
    const answersRead = answersAfterChange(page);
    await button(page, 'Save note').click();
    await expect(page.getByRole('textbox')).toHaveCount(0);   // the sheet has gone, and with it the field
    await expect(page.getByRole('heading', { name: 'Your note' })).toBeVisible();
    await expect(page.getByText('With a little honey.')).toBeVisible();
    await expect.poll(() => meals.meal_logs).toMatchObject([{ id: mealId(1), status: 'as_planned', note: 'With a little honey.', calories: 400 }]);

    // The coach answers while the app is open: it is there when the client comes back to the page.
    await answersRead;
    meals.meal_replies.push(reply({ client_id: user.id, liked: true, body: 'Honey is fine.\nTry a banana tomorrow.' }));
    await button(page, 'Back to meals').click();
    await button(page, /Riya liked this, and replied: Honey is fine\.$/).click();
    await expect(page.getByText('Riya · Coach')).toBeVisible();
    await expect(page.getByText('Honey is fine.\nTry a banana tomorrow.')).toBeVisible();
    await expect(page.getByText('Riya liked this')).toBeVisible();
    await expect(page.getByText('Your coach will see this meal.')).toHaveCount(0);
    await expect(button(page, 'Take back')).toHaveCount(0);   // what was answered stays
    await fits(page);
  });

  test(`at ${width} px a client without a plan logs what they ate, and takes it back`, async ({ page }) => {
    const { meals } = await open(page, { width });
    await expect(page.getByTestId('home-meals')).toHaveCount(0);
    await page.getByTestId('tab-nutrition').click();
    await expect(summary(page)).toHaveAccessibleName('No meals logged. Your coach sees your meals.');
    await expect(button(page, /^Log meal, /)).toHaveCount(6);
    await expect(button(page, /Ate as planned|Skipped/)).toHaveCount(0);
    await fits(page);
    await button(page, 'Log meal, Lunch').click();
    await button(page, 'Add food').click();
    await button(page, 'Not on the list? Type it in').click();
    await page.getByRole('textbox', { name: 'Name' }).fill('Chicken curry');
    await page.getByRole('textbox', { name: 'Calories' }).fill('320');
    await button(page, 'Add food').last().click();
    await expect(page.getByText('320 kcal · protein not known')).toBeVisible();
    await fits(page);
    await page.getByTestId('meal-save').click();
    await button(page, 'Back to meals').click();

    // Nothing to be on, nothing to be of, and no protein that nobody gave.
    await expect(summary(page)).toHaveAccessibleName('1 meal logged. 320 kcal. 1 meal without protein. Your coach sees your meals.');
    await expect(button(page, /^Lunch\. Eaten: Chicken curry, 320 kcal\.$/)).toBeVisible();
    await fits(page);
    await expect.poll(() => meals.meal_logs).toMatchObject([{ meal_type: 'Lunch', status: 'other', planned: null, items: [{ typed: true, name: 'Chicken curry', calories: 320, protein: null, carbs: null, fats: null }], calories: 320, protein: null }]);

    await button(page, /^Lunch\. Eaten/).click();
    await button(page, 'Take back').click();
    const dialog = page.getByTestId('web-dialog');
    await expect(dialog).toContainText('Take this meal back?');
    await fits(page);
    await dialog.getByRole('button', { name: 'Take back' }).click();
    await expect(summary(page)).toHaveAccessibleName('No meals logged. Your coach sees your meals.');
    await expect.poll(() => meals.meal_logs).toEqual([]);
  });

  test(`at ${width} px the check-in takes the numbers of the day`, async ({ page }) => {
    const day = [logged(1, 'Breakfast'), logged(2, 'Mid Morning Snack'), logged(3, 'Lunch'), logged(4, 'Evening Snack'), logged(5, 'Dinner', SKIPPED)];
    await open(page, { width, meal_plans: planRows(), meal_logs: day });
    await expect(page.getByTestId('home-meals')).toContainText('5 of 5 meals logged · 4 on plan');
    await page.getByTestId('tab-checkin').click();
    await page.getByTestId('checkin-start').click();
    for (const [question, answer] of [
      ['How is your energy?', 'Good'], ['Where is your stress?', 'Low'], ['How is your hunger?', 'Normal'], ['How is your digestion?', 'Normal'],
      ['Did you train today?', 'Rest day'], ['How closely did you follow your plan?', 'Mostly'],
    ]) await page.getByRole('radiogroup', { name: question }).getByRole('radio', { name: new RegExp(`^${answer}(,|$)`) }).click();
    // 400 + 100 + 195 + 150, and nothing for the dinner that was skipped.
    await expect(button(page, /^Calories: 845 kcal, from your meals\./)).toBeVisible();
    await expect(page.getByText('From your meals')).toHaveCount(4);
    await fits(page);
    await button(page, /^Calories: 845 kcal/).click();
    await expect(button(page, 'Use this value')).toBeVisible();
    await fits(page);
    await button(page, 'Close Calories').click();
    await button(page, 'All same as last time').click();   // weight, sleep, steps and water
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/rest/v1/daily_check_ins'));
    await page.getByTestId('checkin-save').click();
    expect((await sent).postDataJSON()).toMatchObject({ user_id: user.id, date: TODAY, calorie_intake: 845, protein: 38, carbs: 124, fats: 16 });
    await fits(page);
  });

  test(`at ${width} px a check-in that was sent before dinner is brought up to date`, async ({ page }) => {
    const morning = { created_at: `${TODAY}T03:00:00+00:00`, updated_at: `${TODAY}T03:00:00+00:00` };
    const server = await open(page, { width, meal_plans: planRows(), meal_logs: [logged(1, 'Breakfast', morning), logged(2, 'Mid Morning Snack', morning), logged(3, 'Lunch', morning)] });
    const checkIn = () => server.checkIns.find(({ date }) => date === TODAY);
    await page.getByTestId('tab-checkin').click();
    await page.getByTestId('checkin-start').click();
    for (const [question, answer] of [
      ['How is your energy?', 'Good'], ['Where is your stress?', 'Low'], ['How is your hunger?', 'Normal'], ['How is your digestion?', 'Normal'],
      ['Did you train today?', 'Rest day'], ['How closely did you follow your plan?', 'Mostly'],
    ]) await page.getByRole('radiogroup', { name: question }).getByRole('radio', { name: new RegExp(`^${answer}(,|$)`) }).click();
    await button(page, 'Use 695 kcal from 3 meals').click();
    await button(page, 'All same as last time').click();
    await page.getByTestId('checkin-save').click();
    await expect.poll(checkIn).toMatchObject({ calorie_intake: 695 });
    await button(page, 'Back to Home').click();

    // By its role: the tabs from before the check-in are still there, hidden behind these.
    const nutrition = page.getByRole('tab', { name: 'Nutrition' });
    await nutrition.click();
    // The card of the next meal is open by itself.
    await button(page, 'Skipped, Evening snack').click();
    await button(page, 'Ate as planned, Dinner').click();
    const question = page.getByText('Your meals now add up to 1,295 kcal. Today’s check-in says 695.');
    await expect(question).toBeVisible();
    await fits(page);
    await button(page, 'Update, today’s check-in to 1,295 kcal').click();

    // Nothing is sent by itself: the client looks at the new numbers and sends them.
    await button(page, 'Calories: 1,295 kcal. Change').click();
    await expect(page.getByText('From your meals')).toHaveCount(4);
    await fits(page);
    expect(checkIn()).toMatchObject({ calorie_intake: 695 });
    await button(page, 'Back to review').click();
    await page.getByTestId('checkin-save').click();
    await expect.poll(checkIn).toMatchObject({ calorie_intake: 1295, protein: 88, carbs: 184, fats: 25 });
    expect(Date.parse(String(checkIn()!.updated_at))).toBeGreaterThan(Date.parse(String(checkIn()!.created_at)));
    await button(page, 'Back to Home').click();
    await nutrition.click();
    await expect(page.getByText('5 of 5 logged').filter({ visible: true })).toBeVisible();
    await expect(question).toHaveCount(0);
  });

  test(`at ${width} px meals wait on the phone without a connection, and each is sent once when it is back`, async ({ page, context }) => {
    const server = await open(page, { width, meal_plans: planRows() });
    await page.getByTestId('tab-nutrition').click();
    await button(page, /^Lunch\./).click();
    await button(page, 'Something else, Lunch').click();
    await choosePhoto(page);
    // From here on nothing reaches the server. What this part shows is that the client is told so, and that nothing gets lost.
    server.offline = true;
    await context.setOffline(true);
    await page.getByTestId('meal-save').click();
    await expect(page.getByText(PAGE_WAITS).last()).toBeVisible();   // the card behind this page says it too
    await fits(page);
    await button(page, 'Back to meals').click();
    await button(page, 'Ate as planned, Breakfast').click();
    await expect(page.getByText('2 of 5 logged')).toBeVisible();
    await expect(page.getByTestId('meal-Breakfast').getByText(WAITS)).toBeVisible();
    await expect(page.getByTestId('meal-Lunch').getByText(PAGE_WAITS)).toBeVisible();
    await fits(page);

    server.offline = false;
    await context.setOffline(false);
    await expect(page.getByText(WAITS)).toHaveCount(0);
    await expect(page.getByText(PAGE_WAITS)).toHaveCount(0);
    await expect(page.getByText('2 of 5 logged')).toBeVisible();
    await expect.poll(() => rowsOf(server.meals, 'Breakfast', 'Lunch')).toMatchObject([{ status: 'as_planned' }, { status: 'other' }]);
    expect([...server.meals.photos.keys()]).toEqual([rowsOf(server.meals, 'Lunch')[0]!.photo]);

    // Nothing is sent a second time: not after a while, not when the connection goes and comes back, and not by a new start of the app.
    await page.clock.runFor(10_000);   // ten seconds of the page's timers, at once
    await context.setOffline(true);
    await context.setOffline(false);
    await button(page, /^Dinner\./).click();
    await button(page, 'Skipped, Dinner').click();
    await expect.poll(() => rowsOf(server.meals, 'Dinner')).toMatchObject([{ status: 'skipped' }]);
    await openAnew(page);
    await expect(page.getByText('3 of 5 logged')).toBeVisible();
    expect(server.writes.filter(({ table }) => table === 'meal_logs').map(({ method }) => method)).toEqual(['POST', 'POST', 'POST']);
  });
}
