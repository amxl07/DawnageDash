import type { PlanExercise } from '@/hooks/usePlans';
import type { SetEffort } from '@/lib/workout-content';
import { isBestYet, type BestYetSet } from '../bestYet';
import type { WorkoutExercise, WorkoutSet } from '../workoutReducer';
import { deriveSetSuggestion, type HistoricalExercise, type SetSuggestionValues } from '../workoutSuggestions';

/** m:ss, or h:mm:ss from an hour. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** Seconds since the session started (Ruling 2: from the stored start, so it survives the app being closed). */
export function elapsedSeconds(startedAt: string | undefined, now: number): number | null {
  const start = startedAt ? Date.parse(startedAt) : NaN;
  return Number.isFinite(start) ? Math.max(0, Math.floor((now - start) / 1000)) : null;
}

/** "4 × 8 · rest 90 s" from the plan (inventory §1.7 target line). */
export function targetText(prescription: PlanExercise | undefined): string | null {
  if (!prescription) return null;
  const amount = prescription.reps.trim() || prescription.duration?.trim();
  if (!amount) return null;
  return `${prescription.sets} × ${amount}${prescription.restSeconds ? ` · rest ${prescription.restSeconds} s` : ''}`;
}

const weightText = (weight: string) => (weight.trim() ? `${weight.trim()} kg` : 'BW');

/** "60 kg × 8, 8, 7" from the latest earlier session's completed work sets. */
export function lastTimeText(history: readonly HistoricalExercise[] | undefined): string | null {
  const entry = history?.[0];
  const sets = entry?.sets.filter((set) => set.completed && set.kind !== 'warmup') ?? [];
  if (!entry || !sets.length) return null;
  if (entry.tracking === 'duration') return sets.map((set) => `${set.duration ?? ''} s`).join(', ');
  const weights = new Set(sets.map((set) => set.weight.trim()));
  return weights.size === 1
    ? `${weightText(sets[0].weight)} × ${sets.map((set) => set.reps).join(', ')}`
    : sets.map((set) => `${weightText(set.weight)} × ${set.reps}`).join(', ');
}

export type LoggerValue = { text: string; unit: string; placeholder: boolean };
export type LoggerSetView = {
  id: string;
  /** "W" for a warm-up, else the work-set number. */
  label: string;
  warmup: boolean;
  completed: boolean;
  current: boolean;
  best: boolean;
  /** Weight, or seconds for a timed exercise. */
  primary: LoggerValue;
  /** Reps; null for a timed exercise. */
  secondary: LoggerValue | null;
  effort: SetEffort | null;
  /** What the check would complete the set with when fields are blank (last time, else the plan). */
  suggestion: SetSuggestionValues;
};

const toBest = (tracking: WorkoutExercise['tracking'], set: Pick<WorkoutSet, 'weight' | 'reps' | 'kind' | 'completed'> & { duration?: string }): BestYetSet =>
  ({ tracking, weight: set.weight, reps: set.reps, duration: set.duration ?? '', kind: set.kind, completed: set.completed });

/** The rows of the set table (inventory §1.7 "set-list"), with Best yet worked out from the loaded history (Ruling 5). */
export function setViews(exercise: WorkoutExercise, history: readonly HistoricalExercise[] | undefined, prescription: PlanExercise | undefined): LoggerSetView[] {
  const earlier = (history ?? []).filter((entry) => entry.tracking === exercise.tracking)
    .flatMap((entry) => entry.sets.map((set) => toBest(exercise.tracking, { ...set, kind: set.kind ?? 'work' })));
  const hasEarlierSession = earlier.length > 0;
  const current = exercise.sets.findIndex((set) => !set.completed);
  let workNumber = 0;
  return exercise.sets.map((set, index) => {
    const warmup = set.kind === 'warmup';
    if (!warmup) workNumber += 1;
    const suggestion = deriveSetSuggestion({ exercise, setId: set.id, history, targetReps: prescription?.reps, targetDuration: prescription?.duration })?.values ?? {};
    const value = (own: string, suggested: string | undefined, unit: string, blank: string): LoggerValue =>
      own.trim() ? { text: own.trim(), unit, placeholder: false }
        : suggested ? { text: suggested, unit, placeholder: true }
          : { text: set.completed ? blank : '–', unit, placeholder: !set.completed };
    const before = exercise.sets.slice(0, index).map((candidate) => toBest(exercise.tracking, candidate));
    return {
      id: set.id,
      label: warmup ? 'W' : String(workNumber),
      warmup,
      completed: set.completed,
      current: index === current,
      best: set.completed && isBestYet(toBest(exercise.tracking, set), [...earlier, ...before], hasEarlierSession),
      primary: exercise.tracking === 'duration' ? value(set.duration, suggestion.duration, 'sec', '–') : value(set.weight, suggestion.weight, 'kg', 'BW'),
      secondary: exercise.tracking === 'duration' ? null : value(set.reps, suggestion.reps, 'reps', '–'),
      effort: set.effort ?? null,
      suggestion,
    };
  });
}
