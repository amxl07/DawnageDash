/** One week of a client's logged meals, the coach's replies to them, and the addresses of their photos. */
import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { MealLog } from "@shared/meal-log";
import { isMealPhotoPath, MEAL_PHOTO_BUCKET } from "@shared/meal-photos";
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
