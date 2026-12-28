/** Pictures drawn for the tests, as a phone or a computer would have them, and what is in a picture that was stored. */
import type { Page } from '@playwright/test';

export interface Drawing { width: number; height: number; type?: 'image/jpeg' | 'image/png'; /** Every pixel another colour, as in a photo of leaves: it hardly gets smaller. */ noisy?: boolean }

/**
 * Red at the top left, green at the top right, blue at the bottom left, yellow at the bottom right. A PNG has nothing in its middle:
 * one can look through it.
 */
export async function draw(page: Page, { width, height, type = 'image/jpeg', noisy = false }: Drawing): Promise<Buffer> {
  const base64 = await page.evaluate(async ([w, h, kind, noise]) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [w, h];
    const context = canvas.getContext('2d')!;
    if (noise) {
      const tile = new ImageData(512, 512);
      let seed = 1;
      for (let i = 0; i < tile.data.length; i++) { seed = (seed * 16807) % 2147483647; tile.data[i] = i % 4 === 3 ? 255 : seed & 255; }
      for (let x = 0; x < w; x += 512) for (let y = 0; y < h; y += 512) context.putImageData(tile, x, y);
    } else {
      [['red', 0, 0], ['lime', 1, 0], ['blue', 0, 1], ['yellow', 1, 1]].forEach(([colour, x, y]) => { context.fillStyle = colour as string; context.fillRect(Number(x) * w / 2, Number(y) * h / 2, w / 2, h / 2); });
      if (kind === 'image/png') context.clearRect(w / 4, h / 4, w / 2, h / 2);
    }
    const blob = await new Promise<Blob>((done) => canvas.toBlob((made) => done(made!), kind, 0.95));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  }, [width, height, type, noisy] as const);
  return Buffer.from(base64, 'base64');
}

/** The same JPEG as a phone writes it: which way up it was held (6: turn it to the right), and where it was taken. */
export function fromPhone(jpeg: Buffer, orientation: number): Buffer {
  const entry = (tag: number, type: number, count: number, value: number[]) => [tag >> 8, tag & 255, 0, type, 0, 0, 0, count, ...value];
  const tiff = [
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8,
    0, 2, ...entry(0x0112, 3, 1, [0, orientation, 0, 0]), ...entry(0x8825, 4, 1, [0, 0, 0, 38]), 0, 0, 0, 0,
    0, 1, ...entry(0x0001, 2, 2, [0x4e, 0, 0, 0]), 0, 0, 0, 0,   // GPSLatitudeRef "N"
  ];
  const body = [...Buffer.from('Exif\0\0', 'latin1'), ...tiff];
  const length = body.length + 2;
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, length >> 8, length & 255, ...body]), jpeg.subarray(2)]);
}

export type Seen = 'red' | 'green' | 'blue' | 'yellow' | 'white' | 'something else';
/** How large a picture is, and which colour is at each place (0 to 1 from the left and from the top), whatever its orientation tag says. */
export async function look(page: Page, picture: Buffer, places: [number, number][]): Promise<{ width: number; height: number; colours: Seen[] }> {
  return page.evaluate(async ([base64, at]) => {
    const bytes = Uint8Array.from(atob(base64), (sign) => sign.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { imageOrientation: 'none' });
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [bitmap.width, bitmap.height];
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const colours = at.map(([x, y]) => {
      const [r, g, b] = Array.from(context.getImageData(Math.floor(x * (bitmap.width - 1)), Math.floor(y * (bitmap.height - 1)), 1, 1).data).map((value) => (value > 200 ? 1 : value < 55 ? 0 : 2));
      return ({ '100': 'red', '010': 'green', '001': 'blue', '110': 'yellow', '111': 'white' } as Record<string, Seen>)[`${r}${g}${b}`] ?? 'something else';
    });
    return { width: bitmap.width, height: bitmap.height, colours };
  }, [picture.toString('base64'), places] as const);
}
export const CORNERS: [number, number][] = [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]];
