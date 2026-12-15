import { format, startOfWeek } from '@/lib/date-fns';

import { parseLocalDate } from '@/lib/dates';

export type WeightRange = 'daily' | 'weekly' | 'monthly';
export type WeightPoint = { key: string; label: string; value: number };

const SHOWN = 7;
const round = (value: number) => Math.round(value * 10) / 10;

/**
 * Morning weight for the v2 Measurements chart (Phase 5a Ruling 6): the last 7 recorded days, or the averages of
 * the last 7 Monday-first weeks or calendar months that have a weight. Only recorded values; weights outside
 * 20–400 kg and future dates are ignored, as on Home.
 */
export function weightTrend(rows: readonly { date: string; morning_weight: number | string | null }[], range: WeightRange, today: string): { points: WeightPoint[]; change: number | null } {
  const buckets = new Map<string, number[]>();
  for (const row of rows) {
    const value = row.morning_weight === null ? NaN : Number(row.morning_weight);
    if (row.date > today || !Number.isFinite(value) || value < 20 || value > 400) continue;
    const date = parseLocalDate(row.date);
    const key = range === 'daily' ? row.date : range === 'weekly' ? format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd') : row.date.slice(0, 7);
    buckets.set(key, [...(buckets.get(key) ?? []), value]);
  }
  const current = range === 'daily' ? today : range === 'weekly' ? format(startOfWeek(parseLocalDate(today), { weekStartsOn: 1 }), 'yyyy-MM-dd') : today.slice(0, 7);
  const points = [...buckets.keys()].sort().slice(-SHOWN).map((key) => {
    const values = buckets.get(key)!;
    const label = key === current ? (range === 'daily' ? 'Today' : range === 'weekly' ? 'This week' : format(parseLocalDate(`${key}-01`), 'MMM'))
      : range === 'monthly' ? format(parseLocalDate(`${key}-01`), 'MMM') : format(parseLocalDate(key), 'd MMM');
    return { key, label, value: round(values.reduce((sum, value) => sum + value, 0) / values.length) };
  });
  return { points, change: points.length >= 2 ? round(points[points.length - 1].value - points[0].value) : null };
}
