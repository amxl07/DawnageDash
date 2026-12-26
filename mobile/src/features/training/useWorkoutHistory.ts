import NetInfo from '@react-native-community/netinfo';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { startOfWeek } from '@/lib/date-fns';
import { useFocusEffect } from 'expo-router/react-navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { rereadAfterWorkout } from '@/lib/after-workout';
import { parseLocalDate } from '@/lib/dates';
import { flushOutbox, readOutbox, type OutboxItem } from '@/lib/outbox';
import { supabase } from '@/lib/supabase';

export type LogRow = { id: string; date: string; title: string | null; content: string | null };

export const HISTORY_PAGE = 30;

export type WorkoutHistoryModel = {
  logs: LogRow[] | undefined;
  total: number;
  thisWeek: number;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
  loadMore: () => void;
  localRecords: OutboxItem[];
  localError: string | null;
  queuedCount: number;
  blockedCount: number;
  reloadLocal: () => void;
};

/** Training history: server pages, workouts saved on this device, and their sync. Shared by v1 and v2. */
export function useWorkoutHistory(): WorkoutHistoryModel {
  const { user } = useAuth();
  const activeUserIdRef = useRef(user?.id);
  activeUserIdRef.current = user?.id;
  const queryClient = useQueryClient();
  const [localRecords, setLocalRecords] = useState<OutboxItem[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const localOwnerIdRef = useRef<string | undefined>(undefined);

  // Newest first, HISTORY_PAGE at a time as the list scrolls; the first page also counts every workout.
  const history = useInfiniteQuery({
    queryKey: ['workoutLogs', user?.id],
    initialPageParam: 0,
    queryFn: async ({ pageParam }: { pageParam: number }): Promise<{ rows: LogRow[]; total: number }> => {
      if (!user?.id) return { rows: [], total: 0 };
      const { data, error, count } = await supabase
        .from('workout_logs')
        .select('id, date, title, content', pageParam === 0 ? { count: 'exact' } : undefined)
        .eq('user_id', user.id)
        .order('date', { ascending: false })
        .order('id', { ascending: false }) // a stable order, so pages never repeat or skip a workout
        .range(pageParam, pageParam + HISTORY_PAGE - 1);
      if (error) throw error;
      return { rows: (data ?? []) as LogRow[], total: count ?? 0 };
    },
    getNextPageParam: (last: { rows: LogRow[]; total: number }, pages: { rows: LogRow[]; total: number }[]) => {
      const loaded = pages.reduce((sum, page) => sum + page.rows.length, 0);
      return last.rows.length === HISTORY_PAGE && loaded < pages[0].total ? loaded : undefined;
    },
    enabled: !!user?.id,
  });
  const { isLoading, isError, refetch } = history;
  const logs = useMemo(() => history.data?.pages.flatMap((page) => page.rows), [history.data]);

  const refreshPending = useCallback(() => {
    const userId = user?.id;
    if (!userId) {
      localOwnerIdRef.current = undefined;
      setLocalRecords([]);
      setLocalError(null);
      return;
    }
    if (localOwnerIdRef.current !== userId) {
      localOwnerIdRef.current = userId;
      setLocalRecords([]);
      setLocalError(null);
    }
    void readOutbox(userId).then((items) => {
      if (activeUserIdRef.current === userId) {
        setLocalRecords(items);
        setLocalError(null);
      }
    }).catch(() => {
      if (activeUserIdRef.current === userId) setLocalError("Couldn't read workouts saved on this device.");
    });
  }, [user?.id]);

  useFocusEffect(refreshPending);
  useEffect(() => {
    refreshPending();
    const flushPending = () => {
      const userId = user?.id;
      if (!userId) return;
      void flushOutbox(userId).then((count) => {
        refreshPending();
        if (count > 0) rereadAfterWorkout(queryClient, userId, true);
      }).catch(refreshPending);
    };
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') flushPending();
    });
    const netSub = NetInfo.addEventListener((state) => {
      if (state.isConnected) flushPending();
    });
    return () => {
      appSub.remove();
      netSub();
    };
  }, [queryClient, refreshPending, user?.id]);

  const metrics = useMemo(() => {
    const all = logs ?? [];
    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    return {
      total: history.data?.pages[0]?.total ?? all.length,
      thisWeek: all.filter((log) => parseLocalDate(log.date) >= weekStart).length,
    };
  }, [history.data, logs]);
  const visibleRecords = localOwnerIdRef.current === user?.id ? localRecords : [];
  const visibleError = localOwnerIdRef.current === user?.id ? localError : null;
  const queuedCount = visibleRecords.filter((item) => item.failure?.retryable !== false).length;
  const blockedCount = visibleRecords.length - queuedCount;


  return {
    logs, total: metrics.total, thisWeek: metrics.thisWeek, isLoading, isError,
    refetch: () => { void refetch(); },
    loadMore: () => { if (history.hasNextPage && !history.isFetchingNextPage) void history.fetchNextPage(); },
    localRecords: visibleRecords, localError: visibleError, queuedCount, blockedCount, reloadLocal: refreshPending,
  };
}
