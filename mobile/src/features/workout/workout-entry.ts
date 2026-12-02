import type { DraftData } from '@/hooks/useWorkoutDraft';

export type WorkoutScope = { userId: string; date: string; logId: string | null };
export type WorkoutEntry =
  | { kind: 'loading' }
  | { kind: 'error'; reason: 'unavailable' | 'missing-log' | 'draft-unreadable' | 'needs-connection' }
  | { kind: 'choose-log'; ids: string[]; reason?: 'offline-conflict' }
  | { kind: 'ready'; source: 'draft' | 'server' | 'plan' | 'blank' };

/** Resolve dependencies, never their arrival order. Explicit identities cannot fall through. */
export function resolveWorkoutEntry(input: {
  explicitLogId: string | null;
  records: { id: string }[] | undefined;
  recordsFailed: boolean;
  /** The gym-ready pack's workouts for this date; undefined when the pack does not cover it. */
  packRecords?: { id: string }[];
  draft: DraftData | null | undefined;
  draftFailed: boolean;
  planReady: boolean;
  hasAssignedPlan: boolean;
}): WorkoutEntry {
  if (input.draftFailed) return { kind: 'error', reason: 'draft-unreadable' };
  if (input.recordsFailed) {
    // Without signal the pack stands in for the day's records, but only for a new workout on a day it covers.
    if (input.explicitLogId || input.packRecords === undefined) return { kind: 'error', reason: 'unavailable' };
    if (input.draft === undefined) return { kind: 'loading' };
    if (input.draft && input.draft.existingLogId === null) return { kind: 'ready', source: 'draft' };
    // Its content isn't in the pack, so it can't be opened or safely replaced offline.
    if (input.packRecords.length) return { kind: 'error', reason: 'needs-connection' };
    if (!input.planReady) return { kind: 'loading' };
    return { kind: 'ready', source: input.hasAssignedPlan ? 'plan' : 'blank' };
  }
  if (input.records === undefined || input.draft === undefined) return { kind: 'loading' };
  if (input.explicitLogId && !input.records.some((row) => row.id === input.explicitLogId)) {
    return { kind: 'error', reason: 'missing-log' };
  }
  // A workout started offline never silently becomes a same-day row that appeared since: ask first.
  if (!input.explicitLogId && input.records.length && input.draft?.unverifiedDate && input.draft.existingLogId === null) {
    return { kind: 'choose-log', ids: input.records.map((row) => row.id), reason: 'offline-conflict' };
  }
  if (!input.explicitLogId && input.records.length > 1) {
    return { kind: 'choose-log', ids: input.records.map((row) => row.id) };
  }
  if (input.draft && input.draft.existingLogId === input.explicitLogId) {
    return { kind: 'ready', source: 'draft' };
  }
  if (input.records.length) return { kind: 'ready', source: 'server' };
  if (!input.planReady) return { kind: 'loading' };
  return { kind: 'ready', source: input.hasAssignedPlan ? 'plan' : 'blank' };
}
