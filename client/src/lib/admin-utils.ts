/** What the admin's pages read. What they work out from it is in admin-coaches, admin-clients and admin-overview. */
import { format, startOfDay, subDays } from "date-fns";
import { CURRENT_DAYS, LOADED_DAYS } from "@/lib/coach-roster";
import { readAll } from "@/lib/read-all";
import { supabase } from "@/lib/supabase";

// Fetch all coaches
export async function fetchAllCoaches() {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("role", "coach")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

// Fetch all clients
export async function fetchAllClients() {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("role", "client")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

// Fetch check-ins for a set of client IDs (last 60 days)
export async function fetchCheckInsForClients(clientIds: string[]) {
  if (clientIds.length === 0) return [];
  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
  const isoDate = sixtyDaysAgo.toISOString().split("T")[0];
  // Every page of it: one read stops at 1000 rows.
  return await readAll((from, to) => supabase
    .from("daily_check_ins")
    .select("id, user_id, date, nutrition_score, morning_weight, workout_status")
    .in("user_id", clientIds)
    .gte("date", isoDate)
    .order("id")
    .range(from, to)) as any[];
}

// Fetch weekly check-ins for a set of client IDs
export async function fetchWeeklyCheckInsForClients(clientIds: string[]) {
  if (clientIds.length === 0) return [];
  return await readAll((from, to) => supabase
    .from("weekly_check_ins")
    .select("id, user_id, created_at, joint_pain, missed_sessions, recovery_issues, training_progress, nutrition_adherence, enjoying_training, enjoying_meals")
    .in("user_id", clientIds)
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, to)) as any[];
}

// The weekly check-ins that say who is a current client: when each came, and nothing of what it says
export async function fetchRecentWeeklyForClients(clientIds: string[]) {
  if (clientIds.length === 0) return [];
  // From the start of that day here. A bare date would be midnight in London, and leave out that day's first hours in India.
  const since = startOfDay(subDays(new Date(), LOADED_DAYS)).toISOString();
  return await readAll((from, to) => supabase
    .from("weekly_check_ins")
    .select("id, user_id, created_at")
    .in("user_id", clientIds)
    .gte("created_at", since)
    .order("id")
    .range(from, to)) as any[];
}

// The workouts that say who is a current client
export async function fetchRecentWorkoutsForClients(clientIds: string[]) {
  if (clientIds.length === 0) return [];
  const since = format(subDays(new Date(), CURRENT_DAYS), "yyyy-MM-dd");
  return await readAll((from, to) => supabase
    .from("workout_logs")
    .select("id, user_id, date")
    .in("user_id", clientIds)
    .gte("date", since)
    .order("id")
    .range(from, to)) as any[];
}

// Fetch body measurements for a set of client IDs
export async function fetchMeasurementsForClients(clientIds: string[]) {
  if (clientIds.length === 0) return [];
  return await readAll((from, to) => supabase
    .from("body_measurements")
    .select("id, user_id, date")
    .in("user_id", clientIds)
    .order("date", { ascending: false })
    .order("id")
    .range(from, to)) as any[];
}

// Fetch progress photos for a set of client IDs
export async function fetchPhotosForClients(clientIds: string[]) {
  if (clientIds.length === 0) return [];
  return await readAll((from, to) => supabase
    .from("weekly_progress_photos")
    .select("id, user_id, date")
    .in("user_id", clientIds)
    .order("date", { ascending: false })
    .order("id")
    .range(from, to)) as any[];
}

// Group array records by a key field
export function groupByField<T extends Record<string, any>>(
  records: T[],
  field: string
): Record<string, T[]> {
  const map: Record<string, T[]> = {};
  records.forEach((r) => {
    const key = r[field];
    if (!key) return;
    if (!map[key]) map[key] = [];
    map[key].push(r);
  });
  return map;
}

// Fetch all coach_client_history records
export async function fetchCoachClientHistory() {
  return await readAll((from, to) => supabase
    .from("coach_client_history")
    .select("*")
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, to)) as any[];
}
