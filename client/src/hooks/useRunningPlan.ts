/** One client's running plans, their logged runs and the coach's replies, for the coach's Running view; and the saving of a reply. */
import { useCallback } from "react";
import { format, subDays } from "date-fns";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RunLog, RunningPlan } from "@shared/running-plan";
import { useAuth } from "@/contexts/AuthContext";
import { useToday } from "@/hooks/useToday";
import { readAll } from "@/lib/read-all";
import { supabase } from "@/lib/supabase";
import { withinTime } from "@/lib/time-limit";
import { userRole } from "@/lib/utils";

export interface RunReply { run_log_id: string; client_id: string; coach_id: string | null; body: string; updated_at: string }

/** A client logs a run whenever they like, so what is shown is read again on every visit and when the coach comes back to the window. */
const FRESH = { staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: "always" } as const;
const LIMIT_MS = 20_000;
export const PLANS_KEY = (clientId: string) => ["running-plans", clientId];
export const LOGS_KEY = (clientId: string) => ["run-logs", clientId];
const repliesKey = (clientId: string) => ["run-replies", clientId];
export const PLAN_COLUMNS = "id, user_id, first_monday, weeks, status, ended_on, revision, created_at, updated_at";

export function useRunningPlan(clientId: string) {
  const plans = useQuery({
    ...FRESH,
    queryKey: PLANS_KEY(clientId),
    queryFn: async () => await readAll((from, to) => supabase.from("running_plans").select(PLAN_COLUMNS)
      .eq("user_id", clientId).order("created_at", { ascending: false }).order("id").range(from, to)) as unknown as RunningPlan[],
  });
  const logs = useQuery({
    ...FRESH,
    queryKey: LOGS_KEY(clientId),
    queryFn: async () => await readAll((from, to) => supabase.from("run_logs").select("*")
      .eq("user_id", clientId).order("date").order("id").range(from, to)) as unknown as RunLog[],
  });
  const replies = useQuery({
    ...FRESH,
    queryKey: repliesKey(clientId),
    queryFn: async () => await readAll((from, to) => supabase.from("run_replies").select("run_log_id, client_id, coach_id, body, updated_at")
      .eq("client_id", clientId).order("run_log_id").range(from, to)) as unknown as RunReply[],
  });
  // Strength is counted beside the runs, from the first day of the oldest plan.
  const since = plans.data?.reduce<string | null>((first, plan) => (first === null || plan.first_monday < first ? plan.first_monday : first), null);
  const strength = useQuery({
    ...FRESH,
    queryKey: ["running-strength-days", clientId, since],
    enabled: !!since,
    queryFn: async () => (await readAll((from, to) => supabase.from("workout_logs").select("id, date")
      .eq("user_id", clientId).gte("date", since!).order("date").order("id").range(from, to))).map((row) => String(row.date)),
  });

  // What was read before still stands when it can't be read again.
  const unread = [plans, logs, replies, strength].filter((query) => query.isError && query.data === undefined);
  return {
    plans: plans.data,
    logs: logs.data,
    replies: replies.data,
    strengthDays: since === null ? [] : strength.data,
    failed: unread.length > 0,
    retry: () => { unread.forEach((query) => { void query.refetch(); }); },
  };
}

/** The runs of the last two weeks, and which of them have a reply. */
interface RecentRuns { runs: string[]; answered: string[] }
const ANSWER_DAYS = 14;
const recentKey = (clientId: string) => ["runs-to-answer", clientId];

/** A run logged in the last 14 days has no reply yet. For the client's coach only; false while it is read and when it can't be. */
export function useRunsToAnswer(clientId: string): boolean {
  const { user } = useAuth();
  const since = format(subDays(useToday(), ANSWER_DAYS), "yyyy-MM-dd");
  const { data } = useQuery({
    ...FRESH,
    queryKey: [...recentKey(clientId), since],
    enabled: userRole(user) === "coach",
    queryFn: async (): Promise<RecentRuns> => {
      const logs = await supabase.from("run_logs").select("id, date").eq("user_id", clientId).gte("date", since);
      if (logs.error) throw logs.error;
      const runs = logs.data.map((log) => log.id as string);
      if (!runs.length) return { runs, answered: [] };
      const replies = await supabase.from("run_replies").select("run_log_id").eq("client_id", clientId).in("run_log_id", runs);
      if (replies.error) throw replies.error;
      return { runs, answered: replies.data.map((reply) => reply.run_log_id as string) };
    },
  });
  return !!data && data.runs.some((id) => !data.answered.includes(id));
}

/** The coach's words under a run. Both throw when it isn't saved. Sent twice, a reply is still one. */
export function useSaveReply(clientId: string) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  /** The dot on "Training" goes by what was just saved, and is then read again. */
  const answered = useCallback(async (runLogId: string, now: boolean) => {
    await queryClient.cancelQueries({ queryKey: recentKey(clientId) });
    queryClient.setQueriesData<RecentRuns>({ queryKey: recentKey(clientId) }, (recent) => recent && ({
      ...recent, answered: [...recent.answered.filter((id) => id !== runLogId), ...(now ? [runLogId] : [])],
    }));
    void queryClient.invalidateQueries({ queryKey: recentKey(clientId) });
  }, [clientId, queryClient]);

  const save = useCallback(async (runLogId: string, body: string) => {
    const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase.from("run_replies")
      .upsert({ run_log_id: runLogId, client_id: clientId, coach_id: userId, body }, { onConflict: "run_log_id" })
      .select("run_log_id, client_id, coach_id, body, updated_at").abortSignal(signal).single());
    if (error) throw error;
    await queryClient.cancelQueries({ queryKey: repliesKey(clientId) });   // a read on its way may not know it yet
    queryClient.setQueryData<RunReply[]>(repliesKey(clientId), (rows) => [...(rows ?? []).filter((row) => row.run_log_id !== runLogId), data as RunReply]);
    await answered(runLogId, true);
  }, [answered, clientId, queryClient, userId]);

  const remove = useCallback(async (runLogId: string) => {
    const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase.from("run_replies")
      .delete().eq("run_log_id", runLogId).select("run_log_id").abortSignal(signal));
    if (error) throw error;
    if (!data?.length) {
      // Row security says nothing when it refuses. Either it was deleted elsewhere, or it is still there and may not be.
      await queryClient.refetchQueries({ queryKey: repliesKey(clientId) });
      const left = queryClient.getQueryData<RunReply[]>(repliesKey(clientId)) ?? [];
      if (left.some((row) => row.run_log_id === runLogId)) throw new Error("not deleted");
      return answered(runLogId, false);
    }
    await queryClient.cancelQueries({ queryKey: repliesKey(clientId) });
    queryClient.setQueryData<RunReply[]>(repliesKey(clientId), (rows) => (rows ?? []).filter((row) => row.run_log_id !== runLogId));
    await answered(runLogId, false);
  }, [answered, clientId, queryClient]);

  return { save, remove };
}
