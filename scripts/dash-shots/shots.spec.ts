import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { fakeSupabase } from './fake-supabase';
import { ADMIN_ID, ASHA_ID, COACH_ID, FINISHED, ITEM_PLAN, NOW, OTHER_COACH_IDS, PRIYA_ID, RUN_LOGS, SANA_ID, authSession, clientId, recoveryPath, type Row } from './fixtures';
import { draftKey } from './meal-page';
import { pageErrors } from './page-errors';
import { addNotCurrent, designClient, designRoster, DHRUV, ISHAAN } from './today-data';
import { addFoods } from './food-data';
import { DOSA, MEAL_WEEK, mealOf, replyTo } from './meal-log-data';
import { allReviewed, nothingYet, overviewDesign } from './overview-data';
import { toTemplateContent } from '../../client/src/lib/nutrition/plan-io';

/** Themes to shoot. The app picks one from localStorage `dawnage-dash-theme` (next-themes). */
export const THEMES: readonly ('light' | 'dark')[] = ['light', 'dark'];

export const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1024', width: 1024, height: 768 },
  { name: '390', width: 390, height: 844 },
] as const;

type Route = {
  /** File-name prefix, numbered so later tasks can see the order. */
  name: string;
  path: string;
  /** null: signed out (no session in storage). */
  role: 'coach' | 'admin' | 'client' | null;
  /** Set for pages a coach sees while viewing a client (sessionStorage dawnage_viewed_user_id). */
  viewedUserId?: string;
  /** Set for an admin viewing a coach (sessionStorage dawnage_viewed_coach_id). */
  viewedCoachId?: string;
  /** Text that must be in the page before the shot, proving it loaded fixture data (hidden text on a phone still counts). */
  waitFor: string | RegExp;
  /** Changes this page's copy of the sample data before the page opens. */
  data?: (tables: Record<string, Row[]>) => void;
  /** Runs before the page opens, e.g. to let a read fail. */
  arrange?: (page: Page) => Promise<unknown>;
  /** Runs once the page is ready, e.g. to open a tab. */
  before?: (page: Page) => Promise<void>;
  /** The writes this page's `before` makes; without it, none. */
  writes?: string[];
  /** Extra time for charts that animate in. */
  settleMs?: number;
};

/** One of Riya's own templates, made of foods: the plan on the design canvas. */
const addItemTemplate = (tables: Record<string, Row[]>) => {
  tables.meal_templates = [...tables.meal_templates, {
    id: 'items', name: 'Riya canteen days', calories_target: 1750, diet_type: 'Eggetarian', coach_id: COACH_ID, content: toTemplateContent(ITEM_PLAN),
    created_at: '2026-12-01T10:00:00', updated_at: '2026-12-12T06:30:00',
  }];
};
const openMealTemplates = (page: Page) => page.getByRole('tab', { name: 'Meal Plan' }).click();
const openItemTemplate = async (page: Page) => {
  await openMealTemplates(page);
  await page.getByRole('button', { name: /Riya canteen days/ }).click();
  await expect(page.getByText('124 kcal under')).toBeVisible();
};

const mealsLogged = (tables: Record<string, Row[]>) => {
  tables.meal_logs = [...MEAL_WEEK];
  tables.meal_replies = [replyTo(DOSA), replyTo(mealOf('2026-12-15', 'Breakfast'), { liked: true, body: null })];
};
const planThere = (page: Page) => expect(page.getByText('124 kcal under')).toBeVisible();
const mealPhotosThere = (page: Page) => expect(page.getByRole('button', { name: /^Photo of .*, Thu 17 Dec$/ })).toHaveCount(6);

/** The design's roster, with three clients still to claim. */
const clientsRoster = (tables: Record<string, Row[]>) => {
  designRoster(tables);
  tables.users = [...tables.users, ...[1, 2, 3].map((n): Row => ({ id: `waiting-${n}`, role: 'client', coach_id: null, full_name: `Waiting Client ${n}` }))];
};

/** The design's roster, with two people who never started and one who finished in August. */
const withNotCurrent = (tables: Record<string, Row[]>) => { designRoster(tables); addNotCurrent(tables); };

