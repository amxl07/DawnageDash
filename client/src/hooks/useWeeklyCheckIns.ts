import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useMarkReviewed, usePendingMarks } from "@/hooks/useWeeklyReviews";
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

const FRESH = { staleTime: 0, refetchOnMount: "always" } as const;

/**
 * One client's weekly check-ins, newest first, and which of them their coach has reviewed. For the coach's tabs only: a client's
 * own page reads the check-ins and never the reviews. `reviewed` is undefined until it is known: a failed read is not "To review".
 */
export function useWeeklyCheckIns(clientId: string) {
  const markReviewed = useMarkReviewed();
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
    // Reviews have no realtime: one made elsewhere shows when the coach comes back to the tab.
    staleTime: 60_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryKey: reviewsKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("weekly_check_in_reviews").select("weekly_check_in_id").eq("client_id", clientId);
      if (error) throw error;
      return (data ?? []) as Review[];
    },
  });

  const rows = checkIns.data;
  // A mark on its way shows as made in every open view.
  const pending = usePendingMarks(clientId);
  const covered = (upTo: string) => (rows ?? []).filter((c) => sentBy(c.created_at, upTo)).map((c) => c.id);
  const reviewed = reviews.data ? new Set([...reviews.data.map((r) => r.weekly_check_in_id), ...pending.flatMap(covered)]) : undefined;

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
    /** Marks this check-in and every older one. `fullName` is the client's, for the message if it fails. */
    mark: (upTo: string, fullName: string | null) => markReviewed(clientId, upTo, fullName),
  };
}
