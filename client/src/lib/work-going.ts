// Work that goes on when its page is left, like a publish. The app must not reload itself in the middle of it.
let going = 0;
const watchers = new Set<() => void>();
const count = (by: 1 | -1) => { going += by; watchers.forEach((w) => w()); };

/** Counts as going on until it has ended, however it ends. */
export async function whileGoing<T>(work: () => Promise<T>): Promise<T> {
  count(1);
  try { return await work(); } finally { count(-1); }
}

/** A save of several steps has moments without a request. It counts as over once nothing has been sent for this long. */
export const SETTLE_MS = 1000;
/** The storage service is asked for photo links and lists of files with a POST, but that only reads. */
const STORAGE_READS = /\/storage\/v1\/object\/(sign|list|list-v2)\//;
/** A report of a problem (lib/problems.ts). Losing one is no loss, so nothing waits for it. */
const REPORT = '/rest/v1/rpc/report_problem';
/**
 * The database client's own fetch: every change to the database counts as work going on, whichever page sends it. Many pages save
 * by deleting first and writing after that. Signing in isn't a change.
 */
export function countedFetch(send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const url = input instanceof Request ? input.url : String(input);
    if (method === 'GET' || method === 'HEAD' || url.includes('/auth/v1/') || url.includes(REPORT) || (method === 'POST' && STORAGE_READS.test(url))) return send(input, init);
    count(1);
    try { return await send(input, init); } finally { setTimeout(() => count(-1), SETTLE_MS); }
  };
}
export const workGoing = (): boolean => going > 0;
export function watchWork(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
}
