import { Directory, Paths } from 'expo-file-system';

/**
 * Picked photos (full size, up to 10 MB each) and their compressed copies land in these cache folders
 * and are never removed by the libraries. Nothing reads them once a photo session ends.
 * Kept out of photos.ts, whose upload contract is also loaded by the Node photo-contract check.
 */
export async function clearPhotoTempFiles(): Promise<void> {
  for (const name of ['ImagePicker', 'ImageManipulator']) {
    try {
      const folder = new Directory(Paths.cache, name);
      if (folder.exists) folder.delete();
    } catch { /* Best effort: the OS also purges caches. */ }
  }
}
