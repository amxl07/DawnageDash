import { useCallback, useEffect, useRef, useState } from 'react';
import { clearStored, ignoredInvalid, readStored, writeStored } from '@/lib/meal-draft-store';
import { samePlan } from '@/lib/nutrition/draft';
import type { MealPlanDraft } from '@/lib/nutrition/types';
import { usePublishRun } from './usePublishRun';

const initial = (clientId: string, published: MealPlanDraft | null) => {
  const stored = readStored(clientId);
  return stored && !samePlan(stored, published) ? stored : published;
};

interface State { clientId: string; draft: MealPlanDraft | null }

/**
 * True when the coach changed the plan after it was sent. No draft at all (they discarded a client's first plan) is not a change:
 * there is nothing to keep, so the page must follow the plan that was saved.
 */
const changedSince = (sent: MealPlanDraft | null, draft: MealPlanDraft | null) => sent !== null && draft !== null && !samePlan(draft, sent);

/**
 * The coach's working copy of a client's plan, autosaved to localStorage `dawnage-meal-draft:<clientId>`.
 * All comparisons use samePlan (what would be published), so a published draft reads back as unchanged.
 * - Restores a valid stored draft on load only when it differs from the published plan.
 * - dirty: the draft would publish something different from the published plan.
 * - discard(): clears the stored draft and resets to the published plan.
 * - publishing: a publish for this client is on its way, also one from before the coach left and came back. Until it ends, a
 *   draft that differs from the plan being sent is the coach's own change, even when it equals the plan that is still live (they
 *   went back, or pressed Undo or Discard). It is stored, counts as dirty, and never follows the plan that was sent. Having no
 *   draft is not a change.
 * - sending: publishing, and the plan being sent is the one on screen.
 * - storedLocally: false when the last write to localStorage failed (the draft is then only in memory).
 * - When `published` changes and the coach has no unpublished edits, the draft follows it.
 */
export function useMealDraft(clientId: string, published: MealPlanDraft | null) {
  const [state, setState] = useState<State>(() => ({ clientId, draft: initial(clientId, published) }));
  const [storedLocally, setStoredLocally] = useState(true);
  const sent = usePublishRun(clientId)?.plan ?? null;
  const prevPublished = useRef(published);
  const prevClient = useRef(clientId);

  // Switching client: re-seed during render so no render pairs one client's draft with another's id.
  let current = state;
  if (state.clientId !== clientId) {
    current = { clientId, draft: initial(clientId, published) };
    setState(current);
  }
  const draft = current.draft;

  // One effect decides the effective draft first (follow a changed published plan when there are no unpublished
  // edits), then writes or clears storage from that effective draft, so no write ever uses a pre-follow draft.
  useEffect(() => {
    if (state.clientId !== clientId) return;   // never write one client's draft under another's key
    const before = prevClient.current === clientId ? prevPublished.current : published;
    prevClient.current = clientId;
    prevPublished.current = published;
    let effective = state.draft;
    const changedSinceSent = changedSince(sent, state.draft);
    if (!samePlan(before, published) && samePlan(state.draft, before) && !changedSinceSent) effective = initial(clientId, published);
    if (samePlan(effective, published) && !changedSinceSent) {
      if (!ignoredInvalid.has(clientId)) clearStored(clientId);   // an ignored invalid draft is left as it is
      setStoredLocally(true);
    } else if (effective) setStoredLocally(writeStored(clientId, effective));
    if (effective !== state.draft) setState((s) => (s.clientId === clientId && s.draft === state.draft ? { clientId, draft: effective } : s));
  }, [clientId, state, published, sent]);

  const setDraft = useCallback((next: MealPlanDraft | null | ((current: MealPlanDraft | null) => MealPlanDraft | null)) => {
    setState((s) => ({ clientId, draft: typeof next === 'function' ? next(s.clientId === clientId ? s.draft : null) : next }));
  }, [clientId]);
  const discard = useCallback(() => { clearStored(clientId); setState({ clientId, draft: published }); }, [clientId, published]);
  const dirty = !samePlan(draft, published) || changedSince(sent, draft);
  return { draft, setDraft, dirty, discard, storedLocally, publishing: sent !== null, sending: sent !== null && !changedSince(sent, draft) };
}
