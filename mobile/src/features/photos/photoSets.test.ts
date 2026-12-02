import type { PhotoRow } from '@/hooks/useProgressPhotos';
import { currentSet, poseHistory, weekNumber } from './photoSets';
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const row = (date: string, front: string | null = `u/${date}/front_1.jpg`): PhotoRow =>
  ({ id: date, user_id: 'u', date, front_url: front, back_url: null, side_left_url: null, side_right_url: null });
const ROWS = [row('2026-12-01'), row('2026-11-24', null), row('2026-11-17')];

test('the grid reuses this week’s set and starts a new one for today otherwise', () => {
  expect(currentSet(ROWS, '2026-12-06')).toEqual({ date: '2026-12-01', row: ROWS[0] }); // Sunday, same Monday-first week
  expect(currentSet(ROWS, '2026-12-07')).toEqual({ date: '2026-12-07', row: null });
  expect(currentSet([], '2026-12-07')).toEqual({ date: '2026-12-07', row: null });
});

test('week numbers count from the baseline; a pose’s history is oldest first and skips missing photos', () => {
  expect([weekNumber(ROWS, '2026-11-17'), weekNumber(ROWS, '2026-12-01'), weekNumber(ROWS, '2026-12-07')]).toEqual([0, 2, 3]);
  expect(poseHistory(ROWS, 'front').map((entry) => entry.date)).toEqual(['2026-11-17', '2026-12-01']);
});
