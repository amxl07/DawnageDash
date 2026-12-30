/** What smallPhoto.ts and smallPhoto.web.ts have in common. */
export type Size = { width: number; height: number };
/** A photo as the picker gives it. One that doesn't know the size says 0 or less. */
export type PickedPhoto = Size & { uri: string };
export type SmallPhoto = { uri: string; kind: 'webp' | 'jpg' };

export const LONGEST_SIDE = 1080;
/** The bucket takes no more (migration 24). */
export const MOST_BYTES = 1024 * 1024;
