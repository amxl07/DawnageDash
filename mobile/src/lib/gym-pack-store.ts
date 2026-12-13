import { File, Paths } from 'expo-file-system';

/** Where the gym-ready pack's bytes live. Native: one JSON file in the cache folder. Web: gym-pack-store.web.ts. */
export type PackStore = {
  read(): Promise<string | null>;
  /** Throws when the bytes can't be stored; the caller then removes whatever is left. */
  write(json: string): void;
  /** Best effort, never throws. */
  remove(): void;
};

export const PACK_FILE_NAME = 'dawnage-gym-pack.json';

export const packFile = (): File => new File(Paths.cache, PACK_FILE_NAME);

export const packStore: PackStore = {
  read: async () => {
    const file = packFile();
    return file.exists ? file.text() : null;
  },
  write: (json) => {
    const file = packFile();
    if (!file.exists) file.create();
    file.write(json);
  },
  remove: () => {
    try {
      const file = packFile();
      if (file.exists) file.delete();
    } catch { /* Best effort: the OS also purges caches. */ }
  },
};
