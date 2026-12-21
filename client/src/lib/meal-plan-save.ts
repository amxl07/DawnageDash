import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { queryClient as appQueryClient } from '@/lib/queryClient';
import { toPointer, toSaveMeals, type MealPlanRow } from '@/lib/nutrition/plan-io';
import type { MealPlanDraft } from '@/lib/nutrition/types';

/**
 * Publishes a plan with the save_meal_plan function: the five meal rows and the client's active plan pointer
 * are replaced together, or not at all. Throws an Error carrying the Postgres message when the call fails
 * (42501: not this client's coach; 22023: input refused), with the Postgres `code` and `details` attached. On success the plan, profile and header queries are refreshed.
 */
export async function publishMealPlan(clientId: string, draft: MealPlanDraft, queryClient: QueryClient = appQueryClient): Promise<MealPlanRow[]> {
  const { data, error } = await supabase.rpc('save_meal_plan', {
    p_client: clientId,
    p_pointer: JSON.parse(toPointer(draft)),
    p_meals: toSaveMeals(draft),
  });
  if (error) throw Object.assign(new Error(error.message), { code: error.code, details: error.details });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['mealPlans'] }),
    queryClient.invalidateQueries({ queryKey: ['userProfile'] }),
    queryClient.invalidateQueries({ queryKey: ['client-meal-plan', clientId] }),
    queryClient.invalidateQueries({ queryKey: ['client-header', clientId] }),   // the client header shows the diet type
  ]);
  return (data ?? []) as MealPlanRow[];
}
