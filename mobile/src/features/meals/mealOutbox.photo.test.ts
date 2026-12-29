/* eslint-disable @typescript-eslint/no-require-imports */
import type { MealOutboxItem } from './mealOutbox';
import type { MealInput } from './persistMeal';
import { at, CLIENT, food, meal, mealId, mealLog, mealServer, otherMeal, reply } from './mealFixture';
import { photoPath, photoPhone, photoServer } from './photoFixture';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
const mockServer = mealServer();
const mockPhotos = photoServer();
const mockRefresh = jest.fn<Promise<{ error: unknown }>, []>();
jest.mock('@/lib/supabase', () => ({ supabase: {
  from: (table: string) => mockServer.from(table), storage: { from: (bucket: string) => mockPhotos.storage.from(bucket) }, auth: { refreshSession: () => mockRefresh() },
} }));
/** One and the same phone, also after the app was closed. */
const mockFiles = jest.requireActual<typeof import('expo-file-system')>('expo-file-system');
jest.mock('expo-file-system', () => mockFiles);
const phone = photoPhone(mockFiles);

/** The app closed and opened again: only the phone's storage and its files are left. */
function opened() {
  jest.resetModules();
  const outbox = require('./mealOutbox') as typeof import('./mealOutbox');
  global.fetch = phone.fetch as unknown as typeof fetch;   // after the modules: Expo puts its own there while they load
  return outbox;
}
const files = () => require('./mealPhotoFiles') as typeof import('./mealPhotoFiles');
const isGone = ({ failure }: MealOutboxItem) => (require('./mealPhoto') as typeof import('./mealPhoto')).isPhotoGone(failure);
/** The client takes a photo: it is on the phone before the meal is saved. */
async function take(file = 'breakfast_1.webp', owner = CLIENT): Promise<string> {
  await files().keep(phone.temporary('ImageManipulator', 'small.webp'), photoPath(file, owner));
  return photoPath(file, owner);
}
const A = photoPath('breakfast_1.webp');
const B = photoPath('breakfast_2.webp');
const OFFLINE = { status: 'offline', value: null };
const offline = () => { mockServer.trouble = () => 'no signal'; mockPhotos.trouble = () => 'no signal'; };
const online = () => { mockServer.trouble = () => null; mockPhotos.trouble = () => null; };
const asked = (what: string) => mockPhotos.calls.filter((call) => call.what === what).map((call) => call.paths);
const there = () => [...mockPhotos.photos.keys()];
const waits = async (outbox: ReturnType<typeof opened>) => outbox.readMealOutbox(CLIENT);
const until = async (done: () => boolean | Promise<boolean>) => { while (!await done()) await new Promise((resolve) => { setImmediate(resolve); }); };
const delivered = (outbox: ReturnType<typeof opened>) => until(async () => (await waits(outbox)).length === 0);
/** Nothing but a photo was logged. */
const onlyPhoto = (photo: string, change: Partial<MealInput> = {}) => meal({ status: 'other', items: null, calories: null, protein: null, carbs: null, fats: null, photo, ...change });
/** A meal that is on the server with its photo; the phone let go of the file long ago. */
const sentWith = (photo: string) => { mockServer.logs = [mealLog({ ...otherMeal(), photo })]; mockPhotos.photos.set(photo, { type: 'image/webp', bytes: 100 }); };
/** The next upload is under way until `arrive`, and ends like this. */
function uploading(how: 'answer lost' | null = null) {
  let arrive!: () => void;
  let left!: () => void;
  const held = new Promise<typeof how>((resolve) => { arrive = () => resolve(how); });
  const sending = new Promise<void>((resolve) => { left = resolve; });
  mockPhotos.trouble = (call) => { if (call.what !== 'upload') return null; mockPhotos.trouble = () => null; left(); return held; };
  return { arrive, sending };
}

beforeEach(() => {
  mockStore.clear();
  phone.empty();
  mockRefresh.mockReset().mockImplementation(async () => { mockPhotos.signedIn = true; return { error: null }; });
  Object.assign(mockServer, { logs: [], replies: [], calls: [], now: at('08:00') });
  Object.assign(mockPhotos, { photos: new Map(), calls: [], signedIn: true });
  online();
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse(at('08:00')));
});
afterEach(() => jest.restoreAllMocks());

