/** What the admin's Clients page says about a client, and how it groups them. */
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { STATUS } from "../components/coach/status";
import type { StatusTone } from "../components/dash/StatusChip";
import { packageShares } from "./admin-overview";
import type { Standing } from "./admin-standings";
import { CURRENT_DAYS } from "./coach-roster";
import { splitUnassigned, type ProgramRow } from "./program-state";

/** Who waits for a first coach, who was in the program and has no coach now, and who has one, each in the order given. `today`: "2026-12-19". */
export function splitByCoach<T extends { client: ProgramRow }>(rows: T[], today: string): { waiting: T[]; finished: T[]; withCoach: T[] } {
  const { waiting, finished } = splitUnassigned(rows.map((row) => ({ ...row.client, row })), today);
  return { waiting: waiting.map((r) => r.row), finished: finished.map((r) => r.row), withCoach: rows.filter((r) => !!r.client.coach_id) };
}

/** "2 waiting · 1 completed": how many have no coach, without a part that is 0; null when everyone has one. */
export function withoutCoachWords(clients: ProgramRow[], today: string): string | null {
  const { waiting, finished } = splitUnassigned(clients, today);
  return [waiting.length ? `${waiting.length} waiting` : null, finished.length ? `${finished.length} completed` : null].filter(Boolean).join(" · ") || null;
}

/**
 * `standing` is undefined for a client without a coach. A workout is a sign of life as much as a check-in. Someone new to
 * their coach, or who just joined, isn't quiet before they ever sent something.
 */
export function clientStatus(client: ProgramRow & { created_at?: string | null }, standing: Standing | undefined, now: Date): { tone: StatusTone; label: string } {
  if (!client.coach_id) return { tone: "neutral", label: splitUnassigned([client], format(now, "yyyy-MM-dd")).finished.length ? "Completed" : "Unassigned" };
  if (standing && standing.stage !== "current") return STATUS[standing.stage];
  const lately = (day: string | null | undefined) => !!day && differenceInCalendarDays(now, parseISO(day)) <= CURRENT_DAYS;
  const lastSign = standing?.lastSign ?? null;
  if (lately(lastSign)) return { tone: "success", label: "Active" };
  if (!lastSign && lately(standing?.takenOn ?? client.created_at)) return { tone: "neutral", label: "No check-ins yet" };
  return { tone: "warning", label: `Quiet for ${CURRENT_DAYS} days` };
}

export const lastCheckInWords = (lastCheckIn: string | null) => (lastCheckIn ? format(parseISO(lastCheckIn), "EEE d MMM") : "None in 60 days");

/** The package's name, counted as the Overview counts it. */
export const packageWords = (raw: string | null | undefined): string => packageShares([{ package_type: raw }])[0].name;
