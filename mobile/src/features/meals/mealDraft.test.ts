import { Directory, File, Paths } from 'expo-file-system';

import { cookingOil } from '../../../../shared/meal-log';
import type { MealForm } from './meal-form';
import { clearMealDraft, discardMealDraft, dropOldMealDrafts, dropUnsavedPhoto, keepMealDraft, readMealDraft, type MealPlace } from './mealDraft';
import { CLIENT, food, mealLog, mealServer, otherMeal, TODAY, typedFood } from './mealFixture';
import { saveMeal } from './mealOutbox';
import { drop, find, keep } from './mealPhotoFiles';
import { wordsOf } from './persistMeal';
import { photoPath, photoPhone, photoServer } from './photoFixture';
import type { ShownMeal } from './useMeals';

const mockStore = new Map<string, string>();
const mockFull = { is: false };
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => { if (mockFull.is) throw new Error('The phone is full'); mockStore.set(key, value); },
  removeItem: async (key: string) => { mockStore.delete(key); },
  getAllKeys: async () => [...mockStore.keys()],
}));
const mockServer = mealServer();
const mockPhotos = photoServer();
jest.mock('@/lib/supabase', () => ({ supabase: { from: (table: string) => mockServer.from(table), storage: { from: (bucket: string) => mockPhotos.storage.from(bucket) }, auth: { refreshSession: async () => ({ error: null }) } } }));

const OTHER_CLIENT = '22222222-2222-4222-8222-222222222222';
const HOUR = 60 * 60_000;
const NOW = Date.parse('2026-12-29T13:00:00Z');
const phone = photoPhone({ Directory, File, Paths } as typeof import('expo-file-system'));
const breakfast: MealPlace = { userId: CLIENT, date: TODAY, meal: 'Breakfast' };
const form = (change: Partial<MealForm> = {}): MealForm => ({ foods: [food(), typedFood()], oil: cookingOil('tbsp', 2), noOil: false, photo: null, note: 'At my desk', ...change });
/** What `form` is once it is logged. */
const SAVED = { items: [food(), typedFood(), cookingOil('tbsp', 2)], note: 'At my desk' };
const shown = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog(), delivery: 'synced', ...change });
/** A photo that was just taken: it is on the phone. */
async function taken(file = 'breakfast_1.webp', owner = CLIENT) {
  const path = photoPath(file, owner);
  return { path, uri: await keep(phone.temporary('ImageManipulator', file), path) };
}
const later = (hours: number) => { jest.spyOn(Date, 'now').mockReturnValue(NOW + hours * HOUR); };
const drafts = () => [...mockStore.keys()].filter((key) => key.startsWith('meal-draft:'));

beforeEach(() => {
  mockStore.clear();
  mockFull.is = false;
  phone.empty();
  global.fetch = phone.fetch as unknown as typeof fetch;
  Object.assign(mockServer, { logs: [], replies: [], calls: [], trouble: () => null });
  Object.assign(mockPhotos, { photos: new Map(), calls: [], trouble: () => null });
  later(0);
});
afterEach(() => jest.restoreAllMocks());

describe('what was entered', () => {
  it('comes back as it was, and only for that client, day and meal', async () => {
    await keepMealDraft(breakfast, form(), null);
    await expect(readMealDraft(breakfast, null)).resolves.toEqual({ form: form(), photoGone: false, from: null });
    for (const place of [{ ...breakfast, meal: 'Lunch' as const }, { ...breakfast, date: '2026-12-28' }, { ...breakfast, userId: OTHER_CLIENT }]) await expect(readMealDraft(place, null)).resolves.toBeNull();
    await expect(readMealDraft(breakfast, null)).resolves.not.toBeNull();
  });

  it('is gone once it was cleared', async () => {
    await keepMealDraft(breakfast, form(), null);
    await clearMealDraft(breakfast);
    await expect(readMealDraft(breakfast, null)).resolves.toBeNull();
  });

  it('comes back for three days', async () => {
    await keepMealDraft(breakfast, form(), null);
    later(71);
    await expect(readMealDraft(breakfast, null)).resolves.not.toBeNull();
    later(73);
    await expect(readMealDraft(breakfast, null)).resolves.toBeNull();
    expect(drafts()).toEqual([]);
  });

  it('that can’t be read is thrown away, and stops nobody', async () => {
    for (const text of ['{', 'null', '{"form":{}}', JSON.stringify({ form: { ...form(), foods: [{ food_id: 'rice' }] }, from: null, isNew: false, savedAt: NOW })]) {
      mockStore.set(`meal-draft:${CLIENT}:${TODAY}:Breakfast`, text);
      await expect(readMealDraft(breakfast, null)).resolves.toBeNull();
      expect(drafts()).toEqual([]);
    }
  });

  it('a phone without room for it says nothing: the meal can still be saved', async () => {
    mockFull.is = true;
    await expect(keepMealDraft(breakfast, form(), null)).resolves.toBeUndefined();
  });
});

