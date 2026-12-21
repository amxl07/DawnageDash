import { useCallback, useEffect, useRef, useState } from 'react';
import { draftsEqual } from '@/lib/nutrition/draft';
import type { MealPlanDraft } from '@/lib/nutrition/types';

const keyOf = (clientId: string) => `dawnage-meal-draft:${clientId}`;

function readStored(clientId: string): MealPlanDraft | null {
  try {
    const raw = localStorage.getItem(keyOf(clientId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<MealPlanDraft> | null;
    return v && typeof v.dietType === 'string' && v.targets && typeof v.targets === 'object' && Array.isArray(v.meals) ? (v as MealPlanDraft) : null;
  } catch { return null; }
}
const writeStored = (clientId: string, draft: MealPlanDraft) => { try { localStorage.setItem(keyOf(clientId), JSON.stringify(draft)); } catch { /* storage full or blocked: editing still works */ } };
const clearStored = (clientId: string) => { try { localStorage.removeItem(keyOf(clientId)); } catch { /* ignore */ } };

const initial = (clientId: string, published: MealPlanDraft | null) => {
  const stored = readStored(clientId);
  return stored && !draftsEqual(stored, published) ? stored : published;
};

/**
 * The coach's working copy of a client's plan, autosaved to localStorage `dawnage-meal-draft:<clientId>`.
 * - Restores a stored draft on load only when it differs from the published plan.
 * - dirty: the draft differs from the published plan (draftsEqual).
 * - discard(): clears the stored draft and resets to the published plan.
 * - markPublished(draft): call right after a successful publish. It clears the stored draft and keeps `draft`
 *   as the new baseline, so nothing stale is written back before the refetched published plan arrives.
 * - When `published` changes (loaded, or refetched) and the coach has no unpublished edits, the draft follows it.
 */
export function useMealDraft(clientId: string, published: MealPlanDraft | null) {
  const [draft, setDraftState] = useState<MealPlanDraft | null>(() => initial(clientId, published));
  const prev = useRef({ clientId, published });
  const justPublished = useRef<MealPlanDraft | null>(null);

  useEffect(() => {
    const before = prev.current;
    prev.current = { clientId, published };
    if (before.clientId !== clientId) {
      justPublished.current = null;
      setDraftState(initial(clientId, published));
    } else if (!draftsEqual(before.published, published)) {
      // The published plan moved. Follow it unless the coach has unpublished edits.
      setDraftState((current) => (draftsEqual(current, before.published) ? initial(clientId, published) : current));
    }
  }, [clientId, published]);

  useEffect(() => {
    if (draftsEqual(draft, published) || (justPublished.current && draftsEqual(draft, justPublished.current))) clearStored(clientId);
    else if (draft) writeStored(clientId, draft);
  }, [clientId, draft, published]);

  const setDraft = useCallback((next: MealPlanDraft | null | ((current: MealPlanDraft | null) => MealPlanDraft | null)) => {
    justPublished.current = null;
    setDraftState(next);
  }, []);
  const discard = useCallback(() => { justPublished.current = null; clearStored(clientId); setDraftState(published); }, [clientId, published]);
  const markPublished = useCallback((publishedDraft: MealPlanDraft) => {
    justPublished.current = publishedDraft;
    clearStored(clientId);
    setDraftState(publishedDraft);
  }, [clientId]);

  return { draft, setDraft, dirty: !draftsEqual(draft, published) && !(justPublished.current && draftsEqual(draft, justPublished.current)), discard, markPublished };
}
