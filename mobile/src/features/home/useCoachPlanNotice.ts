import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

type Notice = { id: string };

/**
 * Decision 8: Home's coach card shows only for an unread `plan_updated` notification (migration 16).
 * Dismissing marks it read and hides the card at once; if that write fails, the card simply returns on the next refresh.
 */
export function useCoachPlanNotice(): { notice: Notice | null; loaded: boolean; dismiss: () => void } {
  const { user } = useAuth();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['notifications', user?.id, 'plan-updated'],
    enabled: Boolean(user?.id),
    queryFn: async (): Promise<Notice | null> => {
      const { data, error } = await supabase.from('notifications').select('id').eq('kind', 'plan_updated').is('read_at', null)
        .order('created_at', { ascending: false }).limit(1);
      if (error) throw error;
      return data?.[0] ? { id: data[0].id } : null;
    },
  });
  const notice = query.data ?? null;
  const dismiss = useCallback(() => {
    if (!notice) return;
    client.setQueryData(['notifications', user?.id, 'plan-updated'], null);
    void supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notice.id);
  }, [client, notice, user?.id]);
  return { notice, loaded: query.data !== undefined, dismiss };
}
