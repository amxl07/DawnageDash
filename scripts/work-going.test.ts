// What holds back a reload after a release (T12-20, T12-24): everything on its way to the database, whichever page sent it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countedFetch, SETTLE_MS, whileGoing, workGoing } from '../client/src/lib/work-going';

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const answer = async () => { await later(20); return new Response('[]'); };
const REST = 'https://preview.invalid/rest/v1/workout_plans';

test('a change counts until a moment after its answer, so a save of several steps is one', async () => {
  const send = countedFetch(answer);
  const deleting = send(REST, { method: 'DELETE' });
  assert.equal(workGoing(), true);
  await deleting;
  assert.equal(workGoing(), true, 'between two steps');
  await send(REST, { method: 'POST' });
  assert.equal(workGoing(), true);
  await later(SETTLE_MS + 50);
  assert.equal(workGoing(), false);
});

test('a change that fails is over too, and its error goes on to whoever asked', async () => {
  const send = countedFetch(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(async () => send(REST, { method: 'PATCH' }), /Failed to fetch/);
  await later(SETTLE_MS + 50);
  assert.equal(workGoing(), false);
});

test('reading and signing in are not changes', async () => {
  const send = countedFetch(answer);
  for (const [url, method] of [[REST, undefined], [REST, 'GET'], [REST, 'HEAD'], ['https://preview.invalid/auth/v1/token?grant_type=refresh_token', 'POST']] as const) {
    const asked = send(url, method && { method });
    assert.equal(workGoing(), false, `${method} ${url}`);
    await asked;
    assert.equal(workGoing(), false);
  }
});

test('a report of a problem is not work that holds back a reload', async () => {
  const asked = countedFetch(answer)('https://preview.invalid/rest/v1/rpc/report_problem', { method: 'POST' });
  assert.equal(workGoing(), false);
  await asked;
  assert.equal(workGoing(), false);
});

test('photo links and lists of files only read, although they are asked for with POST', async () => {
  const send = countedFetch(answer);
  const storage = 'https://preview.invalid/storage/v1/object';
  for (const path of ['sign/progress-photos', 'sign/progress-photos/a/2026-12-19/front.jpg', 'list/progress-photos', 'list-v2/progress-photos']) {
    await send(`${storage}/${path}`, { method: 'POST' });
    assert.equal(workGoing(), false, path);
  }
  for (const [path, method] of [['progress-photos/a/front.jpg', 'POST'], ['upload/sign/progress-photos/a.jpg', 'PUT'], ['progress-photos', 'DELETE'], ['move', 'POST'], ['sign/progress-photos/a.jpg', 'DELETE']]) {
    await send(`${storage}/${path}`, { method });
    assert.equal(workGoing(), true, path);
    await later(SETTLE_MS + 50);
  }
});

test('named work and single changes at the same time: over when both are', async () => {
  const send = countedFetch(answer);
  const named = whileGoing(() => later(SETTLE_MS + 150));
  await send(REST, { method: 'POST' });
  await later(SETTLE_MS + 40);
  assert.equal(workGoing(), true);
  await named;
  assert.equal(workGoing(), false);
});
