import { supabase } from '@/lib/supabase';
import type { RunLog } from '../../../../shared/running-plan';

/** A run as it is sent. Its id and the copy of the planned run are made once, when the client opens "Log run". */
export type RunInput = Omit<RunLog, 'created_at' | 'updated_at'>;

/** What the client says about a run. The database lets nothing else of a saved run be changed. */
export const saidOf = ({ date, distance_km, duration_seconds, average_heart_rate, effort, pain, pain_where, notes }: RunInput) =>
  ({ date, distance_km, duration_seconds, average_heart_rate, effort, pain, pain_where, notes });

/** What a client said about a run: when, by the clock of their phone, and the `updated_at` of the saved run they had before them, if any. */
export type RunSaid = { run: RunInput; saidAt: number; seen?: string };

/**
 * Saves a run, and gives the row that now holds it. A planned run has one log, and what was said last counts. So when the row is there
 * already (sent before with its answer lost, edited, or logged on another device) it is changed, unless somebody changed it after this
 * was said: a phone may send a run hours later. Only then the phone's clock matters; a row the client had seen, or made, is simply changed.
 */
export async function persistRun({ run, saidAt, seen }: RunSaid): Promise<RunLog> {
  const inserted = await supabase.from('run_logs').insert(run).select('*').maybeSingle();
  if (!inserted.error) {
    if (!inserted.data?.id) throw Object.assign(new Error('The run was saved without a row'), { status: 403 });
    return inserted.data as RunLog;
  }
  if (inserted.error.code !== '23505') throw inserted;

  const there = await supabase.from('run_logs').select('*').eq('user_id', run.user_id).eq('plan_id', run.plan_id).eq('run_id', run.run_id).maybeSingle();
  if (there.error) throw there;
  const row = there.data as RunLog | null;
  if (!row?.id) throw Object.assign(new Error('The run that is there isn’t this client’s'), { status: 403 });
  const known = row.updated_at === seen || (row.id === run.id && row.updated_at === row.created_at);
  if (!known && Date.parse(row.updated_at) > saidAt) return row;

  const updated = await supabase.from('run_logs').update(saidOf(run)).eq('user_id', run.user_id).eq('plan_id', run.plan_id).eq('run_id', run.run_id).select('*').maybeSingle();
  if (updated.error) throw updated;
  if (!updated.data?.id) throw Object.assign(new Error('No run of this client was changed'), { status: 403 });
  return updated.data as RunLog;
}
