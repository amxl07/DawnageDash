import AsyncStorage from '@react-native-async-storage/async-storage';

import type { MealInput } from './persistMeal';

/**
 * By which marks this phone knows a saved meal as its own work: the time of the last answer it got, and what it sent since without an
 * answer. Without them it would take its own change for somebody else's, and drop what the client said while that change was under way.
 * They are on the phone, because the app may be closed in between, and not with the waiting meal, because that goes once it is sent.
 */
const KEY = 'meal-outbox:own';
/** The last ones written; more than anybody logs in the days that can still be changed. */
const MEALS = 100;

type MealPlace = Pick<MealInput, 'user_id' | 'date' | 'meal_type'>;
const keyOf = ({ user_id, date, meal_type }: MealPlace) => `${user_id}:${date}:${meal_type}`;

/** One after the other: several meals may be sent at the same time, and they share one entry on the phone. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work, work);
  last = next.catch(() => undefined);
  return next;
}

async function readAll(): Promise<Record<string, string[]>> {
  try { return (JSON.parse(await AsyncStorage.getItem(KEY) ?? '{}') ?? {}) as Record<string, string[]>; }
  catch { return {}; }
}

export function ownMarks(meal: MealPlace): Promise<string[]> {
  return inTurn(async () => (await readAll())[keyOf(meal)] ?? []);
}

/** In place of the marks that were there; none: the meal is gone. A phone that can't write them down still sends the meal: then its clock decides. */
export function keepMarks(meal: MealPlace, marks: string[]): Promise<void> {
  return inTurn(async () => {
    const others = Object.entries(await readAll()).filter(([key]) => key !== keyOf(meal));
    const kept = marks.length ? [...others, [keyOf(meal), marks]] : others;
    await AsyncStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept.slice(-MEALS))));
  }).catch(() => undefined);
}

export async function addMark(meal: MealPlace, mark: string): Promise<void> {
  const marks = await ownMarks(meal);
  if (!marks.includes(mark)) await keepMarks(meal, [...marks, mark]);
}
