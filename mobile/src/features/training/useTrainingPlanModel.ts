import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';

import { useUserProfile, useWorkoutPlan, type PlanDay } from '@/hooks/usePlans';
import { usePlanProgress, type PlanDayStatus } from '@/hooks/usePlanProgress';
import { usePlanProvenance } from '@/hooks/usePlanProvenance';
import { useIsOnline } from '@/lib/query-client';
import { weekSessions, type WeekSessions } from './week-sessions';

export type ActivePlan = {
  level: string;
  workoutType: string;
  subCategory: string | null;
  daysPerWeek: number;
};

export function parseActivePlan(value: string | null | undefined): ActivePlan | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ActivePlan>;
    if (!parsed.level || !parsed.workoutType || !parsed.daysPerWeek) return null;
    return { level: parsed.level, workoutType: parsed.workoutType, subCategory: parsed.subCategory ?? null, daysPerWeek: parsed.daysPerWeek };
  } catch {
    return null;
  }
}

export type TrainingPlanError = { key: 'profile' | 'plan' | 'progress'; hasData: boolean; retry: () => void };

export type TrainingPlanModel = {
  /** The same branches the v1 screen renders: a skeleton, nothing (errors only), the empty state, or the plan. */
  phase: 'loading' | 'error' | 'empty' | 'ready';
  source: 'user' | 'template' | 'none';
  pointer: ActivePlan | null;
  days: PlanDay[];
  /** 'unknown' while progress is unconfirmed or for template plans, which can't be started. */
  statusOf: (dayNumber: number) => PlanDayStatus | 'unknown';
  /** Sessions logged this week, with the ones that wait on the phone, as Home counts them. */
  sessionsThisWeek: () => WeekSessions | null;
  /** Today's or the in-progress day, once progress is confirmed. */
  focusedDay: PlanDay | undefined;
  provenance: { hasChanged: boolean; updatedAt: string | null };
  notes: { training: string | null; cardio: string | null; steps: string | null };
  errors: TrainingPlanError[];
  startDay: (day: PlanDay) => void;
};

/** Everything the Training plan derives from its data, shared by v1 and v2 (no visual decisions). */
export function useTrainingPlanModel(): TrainingPlanModel {
  const router = useRouter();
  const profileQuery = useUserProfile();
  const planQuery = useWorkoutPlan();
  const { data: profile } = profileQuery;
  const { data: plan } = planQuery;
  const { hasChanged, markSeen, ready: provenanceReady, updatedAt } = usePlanProvenance(plan?.days);
  const progress = usePlanProgress(plan?.days ?? []);
  const pointer = parseActivePlan(profile?.active_workout_plan);
  const online = useIsOnline();
  // A failed refresh that kept its data (offline in the gym) doesn't stop the plan from working.
  const profileFailed = profileQuery.isError && !profile;
  const planFailed = planQuery.isError && !plan;

  const rendered =
    !profileQuery.isLoading && !planQuery.isLoading && !progress.isLoading && !profileFailed && !planFailed &&
    plan?.source === 'user' && !progress.isError && provenanceReady && Boolean(pointer && plan.days.length);
  useEffect(() => {
    // Seeing the plan clears the "coach updated your plan" marker.
    if (rendered && updatedAt) markSeen();
  }, [rendered, markSeen, updatedAt]);

  const days = plan?.days ?? [];
  const progressReady =
    !profileQuery.isLoading && !profileQuery.isFetching && profileQuery.fetchStatus !== 'paused' && !profileFailed &&
    !planQuery.isLoading && !planQuery.isFetching && planQuery.fetchStatus !== 'paused' && !planFailed &&
    !progress.isLoading && !progress.isFetching && progress.fetchStatus !== 'paused' && !progress.isError;
  const statusOf = (dayNumber: number): PlanDayStatus | 'unknown' =>
    plan?.source !== 'user' || !progressReady ? 'unknown' : progress.statuses[dayNumber] ?? 'upcoming';
  const sessionsThisWeek = () => weekSessions(plan?.source === 'user' ? days : [], progress.isLoading || progress.isError ? null : progress.data.completedDays);
  const focusedDay = plan?.source === 'user' && progressReady
    ? days.find((day) => progress.statuses[day.day_number] === 'today' || progress.statuses[day.day_number] === 'active')
    : undefined;

  const startDay = useCallback((day: PlanDay) => router.push({ pathname: '/(app)/logger', params: { day: String(day.day_number) } }), [router]);
  // Offline, a stale-but-present plan is expected (the gym-ready pack): no "couldn't refresh" card for it.
  const errors: TrainingPlanError[] = [
    ...(profileQuery.isError && (online || !profile) ? [{ key: 'profile' as const, hasData: Boolean(profile), retry: () => { void profileQuery.refetch(); } }] : []),
    ...(planQuery.isError && (online || !plan) ? [{ key: 'plan' as const, hasData: Boolean(plan), retry: () => { void planQuery.refetch(); } }] : []),
    ...(progress.isError ? [{ key: 'progress' as const, hasData: false, retry: () => { void progress.refetch(); } }] : []),
  ];
  const phase: TrainingPlanModel['phase'] =
    (profileQuery.isLoading && !profile) || (planQuery.isLoading && !plan) ? 'loading'
      : (!profile && profileQuery.isError) || (!plan && planQuery.isError) ? 'error'
        : !pointer ? 'empty' : 'ready';

  return {
    phase, source: plan?.source ?? 'none', pointer, days, statusOf, sessionsThisWeek, focusedDay,
    provenance: { hasChanged, updatedAt },
    notes: { training: profile?.training_note ?? null, cardio: profile?.cardio_note ?? null, steps: profile?.steps_note ?? null },
    errors, startDay,
  };
}
