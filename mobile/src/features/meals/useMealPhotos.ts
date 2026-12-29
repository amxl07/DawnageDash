import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { ADDRESS_TIMES, PHOTO_BATCH_SECONDS, signAddresses } from '@/features/photos/signPhotos';
import { calendarDaysEnding, localDateString } from '@/lib/dates';
import { supabaseUrl } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import { isMealPhotoPath, MEAL_PHOTO_BUCKET, MEAL_PHOTO_DAYS } from '../../../../shared/meal-photos';
import { subscribeMealDelivery } from './mealOutbox';
import { find } from './mealPhotoFiles';
import type { ShownMeal } from './useMeals';

/**
 * loading: nobody knows yet. unavailable: it can't be shown now, or it is gone. deleted: it was there for its 60 days.
 * `waits`: it is shown from this device, because it isn't sent yet.
 */
export type MealPhoto = { kind: 'none' | 'loading' | 'there' | 'unavailable' | 'deleted'; url?: string; waits?: true };

/** An address on the server, and when it runs out. */
type Address = { url: string; until: number };
type Asked = { path: string; resolve: (address: Address | null) => void; reject: (reason: unknown) => void };
let asked: Asked[] = [];

async function signAsked(): Promise<void> {
  const now = asked;
  asked = [];
  const until = Date.now() + PHOTO_BATCH_SECONDS * 1000;
  try {
    const addresses = await signAddresses(supabase.storage.from(MEAL_PHOTO_BUCKET), MEAL_PHOTO_BUCKET, now.map(({ path }) => path), supabaseUrl);
    for (const { path, resolve } of now) resolve(addresses[path] === null ? null : { url: addresses[path], until });
  } catch (error) {
    for (const { reject } of now) reject(error);
  }
}

/** null when it isn't there. Those that are asked for at the same moment go in one request, and yet each keeps its own address when another fails. */
const addressOf = (path: string) => new Promise<Address | null>((resolve, reject) => {
  if (!asked.length) setTimeout(() => void signAsked(), 0);
  asked.push({ path, resolve, reject });
});

/**
 * What is known of a photo on the server. An address is good for its hour, whatever became of the last request. One that never came is
 * unavailable from the first failure on: the app tries again by itself every few minutes, and nobody is told "loading" each time.
 */
function onServer({ data, errorUpdateCount, isError }: { data: Address | null | undefined; errorUpdateCount: number; isError: boolean }): { kind: 'there'; url: string } | { kind: 'missing' | 'unavailable' | 'loading' } {
  if (data === null) return { kind: 'missing' };
  if (data && data.until > Date.now()) return { kind: 'there', url: data.url };
  return { kind: isError || (!data && errorUpdateCount > 0) ? 'unavailable' : 'loading' };
}

/** The server deletes the file first and notes it after. */
const isOld = (date: string) => date < calendarDaysEnding(localDateString(), MEAL_PHOTO_DAYS + 1)[0];
const byPath = <Value,>(paths: string[], values: Value[]): Partial<Record<string, Value>> => Object.fromEntries(paths.map((path, index) => [path, values[index]]));

/** An address to show for each photo: the file on the phone while it waits, else signed for an hour and renewed before that. */
export function useMealPhotos(logs: ShownMeal[]): { of: (log: ShownMeal) => MealPhoto; retry: () => void } {
  const { user } = useAuth();
  const owner = user?.id ?? '';
  const queryClient = useQueryClient();
  // Only the client's own: another account may have photos waiting on this phone too.
  const own = logs.filter((log): log is ShownMeal & { photo: string } => log.photo !== null && isMealPhotoPath(log.photo, owner));
  const pathsOf = (some: typeof own) => [...new Set(some.map((log) => log.photo))].sort();

  // A meal that waits may have a new photo, or only a new note. Nothing is kept of a file: it goes as soon as it is sent.
  const unsent = pathsOf(own.filter((log) => log.delivery !== 'synced'));
  const files = useQueries({
    queries: unsent.map((path) => ({ queryKey: ['meal-photos', owner, 'device', path], queryFn: () => find(path), gcTime: 0, meta: { persist: false } })),
    combine: (found) => byPath(unsent, found.map(({ data }) => data)),
  });
  // The meal may wait on with something newer after its photo was sent.
  useEffect(() => subscribeMealDelivery(({ userId, status }) => {
    if (userId === owner && status === 'synced') void queryClient.invalidateQueries({ queryKey: ['meal-photos', owner, 'device'] });
  }), [owner, queryClient]);

  const signed = pathsOf(own.filter((log) => !log.photo_removed_at && !files[log.photo]));
  const addresses = useQueries({
    queries: signed.map((path) => ({
      queryKey: ['meal-photos', owner, 'server', path], queryFn: () => addressOf(path), enabled: !unsent.includes(path) || files[path] === null,
      staleTime: ADDRESS_TIMES.staleTime, retry: false, meta: { persist: false },
      // Without a signal it is tried again soon: what is shown has only minutes left, or there is nothing to show.
      refetchInterval: ({ state }: { state: { status: string } }) => (state.status === 'error' ? 5 * 60_000 : ADDRESS_TIMES.refetchInterval),
      notifyOnChangeProps: 'all' as const,   // so that an address that ran out is looked at when it is asked for again
    })),
    combine: (found) => byPath(signed, found.map(onServer)),
  });

  const of = useCallback((log: ShownMeal): MealPhoto => {
    if (!log.photo) return { kind: 'none' };
    if (!isMealPhotoPath(log.photo, owner)) return { kind: 'unavailable' };
    const file = log.delivery === 'synced' ? null : files[log.photo];
    if (file) return { kind: 'there', url: file, waits: true };
    if (log.photo_removed_at) return { kind: 'deleted' };
    const { kind, ...address } = addresses[log.photo] ?? { kind: 'loading' as const };
    if (kind === 'missing') return { kind: isOld(log.date) ? 'deleted' : 'unavailable' };
    return { kind, ...address };
  }, [addresses, files, owner]);
  const retry = useCallback(() => {
    const queryKey = ['meal-photos', owner];
    // The client asked for these, so they see that it is looked for: it begins as if it had never been tried.
    void queryClient.resetQueries({ queryKey, predicate: ({ state }) => !state.data });
    void queryClient.invalidateQueries({ queryKey, predicate: ({ state }) => Boolean(state.data) });
  }, [owner, queryClient]);
  return { of, retry };
}
