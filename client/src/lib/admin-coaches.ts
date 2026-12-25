/** The totals of the admin's Coaches page: each coach's numbers, averaged or added up. What there is nothing to work out from is null. */

export interface CoachFacts {
  totalClients: number;
  avgCompliance: number;
  clientsNeedingAttention: number;
  expiringPackages: number;
  avgWorkoutRate: number;
  /** Their clients' check-ins say something about a workout on a day that isn't rest. */
  hasWorkouts: boolean;
  avgSatisfaction: number | null;
  retention: { hasData: boolean; rate: number };
}

const mean = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);

export function coachTotals(coaches: CoachFacts[]) {
  const withClients = coaches.filter((c) => c.totalClients > 0);
  return {
    compliance: mean(withClients.map((c) => c.avgCompliance)),
    retention: mean(coaches.filter((c) => c.retention.hasData).map((c) => Math.min(100, c.retention.rate))),
    needingAttention: coaches.reduce((sum, c) => sum + c.clientsNeedingAttention, 0),
    workoutRate: mean(withClients.filter((c) => c.hasWorkouts).map((c) => c.avgWorkoutRate)),
    satisfaction: mean(coaches.flatMap((c) => (c.avgSatisfaction === null ? [] : [c.avgSatisfaction]))),
    expiring: coaches.reduce((sum, c) => sum + c.expiringPackages, 0),
  };
}
