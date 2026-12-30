import { skipToken, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { calendarDaysEnding, localDateString } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { knownNumber, type MealLog } from '../../../../shared/meal-log';
import { isFirstTap, readMealOutbox, type MealDelivery, type MealOutboxItem } from './mealOutbox';
import { isPhotoGone } from './mealPhoto';
import { changedTo, isSameMeal, type MealInput } from './persistMeal';

/**
 * `photoGone`: it is blocked because it has only a photo, and that isn't on this device any more. `firstTap`: it is one tap that waits, from a
 * client who was shown no meal, and it hides what may be there.
 */
export type ShownMeal = MealLog & { delivery: 'synced' | 'queued' | 'blocked'; photoGone?: true; firstTap?: true };
export type MealAnswer = { liked: boolean; body: string | null };
export type Meals = {
  /** error: something couldn't be read, so no day may be called empty. It stays so while that is tried again. */
  state: 'loading' | 'error' | 'ready';
  /** What couldn't be read is being asked for again just now. */
  isTrying: boolean;
  /** Of the last 30 days. What waits on the phone lies over what was read. That and what was sent since are there also when nothing could be read. */
  logs: ShownMeal[];
  /** The coach's, by the id of the logged meal. */
  answers: Map<string, MealAnswer>;
  refresh: () => void;
};
type AnswerRow = MealAnswer & { meal_log_id: string };

/** A shown meal as it is sent. */
export const inputOf = ({ created_at: _created, updated_at: _updated, photo_removed_at: _removed, delivery: _delivery, photoGone: _gone, firstTap: _tap, ...meal }: ShownMeal): MealInput => meal;

/** How many days of meals the app reads, today included. */
export const DAYS_READ = 30;
/** `sent`: the meals that were sent while `logs` was never read. They are known, but they aren't the whole list. */
const key = (userId: string | undefined, kind: 'logs' | 'sent' | 'answers' | 'waiting') => ['meals', userId, kind] as const;
/** The first of the last so many days, today included. */
const firstOf = (days: number) => calendarDaysEnding(localDateString(), days)[0];

/** Numbers from the database may arrive as text. */
const readMeal = (row: MealLog): MealLog => ({ ...row, calories: knownNumber(row.calories), protein: knownNumber(row.protein), carbs: knownNumber(row.carbs), fats: knownNumber(row.fats) });

async function readLogs(userId: string): Promise<MealLog[]> {
  const { data, error } = await supabase.from('meal_logs').select('*').eq('user_id', userId).gte('date', firstOf(DAYS_READ)).order('date');
  if (error) throw error;
  return (data as MealLog[]).map(readMeal);
}

/** An answer has no day of its own, but it is never older than its meal. One day more, because the server's day can begin after the client's. */
async function readAnswers(userId: string): Promise<AnswerRow[]> {
  const { data, error } = await supabase.from('meal_replies').select('meal_log_id, liked, body').eq('client_id', userId).gte('created_at', firstOf(DAYS_READ + 1)).order('created_at');
  if (error) throw error;
  return data as AnswerRow[];
}

const deliveryOf = (item: MealOutboxItem) => (item.failure && !item.failure.retryable ? 'blocked' as const : 'queued' as const);
const stateOf = (item: MealOutboxItem): Pick<ShownMeal, 'delivery' | 'photoGone' | 'firstTap'> =>
  ({ delivery: deliveryOf(item), ...(isPhotoGone(item.failure) ? { photoGone: true } : {}), ...(isFirstTap(item) ? { firstTap: true } : {}) });

/** What waits, on the meal that is there already or as a new one. A meal keeps its id, so that the coach's answer stays with it. */
function layOver(logs: MealLog[], waiting: MealOutboxItem[]): ShownMeal[] {
  const shown = logs.flatMap((log): ShownMeal[] => {
    const item = waiting.find(({ meal }) => isSameMeal(meal, log));
    if (!item) return [{ ...log, delivery: 'synced' }];
    // Taken back: it is gone, unless the server refused that. Then it is still what the coach sees.
    if (item.back) return deliveryOf(item) === 'blocked' ? [{ ...log, delivery: 'synced' }] : [];
    return [{ ...changedTo(log, item.meal), ...stateOf(item) }];
  });
  const fresh = waiting.filter((item) => !item.back && !logs.some((log) => isSameMeal(log, item.meal))).map((item): ShownMeal => {
    const at = new Date(item.queuedAt).toISOString();
    // What the client had seen, if there was something: the next change of this meal needs it.
    return { ...item.meal, photo_removed_at: null, created_at: at, updated_at: item.seen ?? at, ...stateOf(item) };
  });
  return [...shown, ...fresh];
}

/** The client's logged meals and the coach's answers. Works from the gym-ready pack without a signal. */
export function useMeals(): Meals {
  const { user } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const enabled = Boolean(userId);
  const logs = useQuery({ queryKey: key(userId, 'logs'), queryFn: () => readLogs(userId!), enabled });
  const answers = useQuery({ queryKey: key(userId, 'answers'), queryFn: () => readAnswers(userId!), enabled });
  const sent = useQuery<MealLog[]>({ queryKey: key(userId, 'sent'), queryFn: skipToken });
  const waiting = useQuery({ queryKey: key(userId, 'waiting'), queryFn: () => readMealOutbox(userId!), enabled, staleTime: 0 });
  const missing = [logs, answers, waiting].filter((part) => part.data === undefined);
  // A read that starts again is "pending" once more, so that it failed before is told by its count.
  const failed = missing.filter((part) => part.errorUpdateCount > 0);
  const known = logs.data ?? sent.data;

  return {
    state: missing.length === 0 ? 'ready' : failed.length ? 'error' : 'loading',
    isTrying: failed.some((part) => part.isFetching),
    logs: useMemo(() => (waiting.data ? layOver(known ?? [], waiting.data) : []), [known, waiting.data]),
    answers: useMemo(() => new Map((answers.data ?? []).map(({ meal_log_id, liked, body }) => [meal_log_id, { liked, body }])), [answers.data]),
    // Joins a read that is under way, instead of starting it over.
    refresh: useCallback(() => { void queryClient.invalidateQueries({ queryKey: ['meals', userId] }, { cancelRefetch: false }); }, [queryClient, userId]),
  };
}

/** Once a meal is on the phone it is read from there. A page that waits for this has it in `logs` before it shows anything else. */
export const readWaitingMeals = (queryClient: QueryClient, userId: string): Promise<void> => queryClient.invalidateQueries({ queryKey: key(userId, 'waiting') });

/**
 * What the screens know once a meal was kept, refused, sent or taken back. It goes into the meals that were read before they are read
 * again: it no longer waits on the phone, and it must not look like a meal that wasn't logged if that reading fails. When none were ever
 * read it is kept beside them. Unlike a run it never starts a program, so the profile isn't read again.
 */
export function afterMealDelivery(queryClient: QueryClient, event: MealDelivery): void {
  const { userId, meal } = event;
  if (event.status !== 'synced') {
    void queryClient.invalidateQueries({ queryKey: key(userId, 'waiting') });
    return;
  }
  const now = event.log && readMeal(event.log);
  const wasRead = queryClient.getQueryData(key(userId, 'logs')) !== undefined;
  queryClient.setQueryData<MealLog[]>(key(userId, wasRead ? 'logs' : 'sent'), (logs = []) => {
    if (!now) return logs.filter((log) => !isSameMeal(log, meal));
    return logs.some((log) => isSameMeal(log, now)) ? logs.map((log) => (isSameMeal(log, now) ? now : log)) : [...logs, now];
  });
  // A first read that is under way may have begun before this meal came. Without this the new one would only wait for its answer.
  if (!wasRead) void queryClient.cancelQueries({ queryKey: key(userId, 'logs') });
  void queryClient.invalidateQueries({ queryKey: ['meals', userId] });
}
