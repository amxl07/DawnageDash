import { PHOTO_BATCH_SECONDS, signPhotoBatch, type BatchSigner } from './signPhotos';

jest.mock('@/lib/photos', () => ({ thumbnailPath: (path: string) => path.replace(/\.(jpe?g|png)$/i, '.thumb.webp') }));

const PROJECT = 'https://project.supabase.co';
const owner = '11111111-1111-4111-8111-111111111111';
const front = `${owner}/2026-11-30/front_1.jpg`;
const back = `${owner}/2026-11-30/back_2.jpg`;
const signedUrl = (path: string) => `${PROJECT}/storage/v1/object/sign/progress_photos/${path}?token=t`;

function signer(missing: string[] = [], tamper?: string): BatchSigner & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    async createSignedUrls(paths, expiresIn) {
      expect(expiresIn).toBe(PHOTO_BATCH_SECONDS);
      calls.push(paths);
      return { error: null, data: paths.map((path) => missing.includes(path)
        ? { path, signedUrl: null, error: 'Either the object does not exist or you do not have access to it' }
        : { path, signedUrl: path === tamper ? `https://evil.example/${path}?token=t` : signedUrl(path), error: null }) };
    },
  };
}

test('thumbnails are signed in one request for an hour, keyed by the stored reference, cached by path', async () => {
  const storage = signer();
  const urls = await signPhotoBatch(storage, [front, back], 'thumb', PROJECT, owner);
  expect(storage.calls).toEqual([[front.replace('.jpg', '.thumb.webp'), back.replace('.jpg', '.thumb.webp')]]);
  expect(urls[front]).toEqual({ url: signedUrl(front.replace('.jpg', '.thumb.webp')), cacheKey: front.replace('.jpg', '.thumb.webp') });
});

test('only missing thumbnails fall back to their originals, in one more request', async () => {
  const storage = signer([back.replace('.jpg', '.thumb.webp')]);
  const urls = await signPhotoBatch(storage, [front, back], 'thumb', PROJECT, owner);
  expect(storage.calls[1]).toEqual([back]);
  expect(urls[back].cacheKey).toBe(back);
});

test('full size signs originals only; a URL for another host or object is dropped', async () => {
  const storage = signer([], back);
  const urls = await signPhotoBatch(storage, [front, back], 'full', PROJECT, owner);
  expect(storage.calls).toEqual([[front, back]]);
  expect(Object.keys(urls)).toEqual([front]);
});

test('another owner’s or a malformed reference is left out without hiding the rest; a failed request is a generic error', async () => {
  const storage = signer();
  const urls = await signPhotoBatch(storage, ['22222222-2222-4222-8222-222222222222/2026-11-30/front_1.jpg', '../etc/passwd', front], 'full', PROJECT, owner);
  expect(storage.calls).toEqual([[front]]);
  expect(Object.keys(urls)).toEqual([front]);
  const failing: BatchSigner = { createSignedUrls: async () => ({ data: null, error: new Error(`secret ${front}`) }) };
  await expect(signPhotoBatch(failing, [front], 'full', PROJECT, owner)).rejects.toThrow('Photo access unavailable. Try again.');
});
