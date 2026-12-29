import AsyncStorage from '@react-native-async-storage/async-storage';

import { isTyped, planFoods, type EatenFood, type LoggedMealType } from '../../../../shared/meal-log';
import { readMealForm, saidIn, type MealForm } from './meal-form';
import { readMealOutbox } from './mealOutbox';
import type { ChosenPhoto } from './mealPhoto';
import { drop, find } from './mealPhotoFiles';
import { wordsOf } from './persistMeal';
import type { ShownMeal } from './useMeals';

/** A draft is for one client, one day and one meal. */
export type MealPlace = { userId: string; date: string; meal: LoggedMealType };
/** As it is written down. Of a photo only the path: the address of a file changes when the app is updated. */
type Draft = {
  form: Omit<MealForm, 'photo'> & { photo: { path: string } | null };
  /** The photo was chosen for this draft. Otherwise it is the one of the logged meal. */
  isNew: boolean;
  /** What the logged meal said when this was begun (`wordsOf`); null when there was none. */
  from: string | null;
  savedAt: number;
};

const PREFIX = 'meal-draft:';
/** As long as the draft of a check-in. */
const KEPT_FOR = 3 * 24 * 60 * 60 * 1000;
const keyOf = ({ userId, date, meal }: MealPlace) => `${PREFIX}${userId}:${date}:${meal}`;
const isNew = (photo: MealForm['photo']): photo is ChosenPhoto => photo !== null && 'uri' in photo;
const isTooOld = ({ savedAt }: Draft) => Date.now() - savedAt > KEPT_FOR;

/** Only a food that a meal can hold: one that can't be added up would stop the page. */
const isFood = (food: EatenFood) => (isTyped(food) ? typeof food.name === 'string' && typeof food.calories === 'number' : planFoods([food]) !== null);
/** null for anything that isn't a draft of this version of the app. */
function parsed(text: string): Draft | null {
  try {
    const draft = JSON.parse(text) as Draft;
    const { foods, oil, note } = draft.form;
    return foods.every(isFood) && (oil === null || isFood(oil)) && typeof note === 'string' && typeof draft.savedAt === 'number' ? draft : null;
  } catch {
    return null;
  }
}

/** Best effort: a phone without room for it can still save the meal. */
export async function keepMealDraft(place: MealPlace, form: MealForm, from: string | null): Promise<void> {
  const draft: Draft = { form: { ...form, photo: form.photo && { path: form.photo.path } }, isNew: isNew(form.photo), from, savedAt: Date.now() };
  await AsyncStorage.setItem(keyOf(place), JSON.stringify(draft)).catch(() => undefined);
}

/** The meal was saved: its photo is the outbox's now. */
export async function clearMealDraft(place: MealPlace): Promise<void> {
  await AsyncStorage.removeItem(keyOf(place)).catch(() => undefined);
}

/**
 * For a photo that was chosen and isn't wanted any more. The app may have been closed between saving a meal and clearing its draft, so a
 * photo that a waiting meal names stays: it may be the only one there is.
 */
async function letGo(userId: string, path: string): Promise<void> {
  const waiting = await readMealOutbox(userId).catch(() => null);
  if (waiting?.every(({ meal, oldPhotos }) => meal.photo !== path && !oldPhotos?.includes(path))) await drop(path);
}
/** The photo was changed or removed before the meal was saved. The one of the logged meal goes only when the change is saved. */
export async function dropUnsavedPhoto(userId: string, photo: MealForm['photo']): Promise<void> {
  if (isNew(photo)) await letGo(userId, photo.path);
}

export async function discardMealDraft(place: MealPlace, photo: MealForm['photo']): Promise<void> {
  await clearMealDraft(place);
  await dropUnsavedPhoto(place.userId, photo);
}
async function throwAway(place: MealPlace, draft: Draft): Promise<void> {
  await clearMealDraft(place);
  if (draft.form.photo && draft.isNew) await letGo(place.userId, draft.form.photo.path);
}

/** The app may have been closed between saving a meal and clearing its draft. */
function isSaved({ form }: Draft, log: ShownMeal): boolean {
  const read = readMealForm(form);
  return read.ok && wordsOf(saidIn(form, read.items)) === wordsOf(log);
}

/**
 * What was entered and not saved. null when there is none, when it is too old, and when it is what `log` says, which is what is known of the
 * meal now. When that is something else than `from`, the page says so: what was entered doesn't go without a word. `photoGone`: it had a
 * photo that isn't on this device any more.
 */
export async function readMealDraft(place: MealPlace, log: ShownMeal | null): Promise<{ form: MealForm; photoGone: boolean; from: string | null } | null> {
  const text = await AsyncStorage.getItem(keyOf(place)).catch(() => null);
  if (text === null) return null;
  const draft = parsed(text);
  if (!draft) {
    await clearMealDraft(place);
    return null;
  }
  if (isTooOld(draft) || (log && isSaved(draft, log))) {
    await throwAway(place, draft);
    return null;
  }
  const { form: { photo }, from } = draft;
  if (!photo || !draft.isNew) return { form: draft.form, photoGone: false, from };
  const uri = await find(photo.path);
  return { form: { ...draft.form, photo: uri === null ? null : { ...photo, uri } }, photoGone: uri === null, from };
}

/** For meals that nobody opens again: whoever wrote it, what is too old goes, and its photo with it. */
export async function dropOldMealDrafts(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys().catch(() => [])).filter((key) => key.startsWith(PREFIX));
  await Promise.all(keys.map(async (key) => {
    const [userId, date, meal] = key.slice(PREFIX.length).split(':');
    const draft = parsed(await AsyncStorage.getItem(key).catch(() => null) ?? '');
    if (draft && isTooOld(draft)) await throwAway({ userId, date, meal: meal as LoggedMealType }, draft);
  }));
}
