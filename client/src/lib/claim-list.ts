/** What the Claim clients page says of the people nobody coaches yet. What a row lacks is null: the card leaves it out. */
import { format, isValid, parseISO } from "date-fns";
import { factText, initialsOf } from "./client-facts";
import { mapLegacyPackage } from "./coach-utils";

export const waitingLine = (n: number) => (n === 0 ? "Nobody is waiting for a coach" : n === 1 ? "1 client is waiting for a coach" : `${n} clients waiting for a coach`);

const PACKAGES = ["elite", "standard", "beginner"] as const;

export function claimFacts(row: Record<string, any>) {
  const name = factText(row.full_name);
  const joined = row.created_at ? parseISO(row.created_at) : null;
  // Only a package the row names: mapLegacyPackage takes "none" for standard.
  const packageType = row.package_type ? PACKAGES.find((p) => p === mapLegacyPackage(row.package_type)) ?? null : null;
  return {
    name: name ?? "Unknown user",
    initials: initialsOf(name ?? ""),
    avatarUrl: (row.avatar_url as string | null | undefined) ?? null,
    email: factText(row.email),
    country: factText(row.country),
    joined: joined && isValid(joined) ? format(joined, "d MMM yyyy") : null,
    goal: factText(row.profile_data?.goal),
    packageType,
  };
}

/** Why someone with half a package is among those who wait; null when there is nothing to explain. */
export function pastLine(row: Record<string, any>): string | null {
  if (row.package_duration && !row.package_start_date) return "Had a coach before, never started";
  if (row.package_start_date && !row.package_duration) return "Uses the app, never had a package";
  return null;
}

/**
 * The start date a claim has to save: `today` when the row has one from before, or their new package would have begun, and
 * maybe ended, already. Without one, or with one still to come, undefined: the row is left as it is.
 */
export function claimStart(row: { package_start_date?: string | null }, today: string): string | undefined {
  return row.package_start_date && row.package_start_date.slice(0, 10) < today ? today : undefined;
}
