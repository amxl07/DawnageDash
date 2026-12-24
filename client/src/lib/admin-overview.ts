/** The numbers of the admin's Overview that are worked out on the page. */
import { addMonths, format, startOfMonth, subDays } from "date-fns";
import { isRestDay } from "./checkin-utils";
import type { StatusTone } from "../components/dash/StatusChip";

export function rateTone(percent: number): { tone: StatusTone; label: string } {
  if (percent >= 80) return { tone: "success", label: "Good" };
  if (percent >= 50) return { tone: "warning", label: "Fair" };
  return { tone: "danger", label: "Low" };
}

const PACKAGES = [
  { name: "Elite", raw: ["elite", "premium"] },
  { name: "Standard", raw: ["standard", "intermediate"] },
  { name: "Beginner", raw: ["beginner", "basic"] },
  { name: "No package", raw: [] as string[] },
] as const;
export type PackageShare = { name: (typeof PACKAGES)[number]["name"]; count: number; share: number };

/** Whole percentages of the total that add up to 100; all 0 when there is nothing to share. */
export function wholeShares(counts: number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const exact = counts.map((count) => (total ? (count * 100) / total : 0));
  const shares = exact.map(Math.floor);
  // What rounding down left over goes to those that lost the most by it.
  const byRemainder = exact.map((value, i) => ({ i, rest: value - shares[i] })).sort((a, b) => b.rest - a.rest);
  const left = total ? 100 - shares.reduce((a, b) => a + b, 0) : 0;
  for (const { i } of byRemainder.slice(0, left)) shares[i] += 1;
  return shares;
}

/** Clients by package, without the empty ones. The shares are whole and add up to 100. */
export function packageShares(clients: { package_type?: string | null }[]): PackageShare[] {
  const counts = PACKAGES.map(() => 0);
  for (const client of clients) {
    const found = PACKAGES.findIndex((p) => (p.raw as readonly string[]).includes(client.package_type ?? ""));
    counts[found < 0 ? PACKAGES.length - 1 : found] += 1;
  }
  const shares = wholeShares(counts);
  return PACKAGES.map((p, i) => ({ name: p.name, count: counts[i], share: shares[i] })).filter((p) => p.count > 0);
}

const dayKey = (day: Date) => format(day, "yyyy-MM-dd");

/** Check-ins dated the day it is where the browser is. */
export const checkInsOn = (checkIns: { date?: string | null }[], now: Date) => checkIns.filter((c) => c.date === dayKey(now)).length;

/** The last `days` local days, oldest first, each with its number of check-ins. */
export function checkInsPerDay(checkIns: { date?: string | null }[], now: Date, days = 60): { date: string; count: number }[] {
  const counts = new Map<string, number>();
  for (let back = days - 1; back >= 0; back--) counts.set(dayKey(subDays(now, back)), 0);
  for (const { date } of checkIns) {
    const count = date ? counts.get(date) : undefined;
    if (count !== undefined) counts.set(date!, count + 1);
  }
  return Array.from(counts, ([date, count]) => ({ date, count }));
}

/** Every month from the first sign-up to this one: how many signed up in it, and how many had by its end. */
export function clientsPerMonth(clients: { created_at?: string | null }[], now: Date): { month: string; added: number; total: number }[] {
  const months = clients.flatMap((c) => (c.created_at ? [dayKey(startOfMonth(new Date(c.created_at)))] : [])).sort();
  if (!months.length) return [];
  const last = [dayKey(startOfMonth(now)), months[months.length - 1]].sort()[1];
  const rows: { month: string; added: number; total: number }[] = [];
  let total = 0;
  for (let at = new Date(`${months[0]}T00:00:00`); dayKey(at) <= last; at = addMonths(at, 1)) {
    const month = dayKey(at);
    const added = months.filter((m) => m === month).length;
    total += added;
    rows.push({ month, added, total });
  }
  return rows;
}

export const coachName = (coach: { full_name?: string | null; email?: string | null }) => coach.full_name?.trim() || coach.email || "Unknown";

/** Whether these check-ins say anything about a workout on a day that isn't rest. */
export const hasWorkoutDays = (checkIns: { workout_status?: string | null }[]) => checkIns.some((c) => !!c.workout_status && !isRestDay(c.workout_status));
