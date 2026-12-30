import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Request, Route } from '@playwright/test';

import { mealAnswer, noMeals, serverTime, type MealRows } from './fake-meals';

/**
 * A fictional Supabase for the web smoke test, from the redesign fixtures (src/testing/redesignFixtures.json).
 * The smoke export is built with EXPO_PUBLIC_SUPABASE_URL=https://preview.invalid; every request to that
 * host is answered here, and anything else off the page's own origin fails the test.
 */
export const FAKE_SUPABASE = 'https://preview.invalid';
const fixtures = JSON.parse(readFileSync(join(__dirname, '../../src/testing/redesignFixtures.json'), 'utf8'));

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
export const user = {
  id: fixtures.userId, aud: 'authenticated', role: 'authenticated', email: 'alex@example.invalid', email_confirmed_at: '2026-09-01T00:00:00Z',
  app_metadata: { provider: 'email', providers: ['email'], role: 'client' }, user_metadata: { role: 'client', full_name: 'Alex Morgan' },
  created_at: '2026-09-01T00:00:00Z', identities: [],
};
const session = {
  access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, exp: 2208988800, role: 'authenticated' })}.fictional`,
  token_type: 'bearer', expires_in: 3600, expires_at: 2208988800, refresh_token: 'fictional-refresh-token', user,
};

type Row = Record<string, unknown>;
/** A client's running plan; the runs change as the app saves them. */
export type RunningRows = { running_plans: Row[]; run_logs: Row[]; run_replies: Row[] };
/** The client's coach. Without a word about them: the fixture coach, with a name and nothing else. `name: null` is a client without a coach. */
export type CoachState = {
  name?: string | null; profile?: object | null; certificates?: object[];
  /** false: the pictures can't be had. */
  pictures?: boolean;
};

/** A stand-in for a coach's picture: drawn here, so no photo and no certificate of anyone is in this repository. */
function drawnPicture(path: string): string {
  if (path.includes('/certificate-')) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#f5ecd9"/><rect x="34" y="34" width="732" height="532" fill="none" stroke="#a4844c" stroke-width="7"/><text x="400" y="200" text-anchor="middle" font-family="serif" font-size="46" fill="#40351f">Certificate</text><path d="M210 290h380M250 340h300" stroke="#40351f" stroke-width="6"/><circle cx="400" cy="460" r="46" fill="#a4844c"/></svg>';
  }
  const [width, height] = path.includes('/small-') ? [160, 160] : [960, 1200];
  const face = path.includes('/small-') ? 'translate(-74 -50) scale(.32)' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#c3b49f"/><g transform="${face}"><path d="M150 1200c14-330 140-470 330-470s316 140 330 470z" fill="#4c5a50"/><circle cx="480" cy="432" r="170" fill="#c08f6e"/><path d="M300 420c0-150 70-220 180-220s180 70 180 220c-50-60-110-90-180-90s-130 30-180 90z" fill="#3a2b24"/></g></svg>`;
}

function rowsFor(table: string, running: RunningRows, coach: CoachState, [plan]: Row[], checkIns: Row[]): Row[] {
  switch (table) {
    case 'coach_profiles': return coach.profile ? [coach.profile as Row] : [];
    case 'coach_certificates': return (coach.certificates ?? []) as Row[];
    case 'running_plans': case 'run_logs': case 'run_replies': return running[table];
    // The profile says which plan is theirs, as the coach's dashboard writes it there.
    case 'users': return [{ ...fixtures.profile, onboarding_step: 3, active_meal_plan: plan ? JSON.stringify({ calories: plan.calories_target, dietType: plan.diet_type }) : null }];
    case 'daily_check_ins': return checkIns;
    case 'body_measurements': return fixtures.measurements;
    case 'workout_logs': return fixtures.workoutLogs;
    case 'workout_plans': return fixtures.planDays.map((day: { exercises: unknown }) => ({ ...day, user_id: fixtures.userId, level: 'Intermediate', workout_type: 'Gym', sub_category: null, days_per_week: 3, exercises: JSON.stringify(day.exercises) }));
    case 'onboarding_questionnaire': return [fixtures.assessment];
    default: return [];
  }
}

