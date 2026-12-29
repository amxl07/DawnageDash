import type { Page, Request, Route } from '@playwright/test';
import { fakeCoachProfiles, fileOf, type FakeFile } from './fake-coach-profiles';
import { NOW, TABLES, authSession, authUser, type Row } from './fixtures';
import { mealPicture } from './meal-log-data';

/**
 * A fictional Supabase for the screenshot build (built with VITE_SUPABASE_URL=https://preview.invalid).
 * Every request to that host is answered here from fixtures.ts; any other host is refused, so nothing leaves the machine.
 * Same approach as mobile/e2e/web/fake-supabase.ts, extended with the PostgREST filters the dashboard uses.
 */
export const FAKE_SUPABASE = 'https://preview.invalid';

const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
  'access-control-expose-headers': 'content-range',
};

const asNumber = (value: unknown) => (typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value)) ? Number(value) : null);

function compare(a: unknown, b: string): number {
  const [x, y] = [asNumber(a), asNumber(b)];
  if (x !== null && y !== null) return x - y;
  return String(a) < b ? -1 : String(a) > b ? 1 : 0;
}

/** A jsonb column equals the same JSON, in whatever order its keys are. */
const sameJson = (a: unknown, b: unknown): boolean => {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  const [x, y] = [Object.keys(a), Object.keys(b)];
  return Array.isArray(a) === Array.isArray(b) && x.length === y.length && x.every((key) => key in b && sameJson((a as Row)[key], (b as Row)[key]));
};

const splitList = (inner: string) => inner.split(',').map((part) => part.trim().replace(/^"(.*)"$/, '$1'));

/** One PostgREST condition such as `eq.abc`, `in.(a,b)`, `is.null`, `not.is.null`, `ilike.*x*`. */
function matches(row: Row, column: string, expression: string): boolean {
  if (expression.startsWith('not.')) return !matches(row, column, expression.slice(4));
  const dot = expression.indexOf('.');
  const op = expression.slice(0, dot);
  const operand = expression.slice(dot + 1);
  const value = row[column];
  switch (op) {
    case 'eq': return value !== null && value !== undefined && (typeof value === 'object' ? sameJson(value, JSON.parse(operand)) : String(value) === operand);
    case 'neq': return String(value) !== operand;
    case 'gt': return value != null && compare(value, operand) > 0;
    case 'gte': return value != null && compare(value, operand) >= 0;
    case 'lt': return value != null && compare(value, operand) < 0;
    case 'lte': return value != null && compare(value, operand) <= 0;
    case 'in': return splitList(operand.replace(/^\(|\)$/g, '')).includes(String(value));
    case 'is': return operand === 'null' ? value == null : operand === 'true' ? value === true : operand === 'false' ? value === false : true;
    case 'ilike': case 'like': {
      const pattern = operand.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/%/g, '.*');
      return new RegExp(`^${pattern}$`, op === 'ilike' ? 'i' : '').test(String(value ?? ''));
    }
    default: return true;
  }
}

/** `or=(coach_id.eq.X,coach_id.is.null)` */
function matchesOr(row: Row, expression: string): boolean {
  return splitList(expression.replace(/^\(|\)$/g, '')).some((condition) => {
    const dot = condition.indexOf('.');
    return matches(row, condition.slice(0, dot), condition.slice(dot + 1));
  });
}

/** As the check on meal_replies (migration 24): an answer is a like, words, or both. */
const saysNothing = (row: Row) => !row.liked && row.body == null;
const EMPTY_ANSWER = { code: '23514', details: null, hint: null, message: 'new row for relation "meal_replies" violates check constraint' };

/** The API answers a read with at most this many rows. */
const MAX_ROWS = 1000;

