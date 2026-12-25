import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { foodFromRow } from '@/lib/nutrition/food-row';
import type { DietTag, Food, FoodPortion } from '@/lib/nutrition/types';

const hundredth = (v: number) => Math.round(v * 100) / 100;

export interface CustomFoodInput {
  name: string;
  serving_size: number;
  serving_unit: string;
  calories: number; protein: number; carbs: number; fats: number;
  diet_tag?: DietTag | null;
  aliases?: string[];
  portions?: FoodPortion[];
}

/**
 * The food list: shared foods plus the signed-in coach's own (row security returns both).
 * Hidden foods are included, marked `hidden`: saved plans still contain them, and their diet and other names feed the
 * diet and allergy warnings. Anything that offers foods to add must skip them (searchFoods, mostUsedFoods, suggestFood do).
 * Loaded once (24 h stale time). addCustomFood inserts a coach-owned, unverified food, returns it,
 * and throws the Supabase message on error (the UI shows it).
 */
export function useFoods({ fresh = false }: {
  /** Read the list again on arriving, however new the copy at hand is: for the page that changes it. */
  fresh?: boolean;
} = {}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['foods'],
    staleTime: 24 * 60 * 60 * 1000,
    refetchOnMount: fresh ? 'always' : true,
    queryFn: async (): Promise<Food[]> => {
      // Page through the list (the API returns at most 1000 rows a call) until a short page, so it never truncates.
      const PAGE = 1000;
      const rows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from('food_items').select('*').order('id').range(from, from + PAGE - 1);
        if (error) throw error;
        const page = (data ?? []) as Record<string, unknown>[];
        rows.push(...page);
        if (page.length < PAGE) break;
      }
      return rows.map(foodFromRow);
    },
  });

  const addCustomFood = async (input: CustomFoodInput): Promise<Food> => {
    if (!user) throw new Error('You need to be signed in to add a food.');
    const { data, error } = await supabase.from('food_items').insert({
      name: input.name.trim(),
      serving_size: input.serving_size,
      serving_unit: input.serving_unit,
      calories: Math.round(input.calories),   // the column is an integer
      protein: hundredth(input.protein), carbs: hundredth(input.carbs), fats: hundredth(input.fats),
      diet_tag: input.diet_tag ?? null,
      aliases: input.aliases ?? [],
      portions: input.portions ?? [],
      coach_id: user.id,
      verified: false,
    }).select().single();
    if (error) throw new Error(error.message);
    await queryClient.invalidateQueries({ queryKey: ['foods'] });
    return foodFromRow(data as Record<string, unknown>);
  };

  const foods = useMemo(() => query.data ?? [], [query.data]);
  return {
    foods, isLoading: query.isLoading, error: query.error, refetch: query.refetch, addCustomFood,
    /** Whether the list has been read at all, and whether a read of it is failed, going on, or waiting for a connection. */
    read: { loaded: query.data !== undefined, failed: query.isError, fetching: query.fetchStatus === 'fetching', waiting: query.fetchStatus === 'paused' },
  };
}
