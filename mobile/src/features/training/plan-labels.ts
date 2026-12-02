import type { PlanDay, PlanExercise } from '@/hooks/usePlans';
import type { PlanDayStatus } from '@/hooks/usePlanProgress';

/** How a v2 plan-day card looks: logged, up next, in progress, later this week, unconfirmed, or a template preview. */
export type DayCardState = 'done' | 'next' | 'active' | 'later' | 'unknown' | 'preview';

export function dayCardState(status: PlanDayStatus | 'unknown', source: 'user' | 'template' | 'none'): DayCardState {
  if (source === 'template') return 'preview';
  switch (status) {
    case 'complete': return 'done';
    case 'today': return 'next';
    case 'active': return 'active';
    case 'upcoming': return 'later';
    default: return 'unknown';
  }
}

/** "Day 3 — Full body", or "Day 3" without a focus. */
export function dayTitle(day: PlanDay): string {
  return day.focus?.trim() ? `Day ${day.day_number} — ${day.focus.trim()}` : `Day ${day.day_number}`;
}

/** A plan's set count includes its warm-ups (as the v1 exercise sheet reads it). */
export function workSetCount(exercise: PlanExercise): number {
  return Math.max(0, exercise.sets - exercise.warmupSets);
}

/** "3 × 8", "3 × 45 sec", or "3 × —" when neither reps nor a duration is listed. */
export function exerciseTargetLabel(exercise: PlanExercise): string {
  const target = exercise.reps.trim() || exercise.duration?.trim() || '—';
  return `${workSetCount(exercise)} × ${target}`;
}

export function warmupLabel(exercise: PlanExercise): string | null {
  if (exercise.warmupSets <= 0) return null;
  return `${exercise.warmupSets} warm-up ${exercise.warmupSets === 1 ? 'set' : 'sets'}`;
}
