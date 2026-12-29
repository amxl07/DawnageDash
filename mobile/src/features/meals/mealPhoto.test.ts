import { Directory, File, Paths } from 'expo-file-system';
import { Alert } from 'react-native';

import app from '../../../app.json';
import { classifyDeliveryFailure } from '@/lib/delivery-errors';
import { CLIENT, TODAY } from './mealFixture';
import { chooseMealPhoto, sendMealPhoto } from './mealPhoto';
import { find, keep } from './mealPhotoFiles';
import { photoPath, photoPhone, photoServer } from './photoFixture';

const mockServer = photoServer();
const mockRefresh = jest.fn<Promise<{ error: unknown }>, []>();
jest.mock('@/lib/supabase', () => ({ supabase: { storage: { from: (bucket: string) => mockServer.storage.from(bucket) }, auth: { refreshSession: () => mockRefresh() } } }));

type Picked = { canceled: boolean; assets: { uri: string; width: number; height: number; fileSize?: number }[] | null };
const mockAsk = jest.fn<Promise<{ granted: boolean; canAskAgain: boolean }>, [string]>();
const mockPick = jest.fn<Promise<Picked>, [string]>();
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: () => mockAsk('camera'), requestMediaLibraryPermissionsAsync: () => mockAsk('gallery'),
  launchCameraAsync: () => mockPick('camera'), launchImageLibraryAsync: () => mockPick('gallery'),
}));
/** Makes a picture as the phone would: by the size that was asked for, which keeps its shape, and with so many bytes for the quality. */
const mockMake = jest.fn();
jest.mock('expo-image-manipulator', () => ({ SaveFormat: { JPEG: 'jpeg', WEBP: 'webp' }, manipulateAsync: (...args: unknown[]) => mockMake(...args) }));
const mockEncoding = jest.fn();
jest.mock('@/lib/thumbnail-format', () => ({ thumbnailEncoding: () => mockEncoding() }));

