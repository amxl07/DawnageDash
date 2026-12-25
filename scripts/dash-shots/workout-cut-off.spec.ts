/**
 * A coach saves, confirms, copies, assigns or shares a workout plan and the connection drops part way. Wherever that happens, the client
 * (or the template) has one whole set of days, the old or the new one: never none, never some of each. Trying again finishes it.
 * One thing is left, in the last test: days the new version no longer has stay until the last step, which removes them, has gone through.
 */
import { expect, test, type Page } from '@playwright/test';
import { pickTemplate, type TemplateRow } from '../../shared/workout-template';
import { ASHA_ID, COACH_ID, PRIYA_ID, type Row } from './fixtures';
import { FAKE_SUPABASE } from './fake-supabase';
import { coachPage } from './meal-page';

const coach = coachPage();
const OLD_TIME = '2026-10-01T09:00:00+00:00';
const BEGINNER = { level: 'Beginner', workout_type: 'GYM_WORKOUT', sub_category: '0_EXPERIENCE', days_per_week: 3 };
const FOUR_DAYS = { level: 'Intermediate', workout_type: 'GYM_WORKOUT', sub_category: null, days_per_week: 4 };
type Choice = typeof BEGINNER | typeof FOUR_DAYS;

/** Every day there three times, as some clients have them twice: the lowest, the highest and one in between. */
const old = (choice: Choice, extra: Row): Row[] => ['1', 'f', '7'].flatMap((first) => Array.from({ length: choice.days_per_week }, (_, d) => ({
  id: `${first}0000000-0000-4000-8000-${String(d + 1).padStart(12, '0')}`, ...extra, ...choice, day_number: d + 1,
  focus: `Old ${d + 1}`, exercises: JSON.stringify([{ name: `Old move ${d + 1}`, sets: '3', reps: '10' }]), created_at: OLD_TIME, updated_at: OLD_TIME,
})));
const wrote = (row: Row) => `${row.day_number} ${row.focus}`;
const OLD = (days: number) => Array.from({ length: days }, (_, d) => `${d + 1} Old ${d + 1}`);

/** What the phone app shows this client: the days of the choice in their profile, and the higher id where a day is there more than once. */
const follows = (id: string) => JSON.parse(coach.tables.users.find((u) => u.id === id)!.active_workout_plan as string) as { level: string; workoutType: string; subCategory: string | null; daysPerWeek: number };
const rowsOf = (id: string) => coach.tables.workout_plans.filter((r) => r.user_id === id);
const onPhone = (id: string) => {
  const plan = follows(id);
  const days = new Map<unknown, Row>();
  for (const row of rowsOf(id)) {
    if (row.level !== plan.level || row.workout_type !== plan.workoutType || row.days_per_week !== plan.daysPerWeek || (row.sub_category ?? null) !== (plan.subCategory || null)) continue;
    if (String(row.id) > String(days.get(row.day_number)?.id ?? '')) days.set(row.day_number, row);
  }
  return Array.from(days.values()).sort((a, b) => Number(a.day_number) - Number(b.day_number)).map(wrote);
};
const following = (id: string, c: Choice) => {
  const plan = JSON.stringify({ level: c.level, workoutType: c.workout_type, subCategory: c.sub_category, daysPerWeek: c.days_per_week });
  coach.tables.users = coach.tables.users.map((u) => (u.id === id ? { ...u, active_workout_plan: plan } : u));
};
/** This client follows this choice, with old days of their own for it. */
const has = (id: string, choice: Choice) => {
  coach.tables.workout_plans = [...coach.tables.workout_plans.filter((r) => r.user_id !== id), ...old(choice, { user_id: id })];
  following(id, choice);
};
const templates = (name: string, coachId: string | null) => coach.tables.workout_templates.filter((r) => r.template_name === name && r.coach_id === coachId);
const shown = (name: string, coachId: string | null) => pickTemplate(templates(name, coachId) as unknown as TemplateRow[]).days.map((r) => wrote(r as unknown as Row));