it('offline with a photo, closed, opened again: the meal and its photo are still there, and are sent once', async () => {
  offline();
  const first = opened();
  const eaten = otherMeal({ photo: await take() });
  await expect(first.saveMeal(CLIENT, eaten)).resolves.toEqual(OFFLINE);

  const later = opened();
  await expect(waits(later)).resolves.toEqual([expect.objectContaining({ meal: eaten, failure: expect.objectContaining({ retryable: true }) })]);
  await expect(files().find(A)).resolves.not.toBeNull();
  online();
  mockPhotos.calls = [];
  await expect(later.flushMealOutbox(CLIENT)).resolves.toBe(1);
  expect(asked('upload')).toEqual([[A]]);
  expect(mockPhotos.photos.get(A)).toEqual({ type: 'image/webp', bytes: 100 });
  expect(mockServer.logs).toEqual([mealLog(eaten)]);
  expect(phone.kept()).toEqual([]);
  await expect(waits(later)).resolves.toEqual([]);
  await expect(later.flushMealOutbox(CLIENT)).resolves.toBe(0);
  expect(mockPhotos.calls).toHaveLength(1);
});

it('the photo is there before the meal names it', async () => {
  const outbox = opened();
  mockServer.trouble = () => { expect(there()).toEqual([A]); return null; };
  await outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }));
  expect(mockServer.logs[0].photo).toBe(A);
});

it('the answer to the upload was lost: what is there already counts as sent', async () => {
  const outbox = opened();
  mockPhotos.trouble = () => { online(); return 'answer lost'; };
  await expect(outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }))).resolves.toEqual(OFFLINE);
  expect(there()).toEqual([A]);
  expect(mockServer.logs).toEqual([]);
  expect(phone.kept()).toHaveLength(1);
  await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
  expect(there()).toEqual([A]);
  expect(mockServer.logs).toEqual([mealLog(otherMeal({ photo: A }))]);
  expect(phone.kept()).toEqual([]);
});

it('the progress photos are closed meanwhile: the photo of the meal still waits, and arrives', async () => {
  const outbox = opened();
  offline();
  await outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }));
  phone.temporary('ImagePicker', 'progress.jpg');
  await (require('@/lib/photoTempFiles') as typeof import('@/lib/photoTempFiles')).clearPhotoTempFiles();
  expect(phone.temporaries()).toEqual([]);
  online();
  await outbox.flushMealOutbox(CLIENT);
  expect(there()).toEqual([A]);
  expect(mockServer.logs[0].photo).toBe(A);
});

describe('refused', () => {
  const refuse = () => { mockPhotos.trouble = ({ what }) => (what === 'upload' ? 413 : null); };

  it.each([['with foods', otherMeal()], ['as planned', meal()]])('a meal %s goes without it', async (_name, eaten) => {
    const outbox = opened();
    refuse();
    await expect(outbox.saveMeal(CLIENT, { ...eaten, photo: await take() })).resolves.toEqual({ status: 'synced', value: mealLog(eaten) });
    expect(mockServer.logs).toEqual([mealLog(eaten)]);
    expect(phone.kept()).toEqual([]);
    await expect(waits(outbox)).resolves.toEqual([]);
  });

  it('foods were changed to "Ate as planned", with another photo: the foods go, though that photo can’t come', async () => {
    sentWith(B);
    const outbox = opened();
    refuse();
    await outbox.saveMeal(CLIENT, meal({ photo: await take() }), at('08:00'));
    expect(mockServer.logs).toEqual([mealLog()]);
  });

  it('a tap that waited got a photo: more was said than an answer, so it counts, though that photo can’t come', async () => {
    sentWith(B);
    offline();
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse(at('12:00')));
    const outbox = opened();
    await outbox.saveMeal(CLIENT, meal());
    await outbox.saveMeal(CLIENT, meal({ photo: await take() }), at('12:00'));
    online();
    refuse();
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs).toMatchObject([{ status: 'as_planned', items: null, photo: null }]);
  });

  it('with only a photo the meal stays, with its photo, until it is sent or changed', async () => {
    const outbox = opened();
    refuse();
    const seen = onlyPhoto(await take());
    await expect(outbox.saveMeal(CLIENT, seen)).resolves.toMatchObject({ status: 'blocked' });
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(0);
    const [item] = await waits(outbox);
    expect(isGone(item)).toBe(false);   // it is still here, so nobody has to take it again
    expect(phone.kept()).toHaveLength(1);
    expect(mockServer.logs).toEqual([]);

    await expect(outbox.saveMeal(CLIENT, { ...seen, items: [food()] })).resolves.toMatchObject({ status: 'synced', value: { calories: 195, photo: null } });
    expect(phone.kept()).toEqual([]);
  });
});

