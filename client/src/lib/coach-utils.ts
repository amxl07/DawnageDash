import { differenceInDays, subDays, isAfter, parseISO, startOfWeek, endOfWeek } from "date-fns";
import { isWorkoutDay } from "@/lib/checkin-utils";

export type PackageName = "elite" | "standard" | "beginner";

// Map legacy package names to current ones
export function mapLegacyPackage(raw: string | null): PackageName {
  if (!raw) return "standard";
  switch (raw) {
    case "premium":
      return "elite";
    case "intermediate":
      return "standard";
    case "basic":
      return "beginner";
    default:
      return raw as PackageName;
  }
}

// Badge color for package type
export function getPackageBadgeColor(pkg: PackageName | string | null): string {
  const mapped = mapLegacyPackage(pkg);
  switch (mapped) {
    case "elite":
      return "bg-amber-500/15 text-amber-700 border-amber-300";
    case "standard":
      return "bg-blue-500/15 text-blue-700 border-blue-300";
    case "beginner":
      return "bg-gray-500/15 text-gray-700 border-gray-300";
    default:
      return "bg-gray-500/15 text-gray-600 border-gray-200";
  }
}

// Extract date from a record that may use `date` (daily_check_ins) or `created_at` (weekly_check_ins)
function getRecordDate(record: any): string | null {
  return record.date || record.created_at || null;
}

// Calculate 30-day check-in compliance
export function calculateCompliance(
  checkIns: any[],
  days: number = 30,
  now: Date = new Date()
): number {
  if (!checkIns || checkIns.length === 0) return 0;
  const cutoff = subDays(now, days);
  const recentCheckIns = checkIns.filter((c) => {
    const d = getRecordDate(c);
    return d && isAfter(parseISO(d), cutoff);
  });
  if (recentCheckIns.length === 0) return 0;
  // Use earliest check-in date to determine actual active days
  // so new users aren't penalized for not having 30 days of history
  const dates = recentCheckIns.map((c) => parseISO(getRecordDate(c)!));
  const earliest = dates.reduce((a, b) => (a < b ? a : b));
  const activeDays = Math.max(1, differenceInDays(now, earliest) + 1);
  const expected = Math.min(days, activeDays);
  return Math.min(100, Math.round((recentCheckIns.length / expected) * 100));
}

// Get compliance color based on percentage
export function getComplianceColor(percentage: number): string {
  if (percentage >= 80) return "text-green-600";
  if (percentage >= 50) return "text-amber-600";
  return "text-red-600";
}

// Check for red flags (no check-in in last N days)
export function checkRedFlag(
  checkIns: any[],
  thresholdDays: number = 7
): boolean {
  if (!checkIns || checkIns.length === 0) return true;
  const latest = getLatestDate(checkIns.map((c) => getRecordDate(c)));
  if (!latest) return true;
  return differenceInDays(new Date(), parseISO(latest)) > thresholdDays;
}

// Calculate overall consistency from check-ins (% of weeks with at least 1 check-in over 60 days)
export function calculateOverallConsistency(checkIns: any[], now: Date = new Date()): number {
  if (!checkIns || checkIns.length === 0) return 0;
  const weeksToCheck = 8; // ~60 days
  let weeksWithCheckin = 0;
  for (let i = 0; i < weeksToCheck; i++) {
    const weekStart = subDays(now, (i + 1) * 7);
    const weekEnd = subDays(now, i * 7);
    const hasCheckin = checkIns.some((c) => {
      const dateStr = getRecordDate(c);
      if (!dateStr) return false;
      const d = parseISO(dateStr);
      return isAfter(d, weekStart) && !isAfter(d, weekEnd);
    });
    if (hasCheckin) weeksWithCheckin++;
  }
  return Math.round((weeksWithCheckin / weeksToCheck) * 100);
}

// Calculate average nutrition score from recent check-ins
export function calculateAverageNutrition(checkIns: any[]): number | null {
  if (!checkIns || checkIns.length === 0) return null;
  const withNutrition = checkIns.filter(
    (c) => c.nutrition_score != null && c.nutrition_score > 0
  );
  if (withNutrition.length === 0) return null;
  const sum = withNutrition.reduce(
    (acc: number, c: any) => acc + (c.nutrition_score || 0),
    0
  );
  return Math.round((sum / withNutrition.length) * 10) / 10;
}

// Get the latest date string from an array of date strings
export function getLatestDate(dates: (string | null | undefined)[]): string | null {
  const valid = dates.filter((d): d is string => !!d);
  if (valid.length === 0) return null;
  return valid.sort().reverse()[0];
}

