import { useMemo } from 'react';

import { useMealPlan, useUserProfile } from '@/hooks/usePlans';
import type { DayPlan } from '../../../../shared/meal-log';
import { dayPlanOf } from './day-model';

/** `known` with null is a client without a plan. Until then nothing may say that there is none. */
export type DayPlanRead = { kind: 'loading' } | { kind: 'error'; title: string; onRetry: () => void } | { kind: 'known'; plan: DayPlan | null };

/** The client's meal plan as logging needs it, the same for every page. The profile says which plan is theirs. */
export function useDayPlan(): DayPlanRead {
  const profile = useUserProfile();
  const meal = useMealPlan();
  const plan = useMemo(() => dayPlanOf(meal.data), [meal.data]);
  const failed = [profile, meal].find(({ data, isError }) => isError && data === undefined);
  if (failed) return { kind: 'error', title: failed === profile ? 'Nutrition couldn’t load' : 'Meal plan didn’t load', onRetry: () => { void failed.refetch(); } };
  // null is a profile that was read, and there is none. Without a plan in the profile the plan isn't asked for, and so it is never loading.
  return profile.data === undefined || (meal.isLoading && !meal.data) ? { kind: 'loading' } : { kind: 'known', plan };
}
