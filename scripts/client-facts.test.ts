import assert from 'node:assert/strict';
import { test } from 'node:test';
import { digestionNote, firstName, packageWeek, weightWithChange, whatsappUrl } from '../client/src/lib/client-facts';

test('packageWeek counts weeks from the start date', () => {
  assert.deepEqual(packageWeek('2026-10-20', 6, '2026-12-19'), { week: 9, total: 26 });
  assert.deepEqual(packageWeek('2026-12-19', 3, '2026-12-19'), { week: 1, total: 13 });
  assert.deepEqual(packageWeek('2025-01-01', 3, '2026-12-19'), { week: 13, total: 13 });
  assert.equal(packageWeek(null, 3, '2026-12-19'), null);
});
test('weightWithChange compares with the earliest weight in 30 days', () => {
  const rows = [
    { date: '2026-10-01', morning_weight: 75 },
    { date: '2026-11-25', morning_weight: 70 },
    { date: '2026-12-18', morning_weight: 68.5 },
    { date: '2026-12-19', morning_weight: null },
  ];
  assert.deepEqual(weightWithChange(rows, '2026-12-19'), { latest: 68.5, change: -1.5 });
  assert.deepEqual(weightWithChange(rows.slice(0, 1), '2026-12-19'), { latest: 75, change: null });
  assert.deepEqual(weightWithChange([], '2026-12-19'), { latest: null, change: null });
});
test('whatsappUrl keeps digits only', () => {
  assert.equal(whatsappUrl('+91 98765-43210'), 'https://wa.me/919876543210');
  assert.equal(whatsappUrl(' - '), null);
  assert.equal(whatsappUrl(null), null);
});
test('firstName is the first word, null when there is no name', () => {
  assert.equal(firstName('Asha Rao'), 'Asha');
  assert.equal(firstName('  Asha  '), 'Asha');
  assert.equal(firstName(' '), null);
  assert.equal(firstName(null), null);
});
test('digestionNote lists what the assessment rates 3 or more', () => {
  assert.equal(digestionNote({ v2_digestion: 'Yes', q82: 1, q84: 4, q86: '3', q87: 'Yes' }), 'Bloating 4 of 5, easily upset stomach 3 of 5, constipation');
  assert.equal(digestionNote({ v2_digestion: 'Yes' }), 'Symptoms affect eating or training');
  assert.equal(digestionNote({ v2_digestion: 'No', q84: 5 }), null);   // answers under a "No" are out of date
  assert.equal(digestionNote({ q83: 3 }), 'Fullness long after meals 3 of 5');   // the older assessment had no yes/no question
  assert.equal(digestionNote({ q82: 2, q87: 'No' }), null);
  assert.equal(digestionNote({}), null);
});
