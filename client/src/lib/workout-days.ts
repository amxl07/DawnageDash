/** How the days of a workout plan or template are saved, so that a dropped connection never leaves anyone without them or with a mix. */
import { supabase } from './supabase';

/** A client's own days for one choice. */
export function clientDays(clientId: string, choice: { level: string; workoutType: string; subCategory: string | null | undefined; daysPerWeek: number }) {
  const days = supabase.from('workout_plans').select('*').eq('user_id', clientId)
    .eq('level', choice.level).eq('workout_type', choice.workoutType).eq('days_per_week', choice.daysPerWeek);
  return choice.subCategory ? days.eq('sub_category', choice.subCategory) : days.is('sub_category', null);
}

/**
 * Writes `days` over the rows that `reading` finds, in one request: all of them are saved, or nothing has changed. What is left over (a day
 * that was there twice, one that `days` no longer has, or another plan: see `mayReplace`) stays until the function that comes back is
 * called, as the last step. If that fails, a day that is no longer meant to be there still shows until the next save.
 */
export async function putDays(
  table: 'workout_plans' | 'workout_templates',
  reading: PromiseLike<{ data: any[] | null; error: unknown }>,
  days: { day_number: number; [column: string]: unknown }[],
  mayReplace: (row: any) => boolean = () => true,
): Promise<() => Promise<void>> {
  const { data, error } = await reading;
  if (error) throw error;
  const there = data ?? [];
  // Where a day is there twice, the pages and the phone app show the higher id. That row gets the new day, so a left-over one never shows.
  const free = there.filter(mayReplace).sort((a, b) => (a.id > b.id ? -1 : 1));
  // A row that is written over keeps its times unless it is given new ones, and which template counts goes by them. "now" is the database's clock.
  const times = Object.fromEntries(['created_at', 'updated_at'].filter((column) => there[0] && column in there[0]).map((column) => [column, 'now']));
  const rows = days.map((day) => {
    const at = free.findIndex((row) => row.day_number === day.day_number);
    return { ...day, id: at < 0 ? crypto.randomUUID() : (free.splice(at, 1)[0].id as string), ...times };
  });
  const { error: writeError } = await supabase.from(table).upsert(rows);
  if (writeError) throw writeError;

  const written = new Set(rows.map((row) => row.id));
  const left = there.map((row) => row.id as string).filter((id) => !written.has(id));
  return async () => {
    if (!left.length) return;
    const { error: removeError } = await supabase.from(table).delete().in('id', left);
    if (removeError) throw new Error("The new days are saved, but the old ones couldn't be removed. Please try again.");
  };
}