/** The first step of creating an account, filled in, then the second. */
const signUpSecondStep = async (page: Page) => {
  await page.getByRole('button', { name: /Create an account/ }).click();
  await page.getByLabel('Full name').fill('Nisha Pillai');
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: /India/ }).first().click();
  await page.getByLabel('WhatsApp number').fill('9800000000');
  await page.getByRole('button', { name: /Continue/ }).click();
  await expect(page.getByLabel('Confirm password')).toBeVisible();
};

/** Three people nobody coaches: one with everything the list shows, one with only a name and email, one with a long name. */
const waitingClients = (tables: Record<string, Row[]>) => {
  tables.users = [...tables.users,
    { id: 'waiting-1', role: 'client', coach_id: null, full_name: 'Nisha Pillai', email: 'nisha.pillai@example.invalid', created_at: '2026-12-12T09:00:00Z', country: 'India', package_type: 'elite', profile_data: { goal: 'Lose 8 kg before April and run 5 km without stopping' } },
    { id: 'waiting-2', role: 'client', coach_id: null, full_name: 'Farhan Qadri', email: 'farhan.qadri@example.invalid', created_at: '2026-12-15T09:00:00Z' },
    { id: 'waiting-3', role: 'client', coach_id: null, full_name: 'Lakshminarayanan Venkatasubramanian', email: 'lakshminarayanan.venkatasubramanian@example.invalid', created_at: '2026-12-18T09:00:00Z', country: 'United Arab Emirates', profile_data: { goal: 'Build strength' } },
  ];
};

/** Three people who were in the program before, and those who wait for a coach. */
const completedClients = (tables: Record<string, Row[]>) => {
  waitingClients(tables);
  tables.users = [...tables.users, ...FINISHED];
};

