import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { tryAgain } from '../client/src/lib/refusal';
import { TimedOut } from '../client/src/lib/time-limit';

const CONNECTION = 'Check your connection and try again.';
const LATER = 'Try again in a moment.';
/** What the real library makes of an answer, or of none. */
const client = (answer: () => Promise<Response>) => createClient('https://fixture.example', 'fictional', { auth: { persistSession: false }, global: { fetch: answer } });
const row = async (answer: () => Promise<Response>) => (await client(answer).from('coach_profiles').insert({ title: 'x' })).error;
const file = async (answer: () => Promise<Response>) => (await client(answer).storage.from('coach_media').upload('a/photo.jpg', new Blob(['x']))).error;
const json = (status: number, body: object) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const lost = async () => { throw new TypeError('Failed to fetch'); };

test('only a request without an answer is blamed on the connection', async () => {
  assert.equal(tryAgain(await row(lost)), CONNECTION);
  assert.equal(tryAgain(await file(lost)), CONNECTION);
  assert.equal(tryAgain(new TimedOut()), CONNECTION);
});

test('what the database or the store refused isn’t', async () => {
  for (const code of ['23514', '42501', '22P02', 'PGRST204', 'PGRST301']) assert.equal(tryAgain(await row(json(400, { code, message: 'refused' }))), LATER, code);
  assert.equal(tryAgain(await file(json(403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }))), LATER);
  assert.equal(tryAgain(await file(json(413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' }))), LATER);
  assert.equal(tryAgain(new Error('The profile was not changed')), LATER);
});

test('nor is trouble on the server’s side', async () => {
  assert.equal(tryAgain(await row(json(503, { code: 'PGRST002', message: 'Could not query the database for the schema cache' }))), LATER);
  assert.equal(tryAgain(await row(async () => new Response('<html>Bad gateway</html>', { status: 502 }))), LATER);
  assert.equal(tryAgain(await file(async () => new Response('<html>Bad gateway</html>', { status: 502 }))), LATER);
});
