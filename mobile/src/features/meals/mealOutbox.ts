import { createAsyncOutbox, type OutboxSaveResult } from '@/lib/asyncOutbox';
import type { DeliveryFailure } from '@/lib/delivery-errors';
import { supabase } from '@/lib/supabase';

import type { MealLog } from '../../../../shared/meal-log';
import { asStored, changedTo, isSameMeal, persistMeal, takeMealBack, type MealInput, type MealSaid } from './persistMeal';

/** What is to be sent about a meal: what was eaten, or with `back` that it is taken back. */
type MealJob = { userId: string; back?: true } & MealSaid;
export type MealOutboxItem = MealJob & { id: string; queuedAt: number; revision?: number; failure?: DeliveryFailure };

/** What became of a meal: on the phone (again), refused for good, or with the server, where `log` now holds it; null once it was taken back. */
export type MealDelivery = { userId: string; meal: MealInput } & ({ status: 'queued' | 'blocked' } | { status: 'synced'; log: MealLog | null });
const listeners = new Set<(event: MealDelivery) => void>();
export function subscribeMealDelivery(listener: (event: MealDelivery) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const tell = (event: MealDelivery) => { for (const listener of listeners) listener(event); };

const outbox = createAsyncOutbox<MealJob, MealOutboxItem>({
  storageKey: 'meal-outbox',
  diagnosticArea: 'meal',
  belongsTo: (item, userId) => item.userId === userId,
  // One job for each meal of a day, so the last thing said about it counts, also when that is "take it back".
  sameTarget: (item, job) => item.userId === job.userId && isSameMeal(item.meal, job.meal),
  toItem: (job) => ({ ...job, id: `${job.userId}:${job.meal.date}:${job.meal.meal_type}`, queuedAt: Date.now() }),
  onDeliveryState: ({ userId, meal }, result) => tell(result.status === 'synced' ? { status: 'synced', userId, meal, log: result.value as MealLog | null } : { status: result.status === 'blocked' ? 'blocked' : 'queued', userId, meal }),
  // A sign-in that ran out says nothing about the meal: after signing in again it goes by itself.
  retriesAuth: true,
  refreshAuth: async () => {
    const { error } = await supabase.auth.refreshSession();
    if (error) throw error;
  },
});

const send = ({ meal, saidAt, seen, back }: MealOutboxItem): Promise<MealLog | null> => (back ? takeMealBack(meal, { saidAt, seen }) : persistMeal({ meal, saidAt, seen }));
const keep = (job: MealJob) => outbox.save(job, send, ({ userId, meal }) => tell({ status: 'queued', userId, meal }));

const waitingFor = async (userId: string, meal: MealInput) => (await outbox.read(userId)).find((item) => isSameMeal(item.meal, meal));

/**
 * The meal is on the phone before anything is sent. Without a signal it stays there and goes later; a refused one stays too.
 * The numbers follow from the answer and its foods, so the screens needn't work them out. `seen` is the shown meal's `updated_at`.
 */
export async function saveMeal(userId: string, meal: MealInput, seen?: string): Promise<OutboxSaveResult<MealLog>> {
  const waiting = await waitingFor(userId, meal);
  const logged = waiting && !waiting.back;
  // A meal that waits is changed as one that is on the server would be. One that is logged again after it was taken back is a new meal.
  const next = logged ? changedTo(waiting.meal, meal) : asStored(meal);
  // "Try again" sends what was said before; it doesn't say it anew.
  const again = logged && JSON.stringify(next) === JSON.stringify(waiting.meal);
  const said: MealSaid = again ? { meal: next, saidAt: waiting.saidAt, seen: waiting.seen } : { meal: next, saidAt: Date.now(), seen: seen ?? waiting?.seen };
  return keep({ userId, ...said }) as Promise<OutboxSaveResult<MealLog>>;
}

/**
 * Takes a meal back, also one that seems never to have been sent: its answer may only have been lost. Gives the row when it stays,
 * because the coach has answered it or because it was changed later on another device.
 */
export async function removeMeal(userId: string, meal: MealInput, seen?: string): Promise<OutboxSaveResult<MealLog | null>> {
  return keep({ userId, meal, back: true, saidAt: Date.now(), seen: seen ?? (await waitingFor(userId, meal))?.seen });
}

export function flushMealOutbox(userId: string): Promise<number> {
  return outbox.flush(userId, send);
}

export function readMealOutbox(userId: string): Promise<MealOutboxItem[]> {
  return outbox.read(userId);
}
