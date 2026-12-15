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

function rowsFor(table: string): Record<string, unknown>[] {
  switch (table) {
    case 'users': return [{ ...fixtures.profile, onboarding_step: 3 }];
    case 'daily_check_ins': return fixtures.checkIns;
    case 'body_measurements': return fixtures.measurements;
    case 'workout_logs': return fixtures.workoutLogs;
    case 'workout_plans': return fixtures.planDays.map((day: { exercises: unknown }) => ({ ...day, user_id: fixtures.userId, level: 'Intermediate', workout_type: 'Gym', sub_category: null, days_per_week: 3, exercises: JSON.stringify(day.exercises) }));
    case 'onboarding_questionnaire': return [fixtures.assessment];
    default: return [];
  }
}

function restResponse(request: Request, url: URL): unknown {
  if (url.pathname.endsWith('/rpc/get_my_coach')) return [fixtures.coach];
  let rows = rowsFor(url.pathname.split('/').at(-1) ?? '');
  for (const [key, expression] of url.searchParams) {
    if (!['id', 'user_id', 'date', 'day_number'].includes(key)) continue;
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

/** Signed out until the sign-in form posts a password; then the fixture client "Alex". Returns the writes the app made. */
export async function fakeSupabase(page: Page): Promise<{ writes: { table: string; method: string }[] }> {
  let signedIn = false;
  const writes: { table: string; method: string }[] = [];
  const reply = (route: Route, status: number, body: unknown) => route.fulfill({
    status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body),
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'content-range': '0-9/10' },
  });
  // Nothing may leave the machine: any request that isn't to the local server or the fake host is refused.
  await page.route((url) => !['127.0.0.1', 'localhost', 'preview.invalid'].includes(url.hostname) && url.protocol.startsWith('http'), (route) => route.abort('blockedbyclient'));
  await page.route(`${FAKE_SUPABASE}/**`, async (route) => {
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
    return reply(route, 200, restResponse(request, url));
  });
  return { writes };
}