function restResponse(request: Request, url: URL, running: RunningRows, coach: CoachState, mealPlan: Row[], checkIns: Row[]): unknown {
  if (url.pathname.endsWith('/rpc/get_my_coach')) return coach.name === null ? [] : [{ ...fixtures.coach, full_name: coach.name ?? fixtures.coach.full_name }];
  let rows = rowsFor(url.pathname.split('/').at(-1) ?? '', running, coach, mealPlan, checkIns);
  for (const [key, expression] of url.searchParams) {
    if (!['id', 'user_id', 'client_id', 'coach_id', 'plan_id', 'run_id', 'date', 'day_number'].includes(key)) continue;
    const split = expression.indexOf('.');
    const [op, value] = [expression.slice(0, split), expression.slice(split + 1)];
    if (op === 'eq') rows = rows.filter((row) => String(row[key]) === value);
    if (op === 'lt') rows = rows.filter((row) => String(row[key]) < value);
    if (op === 'lte') rows = rows.filter((row) => String(row[key]) <= value);
    if (op === 'gte') rows = rows.filter((row) => String(row[key]) >= value);
  }
  if (url.searchParams.get('order')?.includes('desc')) rows = [...rows].reverse();
  if (url.searchParams.has('limit')) rows = rows.slice(0, Number(url.searchParams.get('limit')));
  if (request.method() !== 'GET' && request.postData()) rows = [{ id: rows[0]?.id ?? 'fictional-saved-row', ...JSON.parse(request.postData()!) }];
  return (request.headers().accept ?? '').includes('vnd.pgrst.object') ? rows[0] ?? null : rows;
}

/** Saves a run as the database does: one log for each planned run, or the answer that there is one already. */
function saveRun(request: Request, url: URL, logs: Row[]): { status: number; body: unknown } {
  const sent = JSON.parse(request.postData() ?? '{}') as Row;
  const now = new Date().toISOString();
  if (request.method() === 'POST') {
    if (logs.some((log) => log.plan_id === sent.plan_id && log.run_id === sent.run_id)) return { status: 409, body: { code: '23505', message: 'duplicate key value', details: null, hint: null } };
    logs.push({ ...sent, created_at: now, updated_at: now });
    return { status: 201, body: logs.at(-1) };
  }
  const log = logs.find((each) => ['plan_id', 'run_id'].every((key) => url.searchParams.get(key) === `eq.${String(each[key])}`));
  if (log) Object.assign(log, sent, { updated_at: now });
  return { status: 200, body: log ?? null };
}

/**
 * Saves a check-in as the database does: one for each day. Nothing there keeps `updated_at`. A new check-in has the server's time by itself; a
 * change has it only when the app sends 'now', which the database reads as its own time, and else the row keeps the time it had.
 */
function saveCheckIn(request: Request, url: URL, checkIns: Row[], time: () => string): { status: number; body: unknown } {
  const now = time();
  const sent = Object.fromEntries(Object.entries(JSON.parse(request.postData() ?? '{}') as Row).map(([key, value]) => [key, /^(?:created|updated)_at$/.test(key) && value === 'now' ? now : value]));
  const one = (request.headers().accept ?? '').includes('vnd.pgrst.object');
  if (request.method() === 'POST') {
    if (checkIns.some((row) => row.user_id === sent.user_id && row.date === sent.date)) return { status: 409, body: { code: '23505', message: 'duplicate key value', details: null, hint: null } };
    const row = { id: `fictional-checkin-${checkIns.length + 1}`, created_at: now, updated_at: now, ...sent };
    checkIns.push(row);
    return { status: 201, body: one ? row : [row] };
  }
  const changed = checkIns.filter((row) => ['id', 'user_id'].every((key) => url.searchParams.get(key) === `eq.${String(row[key])}`));
  changed.forEach((row) => Object.assign(row, sent));
  return { status: 200, body: one ? changed[0] ?? null : changed };
}

