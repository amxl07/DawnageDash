// What the admin's page "Problems" says about what the dashboard reported (table app_problems, migration 23). Pure.
import { differenceInCalendarDays, format, isValid } from "date-fns";
import { CLIENT_TAB_NAMES, isClientTab } from "@/lib/client-routes";
import type { ProblemKind } from "@/lib/problems";

export interface ProblemRow {
  id: string;
  kind: ProblemKind;
  page: string;
  path: string;
  message: string;
  detail: string | null;
  version: string | null;
  times: number;
  /** Whom it happened to, the latest first. */
  people: string[];
  first_at: string;
  last_at: string;
  fixed_at: string | null;
}

const PAGES: Record<string, string> = {
  "/coach/today": "Today", "/coach/clients": "Clients", "/coach/claim": "Claim clients", "/coach/completed": "Completed clients", "/coach/templates": "Templates",
  "/foods": "Food list", "/admin/dashboard": "Overview", "/admin/coaches": "Coaches", "/admin/clients": "Clients (admin)", "/admin/business": "Business",
  "/admin/payouts": "Payouts", "/admin/templates": "Templates (admin)", "/admin/problems": "Problems",
};
function pageName(page: string): string {
  const [, first, , tab = "overview"] = page.split("/");
  if (first === "clients" && isClientTab(tab)) return `a client's ${CLIENT_TAB_NAMES[tab]}`;
  return PAGES[page] ?? (page || "an unknown page");
}

export function problemTitle({ kind, page }: Pick<ProblemRow, "kind" | "page">): string {
  const name = pageName(page);
  if (kind === "page") return `${name.charAt(0).toUpperCase()}${name.slice(1)} couldn't be shown`;
  return kind === "refused" ? `The database refused something on ${name}` : `Something failed on ${name}`;
}

export function whoWords(people: string[], names: Map<string, string>): string {
  const others = people.length - 1;
  return `${names.get(people[0]) ?? "Someone"}${others > 0 ? ` and ${others} other${others === 1 ? "" : "s"}` : ""}`;
}

export const timesWords = (times: number): string => (times === 1 ? "once" : `${times} times`);

export function lastWords(stamp: string, now: Date): string {
  const at = new Date(stamp);
  if (!isValid(at)) return "at an unknown time";
  const days = differenceInCalendarDays(now, at);
  return `${days <= 0 ? "today" : days === 1 ? "yesterday" : format(at, "EEE d MMM")}, ${format(at, "HH:mm")}`;
}

const latest = (by: "last_at" | "fixed_at") => (a: ProblemRow, b: ProblemRow) => Date.parse(b[by] ?? "") - Date.parse(a[by] ?? "");
export function openAndFixed(rows: ProblemRow[]): { open: ProblemRow[]; fixed: ProblemRow[] } {
  return { open: rows.filter((r) => !r.fixed_at).sort(latest("last_at")), fixed: rows.filter((r) => r.fixed_at).sort(latest("fixed_at")) };
}

const utc = (stamp: string): string => { const at = new Date(stamp); return isValid(at) ? `${at.toISOString().slice(0, 16).replace("T", " ")} UTC` : "at an unknown time"; };
/** For whoever fixes it. The address isn't in it, because it can have a client's id, and nobody's name is. */
export function reportText(row: ProblemRow): string {
  return [
    "Dawnage dashboard: a problem",
    problemTitle(row),
    `Page: ${row.page || "unknown"}`,
    `Happened: ${timesWords(row.times)}, for ${row.people.length === 1 ? "1 person" : `${row.people.length} people`}. First ${utc(row.first_at)}, last ${utc(row.last_at)}.`,
    `Version: ${row.version ?? "unknown"}`,
    `Message: ${row.message}`,
    ...(row.detail ? ["Details:", row.detail] : []),
  ].join("\n");
}

/** Whose page it was, when the address is a client's. */
export const clientOf = (path: string): string | null =>
  /^\/clients\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/[a-z-]*)?$/i.exec(path)?.[1] ?? null;
