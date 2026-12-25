/** The reads of a client's measurements and progress photos, shared by the Progress tab and the client's own two pages. */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/** Newest first. */
export function useBodyMeasurements(targetUserId: string | undefined) {
  return useQuery({
    queryKey: ['bodyMeasurements', targetUserId],
    queryFn: async () => {
      if (!targetUserId) return [];

      const { data, error } = await supabase
        .from('body_measurements')
        .select('*')
        .eq('user_id', targetUserId)
        .order('date', { ascending: false });

      if (error) throw error;
      return data;
    },
    enabled: !!targetUserId,
  });
}

/** Newest first. The viewer is part of the key: what one person may see is never shown to the next. */
export function useProgressPhotos(viewerId: string | undefined, targetUserId: string | undefined) {
  return useQuery({
    queryKey: ['weeklyProgressPhotos', viewerId, targetUserId],
    queryFn: async () => {
      if (!targetUserId) return [];

      const { data, error } = await supabase
        .from('weekly_progress_photos')
        .select('*')
        .eq('user_id', targetUserId)
        .order('date', { ascending: false });

      if (error) throw error;
      return data;
    },
    enabled: !!targetUserId && !!viewerId,
  });
}
