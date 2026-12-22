import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { clearStored, loadStored, watchStored, writeStored } from '@/lib/meal-draft-store';
import { publishRuns } from '@/lib/meal-plan-publisher';
import { samePlan } from '@/lib/nutrition/draft';
import type { MealPlanDraft } from '@/lib/nutrition/types';
import { movedOn, newerThan, samePublish, type Base } from '@/lib/plan-base';
import { usePublishRun } from './usePublishRun';

/** The plan as it is published now. */
export interface Published { draft: MealPlanDraft | null; publishedAt: string | null }
/** The working copy, and the published plan its changes started from. */
interface Working { draft: MealPlanDraft | null; from: Base }
interface State extends Working { clientId: string }

/** What this coach has kept for the client, unless it is what is published anyway. */
const keptOf = (clientId: string, coachId: string, published: Published): Working | null => {
  const kept = loadStored(clientId, coachId);
  return kept && !samePlan(kept.plan, published.draft) ? { draft: kept.plan, from: kept.from } : null;
};

/**
 * True when the coach changed the plan after it was sent. No draft at all (they discarded a client's first plan) is not a change:
 * there is nothing to keep, so the page must follow the plan that was saved.
 */
const changedSince = (sent: MealPlanDraft | null, draft: MealPlanDraft | null) => sent !== null && draft !== null && !samePlan(draft, sent);

/**
 * The coach's working copy of a client's plan, autosaved to localStorage for this coach (meal-draft-store).
 * All comparisons use samePlan (what would be published), so a published draft reads back as unchanged.
 * - Restores a valid stored draft on load only when it differs from the published plan. Looking at it changes nothing in storage.
 * - dirty: the draft would publish something different from the published plan.
 * - newer: the plan was published again since these changes started, or may have been (T12-21). `from` says from which plan they
 *   started. keep(): the coach has seen that and goes on with their changes.
 * - discard(): clears the stored draft and resets to the published plan. Handing the same draft back to setDraft (Undo) also
 *   brings back what it started from.
 * - publishing: a publish for this client is on its way, also one from before the coach left and came back. Until it ends, a
 *   draft that differs from the plan being sent is the coach's own change, even when it equals the plan that is still live (they
 *   went back, or pressed Undo or Discard). It is stored, counts as dirty, and never follows the plan that was sent. Having no
 *   draft is not a change.
 * - sending: publishing, and the plan being sent is the one on screen.
 * - storedLocally: false when the draft is only in memory: the last write to localStorage failed, or another tab has written its
 *   own changes over it. A tab that hasn't changed anything itself goes along with the other one instead.
 * - When the published plan changes and the coach has no unpublished edits, the draft follows it.
 */
