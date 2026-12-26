/** From the roster's reads to what the model takes, and when there is something to show. Relative imports only, so tsx can test it. */
import type { CheckInRow, ClientRow, DatedRow, RosterInput, WeeklyRow } from './coach-roster';
import { sentBy } from './client-overview';

export interface RosterRows {
  /** Each with its private note and the day it was taken on, which are read along with the list. */
  clients: (ClientRow & { coach_note: string | null })[];
  checkIns: (CheckInRow & { user_id: string })[];
  weekly: WeeklyRow[];
  measurements: DatedRow[];
  photos: DatedRow[];
  workouts: DatedRow[];
  reviews: { weekly_check_in_id: string; client_id: string }[];
}

type Reads = { [K in keyof RosterRows]: { data: unknown; error: Error | null } };
export interface Shown { coachId: string | null; rows: RosterRows }

/**
 * Only a whole roster is shown: with one list missing, clients who are fine would be flagged. `last` is what was shown before; it
 * stands while something is read again, or when that fails. A read that never succeeded, with nothing to show, is an error.
 */
export function rosterState(coachId: string | null, reads: Reads, last: Shown | null): { shown: Shown | null; isLoading: boolean; error: Error | null } {
  const all = Object.values(reads);
  const shown: Shown | null = all.every((r) => r.data !== undefined)
    ? { coachId, rows: Object.fromEntries(Object.entries(reads).map(([name, r]) => [name, r.data])) as unknown as RosterRows }
    : last && last.coachId === coachId ? last : null;
  const error = shown ? null : all.find((r) => r.data === undefined && r.error)?.error ?? null;
  return { shown, isLoading: !shown && !error, error };
}

/** The rows with the marks that are on their way counted as made: that client's check-ins sent up to the time each was made for. */
export function withPending(rows: RosterRows, marks: { clientId: string; upTo: string }[]): RosterRows {
  if (!marks.length) return rows;
  const covered = marks.flatMap(({ clientId, upTo }) => rows.weekly
    .filter((w) => w.user_id === clientId && sentBy(w.created_at, upTo))
    .map((w) => ({ weekly_check_in_id: (w as WeeklyRow & { id: string }).id, client_id: clientId })));
  return { ...rows, reviews: [...rows.reviews, ...covered] };
}

/** When each client was taken on, from the 'assigned' rows of the coach's history: the newest counts, as they can come back. */
export function takenOn(rows: { client_id: string; created_at: string | null }[]): Map<string, string> {
  const newest = new Map<string, string>();
  for (const { client_id, created_at } of rows) {
    const known = newest.get(client_id);
    if (created_at && (!known || Date.parse(created_at) > Date.parse(known))) newest.set(client_id, created_at);
  }
  return newest;
}

const byClient = <T extends { user_id: string }>(rows: T[]) => {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const own = map.get(row.user_id);
    if (own) own.push(row);
    else map.set(row.user_id, [row]);
  }
  return (id: string) => map.get(id) ?? [];
};

/** One input of the model per client, in order of name. */
export function rosterInputs(rows: RosterRows, today: Date): RosterInput[] {
  const checkIns = byClient(rows.checkIns);
  const weekly = byClient(rows.weekly);
  const measurements = byClient(rows.measurements);
  const photos = byClient(rows.photos);
  const workouts = byClient(rows.workouts);
  const reviewedIds = new Set(rows.reviews.map((r) => r.weekly_check_in_id));
  const nameOf = (c: ClientRow) => c.full_name?.trim() || c.email || "";
  return [...rows.clients]
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || a.id.localeCompare(b.id))
    .map((client) => ({
      client, today, reviewedIds, note: client.coach_note,
      checkIns: checkIns(client.id), weekly: weekly(client.id), measurements: measurements(client.id), photos: photos(client.id), workouts: workouts(client.id),
    }));
}
