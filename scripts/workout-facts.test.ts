import assert from 'node:assert/strict';
import test from 'node:test';
import { factsLine, logDay, logStats, planName, sessionFacts, setsReps, weekGroups, weekTitle } from '../client/src/lib/workout-facts';
// The phone's own code, read only. Its package is CommonJS, so it comes as one object.
import phone from '../mobile/src/lib/workout-content';

const { countSets, parseWorkoutContent, totalVolume } = phone as unknown as typeof import('../mobile/src/lib/workout-content');

const set = (reps: string, weight: string, rpe = '', extra: object = {}) => ({ reps, weight, rpe, ...extra });
const v2 = (...exercises: object[]) => JSON.stringify({ version: 2, planDayNumber: 1, exercises });
const lift = (sets: object[], name = 'Leg press') => ({ name, tracking: 'weight-reps', sets });
const hold = (sets: object[]) => ({ name: 'Plank', tracking: 'duration', sets });
const done = { completed: true };
const not = { completed: false };

const SAMPLES: Record<string, string> = {
  'only completed sets count': v2(lift([set('10', '20', '7', done), set('10', '22.5', '8', done), set('10', '25', '9', not)])),
  'a completed warm-up counts, as on the phone': v2(lift([set('10', '10', '', { ...done, kind: 'warmup' }), set('8', '40', '', { ...done, kind: 'work' })])),
  'an old list without completed flags': JSON.stringify([{ exercise: 'Squat', sets: [set('10', '40', '6'), set('10', '', ''), set('', '', '')] }]),
  'an old list with completed: false and numbers': JSON.stringify([{ exercise: 'Squat', sets: [set('5', '100', '', not)] }]),
  'an old object list': JSON.stringify([{ Exercise: 'Row', Sets: '3', Reps: '10' }]),
  'a plain note': 'Walked 30 minutes',
  'numbers that are not numbers': v2(lift([set('ten', '20', 'hard', done), set('10', '-15', '12', done), set('2.5', '10', '0', done)])),
  timed: v2(hold([set('', '', '7', { ...done, duration: '45' }), set('', '', '8', { ...done, duration: '45' }), set('', '', '', { ...not, duration: '60' })])),
};

test('sets and volume are the phone’s own numbers, whatever the record’s format', () => {
  for (const [what, content] of Object.entries(SAMPLES)) {
    const phone = parseWorkoutContent(content);
    const web = sessionFacts(content);
    assert.equal(web.sets, phone.kind === 'text' ? 0 : countSets(phone.exercises), what);
    assert.equal(web.volume, phone.kind === 'text' ? 0 : totalVolume(phone.exercises), what);
  }
});

test('the facts in words', () => {
  const line = (key: string) => factsLine(sessionFacts(SAMPLES[key])).join(' · ');
  assert.equal(line('only completed sets count'), '1 exercise · 2 sets · 425 kg · effort 7.5');
  assert.equal(line('a completed warm-up counts, as on the phone'), '1 exercise · 2 sets · 420 kg');
  assert.equal(line('an old list without completed flags'), '1 exercise · 1 set · 400 kg · effort 6');
  assert.equal(line('an old object list'), '1 exercise');
  assert.equal(line('a plain note'), 'Written note only');
  assert.equal(line('timed'), '1 exercise · 2 sets · 1 min 30 s timed · effort 7.5');
  assert.equal(factsLine(sessionFacts(v2(lift([set('10', '20', '7', not)])))).join(' · '), '1 exercise · no sets completed');
  assert.equal(factsLine(sessionFacts(v2(lift([set('15', '162', '6.6', done), set('15', '162', '7', done)])))).join(' · '), '1 exercise · 2 sets · 4,860 kg · effort 6.8');
  assert.equal(factsLine(sessionFacts(null)).join(' · '), 'No exercises recorded');
});

test('weeks run Monday to Sunday, newest first, with the newest day first', () => {
  const logs = [{ date: '2026-12-13' }, { date: '2026-12-14' }, { date: '2026-12-20' }, { date: '2026-11-30' }];
  assert.deepEqual(weekGroups(logs).map((w) => [w.key, w.logs.map((l) => l.date)]), [
    ['2026-12-14', ['2026-12-20', '2026-12-14']],
    ['2026-12-07', ['2026-12-13']],
    ['2026-11-30', ['2026-11-30']],
  ]);
});

test('week and day titles, with the year only when it isn’t this one', () => {
  const today = new Date(2026, 11, 19);
  assert.equal(weekTitle('2026-12-14', 3, today), '14–20 Dec · 3 workouts');
  assert.equal(weekTitle('2026-11-30', 1, today), '30 Nov – 6 Dec · 1 workout');
  assert.equal(weekTitle('2025-12-08', 2, today), '8–14 Dec 2025 · 2 workouts');
  assert.equal(weekTitle('2026-12-28', 2, today), '28 Dec 2026 – 3 Jan 2027 · 2 workouts');
  assert.equal(logDay('2026-12-17', today), 'Thu 17 Dec');
  assert.equal(logDay('2025-12-17', today), 'Wed 17 Dec 2025');
});

test('the last 7 days are today and the six before it; the average counts weeks since the first log', () => {
  const today = new Date(2026, 11, 19, 23, 30);
  const logs = ['2026-12-21', '2026-12-19', '2026-12-13', '2026-12-12', '2026-11-28'].map((date) => ({ date, content: v2(lift([]), lift([])) }));
  assert.deepEqual(logStats(logs, today), { total: 5, last7: 2, perWeek: '1.3', exercises: 10 });
});

test('sets × reps, with what is missing left out', () => {
  assert.equal(setsReps('3', '10-12'), '3 × 10–12');
  assert.equal(setsReps(3, '30 sec'), '3 × 30 sec');
  assert.equal(setsReps(3, ''), '3 sets');
  assert.equal(setsReps(null, '10'), '10 reps');
  assert.equal(setsReps(1, undefined), '1 set');
  assert.equal(setsReps(undefined, undefined), '');
});

test('a plan in words', () => {
  assert.equal(planName({ level: 'Intermediate', workoutType: 'GYM_WORKOUT', subCategory: null, daysPerWeek: 4 }), 'Intermediate · Gym Workout · 4 days');
  assert.equal(planName({ level: 'Beginner', workoutType: 'GYM_WORKOUT', subCategory: '0_EXPERIENCE', daysPerWeek: 3 }), 'Beginner · Gym Workout · 0 Experience · 3 days');
});
