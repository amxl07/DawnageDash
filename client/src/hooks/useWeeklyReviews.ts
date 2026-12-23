import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

/**
 * Marks a client's weekly check-ins sent at or before `upTo` as reviewed, and returns how many that was. `upTo` is the
 * created_at of the check-in the coach saw, as it was read: a Date would drop its microseconds, and miss that check-in.
 */
export function useMarkReviewed(): (clientId: string, upTo: string) => Promise<number> {
  const queryClient = useQueryClient();
  return useCallback(async (clientId: string, upTo: string) => {
    const { data, error } = await supabase.rpc("mark_weekly_reviewed", { p_client: clientId, p_up_to: upTo });
    if (error) throw new Error(error.message);
    queryClient.invalidateQueries({ queryKey: ["coach-client-reviews"] });
    queryClient.invalidateQueries({ queryKey: ["client-weekly-reviews"] });
    return data as number;
  }, [queryClient]);
}
