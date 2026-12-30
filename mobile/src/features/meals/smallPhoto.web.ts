import { thumbnailEncoding } from '@/lib/thumbnail-format';
import { LONGEST_SIDE, MOST_BYTES, type PickedPhoto, type SmallPhoto } from './smallPhotoSize';

/** The browser has turned it the right way up by then, and `naturalWidth` and `naturalHeight` say so. */
function loaded(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const fail = () => reject(new Error('The photo can’t be read'));
    image.onload = () => (image.naturalWidth && image.naturalHeight ? resolve(image) : fail());
    image.onerror = fail;
    image.src = uri;
  });
}

/**
 * Drawn at once in its small size. The image maker of the phone app would first draw it as large as it was taken, and on an iPhone a canvas
 * for 24 megapixels may stay empty without an error. Writing the photo anew also takes out the place where it was taken.
 */
export async function smallPhoto({ uri }: PickedPhoto): Promise<SmallPhoto> {
  const image = await loaded(uri).finally(() => URL.revokeObjectURL(uri));   // the browser holds the whole photo until then
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The photo can’t be made small');

  const { contentType } = thumbnailEncoding();
  if (contentType === 'image/jpeg') {   // nothing in a JPEG can be seen through; it would turn black
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const written = (quality: number) => new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The photo can’t be made small'))), contentType, quality);
  });
  let small = await written(0.7);
  if (small.size > MOST_BYTES) small = await written(0.5);
  return { uri: URL.createObjectURL(small), kind: contentType === 'image/webp' ? 'webp' : 'jpg' };
}
