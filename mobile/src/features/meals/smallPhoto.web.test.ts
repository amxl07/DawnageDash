import { smallPhoto } from './smallPhoto.web';

// The image maker draws the whole photo first, and is large: neither this nor what it uses may bring it into the web app's first load.
jest.mock('expo-image-manipulator', () => { throw new Error('The image maker isn’t for the web'); });
jest.mock('@/lib/thumbnail-format', () => jest.requireActual('@/lib/thumbnail-format.web'));

const MIB = 1_048_576;
/** A browser: how large the photo is, whether it can write WebP, and how many bytes a quality takes. null: it can't write the picture. */
function browser(photo: { width: number; height: number } | 'broken', { webp = true, bytes = () => 100_000 }: { webp?: boolean; bytes?: (quality: number) => number | null } = {}) {
  const seen = { canvases: [] as { width: number; height: number }[], steps: [] as unknown[][], written: [] as [string, number][], freed: [] as string[] };
  global.Image = class {
    naturalWidth = 0;
    naturalHeight = 0;
    onload?: () => void;
    onerror?: () => void;
    set src(_uri: string) {
      queueMicrotask(() => {
        if (photo === 'broken') { this.onerror?.(); return; }
        Object.assign(this, { naturalWidth: photo.width, naturalHeight: photo.height });
        this.onload?.();
      });
    }
  } as never;
  global.document = { createElement: () => {
    const canvas = {
      width: 300, height: 150,
      toDataURL: () => (webp ? 'data:image/webp;base64,UklGR' : 'data:image/png;base64,iVBOR'),
      getContext: () => new Proxy({} as Record<string, unknown>, {
        get: (_target, name) => (...args: unknown[]) => { seen.canvases.push({ width: canvas.width, height: canvas.height }); seen.steps.push([name, ...args.filter((arg) => typeof arg === 'number')]); },
        set: (_target, name, value) => { seen.steps.push([name, value]); return true; },
      }),
      toBlob: (done: (blob: unknown) => void, type: string, quality: number) => {
        seen.written.push([type, quality]);
        const size = bytes(quality);
        done(size === null ? null : { size, type });
      },
    };
    return canvas;
  } } as never;
  URL.createObjectURL = ((blob: { size: number }) => `blob:small-${blob.size}`) as never;
  URL.revokeObjectURL = (uri) => { seen.freed.push(uri); };
  return seen;
}
const { Image: anImage, document: aDocument } = global;
const { createObjectURL, revokeObjectURL } = URL;
afterEach(() => { Object.assign(global, { Image: anImage, document: aDocument }); Object.assign(URL, { createObjectURL, revokeObjectURL }); });
const picked = { uri: 'blob:picked', width: 0, height: 0 };

test.each([
  ['a photo of 24 MP', { width: 5712, height: 4284 }, { width: 1080, height: 810 }],
  ['a tall one', { width: 4284, height: 5712 }, { width: 810, height: 1080 }],
  ['a very long one', { width: 12_000, height: 4 }, { width: 1080, height: 1 }],
  ['a small one, which isn’t made larger', { width: 640, height: 480 }, { width: 640, height: 480 }],
])('%s: it is drawn at once in its small size, and on no larger canvas', async (_name, size, small) => {
  const seen = browser(size);
  await expect(smallPhoto(picked)).resolves.toEqual({ uri: 'blob:small-100000', kind: 'webp' });
  expect(new Set(seen.canvases.map(({ width, height }) => `${width}x${height}`))).toEqual(new Set([`${small.width}x${small.height}`]));
  expect(seen.steps).toEqual([['imageSmoothingQuality', 'high'], ['drawImage', 0, 0, small.width, small.height]]);
  expect(seen.written).toEqual([['image/webp', 0.7]]);
});

test('over 1 MiB it is written again at half the quality', async () => {
  const seen = browser({ width: 4000, height: 3000 }, { bytes: (quality) => (quality > 0.5 ? MIB + 1 : MIB) });
  await expect(smallPhoto(picked)).resolves.toEqual({ uri: `blob:small-${MIB}`, kind: 'webp' });
  expect(seen.written).toEqual([['image/webp', 0.7], ['image/webp', 0.5]]);

  const fits = browser({ width: 4000, height: 3000 }, { bytes: () => MIB });
  await smallPhoto(picked);
  expect(fits.written).toHaveLength(1);
});

test('a JPEG where the browser can’t write WebP, on white: a JPEG has nothing to see through', async () => {
  const seen = browser({ width: 4000, height: 3000 }, { webp: false });
  await expect(smallPhoto(picked)).resolves.toMatchObject({ kind: 'jpg' });
  expect(seen.written).toEqual([['image/jpeg', 0.7]]);
  expect(seen.steps).toEqual([['fillStyle', 'white'], ['fillRect', 0, 0, 1080, 810], ['imageSmoothingQuality', 'high'], ['drawImage', 0, 0, 1080, 810]]);
});

test('the browser lets go of the picked photo, whether it worked or not', async () => {
  const seen = browser({ width: 4000, height: 3000 });
  await smallPhoto(picked);
  expect(seen.freed).toEqual(['blob:picked']);
  const broken = browser('broken');
  await expect(smallPhoto(picked)).rejects.toThrow();
  expect(broken.freed).toEqual(['blob:picked']);
});

test('what can’t be read or written fails, instead of a photo with nothing on it', async () => {
  browser('broken');
  await expect(smallPhoto(picked)).rejects.toThrow('The photo can’t be read');
  browser({ width: 0, height: 0 });
  await expect(smallPhoto(picked)).rejects.toThrow('The photo can’t be read');
  browser({ width: 4000, height: 3000 }, { bytes: () => null });
  await expect(smallPhoto(picked)).rejects.toThrow('The photo can’t be made small');
});
