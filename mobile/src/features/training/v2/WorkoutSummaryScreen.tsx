import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { useAuth } from '@/contexts/AuthContext';
import { DesignScreen } from '@/design';
import { supabase } from '@/lib/supabase';
import { logSummary } from '../history-model';
import type { LogRow } from '../useWorkoutHistory';
import { WorkoutSummaryView, type WorkoutSummaryViewProps } from './WorkoutSummaryView';

/** /(app)/workout-summary?logId=…: one logged workout, full screen with native back. */
export function WorkoutSummaryScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ logId?: string | string[] }>();
  const logId = Array.isArray(params.logId) ? params.logId[0] : params.logId;
  // Under 'workoutLogs', so saving an edit refreshes it; not in the gym-ready pack's allowlist.
  const log = useQuery({
    queryKey: ['workoutLogs', user?.id, 'one', logId],
    queryFn: async (): Promise<LogRow | null> => {
      const { data, error } = await supabase.from('workout_logs').select('id, date, title, content').eq('id', logId!).eq('user_id', user!.id).maybeSingle();
      if (error) throw error;
      return (data as LogRow | null) ?? null;
    },
    enabled: Boolean(user?.id && logId),
  });
  const state: WorkoutSummaryViewProps['state'] = !logId ? { kind: 'missing' }
    : log.isLoading ? { kind: 'loading' }
      : log.isError && !log.data ? { kind: 'error', onRetry: () => { void log.refetch(); } }
        : !log.data ? { kind: 'missing' }
          : { kind: 'ready', title: log.data.title || 'Workout', date: log.data.date, summary: logSummary(log.data.content) };
  return (
    <DesignScreen>
      <WorkoutSummaryView
        state={state}
        onBack={() => router.back()}
        onEdit={() => { if (log.data) router.push({ pathname: '/(app)/logger', params: { date: log.data.date, logId: log.data.id } }); }}
      />
    </DesignScreen>
  );
}
