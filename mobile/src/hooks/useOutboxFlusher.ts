import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { flushCheckInOutbox } from '@/features/checkin/checkInOutbox';
import { rereadAfterWorkout } from '@/lib/after-workout';
import { flushOutbox } from '@/lib/outbox';
import { supabase } from '@/lib/supabase';

/**
 * App-wide delivery of queued check-ins and workouts on entry, return to foreground and reconnect,
 * whichever screen is open. Concurrent flushes are safe: the outbox coordinates delivery per target.
 */
export function useOutboxFlusher(enabled: boolean) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  useEffect(() => {
    const userId = user?.id;
    if (!enabled || !userId) return;
    const invalidate = (queryKey: unknown[]) => { void queryClient.invalidateQueries({ queryKey }); };
    const flush = () => {
      void flushCheckInOutbox(userId).then((synced) => {
        invalidate(['homeLocalRecords', userId]);
        if (synced > 0) { invalidate(['dailyCheckIns', userId]); invalidate(['userProfile', userId]); }
      }, () => undefined);
      void flushOutbox(userId).then((synced) => {
        if (synced > 0) rereadAfterWorkout(queryClient, userId, true);
      }, () => undefined);
    };
    flush();
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') flush(); });
    const net = NetInfo.addEventListener((state) => { if (state.isConnected) flush(); });
    // A sign-in that renews after an offline start: send what waited, and reload what failed meanwhile.
    const auth = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'TOKEN_REFRESHED') return;
      flush();
      void queryClient.refetchQueries({ predicate: (query) => query.state.status === 'error', type: 'active' });
    });
    return () => { app.remove(); net(); auth.data.subscription.unsubscribe(); };
  }, [enabled, queryClient, user?.id]);
}
