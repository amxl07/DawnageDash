import { createAsyncOutbox, type OutboxSaveResult } from '@/lib/asyncOutbox';
import type { DeliveryFailure } from '@/lib/delivery-errors';
import { supabase } from '@/lib/supabase';

import type { RunLog } from '../../../../shared/running-plan';
import { persistRun, saidOf, type RunInput, type RunSaid } from './persistRun';

type RunSave = { userId: string } & RunSaid;
export type RunOutboxItem = RunSave & { id: string; queuedAt: number; revision?: number; failure?: DeliveryFailure };

/** What became of a run: on the phone (again), refused for good, or on the server, where `log` now holds it. */
export type RunDelivery = { userId: string; run: RunInput } & ({ status: 'queued' | 'blocked' } | { status: 'synced'; log: RunLog });
const listeners = new Set<(event: RunDelivery) => void>();
export function subscribeRunDelivery(listener: (event: RunDelivery) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const tell = (event: RunDelivery) => { for (const listener of listeners) listener(event); };

/** One waiting run for each planned run, whichever device or screen it came from. */
const isSameRun = (a: Pick<RunSave, 'userId' | 'run'>, b: Pick<RunSave, 'userId' | 'run'>) => a.userId === b.userId && a.run.plan_id === b.run.plan_id && a.run.run_id === b.run.run_id;

const outbox = createAsyncOutbox<RunSave, RunOutboxItem>({
  storageKey: 'run-outbox',
  diagnosticArea: 'run',
  belongsTo: (item, userId) => item.userId === userId,
  sameTarget: isSameRun,
  toItem: (input) => ({ ...input, id: `${input.userId}:${input.run.plan_id}:${input.run.run_id}`, queuedAt: Date.now() }),
  onDeliveryState: ({ userId, run }, result) => tell(result.status === 'synced' ? { status: 'synced', userId, run, log: result.value as RunLog } : { status: result.status === 'blocked' ? 'blocked' : 'queued', userId, run }),
  // A sign-in that ran out says nothing about the run: after signing in again it goes by itself.
  retriesAuth: true,
  refreshAuth: async () => {
    const { error } = await supabase.auth.refreshSession();
    if (error) throw error;
  },
});

const send = ({ run, saidAt, seen }: RunOutboxItem) => persistRun({ run, saidAt, seen });

/** The run is on the phone before anything is sent. Without a signal it stays there and goes later; a refused one stays too. */
export async function saveRun(userId: string, run: RunInput, seen?: string): Promise<OutboxSaveResult<RunLog>> {
  const waiting = (await outbox.read(userId)).find((item) => isSameRun(item, { userId, run }));
  // "Try again" sends what was said before; it doesn't say it anew.
  const again = waiting && JSON.stringify(saidOf(waiting.run)) === JSON.stringify(saidOf(run));
  const said: RunSaid = again ? { run: waiting.run, saidAt: waiting.saidAt, seen: waiting.seen } : { run: waiting ? { ...run, id: waiting.run.id } : run, saidAt: Date.now(), seen };
  return outbox.save({ userId, ...said }, send, (item) => tell({ status: 'queued', userId, run: item.run }));
}

export function flushRunOutbox(userId: string): Promise<number> {
  return outbox.flush(userId, send);
}

export function readRunOutbox(userId: string): Promise<RunOutboxItem[]> {
  return outbox.read(userId);
}
