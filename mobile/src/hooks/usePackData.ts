import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { lastWorkSets, packDaysKey, packWindowStart, planDayFromContent, planExerciseKeys, type LastSet, type PackWorkoutDays } from '@/features/offline/pack-model';
import { useMeals } from '@/features/meals/useMeals';
import { useRunning } from '@/features/running/useRunning';
import { useLatestCheckIn } from './useDashboardData';
import { useCoachProfileRows } from './useCoachProfile';
import { useMealPlan, useUserProfile, useWorkoutPlan } from './usePlans';

/**
 * The small server reads kept in the gym-ready pack (see src/lib/gym-pack.ts; pure helpers in features/offline/pack-model.ts), so the plan, a workout
 * and the check-in still work when the gym has no signal. Each one is shaped to stay tiny on disk.
 */

/** This and last week's workout ids and dates: plan progress, and whether a day already has a log. */
export function usePackWorkoutDays() {
  const { user } = useAuth();
  return useQuery({
    queryKey: packDaysKey(user?.id),
    queryFn: async (): Promise<PackWorkoutDays> => {
      const from = packWindowStart();
      const { data, error } = await supabase
        .from('workout_logs')
        .select('id, date, content')
        .eq('user_id', user!.id)
        .gte('date', from)
        .order('date', { ascending: true });
      if (error) throw error;
      return {
        from,
        rows: (data ?? []).map((row) => ({ id: String(row.id), date: String(row.date), planDayNumber: planDayFromContent(row.content) })),
      };
    },
    enabled: Boolean(user?.id),
  });
}


const RECENT_LOGS_FOR_LAST_SETS = 30;

/** "Last time" for the current plan's exercises: one set per exercise, never the full history. */
export function useLastSets() {
  const { user } = useAuth();
  const { data: profile } = useUserProfile();
  const { data: plan } = useWorkoutPlan({ userRowsOnly: true });
  return useQuery({
    queryKey: ['workoutLogs', user?.id, 'last-sets', profile?.active_workout_plan],
    queryFn: async (): Promise<Record<string, LastSet>> => {
      const wanted = planExerciseKeys(plan?.days ?? []);
      if (!wanted.length) return {};
      const { data, error } = await supabase
        .from('workout_logs')
        .select('date, content')
        .eq('user_id', user!.id)
        .order('date', { ascending: false })
        .limit(RECENT_LOGS_FOR_LAST_SETS);
      if (error) throw error;
      return lastWorkSets(data ?? [], wanted);
    },
    enabled: Boolean(user?.id && plan),
  });
}


/**
 * Keeps every pack read fetched and fresh while the client is in the app, so the pack is complete even
 * for screens they haven't opened yet. Mounted once, in the signed-in app layout.
 */
export function useGymReadyPack(): void {
  useUserProfile();
  useCoachProfileRows();
  useWorkoutPlan();
  useWorkoutPlan({ userRowsOnly: true });
  useMealPlan();
  usePackWorkoutDays();
  useLastSets();
  useLatestCheckIn();
  useRunning();
  useMeals();
}