describe('the file is gone', () => {
  /** Saved without a signal, and then the photo is lost: in the web app by closing the page. */
  async function lost(eaten: MealInput) {
    offline();
    const outbox = opened();
    await outbox.saveMeal(CLIENT, eaten);
    phone.empty();
    online();
    return outbox;
  }

  it('a meal with foods goes without its photo', async () => {
    const outbox = await lost(otherMeal({ photo: await take() }));
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs).toEqual([mealLog(otherMeal())]);
  });

  it('with only a photo the meal stays and knows why; a new photo sends it', async () => {
    const outbox = await lost(onlyPhoto(await take()));
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(0);
    const [item] = await waits(outbox);
    expect(item.failure).toMatchObject({ retryable: false });
    expect(isGone(item)).toBe(true);
    expect(mockServer.logs).toEqual([]);
    await expect(outbox.saveMeal(CLIENT, onlyPhoto(await take('breakfast_2.webp')))).resolves.toMatchObject({ status: 'synced' });
    expect(mockServer.logs).toEqual([mealLog(onlyPhoto(B))]);
  });

  it('but it had arrived, and only the answer was lost: the meal has its photo', async () => {
    const outbox = opened();
    mockPhotos.trouble = () => { online(); return 'answer lost'; };
    await outbox.saveMeal(CLIENT, onlyPhoto(await take()));
    phone.empty();
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs[0].photo).toBe(A);
  });

  it('nobody can say whether it had arrived: the meal waits', async () => {
    const outbox = await lost(otherMeal({ photo: await take() }));
    mockPhotos.trouble = () => 503;
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(0);
    expect(await waits(outbox)).toEqual([expect.objectContaining({ failure: expect.objectContaining({ retryable: true }) })]);
    expect(mockServer.logs).toEqual([]);
  });
});

describe('a trouble that passes holds the meal back, and nothing is lost', () => {
  it.each(['no signal', 'another page', 423, 429, 503] as const)('%s', async (trouble) => {
    const outbox = opened();
    mockPhotos.trouble = () => trouble;
    await expect(outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }))).resolves.toEqual(OFFLINE);
    expect(mockServer.logs).toEqual([]);
    expect(phone.kept()).toHaveLength(1);
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs[0].photo).toBe(A);
  });

  it('the meal itself got no answer: its photo stays until it is there', async () => {
    const outbox = opened();
    mockServer.trouble = () => 'no signal';
    await expect(outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }))).resolves.toEqual(OFFLINE);
    expect(phone.kept()).toHaveLength(1);
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(phone.kept()).toEqual([]);
    expect(there()).toEqual([A]);
  });

  it('a sign-in that ran out isn’t a refusal of the photo, also when it can’t be renewed yet', async () => {
    const outbox = opened();
    mockPhotos.signedIn = false;
    mockRefresh.mockResolvedValue({ error: { name: 'AuthRetryableFetchError', message: 'Network request failed', status: 0 } });
    await expect(outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }))).resolves.toEqual(OFFLINE);
    expect(phone.kept()).toHaveLength(1);
    mockRefresh.mockImplementation(async () => { mockPhotos.signedIn = true; return { error: null }; });
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs[0].photo).toBe(A);
  });
});

describe('nobody can say whether the photo can ever be sent', () => {
  const unread = () => { global.fetch = (async () => { throw new TypeError('Network request failed'); }) as unknown as typeof fetch; };
  const filtered = () => { mockPhotos.trouble = ({ what }) => (what === 'remove' ? null : 'a page that says no'); };
  /** So long after the meal was said to be eaten. */
  const after = (hours: number) => jest.spyOn(Date, 'now').mockReturnValue(Date.parse(at('08:00')) + hours * 3_600_000);

  it.each([['it is there and can’t be read', unread], ['a filter blocks uploads', filtered]])('%s: the meal waits for it for a day, and then goes without it', async (_name, trouble) => {
    const outbox = opened();
    const photo = await take();
    trouble();
    await expect(outbox.saveMeal(CLIENT, otherMeal({ photo }))).resolves.toEqual(OFFLINE);
    after(23);
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(0);
    expect(mockServer.logs).toEqual([]);
    expect(phone.kept()).toHaveLength(1);
    after(25);
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs).toEqual([mealLog(otherMeal())]);
    expect(phone.kept()).toEqual([]);
  });

  it('at home, where nothing is blocked, it goes with its photo', async () => {
    const outbox = opened();
    filtered();
    await outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }));
    online();
    after(25);
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs[0].photo).toBe(A);
  });

  it('with only a photo that can’t be read, the client hears after a day that it has to be taken again', async () => {
    const outbox = opened();
    const photo = await take();
    unread();
    await expect(outbox.saveMeal(CLIENT, onlyPhoto(photo))).resolves.toEqual(OFFLINE);
    after(25);
    await outbox.flushMealOutbox(CLIENT);
    const [item] = await waits(outbox);
    expect(isGone(item)).toBe(true);
    expect(mockServer.logs).toEqual([]);
  });
});

