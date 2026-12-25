/** Mark reviewed, for every view that has the button: the Overview, Weekly feedback and the Today cards. */
import { useCallback } from "react";
import { useMutationState, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ToastAction } from "@/components/ui/toast";
import { dismissAbout, toast } from "@/hooks/use-toast";
import { rereadRoster } from "@/hooks/useCoachRoster";
import { keepMarked, markedIds, markFailureWords } from "@/lib/review-marks";
import { sameSignIn } from "@/lib/signed-in";
import { supabase } from "@/lib/supabase";

interface Mark {
  clientId: string;
  /** The created_at of the check-in the coach saw, as it was read: a Date would drop its microseconds, and miss that check-in. */
  upTo: string;
  /** For the message if it fails. */
  fullName: string | null;
}

const markKey = (clientId: string) => ["mark-weekly-reviewed", clientId];

/**
 * Marks the client's weekly check-ins sent at or before `upTo` as reviewed, and resolves to whether that worked. Never a second
 * mark for a client while one runs: then nothing is started, and it resolves to undefined. It needs no view: the message of a
 * failure can start it again from anywhere.
 */
async function markReviewed(queryClient: QueryClient, mark: Mark): Promise<boolean | undefined> {
  const { clientId, upTo, fullName } = mark;
  if (queryClient.isMutating({ mutationKey: markKey(clientId) })) return undefined;
  const about = `mark-reviewed:${clientId}`;
  const stillSignedIn = sameSignIn();
  dismissAbout(about);
  const mutation = queryClient.getMutationCache().build<number, unknown, Mark, unknown>(queryClient, {
    mutationKey: markKey(clientId),
    networkMode: "always",   // without a connection it fails at once, instead of passing for made until the tab is closed
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("mark_weekly_reviewed", { p_client: clientId, p_up_to: upTo });
      if (error) throw error;
      return data as number;
    },
    onSuccess: async () => {
      // Kept before the mark stops being "on its way", so nothing steps back while the reviews are read again.
      await Promise.all([["client-weekly-reviews", clientId], ["coach-client-reviews"]].map((queryKey) => queryClient.cancelQueries({ queryKey })));
      keepMarked(queryClient, clientId, markedIds(queryClient, clientId, upTo));
      dismissAbout(about);
      for (const queryKey of [["coach-client-reviews"], ["client-weekly-reviews"], ["clientWeeklyCheckIns", clientId]]) void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      // It may be refused because the client has moved on to another coach: the reads say.
      void queryClient.invalidateQueries({ queryKey: ["client-weekly-reviews", clientId] });
      rereadRoster(queryClient);
      if (!stillSignedIn()) return;
      toast({
        ...markFailureWords(error, fullName),
        about,
        variant: "destructive",
        duration: Infinity,   // until it is used or closed
        action: <ToastAction className="h-11 min-w-16" altText="Retry marking it reviewed" onClick={() => { void markReviewed(queryClient, mark); }}>Retry</ToastAction>,
      });
    },
  });
  return mutation.execute(mark).then(() => true, () => false);
}

export function useMarkReviewed() {
  const queryClient = useQueryClient();
  return useCallback((clientId: string, upTo: string, fullName: string | null) => markReviewed(queryClient, { clientId, upTo, fullName }), [queryClient]);
}

/** Every mark on its way. */
export function useAllPendingMarks(): { clientId: string; upTo: string }[] {
  return useMutationState({ filters: { mutationKey: ["mark-weekly-reviewed"], status: "pending" }, select: (m) => m.state.variables as Mark });
}

/** The marks on their way for this client, from whichever view started them: the `upTo` of each. */
export function usePendingMarks(clientId: string): string[] {
  return useMutationState({ filters: { mutationKey: markKey(clientId), status: "pending" }, select: (m) => (m.state.variables as Mark).upTo });
}