/** A timestamptz to the microsecond, which Date.parse alone drops. */
const micros = (stamp: unknown) => Date.parse(String(stamp)) * 1000 + Number((String(stamp).match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(3, 6));

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function select(tables: Record<string, Row[]>, table: string, url: URL): Row[] {
  let rows = [...(tables[table] ?? [])];
  for (const [key, expression] of url.searchParams) {
    if (RESERVED.has(key)) continue;
    rows = key === 'or' ? rows.filter((row) => matchesOr(row, expression)) : rows.filter((row) => matches(row, key, expression));
  }
  const order = url.searchParams.get('order');
  if (order) {
    const keys = order.split(',').map((part) => { const [column, direction] = part.split('.'); return { column, sign: direction === 'desc' ? -1 : 1 }; });
    rows.sort((a, b) => {
      for (const { column, sign } of keys) {
        const [x, y] = [a[column], b[column]];
        if (x == null && y == null) continue;
        if (x == null) return 1;
        if (y == null) return -1;
        const result = compare(x, String(y));
        if (result) return result * sign;
      }
      return 0;
    });
  }
  const offset = Number(url.searchParams.get('offset') ?? 0);
  const limit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : undefined;
  return rows.slice(offset, limit === undefined ? undefined : offset + limit);
}

/** Row security of food_items (migration 2026-12-21_18): who reads and changes a row, and what a new or changed row must be. */
const foodRules = (role: 'coach' | 'admin' | 'client', userId: string) => ({
  mayTouch: (row: Row) => role === 'admin' || row.coach_id === userId,
  mayRead: (row: Row) => role === 'admin' || row.coach_id == null || row.coach_id === userId,
  maySave: (row: Row) => role === 'admin' || (role === 'coach' && row.coach_id === userId && row.verified !== true),
});
const FOOD_REFUSED = { code: '42501', details: null, hint: null, message: 'new row violates row-level security policy for table "food_items"' };

/** A changed running plan, as the trigger running_plans_guard (migration 22) leaves it. */
const changedPlan = (was: Row, change: Row, now: string): Row => {
  const row = { ...was, ...change };
  return { ...row, revision: Number(was.revision) + 1, updated_at: now, ended_on: row.status === 'ended' ? was.ended_on ?? now.slice(0, 10) : null };
};

const mayChangePlan = (was: Row, change: Row, logs: Row[]): boolean => {
  if (was.status === 'ended') return false;
  const logged = new Set(logs.filter((log) => log.plan_id === was.id).map((log) => log.run_id));
  if (logged.size && change.first_monday && change.first_monday !== was.first_monday) return false;
  if (!change.weeks) return true;
  const runs = (weeks: unknown, i: number) => ((weeks as { runs: Row[] }[])[i]?.runs ?? []);
  return (was.weeks as Row[]).every((_, i) => runs(was.weeks, i).filter((run) => logged.has(run.id)).every((run) => runs(change.weeks, i).some((still) => sameJson(still, run))));
};

/** A report of a problem goes with whatever the database refuses. It isn't something the page saves. */
export const isReport = (url: URL): boolean => url.pathname.endsWith('/rpc/report_problem');
export interface FakeWrite { table: string; method: string; body: unknown }
/** A call to Supabase auth: `path` is what follows /auth/v1/, `query` its address parameters. */
export interface FakeAuthCall { path: string; method: string; query: Record<string, string>; body: unknown }
/** What a test can tell the fake to get wrong: mark_weekly_reviewed refused (42501), a report of a problem not taken, or the connection dropped. */
export interface FakeFaults {
  markReviewed?: 'refuse' | 'drop';
  /** missing: before migration 23; hang: it never answers. */
  reportProblem?: 'missing' | 'drop' | 'hang';
  /** The next write to this table or function is made, but its answer never arrives. */
  loseAnswer?: string;
  /** Uploads of a coach's picture: refused, never arrived, or stored without an answer. */
  upload?: 'refuse' | 'drop' | 'lose';
  /** Photos of meals that aren't in the store: they get no address. */
  noMealPhoto?: string[];
}

/**
 * Signs in as the given role; every request is answered from the fixtures. Returns the writes the page made.
 * Published meal plans and inserted, changed or deleted rows are kept for this page only, so a later read returns them; the fixtures never change.
 * `tables` is this page's copy: a test may replace a table before it opens the page.
 */
export async function fakeSupabase(page: Page, role: 'coach' | 'admin' | 'client'): Promise<{ writes: FakeWrite[]; /** What the dashboard reported about itself (migration 23): the arguments of each call. */ problems: Row[]; external: string[]; tables: Record<string, Row[]>; faults: FakeFaults; auth: FakeAuthCall[]; /** The coaches' pictures, by their path. */ files: Map<string, FakeFile> }> {
  const faults: FakeFaults = {};
  const writes: FakeWrite[] = [];
  const problems: Row[] = [];
  const tables: Record<string, Row[]> = { ...TABLES };
  const external: string[] = [];
  const auth: FakeAuthCall[] = [];
  const session = authSession(role);
  const food = foodRules(role, session.user.id);
  const coaches = fakeCoachProfiles(role, session.user.id, tables);

  const reply = (route: Route, status: number, body: unknown, headers: Record<string, string> = {}) => {
    const request = route.request();
    if (faults.loseAnswer && status < 300 && !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && new URL(request.url()).pathname.endsWith(`/${faults.loseAnswer}`)) {
      delete faults.loseAnswer;
      return route.abort('failed');
    }
    return route.fulfill({ status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body), headers: { ...CORS, ...headers } });
  };

  // Nothing may leave the machine: anything but the local server, the fake host and Google Fonts (Sora and Inter) is refused.
  await page.route((url) => !['127.0.0.1', 'localhost', 'preview.invalid', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname) && url.protocol.startsWith('http'), (route) => {
    external.push(new URL(route.request().url()).origin);
    return route.abort('blockedbyclient');
  });

  // The realtime socket stays open and silent; the pages work from what they fetched.
  await page.routeWebSocket(/preview\.invalid/, () => {});

  await page.route(`${FAKE_SUPABASE}/**`, async (route) => {
    const request: Request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return reply(route, 200, undefined);

    if (url.pathname.startsWith('/auth/v1/')) {
      auth.push({ path: url.pathname.slice('/auth/v1/'.length), method: request.method(), query: Object.fromEntries(url.searchParams), body: request.postData() ? JSON.parse(request.postData()!) : null });
      // As a project that confirms addresses: signing up makes a user and no session, and a reset email answers with nothing.
      if (url.pathname.endsWith('/signup')) return reply(route, 200, { ...session.user, email_confirmed_at: undefined });
      if (url.pathname.endsWith('/recover')) return reply(route, 200, {});
      if (url.pathname.endsWith('/logout')) return reply(route, 204, undefined);
      return reply(route, 200, url.pathname.endsWith('/user') ? authUser(role) : session);
    }
    // Progress photos: a signed address for a reference a fixture names, and a plain picture behind it. Nothing else is stored.
    if (url.pathname.startsWith('/storage/v1/object/sign/progress_photos/')) {
      const path = url.pathname.slice('/storage/v1'.length);
      if (request.method() === 'POST') return reply(route, 200, { signedURL: `${path}?token=fictional` });
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: CORS, body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="#b9b9b9"/><circle cx="150" cy="120" r="44" fill="#7a7a7a"/><path d="M70 400c0-130 30-200 80-200s80 70 80 200z" fill="#7a7a7a"/></svg>' });
    }
    // The photos of meals: an address for each that is in the store and that a logged meal names, and a drawing behind it.
    if (url.pathname === '/storage/v1/object/sign/meal_photos') {
      const { paths } = JSON.parse(request.postData() ?? '{}') as { paths: string[] };
      const there = (path: string) => !faults.noMealPhoto?.includes(path) && tables.meal_logs.some((log) => log.photo === path && !log.photo_removed_at);
      return reply(route, 200, paths.map((path) => (there(path) ? { error: null, path, signedURL: `/object/sign/meal_photos/${path}?token=fictional` }
        : { error: 'Either the object does not exist or you do not have access to it', path, signedURL: null })));
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/meal_photos/')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: CORS, body: mealPicture(url.pathname) });
    // The coaches' pictures. An upload and a delete are writes too, named by their paths.
    if (url.pathname === '/storage/v1/object/sign/coach_media') return reply(route, 200, coaches.sign((JSON.parse(request.postData() ?? '{}') as { paths: string[] }).paths));
    if (url.pathname.startsWith('/storage/v1/object/sign/coach_media/')) {
      const file = coaches.files.get(url.pathname.slice('/storage/v1/object/sign/coach_media/'.length));
      return file ? route.fulfill({ status: 200, contentType: file.type, headers: CORS, body: file.body }) : reply(route, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    }
    if (url.pathname === '/storage/v1/object/coach_media' && request.method() === 'DELETE') {
      const { prefixes } = JSON.parse(request.postData() ?? '{}') as { prefixes: string[] };
      writes.push({ table: 'coach_media', method: 'DELETE', body: prefixes });
      return reply(route, 200, coaches.deleteFiles(prefixes));
    }
    if (url.pathname.startsWith('/storage/v1/object/coach_media/') && request.method() === 'POST') {
      const path = url.pathname.slice('/storage/v1/object/coach_media/'.length);
      writes.push({ table: 'coach_media', method: 'POST', body: path });
      if (faults.upload === 'drop') return route.abort('failed');
      if (faults.upload === 'refuse') return reply(route, 400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      const no = coaches.upload(path, fileOf(request.headers()['content-type'] ?? '', request.postDataBuffer() ?? Buffer.alloc(0)));
      if (faults.upload === 'lose') return route.abort('failed');
      return no ? reply(route, no.status, no.body) : reply(route, 200, { Id: 'fictional', Key: `coach_media/${path}` });
    }
    if (url.pathname.startsWith('/storage/v1/')) return reply(route, 404, { message: 'Not found' });

    if (url.pathname === '/rest/v1/rpc/save_meal_plan') {
      // Echoes the five rows the real function would return, built from the call's arguments.
      const args = request.postData() ? JSON.parse(request.postData()!) : {};
      const meals = (Array.isArray(args.p_meals) ? args.p_meals : []) as Row[];
      const pointer = (args.p_pointer ?? {}) as Row;
      writes.push({ table: 'rpc/save_meal_plan', method: 'POST', body: args });
      const now = new Date(NOW.getTime() + writes.length * 1000).toISOString();   // no two publishes have the same time
      const saved: Row[] = meals.map((meal, n) => ({
        id: `00000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}`, user_id: args.p_client, day_of_week: 'Daily',
        meal_type: meal.meal_type, description: meal.description, calories: meal.calories, protein: meal.protein, carbs: meal.carbs, fats: meal.fats,
        items: meal.items ?? null, calories_target: pointer.calories ?? null, diet_type: pointer.dietType ?? null, created_at: now, updated_at: now,
      }));
      tables.meal_plans = [...tables.meal_plans.filter((row) => row.user_id !== args.p_client), ...saved];
      tables.users = tables.users.map((row) => (row.id === args.p_client ? { ...row, active_meal_plan: JSON.stringify(pointer) } : row));
      return reply(route, 200, saved);
    }
    if (url.pathname === '/rest/v1/rpc/mark_weekly_reviewed') {
      // As the function of migration 18: the client's coach or an admin marks every unreviewed check-in up to a time.
      const args = JSON.parse(request.postData() ?? '{}') as Row;
      const client = tables.users.find((row) => row.id === args.p_client);
      if (faults.markReviewed === 'drop') return route.abort('failed');
      if (faults.markReviewed === 'refuse') return reply(route, 403, { code: '42501', message: 'Only this client\'s coach or an admin can mark their check-ins reviewed' });
      if (role !== 'admin' && !(role === 'coach' && client?.coach_id === session.user.id)) return reply(route, 403, { code: '42501', message: 'Only this client\'s coach or an admin can mark their check-ins reviewed' });
      if (!args.p_up_to) return reply(route, 400, { code: '22023', message: 'p_up_to is required' });
      writes.push({ table: 'rpc/mark_weekly_reviewed', method: 'POST', body: args });
      const reviewed = new Set(tables.weekly_check_in_reviews.map((row) => row.weekly_check_in_id));
      const marked = tables.weekly_check_ins
        .filter((row) => row.user_id === args.p_client && !reviewed.has(row.id) && micros(row.created_at) <= micros(args.p_up_to))
        .map((row): Row => ({ weekly_check_in_id: row.id, client_id: row.user_id, reviewed_by: session.user.id, reviewed_at: NOW.toISOString() }));
      tables.weekly_check_in_reviews = [...tables.weekly_check_in_reviews, ...marked];
      return reply(route, 200, marked.length);
    }
    if (isReport(url)) {
      problems.push(JSON.parse(request.postData() ?? '{}'));
      if (faults.reportProblem === 'hang') return;
      if (faults.reportProblem === 'drop') return route.abort('failed');
      if (faults.reportProblem === 'missing') return reply(route, 404, { code: 'PGRST202', details: null, hint: null, message: 'Could not find the function public.report_problem in the schema cache' });
      return reply(route, 204, undefined);
    }
    if (url.pathname === '/rest/v1/rpc/start_running_plan') {
      // As the function of migration 22: the client's coach or an admin; the active plan ends and the new one is added, both or neither,
      // and only if the active plan is the one the page saw.
      const args = JSON.parse(request.postData() ?? '{}') as Row;
      const client = tables.users.find((row) => row.id === args.p_client);
      if (role !== 'admin' && !(role === 'coach' && client?.coach_id === session.user.id)) return reply(route, 403, { code: '42501', message: 'Only this client\'s coach or an admin can make their running plan' });
      writes.push({ table: 'rpc/start_running_plan', method: 'POST', body: args });
      const active = tables.running_plans.find((row) => row.user_id === args.p_client && row.status === 'active');
      if (active && active.id !== args.p_replaces) return reply(route, 400, { code: '55000', details: null, hint: null, message: 'Another running plan is active than the one this was to replace' });
      const now = new Date(NOW.getTime() + writes.length * 1000).toISOString();
      const made: Row = {
        id: `00000000-0000-4000-8000-${String(700 + writes.length).padStart(12, '0')}`, user_id: args.p_client, created_by: session.user.id,
        first_monday: args.p_first_monday, weeks: args.p_weeks, status: 'active', ended_on: null, revision: 1, created_at: now, updated_at: now,
      };
      const ended = tables.running_plans.map((row) => (row.user_id === args.p_client && row.status === 'active' ? changedPlan(row, { status: 'ended' }, now) : row));
      tables.running_plans = [...ended, made];
      return reply(route, 200, made);
    }
    if (url.pathname === '/rest/v1/rpc/recent_meals') {
      // As the function of migration 24: each client's last day with a meal since then, one row for each, in pages like any other list.
      const { p_clients, p_since } = JSON.parse(request.postData() ?? '{}') as { p_clients: string[]; p_since: string };
      const last = new Map<string, string>();
      for (const { user_id, date } of tables.meal_logs as { user_id: string; date: string }[]) {
        if (p_clients.includes(user_id) && date >= p_since && date > (last.get(user_id) ?? '')) last.set(user_id, date);
      }
      return reply(route, 200, select({ recent_meals: Array.from(last, ([user_id, date]) => ({ user_id, date })) }, 'recent_meals', url).slice(0, MAX_ROWS));
    }
    if (url.pathname === '/rest/v1/rpc/check_certificate') {
      const args = JSON.parse(request.postData() ?? '{}') as Row;
      writes.push({ table: 'rpc/check_certificate', method: 'POST', body: args });
      const done = coaches.check(args, new Date(NOW.getTime() + writes.length * 1000).toISOString());
      if ('status' in done) return reply(route, done.status, done.body);
      tables.coach_certificates = done.rows;
      return reply(route, 200, done.echoed);
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) return reply(route, 200, []);
    if (url.pathname.startsWith('/rest/v1/')) {
      const table = url.pathname.split('/').at(-1) ?? '';
      const method = request.method();
      if (method !== 'GET' && method !== 'HEAD') {
        const body = request.postData() ? JSON.parse(request.postData()!) : {};
        writes.push({ table, method, body });
        const sent = (Array.isArray(body) ? body : [body]) as Row[];
        const all = tables[table] ?? [];
        let echoed: Row[];
        if (coaches.owns(table)) {
          const now = new Date(NOW.getTime() + writes.length * 1000).toISOString();
          const done = method === 'POST' ? coaches.insert(table, sent[0], now, `00000000-0000-4000-9000-${String(writes.length * 100).padStart(12, '0')}`)
            : method === 'DELETE' ? coaches.remove(table, select(tables, table, url)) : coaches.update(table, select(tables, table, url), sent[0], now);
          if ('status' in done) return reply(route, done.status, done.body);
          tables[table] = done.rows;
          echoed = done.echoed;
        } else if (method === 'POST') {
          if (table === 'food_items' && !sent.every(food.maySave)) return reply(route, 403, FOOD_REFUSED);
          // "now" is the database's own time. An upsert changes the row that is already there and keeps what it isn't given.
          const now = new Date(NOW.getTime() + writes.length * 1000).toISOString();
          const over = (request.headers().prefer ?? '').includes('resolution=merge-duplicates') ? url.searchParams.get('on_conflict') ?? 'id' : null;
          const there = (row: Row) => (over && row[over] != null ? all.find((r) => r[over] === row[over]) : undefined);
          echoed = sent.map((row, n) => ({
            ...(there(row) ?? { id: `00000000-0000-4000-9000-${String(writes.length * 100 + n).padStart(12, '0')}`, hidden: false, ...(table === 'coach_client_history' ? { created_at: now } : table === 'meal_replies' ? { liked: false, body: null } : {}) }),
            ...Object.fromEntries(Object.entries(row).map(([column, value]) => [column, value === 'now' && column.endsWith('_at') ? now : value])),
          }));
          if (table === 'meal_replies' && echoed.some(saysNothing)) return reply(route, 400, EMPTY_ANSWER);
          tables[table] = [...all.filter((row) => !over || !echoed.some((r) => r[over] === row[over])), ...echoed];
        } else {
          // Like the real one: the rows the filters match are changed or removed, and those are what comes back.
          // Row security, as for updates of users (migration 2026-11-29_15): a row the caller may not change is simply not matched,
          // and nothing is an error.
          const mayChange = (row: Row) => (table === 'food_items' ? food.mayTouch(row) : table !== 'users' || role === 'admin' || row.id === session.user.id
            || (role === 'coach' && row.role === 'client' && (row.coach_id === session.user.id || row.coach_id == null)));
          const found = new Set(select(tables, table, url).filter(mayChange));
          // A change that would leave the row as the caller may not write it is an error, and nothing is changed.
          if (table === 'food_items' && method !== 'DELETE' && !Array.from(found).every((row) => food.maySave({ ...row, ...sent[0] }))) return reply(route, 403, FOOD_REFUSED);
          // As the trigger of migration 22: an ended plan stays as it is, and so does every run that is logged, and then the first Monday too.
          if (table === 'running_plans' && method === 'PATCH' && Array.from(found).some((row) => !mayChangePlan(row, sent[0], tables.run_logs))) {
            return reply(route, 400, { code: '55000', details: null, hint: null, message: 'A logged run can\'t be changed, moved or removed' });
          }
          if (table === 'meal_replies' && method !== 'DELETE' && Array.from(found).some((row) => saysNothing({ ...row, ...sent[0] }))) return reply(route, 400, EMPTY_ANSWER);
          echoed = method === 'DELETE' ? Array.from(found) : [];
          tables[table] = method === 'DELETE' ? all.filter((row) => !found.has(row)) : all.map((row) => {
            if (!found.has(row)) return row;
            const now = new Date(NOW.getTime() + writes.length * 1000).toISOString();
            const change = Object.fromEntries(Object.entries(sent[0]).map(([column, value]) => [column, value === 'now' && column.endsWith('_at') ? now : value]));
            const changed = table === 'running_plans' ? changedPlan(row, change, now) : { ...row, ...change };
            echoed.push(changed);
            return changed;
          });
        }
        const prefer = request.headers().prefer ?? '';
        const wantsRows = prefer.includes('return=representation');
        // As the API does when a count is asked for: how many rows the change matched.
        const counted: Record<string, string> = prefer.includes('count=exact') ? { 'content-range': echoed.length ? `0-${echoed.length - 1}/${echoed.length}` : '*/0' } : {};
        return wantsRows ? reply(route, method === 'POST' ? 201 : 200, (request.headers().accept ?? '').includes('vnd.pgrst.object') ? echoed[0] : echoed, counted) : reply(route, method === 'POST' ? 201 : 204, undefined, counted);
      }
      const readable = table === 'food_items' ? { ...tables, food_items: (tables.food_items ?? []).filter(food.mayRead) }
        : coaches.owns(table) ? { ...tables, [table]: coaches.readable(tables[table] ?? []) } : tables;
      const rows = select(readable, table, url).slice(0, MAX_ROWS);
      const total = rows.length;
      const headers = { 'content-range': total ? `0-${total - 1}/${total}` : '*/0' };
      if ((request.headers().accept ?? '').includes('vnd.pgrst.object')) {
        // .single() wants exactly one row; .maybeSingle() accepts none.
        return rows.length === 1 ? reply(route, 200, rows[0], headers) : reply(route, 406, { code: 'PGRST116', details: `The result contains ${rows.length} rows`, hint: null, message: 'JSON object requested, multiple (or no) rows returned' });
      }
      return reply(route, 200, rows, headers);
    }
    return reply(route, 404, { message: 'Unknown fake Supabase path' });
  });

  return { writes, problems, external, tables, faults, auth, files: coaches.files };
}
