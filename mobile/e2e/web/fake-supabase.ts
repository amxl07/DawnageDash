import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Request, Route } from '@playwright/test';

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

function rowsFor(table: string, running: RunningRows): Row[] {
  switch (table) {
    case 'running_plans': case 'run_logs': case 'run_replies': return running[table];
    case 'users': return [{ ...fixtures.profile, onboarding_step: 3 }];
    case 'daily_check_ins': return fixtures.checkIns;
    case 'body_measurements': return fixtures.measurements;
    case 'workout_logs': return fixtures.workoutLogs;
    case 'workout_plans': return fixtures.planDays.map((day: { exercises: unknown }) => ({ ...day, user_id: fixtures.userId, level: 'Intermediate', workout_type: 'Gym', sub_category: null, days_per_week: 3, exercises: JSON.stringify(day.exercises) }));
    case 'onboarding_questionnaire': return [fixtures.assessment];
    default: return [];
  }
}

function restResponse(request: Request, url: URL, running: RunningRows): unknown {
  if (url.pathname.endsWith('/rpc/get_my_coach')) return [fixtures.coach];
  let rows = rowsFor(url.pathname.split('/').at(-1) ?? '', running);
  for (const [key, expression] of url.searchParams) {
    if (!['id', 'user_id', 'client_id', 'plan_id', 'run_id', 'date', 'day_number'].includes(key)) continue;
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
 * Signed out until the sign-in form posts a password; then the fixture client "Alex", with a running plan if one is given.
 * Returns the writes the app made, the running rows as they are now, and `offline`: a request that is answered here doesn't
 * notice that the browser is offline.
 */
export async function fakeSupabase(page: Page, running: RunningRows = { running_plans: [], run_logs: [], run_replies: [] }): Promise<{ writes: { table: string; method: string }[]; running: RunningRows; offline: boolean }> {
  let signedIn = false;
  const writes: { table: string; method: string }[] = [];
  const state = { writes, running, offline: false };
  const reply = (route: Route, status: number, body: unknown) => route.fulfill({
    status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body),
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'content-range': '0-9/10' },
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
    const table = url.pathname.split('/').at(-1) ?? '';
    if (url.pathname.startsWith('/rest/v1/') && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method()) && !table.startsWith('get_my_coach')) writes.push({ table, method: request.method() });
    if (table === 'run_logs' && request.method() !== 'GET') { const saved = saveRun(request, url, running.run_logs); return reply(route, saved.status, saved.body); }
    return reply(route, 200, restResponse(request, url, running));
  });
  return state;
}
