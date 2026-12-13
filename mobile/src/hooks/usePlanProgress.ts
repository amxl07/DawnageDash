import { endOfWeek, startOfWeek } from '@/lib/date-fns';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { localDateString } from '@/lib/dates';
import { readOutbox } from '@/lib/outbox';
import { parseWorkoutContent } from '@/lib/workout-content';
import { readWorkoutDraft, type DraftData } from './useWorkoutDraft';
import { planDayFromContent } from '@/features/offline/pack-model';
import { usePackWorkoutDays } from './usePackData';
import type { PlanDay } from './usePlans';

export type PlanDayStatus = 'today' | 'active' | 'complete' | 'upcoming';

type PlanProgress = {
  activeDay: number | null;
  completedDays: readonly number[];
};

type WorkoutLogContent = { content: unknown };

const validPlanDay = (value: number): boolean => Number.isInteger(value) && value > 0;

export function completedPlanDaysFromLogs(logs: readonly WorkoutLogContent[]): number[] {
  const completed = new Set<number>();
  for (const log of logs) {
    const parsed = parseWorkoutContent(log.content);
    if (
      parsed.kind === 'exercises' &&
      parsed.version === 2 &&
      parsed.planDayNumber !== null &&
      parsed.planDayNumber !== undefined &&
      validPlanDay(parsed.planDayNumber)
    ) {
      completed.add(parsed.planDayNumber);
    }
  }
  return [...completed];
}

export function planDayNumberFromDraft(draft: DraftData | null): number | null {
  if (!draft) return null;
  const day = Number(draft.selectedPlanId);
  return validPlanDay(day) ? day : null;
}

export function derivePlanDayStatuses(
  dayNumbers: readonly number[],
  progress: PlanProgress,
): Record<number, PlanDayStatus> {
  const planDays = [...new Set(dayNumbers.filter(validPlanDay))];
  const planDaySet = new Set(planDays);
  const completedDays = new Set(
    progress.completedDays.filter((day) => planDaySet.has(day)),
  );
  const activeDay = progress.activeDay !== null && planDaySet.has(progress.activeDay)
    ? progress.activeDay
    : null;
  const today = activeDay === null
    ? planDays.find((day) => !completedDays.has(day)) ?? null
    : null;

  return Object.fromEntries(
    planDays.map((day) => {
      if (day === activeDay) return [day, 'active'];
      if (completedDays.has(day)) return [day, 'complete'];
      if (day === today) return [day, 'today'];
      return [day, 'upcoming'];
    }),
  ) as Record<number, PlanDayStatus>;
}

export function usePlanProgress(days: readonly PlanDay[]) {
  const { user } = useAuth();
  const [today, setToday] = useState(() => localDateString());
  const todayRef = useRef(today);
  const hasFocused = useRef(false);
  const weekStart = localDateString(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const weekEnd = localDateString(endOfWeek(new Date(), { weekStartsOn: 1 }));

  // Server days come from the gym-ready pack, so a plan opened without signal still knows this week.
  const packDays = usePackWorkoutDays();
  // Phone-only work: today's draft is the active day, and workouts waiting to send count as done.
  const local = useQuery({
    queryKey: ['workoutLogs', user?.id, 'local-progress', today],
    queryFn: async (): Promise<{ activeDay: number | null; queuedDays: number[] }> => {
      if (!user?.id) return { activeDay: null, queuedDays: [] };
      const [draft, queued] = await Promise.all([readWorkoutDraft(user.id, today), readOutbox(user.id)]);
      return {
        activeDay: planDayNumberFromDraft(draft),
        queuedDays: queued.filter((item) => item.date >= weekStart && item.date <= weekEnd)
          .map((item) => planDayFromContent(item.content)).filter((day): day is number => day !== null),
      };
    },
    enabled: Boolean(user?.id),
    networkMode: 'always',
  });
  const refetchRef = useRef(() => Promise.all([packDays.refetch(), local.refetch()]));
  refetchRef.current = () => Promise.all([packDays.refetch(), local.refetch()]);

  useFocusEffect(
    useCallback(() => {
      const focusedDate = localDateString();
      const firstFocus = !hasFocused.current;
      hasFocused.current = true;

      if (focusedDate !== todayRef.current) {
        todayRef.current = focusedDate;
        setToday(focusedDate);
        return;
      }
      if (!firstFocus) void refetchRef.current();
    }, []),
  );

  const serverDays = (packDays.data?.rows ?? [])
    .filter((row) => row.date >= weekStart && row.date <= weekEnd)
    .map((row) => row.planDayNumber)
    .filter((day): day is number => day !== null);
  const progress: PlanProgress = {
    activeDay: local.data?.activeDay ?? null,
    completedDays: [...new Set([...serverDays, ...(local.data?.queuedDays ?? [])])],
  };
  const statuses = derivePlanDayStatuses(days.map((day) => day.day_number), progress);
  // A failed refresh that still has the pack's days is not an error: the plan keeps working offline.
  const serverMissing = packDays.data === undefined;

  return {
    data: progress,
    statuses,
    isLoading: (serverMissing && packDays.isLoading) || local.isLoading,
    isFetching: packDays.isFetching || local.isFetching,
    fetchStatus: packDays.fetchStatus,
    isError: (serverMissing && packDays.isError) || local.isError,
    refetch: () => refetchRef.current(),
  };
}
