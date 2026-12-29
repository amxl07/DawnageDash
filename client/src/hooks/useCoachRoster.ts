/** A coach's whole roster: the reads, kept up to date over realtime, and the model of each client built from them. */
import { useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { supabase } from "@/lib/supabase";
import { readAll } from "@/lib/read-all";
import { readRecentTraining } from "@/lib/recent-training";
import { buildRosterEntry, rosterCounts, rosterWeek, type RosterEntry } from "@/lib/coach-roster";
import { rosterInputs, rosterState, takenOn, withPending, type RosterRows, type Shown } from "@/lib/roster-reads";
import { useToday } from "@/hooks/useToday";
import { useAllPendingMarks } from "@/hooks/useWeeklyReviews";

const TABLES = [
  ["daily_check_ins", "coach-client-checkins"],
  ["users", "coach-clients"],
  ["weekly_check_ins", "coach-client-weekly"],
  ["body_measurements", "coach-client-measurements"],
  ["weekly_progress_photos", "coach-client-photos"],
  ["workout_logs", "coach-client-workouts"],
  ["run_logs", "coach-client-workouts"],
] as const;
const REVIEWS = "coach-client-reviews";
const KEYS = Array.from(new Set<string>([...TABLES.map(([, key]) => key), REVIEWS]));

/** Has every list of the roster read again. */
export function rereadRoster(queryClient: QueryClient) {
  KEYS.forEach((key) => { queryClient.invalidateQueries({ queryKey: [key] }); });
}

/** The app keeps what it read for good, and a roster goes stale: every visit reads it again. */
const FRESH = { staleTime: 0, refetchOnMount: "always" } as const;
/** For what realtime doesn't tell: coming back to the tab reads it again too, at most once a minute. */
const ON_RETURN = { staleTime: 60_000, refetchOnWindowFocus: true } as const;

/** Changes to the roster's tables make it read again. */
function useRosterRealtime(coachId: string | null) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!coachId) return;
    const reread = (key: string) => { queryClient.invalidateQueries({ queryKey: [key] }); };
    // Changes made while the socket was down (e.g. laptop asleep) were never delivered; refetch on rejoin.
    const onRejoin = (keys: string[]) => {
      let joined = false;
      return (status: string) => {
        if (status !== "SUBSCRIBED") return;
        if (joined) keys.forEach(reread);
        joined = true;
      };
    };
    // A name of its own for every mount: supabase.channel() hands back a channel of that name that is still leaving, and
    // subscribing that one again does nothing.
    const mount = Math.random().toString(36).slice(2);
    // The reviews table isn't published for realtime, and neither are the meals, so nothing subscribes to them: a rejoin reads them
    // again, as does coming back to the tab (below).
    const main = TABLES.reduce(
      (channel, [table, key]) => channel.on("postgres_changes", { event: "*", schema: "public", table }, () => reread(key)),
      supabase.channel(`coach-roster-${mount}`),
    ).subscribe(onRejoin(KEYS));

    return () => {
      supabase.removeChannel(main);
    };
  }, [coachId, queryClient]);
}

