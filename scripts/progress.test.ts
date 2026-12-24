import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measurementRows, partTiles, photoSets, weekName } from '../client/src/lib/progress';

const TODAY = new Date(2026, 11, 19);
const row = (date: string, over: Record<string, unknown> = {}) => ({ date, chest: 90, waist: 80, hips: 99, thighs: 56, arms: 30, ...over });
const tile = (rows: ReturnType<typeof row>[], key: string) => partTiles(rows, TODAY).find((t) => t.key === key)!;

test('the latest value of each part, and its change since the first entry that has it, in any order of rows', () => {
  const rows = [row('2026-12-17', { waist: 80, chest: 92 }), row('2026-11-05', { waist: 83.3, chest: 90.8 }), row('2026-12-03', { waist: 82 })];
  assert.deepEqual(partTiles(rows, TODAY).map((t) => t.label), ['Chest', 'Waist', 'Hips', 'Thighs', 'Arms']);
  assert.deepEqual([tile(rows, 'waist').value, tile(rows, 'waist').caption], ['80 cm', '−3.3 cm since 5 Nov']);
  assert.deepEqual([tile(rows, 'chest').value, tile(rows, 'chest').caption], ['92 cm', '+1.2 cm since 5 Nov']);
  assert.equal(tile(rows, 'arms').caption, 'No change since 5 Nov');
});

test('a part that was not entered is left out of its own first and latest', () => {
  const rows = [row('2026-11-05', { waist: null }), row('2026-11-19', { waist: '84' }), row('2026-12-03', { waist: '82.5' }), row('2026-12-17', { waist: 0 })];
  assert.deepEqual([tile(rows, 'waist').value, tile(rows, 'waist').caption], ['82.5 cm', '−1.5 cm since 19 Nov']);
});

test('a part never entered reads “–”, not 0; one entry says when it was measured; another year is named', () => {
  assert.deepEqual([tile([row('2026-12-17', { hips: null })], 'hips').value, tile([row('2026-12-17', { hips: null })], 'hips').caption], ['–', 'Not measured']);
  assert.equal(tile([row('2026-12-17')], 'waist').caption, 'Measured 17 Dec');
  assert.equal(tile([row('2025-11-05'), row('2026-12-17')], 'waist').caption, 'No change since 5 Nov 2025');
  assert.equal(tile([row('2026-11-05', { waist: 80.04 }), row('2026-12-17', { waist: 80 })], 'waist').caption, 'No change since 5 Nov');
});

test('rows for the chart and table: oldest first, a missing value is null', () => {
  const rows = measurementRows([row('2026-12-17', { hips: '', arms: 'x' }), row('2026-11-05', { thighs: '0' })]);
  assert.deepEqual(rows.map((r) => r.date), ['2026-11-05', '2026-12-17']);
  assert.equal(rows[0].thighs, null);
  assert.deepEqual([rows[1].hips, rows[1].arms, rows[1].waist], [null, null, 80]);
});

test('a week is the package’s week; without a package, or before it, only the date', () => {
  assert.equal(weekName('2026-12-17', '2026-10-20', 6), 'Week 9 · 17 Dec 2026');
  assert.equal(weekName('2026-10-20', '2026-10-20', 6), 'Week 1 · 20 Oct 2026');
  assert.equal(weekName('2026-10-19', '2026-10-20', 6), '19 Oct 2026');
  assert.equal(weekName('2026-12-17', null, 6), '17 Dec 2026');
});

test('photo sets: newest first, the four angles in order, and how many are there', () => {
  const sets = photoSets([
    { id: 'a', date: '2026-11-19', front_url: 'f', back_url: null, side_left_url: null, side_right_url: 'r' },
    { id: 'b', date: '2026-12-17', front_url: 'f', back_url: 'b', side_left_url: 'l', side_right_url: 'r' },
  ]);
  assert.deepEqual(sets.map((s) => [s.id, s.count]), [['b', 4], ['a', 2]]);
  assert.deepEqual(sets[1].photos.map((p) => [p.angle, p.label, p.reference]), [['front', 'Front', 'f'], ['back', 'Back', null], ['left', 'Left', null], ['right', 'Right', 'r']]);
});
