import { File, Paths } from 'expo-file-system';

/** Where the food list lies on this device. Phone: one file in the cache folder. Web: food-store.web.ts. */
export type FoodStore = {
  read(): Promise<string | null>;
  /** All of it or nothing: when this throws, what was there before is still there. */
  write(text: string): Promise<void>;
  /** Best effort, never throws. */
  remove(): Promise<void>;
};

const file = () => new File(Paths.cache, 'food-list.txt');

export const foodStore: FoodStore = {
  read: async () => (file().exists ? file().text() : null),
  write: async (text) => {
    // Written beside the old one, then moved: the phone may be full, or the app closed in the middle.
    const next = new File(Paths.cache, 'food-list-new.txt');
    try {
      next.create({ overwrite: true });
      next.write(text);
      await next.move(file(), { overwrite: true });
    } catch (error) {
      if (next.exists) next.delete();
      throw error;
    }
  },
  remove: async () => {
    try {
      if (file().exists) file().delete();
    } catch { /* What can't be read is thrown away again next time. */ }
  },
};
