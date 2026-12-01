import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { useEffect, useRef } from 'react';

import { clientInfo } from './app-version';

const CACHE_KEY = 'dawnage-query-cache-v1';
const OWNER_KEY = 'dawnage-query-cache-owner';

/** Read models worth showing offline. Signed photo URLs expire; local records are already on the device. */
export const PERSISTED_QUERY_ROOTS = [
  'userProfile', 'workoutPlanDays', 'mealPlan', 'coach', 'dailyCheckIns', 'weeklyCheckIns', 'workoutLogs',
  'bodyMeasurements', 'weeklyProgressPhotos', 'previousWorkoutData', 'homeAssessment', 'onboardingStep',
] as const;

/** Persist anything holding data, including a query whose offline refetch failed (status 'error', data kept). */
export function shouldPersistQuery(query: { queryKey: readonly unknown[]; state: { status: string; data?: unknown } }): boolean {
  return query.state.data !== undefined && (PERSISTED_QUERY_ROOTS as readonly unknown[]).includes(query.queryKey[0]);
}

export const persistOptions = {
  persister: createAsyncStoragePersister({ storage: AsyncStorage, key: CACHE_KEY, throttleTime: 1000 }),
  maxAge: 7 * 24 * 60 * 60 * 1000,
  buster: clientInfo, // a different build never reads an older build's cache
  dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
} satisfies Omit<PersistQueryClientOptions, 'queryClient'>;

/** The app's query client. gcTime matches the persisted cache's lifetime, or unviewed screens drop out of it. */
export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000, gcTime: persistOptions.maxAge } } });
}

/**
 * One account's cached data must never show for another: clear memory and disk on sign-out, on an account
 * switch, and when the app starts signed in as someone other than the cache's recorded owner.
 */
export function usePersistedCacheReset(userId: string | null): void {
  const queryClient = useQueryClient();
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const clear = () => {
      queryClient.clear();
      void AsyncStorage.removeItem(CACHE_KEY).catch(() => undefined);
    };
    const before = previous.current;
    previous.current = userId;
    if (!userId) {
      if (before) clear();
      return;
    }
    if (before && before !== userId) clear();
    void AsyncStorage.getItem(OWNER_KEY)
      .then((owner) => {
        if (owner && owner !== userId && !(before && before !== userId)) clear();
        return AsyncStorage.setItem(OWNER_KEY, userId);
      })
      .catch(() => undefined);
  }, [queryClient, userId]);
}