const BASE = ['1 Full body A', '2 Full body B', '3 Full body C'];
const toast = (page: Page, text: string | RegExp) => page.locator('li[data-state="open"]').filter({ hasText: text });
const openTemplate = async (page: Page) => {
  await page.goto('/coach/templates');
  await page.getByRole('region', { name: 'Your templates' }).getByRole('button', { name: /^Riya full body/ }).click();
  await expect(page.getByRole('textbox', { name: 'Focus of day 1' })).toBeVisible();
};
const assignTo = (client: string) => async (page: Page) => {
  await page.keyboard.press('Escape');   // what a failed try left open
  await page.getByRole('button', { name: 'Assign to clients' }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: client }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to 1 client' }).click();
};
const training = async (page: Page) => {
  await page.goto(`/clients/${ASHA_ID}/training`);
  await expect(page.getByTestId('button-edit-plan')).toBeEnabled();
};
const newFocus = ['1 New 1', '2 New 2', '3 New 3'];

interface Action {
  name: string;
  /** Sets the data up, and goes to where the action is one press away. */
  start: (page: Page) => Promise<void>;
  press: (page: Page) => Promise<void>;
  /** The days as the client, or whoever uses the template, has them. */
  now: () => string[];
  before: string[]; after: string[];
  /** The rows that belong to it, when all is done. */
  rows: () => Row[];
  done: string;
}
const ACTIONS: Action[] = [
  {
    name: 'saving a client’s plan', before: OLD(3), after: newFocus, now: () => onPhone(ASHA_ID), rows: () => rowsOf(ASHA_ID), done: 'Workout plan saved.',
    start: async (page) => {
      has(ASHA_ID, BEGINNER);
      await training(page);
      await page.getByTestId('button-edit-plan').click();
      for (const n of [1, 2, 3]) {
        const day = page.getByTestId(`accordion-day-${n}`);
        await day.getByRole('button', { name: new RegExp(`^Day ${n}`) }).click();
        await day.getByRole('button', { name: `Edit day ${n}` }).click();
        await page.getByRole('textbox', { name: `Focus of day ${n}` }).fill(`New ${n}`);
      }
    },
    press: (page) => page.getByTestId('button-save-plan').click(),
  },
  {
    name: 'confirming another plan', before: OLD(3), after: ['1 Full body A', '2 Full body B', '3 Full body C', '4 Full body A'],
    now: () => onPhone(ASHA_ID), rows: () => rowsOf(ASHA_ID).filter((r) => r.days_per_week === 4), done: 'Plan confirmed',
    start: async (page) => {
      has(ASHA_ID, BEGINNER);
      await training(page);
      const plan = page.getByRole('region', { name: 'Training plan' });
      for (const [label, option] of [['Level', 'Intermediate'], ['Workout type', 'Gym Workout'], ['Days per week', '4 days']]) {
        await plan.getByRole('combobox', { name: label }).click();
        await page.getByRole('option', { name: option, exact: true }).click();
      }
      await expect(page.getByTestId('accordion-day-4')).toBeVisible();
    },
    press: (page) => page.getByRole('button', { name: 'Confirm plan' }).click(),
  },
  ...([['the same choice', BEGINNER], ['another choice', FOUR_DAYS]] as const).flatMap(([which, choice]): Action[] => [
    {
      name: `copying a plan to a client who follows ${which}`, before: OLD(choice.days_per_week), after: BASE, done: 'Workout plan copied',
      now: () => onPhone(PRIYA_ID), rows: () => rowsOf(PRIYA_ID).filter((r) => r.days_per_week === 3),
      start: async (page) => {
        has(PRIYA_ID, choice);
        await training(page);
        await page.getByRole('region', { name: 'Training plan' }).getByRole('button', { name: 'Copy to another client' }).click();
        await page.getByRole('dialog').getByRole('checkbox', { name: 'Priya Nair' }).click();
      },
      press: (page) => page.getByRole('dialog').getByRole('button', { name: /^Copy to \d/ }).click(),   // it stays open after a failure
    },
    {
      name: `assigning a template to a client who follows ${which}`, before: OLD(choice.days_per_week), after: BASE, done: 'Assigned to 1 client',
      now: () => onPhone(PRIYA_ID), rows: () => rowsOf(PRIYA_ID),
      start: async (page) => { has(PRIYA_ID, choice); await openTemplate(page); },
      press: assignTo('Priya Nair'),
    },
  ]),
  {
    name: 'saving a template', before: OLD(3), after: newFocus, done: 'Template saved',
    now: () => shown('Riya full body', COACH_ID), rows: () => templates('Riya full body', COACH_ID),
    start: async (page) => {
      coach.tables.workout_templates = old(BEGINNER, { coach_id: COACH_ID, template_name: 'Riya full body' });
      await openTemplate(page);
      for (const n of [1, 2, 3]) {
        const focus = page.getByRole('textbox', { name: `Focus of day ${n}` });
        if (n > 1) await page.getByTestId(`template-day-${n}`).getByRole('button', { name: new RegExp(`^Day ${n}`) }).click();
        await focus.fill(`New ${n}`);
      }
    },
    press: (page) => page.getByRole('button', { name: 'Save template' }).click(),
  },
  {
    name: 'sharing a template over the shared one', before: OLD(3), after: BASE, done: 'Shared with all coaches',
    now: () => shown('Riya full body', null), rows: () => templates('Riya full body', null),
    start: async (page) => {
      coach.tables.workout_templates = [...coach.tables.workout_templates, ...old(BEGINNER, { coach_id: null, template_name: 'Riya full body' })];
      await openTemplate(page);
    },
    press: async (page) => {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Share a copy with all coaches' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Share a copy' }).click();
    },
  },
];

