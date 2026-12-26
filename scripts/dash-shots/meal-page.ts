/** What the meal plan interaction specs share: the coach's page on the fake Supabase, and where things are on it. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { MealPlanDraft } from '../../client/src/lib/nutrition/types';
import { fakeSupabase, type FakeFaults, type FakeWrite } from './fake-supabase';
import { COACH_ID, NOW, authSession, clientId, type Row } from './fixtures';
import { NOT_DRAWN, pageErrors } from './page-errors';

export const NO_PLAN_ID = clientId(6);   // Neha Kapoor: no meal plan
export const RPC = '**/rest/v1/rpc/save_meal_plan';

export interface CoachPage { writes: FakeWrite[]; tables: Record<string, Row[]>; faults: FakeFaults; /** Names a table the test may write to. */ allow: (...names: string[]) => void; /** This test is about a page that can't be drawn. */ expectNotDrawn: () => void }

/** Opens every test of the file as the coach. A test fails on a page error, on a page that couldn't be drawn, and when the page writes to a table it didn't allow. */
export function coachPage(): CoachPage {
  let errors: string[] = [];
  let allowed: string[] = [];
  let undrawn = false;
  const state: CoachPage = { writes: [], tables: {}, faults: {}, allow: (...names) => { allowed.push(...names); }, expectNotDrawn: () => { undrawn = true; } };
  test.beforeEach(async ({ page }) => {
    allowed = [];
    undrawn = false;
    errors = await pageErrors(page);
    await page.clock.setFixedTime(NOW);
    await page.setViewportSize({ width: 1440, height: 900 });
    const fake = await fakeSupabase(page, 'coach');
    state.writes = fake.writes;
    state.tables = fake.tables;
    state.faults = fake.faults;
    await page.addInitScript((session) => {
      localStorage.setItem('sb-preview-auth-token', JSON.stringify(session));
      // Records every change to a stored draft, so a test can say that nothing was written.
      const log: string[] = [];
      (window as unknown as { draftWrites: string[] }).draftWrites = log;
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.startsWith('dawnage-meal-draft')) log.push(key);
        return set.call(this, key, value);
      };
    }, authSession('coach'));
  });
  test.afterEach(() => {
    expect(errors.filter((e) => !(undrawn && e.includes(NOT_DRAWN))), 'page errors').toEqual([]);
    expect(state.writes.map((w) => w.table).filter((t) => !allowed.includes(t)), 'writes the test did not name').toEqual([]);
  });
  return state;
}

export const open = async (page: Page, id: string, ready: string | RegExp) => {
  await page.goto(`/clients/${id}/nutrition`);
  await expect(page.getByText(ready).first()).toBeVisible();
};

export const meal = (page: Page, key: string) => page.getByTestId(`meal-${key}`);
export const row = (scope: Page | Locator, food: string) => scope.getByRole('group', { name: food, exact: true });
export const amount = (scope: Page | Locator, food: string) => scope.getByRole('spinbutton', { name: `Amount of ${food}` });
export const addField = (page: Page, label: string) => page.getByRole('combobox', { name: `Add food to ${label}` });
export const day = (page: Page) => page.getByTestId('target-calories');
export const status = (page: Page) => page.getByRole('region', { name: 'Meal plan', exact: true }).getByRole('status');
export const draftWrites = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { draftWrites: string[] }).draftWrites);
export const draftKey = (id: string, coachId = COACH_ID) => `dawnage-meal-draft:${id}:${coachId}`;
/** What is kept of a client's plan for the coach: the plan, and when the plan it started from was published. */
export const kept = (page: Page, id: string, key = draftKey(id)): Promise<{ plan: MealPlanDraft; from?: string | null; at: string } | null> =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
export const storedDraft = async (page: Page, id: string): Promise<MealPlanDraft | null> => (await kept(page, id))?.plan ?? null;
export const planMenu = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'More plan options' }).click();
  await page.getByRole('menuitem', { name: item }).click();
};
/** The answer to "Check before you publish": the made-up plan is far from its target, or against an allergy. */
export const publishAnyway = (page: Page) => page.getByRole('dialog', { name: 'Check before you publish' }).getByRole('button', { name: 'Publish anyway' }).click();
/** Types a food and adds the first result, once the list has it (a new plan loads the food list only then). */
export const addFood = async (page: Page, label: string, text: string) => {
  await addField(page, label).fill(text);
  await expect(page.getByRole('option').first()).toContainText('Enter to add');
  await addField(page, label).press('Enter');
};
/** "Start blank", with the targets and diet type it asks for. */
export const startBlank = async (page: Page, calories: string, diet: string) => {
  await page.getByRole('button', { name: 'Start blank' }).click();
  const dialog = page.getByRole('dialog', { name: 'Daily targets' });
  await dialog.getByLabel('Diet type').click();
  await page.getByRole('option', { name: diet, exact: true }).click();
  await dialog.getByLabel('Calories').fill(calories);
  await dialog.getByRole('button', { name: 'Save targets' }).click();
};
/** Holds a page's own code back, as a slow connection does: until it is there, React keeps the page that was left alive, out of sight. */
export async function holdPageCode(page: Page, name: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let asked = false;
  await page.route(`**/assets/${name}-*.js`, async (route) => { asked = true; await held; await route.continue(); });
  // A name that no page has any more would hold nothing back, and the test would test nothing.
  return () => { release(); expect(asked, `the code of ${name} was never asked for`).toBe(true); };
}