/**
 * Signed out until the sign-in form posts a password; then the fixture client "Alex", with a running plan and meals if they are given.
 * Returns the writes the app made, the running rows, the meals and the check-ins as they are now, their coach, and `offline`: a request that is answered
 * here doesn't notice that the browser is offline.
 */
export async function fakeSupabase(page: Page, running: RunningRows = { running_plans: [], run_logs: [], run_replies: [] }, coach: CoachState = {}, given: Partial<MealRows> = {}): Promise<{ writes: { table: string; method: string }[]; running: RunningRows; coach: CoachState; meals: MealRows; checkIns: Row[]; offline: boolean }> {
  let signedIn = false;
  const writes: { table: string; method: string }[] = [];
  const meals = { ...noMeals(), ...given };
  const checkIns: Row[] = fixtures.checkIns.map((row: Row) => ({ ...row }));
  const state = { writes, running, coach, meals, checkIns, offline: false };
  const reply = (route: Route, status: number, body: unknown, range?: string) => route.fulfill({
    status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body),
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'content-range': range ?? '0-9/10', ...(range ? { 'access-control-expose-headers': 'content-range' } : {}) },
  });
  // Nothing may leave the machine: any request that isn't to the local server or the fake host is refused.
  await page.route((url) => !['127.0.0.1', 'localhost', 'preview.invalid'].includes(url.hostname) && url.protocol.startsWith('http'), (route) => route.abort('blockedbyclient'));
  await page.route(`${FAKE_SUPABASE}/**`, async (route) => {
    if (state.offline) return route.abort('internetdisconnected');
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return reply(route, 200, undefined);
    if (url.pathname.startsWith('/auth/v1/')) {
      if (url.pathname.endsWith('/token') && url.searchParams.get('grant_type') === 'password') { signedIn = true; return reply(route, 200, session); }
      if (url.pathname.endsWith('/logout')) { signedIn = false; return reply(route, 204, undefined); }
      if (!signedIn) return reply(route, 401, { code: 401, error_code: 'no_authorization', msg: 'No session' });
      return reply(route, 200, url.pathname.endsWith('/user') ? user : session);
    }
    if (url.pathname === '/storage/v1/object/sign/coach_media' && request.method() === 'POST') {
      const { paths } = JSON.parse(request.postData() ?? '{}') as { paths: string[] };
      return reply(route, 200, paths.map((path) => (state.coach.pictures === false ? { path, signedURL: null, error: 'Either the object does not exist or you do not have access to it' } : { path, signedURL: `/object/sign/coach_media/${path}?token=fictional`, error: null })));
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/coach_media/') && url.searchParams.get('token')) {
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: drawnPicture(url.pathname), headers: { 'access-control-allow-origin': '*' } });
    }
    const table = url.pathname.split('/').at(-1) ?? '';
    if (url.pathname.startsWith('/rest/v1/') && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method()) && !table.startsWith('get_my_coach')) writes.push({ table, method: request.method() });
    if (table === 'run_logs' && request.method() !== 'GET') { const saved = saveRun(request, url, running.run_logs); return reply(route, saved.status, saved.body); }
    if (table === 'daily_check_ins' && request.method() !== 'GET') { const saved = saveCheckIn(request, url, checkIns, () => serverTime(meals)); return reply(route, saved.status, saved.body); }
    const meal = mealAnswer(request, url, meals, user.id);
    if (meal?.picture) return route.fulfill({ status: 200, contentType: meal.picture.type, body: meal.picture.bytes, headers: { 'access-control-allow-origin': '*' } });
    if (meal) return reply(route, meal.status, meal.body, meal.range);
    return reply(route, 200, restResponse(request, url, running, state.coach, meals.meal_plans, checkIns));
  });
  return state;
}