for (const action of ACTIONS) {
  for (const writes of [0, 1, 2]) {
    test(`${action.name}, cut off after ${writes} ${writes === 1 ? 'write' : 'writes'}: one whole set of days, and trying again finishes it`, async ({ page }) => {
      coach.allow('users', 'workout_plans', 'workout_templates');
      await action.start(page);
      expect(action.now()).toEqual(action.before);
      // The copy dialog is told of a failure by a rejection it doesn't catch; that is as it was, and not what this test is about.
      await page.evaluate(() => window.addEventListener('unhandledrejection', (e) => e.preventDefault()));
      let left = writes;
      let cut = false;
      await page.route(`${FAKE_SUPABASE}/rest/v1/**`, (route) => {
        if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) || left-- > 0) return route.fallback();
        cut = true;
        return route.abort('failed');
      });
      await action.press(page);
      await expect(toast(page, /./).first()).toBeVisible();
      const now = action.now();
      expect([action.before, action.after], `after ${writes} writes: ${now.join(', ') || 'nothing'}`).toContainEqual(now);

      if (cut) {   // the connection is back
        left = Infinity;
        await action.press(page);
      }
      await expect(toast(page, action.done)).toBeVisible();
      expect(action.now()).toEqual(action.after);
      expect(action.rows().map((r) => r.day_number).sort(), 'one row a day').toEqual(action.after.map((_, d) => d + 1));
      expect(action.rows().filter((r) => r.created_at === OLD_TIME || r.updated_at === OLD_TIME), 'the time is that of the save').toEqual([]);
    });
  }
}

test('the days that are there can’t be read: nothing is written', async ({ page }) => {
  await ACTIONS[0].start(page);
  await page.route(`${FAKE_SUPABASE}/rest/v1/workout_plans**`, (route) => (route.request().method() === 'GET' ? route.abort('failed') : route.fallback()));
  await ACTIONS[0].press(page);
  await expect(toast(page, 'Error')).toBeVisible();
  await expect(page.getByTestId('button-save-plan')).toBeEnabled();
  expect(coach.writes).toEqual([]);
});

test('a template with a day less, cut off before the last step: the day is still there, the page says so, and saving again removes it', async ({ page }) => {
  coach.allow('workout_templates');
  const save = ACTIONS.find((a) => a.name === 'saving a template')!;
  await save.start(page);
  await page.getByRole('button', { name: 'Remove day 3' }).click();
  let cut = true;
  await page.route(`${FAKE_SUPABASE}/rest/v1/workout_templates**`, (route) => (cut && route.request().method() === 'DELETE' ? route.abort('failed') : route.fallback()));
  await save.press(page);
  await expect(toast(page, 'The new days are saved, but the old ones couldn\'t be removed. Please try again.')).toBeVisible();
  expect(save.now()).toEqual(['1 New 1', '2 New 2', '3 Old 3']);
  cut = false;
  await save.press(page);
  await expect(toast(page, 'Template saved')).toBeVisible();
  expect(save.now()).toEqual(['1 New 1', '2 New 2']);
  expect(save.rows()).toHaveLength(2);
});
