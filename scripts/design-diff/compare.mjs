import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

/** Pixel mismatch between two same-size PNGs (pixelmatch threshold 0.1, anti-aliasing ignored). */
export function compare(expected, actual, threshold = 0.1) {
  if (expected.width !== actual.width || expected.height !== actual.height) {
    throw new Error(`size differs: ${expected.width}x${expected.height} vs ${actual.width}x${actual.height}`);
  }
  const output = new PNG({ width: expected.width, height: expected.height });
  const mismatched = pixelmatch(expected.data, actual.data, output.data, expected.width, expected.height, { threshold });
  return { mismatched, percent: (mismatched / (expected.width * expected.height)) * 100, output };
}
