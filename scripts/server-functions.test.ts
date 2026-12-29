// The two server functions that delete photos, run here with a Supabase that only writes down what it is asked.
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { build } from 'esbuild';

type Ask = { what: string; [key: string]: unknown };
type Answers = { due?: string[]; folders?: Record<string, { id: string | null; name: string }[]>; fail?: (ask: Ask) => boolean; role?: string };
const ERROR = { message: 'secret detail: 11111111/2026-12-01/lunch_1.webp' };

/** Runs a function's own file for one request, as Supabase does, and gives its answer and everything it asked for. */
async function call(name: string, { method = 'POST', token = 'client-token', ...answers }: Answers & { method?: string; token?: string } = {}) {
  const asked: Ask[] = [];
  const ask = <T>(entry: Ask, data: T) => {
    asked.push(entry);
    return Promise.resolve(answers.fail?.(entry) ? { data: null, error: ERROR } : { data, error: null });
  };
  const files = (bucket: string) => ({
    list: (folder: string) => ask({ what: 'list', bucket, folder }, answers.folders?.[`${bucket}/${folder}`] ?? []),
    remove: (names: string[]) => ask({ what: 'remove', bucket, names }, []),
  });
  const createClient = (url: string, key: string) => {
    assert.deepEqual([url, key], ['https://project.invalid', 'from-its-environment']);
    return {
      auth: {
        getUser: async (given: string) => ({ data: { user: given === 'client-token' ? { id: 'client-1' } : null } }),
        admin: { signOut: () => ask({ what: 'signOut' }, null), deleteUser: (id: string) => ask({ what: 'deleteUser', id }, null) },
      },
      storage: { from: files },
      rpc: (fn: string, args: { p_limit: number }) => ask({ what: 'rpc', fn, args }, (answers.due ?? []).slice(0, args.p_limit).map((each) => ({ name: each }))),
      from: (table: string) => ({
        select: () => ({ eq: () => ({ maybeSingle: () => ask({ what: 'role' }, { role: answers.role ?? 'client' }) }) }),
        update: (change: Record<string, unknown>) => ({ in: (column: string, names: string[]) => ask({ what: 'update', table, change: Object.keys(change), column, names }, null) }),
      }),
    };
  };
  const { outputFiles: [{ text }] } = await build({
    entryPoints: [path.resolve(import.meta.dirname, `../supabase/functions/${name}/index.ts`)], bundle: true, write: false, format: 'iife',
    plugins: [{ name: 'a Supabase of paper', setup: (b) => {
      b.onResolve({ filter: /^npm:@supabase\/supabase-js@2$/ }, (found) => ({ path: found.path, namespace: 'paper' }));
      b.onLoad({ filter: /.*/, namespace: 'paper' }, () => ({ contents: 'export const createClient = (...given) => globalThis.__createClient(...given);' }));
    } }],
  });
  let handler!: (request: Request) => Promise<Response>;
  const scope = { __createClient: createClient };
  const Deno = { serve: (given: typeof handler) => { handler = given; }, env: { get: (key: string) => ({ SUPABASE_URL: 'https://project.invalid', SUPABASE_SERVICE_ROLE_KEY: 'from-its-environment' })[key] } };
  const logged: string[] = [];
  const paper = { log: (...given: unknown[]) => logged.push(given.join(' ')), error: (...given: unknown[]) => logged.push(given.join(' ')) };
  new Function('Deno', 'globalThis', 'console', text)(Deno, scope, paper);
  const answer = await handler(new Request(`https://project.invalid/functions/v1/${name}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} }));
  return { status: answer.status, body: await answer.text(), asked, logged };
}

const names = (count: number) => Array.from({ length: count }, (_, i) => `client-${i}/2026-10-01/lunch_${i}.webp`);
const removed = (asked: Ask[]) => asked.filter((each) => each.what === 'remove') as unknown as { bucket: string; names: string[] }[];

test('clean-meal-photos deletes what is due, a hundred at a time, and says so on their meals', async () => {
  const due = names(230);
  const { status, body, asked } = await call('clean-meal-photos', { due, token: '' });
  assert.deepEqual([status, JSON.parse(body)], [200, { ok: true }]);
  assert.deepEqual(asked[0], { what: 'rpc', fn: 'meal_photos_to_remove', args: { p_limit: 500 } });
  assert.deepEqual(removed(asked).map((each) => [each.bucket, each.names.length]), [['meal_photos', 100], ['meal_photos', 100], ['meal_photos', 30]]);
  assert.deepEqual(removed(asked).flatMap((each) => each.names), due);
  // A group is noted before the next is deleted, so what is gone is never left unsaid when a later group fails.
  assert.deepEqual(asked.slice(1).map((each) => each.what), ['remove', 'update', 'update', 'remove', 'update', 'update', 'remove', 'update']);
  // Fifty names at once: they go into the request's address, which can't be much longer than 8,000 characters.
  assert.deepEqual(asked[2], { what: 'update', table: 'meal_logs', change: ['photo_removed_at'], column: 'photo', names: due.slice(0, 50) });
  assert.deepEqual(asked.filter((each) => each.what === 'update').flatMap((each) => each.names), due);
});

test('clean-meal-photos with nothing due asks for nothing more', async () => {
  const { status, body, asked } = await call('clean-meal-photos', { token: '' });
  assert.deepEqual([status, JSON.parse(body), asked.length], [200, { ok: true }, 1]);
});

test('clean-meal-photos that fails says so, without a name or a number', async () => {
  for (const what of ['rpc', 'remove', 'update']) {
    const { status, body, asked, logged } = await call('clean-meal-photos', { due: names(150), fail: (ask) => ask.what === what });
    assert.deepEqual([status, JSON.parse(body)], [500, { ok: false }], what);
    if (what === 'remove') assert.equal(asked.some((each) => each.what === 'update'), false, 'a photo that is still there isn’t called deleted');
    assert.doesNotMatch(logged.join('\n'), /lunch|secret|\/2026/);
  }
});

test('clean-meal-photos only answers a POST', async () => {
  const { status, asked } = await call('clean-meal-photos', { method: 'GET', due: names(1) });
  assert.deepEqual([status, asked.length], [405, 0]);
});

const folders = {
  'progress_photos/client-1': [{ id: null, name: '2026-12-01' }, { id: 'file', name: 'loose.jpg' }], 'progress_photos/client-1/2026-12-01': [{ id: 'a', name: 'front_1.jpg' }],
  'meal_photos/client-1': [{ id: null, name: '2026-12-02' }, { id: null, name: '2026-12-03' }], 'meal_photos/client-1/2026-12-02': [{ id: 'b', name: 'lunch_1.webp' }, { id: 'c', name: 'dinner_1.webp' }], 'meal_photos/client-1/2026-12-03': [{ id: 'd', name: 'extra_1.jpg' }],
};

test('delete-account empties both of the client’s folders before the login goes', async () => {
  const { status, body, asked } = await call('delete-account', { folders });
  assert.deepEqual([status, JSON.parse(body)], [200, { deleted: true, photosRemoved: 5 }]);
  assert.deepEqual(removed(asked), [
    { what: 'remove', bucket: 'progress_photos', names: ['client-1/2026-12-01/front_1.jpg', 'client-1/loose.jpg'] },
    { what: 'remove', bucket: 'meal_photos', names: ['client-1/2026-12-02/lunch_1.webp', 'client-1/2026-12-02/dinner_1.webp', 'client-1/2026-12-03/extra_1.jpg'] },
  ]);
  assert.deepEqual(asked.slice(-2), [{ what: 'signOut' }, { what: 'deleteUser', id: 'client-1' }]);
});

test('delete-account keeps the account when a photo can’t be removed, whichever bucket it is in', async () => {
  for (const bucket of ['progress_photos', 'meal_photos']) for (const what of ['list', 'remove']) {
    const { status, body, asked } = await call('delete-account', { folders, fail: (ask) => ask.what === what && ask.bucket === bucket });
    assert.deepEqual([status, JSON.parse(body)], [500, { error: 'Could not remove your photos. Try again.' }], `${what} ${bucket}`);
    assert.equal(asked.some((each) => each.what === 'deleteUser' || each.what === 'signOut'), false);
  }
});

test('delete-account is only for a signed-in client', async () => {
  assert.equal((await call('delete-account', { token: 'somebody' })).status, 401);
  assert.equal((await call('delete-account', { role: 'coach' })).status, 403);
  assert.equal((await call('delete-account', { method: 'GET' })).status, 405);
});
