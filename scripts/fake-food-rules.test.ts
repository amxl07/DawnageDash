/** The fake database of the browser tests answers food_items as the live row security does (migration 18). */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Page } from '@playwright/test';
import { fakeSupabase } from './dash-shots/fake-supabase';
import { ADMIN_ID, COACH_ID } from './dash-shots/fixtures';

const food = (id: string, coach_id: string | null, verified = false) => ({ id, name: id, coach_id, verified, calories: 1 });

async function fake(role: 'coach' | 'admin' | 'client') {
  let handle: (route: unknown) => Promise<void> = async () => {};
  const page = { route: async (at: unknown, handler: typeof handle) => { if (typeof at === 'string') handle = handler; }, routeWebSocket: async () => {} };
  const made = await fakeSupabase(page as unknown as Page, role);
  made.tables.food_items = [food('shared', null, true), food('own', COACH_ID), food('other', 'someone-else')];
  const ask = async (method: string, query = '', body?: unknown) => {
    let answer: { status: number; rows: any } = { status: 0, rows: null };
    await handle({
      request: () => ({
        method: () => method, url: () => `https://preview.invalid/rest/v1/food_items${query}`,
        postData: () => (body === undefined ? null : JSON.stringify(body)), headers: () => ({ prefer: 'return=representation' }),
      }),
      fulfill: async (r: { status: number; body: string }) => { answer = { status: r.status, rows: r.body ? JSON.parse(r.body) : null }; },
      abort: async () => {},
    });
    return answer;
  };
  return { ask, tables: made.tables };
}
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

test('a coach reads the shared foods and their own; an admin reads all', async () => {
  assert.deepEqual(ids((await (await fake('coach')).ask('GET')).rows), ['shared', 'own']);
  assert.deepEqual(ids((await (await fake('admin')).ask('GET')).rows), ['shared', 'own', 'other']);
});

test('a coach adds only their own, unverified; anything else is an error', async () => {
  const { ask, tables } = await fake('coach');
  assert.equal((await ask('POST', '', { name: 'x', coach_id: COACH_ID, verified: false })).status, 201);
  for (const row of [{ name: 'x', coach_id: null, verified: false }, { name: 'x', coach_id: COACH_ID, verified: true }]) {
    const refused = await ask('POST', '', row);
    assert.equal(refused.status, 403);
    assert.equal(refused.rows.code, '42501');
  }
  assert.equal(tables.food_items.length, 4);
  assert.equal((await (await fake('client')).ask('POST', '', { name: 'x', coach_id: 'c', verified: false })).status, 403);
  assert.equal((await (await fake('admin')).ask('POST', '', { name: 'x', coach_id: null, verified: true })).status, 201);
  assert.equal(ADMIN_ID === COACH_ID, false);
});

test('a row the coach may not touch is matched by no update or delete: no error, no rows', async () => {
  const { ask, tables } = await fake('coach');
  for (const id of ['shared', 'other']) {
    assert.deepEqual(await ask('PATCH', `?id=eq.${id}`, { calories: 9, verified: false }), { status: 200, rows: [] });
    assert.deepEqual(await ask('DELETE', `?id=eq.${id}`), { status: 200, rows: [] });
  }
  assert.deepEqual(tables.food_items.map((f) => f.calories), [1, 1, 1]);
  assert.deepEqual(ids((await ask('PATCH', '?id=eq.own', { calories: 9, verified: false })).rows), ['own']);
  assert.deepEqual(ids((await ask('DELETE', '?id=eq.own')).rows), ['own']);
  assert.equal(tables.food_items.length, 2);
});

test('a coach’s update that would leave the row verified, or not theirs, is an error', async () => {
  const { ask, tables } = await fake('coach');
  assert.equal((await ask('PATCH', '?id=eq.own', { verified: true })).status, 403);
  assert.equal((await ask('PATCH', '?id=eq.own', { coach_id: null })).status, 403);
  tables.food_items = tables.food_items.map((f) => (f.id === 'own' ? { ...f, verified: true } : f));
  assert.equal((await ask('PATCH', '?id=eq.own', { calories: 2 })).status, 403);   // the new row is still verified
  assert.equal((await ask('PATCH', '?id=eq.own', { calories: 2, verified: false })).status, 200);
});

test('an admin changes and deletes any row', async () => {
  const { ask } = await fake('admin');
  assert.deepEqual(ids((await ask('PATCH', '?id=eq.other', { verified: true })).rows), ['other']);
  assert.deepEqual(ids((await ask('DELETE', '?id=eq.shared')).rows), ['shared']);
});
