// What the dashboard notices when something breaks, what it leaves out, and how often it says so.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, mock, test } from 'node:test';
import { isFault, noticeHidden, noticeProblem, pageOf, sendProblems, watchedFetch, watchForErrors, withoutPersonal, type Problem } from '../client/src/lib/problems';
import { TimedOut } from '../client/src/lib/time-limit';

const ID = '3f2b8c1e-9a4d-4e57-8b16-0c2d7e5f9a31';
const REST = 'https://preview.invalid/rest/v1';
const at = (pathname: string) => { Object.defineProperty(globalThis, 'location', { value: { pathname, origin: 'https://dash.invalid' }, configurable: true }); };
/** Lets what isn't waited for finish. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

const MINUTE = 60_000;
mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T06:00:00Z') });
let sent: Problem[] = [];
beforeEach(() => {
  mock.timers.tick(90 * MINUTE);     // what the test before sent no longer counts
  at('/coach/today');
  sent = [];
  sendProblems(async (problem) => { sent.push(problem); return true; });
});

test('ids, addresses, long numbers and quoted values are taken out', () => {
  for (const [text, left] of [
    [`No client ${ID} here`, 'No client [id] here'],
    ['Nothing for riya.menon+x@example.co.in, sorry', 'Nothing for [email], sorry'],
    ['Call +91 98470 12345 or (0484) 2345678', 'Call [number] or ([number]'],
    ['invalid input syntax for type integer: "no onions, please"', 'invalid input syntax for type integer: "…"'],
    ['Unexpected token \'R\', "Riya has a"... is not valid JSON', 'Unexpected token \'R\', "…"... is not valid JSON'],
    ['Unexpected token \'R\', "Riya" is not valid JSON', 'Unexpected token \'R\', "…" is not valid JSON'],
    ['Unexpected token \'}\', ..."name":"Riya",}"... is not valid JSON', 'Unexpected token \'}\', ..."…"... is not valid JSON'],
    ["“Riya's plan” is saved, but we couldn't check it", "“…” is saved, but we couldn't check it"],
    ["Can't find 'Riya Menon' in the list, don't ask", "Can't find '…' in the list, don't ask"],
    ['Key (email)=(someone else) already exists', 'Key (email)=(…) already exists'],
  ]) assert.equal(withoutPersonal(text), left);
  // What says where it went wrong stays: the names in the code and in the database, small numbers, and the place in a file.
  for (const text of [
    "Cannot read properties of undefined (reading 'map')",
    'new row violates row-level security policy for table "meal_plans"',
    'new row violates row-level security policy "insert: as yourself" for table "coach_client_history"',
    'column users.phone_no does not exist',
    'Row 17 of 40 is missing',
    'at Xe (/assets/index-Dk3sQ.js:41:1234567)',
    'Xe@/assets/index-Dk3sQ.js:41:1234567\n@/assets/index-Dk3sQ.js:1:22',   // Firefox and Safari
    'invalid input syntax for type uuid: "undefined"',
    'invalid input syntax for type date: ""',
    '"undefined" is not valid JSON', '"[object Object]" is not valid JSON',
  ]) assert.equal(withoutPersonal(text), text);
});

test('nothing in the dashboard needs a browser that can look behind in a pattern: iPads and iPhones before iOS 16.4 can’t, and there it fails silently', () => {
  const root = new URL('../client/src/', import.meta.url);
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name));
  assert.ok(files.length > 100);
  assert.deepEqual(files.filter((name) => /\(\?<[!=]/.test(readFileSync(new URL(name, root), 'utf8'))), []);
});

test('a page is named without the client’s id', () => {
  assert.equal(pageOf(`/clients/${ID}/nutrition`), '/clients/:id/nutrition');
  assert.equal(pageOf('/clients/someone'), '/clients/:id');
  assert.equal(pageOf('/coach/today'), '/coach/today');
  assert.equal(pageOf('/weekly-feedback/'), '/weekly-feedback');
  assert.equal(pageOf('/'), '/');
  assert.equal(pageOf('/reports/2026/riya@example.com'), '/reports/:id/:id');
});

const named = (name: string, message = 'x') => Object.assign(new Error(message), { name });
test('what isn’t a fault of the dashboard', () => {
  for (const error of [
    new TypeError('Failed to fetch'), new TypeError('NetworkError when attempting to fetch resource.'), new TypeError('Load failed'), new TypeError('The network connection was lost.'),
    new TypeError('Failed to fetch dynamically imported module: https://dash.invalid/assets/Plans-1.js'), new TypeError('error loading dynamically imported module'),
    new TypeError('Importing a module script failed.'), new TypeError("'text/html' is not a valid JavaScript MIME type."), new Error('Unable to preload CSS for /assets/x.css'),
    { message: 'TypeError: Failed to fetch', code: '', details: '' }, new Error('TypeError: Failed to fetch'),
    named('AbortError'), named('TimeoutError'), named('PageCodeMissing'), new TimedOut(), Object.assign(new Error('Invalid Refresh Token'), { __isAuthError: true }),
    new Error('ResizeObserver loop completed with undelivered notifications.'), new Error('ResizeObserver loop limit exceeded'), 'Script error.', new Error('Script error.'),
    Object.assign(new TypeError('x is undefined'), { stack: 'TypeError: x is undefined\n    at chrome-extension://abc/content.js:1:20' }),
    { message: '<html>502 Bad Gateway</html>' }, { message: 'upstream connect error', code: '' },   // as supabase-js hands on what a server that is down says
    // The connection of the database itself, also when a page throws on what it was told; and a request that was given up.
    ...['PGRST000', 'PGRST002', 'PGRST003', '08006', '57P01', '20'].flatMap((code) => [{ code, message: 'gone' }, Object.assign(new Error('gone'), { code })]),
    { message: 'AbortError: signal is aborted without reason' }, new Error('AbortError: signal is aborted without reason'),
    { code: '42501', message: 'permission denied' },   // noticed where its answer came in
    null, undefined,
  ]) assert.equal(isFault(error), false, String((error as Error | null)?.message ?? error));
  assert.equal(isFault(new TypeError('x is undefined'), 'moz-extension://abc/content.js'), false);
  for (const error of [new TypeError("Cannot read properties of undefined (reading 'map')"), new Error('This template could not be read'), 'thrown text', { some: 'object' }, new Error('Preload failed for a client'),
    { code: '23505', message: 'duplicate key value' }, { code: '55000', message: 'This running plan has ended' }]) assert.equal(isFault(error), true, String(error));
});

test('an error says what, where and in which code', async () => {
  at(`/clients/${ID}/nutrition`);
  const error = new TypeError(`No meals for ${ID}`);
  error.stack = `TypeError: No meals for ${ID}\n    at Meals (https://dash.invalid/assets/NutritionTab-Dk3.js:4:120934)`;
  noticeProblem('page', error);
  await settle();
  assert.deepEqual(sent, [{ kind: 'page', page: '/clients/:id/nutrition', path: `/clients/${ID}/nutrition`, message: 'TypeError: No meals for [id]',
    detail: 'TypeError: No meals for [id]\n    at Meals (/assets/NutritionTab-Dk3.js:4:120934)', version: null }]);
  // Things that aren't errors can be thrown too. What is in them isn't told.
  noticeProblem('script', 'just text');
  noticeProblem('script', { name: 'Riya', note: 'private' });
  noticeProblem('script', { [ID]: 'by client' });
  noticeProblem('script', { message: 'said so', code: 'E1' });
  noticeProblem('script', new TypeError('Failed to fetch'));
  await settle();
  assert.deepEqual(sent.slice(1).map((p) => [p.message, p.detail]), [['just text', null], ['An object with: name, note', null], ['An object with: [id]', null], ['E1 said so', null]]);
});

test('a list that can’t be read because of a programming error is noticed; the app’s own words are not', async () => {
  noticeHidden(new TypeError("Cannot read properties of null (reading 'id')"));
  noticeHidden(new Error('You already have a template with this name.'));
  noticeHidden(new TypeError('Failed to fetch'));
  await settle();
  assert.deepEqual(sent.map((p) => [p.kind, p.message]), [['script', "TypeError: Cannot read properties of null (reading 'id')"]]);
});

const answer = (status: number, body: unknown) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const RLS = { code: '42501', details: 'Failing row contains (Riya, 98470).', hint: null, message: 'new row violates row-level security policy for table "meal_plans"' };

test('what the database refuses is noticed, reading and saving, and whoever asked still gets the answer', async () => {
  at(`/clients/${ID}/nutrition`);
  const reply = await watchedFetch(answer(403, RLS))(`${REST}/meal_plans?user_id=eq.${ID}`, { method: 'POST' });
  at('/coach/today');       // the coach has moved on: it is about the page that asked
  assert.deepEqual([reply.status, await reply.json()], [403, RLS]);
  await watchedFetch(answer(400, { code: '42703', message: 'column users.phone_no does not exist' }))(new URL(`${REST}/users?select=phone_no`));
  await watchedFetch(answer(500, { code: '57014', message: 'canceling statement due to statement timeout' }))(new Request(`${REST}/rpc/save_meal_plan`, { method: 'POST' }));
  await settle();
  assert.deepEqual(sent.map(({ version, ...rest }) => rest), [
    { kind: 'refused', page: '/clients/:id/nutrition', path: `/clients/${ID}/nutrition`, message: '42501 new row violates row-level security policy for table "meal_plans"', detail: 'POST /rest/v1/meal_plans (403)' },
    { kind: 'refused', page: '/coach/today', path: '/coach/today', message: '42703 column users.phone_no does not exist', detail: 'GET /rest/v1/users (400)' },
    { kind: 'refused', page: '/coach/today', path: '/coach/today', message: '57014 canceling statement due to statement timeout', detail: 'POST /rest/v1/rpc/save_meal_plan (500)' },
  ]);
});

test('expected refusals, a session that ended and a server that is down are not', async () => {
  for (const [status, body, url] of [
    [409, { code: '23505', message: 'duplicate key' }], [400, { code: '22023', message: 'Choose a client' }], [406, { code: 'PGRST116', message: 'no rows' }],
    [400, { code: '55000', message: 'A logged run can\'t be changed, moved or removed' }],   // the running plan's page says that the plan changed
    [401, { code: 'PGRST301', message: 'JWT expired' }], [401, RLS], [503, 'upstream connect error'], [502, '<html>'], [503, { code: '08006', message: 'connection failure' }], [504, { code: 'PGRST003', message: 'Timed out' }],
    [400, { code: 'invalid_grant', message: 'Invalid Refresh Token' }, 'https://preview.invalid/auth/v1/token'], [404, { message: 'Object not found' }, 'https://preview.invalid/storage/v1/object/sign/photos'],
  ] as [number, unknown, string?][]) await watchedFetch(answer(status, body))(url ?? `${REST}/users`, { method: 'PATCH' });
  await watchedFetch(answer(200, []))(`${REST}/users`);
  await assert.rejects(async () => watchedFetch(async () => { throw new TypeError('Failed to fetch'); })(`${REST}/users`), /Failed to fetch/);
  await settle();
  assert.deepEqual(sent, []);
});

test('the same problem is sent once a minute, and a tab sends at most 20 an hour', async () => {
  for (let i = 0; i < 500; i += 1) noticeProblem('script', new TypeError(`Row ${i} is missing`));
  assert.equal(sent.length, 1, 'another number is the same problem');
  mock.timers.tick(MINUTE);
  noticeProblem('script', new TypeError('Row 1 is missing'));
  assert.equal(sent.length, 2);
  for (const letter of 'abcdefghijklmnopqrstuvwxyz') noticeProblem('script', new TypeError(`${letter} is missing`));
  assert.equal(sent.length, 20);
  mock.timers.tick(61 * MINUTE);
  noticeProblem('script', new TypeError('later is missing'));
  assert.equal(sent.length, 21);
});

test('before it is known who is signed in they wait; for anybody but a coach or admin they are dropped', async () => {
  const send = async (problem: Problem) => { sent.push(problem); return true; };
  sendProblems(undefined);
  for (const letter of 'abcdefghijklmn') noticeProblem('page', new Error(letter));
  assert.equal(sent.length, 0);
  sendProblems(send);
  assert.equal(sent.map((p) => p.message).join(), 'abcdefghij'.split('').map((l) => `Error: ${l}`).join(), 'at most ten wait');

  sendProblems(undefined);
  noticeProblem('page', new Error('of a client'));
  sendProblems(null);
  noticeProblem('page', new Error('of a client too'));
  sendProblems(send);
  assert.equal(sent.length, 10);
});

test('a report that fails is silent and is never reported itself', async () => {
  const own = `${REST}/rpc/report_problem`;
  let calls = 0;
  sendProblems(async () => { calls += 1; throw new TypeError('Failed to fetch'); });
  noticeProblem('page', new Error('one'));
  await settle();
  noticeProblem('page', new Error('two'));
  await settle();
  assert.equal(calls, 2, 'a lost report doesn’t end reporting');
  await watchedFetch(answer(403, { code: '42501', message: 'permission denied for function report_problem' }))(own, { method: 'POST' });
  await settle();
  assert.equal(calls, 2);
});

test('without the function in the database, reports stop', async () => {
  let calls = 0;
  sendProblems(async () => { calls += 1; return false; });
  noticeProblem('page', new Error('one'));
  await settle();
  noticeProblem('page', new Error('two'));
  await settle();
  assert.equal(calls, 1);
});

test('errors and rejected promises that nobody handled', async () => {
  const target = new EventTarget();
  watchForErrors(target as unknown as Window);
  const happen = (type: string, what: object) => target.dispatchEvent(Object.assign(new Event(type), what));
  happen('error', { error: new TypeError('x is undefined'), message: 'Uncaught TypeError: x is undefined', filename: 'https://dash.invalid/assets/index.js' });
  happen('error', { error: null, message: 'Uncaught something', filename: 'https://dash.invalid/assets/index.js' });
  happen('unhandledrejection', { reason: new TypeError('y is undefined') });
  happen('error', { error: new TypeError('z is undefined'), message: 'z', filename: 'chrome-extension://abc/content.js' });
  happen('error', { error: null, message: 'Script error.', filename: '' });
  happen('unhandledrejection', { reason: new TypeError('Failed to fetch') });
  await settle();
  assert.deepEqual(sent.map((p) => [p.kind, p.message]), [['script', 'TypeError: x is undefined'], ['script', 'Uncaught something'], ['script', 'TypeError: y is undefined']]);
});
