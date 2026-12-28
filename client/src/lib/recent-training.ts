/** The training that says who is a current client: the workouts and the runs they logged lately. */
import { format, subDays } from "date-fns";
import { CURRENT_DAYS, type DatedRow } from "@/lib/coach-roster";
import { readAll } from "@/lib/read-all";
import { supabase } from "@/lib/supabase";

/** The first day that counts. */
export const trainingSince = () => format(subDays(new Date(), CURRENT_DAYS), "yyyy-MM-dd");

/** Both lists or neither: with one missing, someone who trains would be called finished. */
export async function readRecentTraining(clientIds: string[]): Promise<DatedRow[]> {
  if (clientIds.length === 0) return [];
  const since = trainingSince();
  const lists = await Promise.all(["workout_logs", "run_logs"].map((table) => readAll((from, to) => supabase
    .from(table)
    .select("id, user_id, date")
    .in("user_id", clientIds)
    .gte("date", since)
    .order("id")
    .range(from, to))));
  return lists.flat() as unknown as DatedRow[];
}
