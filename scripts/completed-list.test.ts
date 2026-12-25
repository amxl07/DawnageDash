import assert from 'node:assert/strict';
import test from 'node:test';

import { completedCards, restartDate, searchCompleted } from '../client/src/lib/completed-list.ts';

const today = '2026-12-25';
const row = (id: string, start: string, months: number, more: Record<string, unknown> = {}) =>
  ({ id, full_name: id, email: `${id}@example.invalid`, package_type: 'elite', package_start_date: start, package_duration: months, ...more });

test('what a card says of the end: finished, or stopped early', () => {
  const [stopped, finished] = completedCards([row('done', '2026-09-12', 3), row('stopped', '2026-12-01', 3)], today);
  assert.equal(finished.ended, 'Finished 12 Dec 2026');
  assert.equal(stopped.ended, 'Stopped early, was due to end 1 Mar 2027');
});

test('a package that ends today has not finished', () => {
  assert.equal(completedCards([row('last-day', '2026-09-25', 3)], today)[0].ended, 'Stopped early, was due to end 25 Dec 2026');
});

test('the most recently finished first, and those who stopped early before them', () => {
  const rows = [row('march', '2025-12-10', 3), row('stopped', '2026-12-01', 3), row('december', '2026-06-20', 6), row('june', '2026-03-04', 3)];
  assert.deepEqual(completedCards(rows, today).map((c) => c.id), ['stopped', 'december', 'june', 'march']);
  assert.deepEqual(rows.map((r) => r.id), ['march', 'stopped', 'december', 'june'], 'the rows it is given keep their order');
});

test('everything a card shows, and what a row lacks', () => {
  const full = row('a', '2026-06-20', 6, { full_name: 'Imran Sheikh', avatar_url: 'https://example.invalid/i.png', phone_number: '+91 98000 00001', profile_data: { goal: 'Lose 8 kg' } });
  assert.deepEqual(completedCards([full], today)[0], {
    id: 'a', name: 'Imran Sheikh', initials: 'IS', avatarUrl: 'https://example.invalid/i.png', email: 'a@example.invalid', goal: 'Lose 8 kg',
    ended: 'Finished 20 Dec 2026', pkg: 'Elite, 6 months', whatsapp: 'https://wa.me/919800000001',
  });
  const bare = { id: 'b', package_start_date: '2026-06-20', package_duration: 1 };
  assert.deepEqual(completedCards([bare], today)[0], {
    id: 'b', name: 'Unknown user', initials: '?', avatarUrl: null, email: null, goal: null, ended: 'Finished 20 Jul 2026', pkg: '1 month', whatsapp: null,
  });
});

test('the packages by the names the dialog gives them, old names too', () => {
  const pkg = (package_type: string) => completedCards([row('a', '2026-06-20', 3, { package_type })], today)[0].pkg;
  assert.equal(pkg('beginner'), 'Student, 3 months');
  assert.equal(pkg('premium'), 'Elite, 3 months');
});

test('a number saved without quotes is still a number to write to', () => {
  assert.equal(completedCards([row('a', '2026-06-20', 3, { phone_number: 919800000001 })], today)[0].whatsapp, 'https://wa.me/919800000001');
});

test('search by name or email, whatever the case', () => {
  const cards = completedCards([row('a', '2026-06-20', 3, { full_name: 'Imran Sheikh', email: 'imran@example.invalid' }), row('b', '2026-06-20', 3, { full_name: 'Tara Bose', email: 'TB@example.invalid' }), { ...row('c', '2026-06-20', 3), full_name: null, email: null }], today);
  const found = (q: string) => searchCompleted(cards, q).map((c) => c.id);
  assert.deepEqual(found('  SHEIKH '), ['a']);
  assert.deepEqual(found('tb@'), ['b']);
  assert.deepEqual(found('zz'), []);
  assert.equal(found('').length, 3);
});

test('who stopped early goes on from their old start date, and who finished starts today', () => {
  assert.equal(restartDate(row('stopped', '2026-12-01', 3), today), '2026-12-01');
  assert.equal(restartDate(row('last-day', '2026-09-25', 3), today), '2026-09-25', 'its last day still counts');
  assert.equal(restartDate(row('done', '2026-09-24', 3), today), today);
  assert.equal(restartDate(row('stopped', '2026-12-01T00:00:00+00:00', 3), today), '2026-12-01');
});
