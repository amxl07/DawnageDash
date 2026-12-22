import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import type { DietTag, Food, FoodPortion } from '@/lib/nutrition/types';

const DIET_TAGS: DietTag[] = ['veg', 'egg', 'non_veg', 'vegan'];
const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : 0;
  return Number.isFinite(x) ? x : 0;
};

function toPortion(raw: unknown): FoodPortion | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const base = n(p.base_amount);
  if (typeof p.label !== 'string' || !p.label || base <= 0) return null;
  const out: FoodPortion = { label: p.label, base_amount: base };
  if (typeof p.plural === 'string' && p.plural) out.plural = p.plural;
  if (n(p.grams) > 0) out.grams = n(p.grams);
  if (n(p.step) > 0) out.step = n(p.step);
  return out;
}

/** Maps a food_items row to a Food, tolerating nulls, numeric strings and rows from before migration 18. */
export function foodFromRow(row: Record<string, unknown>): Food {
  let portions: unknown = row.portions;
  if (typeof portions === 'string') { try { portions = JSON.parse(portions); } catch { portions = []; } }
  const tag = row.diet_tag as DietTag;
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    serving_size: n(row.serving_size) || 100,
    serving_unit: typeof row.serving_unit === 'string' && row.serving_unit ? row.serving_unit : 'g',
    calories: n(row.calories), protein: n(row.protein), carbs: n(row.carbs), fats: n(row.fats),
    verified: row.verified === true,
    diet_tag: DIET_TAGS.includes(tag) ? tag : null,
    aliases: Array.isArray(row.aliases) ? row.aliases.filter((a): a is string => typeof a === 'string') : [],
    portions: Array.isArray(portions) ? portions.map(toPortion).filter((p): p is FoodPortion => p !== null) : [],
    coach_id: typeof row.coach_id === 'string' ? row.coach_id : null,
    hidden: row.hidden === true,
  };
}

const tenth = (v: number) => Math.round(v * 10) / 10;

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
export function useFoods() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['foods'],
    staleTime: 24 * 60 * 60 * 1000,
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
      protein: tenth(input.protein), carbs: tenth(input.carbs), fats: tenth(input.fats),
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
  return { foods, isLoading: query.isLoading, error: query.error, refetch: query.refetch, addCustomFood };
}
