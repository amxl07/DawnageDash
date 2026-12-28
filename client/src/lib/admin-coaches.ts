/** Each coach's numbers for the admin's pages, and their totals. What there is nothing to work out from is null. Relative imports only, so tsx can test it. */
import type { CoachView } from "../../../shared/coach-profile";
import type { Standing } from "./admin-standings";
import { isRestDay, isWorkoutDay } from "./checkin-utils";
import { calculateAttentionScore, calculateCompliance, getLatestDate } from "./coach-utils";

export interface CoachFacts {
  totalClients: number;
  /** Of their current clients; null without one. */
  avgCompliance: number | null;
  clientsNeedingAttention: number;
  expiringPackages: number;
  avgWorkoutRate: number;
  /** Their clients' check-ins say something about a workout on a day that isn't rest. */
  hasWorkouts: boolean;
  avgSatisfaction: number | null;
  retention: { hasData: boolean; rate: number };
}

/** "No profile yet", "Photo · 3 certificates", "No photo · about · 1 certificate". For admins only. */
export function profileWords(view: CoachView): string {
  if (!view.opens) return "No profile yet";
  const words: string[] = [];
  for (const part of view.parts) {
    if (part.kind === "top") words.push(part.photo ? "Photo" : "No photo");
    if (part.kind === "about") words.push("about");
    if (part.kind === "certificates") words.push(`${part.items.length} ${part.items.length === 1 ? "certificate" : "certificates"}`);
  }
  return words.join(" · ");
}

const mean = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);

export function coachTotals(coaches: CoachFacts[]) {
  const withClients = coaches.filter((c) => c.totalClients > 0);
  return {
    compliance: mean(coaches.flatMap((c) => (c.avgCompliance === null ? [] : [c.avgCompliance]))),
    retention: mean(coaches.filter((c) => c.retention.hasData).map((c) => Math.min(100, c.retention.rate))),
    needingAttention: coaches.reduce((sum, c) => sum + c.clientsNeedingAttention, 0),
    workoutRate: mean(withClients.filter((c) => c.hasWorkouts).map((c) => c.avgWorkoutRate)),
    satisfaction: mean(coaches.flatMap((c) => (c.avgSatisfaction === null ? [] : [c.avgSatisfaction]))),
    expiring: coaches.reduce((sum, c) => sum + c.expiringPackages, 0),
  };
}

// Calculate coach performance metrics from their clients' data
// Compliance and attention are of current clients only, and null without one; the rest is about all of a coach's clients
export function calculateCoachMetrics(
  coachId: string,
  clients: any[],
  checkInsByClient: Record<string, any[]>,
  weeklyByClient: Record<string, any[]>,
  measurementsByClient: Record<string, any[]>,
  photosByClient: Record<string, any[]>,
  standings: Map<string, Standing>
) {
  const coachClients = clients.filter((c: any) => c.coach_id === coachId);
  const totalClients = coachClients.length;

  let currentClients = 0;
  let totalCompliance = 0;
  let totalAttention = 0;
  let clientsNeedingAttention = 0;
  let totalWorkoutRate = 0;
  let workoutRateCount = 0;
  let totalSatisfaction = 0;
  let satisfactionCount = 0;
  const activePackages = { elite: 0, standard: 0, beginner: 0 };

  coachClients.forEach((client: any) => {
    const cid = client.id;
    const checkIns = checkInsByClient[cid] || [];
    const weekly = weeklyByClient[cid] || [];
    const measurements = measurementsByClient[cid] || [];
    const photos = photosByClient[cid] || [];

    // Compliance and attention: of those being coached now. Nothing is expected of the others
    if (standings.get(cid)?.stage === "current") {
      currentClients++;
      totalCompliance += calculateCompliance(checkIns);
      const attention = calculateAttentionScore(checkIns, weekly, measurements, photos);
      totalAttention += attention.score;
      if (attention.level === "high") clientsNeedingAttention++;
    }

    // Workout completion rate
    const workoutRate = calculateWorkoutCompletionRate(checkIns);
    if (checkIns.length > 0) {
      totalWorkoutRate += workoutRate;
      workoutRateCount++;
    }

    // Client satisfaction
    const satisfaction = calculateClientSatisfaction(weekly);
    if (satisfaction !== null) {
      totalSatisfaction += satisfaction;
      satisfactionCount++;
    }

    // Package breakdown
    const pkg = client.package_type;
    if (pkg === "premium" || pkg === "elite") activePackages.elite++;
    else if (pkg === "intermediate" || pkg === "standard") activePackages.standard++;
    else if (pkg === "basic" || pkg === "beginner") activePackages.beginner++;
  });

  const avgCompliance = currentClients > 0 ? Math.round(totalCompliance / currentClients) : null;
  const avgAttentionScore = currentClients > 0 ? Math.round(totalAttention / currentClients) : null;
  const avgWorkoutRate = workoutRateCount > 0 ? Math.round(totalWorkoutRate / workoutRateCount) : 0;
  const avgSatisfaction = satisfactionCount > 0 ? Math.round(totalSatisfaction / satisfactionCount) : null;
  const expiringPackages = countExpiringPackages(coachClients);

  let avgAttentionLevel: "high" | "medium" | "low" | null;
  if (avgAttentionScore === null) avgAttentionLevel = null;
  else if (avgAttentionScore >= 40) avgAttentionLevel = "high";
  else if (avgAttentionScore >= 20) avgAttentionLevel = "medium";
  else avgAttentionLevel = "low";

  // Find the most recent check-in across all this coach's clients
  const allCheckInDates: string[] = [];
  coachClients.forEach((client: any) => {
    const checkIns = checkInsByClient[client.id] || [];
    checkIns.forEach((c: any) => {
      if (c.date) allCheckInDates.push(c.date);
    });
  });
  const lastClientCheckIn = getLatestDate(allCheckInDates);

  return {
    totalClients,
    currentClients,
    avgCompliance,
    avgAttentionScore,
    clientsNeedingAttention,
    activePackages,
    lastClientCheckIn,
    avgAttentionLevel,
    avgWorkoutRate,
    avgSatisfaction,
    expiringPackages,
  };
}