describe('a photo that was sent before', () => {
  it('a change of the note leaves it where it is, and asks the storage nothing', async () => {
    sentWith(A);
    await opened().saveMeal(CLIENT, otherMeal({ photo: A, note: 'Lovely' }), at('08:00'));
    expect(mockServer.logs).toEqual([mealLog(otherMeal({ photo: A, note: 'Lovely' }))]);
    expect(mockPhotos.calls).toEqual([]);
  });

  it('a changed photo removes the old one after the row is saved, never before', async () => {
    sentWith(A);
    const outbox = opened();
    mockPhotos.trouble = ({ what }) => { if (what === 'remove') expect(mockServer.logs[0].photo).toBe(B); return null; };
    const change = otherMeal({ photo: await take('breakfast_2.webp') });
    mockServer.trouble = ({ method }) => (method === 'update' ? 'no signal' : null);
    await expect(outbox.saveMeal(CLIENT, change, at('08:00'))).resolves.toEqual(OFFLINE);
    expect(there()).toEqual([A, B]);
    mockServer.trouble = () => null;
    await outbox.flushMealOutbox(CLIENT);
    await until(() => asked('remove').length > 0);
    expect(asked('remove')).toEqual([[A]]);
    expect(there()).toEqual([B]);
    expect(phone.kept()).toEqual([]);
  });

  it.each([
    ['is taken away', otherMeal()],
    ['has no place any more, because the meal was skipped', meal({ status: 'skipped', photo: A })],
  ])('it goes when it %s', async (_name, change) => {
    sentWith(A);
    await opened().saveMeal(CLIENT, change, at('08:00'));
    await until(() => asked('remove').length > 0);
    expect(mockServer.logs[0].photo).toBeNull();
    expect(there()).toEqual([]);
  });

  it('it goes with a meal that is taken back', async () => {
    sentWith(A);
    await opened().removeMeal(CLIENT, otherMeal({ photo: A }), at('08:00'));
    await until(() => asked('remove').length > 0);
    expect(mockServer.logs).toEqual([]);
    expect(there()).toEqual([]);
  });

  it('it stays with a meal that stays, because the coach has answered it', async () => {
    sentWith(A);
    mockServer.replies = [reply()];
    await expect(opened().removeMeal(CLIENT, otherMeal({ photo: A }), at('08:00'))).resolves.toMatchObject({ status: 'synced', value: { photo: A } });
    expect(mockPhotos.calls).toEqual([]);
  });

  it.each(['as_planned', 'skipped'] as const)('it stays with its meal when "%s" is said by a client who wasn’t shown that meal; so do the foods, the note and the coach’s answer', async (status) => {
    sentWith(A);
    mockServer.logs = [{ ...mockServer.logs[0], note: 'Lunch out' }];
    mockServer.replies = [reply()];
    const [before] = mockServer.logs;
    await expect(opened().saveMeal(CLIENT, meal({ id: mealId(5), status }))).resolves.toEqual({ status: 'synced', value: before });
    await new Promise((resolve) => { setImmediate(resolve); });   // nobody waits for a photo that goes
    expect(mockServer.logs).toEqual([before]);
    expect(mockServer.replies).toEqual([reply()]);
    expect(there()).toEqual([A]);
    expect(mockPhotos.calls).toEqual([]);
  });

  it('one that can’t be reached holds nothing up: the nightly cleaning takes it', async () => {
    sentWith(A);
    const outbox = opened();
    mockPhotos.trouble = ({ what }) => (what === 'remove' ? 'no signal' : null);
    await expect(outbox.saveMeal(CLIENT, otherMeal(), at('08:00'))).resolves.toMatchObject({ status: 'synced' });
    await until(() => asked('remove').length > 0);
    await expect(waits(outbox)).resolves.toEqual([]);
  });

  it('it stays when a later change from another device wins, and the photo that came too late goes', async () => {
    sentWith(A);
    mockServer.logs = [mealLog(otherMeal({ photo: A, note: 'Lunch out' }))].map((log) => ({ ...log, updated_at: at('09:00') }));
    await opened().saveMeal(CLIENT, otherMeal({ photo: await take('breakfast_2.webp') }), at('07:00'));
    await until(() => asked('remove').length > 0);
    expect(mockServer.logs[0]).toMatchObject({ photo: A, note: 'Lunch out' });
    expect(there()).toEqual([A]);
    expect(phone.kept()).toEqual([]);
  });
});