/** The rows as they were read, each list on its own. */
function useCoachRosterData(coachId: string | null) {
  useRosterRealtime(coachId);

  const clients = useQuery({
    ...FRESH,
    queryKey: ["coach-clients", coachId],
    enabled: !!coachId,
    queryFn: async () => {
      const users = await readAll((from, to) => supabase.from("users").select("*").eq("role", "client").eq("coach_id", coachId!).order("id").range(from, to));
      // The private note lives in coach_notes (clients cannot read it), and the day this coach took them on in the coach's
      // history; attach both to the client.
      const ids = users.map((c) => c.id as string);
      const [notes, assigned] = ids.length ? await Promise.all([
        readAll((from, to) => supabase.from("coach_notes").select("client_id, note").in("client_id", ids).order("client_id").range(from, to)),
        readAll((from, to) => supabase.from("coach_client_history").select("client_id, created_at")
          .in("client_id", ids).eq("coach_id", coachId!).eq("event_type", "assigned").order("id").range(from, to)),
      ]) : [[], []];
      const noteFor = new Map(notes.map((n) => [n.client_id, n.note]));
      const taken = takenOn(assigned as { client_id: string; created_at: string | null }[]);
      return users.map((c) => ({ ...c, coach_note: noteFor.get(c.id) || null, taken_on: taken.get(c.id as string) ?? null })) as unknown as RosterRows["clients"];
    },
  });

  const ids = useMemo(() => (clients.data ?? []).map((c) => c.id), [clients.data]);
  /** One list of rows about these clients. With no clients there is nothing to ask for, and the list is empty. */
  const useList = <K extends keyof RosterRows>(key: string, page: (from: number, to: number) => ReturnType<Parameters<typeof readAll>[0]>, options?: typeof ON_RETURN) =>
    useQuery({
      ...FRESH,
      ...options,
      queryKey: [key, ids],
      enabled: !!clients.data,
      queryFn: async () => (ids.length ? await readAll(page) : []) as unknown as RosterRows[K],
    });

  const checkIns = useList<"checkIns">("coach-client-checkins", (from, to) =>
    supabase.from("daily_check_ins").select("id, user_id, date, nutrition_score, morning_weight, workout_status")
      .in("user_id", ids).gte("date", format(subDays(new Date(), 60), "yyyy-MM-dd")).order("id").range(from, to));
  // Weekly check-ins, measurements and photos have no date filter, so the latest of each client is always there.
  const weekly = useList<"weekly">("coach-client-weekly", (from, to) =>
    supabase.from("weekly_check_ins").select("id, user_id, created_at, joint_pain, missed_sessions, recovery_issues, training_progress")
      .in("user_id", ids).order("created_at", { ascending: false }).order("id").range(from, to));
  const measurements = useList<"measurements">("coach-client-measurements", (from, to) =>
    supabase.from("body_measurements").select("id, user_id, date").in("user_id", ids).order("date", { ascending: false }).order("id").range(from, to));
  const photos = useList<"photos">("coach-client-photos", (from, to) =>
    supabase.from("weekly_progress_photos").select("id, user_id, date").in("user_id", ids).order("date", { ascending: false }).order("id").range(from, to));
  // Runs and logged meals count as workouts do. Nothing tells the page of a meal: a client logs several a day, and each would have the
  // whole list read again. Coming back to the tab reads them.
  const workouts = useQuery({ ...FRESH, ...ON_RETURN, queryKey: ["coach-client-workouts", ids], enabled: !!clients.data, queryFn: () => readRecentTraining(ids) });
  const reviews = useList<"reviews">(REVIEWS, (from, to) =>
    supabase.from("weekly_check_in_reviews").select("weekly_check_in_id, client_id").in("client_id", ids).order("weekly_check_in_id").range(from, to),
    ON_RETURN);

  return { clients, checkIns, weekly, measurements, photos, workouts, reviews };
}

const NOTHING: RosterRows = { clients: [], checkIns: [], weekly: [], measurements: [], photos: [], workouts: [], reviews: [] };

export function useCoachRoster(
  coachId: string | null,
  /** The Clients page counts a mark on its way as made. Today doesn't: its card says "Marking…" until the answer. */
  { showPendingMarks = false }: { showPendingMarks?: boolean } = {},
): {
  entries: RosterEntry[];
  counts: ReturnType<typeof rosterCounts>;
  week: ReturnType<typeof rosterWeek>;
  today: Date;
  isLoading: boolean;
  error: Error | null;
  refetch: () => void;
} {
  const reads = useCoachRosterData(coachId);
  const today = useToday();
  const { clients, checkIns, weekly, measurements, photos, workouts, reviews } = reads;

  const last = useRef<Shown | null>(null);
  const state = rosterState(coachId, reads, last.current);
  if (state.shown) last.current = state.shown;
  // rosterState makes a new object each time; the rows in it change only when a read brings something new.
  const read = state.shown?.rows ?? NOTHING;
  const pending = useAllPendingMarks();
  const rows = showPendingMarks ? withPending(read, pending) : read;
  const built = useMemo(() => {
    const inputs = rosterInputs(rows, today);
    const entries = inputs.map(buildRosterEntry);
    return { entries, counts: rosterCounts(entries), week: rosterWeek(inputs.filter((_, i) => entries[i].stage === "current")) };
  }, [rows.clients, rows.checkIns, rows.weekly, rows.measurements, rows.photos, rows.workouts, rows.reviews, today]);

  const refetch = () => {
    // Without a coach there is nobody's roster to read: refetch() would run even a disabled query.
    if (!coachId) return;
    void clients.refetch();
    // The other lists are asked for by client, so there is nothing to ask before the clients are read.
    if (clients.data) [checkIns, weekly, measurements, photos, workouts, reviews].forEach((list) => void list.refetch());
  };

  return { ...built, today, isLoading: state.isLoading, error: state.error, refetch };
}
