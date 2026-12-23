import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useMarkReviewed } from "@/hooks/useWeeklyReviews";
import { useToast } from "@/hooks/use-toast";
import { checkInReview } from "@/lib/coach-roster";
import { latestFirst, sentBy } from "@/lib/client-overview";

export interface WeeklyCheckIn {
  id: string;
  user_id: string;
  created_at: string;
  week_start_date: string | null;
  [answer: string]: string | null | undefined;
}

type Review = { weekly_check_in_id: string };
type Mark = { upTo: string; name: string | null };

const FRESH = { staleTime: 0, refetchOnMount: "always" } as const;

/**
 * One client's weekly check-ins, newest first, and which of them their coach has reviewed. For the coach's tabs only: a client's
 * own page reads the check-ins and never the reviews. `reviewed` is undefined until it is known: a failed read is not "To review".
 */
export function useWeeklyCheckIns(clientId: string) {
  const queryClient = useQueryClient();
  const markReviewed = useMarkReviewed();
  const { toast } = useToast();
  const markKey = ["mark-weekly-reviewed", clientId];
  const checkInsKey = ["clientWeeklyCheckIns", clientId];
  const reviewsKey = ["client-weekly-reviews", clientId];

  const checkIns = useQuery({
    ...FRESH,
    queryKey: checkInsKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("weekly_check_ins").select("*").eq("user_id", clientId).order("created_at", { ascending: false });
      if (error) throw error;
      return latestFirst((data ?? []) as WeeklyCheckIn[]);
    },
  });
  const reviews = useQuery({
    ...FRESH,
    queryKey: reviewsKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("weekly_check_in_reviews").select("weekly_check_in_id").eq("client_id", clientId);
      if (error) throw error;
      return (data ?? []) as Review[];
    },
  });

  const rows = checkIns.data;
  // A mark on its way, from whichever view started it: each open one shows it as made, and none starts another.
  const pending = useMutationState({ filters: { mutationKey: markKey, status: "pending" }, select: (m) => (m.state.variables as Mark).upTo });
  const covered = (upTo: string) => (queryClient.getQueryData<WeeklyCheckIn[]>(checkInsKey) ?? rows ?? []).filter((c) => sentBy(c.created_at, upTo));
  const reviewed = reviews.data
    ? new Set([...reviews.data.map((r) => r.weekly_check_in_id), ...pending.flatMap((upTo) => covered(upTo).map((c) => c.id))])
    : undefined;

  // The handlers are the mutation's own, so they run also when the view that started it has gone.
  const mutation = useMutation({
    mutationKey: markKey,
    mutationFn: ({ upTo }: Mark) => markReviewed(clientId, upTo),
    onSuccess: async (_count, { upTo }) => {
      const marked = covered(upTo).map((c) => ({ weekly_check_in_id: c.id }));
      // Kept here before the mark stops being "on its way", so the chips don't step back while the rows are read.
      await queryClient.cancelQueries({ queryKey: reviewsKey });
      queryClient.setQueryData<Review[]>(reviewsKey, (old) => [...(old ?? []), ...marked]);
      // Today and Clients show what they last read while they read again.
      queryClient.setQueriesData<unknown>({ queryKey: ["coach-client-reviews"] }, (old: unknown) =>
        Array.isArray(old) ? [...old, ...marked.map((r) => ({ ...r, client_id: clientId }))] : old);
      void queryClient.invalidateQueries({ queryKey: reviewsKey });
      void queryClient.invalidateQueries({ queryKey: checkInsKey });
    },
    onError: (_error, { name }) => {
      toast({ title: `Couldn't mark ${name ? `${name}'s` : "the"} check-in reviewed`, description: "Try again in a moment.", variant: "destructive" });
      void queryClient.invalidateQueries({ queryKey: reviewsKey });
    },
  });

  /** Marks this check-in and every older one. Resolves to whether it worked; `name` is the client's, for the message if it didn't. */
  const mark = async (upTo: string, name: string | null): Promise<boolean> => {
    if (queryClient.isMutating({ mutationKey: markKey })) return false;
    return mutation.mutateAsync({ upTo, name }).then(() => true, () => false);
  };

  return {
    checkIns: rows,
    checkInsFailed: checkIns.isError && rows === undefined,
    retryCheckIns: () => { void checkIns.refetch(); },
    reviewed,
    reviewsFailed: reviews.isError && reviews.data === undefined,
    retryReviews: () => { void reviews.refetch(); },
    /** A check-in that is still to be reviewed: the dot on the tab. */
    toReview: !!rows && !!reviewed && rows.some((c) => checkInReview(c.created_at, reviewed.has(c.id), new Date()) === "to_review"),
    marking: pending.length > 0,
    mark,
  };
}
