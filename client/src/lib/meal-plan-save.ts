import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { queryClient as appQueryClient } from '@/lib/queryClient';
import type { ClientMealPlan } from '@/hooks/useClientMealPlan';
import { publishedState, toPointer, toSaveMeals, type MealPlanRow } from '@/lib/nutrition/plan-io';
import type { MealPlanDraft } from '@/lib/nutrition/types';

/**
 * Publishes a plan with the save_meal_plan function: the five meal rows and the client's active plan pointer
 * are replaced together, or not at all. Throws an Error carrying the Postgres message when the call fails
 * (42501: not this client's coach; 22023: input refused), with the Postgres `code` and `details` attached.
 * On success the client's plan in the query cache is set from the saved rows first, so the builder knows it is published
 * even if the refresh that follows fails. Then the plan, profile and header queries are refreshed.
 */
export async function publishMealPlan(clientId: string, draft: MealPlanDraft, queryClient: QueryClient = appQueryClient): Promise<MealPlanRow[]> {
  const { data, error } = await supabase.rpc('save_meal_plan', {
    p_client: clientId,
    p_pointer: JSON.parse(toPointer(draft)),
    p_meals: toSaveMeals(draft),
  });
  if (error) throw Object.assign(new Error(error.message), { code: error.code, details: error.details });
  const rows = (data ?? []) as MealPlanRow[];
  queryClient.setQueryData<ClientMealPlan>(['client-meal-plan', clientId], (old) => {
    if (!old) return old;
    const saved = publishedState(rows, draft);
    return { ...old, ...saved, publishedAt: saved.publishedAt ?? old.publishedAt };
  });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['mealPlans'] }),
    queryClient.invalidateQueries({ queryKey: ['userProfile'] }),
    queryClient.invalidateQueries({ queryKey: ['client-meal-plan', clientId] }),
    queryClient.invalidateQueries({ queryKey: ['client-header', clientId] }),   // the client header shows the diet type
  ]);
  return rows;
}
