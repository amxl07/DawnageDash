import type { WorkoutExercise } from '../workoutReducer';
import type { HistoricalExercise } from '../workoutSuggestions';
import { elapsedSeconds, formatClock, lastTimeText, setViews, targetText } from './loggerModel';

const squat = (sets: Partial<WorkoutExercise['sets'][number]>[]): WorkoutExercise => ({
  id: 'squat', name: 'Back squat', tracking: 'weight-reps',
  sets: sets.map((set, index) => ({ id: `s${index}`, reps: '', weight: '', rpe: '', duration: '', kind: 'work', completed: false, ...set })),
});
const history: HistoricalExercise[] = [{ date: '2026-12-01', tracking: 'weight-reps', sets: [
  { setNumber: 1, reps: '8', weight: '30', rpe: '', completed: true, kind: 'warmup' },
  { setNumber: 2, reps: '8', weight: '60', rpe: '', completed: true },
  { setNumber: 3, reps: '7', weight: '60', rpe: '', completed: true },
] }];

test('clock and elapsed time', () => {
  expect(formatClock(0)).toBe('0:00');
  expect(formatClock(1142)).toBe('19:02');
  expect(formatClock(3725)).toBe('1:02:05');
  expect(elapsedSeconds('2026-12-02T08:00:00.000Z', Date.parse('2026-12-02T08:19:02.400Z'))).toBe(1142);
  expect(elapsedSeconds(undefined, Date.now())).toBeNull();
  expect(elapsedSeconds('2026-12-02T09:00:00.000Z', Date.parse('2026-12-02T08:00:00.000Z'))).toBe(0);
});

test('last time and target read like the design', () => {
  expect(lastTimeText(history)).toBe('60 kg × 8, 7');
  expect(lastTimeText([{ date: 'd', tracking: 'weight-reps', sets: [{ setNumber: 1, reps: '10', weight: '', rpe: '', completed: true }, { setNumber: 2, reps: '8', weight: '', rpe: '', completed: true }] }])).toBe('BW × 10, 8');
  expect(lastTimeText([{ date: 'd', tracking: 'weight-reps', sets: [{ setNumber: 1, reps: '10', weight: '50', rpe: '', completed: true }, { setNumber: 2, reps: '8', weight: '55', rpe: '', completed: true }] }])).toBe('50 kg × 10, 55 kg × 8');
  expect(lastTimeText([{ date: 'd', tracking: 'duration', sets: [{ setNumber: 1, reps: '', weight: '', rpe: '', duration: '45', completed: true }] }])).toBe('45 s');
  expect(lastTimeText([])).toBeNull();
  expect(targetText({ name: 'Squat', sets: 4, reps: '8', restSeconds: 90, warmupSets: 1, substitutions: [] })).toBe('4 × 8 · rest 90 s');
  expect(targetText({ name: 'Wall sit', sets: 3, reps: '', duration: '45 s', warmupSets: 0, substitutions: [] })).toBe('3 × 45 s');
  expect(targetText(undefined)).toBeNull();
});

test('rows: warm-ups say W, the current set is the first undone, placeholders come from last time', () => {
  const rows = setViews(squat([{ kind: 'warmup', weight: '30', reps: '8', completed: true }, {}, {}]), history, undefined);
  expect(rows.map((row) => [row.label, row.current, row.completed])).toEqual([['W', false, true], ['1', true, false], ['2', false, false]]);
  expect(rows[1].primary).toEqual({ text: '60', unit: 'kg', placeholder: true });
  expect(rows[1].secondary).toEqual({ text: '8', unit: 'reps', placeholder: true });
  expect(rows[1].suggestion).toEqual({ weight: '60', reps: '8' });
});

test('best yet only on a completed work set that beats every earlier one', () => {
  const rows = setViews(squat([{ weight: '62.5', reps: '8', completed: true }, { weight: '62.5', reps: '8', completed: true }, { weight: '65', reps: '5' }]), history, undefined);
  expect(rows.map((row) => row.best)).toEqual([true, false, false]);
  expect(setViews(squat([{ weight: '100', reps: '8', completed: true }]), [], undefined)[0].best).toBe(false);
  expect(setViews(squat([{ kind: 'warmup', weight: '100', reps: '8', completed: true }]), history, undefined)[0].best).toBe(false);
});

test('a completed set without weight reads BW', () => {
  const [row] = setViews(squat([{ reps: '12', completed: true, explicitFields: ['weight'] }]), [], undefined);
  expect(row.primary).toEqual({ text: 'BW', unit: 'kg', placeholder: false });
});
