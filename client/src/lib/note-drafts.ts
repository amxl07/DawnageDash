/**
 * Notes typed and not yet saved, so that leaving the page doesn't lose them. In memory only, never in the browser's storage:
 * they are private. `base` is the saved note the draft started from.
 */
export interface NoteDraft { draft: string; base: string }

const drafts = new Map<string, NoteDraft>();
/** By who is signed in and what the words are about: a client, or a run that a coach replies to. */
const key = (userId: string | undefined, clientId: string) => `${userId}:${clientId}`;

export const noteDraft = (userId: string | undefined, clientId: string) => drafts.get(key(userId, clientId));
export const keepNoteDraft = (userId: string | undefined, clientId: string, draft: NoteDraft) => { drafts.set(key(userId, clientId), draft); };
export const dropNoteDraft = (userId: string | undefined, clientId: string) => { drafts.delete(key(userId, clientId)); };
