import { historyFromLastSets, lastWorkSets, packWindowStart, packWorkoutsOn, planDayFromContent, planExerciseKeys } from './pack-model';
import type { PlanDay, PlanExercise } from '@/hooks/usePlans';

const set = (weight: string, reps: string, extra: Record<string, unknown> = {}) =>
  ({ setNumber: 1, weight, reps, rpe: '', completed: true, kind: 'work', ...extra });
const log = (date: string, exercises: { name: string; sets: unknown[] }[]) =>
  ({ date, content: JSON.stringify({ version: 2, planDayNumber: 1, exercises: exercises.map((e) => ({ tracking: 'weight-reps', ...e })) }) });
const exercise = (name: string, substitutions: PlanExercise[] = []): PlanExercise =>
  ({ name, sets: 3, reps: '8', warmupSets: 0, substitutions });

it('covers this week and last week, from Monday', () => {
  expect(packWindowStart(new Date(2026, 11, 2))).toBe('2026-11-23'); // Wednesday 2 December
  expect(packWindowStart(new Date(2026, 10, 30))).toBe('2026-11-23'); // Monday 30 November
});

it('knows a covered date is empty, and an uncovered date is unknown', () => {
  const pack = { from: '2026-11-23', rows: [{ id: 'a', date: '2026-12-01', planDayNumber: 2 }] };
  expect(packWorkoutsOn(pack, '2026-12-01')).toEqual([pack.rows[0]]);
  expect(packWorkoutsOn(pack, '2026-12-02')).toEqual([]);
  expect(packWorkoutsOn(pack, '2026-11-20')).toBeUndefined();
  expect(packWorkoutsOn(undefined, '2026-12-02')).toBeUndefined();
  expect(packWorkoutsOn([] as never, '2026-12-02')).toBeUndefined();
});

it('reads the plan day only from structured logs', () => {
  expect(planDayFromContent('{"version":2,"planDayNumber":3,"exercises":[]}')).toBe(3);
  expect(planDayFromContent('{"version":2,"planDayNumber":null,"exercises":[]}')).toBeNull();
  expect(planDayFromContent('free text')).toBeNull();
});

it('lists every plan exercise and alternative once, normalised', () => {
  const days = [{ day_number: 1, exercises: [exercise('Back Squat', [exercise(' leg press ')]), exercise('back squat')] }] as PlanDay[];
  expect(planExerciseKeys(days)).toEqual(['back squat', 'leg press']);
});

it('keeps the last completed work set of the newest session per wanted exercise', () => {
  const rows = [
    log('2026-12-01', [{ name: 'Back Squat', sets: [set('20', '10', { kind: 'warmup' }), set('100', '5'), set('105', '3'), set('110', '1', { completed: false })] }]),
    log('2026-11-28', [{ name: 'Back squat', sets: [set('95', '5')] }, { name: 'Bench', sets: [set('60', '8')] }]),
    log('2026-11-25', [{ name: 'Row', sets: [set('50', '10')] }]),
  ];
  expect(lastWorkSets(rows, ['back squat', 'bench'])).toEqual({
    'back squat': { date: '2026-12-01', tracking: 'weight-reps', weight: '105', reps: '3', duration: '' },
    bench: { date: '2026-11-28', tracking: 'weight-reps', weight: '60', reps: '8', duration: '' },
  });
});

it('skips sessions with no completed work set and moves to an older one', () => {
  const rows = [
    log('2026-12-01', [{ name: 'Plank', sets: [set('', '', { completed: false, duration: '60' })] }]),
    log('2026-11-28', [{ name: 'Plank', sets: [set('', '', { duration: '45' })] }]),
  ];
  expect(lastWorkSets(rows, ['plank']).plank).toMatchObject({ date: '2026-11-28', duration: '45' });
});

it('turns last sets into the logger history shape', () => {
  const history = historyFromLastSets({ bench: { date: '2026-11-28', tracking: 'weight-reps', weight: '60', reps: '8', duration: '' } });
  expect(history.byName.bench).toEqual([{ date: '2026-11-28', tracking: 'weight-reps', sets: [{ setNumber: 1, reps: '8', weight: '60', rpe: '', duration: '', completed: true, kind: 'work' }] }]);
});