// Calculate weight trend from check-ins (latest vs 7 days ago)
export function calculateWeightTrend(checkIns: any[]): {
  direction: "up" | "down" | "flat" | null;
  delta: number | null;
  latest: number | null;
} {
  if (!checkIns || checkIns.length === 0) return { direction: null, delta: null, latest: null };

  const withWeight = checkIns
    .filter((c) => c.morning_weight != null && Number(c.morning_weight) > 0)
    .sort((a, b) => (b.date || b.created_at || "").localeCompare(a.date || a.created_at || ""));

  if (withWeight.length === 0) return { direction: null, delta: null, latest: null };

  const latestWeight = Number(withWeight[0].morning_weight);
  const sevenDaysAgo = subDays(new Date(), 7);

  // Find the check-in closest to 7 days ago
  const olderEntries = withWeight.filter((c) => {
    const d = c.date || c.created_at;
    return d && !isAfter(parseISO(d), sevenDaysAgo);
  });

  if (olderEntries.length === 0) return { direction: null, delta: null, latest: latestWeight };

  const olderWeight = Number(olderEntries[0].morning_weight);
  const delta = Math.round((latestWeight - olderWeight) * 10) / 10;

  let direction: "up" | "down" | "flat";
  if (Math.abs(delta) <= 0.2) {
    direction = "flat";
  } else if (delta > 0) {
    direction = "up";
  } else {
    direction = "down";
  }

  return { direction, delta, latest: latestWeight };
}

// Calculate workout activity for current week
export function calculateWorkoutActivity(
  checkIns: any[],
  targetDays: number = 5,
  now: Date = new Date()
): { completed: number; target: number } {
  if (!checkIns || checkIns.length === 0) return { completed: 0, target: targetDays };

  const weekStart = startOfWeek(now, { weekStartsOn: 1 }); // Monday
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 });

  const completed = checkIns.filter((c) => {
    const d = c.date || c.created_at;
    if (!d) return false;
    const date = parseISO(d);
    return (
      (isAfter(date, weekStart) || date.getTime() === weekStart.getTime()) &&
      !isAfter(date, weekEnd) &&
      isWorkoutDay(c.workout_status)
    );
  }).length;

  return { completed, target: targetDays };
}

/** Answers that only say no, as they read once lowercased and freed of punctuation. */
const DENIALS = new Set(['no', 'none', 'nil', 'nill', 'nothing', 'nope', 'nah', 'na', 'n/a', '0', 'zero', 'no pain', 'no issue', 'no issues', 'no problem', 'no problems',
  'not really', 'all good', 'nahi', 'nahin', 'nhi', 'koi nahi']);

// Written as a string: the compiler's target predates the "u" flag, which the browsers have.
const PUNCTUATION_AT_ENDS = new RegExp('^[^\\p{L}\\p{M}\\p{N}/]+|[^\\p{L}\\p{M}\\p{N}/]+$', 'gu');

/**
 * Whether a weekly answer reports nothing: empty, or only a denial ("Nil.", "No pain"). More than a denial ("No, but my back
 * hurts") is a report. Letters of every script stay, so an answer in Hindi or Malayalam is never stripped to nothing.
 */
export function saysNo(answer: string | null | undefined): boolean {
  const text = String(answer ?? '').toLowerCase().replace(/\s+/g, ' ').replace(PUNCTUATION_AT_ENDS, '');
  return text === '' || DENIALS.has(text);
}

// Calculate attention score — higher means needs more attention
export function calculateAttentionScore(
  checkIns: any[],
  weeklyCheckIns: any[],
  measurements: any[],
  photos: any[],
  now: Date = new Date()
): { score: number; level: "high" | "medium" | "low"; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  // No check-in in 5+ days
  const lastCheckInDate = getLatestDate((checkIns || []).map((c) => c.date || c.created_at));
  if (!lastCheckInDate || differenceInDays(now, parseISO(lastCheckInDate)) >= 5) {
    score += 30;
    reasons.push("No check-in in 5+ days");
  }

  // Weekly check-in alerts
  if (weeklyCheckIns && weeklyCheckIns.length > 0) {
    const sorted = [...weeklyCheckIns].sort((a, b) =>
      (b.created_at || "").localeCompare(a.created_at || "")
    );
    const latest = sorted[0];

    if (!saysNo(latest.missed_sessions)) {
      score += 15;
      reasons.push("Missed training sessions");
    }
    if (!saysNo(latest.joint_pain)) {
      score += 20;
      reasons.push("Joint pain reported");
    }
    if (!saysNo(latest.recovery_issues)) {
      score += 10;
      reasons.push("Recovery issues");
    }
  }

  // Low compliance (<50%)
  const compliance = calculateCompliance(checkIns, 30, now);
  if (compliance < 50) {
    score += 10;
    reasons.push("Low compliance (<50%)");
  }

  // No measurements in 14+ days
  const lastMeasurement = getLatestDate((measurements || []).map((m) => m.date || m.created_at));
  if (!lastMeasurement || differenceInDays(now, parseISO(lastMeasurement)) >= 14) {
    score += 5;
    reasons.push("No measurements in 14+ days");
  }

  // No photos in 30+ days
  const lastPhoto = getLatestDate((photos || []).map((p) => p.date || p.created_at));
  if (!lastPhoto || differenceInDays(now, parseISO(lastPhoto)) >= 30) {
    score += 10;
    reasons.push("No progress photos in 30+ days");
  }

  let level: "high" | "medium" | "low";
  if (score >= 40) level = "high";
  else if (score >= 20) level = "medium";
  else level = "low";

  return { score, level, reasons };
}
