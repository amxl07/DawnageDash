import type { PackStore } from './gym-pack-store';

/**
 * The web app keeps the gym-ready pack in localStorage under one key: the same allowlisted, trimmed JSON
 * the phone writes to its cache folder (gym-pack.ts enforces the 256 KB cap and the 14-day age before
 * anything reaches here), removed on sign-out. Private browsing or a full quota make writes throw;
 * gym-pack.ts then removes the key, and the app runs online-only.
 */
export const PACK_STORAGE_KEY = 'dawnage-gym-pack';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // Some browsers throw on access when storage is blocked.
  }
}

export const packStore: PackStore = {
  read: async () => storage()?.getItem(PACK_STORAGE_KEY) ?? null,
  write: (json) => {
    const target = storage();
    if (!target) throw new Error('Storage unavailable');
    target.setItem(PACK_STORAGE_KEY, json);
  },
  remove: () => {
    try {
      storage()?.removeItem(PACK_STORAGE_KEY);
    } catch { /* Nothing more to do. */ }
  },
};
