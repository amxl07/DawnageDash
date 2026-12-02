/**
 * "Best yet" (decision 7): a completed work set that beats every earlier completed work set of the same
 * exercise by that client. For weight and reps that is lexicographic on (weight, reps): heavier, or the
 * same weight for more reps; an empty weight is bodyweight, 0. Timed sets compare duration. It needs at
 * least one earlier session of the exercise. Mirrors public.recompute_best_yet (migration 17).
 */
export type BestYetSet = { tracking: 'weight-reps' | 'duration'; weight: string; reps: string; duration: string; kind?: 'warmup' | 'work'; completed: boolean };

const number = (value: string): number | null => {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
};

/** [weight, reps] or [duration] to compare, or null when the set can't take part. */
function score(set: BestYetSet): number[] | null {
  if (!set.completed || set.kind === 'warmup') return null;
  if (set.tracking === 'duration') {
    const duration = number(set.duration);
    return duration === null ? null : [duration];
  }
  const reps = number(set.reps);
  if (reps === null) return null;
  const weight = set.weight.trim() === '' ? 0 : number(set.weight);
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
