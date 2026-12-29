/** What says who is a current client, besides their check-ins: the workouts, runs and meals they logged lately. */
import { format, subDays } from "date-fns";
import { CURRENT_DAYS, type DatedRow } from "@/lib/coach-roster";
import { readAll } from "@/lib/read-all";
import { supabase } from "@/lib/supabase";

/** The first day that counts. */
export const trainingSince = () => format(subDays(new Date(), CURRENT_DAYS), "yyyy-MM-dd");

/** All three lists or none: with one missing, someone who trains or logs their meals would be called finished. */
export async function readRecentTraining(clientIds: string[]): Promise<DatedRow[]> {
  if (clientIds.length === 0) return [];
  const since = trainingSince();
  const lists = await Promise.all([
    ...["workout_logs", "run_logs"].map((table) => readAll((from, to) => supabase
      .from(table)
      .select("id, user_id, date")
      .in("user_id", clientIds)
      .gte("date", since)
      .order("id")
      .range(from, to))),
    // Several a day for each client, so the database gives only the last day of each.
    readAll((from, to) => supabase.rpc("recent_meals", { p_clients: clientIds, p_since: since }).order("user_id").range(from, to)),
  ]);
  return lists.flat() as unknown as DatedRow[];
}
