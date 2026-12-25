import assert from 'node:assert/strict';
import test from 'node:test';

import { claimFacts, claimStart, pastLine, waitingLine } from '../client/src/lib/claim-list.ts';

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

test('what a claim card says of the past', () => {
  assert.equal(pastLine({ package_start_date: null, package_duration: 3 }), 'Had a coach before, never started');
  assert.equal(pastLine({ package_start_date: '2026-03-01', package_duration: null }), 'Uses the app, never had a package');
  assert.equal(pastLine({ package_start_date: null, package_duration: null }), null);
  // A start still to come, with its length: nothing went wrong.
  assert.equal(pastLine({ package_start_date: '2027-01-02', package_duration: 3 }), null);
});

test('claimStart gives today only when there is an old date', () => {
  assert.equal(claimStart({ package_start_date: '2026-03-01' }, '2026-12-25'), '2026-12-25');
  assert.equal(claimStart({ package_start_date: null }, '2026-12-25'), undefined);
  assert.equal(claimStart({}, '2026-12-25'), undefined);
  assert.equal(claimStart({ package_start_date: '2027-01-02' }, '2026-12-25'), undefined, 'a start to come is kept');
});