describe('a meal that was logged', () => {
  it('its changes come back while it says what it said, also once it was sent or answered', async () => {
    const waits = shown({ ...otherMeal(), delivery: 'queued', updated_at: '2026-12-29T07:00:00.000Z' });
    await keepMealDraft(breakfast, form(), wordsOf(waits));
    // The database gives the parts of a food back in another order.
    const { base, ...rest } = food();
    const sent = shown({ ...otherMeal(), items: [{ base, ...rest }, typedFood()], updated_at: '2026-12-29T08:00:00.000Z' });
    await expect(readMealDraft(breakfast, sent)).resolves.toMatchObject({ form: { note: 'At my desk' }, from: wordsOf(sent) });
  });

  it.each([['nothing was logged', null], ['it said something else', shown()]])('what was entered when %s isn’t thrown away over a newer answer: it says what it was begun from', async (_name, before) => {
    const photo = await taken();
    const from = before && wordsOf(before);
    await keepMealDraft(breakfast, form({ photo }), from);
    for (const newer of [shown({ status: 'skipped' }), shown({ note: 'From the other phone' })]) await expect(readMealDraft(breakfast, newer)).resolves.toEqual({ form: form({ photo }), photoGone: false, from });
    expect(drafts()).toHaveLength(1);
    expect(phone.kept()).toHaveLength(1);
  });

  it('it is what was entered, as when the app was closed right after saving it: there is nothing left to enter', async () => {
    await keepMealDraft(breakfast, form({ note: ' At my desk ' }), null);
    await expect(readMealDraft(breakfast, shown({ ...otherMeal(), ...SAVED }))).resolves.toBeNull();
    expect(drafts()).toEqual([]);
  });

  it('it isn’t there, as when the meals can’t be read: its changes come back', async () => {
    await keepMealDraft(breakfast, form(), wordsOf(shown()));
    await expect(readMealDraft(breakfast, null)).resolves.not.toBeNull();
  });
});

describe('the photo', () => {
  it('comes back from the phone, and only its path is written down', async () => {
    const photo = await taken();
    await keepMealDraft(breakfast, form({ photo }), null);
    expect([...mockStore.values()].join()).not.toContain('file:');
    await expect(readMealDraft(breakfast, null)).resolves.toEqual({ form: form({ photo }), photoGone: false, from: null });
  });

  it('that isn’t on this device any more is left out, and said to be gone', async () => {
    const photo = await taken();
    await keepMealDraft(breakfast, form({ photo }), null);
    await drop(photo.path);
    await expect(readMealDraft(breakfast, null)).resolves.toEqual({ form: form(), photoGone: true, from: null });
  });

  it('of the logged meal is only named: it isn’t looked for, and isn’t gone', async () => {
    const photo = { path: photoPath() };
    const log = shown({ photo: photo.path });
    await keepMealDraft(breakfast, form({ photo }), wordsOf(log));
    await expect(readMealDraft(breakfast, log)).resolves.toEqual({ form: form({ photo }), photoGone: false, from: wordsOf(log) });
  });

  it('goes with what is discarded, and with what is too old', async () => {
    const photo = await taken();
    await keepMealDraft(breakfast, form({ photo }), null);
    await discardMealDraft(breakfast, photo);
    expect([drafts(), phone.kept()]).toEqual([[], []]);

    await keepMealDraft(breakfast, form({ photo: await taken('breakfast_2.webp') }), null);
    later(73);
    await readMealDraft(breakfast, null);
    expect(phone.kept()).toEqual([]);
  });

  it('of the logged meal stays when its changes are discarded', async () => {
    const { path } = await taken();
    await discardMealDraft(breakfast, { path });
    await expect(find(path)).resolves.not.toBeNull();
  });

  it('of a meal that was saved and waits is never dropped', async () => {
    mockServer.trouble = () => 'no signal';
    mockPhotos.trouble = () => 'no signal';
    const photo = await taken();
    await keepMealDraft(breakfast, form({ photo }), null);
    const meal = otherMeal({ ...SAVED, photo: photo.path });
    await saveMeal(CLIENT, meal);   // and the app is closed before the draft is cleared
    await expect(readMealDraft(breakfast, shown({ ...meal, delivery: 'queued' }))).resolves.toBeNull();
    await dropUnsavedPhoto(CLIENT, photo);
    await expect(find(photo.path)).resolves.not.toBeNull();
  });
});

it('old drafts of meals that nobody opens again go too, of every client, with their photos', async () => {
  const lunch = { ...breakfast, meal: 'Lunch' as const };
  await keepMealDraft(breakfast, form({ photo: await taken() }), null);
  await keepMealDraft({ ...breakfast, userId: OTHER_CLIENT }, form({ photo: await taken('breakfast_1.webp', OTHER_CLIENT) }), null);
  mockStore.set('another-draft:of something else', '{}');
  later(73);
  await keepMealDraft(lunch, form({ photo: await taken('lunch_3.webp') }), null);
  await dropOldMealDrafts();
  expect(drafts()).toEqual([`meal-draft:${CLIENT}:${TODAY}:Lunch`]);
  expect(phone.kept()).toEqual([expect.stringContaining('lunch_3.webp')]);
  expect(mockStore.has('another-draft:of something else')).toBe(true);
});
