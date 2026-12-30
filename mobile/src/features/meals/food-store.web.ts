import type { FoodStore } from './food-store';

/** Not `dawnage-…`: public/sw.js deletes the caches with such a name when a new version of the app is out. */
const NAME = 'food-list';
/** A cache keeps answers by their address. Nothing is ever asked for at this one. */
const ADDRESS = '/food-list';

/** Cache Storage, because localStorage is too small. All of it throws in a window that doesn't have it, as some private ones don't. */
export const foodStore: FoodStore = {
  read: async () => (await (await caches.open(NAME)).match(ADDRESS))?.text() ?? null,
  write: async (text) => (await caches.open(NAME)).put(ADDRESS, new Response(text)),
  remove: async () => {
    try {
      await caches.delete(NAME);
    } catch { /* Then nothing is kept there either. */ }
  },
};