const MIB = 1_048_576;
const phone = photoPhone({ Directory, File, Paths } as typeof import('expo-file-system'));
/** The client's picture is this large; `known` is what the picker says of it. */
function taken(size: { width: number; height: number }, { known = size, bytes = () => 100_000 }: { known?: typeof size; bytes?: (quality: number) => number } = {}) {
  mockPick.mockImplementation(async () => ({ canceled: false, assets: [{ uri: phone.temporary('ImagePicker', 'taken.jpg', 5_000), ...known, fileSize: 40 * MIB }] }));
  let count = 0;
  mockMake.mockImplementation(async (_uri: string, [{ resize }]: [{ resize: { width?: number; height?: number } }], { compress }: { compress: number }) => {
    const scale = resize.width ? resize.width / size.width : resize.height! / size.height;
    return { uri: phone.temporary('ImageManipulator', `made-${count += 1}`, bytes(compress)), width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
  });
}
const madeAs = async () => { const { width, height } = await (mockMake.mock.results.at(-1)!.value as Promise<{ width: number; height: number }>); return [width, height]; };
const qualities = () => mockMake.mock.calls.map(([, , { compress }]) => compress as number);
const choose = (from: 'camera' | 'gallery' = 'camera') => chooseMealPhoto(from, CLIENT, TODAY, 'Mid Morning Snack');
let alert: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  phone.empty();
  global.fetch = phone.fetch as unknown as typeof fetch;
  Object.assign(mockServer, { photos: new Map(), calls: [], signedIn: true, trouble: () => null });
  mockRefresh.mockImplementation(async () => { mockServer.signedIn = true; return { error: null }; });
  mockAsk.mockResolvedValue({ granted: true, canAskAgain: true });
  mockEncoding.mockReturnValue({ format: 'webp', contentType: 'image/webp' });
  taken({ width: 4000, height: 3000 });
  jest.spyOn(Date, 'now').mockReturnValue(1766912345678);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('choosing a photo', () => {
  it.each(['camera', 'gallery'] as const)('from the %s: asks, makes it small and keeps it on the phone', async (from) => {
    const photo = await choose(from);
    expect(mockAsk.mock.calls).toEqual([[from]]);
    expect(mockPick.mock.calls).toEqual([[from]]);
    expect(photo).toEqual({ path: `${CLIENT}/${TODAY}/mid_morning_snack_1766912345678.webp`, uri: expect.stringContaining(Paths.document.uri) });
    await expect(find(photo!.path)).resolves.toBe(photo!.uri);
    expect(mockMake.mock.calls[0][2]).toEqual({ compress: 0.7, format: 'webp' });
  });

  it.each([
    ['a wide one', { width: 4000, height: 3000 }, [1080, 810]],
    ['a tall one', { width: 3000, height: 4000 }, [810, 1080]],
    ['a small one, which isn’t made larger', { width: 640, height: 480 }, [640, 480]],
  ])('at most 1,080 px on the longer side: %s', async (_name, size, small) => {
    taken(size);
    await choose();
    await expect(madeAs()).resolves.toEqual(small);
    expect(mockMake).toHaveBeenCalledTimes(1);
  });

  it('and so is one whose size the picker doesn’t know', async () => {
    taken({ width: 3000, height: 4000 }, { known: { width: 0, height: 0 } });
    await choose();
    await expect(madeAs()).resolves.toEqual([810, 1080]);
  });

  it('a photo over 1 MiB is made again at half the quality', async () => {
    taken({ width: 4000, height: 3000 }, { bytes: (quality) => (quality > 0.5 ? MIB + 1 : MIB) });
    const photo = await choose();
    expect(qualities()).toEqual([0.7, 0.5]);
    expect(new File(photo!.uri).size).toBe(MIB);
    await sendMealPhoto(photo!);
    expect([...mockServer.photos.values()]).toEqual([{ type: 'image/webp', bytes: MIB }]);

    taken({ width: 4000, height: 3000 }, { bytes: () => MIB });   // just fits
    mockMake.mockClear();
    jest.spyOn(Date, 'now').mockReturnValue(1766912345679);
    await choose();
    expect(qualities()).toEqual([0.7]);
  });

  it('is a JPEG where WebP can’t be written', async () => {
    mockEncoding.mockReturnValue({ format: 'jpeg', contentType: 'image/jpeg' });
    const photo = await choose();
    expect(photo!.path).toBe(photoPath('mid_morning_snack_1766912345678.jpg'));
    await sendMealPhoto(photo!);
    expect([...mockServer.photos]).toEqual([[photo!.path, { type: 'image/jpeg', bytes: 100_000 }]]);
  });

  it('leaves nothing in the caches: the picture as it was taken still says where', async () => {
    await choose();
    expect(phone.temporaries()).toEqual([]);
    mockMake.mockRejectedValue(new Error('This isn’t a picture'));
    await expect(choose()).rejects.toThrow();
    expect(phone.temporaries()).toEqual([]);
  });

  it('null when the client changed their mind', async () => {
    mockPick.mockResolvedValue({ canceled: true, assets: null });
    await expect(choose()).resolves.toBeNull();
    expect(phone.kept()).toEqual([]);
    expect(alert).not.toHaveBeenCalled();
  });

  it.each([
    ['camera', true, 'Camera access needed', 'Allow access to add a photo of your meal.'],
    ['gallery', false, 'Photo access needed', 'Enable access in Settings to add a photo of your meal.'],
  ] as const)('no permission leads to Settings (%s)', async (from, canAskAgain, title, words) => {
    mockAsk.mockResolvedValue({ granted: false, canAskAgain });
    await expect(choose(from)).resolves.toBeNull();
    expect(mockPick).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(title, words, [{ text: 'Cancel', style: 'cancel' }, expect.objectContaining({ text: 'Open Settings' })]);
  });

  it('the phone’s own question names meals too, in both places of app.json', () => {
    const { NSCameraUsageDescription: camera, NSPhotoLibraryUsageDescription: gallery } = app.expo.ios.infoPlist;
    const picker = app.expo.plugins.find((plugin) => plugin[0] === 'expo-image-picker')![1];
    expect(picker).toEqual({ cameraPermission: camera, photosPermission: gallery });
    for (const words of [camera, gallery]) expect(words).toMatch(/progress photos.*meals.*coach/);
  });
});

describe('sending a photo', () => {
  const kept = async () => ({ path: photoPath(), uri: await keep(phone.temporary('ImageManipulator', 'small.webp'), photoPath()) });
  /** What the outbox makes of a failure: whether it sends the meal again by itself. */
  const failureOf = async (sending: Promise<void>) => classifyDeliveryFailure(await sending.then(() => { throw new Error('It was sent'); }, (error: unknown) => error));

  it('puts it at its own place, once: what is there already is this photo', async () => {
    const photo = await kept();
    await sendMealPhoto(photo);
    await expect(sendMealPhoto(photo)).resolves.toBeUndefined();
    expect([...mockServer.photos]).toEqual([[photoPath(), { type: 'image/webp', bytes: 100 }]]);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it.each(['no signal', 'another page', 408, 423, 425, 429, 500, 503, 544] as const)('%s: it may go better later, however long it has waited', async (trouble) => {
    mockServer.trouble = () => trouble;
    const photo = await kept();
    for (const isLate of [false, true]) await expect(failureOf(sendMealPhoto(photo, isLate))).resolves.toMatchObject({ retryable: true });
  });

  it.each([403, 413, 415, { status: 413, code: 'EntityTooLarge' }, { status: 400, code: 'InvalidMimeType' }])('%j: a no of the storage, also to a new sign-in', async (trouble) => {
    mockServer.trouble = () => trouble;
    await expect(failureOf(sendMealPhoto(await kept()))).resolves.toMatchObject({ retryable: false, code: expect.not.stringContaining('410') });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockServer.calls).toHaveLength(2);
  });

  // 400 beside 400 looks the same as the answer of a page.
  it.each(['a page that says no', 400] as const)('%s: nobody knows whether the storage says it, so it counts only once the photo has waited long', async (trouble) => {
    mockServer.trouble = () => trouble;
    const photo = await kept();
    await expect(failureOf(sendMealPhoto(photo))).resolves.toMatchObject({ retryable: true });
    await expect(failureOf(sendMealPhoto(photo, true))).resolves.toMatchObject({ retryable: false, code: expect.not.stringContaining('410') });
  });

  it('a sign-in that had run out gets the same no as a wrong photo: with a new one it arrives', async () => {
    mockServer.signedIn = false;
    await sendMealPhoto(await kept());
    expect([...mockServer.photos.keys()]).toEqual([photoPath()]);
  });

  it('when the sign-in can’t be renewed, that is the reason, and not the photo', async () => {
    mockServer.signedIn = false;
    mockRefresh.mockResolvedValue({ error: { name: 'AuthRetryableFetchError', message: 'Network request failed', status: 0 } });
    await expect(failureOf(sendMealPhoto(await kept()))).resolves.toMatchObject({ kind: 'auth' });
  });

  it('a photo that can’t be read isn’t on the device any more, and nothing is sent in its place', async () => {
    const photo = await kept();
    phone.empty();
    await expect(failureOf(sendMealPhoto(photo))).resolves.toMatchObject({ retryable: false, code: 'http-410' });
    await expect(failureOf(sendMealPhoto({ ...photo, uri: 'blob:let-go' }))).resolves.toMatchObject({ retryable: false, code: 'http-410' });   // a browser fails instead
    expect(mockServer.calls).toEqual([]);
  });

  it('a photo that is there and can’t be read may be read later; after a long wait it counts as gone', async () => {
    const photo = await kept();
    global.fetch = (async () => { throw new TypeError('Network request failed'); }) as unknown as typeof fetch;
    await expect(failureOf(sendMealPhoto(photo))).resolves.toMatchObject({ retryable: true });
    await expect(failureOf(sendMealPhoto(photo, true))).resolves.toMatchObject({ retryable: false, code: 'http-410' });
    expect(mockServer.calls).toEqual([]);
  });

  it('nothing that is thrown holds the photo’s place or the storage’s words', async () => {
    mockServer.trouble = () => 413;
    const error = await sendMealPhoto(await kept()).catch((reason: unknown) => reason) as Error;
    expect(`${error.message} ${JSON.stringify(error)}`).not.toMatch(/private text|breakfast_1/);
  });
});
