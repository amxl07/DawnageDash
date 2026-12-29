/** One week of a client's logged meals, the coach's answers to them, and the addresses of their photos. */
import { useCallback, useMemo } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MealLog } from "@shared/meal-log";
import { isMealPhotoPath, MEAL_PHOTO_BUCKET } from "@shared/meal-photos";
import { useAuth } from "@/contexts/AuthContext";
import { readAll } from "@/lib/read-all";
import { supabase } from "@/lib/supabase";
import { withinTime } from "@/lib/time-limit";

export interface MealReply { meal_log_id: string; client_id: string; coach_id: string | null; liked: boolean; body: string | null; updated_at: string }

/** A client logs a meal whenever they like, so what is shown is read again on every visit and when the coach comes back to the window. */
const FRESH = { staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: "always" } as const;
const LIMIT_MS = 20_000;
const REPLY_COLUMNS = "meal_log_id, client_id, coach_id, liked, body, updated_at";

export function useMealLogs(clientId: string, from: string, to: string): { logs: MealLog[] | undefined; replies: Map<string, MealReply> | undefined; failed: boolean; retry: () => void } {
  const logs = useQuery({
    ...FRESH,
    queryKey: ["meal-logs", clientId, from, to],
    queryFn: async () => await readAll((first, last) => supabase.from("meal_logs").select("*")
      .eq("user_id", clientId).gte("date", from).lte("date", to).order("date").order("id").range(first, last)) as unknown as MealLog[],
  });
  const ids = useMemo(() => (logs.data ?? []).map((log) => log.id), [logs.data]);
  const replies = useQuery({
    ...FRESH,
    queryKey: ["meal-replies", clientId, from, ids],
    enabled: ids.length > 0,
    queryFn: async () => await readAll((first, last) => supabase.from("meal_replies").select(REPLY_COLUMNS)
      .eq("client_id", clientId).in("meal_log_id", ids).order("meal_log_id").range(first, last)) as unknown as MealReply[],
    placeholderData: (before, query) => (query?.queryKey[2] === from ? before : undefined),   // one more meal in the week doesn't take the replies away meanwhile
  });
  const answers = useMemo(() => (logs.data && !ids.length ? new Map<string, MealReply>() : replies.data && new Map(replies.data.map((reply) => [reply.meal_log_id, reply]))), [ids, logs.data, replies.data]);

  // What was read before still stands when it can't be read again.
  const unread = [logs, replies].filter((query) => query.isError && query.data === undefined);
  return { logs: logs.data, replies: answers, failed: unread.length > 0, retry: () => { unread.forEach((query) => { void query.refetch(); }); } };
}

/**
 * The coach's answer to a meal: a like, words, or both. Each throws when it isn't saved. They share one row: taking one away keeps the
 * other, and the row goes with the last. Every write names only its own part, so a like and a reply that are sent together don't undo each other.
 */
