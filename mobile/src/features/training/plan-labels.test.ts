import type { PlanDay, PlanExercise } from '@/hooks/usePlans';
import { dayCardState, dayTitle, exerciseTargetLabel, warmupLabel, workSetCount } from './plan-labels';

const exercise = (values: Partial<PlanExercise>): PlanExercise => ({ name: 'Back squat', sets: 4, reps: '8', warmupSets: 1, substitutions: [], ...values });
const day = (values: Partial<PlanDay>): PlanDay => ({ id: 'd3', day_number: 3, focus: 'Full body', exercises: [], notes: null, updated_at: null, ...values });

it('dayCardState maps every status', () => {
  expect(dayCardState('complete', 'user')).toBe('done');
  expect(dayCardState('today', 'user')).toBe('next');
  expect(dayCardState('active', 'user')).toBe('active');
  expect(dayCardState('upcoming', 'user')).toBe('later');
  expect(dayCardState('unknown', 'user')).toBe('unknown');
  expect(dayCardState('today', 'template')).toBe('preview');
});

it('exerciseTargetLabel counts work sets only', () => {
  expect(workSetCount(exercise({ sets: 4, warmupSets: 1 }))).toBe(3);
  expect(workSetCount(exercise({ sets: 1, warmupSets: 2 }))).toBe(0);
  expect(exerciseTargetLabel(exercise({ sets: 4, warmupSets: 1, reps: '8' }))).toBe('3 × 8');
});

it('exerciseTargetLabel falls back to duration, then a dash', () => {
  expect(exerciseTargetLabel(exercise({ sets: 3, warmupSets: 0, reps: '', duration: '45 sec' }))).toBe('3 × 45 sec');
  expect(exerciseTargetLabel(exercise({ sets: 3, warmupSets: 0, reps: ' ' }))).toBe('3 × —');
});

it('dayTitle with and without a focus', () => {
  expect(dayTitle(day({}))).toBe('Day 3 — Full body');
  expect(dayTitle(day({ focus: null }))).toBe('Day 3');
  expect(dayTitle(day({ focus: '  ' }))).toBe('Day 3');
});

it('warm-up label is singular or plural, or nothing', () => {
  expect(warmupLabel(exercise({ warmupSets: 1 }))).toBe('1 warm-up set');
  expect(warmupLabel(exercise({ warmupSets: 2 }))).toBe('2 warm-up sets');
  expect(warmupLabel(exercise({ warmupSets: 0 }))).toBeNull();
});
