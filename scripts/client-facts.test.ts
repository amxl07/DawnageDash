import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageWeek, weightWithChange, whatsappUrl } from '../client/src/lib/client-facts';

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
