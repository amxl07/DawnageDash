import { thumbnailPath } from '@/lib/photos';
import { canonicalPhotoReference, PHOTO_BUCKET } from '../../../../shared/progress-photos';

/** Phase 5b Ruling 7: one signing request per view, valid for an hour. */
export const PHOTO_BATCH_SECONDS = 3600;

export type PhotoUrl = { url: string; cacheKey: string };
export type PhotoKind = 'thumb' | 'full';
export type BatchSigner = {
  createSignedUrls(paths: string[], expiresIn: number): Promise<{
    data: { error: string | null; path: string | null; signedUrl: string | null }[] | null;
    error: unknown;
  }>;
};

/** The same checks as the shared `signPhoto`: our project, the exact object, a token, nothing smuggled in. */
export function checkedAddress(signedUrl: string | null, bucket: string, path: string, projectUrl: string): string | null {
  if (!signedUrl) return null;
  try {
    const url = new URL(signedUrl);
    const ok = url.origin === new URL(projectUrl).origin && !url.username && !url.password && !url.hash &&
      Boolean(url.searchParams.get('token')) && decodeURIComponent(url.pathname) === `/storage/v1/object/sign/${bucket}/${path}`;
    return ok ? signedUrl : null;
  } catch {
    return null;
  }
}

/**
 * Signs the owner's photos in one request, keyed by the stored reference. Thumbnails that don't exist yet
 * (web uploads, older photos) fall back to their originals in one more request. A photo neither request
 * could sign, or whose reference isn't the owner's, is left out, so it shows as unavailable.
 */
export async function signPhotoBatch(
  storage: BatchSigner, references: readonly string[], kind: PhotoKind, projectUrl: string, ownerId: string,
): Promise<Record<string, PhotoUrl>> {
  try {
    const originals = new Map<string, string>();
    for (const reference of references) {
      // A malformed or foreign reference is left out (shown as unavailable); it never hides the other photos.
      try { originals.set(reference, canonicalPhotoReference(reference, projectUrl, ownerId)); } catch { /* skipped */ }
    }
    const signed: Record<string, PhotoUrl> = {};
    const sign = async (entries: [reference: string, path: string][]) => {
      if (!entries.length) return;
      const { data, error } = await storage.createSignedUrls(entries.map(([, path]) => path), PHOTO_BATCH_SECONDS);
      if (error || !data) throw new Error();
      for (const [reference, path] of entries) {
        const entry = data.find((candidate) => candidate.path === path);
        const url = entry && !entry.error ? checkedAddress(entry.signedUrl, PHOTO_BUCKET, path, projectUrl) : null;
        if (url) signed[reference] = { url, cacheKey: path };
      }
    };
    const all = [...originals.entries()];
    await sign(kind === 'thumb' ? all.map(([reference, path]) => [reference, thumbnailPath(path)]) : all);
    if (kind === 'thumb') await sign(all.filter(([reference]) => !signed[reference]));
    return signed;
  } catch {
    // SDK errors may include object references or tokens.
    throw new Error('Photo access unavailable. Try again.');
  }
}
