import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { queryClient as appQueryClient } from '@/lib/queryClient';
import type { ClientMealPlan } from '@/hooks/useClientMealPlan';
import { publishedState, toPointer, toSaveMeals, type MealPlanRow } from '@/lib/nutrition/plan-io';
import type { MealPlanDraft } from '@/lib/nutrition/types';
import { withinTime } from '@/lib/time-limit';

/** How long a save may take (T11-24). Without a limit, one that never gets an answer would hold up every later one for that client. */
const SAVE_MS = 20_000;

/** Reads again whatever shows a client's plan: their own pages, their header (the diet type) and the list of clients. */
export function refreshPlan(clientId: string, queryClient: QueryClient): void {
  for (const queryKey of [['mealPlans'], ['userProfile'], ['client-meal-plan', clientId], ['client-header', clientId], ['coach-clients']]) void queryClient.invalidateQueries({ queryKey });
}

/**
 * Publishes a plan with the save_meal_plan function: the five meal rows and the client's active plan pointer
 * are replaced together, or not at all. Throws an Error carrying the Postgres message when the call fails
 * (42501: not this client's coach; 22023: input refused), with the Postgres `code` and `details` attached, and TimedOut when
 * there is no answer in time: then nobody knows whether it was saved.
 * On success the client's plan in the query cache is set from the saved rows, so the builder knows it is published. The refresh of
 * what shows the plan that follows isn't waited for: it may fail or hang without changing that.
 */
export async function publishMealPlan(clientId: string, draft: MealPlanDraft, queryClient: QueryClient = appQueryClient): Promise<MealPlanRow[]> {
  const { data, error } = await withinTime(SAVE_MS, (signal) => supabase.rpc('save_meal_plan', {
    p_client: clientId,
    p_pointer: JSON.parse(toPointer(draft)),
    p_meals: toSaveMeals(draft),
  }).abortSignal(signal));
  if (error) throw Object.assign(new Error(error.message), { code: error.code, details: error.details });
  const rows = (data ?? []) as MealPlanRow[];
  queryClient.setQueryData<ClientMealPlan>(['client-meal-plan', clientId], (old) => {
    if (!old) return old;
    const saved = publishedState(rows, draft);
    return { ...old, ...saved, publishedAt: saved.publishedAt ?? old.publishedAt };
  });
  refreshPlan(clientId, queryClient);
  return rows;
}
