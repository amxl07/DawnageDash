// West of UTC, where reading a date-only text as a moment moves it to the day before.
process.env.TZ = 'America/New_York';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'date-fns';
import { processCheckInHistory } from '../client/src/lib/checkin-utils';
import { hungerWord } from '../client/src/lib/client-overview';
import { chartRows, checkInTiles, digestionWord, groupWeeks, weekName, workoutChip } from '../client/src/lib/check-ins';

const row = (date: string, over: Record<string, unknown> = {}) => ({ id: date, user_id: 'c', date, ...over });
const now = new Date(2026, 11, 19, 10, 0);

test('hunger: the phone’s words, the nearest of 2, 5, 7 and 9, a tie takes the lower', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(hungerWord), ['Low', 'Low', 'Low', 'Normal', 'Normal', 'Normal', 'Hungry', 'Hungry', 'Very hungry', 'Very hungry']);
  assert.equal(hungerWord(null), '—');
});

test('digestion and workout in the phone’s words', () => {
  assert.deepEqual(['none', 'bloated', 'constipated', 'diarrhea', 'Gassy', '', null].map(digestionWord), ['Normal', 'Bloated', 'Constipated', 'Unsettled', 'Gassy', '–', '–']);
  assert.deepEqual(['done', 'Yes', 'cardio_day', 'rest', 'no', 'missed'].map((s) => workoutChip(s)), [
    { label: 'Done', tone: 'success' }, { label: 'Done', tone: 'success' }, { label: 'Cardio', tone: 'brand' },
    { label: 'Rest day', tone: 'neutral' }, { label: 'Not today', tone: 'warning' }, { label: 'Not today', tone: 'warning' },
  ]);
  assert.equal(workoutChip(null), null);
});

test('a date-only text stays on its own day, and a check-in dated ahead of this browser is not left out', () => {
  const history = processCheckInHistory([row('2026-12-17'), row('2026-12-20')], now);
  assert.deepEqual(history.map((d) => [format(d.date, 'yyyy-MM-dd'), d.status]).reverse(),
    [['2026-12-17', 'done'], ['2026-12-18', 'missed'], ['2026-12-19', 'missed'], ['2026-12-20', 'done']]);
});

test('a week is named by its dates', () => {
  const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);
  assert.equal(weekName(d(2026, 12, 13), d(2026, 12, 19), now), '13–19 Dec');
  assert.equal(weekName(d(2026, 11, 29), d(2026, 12, 5), now), '29 Nov – 5 Dec');
  assert.equal(weekName(d(2025, 12, 13), d(2025, 12, 19), now), '13–19 Dec 2025');
  assert.equal(weekName(d(2025, 12, 28), d(2026, 1, 3), now), '28 Dec 2025 – 3 Jan 2026');
  assert.equal(weekName(d(2026, 12, 19), d(2026, 12, 19), now), '19 Dec');
});

test('weeks: seven days from the first check-in, the newest week first, its days oldest to newest, missed days kept', () => {
  const history = processCheckInHistory([row('2026-12-08', { morning_weight: '70', energy_level: 7 }), row('2026-12-10', { morning_weight: 68, energy_level: 8 }), row('2026-12-16')], now);
  const weeks = groupWeeks(history, now);
  assert.deepEqual(weeks.map((w) => [w.name, w.days.length, w.averages.weight]), [['15–19 Dec', 5, null], ['8–14 Dec', 7, 69]]);
  assert.deepEqual(weeks[1].days.map((d) => d.dayNumber), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(weeks[1].averages.energy, 7.5);
  assert.equal(weeks[1].days[1].status, 'missed');
  const trained = processCheckInHistory([row('2026-12-13', { workout_status: 'done' }), row('2026-12-14', { workout_status: 'rest_day' }), row('2026-12-15', { workout_status: 'no' }), row('2026-12-16')], now);
  const [week] = groupWeeks(trained, now);
  assert.deepEqual([week.averages.workoutsDone, week.averages.totalWorkouts], [1, 2]);
});

test('tiles: no data reads “–”, never 0', () => {
  const tiles = checkInTiles([row('2026-12-19', { nutrition_score: null })], 1);
  assert.deepEqual([tiles.nutrition, tiles.performance, tiles.weight.value], ['–', '–', '–']);
  assert.equal(tiles.consistency, '100%');
});

test('tiles: the last 7 check-ins, only the scores that are there, whatever order the rows came in', () => {
  const rows = Array.from({ length: 8 }, (_, i) => row(`2026-12-${String(12 + i).padStart(2, '0')}`, { nutrition_score: i === 0 ? 1 : i === 7 ? null : 7, workout_performance: i === 7 ? 9 : null }));
  const tiles = checkInTiles(rows, 16);
  assert.deepEqual([tiles.nutrition, tiles.performance, tiles.consistency, tiles.days], ['7.0', '9.0', '50%', '8 of 16 days since the first check-in']);
});

test('tiles: the weight change is between the first and the latest check-in that have a weight', () => {
  const change = (first: unknown, last: unknown) => checkInTiles([row('2026-12-10'), row('2026-12-11', { morning_weight: first }), row('2026-12-12', { morning_weight: last }), row('2026-12-13')], 4).weight;
  assert.deepEqual(change('72.3', '68.1'), { value: '−4.2 kg', caption: 'Since the first check-in' });
  assert.equal(change(68, 68.8).value, '+0.8 kg');
  assert.equal(change(68, 68.02).value, 'No change');
  assert.deepEqual(change(68, null), { value: '–', caption: 'Needs two weights' });
});

test('chart: a missing value is a gap, never 0', () => {
  const rows = chartRows(processCheckInHistory([row('2026-12-17', { morning_weight: '68.5', sleep_hours: '7', daily_steps: 8000 }), row('2026-12-19', { morning_weight: 0 })], now));
  assert.deepEqual(rows.map((r) => [r.date, r.weight, r.sleep, r.steps]), [['2026-12-17', 68.5, 7, 8000], ['2026-12-18', null, null, null], ['2026-12-19', null, null, null]]);
  assert.ok(rows.every((r) => Object.values(r).every((v) => v !== 0)));
});
