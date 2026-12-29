/** Where every client who has a coach stands, for the admin's pages: the coach's own rule, for all coaches at once. Relative imports only, so tsx can test it. */
import { format, parseISO } from 'date-fns';
import { stageOf, type DatedRow, type Stage } from './coach-roster';
import { takenOn } from './roster-reads';

export interface Standing {
  stage: Stage;
  /** When the coach they have now took them on; null when the history doesn't say. */
  takenOn: string | null;
  /** The newest day ("2026-12-19") of a daily check-in, a weekly check-in, a workout, a run or a meal among the rows read; null without one. */
  lastSign: string | null;
}

interface StandingRows {
  clients: { id: string; coach_id: string | null; created_at: string | null; package_start_date: string | null; package_duration: number | null }[];
  history: { client_id: string; coach_id: string; event_type: string; created_at: string | null }[];
  checkIns: DatedRow[];
  weekly: { id: string; user_id: string; created_at: string }[];
  workouts: DatedRow[];
}

/** The rows under each one's key, to look up without going through them all again. */
function grouped<T>(rows: T[], keyOf: (row: T) => string): (key: string) => T[] {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const own = map.get(keyOf(row));
    if (own) own.push(row);
    else map.set(keyOf(row), [row]);
  }
  return (key) => map.get(key) ?? [];
}

/** By client id. A client without a coach isn't in it. */
export function standingsOf({ clients, history, checkIns, weekly, workouts }: StandingRows, today: Date): Map<string, Standing> {
  const eventsOf = grouped(history.filter((h) => h.event_type === 'assigned'), (h) => h.client_id);
  const checkInsOf = grouped(checkIns, (c) => c.user_id);
  const weeklyOf = grouped(weekly, (w) => w.user_id);
  const workoutsOf = grouped(workouts, (w) => w.user_id);
  return new Map(clients.filter((c) => c.coach_id).map((client) => {
    // Only the coach they have now: whoever had them before says nothing about when this one took them on.
    const taken = takenOn(eventsOf(client.id).filter((h) => h.coach_id === client.coach_id)).get(client.id) ?? null;
    const sent = { checkIns: checkInsOf(client.id), weekly: weeklyOf(client.id), workouts: workoutsOf(client.id) };
    const days = [...sent.checkIns.map((c) => c.date), ...sent.weekly.map((w) => format(parseISO(w.created_at), 'yyyy-MM-dd')), ...sent.workouts.map((w) => w.date)];
    return [client.id, {
      stage: stageOf({ client: { ...client, taken_on: taken }, ...sent, today }),
      takenOn: taken,
      lastSign: days.reduce<string | null>((newest, day) => (newest && newest >= day ? newest : day), null),
    }];
  }));
}
