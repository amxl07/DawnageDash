// Work that goes on when its page is left, like a publish. The app must not reload itself in the middle of it.
let going = 0;
const watchers = new Set<() => void>();
const count = (by: 1 | -1) => { going += by; watchers.forEach((w) => w()); };

/** Counts as going on until it has ended, however it ends. */
export async function whileGoing<T>(work: () => Promise<T>): Promise<T> {
  count(1);
  try { return await work(); } finally { count(-1); }
}
export const workGoing = (): boolean => going > 0;
export function watchWork(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
}
