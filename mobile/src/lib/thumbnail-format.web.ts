import type { SaveFormat } from 'expo-image-manipulator';

/**
 * Browsers encode the thumbnail with a canvas. Safari before 17 can't encode WebP and silently hands back
 * a PNG, so there the thumbnail is a JPEG instead. It keeps the `.thumb.webp` path that every reader
 * looks up, and is stored as image/jpeg, so browsers and expo-image decode it by its real type.
 */
export function canvasEncodesWebP(doc: Pick<Document, 'createElement'> | undefined = typeof document === 'undefined' ? undefined : document): boolean {
  try {
    const canvas = doc?.createElement('canvas');
    if (!canvas) return false;
    canvas.width = 1;
    canvas.height = 1;
    return canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
}

/** The formats by their words: the image maker itself is large, and a photo of a meal is made small without it. */
export function thumbnailEncoding(webp: boolean = canvasEncodesWebP()): { format: SaveFormat; contentType: string } {
  return webp ? { format: 'webp' as SaveFormat, contentType: 'image/webp' } : { format: 'jpeg' as SaveFormat, contentType: 'image/jpeg' };
}
