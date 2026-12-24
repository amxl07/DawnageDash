/** What the admin's Clients page says about a client, and how it groups them. */
import { differenceInDays, format, parseISO } from "date-fns";
import type { StatusTone } from "../components/dash/StatusChip";
import { packageShares } from "./admin-overview";

/** Clients nobody coaches, and the others, each in the order given. */
export function splitByCoach<T extends { client: { coach_id?: string | null } }>(rows: T[]): { without: T[]; withCoach: T[] } {
  return { without: rows.filter((r) => !r.client.coach_id), withCoach: rows.filter((r) => !!r.client.coach_id) };
}

/** `lastCheckIn` is the newest day among the check-ins read (the last 60 days). */
export function clientStatus(coachId: string | null | undefined, lastCheckIn: string | null, now: Date): { tone: StatusTone; label: string } {
  if (!coachId) return { tone: "neutral", label: "No coach" };
  if (!lastCheckIn || differenceInDays(now, parseISO(lastCheckIn)) > 14) return { tone: "warning", label: "Quiet for 14 days" };
  return { tone: "success", label: "Active" };
}

export const lastCheckInWords = (lastCheckIn: string | null) => (lastCheckIn ? format(parseISO(lastCheckIn), "EEE d MMM") : "None in 60 days");

/** The package's name, counted as the Overview counts it. */
export const packageWords = (raw: string | null | undefined): string => packageShares([{ package_type: raw }])[0].name;
