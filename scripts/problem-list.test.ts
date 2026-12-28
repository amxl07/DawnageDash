// What the page "Problems" says about a problem, and the report that can be passed on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientOf, lastWords, openAndFixed, problemTitle, reportText, timesWords, whoWords, type ProblemRow } from '../client/src/lib/problem-list';

const ID = '3f2b8c1e-9a4d-4e57-8b16-0c2d7e5f9a31';
const [RIYA, KABIR, GONE] = ['a', 'b', 'c'].map((c) => `${c}`.repeat(8) + '-0000-4000-8000-000000000000');
const NAMES = new Map([[RIYA, 'Riya Menon'], [KABIR, 'Kabir Rao']]);
const row = (change: Partial<ProblemRow> = {}): ProblemRow => ({
  id: 'one', kind: 'page', page: '/coach/clients', path: '/coach/clients', message: 'TypeError: x is undefined', detail: 'at Xe (/assets/index-Dk3.js:41:12345)', version: 'abc1234',
  times: 4, people: [RIYA, KABIR], first_at: '2026-12-18T09:12:00.000Z', last_at: '2026-12-19T04:45:00.123456+00:00', fixed_at: null, ...change,
});

test('a problem is named by what happened and the page it happened on', () => {
  for (const [kind, page, title] of [
    ['page', '/coach/clients', "Clients couldn't be shown"],
    ['script', '/coach/clients', 'Something failed on Clients'],
    ['refused', '/coach/clients', 'The database refused something on Clients'],
    ['page', '/coach/today', "Today couldn't be shown"],
    ['refused', '/admin/clients', 'The database refused something on Clients (admin)'],
    ['script', '/admin/payouts', 'Something failed on Payouts'],
    ['page', '/clients/:id/nutrition', "A client's Nutrition couldn't be shown"],
    ['script', '/clients/:id/check-ins', "Something failed on a client's Check-ins"],
    ['page', '/clients/:id', "A client's Overview couldn't be shown"],
    ['script', '/foods', 'Something failed on Food list'],
    ['page', '/some/new-page', "/some/new-page couldn't be shown"],
    ['script', '', 'Something failed on an unknown page'],
  ] as const) assert.equal(problemTitle(row({ kind, page })), title);
});

test('for whom: the latest person by name, and how many others', () => {
  assert.equal(whoWords([RIYA], NAMES), 'Riya Menon');
  assert.equal(whoWords([RIYA, KABIR], NAMES), 'Riya Menon and 1 other');
  assert.equal(whoWords([KABIR, RIYA, GONE], NAMES), 'Kabir Rao and 2 others');
  assert.equal(whoWords([GONE], NAMES), 'Someone', 'whose account is gone');
  assert.equal(whoWords([GONE, RIYA], NAMES), 'Someone and 1 other');
  assert.equal(whoWords([], NAMES), 'Someone');
});

test('how often, and when last', () => {
  assert.deepEqual([1, 2, 40].map(timesWords), ['once', '2 times', '40 times']);
  const now = new Date(2026, 11, 19, 11, 30);
  const said = (...at: [number, number, number, number, number]) => lastWords(new Date(...at).toISOString(), now);
  assert.equal(said(2026, 11, 19, 10, 15), 'today, 10:15');
  assert.equal(said(2026, 11, 18, 23, 50), 'yesterday, 23:50');
  assert.equal(said(2026, 11, 7, 10, 15), 'Mon 7 Dec, 10:15');
  assert.equal(said(2026, 11, 19, 12, 0), 'today, 12:00', 'a computer whose clock is behind');
  assert.equal(lastWords('not a time', now), 'at an unknown time');
});

test('open ones by the latest first, then the fixed ones by when they were marked', () => {
  const [a, b, c, d] = [
    row({ id: 'a', last_at: '2026-12-10T10:00:00Z' }), row({ id: 'b', last_at: '2026-12-19T10:00:00+05:30' }),
    row({ id: 'c', fixed_at: '2026-12-11T10:00:00Z', last_at: '2026-12-10T10:00:00Z' }), row({ id: 'd', fixed_at: '2026-12-12T10:00:00Z', last_at: '2026-12-01T10:00:00Z' }),
  ];
  const { open, fixed } = openAndFixed([a, c, b, d]);
  assert.deepEqual([open.map((r) => r.id), fixed.map((r) => r.id)], [['b', 'a'], ['d', 'c']]);
});

test('the report has no names and no ids', () => {
  const text = reportText(row({ page: '/clients/:id/nutrition', path: `/clients/${ID}/nutrition` }));
  assert.equal(text, [
    'Dawnage dashboard: a problem',
    "A client's Nutrition couldn't be shown",
    'Page: /clients/:id/nutrition',
    'Happened: 4 times, for 2 people. First 2026-12-18 09:12 UTC, last 2026-12-19 04:45 UTC.',
    'Version: abc1234',
    'Message: TypeError: x is undefined',
    'Details:',
    'at Xe (/assets/index-Dk3.js:41:12345)',
  ].join('\n'));
  for (const private_ of [ID, RIYA, KABIR, 'Riya']) assert.ok(!text.includes(private_));
  assert.match(reportText(row({ times: 1, people: [RIYA], detail: null, version: null })), /Happened: once, for 1 person\. First .*\nVersion: unknown\nMessage: TypeError: x is undefined$/);
});

test('the client’s own page, only where the address is one', () => {
  assert.equal(clientOf(`/clients/${ID}/nutrition`), ID);
  assert.equal(clientOf(`/clients/${ID}`), ID);
  for (const path of ['/coach/clients', '/clients/someone', '/clients', '', `https://elsewhere.invalid/clients/${ID}`, `//elsewhere.invalid/clients/${ID}`]) assert.equal(clientOf(path), null, path);
});
