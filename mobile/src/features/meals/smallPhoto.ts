import { manipulateAsync } from 'expo-image-manipulator';

import { thumbnailEncoding } from '@/lib/thumbnail-format';
import { LONGEST_SIDE, MOST_BYTES, type PickedPhoto, type Size, type SmallPhoto } from './smallPhotoSize';

/** The longer side is set and the other follows. A small photo isn't made larger. */
function resizeOf({ width, height }: Size): Partial<Size> {
  if (width <= 0 || height <= 0) return { width: LONGEST_SIDE };
  return width >= height ? { width: Math.min(width, LONGEST_SIDE) } : { height: Math.min(height, LONGEST_SIDE) };
}

/** Writing the photo anew also takes out the place where it was taken. Web: smallPhoto.web.ts. */
export async function smallPhoto(picked: PickedPhoto): Promise<SmallPhoto> {
  const { format, contentType } = thumbnailEncoding();
  const make = (size: Size, compress: number) => manipulateAsync(picked.uri, [{ resize: resizeOf(size) }], { compress, format });
  let size: Size = picked;
  let small = await make(size, 0.7);
  if (Math.max(small.width, small.height) > LONGEST_SIDE) {   // the picker didn't know its shape; now it is known
    size = small;
    small = await make(size, 0.7);
  }
  if ((await (await fetch(small.uri)).arrayBuffer()).byteLength > MOST_BYTES) small = await make(size, 0.5);
  return { uri: small.uri, kind: contentType === 'image/webp' ? 'webp' : 'jpg' };
}
