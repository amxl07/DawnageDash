import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { localDateString } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import type { DailyCheckIn } from '@/types/db';

/** Today, this week, the weekly report window and Home's 14-day chart all fit in five weeks. */
const RECENT_DAYS = 35;

/**
 * A client's full daily history, oldest first. Only for screens that browse it (history sheet, editor,
 * progress); everyday screens use useRecentCheckIns. Fetched newest first so a server row cap never drops today.
 */
export function useDailyCheckIns(enabled = true) {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['dailyCheckIns', userId],
    queryFn: async (): Promise<DailyCheckIn[]> => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from('daily_check_ins')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as DailyCheckIn[]).reverse();
    },
    enabled: !!userId && enabled,
    staleTime: 1000 * 60 * 5,
  });
}

/** The last five weeks of daily records, oldest first: the tab bar, Home and the weekly report. */
export function useRecentCheckIns() {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['dailyCheckIns', userId, 'recent'],
    queryFn: async (): Promise<DailyCheckIn[]> => {
      if (!userId) return [];
      const from = new Date();
      from.setDate(from.getDate() - RECENT_DAYS);
      const { data, error } = await supabase
        .from('daily_check_ins')
        .select('*')
        .eq('user_id', userId)
        .gte('date', localDateString(from))
        .order('date', { ascending: true });
      if (error) throw error;
      return (data ?? []) as DailyCheckIn[];
    },
    enabled: !!userId,
    staleTime: 1000 * 60 * 5,
  });
}

// Compatibility for existing imports: every measurement observer uses the same
// newest-first query contract. New consumers import useMeasurements directly.
export { useMeasurements as useBodyMeasurementHistory } from './useMeasurements';
