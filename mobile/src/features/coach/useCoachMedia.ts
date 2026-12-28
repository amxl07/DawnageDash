import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { checkedAddress, PHOTO_BATCH_SECONDS, type PhotoUrl } from '@/features/photos/signPhotos';
import { supabaseUrl } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import { COACH_MEDIA_BUCKET, isCoachMediaPath } from '../../../../shared/coach-media';

const MINUTE = 60_000;

/**
 * Addresses of a coach's pictures: signed for an hour, renewed before that, kept in memory only. A picture on its way isn't in it yet;
 * null is one that can't be had: refused, not this coach's, or there is no connection.
 */
export function useCoachMedia(coachId: string | undefined, paths: (string | null)[]): Record<string, PhotoUrl | null> {
  const { user } = useAuth();
  const wanted = coachId ? [...new Set(paths.filter((path): path is string => path !== null))].sort() : [];
  const own = wanted.filter((path) => isCoachMediaPath(path, coachId!));
  const { data, isError, fetchStatus } = useQuery({
    queryKey: ['coach-media', user?.id, coachId, own],
    queryFn: async (): Promise<Record<string, PhotoUrl | null>> => {
      const signed = await supabase.storage.from(COACH_MEDIA_BUCKET).createSignedUrls(own, PHOTO_BATCH_SECONDS);
      // The storage's own words may hold a path or a token.
      if (signed.error || !signed.data) throw new Error('The coach’s pictures can’t be had.');
      return Object.fromEntries(own.map((path) => {
        const entry = signed.data.find((one) => one.path === path);
        const url = entry && !entry.error ? checkedAddress(entry.signedUrl, COACH_MEDIA_BUCKET, path, supabaseUrl) : null;
        return [path, url === null ? null : { url, cacheKey: path }];
      }));
    },
    enabled: Boolean(user?.id && own.length),
    staleTime: 50 * MINUTE,
    refetchInterval: 55 * MINUTE,
    retry: false,
    meta: { persist: false },
  });
  const none = isError || fetchStatus === 'paused';
  const key = wanted.join();
  return useMemo(() => {
    const found: Record<string, PhotoUrl | null> = {};
    for (const path of key ? key.split(',') : []) {
      if (data && path in data) found[path] = data[path];
      else if (none || !own.includes(path)) found[path] = null;
    }
    return found;
    // `own` follows from the key and the coach.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, coachId, data, none]);
}
