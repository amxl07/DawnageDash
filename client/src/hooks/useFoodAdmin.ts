import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Food } from '@/lib/nutrition/types';

/** Row security matches no row for one the caller may not touch, and that is no error: it has to be said here. */
const REFUSED = "You can't change this food. It belongs to someone else or was removed.";
const CHANGED = 'It was changed or removed since the list was read.';
/** The open dialog still compares with what it was opened on, so saving again from it is refused. */
const REOPEN = `${CHANGED} Close this and open it again to see it as it is now.`;
const CHECK = `${CHANGED} Check it and try again.`;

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

  /** A change that only goes through while the row still says what was read: someone else may have changed it since. */
  const asRead = (food: Food, patch: Record<string, unknown>, changed: string) => {
    let request = table().update(patch).eq('id', food.id).eq('name', food.name).eq('verified', food.verified);
    for (const key of ['calories', 'protein', 'carbs', 'fats'] as const) {
      request = food.missing?.includes(key) ? request.is(key, null) : request.eq(key, food[key]);
    }
    request = food.missing?.includes('serving_size') ? request.or('serving_size.is.null,serving_size.lte.0') : request.eq('serving_size', food.serving_size);
    return write(request.select(), changed);
  };

  return {
    /** Only the columns that changed, to the food as the dialog was opened on it. */
    update: (food: Food, patch: Record<string, unknown>) => asRead(food, patch, REOPEN),
    remove: (id: string) => write(table().delete().eq('id', id).select()),
    /** Marks the food checked. */
    verify: (food: Food) => asRead(food, { verified: true }, CHECK),
    /** Hides or shows: `patch` holds `hidden`, and `verified: false` for a food that comes back unverified. */
    setHidden: (id: string, patch: { hidden: boolean; verified?: false }) => write(table().update(patch).eq('id', id).select()),
  };
}
