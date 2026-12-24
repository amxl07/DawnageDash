import assert from 'node:assert/strict';
import test from 'node:test';

import { claimFacts, waitingLine } from '../client/src/lib/claim-list.ts';

const row = { id: 'w1', full_name: 'Nisha Pillai', email: 'nisha@example.invalid', avatar_url: null, created_at: '2026-12-12T09:00:00Z', country: 'India', package_type: 'elite', profile_data: { goal: 'Lose 8 kg' } };

test('the waiting count in words', () => {
  assert.equal(waitingLine(0), 'Nobody is waiting for a coach');
  assert.equal(waitingLine(1), '1 client is waiting for a coach');
  assert.equal(waitingLine(3), '3 clients waiting for a coach');
});

test('what a card shows of a row', () => {
  assert.deepEqual(claimFacts(row), {
    name: 'Nisha Pillai', initials: 'NP', avatarUrl: null, email: 'nisha@example.invalid', country: 'India', joined: '12 Dec 2026', goal: 'Lose 8 kg', packageType: 'elite',
  });
});

test('what a row lacks is left out, not made up', () => {
  assert.deepEqual(claimFacts({ id: 'w2' }), {
    name: 'Unknown user', initials: '?', avatarUrl: null, email: null, country: null, joined: null, goal: null, packageType: null,
  });
  assert.equal(claimFacts({ ...row, package_type: null }).packageType, null);
  assert.equal(claimFacts({ ...row, package_type: 'mystery' }).packageType, null);
  assert.equal(claimFacts({ ...row, created_at: 'not a date' }).joined, null);
});

test('an old package name is shown as the package it became', () => {
  assert.equal(claimFacts({ ...row, package_type: 'premium' }).packageType, 'elite');
});
