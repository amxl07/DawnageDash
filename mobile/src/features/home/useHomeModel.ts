import { usePlanProvenance } from '@/hooks/usePlanProvenance';
import { calendarDaysEnding, localDateString, parseLocalDate } from '@/lib/dates';
import { resolveTodayAction } from '@/lib/today-action';
import { resolveProgramStatus } from '@/features/program/program-status';
import { buildWeekRecords } from './selectors';
import { actionReadiness, isBlocked, pendingRecordRoute, prioritizedPending, queuedPlanDays } from './home-state';
import { useHomeData } from './useHomeData';
import { useHomeDate } from './useHomeDate';
import { useHomeLocal } from './useHomeLocal';

/** Everything Home derives from its reads, shared by the v1 and v2 screens. */
export function useHomeModel() {
  const today = useHomeDate();
  const data = useHomeData(today);
  const local = useHomeLocal(today);
  const profile = data.profile.state === 'ready' ? data.profile.data : null;
  const rows = data.checkIns.state === 'ready' ? data.checkIns.data : [];
  const plan = data.plan.state === 'ready' ? data.plan.data : null;
  const provenance = usePlanProvenance(plan?.days);
  const assigned = plan?.source === 'user' ? plan.days : [];
  const pending = prioritizedPending([
    ...(local.data?.checkIns.map((item) => ({ kind: 'check-in' as const, id: item.id, date: item.payload.date, queuedAt: item.queuedAt, failure: item.failure })) ?? []),
    ...(local.data?.workouts.map((item) => ({ kind: 'workout' as const, id: item.id, date: item.date, logId: item.existingLogId, queuedAt: item.queuedAt, failure: item.failure })) ?? []),
  ]);
  const needsAttention = pending.find(isBlocked);
  const pendingDays = queuedPlanDays(local.data?.workouts ?? [], today);
  const logged = [...(data.loggedPlanDays.state === 'ready' ? data.loggedPlanDays.data : []), ...pendingDays];
  const trainingCurrent = data.plan.state === 'ready' && !data.plan.stale && data.loggedPlanDays.state === 'ready' && !data.loggedPlanDays.stale && Boolean(local.data) && !local.isError;
  const nextSession = trainingCurrent ? assigned.find((day) => !logged.includes(day.day_number)) : undefined;
  const queuedToday = local.data?.checkIns.find((item) => item.payload.date === today);
  const ready = actionReadiness({ checkIns: data.checkIns, hasToday: rows.some((row) => row.date === today), hasLocalToday: Boolean(queuedToday),
    hasRecovery: Boolean(local.data?.workoutDraft || local.data?.checkInDraft || needsAttention), localReady: Boolean(local.data) && !local.isError });
  const action = ready ? resolveTodayAction({
    today,
    checkedInToday: rows.some((row) => row.date === today), queuedCheckInToday: Boolean(queuedToday),
    blockedRecord: needsAttention ? { date: needsAttention.date, route: pendingRecordRoute(needsAttention) } : null,
    workoutDraft: local.data?.workoutDraft, checkInDraft: local.data?.checkInDraft,
    hasWorkoutPlan: Boolean(assigned.length), planChanged: data.plan.state === 'ready' && !data.plan.stale && provenance.hasChanged,
    nextPlanDay: trainingCurrent ? nextSession?.day_number ?? null : undefined,
  }) : null;
  const program = resolveProgramStatus({
    today, startDate: profile?.package_start_date,
    checkInDates: rows.map((row) => row.date), pendingDates: local.data?.checkIns.map((item) => item.payload.date) ?? [],
    ready: data.profile.state === 'ready' && profile !== null && !data.profile.stale && !data.profile.refreshing && data.checkIns.state === 'ready' && !data.checkIns.stale && !data.checkIns.refreshing && Boolean(local.data) && !local.isError,
  });
  const sessionInHero = action?.kind === 'open-plan' && typeof action.route === 'object' && action.route.pathname === '/(app)/logger' ? nextSession : undefined;
  const showWelcome = program.kind === 'not-started' && action?.kind === 'check-in';
  const showDailySummary = program.kind === 'active' || program.kind === 'unknown';
  const sunday = parseLocalDate(today);
  sunday.setDate(sunday.getDate() + (7 - sunday.getDay()) % 7);
  const week = buildWeekRecords(calendarDaysEnding(localDateString(sunday), 7), [
    ...rows.map((row) => ({ date: row.date, state: 'synced' as const })),
    ...(local.data?.checkInDraft ? [{ date: local.data.checkInDraft.date, state: 'draft' as const }] : []),
    ...(local.data?.checkIns.map((item) => ({ date: item.payload.date, state: isBlocked(item) ? 'blocked' as const : 'queued' as const })) ?? []),
  ]);
  const refresh = () => { data.refresh(); void local.refetch(); };
  const weeklyIsOptional = !local.data?.weeklyDraft && !local.data?.weeklyDraftError && data.weeklyFeedback.state === 'ready' && !data.weeklyFeedback.stale;
  return { today, data, local, profile, rows, plan, provenance, assigned, pending, needsAttention, pendingDays, logged, trainingCurrent, nextSession, queuedToday, ready, action, program, sessionInHero, showWelcome, showDailySummary, week, refresh, weeklyIsOptional };
}
export type HomeModel = ReturnType<typeof useHomeModel>;
