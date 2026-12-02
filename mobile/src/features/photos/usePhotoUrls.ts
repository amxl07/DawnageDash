import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { supabaseUrl } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import { PHOTO_BUCKET } from '../../../../shared/progress-photos';
import { signPhotoBatch, type PhotoKind, type PhotoUrl } from './signPhotos';

const MINUTE = 60_000;
const NONE: Record<string, PhotoUrl> = {};

/** Signed display URLs for the signed-in user's photos: one request per view and kind, re-signed before the hour is up. Never persisted. */
export function usePhotoUrls(references: readonly (string | null | undefined)[], kind: PhotoKind) {
  const { user } = useAuth();
  const refs = [...new Set(references.filter((value): value is string => Boolean(value)))].sort();
  const query = useQuery({
    queryKey: ['signedProgressPhotos', user?.id, kind, refs],
    queryFn: () => signPhotoBatch(supabase.storage.from(PHOTO_BUCKET), refs, kind, supabaseUrl, user!.id),
    enabled: Boolean(user?.id && refs.length),
    staleTime: 50 * MINUTE,
    refetchInterval: 55 * MINUTE,
    retry: false,
    meta: { persist: false },
  });
  return { urls: query.data ?? NONE, loading: query.isLoading, error: query.isError, refetch: () => void query.refetch() };
}