// Calculate workout completion rate from check-ins
// Counts 'done' and 'cardio_day' as completed, excludes 'rest_day' from denominator
export function calculateWorkoutCompletionRate(checkIns: any[]): number {
  if (!checkIns || checkIns.length === 0) return 0;
  const withStatus = checkIns.filter((c: any) => c.workout_status);
  if (withStatus.length === 0) return 0;
  const nonRest = withStatus.filter((c: any) => !isRestDay(c.workout_status));
  if (nonRest.length === 0) return 0;
  const completed = nonRest.filter(
    (c: any) => isWorkoutDay(c.workout_status)
  );
  return Math.round((completed.length / nonRest.length) * 100);
}

// Calculate client satisfaction from structured weekly check-in fields
// Scores: training_progress (Yes=1), nutrition_adherence (Yes=1, Mostly=0.5), enjoying_training (Yes=1), enjoying_meals (Yes=1)
export function calculateClientSatisfaction(weeklyCheckIns: any[]): number | null {
  if (!weeklyCheckIns || weeklyCheckIns.length === 0) return null;
  // Use only the latest weekly check-in per client
  const latest = [...weeklyCheckIns].sort((a, b) =>
    (b.created_at || "").localeCompare(a.created_at || "")
  )[0];

  const scores: number[] = [];

  if (latest.training_progress) {
    scores.push(latest.training_progress.toLowerCase() === "yes" ? 1 : 0);
  }
  if (latest.nutrition_adherence) {
    const val = latest.nutrition_adherence.toLowerCase();
    scores.push(val === "yes" ? 1 : val === "mostly" ? 0.5 : 0);
  }
  if (latest.enjoying_training) {
    scores.push(latest.enjoying_training.toLowerCase() === "yes" ? 1 : 0);
  }
  if (latest.enjoying_meals) {
    scores.push(latest.enjoying_meals.toLowerCase() === "yes" ? 1 : 0);
  }

  if (scores.length === 0) return null;
  return Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100);
}

// Count clients with packages expiring within N days
export function countExpiringPackages(clients: any[], withinDays: number = 30): number {
  const now = new Date();
  return clients.filter((c: any) => {
    if (!c.package_start_date || !c.package_duration) return false;
    const start = new Date(c.package_start_date);
    const end = new Date(start);
    end.setMonth(end.getMonth() + c.package_duration);
    const daysUntilExpiry = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    return daysUntilExpiry >= 0 && daysUntilExpiry <= withinDays;
  }).length;
}

// Calculate retention from history data for a specific coach
// Retention = unique clients still assigned / unique clients ever assigned
export function calculateRetentionFromHistory(
  coachId: string,
  history: any[],
  currentClients: any[]
): { rate: number; totalEverAssigned: number; currentlyAssigned: number; lost: number; hasData: boolean } {
  const coachHistory = history.filter((h: any) => h.coach_id === coachId);

  // Get all unique client IDs ever assigned to this coach (from history)
  const everAssigned = new Set<string>();
  coachHistory.forEach((h: any) => {
    if (h.event_type === "assigned") {
      everAssigned.add(h.client_id);
    }
  });

  // Current clients assigned to this coach
  const currentCoachClients = currentClients.filter((c: any) => c.coach_id === coachId);
  const currentlyAssigned = currentCoachClients.length;

  // Also count current clients as "ever assigned" even if no history record exists
  // (handles clients assigned before history tracking was enabled)
  currentCoachClients.forEach((c: any) => {
    everAssigned.add(c.id);
  });

  const totalEverAssigned = everAssigned.size;

  // If no history data and no current clients, we can't calculate retention
  if (totalEverAssigned === 0) {
    return { rate: 0, totalEverAssigned: 0, currentlyAssigned, lost: 0, hasData: false };
  }

  // If there's no history data at all (only current clients, no events), mark as no data
  if (coachHistory.length === 0) {
    return { rate: 0, totalEverAssigned: 0, currentlyAssigned, lost: 0, hasData: false };
  }

  const lost = Math.max(0, totalEverAssigned - currentlyAssigned);
  const rate = Math.min(100, Math.round((currentlyAssigned / totalEverAssigned) * 100));

  return { rate, totalEverAssigned, currentlyAssigned, lost, hasData: true };
}