export function useAnswerMeal(clientId: string): { like: (logId: string, liked: boolean) => Promise<void>; save: (logId: string, body: string) => Promise<void>; remove: (logId: string) => Promise<void> } {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  /** Shows what the database says the row is now, and reads the week's answers again: two answers can arrive in the other order. */
  const answer = useCallback(async (logId: string, work: (signal: AbortSignal) => Promise<MealReply | null>) => {
    const replies = { queryKey: ["meal-replies", clientId] };
    try {
      const row = await withinTime(LIMIT_MS, work);
      await queryClient.cancelQueries(replies);   // a read on its way may not know it yet
      queryClient.setQueriesData<MealReply[]>({ ...replies, predicate: ({ queryKey }) => (queryKey[3] as string[]).includes(logId) },
        (rows) => rows && [...rows.filter((one) => one.meal_log_id !== logId), ...(row ? [row] : [])]);
    } catch (error) {
      void queryClient.invalidateQueries({ queryKey: ["meal-logs", clientId] });   // the client may have taken the meal back
      throw error;
    } finally {
      void queryClient.invalidateQueries(replies);
    }
  }, [clientId, queryClient]);

  const put = useCallback((logId: string, part: { liked: true } | { body: string }) => answer(logId, async (signal) => {
    const { data, error } = await supabase.from("meal_replies").upsert({ meal_log_id: logId, client_id: clientId, coach_id: userId, ...part }, { onConflict: "meal_log_id" })
      .select(REPLY_COLUMNS).abortSignal(signal).single();
    if (error) throw error;
    return data as MealReply;
  }), [answer, clientId, userId]);

  const takeAway = useCallback((logId: string, part: "liked" | "body") => answer(logId, async (signal) => {
    const row = supabase.from("meal_replies");
    const last = part === "liked" ? row.delete().eq("meal_log_id", logId).is("body", null) : row.delete().eq("meal_log_id", logId).is("liked", false);
    const gone = await last.select("meal_log_id").abortSignal(signal);
    if (gone.error) throw gone.error;
    if (gone.data.length) return null;
    const left = await supabase.from("meal_replies").update({ [part]: part === "liked" ? false : null, coach_id: userId }).eq("meal_log_id", logId).select(REPLY_COLUMNS).abortSignal(signal);
    if (left.error) throw left.error;
    if (left.data.length) return left.data[0] as MealReply;
    // Row security says nothing when it refuses. Either it was deleted elsewhere, or it is still there and may not be changed.
    const still = await supabase.from("meal_replies").select("meal_log_id").eq("meal_log_id", logId).abortSignal(signal);
    if (still.error) throw still.error;
    if (still.data.length) throw new Error("not changed");
    return null;
  }), [answer, userId]);

  const like = useCallback((logId: string, liked: boolean) => (liked ? put(logId, { liked }) : takeAway(logId, "liked")), [put, takeAway]);
  const save = useCallback((logId: string, body: string) => put(logId, { body }), [put]);
  const remove = useCallback((logId: string) => takeAway(logId, "body"), [takeAway]);
  return { like, save, remove };
}

/** The day of a client's first logged meal; null without one, undefined while that isn't known. */
export function useFirstMeal(clientId: string): { day: string | null | undefined; failed: boolean } {
  const { data, isError } = useQuery({
    ...FRESH,
    queryKey: ["first-meal", clientId],
    queryFn: async () => {
      const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase.from("meal_logs").select("date").eq("user_id", clientId).order("date").limit(1).abortSignal(signal));
      if (error) throw error;
      return (data[0]?.date as string | undefined) ?? null;
    },
  });
  return { day: data, failed: isError && data === undefined };
}

const AN_HOUR_S = 3600;
const BEFORE_IT_ENDS_MS = 50 * 60_000;
const NONE = new Map<string, string>();

/**
 * One request signs all photos of the week, and again before the addresses run out, while the page is visible. A path isn't in `urls` until
 * it was asked for; "" when there is no address to be had. The addresses are never stored, and never logged.
 */
export function useMealPhotoUrls(clientId: string, paths: string[]): { urls: Map<string, string>; failed: boolean; retry: () => void } {
  const wanted = Array.from(new Set(paths)).sort();
  const { data, isError, refetch } = useQuery({
    queryKey: ["meal-photos", clientId, ...wanted],
    enabled: wanted.length > 0,
    queryFn: async () => {
      const real = wanted.filter((path) => isMealPhotoPath(path, clientId));   // a client can write any text there with their own key
      const { data, error } = real.length ? await withinTime(LIMIT_MS, () => supabase.storage.from(MEAL_PHOTO_BUCKET).createSignedUrls(real, AN_HOUR_S)) : { data: [], error: null };
      if (error) throw new Error("The photos have no address");
      const found = new Map(data.map((one) => [one.path, one.signedUrl]));
      return new Map(wanted.map((path) => [path, found.get(path) || ""]));
    },
    retry: false,
    staleTime: BEFORE_IT_ENDS_MS,
    refetchInterval: BEFORE_IT_ENDS_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: "always",
    gcTime: 0,
    placeholderData: keepPreviousData,   // the photos that are still shown don't blink when another meal is logged
    meta: { persist: false },
  });
  return { urls: data ?? NONE, failed: isError && data === undefined, retry: () => { void refetch(); } };
}
