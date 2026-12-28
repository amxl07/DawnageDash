import { createAsyncOutbox, type OutboxSaveResult } from '@/lib/asyncOutbox';
import type { DeliveryFailure } from '@/lib/delivery-errors';
import { supabase } from '@/lib/supabase';

import { persistRun, type RunInput } from './persistRun';

type RunSave = { userId: string; run: RunInput };
export type RunOutboxItem = RunSave & { id: string; queuedAt: number; revision?: number; failure?: DeliveryFailure };

/** What became of a run: on the phone (again), refused for good, or on the server under `id`. */
export type RunDelivery = { userId: string; run: RunInput } & ({ status: 'queued' | 'blocked' } | { status: 'synced'; id: string });
const listeners = new Set<(event: RunDelivery) => void>();
export function subscribeRunDelivery(listener: (event: RunDelivery) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const tell = (event: RunDelivery) => { for (const listener of listeners) listener(event); };

/** One waiting run for each planned run, whichever device or screen it came from. */
const isSameRun = (a: RunSave, b: RunSave) => a.userId === b.userId && a.run.plan_id === b.run.plan_id && a.run.run_id === b.run.run_id;

const outbox = createAsyncOutbox<RunSave, RunOutboxItem>({
  storageKey: 'run-outbox',
  diagnosticArea: 'run',
  belongsTo: (item, userId) => item.userId === userId,
  sameTarget: isSameRun,
  toItem: (input) => ({ ...input, id: `${input.userId}:${input.run.plan_id}:${input.run.run_id}`, queuedAt: Date.now() }),
  onDeliveryState: ({ userId, run }, result) => tell(result.status === 'synced' ? { status: 'synced', userId, run, id: String(result.value) } : { status: result.status === 'blocked' ? 'blocked' : 'queued', userId, run }),
  refreshAuth: async () => {
    const { error } = await supabase.auth.refreshSession();
    if (error) throw error;
  },
});

/** The run is on the phone before anything is sent. Without a signal it stays there and goes later; a refused one stays too. */
export async function saveRun(userId: string, run: RunInput): Promise<OutboxSaveResult<string>> {
  const waiting = (await outbox.read(userId)).find((item) => isSameRun(item, { userId, run }));
  return outbox.save({ userId, run: waiting ? { ...run, id: waiting.run.id } : run }, (item) => persistRun(item.run), (item) => tell({ status: 'queued', userId, run: item.run }));
}

export function flushRunOutbox(userId: string): Promise<number> {
  return outbox.flush(userId, (item) => persistRun(item.run));
}

export function readRunOutbox(userId: string): Promise<RunOutboxItem[]> {
  return outbox.read(userId);
}