export function useMealDraft(clientId: string, coachId: string, published: Published) {
  const queryClient = useQueryClient();
  const stored = useRef<Working | null>(null);   // what storage holds of this draft
  const loaded = useRef<MealPlanDraft | null>(null);   // the changes this tab found there, as long as it hasn't changed them itself
  const take = (kept: Working | null) => { stored.current = kept; loaded.current = kept?.draft ?? null; };
  const { draft: live, publishedAt } = published;
  const start = (): State => {
    take(keptOf(clientId, coachId, published));
    return { clientId, ...(stored.current ?? { draft: live, from: publishedAt }) };
  };
  const [state, setState] = useState<State>(start);
  const [storedLocally, setStoredLocally] = useState(true);
  const sent = usePublishRun(clientId)?.plan ?? null;
  const prevPublished = useRef(live);
  const prevClient = useRef(clientId);
  const discarded = useRef<Working | null>(null);

  // Switching client: re-seed during render so no render pairs one client's draft with another's id.
  let current = state;
  if (state.clientId !== clientId) {
    current = start();
    setState(current);
  }
  const { draft, from } = current;

  // The coach's own publish has landed: what they changed since goes on from there.
  useEffect(() => publishRuns.watch(clientId, (ended) => {
    if (ended?.ok) setState((s) => ({ ...s, from: movedOn(s.clientId, s.from) }));
  }, () => false), [clientId]);

  // Another tab has written its own changes over what was kept here, or has published or discarded them. Without changes of its own,
  // this tab goes along with that.
  const now = useRef({ draft, live, publishedAt, sent });
  useLayoutEffect(() => { now.current = { draft, live, publishedAt, sent }; });
  useEffect(() => watchStored(clientId, coachId, () => {
    const at = now.current;
    const untouched = at.sent === null && (samePlan(at.draft, at.live) || at.draft === loaded.current);
    if (!untouched) return setStoredLocally(false);
    take(keptOf(clientId, coachId, { draft: at.live, publishedAt: at.publishedAt }));
    setStoredLocally(true);
    setState({ clientId, ...(stored.current ?? { draft: at.live, from: at.publishedAt }) });
    // Without kept changes they may be published by now. And they can have started from a plan that this tab hasn't read yet.
    const known = stored.current && (stored.current.from === undefined || samePublish(stored.current.from, at.publishedAt));
    if (!known) void queryClient.invalidateQueries({ queryKey: ['client-meal-plan', clientId] });
  }), [clientId, coachId, queryClient]);

  // One effect decides the effective draft first (follow a changed published plan when there are no unpublished
  // edits), then writes or clears storage from that effective draft, so no write ever uses a pre-follow draft.
  useEffect(() => {
    if (state.clientId !== clientId) return;   // never write one client's draft under another's key
    const before = prevClient.current === clientId ? prevPublished.current : live;
    prevClient.current = clientId;
    prevPublished.current = live;
    let next: Working = state;
    const changedSinceSent = changedSince(sent, state.draft);
    if (!samePlan(before, live) && samePlan(state.draft, before) && !changedSinceSent) {
      take(keptOf(clientId, coachId, { draft: live, publishedAt }));
      next = stored.current ?? { draft: live, from: publishedAt };
    }
    if (samePlan(next.draft, live) && !changedSinceSent) {
      clearStored(clientId, coachId);
      stored.current = null;
      setStoredLocally(true);
      next = { draft: next.draft, from: publishedAt };
    } else if (next.draft && (next.draft !== stored.current?.draft || next.from !== stored.current.from)) {
      const written = writeStored(clientId, coachId, next.draft, next.from);
      if (written) stored.current = next;
      setStoredLocally(written);
    }
    if (next.draft !== state.draft || next.from !== state.from) setState((s) => (s.clientId === clientId && s.draft === state.draft ? { clientId, draft: next.draft, from: next.from } : s));
  }, [clientId, coachId, state, live, publishedAt, sent]);

  const setDraft = useCallback((next: MealPlanDraft | null | ((current: MealPlanDraft | null) => MealPlanDraft | null)) => {
    setState((s) => {
      const to = typeof next === 'function' ? next(s.clientId === clientId ? s.draft : null) : next;
      return { clientId, draft: to, from: to && to === discarded.current?.draft ? discarded.current.from : s.from };
    });
  }, [clientId]);
  const discard = useCallback(() => {
    discarded.current = { draft, from };
    clearStored(clientId, coachId);
    setState({ clientId, draft: live, from: publishedAt });
  }, [clientId, coachId, draft, from, live, publishedAt]);
  const keep = useCallback(() => setState((s) => ({ ...s, from: publishedAt })), [publishedAt]);

  const dirty = !samePlan(draft, live) || changedSince(sent, draft);
  return {
    draft, setDraft, dirty, discard, storedLocally, from, keep,
    // While a publish is on its way its own plan may be in already: that isn't news. Nor are rows that no client sees as a plan.
    newer: dirty && sent === null && live !== null && newerThan(from, publishedAt),
    publishing: sent !== null, sending: sent !== null && !changedSince(sent, draft),
  };
}
