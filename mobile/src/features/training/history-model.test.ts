import { historyDetail, historySections, logSummary } from './history-model';
import type { LogRow } from './useWorkoutHistory';

const v2 = (exercises: { name: string; sets: { weight: string; reps: string; completed: boolean; kind?: string }[] }[]) =>
  JSON.stringify({ version: 2, planDayNumber: 1, exercises: exercises.map((exercise) => ({ tracking: 'weight-reps', ...exercise, sets: exercise.sets.map((set, i) => ({ setNumber: i + 1, rpe: '', ...set })) })) });
const row = (id: string, date: string, content: string | null = null): LogRow => ({ id, date, title: `Workout ${id}`, content });

it('groups by Monday-start week with This week first', () => {
  const today = new Date(2026, 11, 2); // Wednesday 2 December
  const sections = historySections([row('a', '2026-12-01'), row('b', '2026-11-30'), row('c', '2026-11-29'), row('d', '2026-11-24')], today);
  expect(sections.map((section) => [section.label, section.rows.map((item) => item.id)])).toEqual([
    ['This week', ['a', 'b']],
    ['23 November – 29 November', ['c', 'd']],
  ]);
});

it('labels older weeks by their date range', () => {
  const sections = historySections([row('x', '2026-06-01')], new Date(2026, 11, 2));
  expect(sections[0].label).toBe('1 June – 7 June');
  expect(historySections([], new Date(2026, 11, 2))).toEqual([]);
});

it('summarises sets, volume and per-exercise completion', () => {
  const summary = logSummary(v2([
    { name: 'Back squat', sets: [{ weight: '100', reps: '5', completed: true }, { weight: '100', reps: '5', completed: true }, { weight: '105', reps: '3', completed: false }] },
    { name: 'Plank', sets: [{ weight: '', reps: '', completed: true }] },
  ]));
  expect(summary).toEqual({ sets: 3, volume: 1000, text: null, exercises: [{ name: 'Back squat', done: 2, total: 3 }, { name: 'Plank', done: 1, total: 1 }] });
  expect(historyDetail(summary)).toBe('3 sets · 1,000 kg volume');
  expect(historyDetail({ ...summary, volume: 0 })).toBe('3 sets');
  expect(historyDetail({ sets: 0, volume: 0, text: null, exercises: [] })).toBe('No sets completed');
});

it('treats text-only logs as notes', () => {
  const summary = logSummary('Ran 5 km easy.');
  expect(summary).toMatchObject({ text: 'Ran 5 km easy.', sets: 0, exercises: [] });
  expect(historyDetail(summary)).toBe('Notes only');
});
