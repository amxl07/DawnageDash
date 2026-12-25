import assert from 'node:assert/strict';
import test from 'node:test';

import { programState, splitUnassigned } from '../client/src/lib/program-state.ts';

const today = '2026-12-25';

test('no start date or no length is not started', () => {
  assert.equal(programState({ package_start_date: null, package_duration: 3 }, today), 'not_started');
  assert.equal(programState({ package_start_date: '2026-03-01', package_duration: null }, today), 'not_started');
});

test('the last day still counts', () => {
  assert.equal(programState({ package_start_date: '2026-09-25', package_duration: 3 }, today), 'running');
  assert.equal(programState({ package_start_date: '2026-09-24', package_duration: 3 }, today), 'completed');
});

test('a start to come', () => {
  assert.equal(programState({ package_start_date: '2026-12-26', package_duration: 3 }, today), 'starts_later');
});

test('a package that starts today is running', () => {
  assert.equal(programState({ package_start_date: today, package_duration: 3 }, today), 'running');
});

test('a month too short for the day ends on its last day', () => {
  // 31 August and 6 months: the last day is 28 February.
  assert.equal(programState({ package_start_date: '2026-08-31', package_duration: 6 }, '2027-02-28'), 'running');
  assert.equal(programState({ package_start_date: '2026-08-31', package_duration: 6 }, '2027-03-01'), 'completed');
});

test('splitUnassigned leaves out those with a coach', () => {
  const rows = [
    { id: 'new', coach_id: null }, { id: 'later', coach_id: null, package_start_date: '2027-01-02', package_duration: 3 },
    { id: 'done', coach_id: null, package_start_date: '2026-01-02', package_duration: 3 },
    { id: 'stopped', coach_id: null, package_start_date: '2026-12-01', package_duration: 3 },
    { id: 'coached', coach_id: 'c1', package_start_date: '2026-01-02', package_duration: 3 },
  ];
  const { waiting, finished } = splitUnassigned(rows, today);
  assert.deepEqual(waiting.map((r) => r.id), ['new', 'later']);
  assert.deepEqual(finished.map((r) => r.id), ['done', 'stopped']);
});
