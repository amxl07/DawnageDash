import { Directory, File, Paths } from 'expo-file-system';

/**
 * The photos of meals that wait on the phone. They have a folder of their own in the app's documents: the phone never empties that by
 * itself, and neither does closing the progress photos (`clearPhotoTempFiles`). Web: mealPhotoFiles.web.ts.
 */
const folder = () => new Directory(Paths.document, 'meal-photos');
/** Always by its path: the folder's own address changes when the app is updated. The client is part of the path, so accounts stay apart. */
const fileOf = (path: string) => new File(folder(), path.replaceAll('/', '_'));

/** Takes the file at `uri` over, and gives its new address. */
export async function keep(uri: string, path: string): Promise<string> {
  folder().create({ intermediates: true, idempotent: true });
  const file = fileOf(path);
  await new File(uri).move(file);   // moved, not copied: it is there as a whole or not at all
  return file.uri;
}

/** null when it isn't on this device: it was sent, or it is lost. */
export async function find(path: string): Promise<string | null> {
  const file = fileOf(path);
  return file.exists ? file.uri : null;
}

/** Best effort, never throws. */
export async function drop(path: string): Promise<void> {
  try {
    const file = fileOf(path);
    if (file.exists) file.delete();
  } catch { /* A small file stays behind; nothing names it any more. */ }
}

/** Those of every account, for "Delete my account": the waiting meals of every account go then too. */
export async function dropAll(): Promise<void> {
  try {
    if (folder().exists) folder().delete();
  } catch { /* As above. */ }
}
