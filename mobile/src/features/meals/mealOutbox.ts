import { createAsyncOutbox, type OutboxSaveResult } from '@/lib/asyncOutbox';
import { classifyDeliveryFailure, type DeliveryFailure } from '@/lib/delivery-errors';
import { supabase } from '@/lib/supabase';

import type { MealLog } from '../../../../shared/meal-log';
import { letGoOf, lookForMealPhoto, sendMealPhoto } from './mealPhoto';
import { find } from './mealPhotoFiles';
import { asStored, changedTo, isBare, isSameMeal, persistMeal, rowOf, takeMealBack, type MealInput, type MealSaid } from './persistMeal';

/** What is to be sent about a meal: what was eaten, or with `back` that it is taken back. `oldPhotos`: those it had while it waited. */
type MealJob = { userId: string; back?: true; oldPhotos?: string[] } & MealSaid;
export type MealOutboxItem = MealJob & { id: string; queuedAt: number; revision?: number; failure?: DeliveryFailure };

/**
 * What became of a meal: on the phone (again), refused for good, or with the server, where `log` now holds it; null once it was taken back.
 * `said`: the client has just logged it, changed it or taken it back. Without it, it was only tried again.
 */
export type MealDelivery = { userId: string; meal: MealInput } & ({ status: 'queued'; said?: true } | { status: 'blocked' } | { status: 'synced'; log: MealLog | null });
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

/** So long a meal waits for a photo of which nobody can say whether it can ever be sent. */
const DAY = 24 * 60 * 60_000;

/**
 * The meal as it can be saved: its photo is on the server, or it goes without one that is refused or lost. With only a photo there would be
 * nothing left to save, so then it stays, with that failure. A trouble that passes holds every meal back until the photo is there.
 */
async function withItsPhoto({ meal, saidAt }: MealSaid): Promise<MealInput> {
  const { photo } = meal;
  if (!photo) return meal;
  const uri = await find(photo);
  // Its file goes once it was sent. So mostly the row has it already, and only the rest of the meal was changed.
  if (!uri && (await rowOf(meal))?.photo === photo) return meal;
  try {
    const isLate = Date.now() - saidAt > DAY;
    await (uri ? sendMealPhoto({ path: photo, uri }, isLate) : lookForMealPhoto(photo, isLate));
    return meal;
  } catch (error) {
    const { retryable, kind } = classifyDeliveryFailure(error);
    if (retryable || kind === 'auth' || (meal.status === 'other' && !meal.items)) throw error;
    return { ...meal, photo: null };
  }
}

/** The photo, then the meal, and only when that is confirmed goes every photo that this meal had and the row doesn't name. */
async function send({ meal, saidAt, seen, back, oldPhotos = [] }: MealOutboxItem): Promise<MealLog | null> {
  const photos = new Set([meal.photo, ...oldPhotos]);
  const replaced = (row: MealLog) => { photos.add(row.photo); };
  const row = back ? await takeMealBack(meal, { saidAt, seen }, replaced) : await persistMeal({ meal: await withItsPhoto({ meal, saidAt }), saidAt, seen }, replaced);
  await letGoOf([...photos].filter((photo): photo is string => photo !== null), row?.photo ?? null);
  return row;
}

/**
 * `taken` is a photo that was just taken for it; a skipped meal has no place for one. What it doesn't have any more goes once it is sent.
 * `onKept`: it is on the phone.
 */
function keep(job: MealJob, waiting: MealOutboxItem | undefined, taken: string | null = null, onKept?: () => void) {
  const oldPhotos = [...waiting?.oldPhotos ?? [], waiting?.meal.photo ?? null, taken].filter((photo): photo is string => photo !== null && photo !== job.meal.photo);
  return outbox.save({ ...job, oldPhotos }, send, ({ userId, meal }) => { tell({ status: 'queued', said: true, userId, meal }); onKept?.(); });
}

const waitingFor = async (userId: string, meal: MealInput) => (await outbox.read(userId)).find((item) => isSameMeal(item.meal, meal));

/** What waits is one tap, by a client who was shown nothing. */
export const isFirstTap = ({ back, seen, meal }: MealOutboxItem): boolean => !back && seen === undefined && isBare(meal);
/** Such a tap isn't a meal that they have seen. So another tap after it, or taking it back, goes on from "shown nothing", until more is said. */
const seenBefore = (waiting: MealOutboxItem | undefined, meal: MealInput, seen: string | undefined) =>
  (waiting && isFirstTap(waiting) && isBare(meal) ? undefined : seen ?? waiting?.seen);

/**
 * The meal is on the phone before anything is sent. Without a signal it stays there and goes later; a refused one stays too.
 * The numbers follow from the answer and its foods, so the screens needn't work them out. `seen` is the shown meal's `updated_at`; without
 * it the client was shown none, and that decides what one tap may replace (persistMeal).
 */
export async function saveMeal(userId: string, meal: MealInput, seen?: string, onKept?: () => void): Promise<OutboxSaveResult<MealLog>> {
  const waiting = await waitingFor(userId, meal);
  const logged = waiting && !waiting.back;
  // A meal that waits is changed as one that is on the server would be. One that is logged again after it was taken back is a new meal.
  const next = logged ? changedTo(waiting.meal, meal) : asStored(meal);
  // "Try again" sends what was said before; it doesn't say it anew.
  const again = logged && JSON.stringify(next) === JSON.stringify(waiting.meal);
  const said: MealSaid = again ? { meal: next, saidAt: waiting.saidAt, seen: waiting.seen } : { meal: next, saidAt: Date.now(), seen: seenBefore(waiting, next, seen) };
  return keep({ userId, ...said }, waiting, meal.photo, onKept) as Promise<OutboxSaveResult<MealLog>>;
}

/** Saves it as saveMeal does, for a page that needn't wait for the server: a photo may take long. It fails only when the phone can't keep the meal. */
export function keepMeal(userId: string, meal: MealInput, seen?: string): Promise<void> {
  return new Promise((resolve, reject) => { saveMeal(userId, meal, seen, resolve).then(() => resolve(), reject); });
}

/**
 * Takes a meal back, also one that seems never to have been sent: its answer may only have been lost. Gives the row when it stays,
 * because the coach has answered it, because it was changed later on another device, or because only a tap was taken back and it says more.
 */
export async function removeMeal(userId: string, meal: MealInput, seen?: string): Promise<OutboxSaveResult<MealLog | null>> {
  const waiting = await waitingFor(userId, meal);
  return keep({ userId, meal, back: true, saidAt: Date.now(), seen: seenBefore(waiting, meal, seen) }, waiting);
}

export function flushMealOutbox(userId: string): Promise<number> {
  return outbox.flush(userId, send);
}

export function readMealOutbox(userId: string): Promise<MealOutboxItem[]> {
  return outbox.read(userId);
}
