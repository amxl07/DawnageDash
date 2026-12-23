// Who is signed in, for work that goes on after its page has gone. When it ends, someone else may be at the screen, or nobody.

let current: string | null = null;

const gone = new Set<() => void>();
/** Calls back when the person who was signed in no longer is. */
export const whenSignedOut = (run: () => void): (() => void) => { gone.add(run); return () => { gone.delete(run); }; };

export function nowSignedIn(userId: string | null): void {
  const before = current;
  current = userId;
  if (before !== null && before !== userId) gone.forEach((run) => run());
}

/** Says later whether the person who is signed in now still is. If not, a message must not name a client. */
export function sameSignIn(): () => boolean {
  const who = current;
  return () => current === who;
}
