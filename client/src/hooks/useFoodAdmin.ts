import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Food } from '@/lib/nutrition/types';

/** Row security matches no row for one the caller may not touch, and that is no error: it has to be said here. */
const REFUSED = "You can't change this food. It belongs to someone else or was removed.";
const CHANGED = 'It was changed or removed since the list was read. Check it and try again.';

type Answer = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/** Changes rows of the food list. Each throws what to tell the person, and the list is read again either way. */
export function useFoodAdmin() {
  const queryClient = useQueryClient();
  const write = async (request: Answer, nothing = REFUSED) => {
    try {
      const { data, error } = await request;
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error(nothing);
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['foods'] });
    }
  };
  const table = () => supabase.from('food_items');

  return {
    /** Only the columns that changed. */
    update: (id: string, patch: Record<string, unknown>) => write(table().update(patch).eq('id', id).select()),
    remove: (id: string) => write(table().delete().eq('id', id).select()),
    /** Marks the food checked, only while its row still says what was checked: a coach may have changed it since. */
    verify: (food: Food) => write(table().update({ verified: true }).eq('id', food.id).eq('name', food.name)
      .eq('serving_size', food.serving_size).eq('calories', food.calories).eq('protein', food.protein).eq('carbs', food.carbs).eq('fats', food.fats)
      .select(), CHANGED),
    setHidden: (id: string, hidden: boolean) => write(table().update({ hidden }).eq('id', id).select()),
  };
}