describe('changed while it waits', () => {
  it('another photo: only the last one is sent, and none stays on the phone', async () => {
    const outbox = opened();
    offline();
    await outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }));
    await outbox.saveMeal(CLIENT, otherMeal({ photo: await take('breakfast_2.webp'), note: 'Lovely' }));
    online();
    mockPhotos.calls = [];
    await outbox.flushMealOutbox(CLIENT);
    expect(asked('upload')).toEqual([[B]]);
    expect(mockServer.logs[0].photo).toBe(B);
    expect(phone.kept()).toEqual([]);
  });

  it.each([['skipped', (outbox: ReturnType<typeof opened>) => outbox.saveMeal(CLIENT, meal({ status: 'skipped', photo: A }))], ['taken back', (outbox: ReturnType<typeof opened>) => outbox.removeMeal(CLIENT, otherMeal({ photo: A }))]] as const)('%s: its photo isn’t sent, and doesn’t stay on the phone', async (_name, change) => {
    const outbox = opened();
    offline();
    await outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }));
    await change(outbox);
    expect(phone.kept()).toHaveLength(1);   // until the server knows
    online();
    mockPhotos.calls = [];
    await outbox.flushMealOutbox(CLIENT);
    expect(asked('upload')).toEqual([]);
    expect(phone.kept()).toEqual([]);
  });

  it('a photo that was taken just before "skipped" was said doesn’t stay on the phone either', async () => {
    await opened().saveMeal(CLIENT, meal({ status: 'skipped', photo: await take() }));
    expect(mockServer.logs[0]).toMatchObject({ status: 'skipped', photo: null });
    expect(asked('upload')).toEqual([]);
    expect(phone.kept()).toEqual([]);
  });

  it.each([['and is answered', null], ['and its answer is lost', 'answer lost']] as const)('another photo while the first is being sent, %s: the meal has the last one, and nothing is left of the first', async (_name, how) => {
    const outbox = opened();
    const request = uploading(how);
    const saving = outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }));
    await request.sending;
    await expect(outbox.saveMeal(CLIENT, otherMeal({ photo: await take('breakfast_2.webp') }))).resolves.toEqual(OFFLINE);
    request.arrive();
    await saving;
    await delivered(outbox);
    await until(() => asked('remove').length > 0);
    expect(mockServer.logs).toEqual([mealLog(otherMeal({ photo: B }))]);
    expect(there()).toEqual([B]);
    expect(phone.kept()).toEqual([]);
  });

  it('a note while the photo is being sent: both arrive, and the photo is sent once', async () => {
    const outbox = opened();
    const request = uploading();
    const photo = await take();
    const saving = outbox.saveMeal(CLIENT, otherMeal({ photo }));
    await request.sending;
    await outbox.saveMeal(CLIENT, otherMeal({ photo, note: 'Lovely' }));
    request.arrive();
    await saving;
    await delivered(outbox);
    expect(mockServer.logs).toEqual([mealLog(otherMeal({ photo, note: 'Lovely' }))]);
    expect(asked('upload')).toEqual([[A]]);
    expect(there()).toEqual([A]);
  });
});

it('two meals at once: each has its own photo', async () => {
  offline();
  const outbox = opened();
  await outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }));
  await outbox.saveMeal(CLIENT, otherMeal({ id: mealId(2), meal_type: 'Dinner', photo: await take('dinner_1.webp') }));
  online();
  await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(2);
  expect(mockServer.logs.map(({ meal_type, photo }) => [meal_type, photo]).sort()).toEqual([['Breakfast', A], ['Dinner', photoPath('dinner_1.webp')]]);
  expect(there().sort()).toEqual([A, photoPath('dinner_1.webp')]);
  expect(phone.kept()).toEqual([]);
});

it('another account on this phone neither sends the photo nor loses it', async () => {
  offline();
  const outbox = opened();
  await outbox.saveMeal(CLIENT, otherMeal({ photo: await take() }));
  online();
  mockPhotos.calls = [];
  await expect(outbox.flushMealOutbox(mealId(9))).resolves.toBe(0);
  expect(mockPhotos.calls).toEqual([]);
  await expect(files().find(A)).resolves.not.toBeNull();
});
