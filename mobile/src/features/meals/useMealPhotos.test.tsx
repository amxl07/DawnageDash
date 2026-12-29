import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { act as reactAct, type ReactNode } from 'react';

import { isPackQuery } from '@/lib/gym-pack';
import { CLIENT, mealId, mealLog, mealServer, otherMeal } from './mealFixture';
import { saveMeal } from './mealOutbox';
import { drop, keep } from './mealPhotoFiles';
import { photoPath, photoPhone, photoServer, signedAddress } from './photoFixture';
import { useMealPhotos, type MealPhoto } from './useMealPhotos';
import type { ShownMeal } from './useMeals';

const mockPhotos = photoServer();
jest.mock('@/lib/env', () => ({ supabaseUrl: 'https://fixture.supabase.co' }));
jest.mock('@/lib/app-version', () => ({ clientInfo: 'x' }));
jest.mock('@react-native-community/netinfo', () => ({}));
const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null, setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
const mockServer = mealServer();
jest.mock('@/lib/supabase', () => ({ supabase: { from: (table: string) => mockServer.from(table), storage: { from: (bucket: string) => mockPhotos.storage.from(bucket) } } }));

const phone = photoPhone({ Directory, File, Paths } as typeof import('expo-file-system'));
const A = photoPath('breakfast_1.webp');
const B = photoPath('lunch_1.webp');
const sent = (photo: string | null, change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog({ photo }), delivery: 'synced', ...change });
const waiting = (photo: string, change: Partial<ShownMeal> = {}) => sent(photo, { delivery: 'queued', ...change });
const take = (path: string) => keep(phone.temporary('ImageManipulator', 'small.webp'), path);
const onServer = (...paths: string[]) => { for (const path of paths) mockPhotos.photos.set(path, { type: 'image/webp', bytes: 100 }); };
const signs = () => mockPhotos.calls.map((call) => call.paths);
let client: QueryClient;
/** All that a card was ever told of the first photo, also while it was still asked for. */
let shown: MealPhoto[] = [];
const start = (...logs: ShownMeal[]) => renderHook((props: { logs: ShownMeal[] }) => { const photos = useMealPhotos(props.logs); shown.push(photos.of(props.logs[0])); return photos; }, {
  initialProps: { logs }, wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
});
/** Until every answer is there and shown. The hook hears of one a moment later, and may then ask for more: so it has to stay quiet for two moments. */
async function quiet() {
  for (let calm = 0; calm < 2; calm = client.isFetching() ? 0 : calm + 1) await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 1); }); });
}
/** The day is open, and changes, each time until all that was asked for is there. */
async function open(...logs: ShownMeal[]) {
  const hook = await start(...logs);
  await quiet();
  return { ...hook, change: async (...next: ShownMeal[]) => { shown = []; await hook.rerender({ logs: next }); await quiet(); } };
}
// An answer may arrive between two steps of a test; React wants to hear of it in `act`.
beforeAll(() => notifyManager.setNotifyFunction((tell) => { reactAct(() => { tell(); }); }));
afterAll(() => notifyManager.setNotifyFunction((tell) => { tell(); }));

beforeEach(() => {
  phone.empty();
  mockStore.clear();
  Object.assign(mockServer, { logs: [], replies: [], calls: [], trouble: () => null });
  shown = [];
  Object.assign(mockPhotos, { photos: new Map(), calls: [], signedIn: true, trouble: () => null });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } });
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); });

it('a meal without a photo has none, and nothing is asked for', async () => {
  const { result } = await open(sent(null));
  expect(result.current.of(sent(null))).toEqual({ kind: 'none' });
  expect(mockPhotos.calls).toEqual([]);
});

it('photos on the server: "loading", then their addresses, all in one request', async () => {
  onServer(A, B);
  const logs = [sent(A), sent(B)];
  let arrive!: () => void;
  const held = new Promise<null>((resolve) => { arrive = () => resolve(null); });
  mockPhotos.trouble = () => held;
  const { result } = await start(...logs);
  expect(logs.map(result.current.of)).toEqual([{ kind: 'loading' }, { kind: 'loading' }]);
  arrive();
  await quiet();
  expect(logs.map(result.current.of)).toEqual([{ kind: 'there', url: signedAddress(A) }, { kind: 'there', url: signedAddress(B) }]);
  expect(signs()).toEqual([[A, B]]);
});

it('a photo that waits is shown from the phone, and says that it waits; the server isn’t asked for it', async () => {
  const url = await take(A);
  const { result } = await open(waiting(A));
  expect(shown[0]).toEqual({ kind: 'loading' });
  expect(result.current.of(waiting(A))).toEqual({ kind: 'there', url, waits: true });
  expect(mockPhotos.calls).toEqual([]);
});

