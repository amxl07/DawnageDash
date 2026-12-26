/** Who is a current client, for every coach at once: the reads that takes, shared by the admin's pages, and what the rule says of each client. */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FRESH, type Read } from "@/components/admin/reads";
import { standingsOf, type Standing } from "@/lib/admin-standings";
import { fetchCheckInsForClients, fetchCoachClientHistory, fetchRecentWeeklyForClients, fetchRecentWorkoutsForClients } from "@/lib/admin-utils";

const NONE: Map<string, Standing> = new Map();

/** `clients`: all of them, or undefined while they are read. */
export function useClientStandings(clients: any[] | undefined, today: Date): {
  /** By client id, only those with a coach. Empty until every read has arrived. */
  standings: Map<string, Standing>;
  /** What the standings rest on. */
  reads: Read[];
  /** The last 60 days of daily check-ins, for the pages to use too. */
  checkIns: Read & { data: any[] | undefined };
  /** All of coach_client_history, for retention. */
  history: Read & { data: any[] | undefined };
} {
  const ids = useMemo(() => (clients ?? []).map((c) => c.id as string), [clients]);
  // The day is in the key: a tab left open past midnight reads again. With no clients nothing is asked for, and the rows are [].
  const useRows = (key: string, read: (ids: string[]) => Promise<any[]>) =>
    useQuery({ ...FRESH, queryKey: [key, ids, today.toDateString()], queryFn: () => read(ids), enabled: !!clients });

  const checkIns = useRows("admin-all-checkins", fetchCheckInsForClients);
  const weekly = useRows("admin-recent-weekly", fetchRecentWeeklyForClients);
  const workouts = useRows("admin-recent-workouts", fetchRecentWorkoutsForClients);
  const history = useQuery({ ...FRESH, queryKey: ["admin-coach-client-history"], queryFn: fetchCoachClientHistory });

  const standings = useMemo(() => (clients && checkIns.data && weekly.data && workouts.data && history.data
    ? standingsOf({ clients, checkIns: checkIns.data, weekly: weekly.data, workouts: workouts.data, history: history.data }, today)
    : NONE), [clients, checkIns.data, weekly.data, workouts.data, history.data, today]);

  return { standings, reads: [checkIns, weekly, workouts, history], checkIns, history };
}