/** Later tasks add routes here. */
export const ROUTES: Route[] = [
  { name: '00-login', path: '/login', role: null, waitFor: /sign in/i },
  // The client app has moved: a client who signs in here sees this page (the shots build sets VITE_CLIENT_APP_URL).
  { name: '20-client-app-moved', path: '/', role: 'client', waitFor: /Dawnage/ },
  { name: '01-coach-clients', path: '/coach/clients', role: 'coach', waitFor: 'Vikram Shah' },
  // Clients: the design's roster with three clients still to claim, a coach with none, an empty view, and the note and menu open.
  { name: '33-coach-clients-design', path: '/coach/clients', role: 'coach', waitFor: 'Vikram Shah', data: clientsRoster },
  {
    name: '34-coach-clients-empty', path: '/coach/clients', role: 'coach', waitFor: 'No clients yet',
    data: (tables) => { tables.users = tables.users.filter((u) => u.role !== 'client'); },
  },
  {
    name: '35-coach-clients-empty-view', path: '/coach/clients?view=watch', role: 'coach', waitFor: 'No clients in “Watch” right now.',
    data: (tables) => { designRoster(tables); tables.users = tables.users.filter((u) => u.role !== 'client' || u.id === designClient('Priya').id); },
  },
  {
    name: '36-coach-clients-note', path: '/coach/clients', role: 'coach', waitFor: 'Vikram Shah', data: clientsRoster,
    before: async (page) => { await page.getByRole('button', { name: 'Note about Vikram Shah' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); },
  },
  {
    name: '37-coach-clients-menu', path: '/coach/clients', role: 'coach', waitFor: 'Vikram Shah', data: clientsRoster,
    before: async (page) => { await page.getByRole('button', { name: 'Actions for Vikram Shah' }).click(); await expect(page.getByRole('menu')).toBeVisible(); },
  },
  // Today: the design's roster, the harness's own, a coach with no clients, and one whom nobody needs.
  { name: '29-coach-today-design', path: '/coach/today', role: 'coach', waitFor: 'Show 1 more', data: designRoster },
  { name: '30-coach-today', path: '/coach/today', role: 'coach', waitFor: /Show \d+ more/ },
  // Mark reviewed on Today: one that failed, with its message, and one that worked.
  {
    name: '41-coach-today-mark-failed', path: '/coach/today', role: 'coach', waitFor: 'Show 1 more', data: designRoster,
    before: async (page) => {
      await page.route('**/rest/v1/rpc/mark_weekly_reviewed', (route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.abort('failed')));
      await page.getByRole('article', { name: 'Karan Malhotra' }).getByRole('button', { name: 'Mark reviewed' }).click();
      await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    },
  },
  {
    name: '42-coach-today-marked', path: '/coach/today', role: 'coach', waitFor: 'Show 1 more', data: designRoster, writes: ['rpc/mark_weekly_reviewed'],
    before: async (page) => {
      const rahul = page.getByRole('article', { name: 'Rahul Iyer' });
      await rahul.getByRole('button', { name: 'Mark reviewed' }).click();
      await expect(rahul).not.toContainText('Weekly check-in to review');
      await expect(rahul.getByRole('button', { name: 'Mark reviewed' })).toHaveCount(0);
      await expect(rahul).toContainText('Missed sessions: 2 (travel)');   // they stay for this
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    },
  },
  {
    name: '31-coach-today-empty', path: '/coach/today', role: 'coach', waitFor: 'No clients yet',
    data: (tables) => { tables.users = tables.users.filter((u) => u.role !== 'client'); tables.notifications = []; },
  },
  {
    name: '32-coach-today-on-track', path: '/coach/today', role: 'coach', waitFor: 'Everyone\'s on track. Nice work.',
    data: (tables) => { designRoster(tables); tables.users = tables.users.filter((u) => u.role !== 'client' || u.id === designClient('Priya').id); },
  },
  // The two lists of who isn't coached now, and the page of a client of each stage.
  { name: '76-coach-clients-not-started', path: '/coach/clients?view=not_started', role: 'coach', waitFor: 'Ishaan Bhat', data: withNotCurrent },
  { name: '77-coach-clients-finished', path: '/coach/clients?view=finished', role: 'coach', waitFor: 'Dhruv Pillai', data: withNotCurrent },
  { name: '78-coach-clients-of-all', path: '/coach/clients', role: 'coach', waitFor: '8 active of 11', data: withNotCurrent },
  { name: '79-client-current', path: `/clients/${designClient('Vikram').id}/overview`, role: 'coach', waitFor: 'Needs attention', data: withNotCurrent, settleMs: 1800 },
  { name: '80-client-not-started', path: `/clients/${ISHAAN.id}/overview`, role: 'coach', waitFor: 'Not started', data: withNotCurrent, settleMs: 1800 },
  { name: '81-client-finished', path: `/clients/${DHRUV.id}/overview`, role: 'coach', waitFor: 'Finished', data: withNotCurrent, settleMs: 1800 },
  // Clients who never started or finished long ago are left out of Today, and it says how many: beside current ones, and alone.
  { name: '74-coach-today-left-out', path: '/coach/today', role: 'coach', waitFor: '2 clients haven\'t started yet', data: withNotCurrent },
  {
    name: '75-coach-today-nobody-current', path: '/coach/today', role: 'coach', waitFor: 'No active clients right now.',
    data: (tables) => { designRoster(tables); tables.users = tables.users.filter((u) => u.role !== 'client'); addNotCurrent(tables); tables.notifications = []; },
  },
  { name: '02-coach-templates', path: '/coach/templates', role: 'coach', waitFor: /templates/i },
  {
    name: '50-workout-template-open', path: '/coach/templates', role: 'coach', waitFor: /templates/i,
    before: async (page) => { await page.getByRole('button', { name: /^Riya full body/ }).first().click(); await expect(page.getByTestId('template-day-1')).toContainText('Full body A'); },
  },
  { name: '03-dashboard', path: '/', role: 'coach', viewedUserId: ASHA_ID, waitFor: 'Latest weekly check-in', settleMs: 1800 },   // redirects to the client Overview
  { name: '04-check-ins', path: '/check-ins', role: 'coach', viewedUserId: ASHA_ID, waitFor: /check-in/i },
  { name: '05-measurements', path: '/measurements', role: 'coach', viewedUserId: ASHA_ID, waitFor: /measurement/i, settleMs: 1800 },
  { name: '06-media', path: '/media', role: 'coach', viewedUserId: ASHA_ID, waitFor: /photo/i },
  {
    name: '07-plans-meal', path: '/plans', role: 'coach', viewedUserId: ASHA_ID, waitFor: 'Week 9 of 26',
    before: async (page) => {
      // /plans now redirects to the client's Training tab; the Nutrition link is the way to the meal plan.
      await page.getByRole('tab', { name: 'Nutrition' }).click();
      await expect(page.getByText(/Egg Whites \(6 pcs\)/).first()).toBeVisible(); },
  },
  { name: '08-weekly-feedback', path: '/weekly-feedback', role: 'coach', viewedUserId: ASHA_ID, waitFor: /Weekly|feedback/i },
  { name: '09-workout-logs', path: '/workout-logs', role: 'coach', viewedUserId: ASHA_ID, waitFor: /Full body/ },
  { name: '10-profile', path: '/profile', role: 'coach', viewedUserId: ASHA_ID, waitFor: /Asha Rao/ },
  { name: '11-admin-dashboard', path: '/admin/dashboard', role: 'admin', waitFor: 'Riya Menon', settleMs: 1800 },
  { name: '12-admin-coaches', path: '/admin/coaches', role: 'admin', waitFor: 'Riya Menon' },
  {
    name: '51-admin-coach-requests', path: '/admin/coaches', role: 'admin', waitFor: 'Waiting for approval',
    data: (tables) => {
      tables.users = [...tables.users, ...['Nisha Pillai', 'Farhan Qadri'].map((full_name, n): Row => ({
        id: `asks-${n}`, role: 'client', coach_id: null, full_name, email: `request.${n + 1}@example.invalid`, profile_data: { requested_role: 'coach' },
      }))];
    },
  },
  { name: '13-admin-clients', path: '/admin/clients', role: 'admin', waitFor: 'Vikram Shah' },
  {
    name: '52-admin-clients-unassigned', path: '/admin/clients', role: 'admin', waitFor: 'Waiting for a coach (2)',
    data: (tables) => {
      tables.users = [...tables.users, ...['Nisha Pillai', 'Farhan Qadri'].map((full_name, n): Row => ({
        id: `waiting-${n}`, role: 'client', coach_id: null, full_name, email: `waiting.${n + 1}@example.invalid`, package_type: null,
      })), ...FINISHED];
      tables.daily_check_ins = tables.daily_check_ins.filter((c) => c.user_id !== ASHA_ID);
    },
  },
  { name: '14-admin-business', path: '/admin/business', role: 'admin', waitFor: 'Zoya Ansari' },
  {
    name: '53-admin-payments', path: '/admin/business', role: 'admin', waitFor: 'Zoya Ansari',
    before: async (page) => { await page.getByRole('tab', { name: 'Payments' }).click(); await expect(page.getByRole('main')).toContainText('asha.rao@'); },
  },
  {
    name: '54-admin-commissions', path: '/admin/business', role: 'admin', waitFor: 'Zoya Ansari',
    before: async (page) => { await page.getByRole('tab', { name: 'Commissions' }).click(); await expect(page.getByRole('main')).toContainText('All deals'); },
  },
  { name: '15-admin-payouts', path: '/admin/payouts', role: 'admin', waitFor: 'Riya Menon' },
  { name: '56-admin-problems', path: '/admin/problems', role: 'admin', waitFor: 'Riya Menon and 1 other' },
  {
    name: '55-admin-payout-dialog', path: '/admin/payouts', role: 'admin', waitFor: 'Riya Menon',
    before: async (page) => { await page.getByRole('button', { name: 'Mark as paid: Riya Menon' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); },
  },
  { name: '17-client-overview', path: `/clients/${ASHA_ID}/overview`, role: 'coach', waitFor: 'Week 9 of 26', data: overviewDesign, settleMs: 1800 },
  { name: '38-client-feedback', path: `/clients/${ASHA_ID}/feedback`, role: 'coach', waitFor: 'weekly check-ins', data: overviewDesign },
  { name: '39-client-overview-nothing', path: `/clients/${ASHA_ID}/overview`, role: 'coach', waitFor: 'No weights yet', data: nothingYet },
  {
    name: '40-client-overview-reviewed', path: `/clients/${ASHA_ID}/overview`, role: 'coach', waitFor: 'Reviewed', settleMs: 1800,
    data: (tables) => { overviewDesign(tables); allReviewed(tables); },
  },
  // A plan written before the builder: its text and 1,564 kcal must show exactly as saved.
  { name: '18-client-nutrition', path: `/clients/${ASHA_ID}/nutrition`, role: 'coach', waitFor: '1,564' },
  // The plan on the design canvas, saved as items.
  { name: '21-client-nutrition-items', path: `/clients/${PRIYA_ID}/nutrition`, role: 'coach', waitFor: '124 kcal under' },
  // No plan yet: what the client sees in the app now, and the ways to start one.
  { name: '22-client-nutrition-start', path: `/clients/${SANA_ID}/nutrition`, role: 'coach', waitFor: 'Sana currently sees the shared 1,600 kcal Vegetarian template in the app.' },
  {
    name: '23-client-nutrition-convert', path: `/clients/${ASHA_ID}/nutrition`, role: 'coach', waitFor: '1,564',
    before: async (page) => {
      // One part confirmed, one skipped, one to confirm, and one with no food of that name.
      await page.getByRole('button', { name: 'Convert breakfast to items' }).click();
      const part = (text: string) => page.getByRole('dialog').getByRole('listitem', { name: text });
      await part('Wheat Bread (2 pcs)').getByRole('button', { name: 'Confirm' }).click();
      await part('Whole Eggs (1 pcs)').getByRole('button', { name: 'Skip' }).click();
      await expect(page.getByText('2 parts are still to confirm or skip.')).toBeVisible();
      await part('Egg Whites (6 pcs)').getByRole('button', { name: 'Confirm' }).focus();
    },
  },
  {
    name: '24-template-library', path: '/coach/templates', role: 'coach', waitFor: /templates/i, data: addItemTemplate,
    before: async (page) => { await openMealTemplates(page); await expect(page.getByText('4 templates')).toBeVisible(); },
  },
  {
    name: '25-template-library-shared', path: '/coach/templates', role: 'coach', waitFor: /templates/i,
    before: async (page) => { await openMealTemplates(page); await page.getByRole('tab', { name: 'Shared' }).click(); await expect(page.getByText('18 templates')).toBeVisible(); },
  },
  { name: '26-template-builder', path: '/coach/templates', role: 'coach', waitFor: /templates/i, data: addItemTemplate, before: openItemTemplate },
  {
    // Who loses what, before anything is sent, in all three groups: allergies (in the client's words, one long and one that no food matches), another
    // diet type, no allergy answer, and one who said no.
    name: '27-template-assign', path: '/coach/templates', role: 'coach', waitFor: /templates/i,
    data: (tables) => {
      addItemTemplate(tables);
      const wrote: [string, string][] = [
        [ASHA_ID, 'Lactose intolerant since childhood, my stomach gets upset within an hour of having it. Also peanuts, but only when they are roasted, and dust in the summer months.'],
        [clientId(1), 'Dust and penicillin'], [clientId(6), 'No known allergies'],
      ];
      const others = tables.onboarding_questionnaire.filter((r) => !wrote.some(([id]) => id === r.user_id));
      tables.onboarding_questionnaire = [...others, ...wrote.map(([user_id, q64], n) => ({ id: `wrote-${n}`, user_id, created_at: '2026-12-01T10:00:00', answers: JSON.stringify({ q64 }) }))];
    },
    before: async (page) => {
      await openItemTemplate(page);
      await page.getByRole('button', { name: 'Assign to clients' }).click();
      const dialog = page.getByRole('dialog');
      for (const name of ['Asha Rao', 'Vikram Shah', 'Sana Qureshi', 'Priya Nair', 'Neha Kapoor']) await dialog.getByRole('checkbox', { name }).click();
      await dialog.getByRole('button', { name: 'Check 5 clients' }).click();
      await expect(dialog.getByRole('button', { name: 'Assign to 5 clients' })).toBeEnabled();
    },
  },
  {
    // Changes kept on this device, a plan published after they were started, and another coach's changes.
    name: '28-client-nutrition-newer', path: `/clients/${PRIYA_ID}/nutrition`, role: 'coach', waitFor: '124 kcal under',
    before: async (page) => {
      const plan = structuredClone(ITEM_PLAN);
      plan.meals[2].items[0].quantity = 80;
      const kept = JSON.stringify({ plan, from: '2026-12-01T06:30:00', at: '2026-12-11T06:30:00Z' });
      await page.evaluate(([keys, value]) => { for (const key of keys) localStorage.setItem(key, value); }, [[draftKey(PRIYA_ID), draftKey(PRIYA_ID, ADMIN_ID)], kept] as const);
      await page.reload();
      await expect(page.getByRole('button', { name: 'Keep my changes' })).toBeEnabled();
    },
  },
  { name: '19-client-check-ins', path: `/clients/${ASHA_ID}/check-ins`, role: 'coach', waitFor: 'Check-in trends' },
  {
    name: '43-client-check-ins-empty', path: `/clients/${ASHA_ID}/check-ins`, role: 'coach', waitFor: 'No check-ins yet',
    data: (tables) => { tables.daily_check_ins = tables.daily_check_ins.filter((r) => r.user_id !== ASHA_ID); },
  },
  { name: '44-client-progress', path: `/clients/${ASHA_ID}/progress`, role: 'coach', waitFor: 'Progress photos', settleMs: 1800 },
  {
    name: '45-client-progress-compare', path: `/clients/${ASHA_ID}/progress`, role: 'coach', waitFor: 'Progress photos', settleMs: 1800,
    before: async (page) => {
      await page.getByRole('button', { name: 'Compare' }).click();
      await expect(page.getByRole('dialog').getByRole('img', { name: /^Front photo/ })).toHaveCount(2);
    },
  },
  {
    name: '46-client-training', path: `/clients/${ASHA_ID}/training`, role: 'coach', waitFor: 'Workouts logged',
    before: async (page) => {
      await page.getByRole('button', { name: /^Day 1/ }).click();
      await page.getByRole('button', { name: /^View details of Full body A/ }).first().click();
      await expect(page.getByRole('table').first()).toBeVisible();
    },
  },
  {
    name: '47-client-training-edit', path: `/clients/${ASHA_ID}/training`, role: 'coach', waitFor: 'Workouts logged',
    before: async (page) => {
      await page.getByTestId('button-edit-plan').click();
      await page.getByRole('button', { name: /^Day 1/ }).click();
    },
  },
  {
    name: '67-client-training-template', path: `/clients/${ASHA_ID}/training`, role: 'coach', waitFor: 'From your template',
    // She follows a choice she has no days of her own for, and the coach has two templates for it.
    data: (tables) => {
      tables.users = tables.users.map((u) => (u.id === ASHA_ID ? { ...u, active_workout_plan: JSON.stringify({ level: 'Intermediate', workoutType: 'GYM_WORKOUT', subCategory: '', daysPerWeek: 4 }) } : u));
      tables.workout_templates = [...tables.workout_templates, ...tables.workout_templates.filter((r) => r.template_name === 'Riya upper lower')
        .map((r) => ({ ...r, id: `older-${r.day_number}`, template_name: 'Riya older split', created_at: '2026-09-01T09:00:00+00:00' }))];
    },
  },
  // Running: the plan with the current week open, a week with a reply beside it, and a client without a plan.
  { name: '82-client-running', path: `/clients/${ASHA_ID}/training?view=running`, role: 'coach', waitFor: 'Pain reported' },
  { name: '83-client-running-reply', path: `/clients/${ASHA_ID}/training?view=running&run=${RUN_LOGS[0].run_id}`, role: 'coach', waitFor: 'Your reply' },
  { name: '84-client-running-none', path: `/clients/${PRIYA_ID}/training?view=running`, role: 'coach', waitFor: 'No running plan yet' },
  // Making one: the first step, the weeks with what is missing, and a plan with logged runs being changed.
  {
    name: '85-running-editor-start', path: `/clients/${PRIYA_ID}/training?view=running`, role: 'coach', waitFor: 'No running plan yet',
    before: async (page) => { await page.getByRole('button', { name: 'Create running plan' }).click(); await page.getByRole('button', { name: 'Tuesday' }).click(); await page.getByRole('button', { name: 'Thursday' }).click(); },
  },
  {
    name: '86-running-editor-missing', path: `/clients/${PRIYA_ID}/training?view=running`, role: 'coach', waitFor: 'No running plan yet',
    before: async (page) => {
      await page.getByRole('button', { name: 'Create running plan' }).click();
      await page.getByLabel('Number of weeks').fill('2');
      await page.getByRole('button', { name: 'Tuesday' }).click();
      await page.getByRole('button', { name: 'Set up weeks' }).click();
      await page.getByLabel('Type').fill('Zone 2');
      await page.getByRole('button', { name: 'Publish' }).click();
      await expect(page.getByText('Say how long or how far').first()).toBeVisible();
    },
  },
  {
    name: '87-running-editor-change', path: `/clients/${ASHA_ID}/training?view=running`, role: 'coach', waitFor: 'Pain reported',
    before: async (page) => { await page.getByRole('button', { name: 'Change plan' }).click(); await expect(page.getByRole('heading', { name: 'Change running plan' })).toBeFocused(); },
  },
  {
    name: '48-client-assessment', path: `/clients/${ASHA_ID}/profile`, role: 'coach', waitFor: /Asha Rao/,
    before: async (page) => { await page.getByRole('tab', { name: 'Assessment', exact: true }).click(); await expect(page.getByRole('button', { name: /^About you/ })).toBeVisible(); },
  },
  {
    name: '49-client-profile-edit', path: `/clients/${ASHA_ID}/profile`, role: 'coach', waitFor: /Asha Rao/,
    before: async (page) => { await page.getByTestId('button-edit-profile').click(); await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible(); },
  },
  // A coach's profile: with everything, about half, and nothing yet.
  { name: '88-coach-profile-full', path: '/coach/profile', role: 'coach', waitFor: 'Add an achievement', before: (page) => expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible() },
  { name: '91-coach-profile-preview', path: '/coach/profile', role: 'coach', waitFor: 'Add an achievement', before: async (page) => { const show = page.getByRole('main').getByRole('button', { name: 'What your clients see' }); if (await show.isVisible()) await show.click(); await expect(page.getByTestId('phone').locator('visible=true').locator('img')).toHaveCount(2); } },
  { name: '89-coach-profile-half', path: `/admin/coaches/${OTHER_COACH_IDS[0]}/profile`, role: 'admin', waitFor: 'Add an achievement' },
  { name: '90-coach-profile-none', path: '/coach/profile', role: 'coach', waitFor: 'Add an achievement', data: (tables) => { tables.coach_profiles = []; tables.coach_certificates = []; } },
  { name: '92-coach-certificate-check', path: `/admin/coaches/${COACH_ID}/profile`, role: 'admin', waitFor: 'Certifications', before: async (page) => { await page.getByRole('main').getByRole('button', { name: /^First aid and CPR/ }).first().click(); await expect(page.getByRole('img', { name: 'First aid and CPR, certificate' })).toBeVisible(); } },
  { name: '94-client-meals-week', path: `/clients/${ASHA_ID}/nutrition?day=2026-12-16`, role: 'coach', waitFor: 'Nothing logged', data: mealsLogged, before: mealPhotosThere },
  { name: '95-client-meals-day', path: `/clients/${ASHA_ID}/nutrition?day=2026-12-15`, role: 'coach', waitFor: 'Masala dosa', data: mealsLogged, before: mealPhotosThere },
  // Somebody who has never logged a meal, and a week that can't be read: the plan stands below either.
  { name: '96-client-meals-never', path: `/clients/${PRIYA_ID}/nutrition`, role: 'coach', waitFor: 'Priya hasn’t logged a meal yet.', before: planThere },
  {
    name: '97-client-meals-unread', path: `/clients/${PRIYA_ID}/nutrition`, role: 'coach', waitFor: 'Couldn\'t load Priya\'s meals', before: planThere,
    arrange: (page) => page.route('**/rest/v1/meal_logs*', (request) => request.abort('failed')),
  },
  { name: '56-foods-coach', path: '/foods', role: 'coach', waitFor: 'Besan chilla', data: addFoods },
  { name: '57-foods-admin', path: '/foods', role: 'admin', waitFor: 'Paneer tikka', data: addFoods },
  {
    name: '58-food-edit', path: '/foods', role: 'admin', waitFor: 'Soaked poha', data: addFoods,
    before: async (page) => { await page.getByRole('button', { name: 'Edit Soaked poha' }).click(); await expect(page.getByRole('dialog').getByRole('group', { name: 'Unit 1' })).toBeVisible(); },
  },
  { name: '16-admin-viewing-coach', path: '/coach/clients', role: 'admin', viewedCoachId: COACH_ID, waitFor: 'Viewing as Riya Menon' },
  // Getting in: both steps of creating an account, a forgotten password, the link from that email, and the small pages.
  { name: '59-login-signup', path: '/login', role: null, waitFor: /sign in/i, before: async (page) => { await page.getByRole('button', { name: /Create an account/ }).click(); await expect(page.getByLabel('Full name')).toBeVisible(); } },
  { name: '60-login-signup-password', path: '/login', role: null, waitFor: /sign in/i, before: signUpSecondStep },
  { name: '61-login-forgot', path: '/login', role: null, waitFor: /sign in/i, before: async (page) => { await page.getByRole('button', { name: /Forgot/ }).click(); await expect(page.getByRole('button', { name: /Send reset link/i })).toBeVisible(); } },
  { name: '62-reset-password', path: recoveryPath('coach'), role: null, waitFor: 'Set new password' },
  { name: '63-privacy', path: '/privacy', role: null, waitFor: 'Privacy policy' },
  { name: '64-not-found', path: '/does-not-exist', role: null, waitFor: 'Page not found' },
  { name: '65-coach-claim', path: '/coach/claim', role: 'coach', waitFor: 'Farhan Qadri', data: waitingClients },
  { name: '68-coach-completed', path: '/coach/completed', role: 'coach', waitFor: 'Imran Sheikh', data: completedClients },
  { name: '69-coach-completed-empty', path: '/coach/completed', role: 'coach', waitFor: 'Nobody has finished a program yet.' },
  {
    name: '70-coach-completed-no-match', path: '/coach/completed', role: 'coach', waitFor: 'Imran Sheikh', data: completedClients,
    before: async (page) => { await page.getByRole('searchbox').fill('zz'); await expect(page.getByText('No completed client matches “zz”.')).toBeVisible(); },
  },
  {
    name: '72-coach-completed-start-again', path: '/coach/completed', role: 'coach', waitFor: 'Imran Sheikh', data: completedClients,
    before: async (page) => { await page.getByRole('button', { name: 'Start again: Imran Sheikh' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); },
  },
  {
    name: '73-coach-completed-go-on', path: '/coach/completed', role: 'coach', waitFor: 'Kavya Nambiar', data: completedClients,
    before: async (page) => { await page.getByRole('button', { name: 'Start again: Kavya Nambiar' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); },
  },
  { name: '71-coach-clients-completed', path: '/coach/clients', role: 'coach', waitFor: 'Vikram Shah', data: completedClients },
  {
    name: '66-package-dialog', path: '/coach/claim', role: 'coach', waitFor: 'Farhan Qadri', data: waitingClients,
    before: async (page) => { await page.getByRole('button', { name: /^Claim / }).first().click(); await expect(page.getByRole('dialog')).toBeVisible(); },
  },
];

const OUT = 'test-results/dash-shots';

/** Grow the viewport to the page's longest scroll area so a "full page" shot includes inner scroll panes. */
async function fitToContent(page: Page, width: number, minHeight: number) {
  const extra = await page.evaluate(() => {
    let most = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
      const overflow = getComputedStyle(el).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight) most = Math.max(most, el.scrollHeight - el.clientHeight);
    }
    return most;
  });
  if (extra > 0) {
    await page.setViewportSize({ width, height: Math.min(minHeight + extra, 6000) });
    await page.waitForTimeout(250);
  }
}

mkdirSync(OUT, { recursive: true });

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    for (const route of ROUTES) {
      test(`${route.name} ${viewport.name} ${theme}`, async ({ page }) => {
        const errors = await pageErrors(page);

        await page.clock.setFixedTime(NOW);
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const fake = await fakeSupabase(page, route.role ?? 'coach');
        route.data?.(fake.tables);
        await route.arrange?.(page);

        const session = route.role ? authSession(route.role) : null;
        await page.addInitScript(({ session, viewedUserId, viewedCoachId, theme }) => {
          if (session) localStorage.setItem('sb-preview-auth-token', JSON.stringify(session));
          localStorage.setItem('dawnage-dash-theme', theme);
          if (viewedUserId) sessionStorage.setItem('dawnage_viewed_user_id', viewedUserId);
          if (viewedCoachId) sessionStorage.setItem('dawnage_viewed_coach_id', viewedCoachId);
        }, { session, viewedUserId: route.viewedUserId, viewedCoachId: route.viewedCoachId, theme });

        await page.goto(route.path);
        await expect(page.locator('body')).toContainText(route.waitFor);
        await expect(page.locator('.animate-spin')).toHaveCount(0);
        if (route.before) await route.before(page);
        await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
        await page.waitForTimeout(route.settleMs ?? 500);
        // In the shell only <main> scrolls: nothing in it may stretch the document past the window.
        if (route.role === 'coach' || route.role === 'admin') {
          expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), 'the page scrolls past its end').toBeLessThanOrEqual(1);
        }
        await fitToContent(page, viewport.width, viewport.height);

        await page.screenshot({ path: join(OUT, `${route.name}-${viewport.name}-${theme}.png`), fullPage: true });

        expect(errors, 'page errors').toEqual([]);
        expect(fake.writes.map((w) => w.table), 'the harness writes only what the route says').toEqual(route.writes ?? []);
      });
    }
  }
}