it('once it is sent, it comes from the server, and the file that is gone is never shown again', async () => {
  await take(A);
  const { result, change } = await open(waiting(A));
  onServer(A);
  await drop(A);
  await change(sent(A));
  expect(result.current.of(sent(A))).toEqual({ kind: 'there', url: signedAddress(A) });
  await change(waiting(A, { note: 'Lovely' }));
  expect(new Set(shown.map((photo) => photo.url))).toEqual(new Set([signedAddress(A)]));
});

it('sent, while the meal waits on with a note that was added meanwhile: the file is gone, and isn’t shown any more', async () => {
  const file = await take(A);
  global.fetch = phone.fetch as unknown as typeof fetch;
  const { result } = await open(waiting(A));
  expect(result.current.of(waiting(A)).url).toBe(file);
  await saveMeal(CLIENT, otherMeal({ photo: A }));
  mockServer.trouble = () => 'no signal';
  await saveMeal(CLIENT, otherMeal({ photo: A, note: 'Lovely' }));
  await quiet();
  expect(phone.kept()).toEqual([]);
  expect(result.current.of(waiting(A, { note: 'Lovely' }))).toEqual({ kind: 'there', url: signedAddress(A) });
});

it('another meal waits too: the photo that is shown stays', async () => {
  const url = await take(A);
  await take(B);
  const { result, change } = await open(waiting(A));
  await change(waiting(A), waiting(B));
  expect(result.current.of(waiting(B)).kind).toBe('there');
  expect(new Set(shown.map((photo) => photo.url))).toEqual(new Set([url]));
});

it('a meal that waits only with a new note keeps the photo it has on the server: that doesn’t wait', async () => {
  onServer(A);
  const { result, change } = await open(sent(A));
  await change(waiting(A, { note: 'Lovely' }));
  expect(result.current.of(waiting(A))).toEqual({ kind: 'there', url: signedAddress(A) });
  expect(new Set(shown.map((photo) => photo.kind))).toEqual(new Set(['there']));
  expect(signs()).toEqual([[A]]);
});

it('another meal is logged: the photos that are there stay while the new one is asked for', async () => {
  onServer(A, B);
  const { result, change } = await open(sent(A));
  await change(sent(A), sent(B));
  expect(new Set(shown.map((photo) => photo.url))).toEqual(new Set([signedAddress(A)]));
  expect(result.current.of(sent(B))).toEqual({ kind: 'there', url: signedAddress(B) });
});

describe('unavailable, and nothing about the reason that isn’t known', () => {
  it('without a signal, until it is tried again', async () => {
    onServer(A);
    mockPhotos.trouble = () => 'no signal';
    const { result } = await open(sent(A));
    expect(result.current.of(sent(A))).toEqual({ kind: 'unavailable' });
    mockPhotos.trouble = () => null;
    await act(async () => { result.current.retry(); });
    await quiet();
    expect(result.current.of(sent(A))).toEqual({ kind: 'there', url: signedAddress(A) });
  });

  it('while the client’s own new try is under way it says so', async () => {
    onServer(A);
    mockPhotos.trouble = () => 'no signal';
    const { result } = await open(sent(A));
    let answer!: () => void;
    const held = new Promise<'no signal'>((resolve) => { answer = () => resolve('no signal'); });
    mockPhotos.trouble = () => held;
    await act(async () => { result.current.retry(); await new Promise((resolve) => { setTimeout(resolve, 5); }); });
    expect(result.current.of(sent(A))).toEqual({ kind: 'loading' });
    answer();
    await quiet();
    expect(result.current.of(sent(A))).toEqual({ kind: 'unavailable' });
  });

  it('a new try for one leaves the others as they are', async () => {
    onServer(A);
    const { result } = await open(sent(A), sent(B));
    shown = [];
    await act(async () => { result.current.retry(); });
    await quiet();
    expect(signs()).toHaveLength(2);
    expect(shown.filter((photo) => photo.url !== signedAddress(A))).toEqual([]);
  });

  it.each([['skipped', null], ['logged with a new photo', B]])('when the signal goes and lunch is %s: breakfast’s address is still good', async (_name, lunch) => {
    onServer(A, B);
    const { result, change } = await open(sent(A), sent(lunch ? null : B));
    mockPhotos.trouble = () => 'no signal';
    await change(sent(A), sent(lunch));
    expect(new Set(shown.map((photo) => photo.url))).toEqual(new Set([signedAddress(A)]));
    expect(result.current.of(sent(lunch))).toEqual({ kind: lunch ? 'unavailable' : 'none' });
  });

  it('when one isn’t there: the other photos are shown', async () => {
    onServer(A);
    const { result } = await open(sent(A), sent(B));
    expect([sent(A), sent(B)].map((log) => result.current.of(log).kind)).toEqual(['there', 'unavailable']);
  });

  it('when its address is another’s', async () => {
    const sign = jest.spyOn(mockPhotos.storage, 'from').mockReturnValue({ createSignedUrls: async () => ({ error: null, data: [{ path: A, signedUrl: signedAddress(A, 'https://evil.example'), error: null }] }) } as never);
    const { result } = await open(sent(A));
    expect(sign).toHaveBeenCalled();
    expect(result.current.of(sent(A))).toEqual({ kind: 'unavailable' });
    sign.mockRestore();
  });

  it('a photo that waited and isn’t on this device any more', async () => {
    const { result } = await open(waiting(A));
    expect(result.current.of(waiting(A))).toEqual({ kind: 'unavailable' });
  });
});

