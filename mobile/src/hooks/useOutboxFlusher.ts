import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { flushCheckInOutbox } from '@/features/checkin/checkInOutbox';
import { flushMealOutbox, subscribeMealDelivery } from '@/features/meals/mealOutbox';
import { afterMealDelivery } from '@/features/meals/useMeals';
import { flushRunOutbox, subscribeRunDelivery } from '@/features/running/runOutbox';
import { afterRunDelivery } from '@/features/running/useRunning';
import { rereadAfterWorkout } from '@/lib/after-workout';
import { flushOutbox } from '@/lib/outbox';
import { supabase } from '@/lib/supabase';

/**
 * App-wide delivery of queued check-ins, workouts, runs and meals on entry, return to foreground and reconnect,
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
      // What becomes of each run and meal comes through the subscriptions below.
      void flushRunOutbox(userId).catch(() => undefined);
      void flushMealOutbox(userId).catch(() => undefined);
    };
    const runs = subscribeRunDelivery((event) => { if (event.userId === userId) afterRunDelivery(queryClient, event); });
    const meals = subscribeMealDelivery((event) => { if (event.userId === userId) afterMealDelivery(queryClient, event); });
    flush();
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') flush(); });
    const net = NetInfo.addEventListener((state) => { if (state.isConnected) flush(); });
    // A sign-in that renews after an offline start: send what waited, and reload what failed meanwhile.
    const auth = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'TOKEN_REFRESHED') return;
      flush();
      void queryClient.refetchQueries({ predicate: (query) => query.state.status === 'error', type: 'active' });
    });
    return () => { runs(); meals(); app.remove(); net(); auth.data.subscription.unsubscribe(); };
  }, [enabled, queryClient, user?.id]);
}
