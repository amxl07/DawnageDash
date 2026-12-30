import { onlineManager, useQuery, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { supabase } from '@/lib/supabase';
import { foodFromRow } from '../../../../shared/nutrition/food-row';
import { prepareFoods } from '../../../../shared/nutrition/search';
import type { Food } from '../../../../shared/nutrition/types';
import { foodStore } from './food-store';

/** What the search and the sums need of a food. */
const COLUMNS = ['id', 'name', 'serving_size', 'serving_unit', 'calories', 'protein', 'carbs', 'fats', 'diet_tag', 'aliases', 'portions'];
const PAGE = 1000;
/** For one page, of about 75 KB: enough at 20 kbit a second. When a request fails, the database client's own new tries are in it too. */
const PAGE_TIME = 30_000;
/** Lower than the id of every food. */
const BEFORE_ALL = '00000000-0000-0000-0000-000000000000';
const SLICE = 50;
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** The values of a food in the order of COLUMNS: without the names the list takes a quarter less room. */
type Row = unknown[];
/** `readAt`: when it came from the server. */
type Whole = { foods: Food[]; readAt: number };
type List = Whole | { foods: Food[]; readAt: null };   // null while it is still being made ready
type Show = (foods: Food[]) => void;

/** One of the future is old too: the clock was wrong then, or it is now. */
const isOld = ({ readAt }: Whole) => Date.now() < readAt || Date.now() > readAt + WEEK;
// Only verified foods were asked for.
const foodOf = (row: Row): Food => foodFromRow({ ...Object.fromEntries(COLUMNS.map((column, index) => [column, row[index]])), verified: true });

/**
 * The answer, or an error after the time limit. A request has no limit of its own, so an answer that is lost on the way would be waited
 * for until the app is closed. Stopping the request isn't enough: before it is sent, the sign-in may have to be renewed first.
 */
async function inTime<T>(ask: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const request = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new Error('The food list took too long')); request.abort(); }, PAGE_TIME);
  });
  try {
    return await Promise.race([ask(request.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The verified foods that everybody may use. All of them, or it throws. */
async function readServer(): Promise<Row[]> {
  const rows: Row[] = [];
  let last = BEFORE_ALL;
  for (;;) {
    // By id and not by number: a food that is hidden or added meanwhile would move the others to another page.
    const { data, count, error } = await inTime((signal) => supabase.from('food_items').select(COLUMNS.join(','), { count: 'exact' })
      .eq('verified', true).is('coach_id', null).eq('hidden', false).gt('id', last).order('id').limit(PAGE).abortSignal(signal));
    if (error) throw error;
    // Somebody who signed out meanwhile isn't refused: they get an empty answer. A page is only asked for when there is more.
    if (!data.length || count === null) throw new Error('The food list came only in part');
    const foods = data as unknown as Record<string, unknown>[];
    rows.push(...foods.map((row) => COLUMNS.map((column) => row[column])));
    if (foods.length >= count) return rows;   // the count is of the foods after `last`
    last = String(foods[foods.length - 1].id);
  }
}

/** Makes the foods ready for the search, a slice at a time, and lets the page do something else in between. */
async function madeReady(slices: number, rowsOf: (slice: number) => Row[], show: Show): Promise<Food[]> {
  const foods: Food[] = [];
  let shown = 0;
  for (let slice = 0; slice < slices; slice++) {
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    const from = foods.length;
    foods.push(...rowsOf(slice).map(foodOf));
    prepareFoods(foods, from, SLICE);
    // Each time there is twice as much: a search starts over with what it is shown.
    if (foods.length >= 2 * shown) {
      show([...foods]);
      shown = foods.length;
    }
  }
  return foods;
}

/**
 * What is kept: a line about the list, then a line for each slice, so that a cheap phone never has to read all of it at once. The first
 * line says how long the rest is, which tells a file that was cut off, and which columns there are, which tells one of another version.
 */
function written(slices: string[], readAt: number): string {
  const foods = slices.join('\n');
  return `${JSON.stringify({ columns: COLUMNS.join(','), readAt, length: foods.length })}\n${foods}`;
}
function parsed(text: string): { slices: string[]; readAt: number } {
  const [about] = text.split('\n', 1);
  const { columns, readAt, length } = JSON.parse(about) as Record<string, unknown>;
  const foods = text.slice(about.length + 1);
  if (columns !== COLUMNS.join(',') || typeof readAt !== 'number' || length !== foods.length) throw new Error('This isn’t a whole food list');
  return { slices: foods.split('\n'), readAt };
}

/** null when there is none that can be used. A broken one is thrown away; one that can't be read now may be whole, so it stays. */
async function fromPhone(show: Show): Promise<Whole | null> {
  const text = await foodStore.read().catch(() => null);
  if (text === null) return null;
  try {
    const { slices, readAt } = parsed(text);
    return { foods: await madeReady(slices.length, (slice) => JSON.parse(slices[slice]) as Row[], show), readAt };
  } catch {
    await foodStore.remove();
    return null;
  }
}

async function fromServer(show: Show): Promise<Whole> {
  // Asked without a connection, the client of the server tries again for seven seconds and more.
  if (!onlineManager.isOnline()) throw new Error('There is no connection to read the food list');
  const readAt = Date.now();
  const rows = await readServer();
  const slices: string[] = [];
  const foods = await madeReady(Math.ceil(rows.length / SLICE), (slice) => {
    const some = rows.slice(slice * SLICE, (slice + 1) * SLICE);
    slices.push(JSON.stringify(some));
    return some;
  }, show);
  // Without room for it, or in a private browser window, it is there as long as the app is open.
  await foodStore.write(written(slices, readAt)).catch(() => undefined);
  return { foods, readAt };
}

const KEY = ['food-list'];

/** The list that is here, or on the phone. One from the server when there is none, or when it is old; until that is whole, the old one stays. */
async function readList({ client }: { client: QueryClient }): Promise<List> {
  // Signing out empties the memory. Then nobody waits for this any more, and who signs in next has a reading of their own.
  const reading = () => client.getQueryCache().find({ queryKey: KEY });
  const mine = reading();
  const show = (list: List) => { if (mine && reading() === mine) client.setQueryData(KEY, list); };
  const showPart = (foods: Food[]) => show({ foods, readAt: null });
  const here = client.getQueryData<List>(KEY);
  const list = here && here.readAt !== null ? here : await fromPhone(showPart);
  if (!list) return fromServer(showPart);
  if (!isOld(list)) return list;
  show(list);   // it is still shown when this fails
  return fromServer(() => undefined);
}

const NONE: Food[] = [];

/**
 * The food list, kept on this device and shared by all screens; read once a screen wants it. While it is `loading`, `foods` has what is
 * ready so far. It holds nothing about a person, so signing out leaves it on the device.
 */
export function useFoodList(wanted: boolean): { state: 'loading' | 'ready' | 'missing'; foods: Food[]; retry: () => void } {
  const { data, failureReason, refetch } = useQuery({
    queryKey: KEY, queryFn: readList, enabled: wanted, meta: { persist: false },
    staleTime: 0, refetchOnMount: true, refetchOnReconnect: true,   // readList knows whether the list is old
    retry: false,   // the client of the server does that, for each page
    structuralSharing: false,   // comparing thousands of foods one by one would hold up the page
  });
  // The reason is gone as soon as it is tried again. `isError` stays, when a part of the list had been shown.
  const state = data && data.readAt !== null ? 'ready' : failureReason ? 'missing' : 'loading';
  const retry = useCallback(() => { void refetch({ cancelRefetch: false }); }, [refetch]);
  return { state, foods: state === 'missing' ? NONE : data?.foods ?? NONE, retry };
}
