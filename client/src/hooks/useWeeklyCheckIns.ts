import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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

const FRESH = { staleTime: 0, refetchOnMount: "always" } as const;

/**
 * One client's weekly check-ins, newest first, and which of them their coach has reviewed. For the coach's tabs only: a client's
 * own page reads the check-ins and never the reviews. `reviewed` is undefined until it is known: a failed read is not "To review".
 */
export function useWeeklyCheckIns(clientId: string) {
  const queryClient = useQueryClient();
  const markReviewed = useMarkReviewed();
  const { toast } = useToast();
  const [marking, setMarking] = useState(false);
  const running = useRef(false);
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

  const reviewed = reviews.data ? new Set(reviews.data.map((r) => r.weekly_check_in_id)) : undefined;
  const rows = checkIns.data;

  /** Marks this check-in and every older one. The chips change at once and go back if it fails. Resolves to whether it worked. */
  const mark = async (upTo: string): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setMarking(true);
    const covered = (rows ?? []).filter((c) => sentBy(c.created_at, upTo)).map((c) => ({ weekly_check_in_id: c.id }));
    await queryClient.cancelQueries({ queryKey: reviewsKey });
    const before = queryClient.getQueryData<Review[]>(reviewsKey);
    queryClient.setQueryData<Review[]>(reviewsKey, [...(before ?? []), ...covered]);
    try {
      await markReviewed(clientId, upTo);
      // Today and Clients show what they last read while they read again.
      queryClient.setQueriesData<unknown>({ queryKey: ["coach-client-reviews"] }, (old: unknown) =>
        Array.isArray(old) ? [...old, ...covered.map((r) => ({ ...r, client_id: clientId }))] : old);
      queryClient.invalidateQueries({ queryKey: checkInsKey });
      return true;
    } catch {
      queryClient.setQueryData(reviewsKey, before);
      queryClient.invalidateQueries({ queryKey: reviewsKey });
      toast({ title: "Couldn't mark it reviewed", description: "Try again in a moment.", variant: "destructive" });
      return false;
    } finally {
      running.current = false;
      setMarking(false);
    }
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
    marking,
    mark,
  };
}
