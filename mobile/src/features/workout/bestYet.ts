import { workoutNumber, workoutReps } from '@/lib/workout-content';

/**
 * "Best yet" (decision 7): a completed work set that beats every earlier completed work set of the same
 * exercise by that client. For weight and reps that is lexicographic on (weight, reps): heavier, or the
 * same weight for more reps; an empty weight is bodyweight, 0, and a negative one is assistance (less is
 * better). Timed sets compare duration. It needs at least one earlier session of the exercise. Numbers follow
 * the shared rule (workoutNumber), so this mirrors public.recompute_best_yet (migration 17) exactly.
 */
export type BestYetSet = { tracking: 'weight-reps' | 'duration'; weight: string; reps: string; duration: string; kind?: 'warmup' | 'work'; completed: boolean };

/** [weight, reps] or [duration] to compare, or null when the set can't take part. Same as best_score in SQL. */
function score(set: BestYetSet): number[] | null {
  if (!set.completed || set.kind === 'warmup') return null;
  if (set.tracking === 'duration') {
    const duration = workoutNumber(set.duration);
    return duration === null || duration < 0 || duration > 86400 ? null : [Math.round(duration)];
  }
  const reps = workoutReps(set.reps);
  if (reps === null) return null;
  const weight = set.weight.trim() === '' ? 0 : workoutNumber(set.weight);
  return weight === null ? null : [weight, reps];
}

const beats = (a: number[], b: number[]) => a[0] > b[0] || (a[0] === b[0] && a.length > 1 && a[1] > b[1]);

export function isBestYet(candidate: BestYetSet, earlier: readonly BestYetSet[], hasEarlierSession: boolean): boolean {
  if (!hasEarlierSession) return false;
  const mine = score(candidate);
  if (!mine) return false;
  const others = earlier.filter((set) => set.tracking === candidate.tracking).map(score).filter((value): value is number[] => value !== null);
  return others.every((other) => beats(mine, other));
}
