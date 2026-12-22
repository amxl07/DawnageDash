/** The work got no answer in time. Nobody can say whether it was done. */
export class TimedOut extends Error {
  constructor() { super('No answer in time'); this.name = 'TimedOut'; }
}

/**
 * Runs the work, and ends with TimedOut when it has no answer after `ms`. Its signal is aborted then, which only stops this browser
 * from waiting: a request that has already left the device can still land.
 */
export async function withinTime<T>(ms: number, work: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new TimedOut()); abort.abort(); }, ms);
  });
  try { return await Promise.race([work(abort.signal), limit]); } finally { clearTimeout(timer); }
}