it('another account’s waiting photo isn’t shown, and a strange place is never asked for', async () => {
  const theirs = photoPath('breakfast_1.webp', mealId(9));
  await take(theirs);
  const strange = `${CLIENT}/../${mealId(9)}/breakfast_1.webp`;
  const { result } = await open(waiting(theirs), sent(theirs), sent(strange));
  for (const log of [waiting(theirs), sent(theirs), sent(strange)]) expect(result.current.of(log)).toEqual({ kind: 'unavailable' });
  expect(mockPhotos.calls).toEqual([]);
});

describe('after 60 days', () => {
  const old = sent(A, { date: '2026-10-29' });   // 61 days before
  const removed = sent(A, { photo_removed_at: '2026-10-30T01:00:00+00:00' });
  beforeEach(() => { jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask'], now: new Date(2026, 11, 29, 18, 0) }); });

  it('the server says that it deleted the photo, and nobody asks for it', async () => {
    const { result } = await open(removed);
    expect(result.current.of(removed)).toEqual({ kind: 'deleted' });
    expect(mockPhotos.calls).toEqual([]);
  });

  it('it deleted the photo and hasn’t said so yet: an old one that is gone was deleted, a younger one is unavailable', async () => {
    const younger = sent(A, { date: '2026-10-30' });
    const { result } = await open(old);
    expect(result.current.of(old)).toEqual({ kind: 'deleted' });
    expect(result.current.of(younger)).toEqual({ kind: 'unavailable' });
  });

  it('an old one that is still there is shown', async () => {
    onServer(A);
    const { result } = await open(old);
    expect(result.current.of(old).kind).toBe('there');
  });

  it('without a signal nobody can say that it was deleted', async () => {
    mockPhotos.trouble = () => 'no signal';
    const { result } = await open(old);
    expect(result.current.of(old)).toEqual({ kind: 'unavailable' });
  });
});

describe('an address holds for an hour', () => {
  const later = (minutes: number) => act(async () => { await jest.advanceTimersByTimeAsync(minutes * 60_000); });
  beforeEach(() => { jest.useFakeTimers(); onServer(A, B); });

  it('and is renewed before that, in one request for all', async () => {
    await start(sent(A), sent(B));
    await later(1);
    expect(signs()).toEqual([[A, B]]);
    await later(56);
    expect(signs()).toEqual([[A, B], [A, B]]);
  });

  it('when that fails, it is shown until the hour is over and no longer, and again as soon as there is a new one', async () => {
    const { result } = await start(sent(A));
    await later(1);
    mockPhotos.trouble = () => 'no signal';
    await later(57);
    expect(signs().length).toBeGreaterThan(1);
    expect(result.current.of(sent(A))).toEqual({ kind: 'there', url: signedAddress(A) });
    shown = [];
    await later(5);
    expect(result.current.of(sent(A))).toEqual({ kind: 'unavailable' });
    expect(shown.at(-1)).toEqual({ kind: 'unavailable' });   // the card hears of it, too
    mockPhotos.trouble = () => null;
    await later(6);
    expect(shown.at(-1)).toEqual({ kind: 'there', url: signedAddress(A) });
  });

  it('one that never came stays "unavailable" while the app tries again by itself, until it is there', async () => {
    mockPhotos.trouble = () => 'no signal';
    const { result } = await start(sent(A));
    await later(1);
    expect(result.current.of(sent(A))).toEqual({ kind: 'unavailable' });
    shown = [];
    await later(11);
    expect(signs()).toHaveLength(3);
    expect(shown.filter((photo) => photo.kind !== 'unavailable')).toEqual([]);
    mockPhotos.trouble = () => null;
    await later(6);
    expect(result.current.of(sent(A))).toEqual({ kind: 'there', url: signedAddress(A) });
  });
});

describe('addresses', () => {
  const queries = () => client.getQueryCache().getAll();

  it('are never written to the phone', async () => {
    onServer(A);
    await take(B);
    await open(sent(A), waiting(B));
    expect(queries().filter((query) => query.state.data !== undefined)).toHaveLength(2);
    expect(queries().map((query) => query.queryKey).filter(isPackQuery)).toEqual([]);
    expect(queries().filter((query) => query.meta?.persist !== false)).toEqual([]);
  });

  it('aren’t in an error, nor is anything else that the storage says', async () => {
    mockPhotos.trouble = () => 500;
    await open(sent(A));
    expect(queries().map((query) => String(query.state.error))).toEqual(['Error: No addresses for these photos']);
  });
});
