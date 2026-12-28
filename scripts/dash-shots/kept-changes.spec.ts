/** Changes kept on a device, and a plan that was published again in the meantime (F-I3, T12-21). They never replace it without a word. */
import { expect, test, type Page, type Route } from '@playwright/test';
import { toPointer, toSaveMeals } from '../../client/src/lib/nutrition/plan-io';
import type { MealPlanDraft } from '../../client/src/lib/nutrition/types';
import { fakeSupabase } from './fake-supabase';
import { ADMIN_ID, ITEM_PLAN, NOW, PRIYA_ID, authSession, type Row } from './fixtures';
import { NO_PLAN_ID, RPC, amount, coachPage, day, draftKey, draftWrites, kept, meal, open, planMenu, startBlank, status, storedDraft } from './meal-page';

const coach = coachPage();
const publish = (page: Page) => page.getByRole('button', { name: 'Publish to Priya' });
const notice = (page: Page) => page.getByRole('alert').filter({ hasText: 'Keep my changes' });
const button = (page: Page, name: string) => notice(page).getByRole('button', { name });
const tab = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}(,|$)`) });   // with or without a dot
const prompt = (page: Page) => page.getByRole('dialog', { name: 'Unpublished changes' });
const AGAIN = 'This plan was published again on 19 Dec, after you started these changes. Publishing yours replaces it.';
const UNPUBLISHED = 'Unpublished changes · kept on this device';

/** Someone publishes this plan for the client on another device. */
const publishElsewhere = (id: string, plan: MealPlanDraft, at: string) => {
  coach.tables.meal_plans = [
    ...coach.tables.meal_plans.filter((r) => r.user_id !== id),
    ...toSaveMeals(plan).map((m, n): Row => ({ id: `elsewhere-${at}-${n}`, user_id: id, day_of_week: 'Daily', ...m, calories_target: plan.targets.calories, diet_type: plan.dietType, created_at: at, updated_at: at })),
  ];
  coach.tables.users = coach.tables.users.map((u) => (u.id === id ? { ...u, active_meal_plan: toPointer(plan) } : u));
};
const plan1500 = (): MealPlanDraft => { const plan = structuredClone(ITEM_PLAN); plan.targets.calories = 1500; plan.meals[2].items[0].quantity = 40; return plan; };
const with80 = (): MealPlanDraft => { const plan = structuredClone(ITEM_PLAN); plan.meals[2].items[0].quantity = 80; return plan; };
const sentCalories = () => coach.writes.map((w) => (w.body as { p_pointer: { calories: number } }).p_pointer.calories);
const edit80 = async (page: Page) => {
  await open(page, PRIYA_ID, '124 kcal under');
  await amount(page, 'Rice, raw').fill('80');
  await expect(status(page)).toHaveText(UNPUBLISHED);
};
const keepForLater = async (page: Page) => {
  await tab(page, 'Overview').click();
  await prompt(page).getByRole('button', { name: 'Keep for later' }).click();
  await expect(page).toHaveURL(/\/overview$/);
};

test('way 1: changes kept here, a newer plan published elsewhere: the page says so, shows it, and Publish waits for a choice', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await edit80(page);
  await keepForLater(page);
  publishElsewhere(PRIYA_ID, plan1500(), '2026-12-19T05:10:00');
  await open(page, PRIYA_ID, UNPUBLISHED);
  await expect(notice(page)).toContainText(AGAIN);
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');            // the changes are still what is on screen
  await expect(publish(page)).toHaveAttribute('aria-disabled', 'true');
  await publish(page).click({ force: true });
  await button(page, 'See the published plan').click();
  const theirs = page.getByRole('dialog', { name: 'The published plan' });
  await expect(theirs).toContainText('Eggetarian, for 1,500 kcal a day.');
  await expect(theirs).toContainText('Rice, raw — 40 g');
  await page.keyboard.press('Escape');                                   // looking is not a choice
  await expect(button(page, 'See the published plan')).toBeFocused();
  await expect(notice(page)).toBeVisible();
  expect(coach.writes).toEqual([]);
  await button(page, 'Keep my changes').click();
  await expect(notice(page)).toHaveCount(0);
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await page.reload();                                                   // the choice is kept too
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await expect(notice(page)).toHaveCount(0);
  await publish(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(sentCalories()).toEqual([1750]);
  expect(await kept(page, PRIYA_ID)).toBeNull();
});

test('taking the published plan instead: one press, and Undo brings the changes and the question back', async ({ page }) => {
  await edit80(page);
  await keepForLater(page);
  publishElsewhere(PRIYA_ID, plan1500(), '2026-12-19T05:10:00');
  await open(page, PRIYA_ID, UNPUBLISHED);
  await button(page, 'See the published plan').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Use the published plan' }).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('40');
  await expect(day(page)).toContainText('/ 1,500');
  await expect(notice(page)).toHaveCount(0);
  expect(await kept(page, PRIYA_ID)).toBeNull();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(notice(page)).toContainText(AGAIN);
  await expect.poll(async () => (await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(80);
});

test('way 2: a plan copied to a client who has kept changes', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await startBlank(page, '1600', 'Vegetarian');
  await expect(day(page)).toContainText('/ 1,600');
  await keepForLater(page);
  await open(page, PRIYA_ID, '124 kcal under');
  await page.getByRole('button', { name: 'Copy to clients' }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: /Neha Kapoor/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Next|Check)/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Copy to 1 client' }).click();
  await expect(page.getByRole('dialog').getByRole('status').first()).toHaveText('Neha Kapoor has the new plan.');
  await open(page, NO_PLAN_ID, UNPUBLISHED);
  await expect(notice(page)).toContainText('A plan was published on 19 Dec, after you started these changes. Publishing yours replaces it.');
  await expect(page.getByRole('button', { name: 'Publish to Neha' })).toHaveAttribute('aria-disabled', 'true');
});

test('way 3: a newer plan goes out while the page is open: Publish finds it, sends nothing and asks', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await edit80(page);
  publishElsewhere(PRIYA_ID, plan1500(), '2026-12-19T05:10:00');
  await publish(page).click();
  await expect(notice(page)).toContainText(AGAIN);
  await expect(page.getByText("Couldn't publish")).toHaveCount(0);
  expect(coach.writes).toEqual([]);
  // Another one before the coach has answered, seen only when they go on.
  await button(page, 'Keep my changes').click();
  const third = plan1500();
  third.targets.calories = 1450;
  publishElsewhere(PRIYA_ID, third, '2026-12-19T05:20:00');
  await publish(page).click();
  await button(page, 'See the published plan').click();
  await expect(page.getByRole('dialog')).toContainText('for 1,450 kcal a day');
  await page.getByRole('dialog').getByRole('button', { name: 'Keep my changes' }).click();
  await publish(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(sentCalories()).toEqual([1750]);
});

test('way 3 from the leave question: it says so there, and only "Publish mine anyway" goes on', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await edit80(page);
  publishElsewhere(PRIYA_ID, plan1500(), '2026-12-19T05:10:00');
  await tab(page, 'Training').click();
  await prompt(page).getByRole('button', { name: 'Publish now' }).click();
  await expect(prompt(page)).toContainText(AGAIN);
  await expect(page).toHaveURL(/\/nutrition$/);
  expect(coach.writes).toEqual([]);
  await prompt(page).getByRole('button', { name: 'Publish mine anyway' }).click();
  await expect(page).toHaveURL(/\/training$/);
  expect(sentCalories()).toEqual([1750]);
});

test('way 3 when the coach has left: a message says why it wasn’t published', async ({ page }) => {
  await edit80(page);
  publishElsewhere(PRIYA_ID, plan1500(), '2026-12-19T05:10:00');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/rest/v1/meal_plans**', async (route: Route) => { await held; await route.fallback(); });
  await publish(page).click();
  await tab(page, 'Overview').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave now' }).click();
  await expect(page).toHaveURL(/\/overview$/);
  release();
  await expect(page.getByText("Couldn't publish Priya's plan.").first()).toBeVisible();
  await expect(page.getByText("It was published again on 19 Dec, after these changes were started. The changes are kept on this device, in Priya's Nutrition tab.").first()).toBeVisible();
  expect(coach.writes).toEqual([]);
});

test('when the plan can’t be read again before sending, nothing is sent', async ({ page }) => {
  await edit80(page);
  await page.route('**/rest/v1/meal_plans**', (route) => route.abort('failed'));
  await publish(page).click();
  await expect(page.getByRole('alert')).toContainText("Couldn't publish. Your changes are kept on this device.");
  expect(coach.writes).toEqual([]);
});

test('the coach’s own publish is not news: edits made during and after it go on from there', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await edit80(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await route.fallback(); });
  await publish(page).click();
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  await amount(page, 'Rice, raw').fill('90');
  release();
  await expect(publish(page)).toHaveAttribute('aria-disabled', 'false');
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(async () => (await kept(page, PRIYA_ID))?.from).toBe(coach.tables.meal_plans.find((r) => r.user_id === PRIYA_ID)!.updated_at);
  await publish(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  await amount(page, 'Rice, raw').fill('100');
  await page.reload();
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await expect(notice(page)).toHaveCount(0);
  await publish(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(coach.writes).toHaveLength(3);
});

test('edits made while it publishes, and the coach leaves: the kept ones go on from the plan that landed', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await edit80(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(RPC, async (route) => { await held; await route.fallback(); });
  await publish(page).click();
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  await amount(page, 'Rice, raw').fill('90');
  await keepForLater(page);
  release();
  await expect.poll(() => coach.writes.length).toBe(1);
  await tab(page, 'Nutrition').click();
  await expect(amount(page, 'Rice, raw')).toHaveValue('90');
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await expect(publish(page)).toHaveAttribute('aria-disabled', 'false');
  await expect(notice(page)).toHaveCount(0);
});

test('two tabs: each says whether its changes are kept, and the second asks before it replaces what the first has published', async ({ page, context }) => {
  coach.allow('rpc/save_meal_plan');
  await edit80(page);
  const other = await context.newPage();
  await other.clock.setFixedTime(NOW);
  const there = await fakeSupabase(other, 'coach');
  await open(other, PRIYA_ID, UNPUBLISHED);                              // it takes up what the first has kept
  await amount(other, 'Rice, raw').fill('70');
  await expect(status(other)).toHaveText(UNPUBLISHED);
  await expect(status(page)).toHaveText('Unpublished changes · not saved on this device');
  await amount(page, 'Rice, raw').fill('85');
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await expect(status(other)).toHaveText('Unpublished changes · not saved on this device');
  await amount(other, 'Rice, raw').fill('75');
  await publish(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect((await storedDraft(page, PRIYA_ID))?.meals[2].items[0].quantity).toBe(75);   // the other tab's, so it stays
  Object.assign(there.tables, { meal_plans: coach.tables.meal_plans, users: coach.tables.users });
  await publish(other).click();
  await expect(notice(other)).toContainText(AGAIN);
  expect(there.writes).toEqual([]);
  // Opened again, those changes don't pass for changes to the plan that was just published.
  await other.close();
  await page.reload();
  await expect(amount(page, 'Rice, raw')).toHaveValue('75');
  await expect(notice(page)).toContainText(AGAIN);
});

test('two tabs: one that was open before, without changes of its own, goes along with what the other keeps, publishes or throws away', async ({ page, context }) => {
  coach.allow('rpc/save_meal_plan');
  await open(page, PRIYA_ID, 'Published 12 Dec');
  const other = await context.newPage();
  await other.clock.setFixedTime(NOW);
  const there = await fakeSupabase(other, 'coach');
  await open(other, PRIYA_ID, 'Published 12 Dec');
  await amount(page, 'Rice, raw').fill('80');
  await expect(amount(other, 'Rice, raw')).toHaveValue('80');
  await expect(status(other)).toHaveText(UNPUBLISHED);
  await amount(page, 'Rice, raw').fill('85');                              // and it keeps following
  await expect(amount(other, 'Rice, raw')).toHaveValue('85');
  // Its own first edit goes on from there.
  await amount(other, 'Whole egg').fill('3');
  await expect.poll(async () => { const plan = await storedDraft(page, PRIYA_ID); return [plan?.meals[0].items[0].quantity, plan?.meals[2].items[0].quantity]; }).toEqual([3, 85]);
  await expect(status(page)).toHaveText('Unpublished changes · not saved on this device');
  await expect(amount(page, 'Whole egg')).toHaveValue('2');                // the first has changes of its own: nothing moves under the coach there
  await page.reload();
  await expect(amount(page, 'Whole egg')).toHaveValue('3');
  // Thrown away in one tab, gone in the other. Published in one tab, published in the other.
  await planMenu(other, 'Discard unpublished changes');
  await expect(status(page)).toHaveText('Published 12 Dec');
  await expect(amount(page, 'Rice, raw')).not.toHaveValue('85');
  await amount(other, 'Rice, raw').fill('70');
  await expect(amount(page, 'Rice, raw')).toHaveValue('70');
  await page.route('**/rest/v1/{meal_plans,users}*', async (route) => { Object.assign(coach.tables, { meal_plans: there.tables.meal_plans, users: there.tables.users }); await route.fallback(); });
  await publish(other).click();
  await expect(status(page)).toHaveText('Published 19 Dec');
  await expect(amount(page, 'Rice, raw')).toHaveValue('70');
  expect([there.writes.length, coach.writes.length]).toEqual([1, 0]);
});

test('two tabs: changes that started from a newer plan than this tab knows: it reads that plan first, and asks nothing', async ({ page, context }) => {
  await open(page, PRIYA_ID, 'Published 12 Dec');
  const other = await context.newPage();
  await other.clock.setFixedTime(NOW);
  const there = await fakeSupabase(other, 'coach');
  await open(other, PRIYA_ID, 'Published 12 Dec');
  publishElsewhere(PRIYA_ID, plan1500(), '2026-12-19T05:10:00');
  Object.assign(there.tables, { meal_plans: coach.tables.meal_plans, users: coach.tables.users });
  await page.reload();
  await expect(status(page)).toHaveText('Published 19 Dec');
  await amount(page, 'Rice, raw').fill('80');
  await expect(amount(other, 'Rice, raw')).toHaveValue('80');
  await expect(status(other)).toHaveText(UNPUBLISHED);
  await expect(notice(other)).toHaveCount(0);
  await planMenu(other, 'Discard unpublished changes');
  await expect(status(other)).toHaveText('Published 19 Dec');
  await expect(amount(other, 'Rice, raw')).toHaveValue('40');
});

const OLD_KEY = `dawnage-meal-draft:${PRIYA_ID}`;
const seed = (page: Page, key: string, value: unknown) => page.addInitScript(([k, v]) => { if (!sessionStorage.getItem(`seeded ${k}`)) { sessionStorage.setItem(`seeded ${k}`, '1'); localStorage.setItem(k, v); } }, [key, JSON.stringify(value)]);

test('a draft kept before this was stored: it stays, and says that it may be older', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  await seed(page, OLD_KEY, with80());
  await open(page, PRIYA_ID, UNPUBLISHED);
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(notice(page)).toContainText('These changes may be older than the published plan, which is from 12 Dec. Publishing yours replaces it.');
  await expect(publish(page)).toHaveAttribute('aria-disabled', 'true');
  // Looking doesn't make it this coach's.
  expect(await kept(page, PRIYA_ID)).toBeNull();
  expect(await kept(page, PRIYA_ID, OLD_KEY)).toEqual(with80());
  // An edit does, and still nobody knows what it started from.
  await amount(page, 'Whole egg').fill('3');
  await expect.poll(async () => (await storedDraft(page, PRIYA_ID))?.meals[0].items[0].quantity).toBe(3);
  expect(await kept(page, PRIYA_ID, OLD_KEY)).toBeNull();
  await page.reload();
  await expect(notice(page)).toContainText('These changes may be older than the published plan');
  await button(page, 'Keep my changes').click();
  await publish(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(sentCalories()).toEqual([1750]);
  expect(await kept(page, PRIYA_ID)).toBeNull();
});

test('a draft of the old kind that is thrown away is gone', async ({ page }) => {
  await seed(page, OLD_KEY, with80());
  await open(page, PRIYA_ID, UNPUBLISHED);
  await planMenu(page, 'Discard unpublished changes');
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  await page.reload();
  await expect(status(page)).toHaveText('Published 12 Dec');
  expect(await kept(page, PRIYA_ID, OLD_KEY)).toBeNull();
});

test('rows without an active plan are not a plan that would be replaced, so nothing is asked', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  coach.tables.users = coach.tables.users.map((u) => (u.id === PRIYA_ID ? { ...u, active_meal_plan: null } : u));
  await seed(page, OLD_KEY, with80());
  await open(page, PRIYA_ID, UNPUBLISHED);
  await expect(notice(page)).toHaveCount(0);
  await publish(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(sentCalories()).toEqual([1750]);
});

test('changes by another coach are not shown as one’s own and not touched, only mentioned', async ({ page }) => {
  coach.allow('rpc/save_meal_plan');
  const theirs = { plan: with80(), from: '2026-12-12T06:30:00', at: '2026-12-18T09:00:00.000Z' };
  await seed(page, draftKey(PRIYA_ID, ADMIN_ID), theirs);
  await open(page, PRIYA_ID, 'Published 12 Dec');
  await expect(amount(page, 'Rice, raw')).toHaveValue('60');
  await expect(page.getByText('Changes by another coach are kept on this device, from 18 Dec. You see them only when you are signed in as that coach.')).toBeVisible();
  expect(await draftWrites(page)).toEqual([draftKey(PRIYA_ID, ADMIN_ID)]);   // the test's own
  await amount(page, 'Rice, raw').fill('70');
  await expect(status(page)).toHaveText(UNPUBLISHED);
  await planMenu(page, 'Discard unpublished changes');
  await amount(page, 'Rice, raw').fill('75');
  await publish(page).click();
  await expect(status(page)).toHaveText('Published just now · Priya will see it in the app');
  expect(await kept(page, PRIYA_ID, draftKey(PRIYA_ID, ADMIN_ID))).toEqual(theirs);
  // The one they belong to finds them, with the newer plan pointed out.
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
  await page.reload();
  await expect(amount(page, 'Rice, raw')).toHaveValue('80');
  await expect(notice(page)).toContainText(AGAIN);
  await expect(page.getByText('Changes by another coach')).toHaveCount(0);
});

test('another coach’s changes are mentioned for a client without a plan as well', async ({ page }) => {
  await seed(page, draftKey(NO_PLAN_ID, ADMIN_ID), { plan: with80(), from: null, at: '2026-12-18T09:00:00.000Z' });
  await open(page, NO_PLAN_ID, 'No meal plan yet');
  await expect(page.getByText('Changes by another coach are kept on this device, from 18 Dec.')).toBeVisible();
  await expect(meal(page, 'lunch')).toHaveCount(0);
});
