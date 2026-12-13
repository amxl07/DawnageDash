import { startOfWeek, subDays } from '@/lib/date-fns';

import { localDateString } from '@/lib/dates';
import { parseWorkoutContent } from '@/lib/workout-content';
import { normalizeExerciseName, type ExerciseHistory } from '@/features/workout/workoutSuggestions';
import type { PlanDay, PlanExercise } from '@/hooks/usePlans';

/** Pure shapes and helpers for the gym-ready pack's queries (src/hooks/usePackData.ts). */

export type PackWorkoutDay = { id: string; date: string; planDayNumber: number | null };
/** `from` is the first day the list covers; a date before it is unknown, not empty. */
export type PackWorkoutDays = { from: string; rows: PackWorkoutDay[] };
export type LastSet = { date: string; tracking: 'weight-reps' | 'duration'; weight: string; reps: string; duration: string };

export const packDaysKey = (userId: string | undefined) => ['workoutLogs', userId, 'pack-days'] as const;

/** Monday of last week, so a pack fetched last week still covers the start of this one. */
export function packWindowStart(today: Date = new Date()): string {
  return localDateString(subDays(startOfWeek(today, { weekStartsOn: 1 }), 7));
}

/** The plan day a structured workout recorded, or null for custom and legacy logs. */
export function planDayFromContent(content: unknown): number | null {
  const parsed = parseWorkoutContent(content);
  const day = parsed.kind === 'exercises' && parsed.version === 2 ? parsed.planDayNumber : null;
  return typeof day === 'number' && Number.isInteger(day) && day > 0 ? day : null;
}

/** Workouts the pack knows for a date: undefined when the pack does not cover it (unknown, not empty). */
export function packWorkoutsOn(pack: PackWorkoutDays | undefined, date: string): PackWorkoutDay[] | undefined {
  // Pack data comes from disk: anything malformed counts as unknown, never as an empty day.
  if (!pack || typeof pack.from !== 'string' || !Array.isArray(pack.rows) || date < pack.from) return undefined;
  return pack.rows.filter((row) => row?.date === date);
}

/** Every exercise name a plan can log, including alternatives, normalised. */
export function planExerciseKeys(days: readonly PlanDay[]): string[] {
  const keys = new Set<string>();
  const visit = (exercise: PlanExercise) => {
    const key = normalizeExerciseName(exercise.name);
    if (key) keys.add(key);
    exercise.substitutions?.forEach(visit);
  };
  days.forEach((day) => day.exercises.forEach(visit));
  return [...keys];
}

/** Per plan exercise, the last completed work set of its most recent session (rows newest first). */
export function lastWorkSets(rows: readonly { date: string; content: unknown }[], wanted: readonly string[]): Record<string, LastSet> {
  const open = new Set(wanted);
  const found: Record<string, LastSet> = {};
  for (const row of rows) {
    if (!open.size) break;
    const parsed = parseWorkoutContent(row.content);
    if (parsed.kind !== 'exercises') continue;
    for (const exercise of parsed.exercises) {
      const key = normalizeExerciseName(exercise.name);
      if (!open.has(key)) continue;
      const done = exercise.sets.filter((set) => set.completed && set.kind !== 'warmup');
      const last = done[done.length - 1];
      if (!last) continue;
      found[key] = { date: row.date, tracking: exercise.tracking ?? 'weight-reps', weight: last.weight, reps: last.reps, duration: last.duration ?? '' };
      open.delete(key);
    }
  }
  return found;
}

/** The logger's history shape, built from the pack when the full previous-session read is unavailable. */
export function historyFromLastSets(lastSets: Record<string, LastSet>): ExerciseHistory {
  const byName: ExerciseHistory['byName'] = Object.create(null) as ExerciseHistory['byName'];
  for (const [key, set] of Object.entries(lastSets)) {
    byName[key] = [{ date: set.date, tracking: set.tracking, sets: [{ setNumber: 1, reps: set.reps, weight: set.weight, rpe: '', duration: set.duration, completed: true, kind: 'work' }] }];
  }
  return { byName, names: [] };
}
