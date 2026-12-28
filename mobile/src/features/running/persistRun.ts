import { supabase } from '@/lib/supabase';
import type { RunLog } from '../../../../shared/running-plan';

/** A run as it is sent. Its id and the copy of the planned run are made once, when the client opens "Log run". */
export type RunInput = Omit<RunLog, 'created_at' | 'updated_at'>;

/** What the client says about a run. The database lets nothing else of a saved run be changed. */
export const saidOf = ({ date, distance_km, duration_seconds, average_heart_rate, effort, pain, pain_where, notes }: RunInput) =>
  ({ date, distance_km, duration_seconds, average_heart_rate, effort, pain, pain_where, notes });

/**
 * Saves a run, and gives the id of the row that now holds it. When the row is there already (sent before with its answer lost, edited,
 * or logged on another device) that row is changed: a planned run has one log, and the later save wins.
 */
export async function persistRun(input: RunInput): Promise<string> {
  const inserted = await supabase.from('run_logs').insert(input).select('id').maybeSingle();
  if (!inserted.error) {
    if (!inserted.data?.id) throw Object.assign(new Error('The run was saved without a row'), { status: 403 });
    return String(inserted.data.id);
  }
  if (inserted.error.code !== '23505') throw inserted;
  const updated = await supabase.from('run_logs').update(saidOf(input))
    .eq('user_id', input.user_id).eq('plan_id', input.plan_id).eq('run_id', input.run_id).select('id').maybeSingle();
  if (updated.error) throw updated;
  if (!updated.data?.id) throw Object.assign(new Error('No run of this client was changed'), { status: 403 });
  return String(updated.data.id);
}
