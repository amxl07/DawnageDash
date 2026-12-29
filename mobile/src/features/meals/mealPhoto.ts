import * as ImagePicker from 'expo-image-picker';

import type { DeliveryFailure } from '@/lib/delivery-errors';
import { mayAddPhoto } from '@/lib/photoPermission';
import { clearPhotoTempFiles } from '@/lib/photoTempFiles';
import { supabase } from '@/lib/supabase';
import type { LoggedMealType } from '../../../../shared/meal-log';
import { MEAL_PHOTO_BUCKET, mealPhotoPath } from '../../../../shared/meal-photos';
import { drop, find, keep } from './mealPhotoFiles';
import { smallPhoto } from './smallPhoto';

/** `path` is its place on the server, and its name for good. `uri` is the file on the phone as long as the app is open; later `find` has it. */
export type ChosenPhoto = { path: string; uri: string };

const photos = () => supabase.storage.from(MEAL_PHOTO_BUCKET);

/** Asks, makes it small and keeps it on the phone. null when the client changed their mind. Throws when the photo can't be read or kept. */
export async function chooseMealPhoto(from: 'camera' | 'gallery', owner: string, date: string, meal: LoggedMealType): Promise<ChosenPhoto | null> {
  if (!await mayAddPhoto(from === 'camera' ? 'camera' : 'library', 'a photo of your meal')) return null;
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false };
  const { assets } = await (from === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  if (!assets?.length) return null;
  try {
    const { uri, kind } = await smallPhoto(assets[0]);
    const path = mealPhotoPath(owner, date, meal, kind);
    return { path, uri: await keep(uri, path) };
  } finally {
    await clearPhotoTempFiles();   // the photo as it was taken is large, and says where; nobody else removes it
  }
}

/** The photo is on neither side any more. No answer of the server has this number, so a waiting meal can be told by it. */
const GONE = 410;
export const isPhotoGone = (failure: DeliveryFailure | undefined): boolean => failure?.code === `http-${GONE}`;
/** What the outbox goes by. Without the storage's own words, which may hold a path. */
const failed = (words: string, how: { status: number } | { code: string }) => Object.assign(new Error(words), how);

type Refusal = { status?: number; statusCode?: string; code?: string };
/** The number that is meant: the storage answers 400 to most things, and says the right one beside it. 0 when nothing came that can be read. */
const statusOf = (error: Refusal | null): number => (error ? Number(error.statusCode) || error.status || 0 : 200);
/** Too late, there already, locked, too early, too many at once: these pass, or aren't a no. */
const isNo = (status: number) => status >= 400 && status < 500 && ![408, 409, 423, 425, 429].includes(status);
/** The storage says more than the number of its answer. A page of somebody else, as of a filter that blocks uploads, has only that. */
const isFromStorage = ({ status, statusCode, code }: Refusal) => Boolean(code) || statusCode !== String(status);

/**
 * Asks the storage: null when it is done, else the number of its no. Throws when nobody can say yet, and it has to be asked again later.
 * A no that may be somebody else's counts only when it `isLate`.
 */
async function refusalOf(request: () => Promise<{ error: Refusal | null }>, isLate: boolean): Promise<number | null> {
  let { error } = await request();
  if (isNo(statusOf(error))) {
    // It says no in the same way to a sign-in that has run out, as on a phone whose clock is slow. So only a no to a new one counts.
    const renewed = await supabase.auth.refreshSession();
    if (renewed.error) throw failed('The sign-in has to be renewed before the photo can be sent', { status: 401 });
    ({ error } = await request());
  }
  const status = statusOf(error);
  if (error && isNo(status) && (isLate || isFromStorage(error))) return status;
  // Each photo has a name of its own, so what is there already is this one: it arrived before, and only the answer was lost.
  if (status === 200 || status === 409) return null;
  throw failed('The photo has to be sent later', status ? { status: 503 } : { code: 'ETIMEDOUT' });
}

/** A phone answers 404 for a file that is gone, with a few words that aren't the photo. */
async function pictureAt(uri: string): Promise<ArrayBuffer | null> {
  try {
    const file = await fetch(uri);
    return file.ok ? await file.arrayBuffer() : null;
  } catch {
    return null;
  }
}

/**
 * Throws when it didn't arrive: with a failure that passes, or a final one. `isLate`: it has waited so long that no doubt holds its meal back
 * any more. Until then a file that is there but can't be read, or a no that may not be the storage's, is tried again.
 */
export async function sendMealPhoto({ path, uri }: ChosenPhoto, isLate = false): Promise<void> {
  const picture = await pictureAt(uri);
  if (!picture) throw !isLate && await find(path) ? failed('The photo can’t be read now', { status: 503 }) : failed('The photo isn’t on this device any more', { status: GONE });
  const contentType = path.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  const no = await refusalOf(() => photos().upload(path, picture, { upsert: false, contentType, cacheControl: '0' }), isLate);
  if (no) throw failed('The photo was refused', { status: no });
}

/** For a photo that isn't on this device: it may have arrived, and only the answer was lost. Throws when it is gone, or when nobody can say yet. */
export async function lookForMealPhoto(path: string, isLate = false): Promise<void> {
  if (await refusalOf(() => photos().info(path), isLate)) throw failed('The photo is gone', { status: GONE });
}

/**
 * Once the row of a meal is confirmed: its photos needn't wait here any more. Those that the row doesn't name leave the server too, if it can
 * be reached; the nightly cleaning takes the rest. Nobody waits for that.
 */
export async function letGoOf(paths: string[], named: string | null): Promise<void> {
  await Promise.all(paths.map(drop));
  const left = paths.filter((path) => path !== named);
  if (left.length) void photos().remove(left).catch(() => undefined);
}
