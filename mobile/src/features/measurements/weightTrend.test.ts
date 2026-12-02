import { weightTrend } from './weightTrend';

const row = (date: string, weight: number | string | null) => ({ date, morning_weight: weight });

test('daily takes the last 7 recorded days, oldest first, ignoring the future and impossible values', () => {
  const rows = [
    row('2026-12-02', 72.4), row('2026-12-03', 99), row('2026-12-01', '72.5'), row('2026-11-30', null), row('2026-11-29', 72.8),
    row('2026-11-28', 72.6), row('2026-11-27', 72.7), row('2026-11-26', 72.8), row('2026-11-25', 72.9), row('2026-11-24', 73.0), row('2026-11-23', 5),
  ];
  const { points, change } = weightTrend(rows, 'daily', '2026-12-02');
  expect(points.map((point) => point.value)).toEqual([72.9, 72.8, 72.7, 72.6, 72.8, 72.5, 72.4]);
  expect(points[points.length - 1].label).toBe('Today');
  expect(points[0].label).toBe('25 Nov');
  expect(change).toBeCloseTo(-0.5);
});

test('weekly averages Monday-first weeks and skips empty ones', () => {
  const rows = [
    row('2026-11-30', 72), row('2026-12-02', 73), // week of Mon 30 Nov → 72.5
    row('2026-11-17', 74), row('2026-11-21', 74.4), // week of Mon 16 Nov → 74.2 (week of 23 Nov is empty)
  ];
  const { points, change } = weightTrend(rows, 'weekly', '2026-12-02');
  expect(points.map((point) => [point.key, point.value])).toEqual([['2026-11-16', 74.2], ['2026-11-30', 72.5]]);
  expect(points.map((point) => point.label)).toEqual(['16 Nov', 'This week']);
  expect(change).toBeCloseTo(-1.7);
});

test('monthly labels are month names and keep the last 7 months', () => {
  const rows = Array.from({ length: 9 }, (_, index) => row(`2026-${String(index + 4).padStart(2, '0')}-01`, 80 - index));
  const { points } = weightTrend(rows, 'monthly', '2026-12-02');
  expect(points.map((point) => point.label)).toEqual(['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  expect(points[0].value).toBe(78);
});

test('change is null under two points', () => {
  expect(weightTrend([row('2026-12-01', 72)], 'weekly', '2026-12-02')).toEqual({ points: [expect.objectContaining({ value: 72 })], change: null });
  expect(weightTrend([], 'daily', '2026-12-02')).toEqual({ points: [], change: null });
});
