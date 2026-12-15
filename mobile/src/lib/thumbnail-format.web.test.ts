import { canvasEncodesWebP, thumbnailEncoding } from './thumbnail-format.web';

jest.mock('expo-image-manipulator', () => ({ SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' } }));

const doc = (dataUrl: string) => ({ createElement: () => ({ width: 0, height: 0, toDataURL: () => dataUrl }) }) as unknown as Document;

test('a browser that encodes WebP keeps the WebP thumbnail', () => {
  expect(canvasEncodesWebP(doc('data:image/webp;base64,UklGR'))).toBe(true);
  expect(thumbnailEncoding(true)).toEqual({ format: 'webp', contentType: 'image/webp' });
});

test('a browser that silently returns PNG (Safari before 17) falls back to JPEG', () => {
  expect(canvasEncodesWebP(doc('data:image/png;base64,iVBOR'))).toBe(false);
  expect(thumbnailEncoding(false)).toEqual({ format: 'jpeg', contentType: 'image/jpeg' });
  expect(canvasEncodesWebP(undefined)).toBe(false);
});
