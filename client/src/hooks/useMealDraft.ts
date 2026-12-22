import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { samePlan } from '@/lib/nutrition/draft';
import { validItems } from '@/lib/nutrition/plan-io';
import { MEAL_KEYS, type MealPlanDraft } from '@/lib/nutrition/types';

const keyOf = (clientId: string) => `dawnage-meal-draft:${clientId}`;
const DIETS = ['Vegetarian', 'Eggetarian', 'Non-Vegetarian'];

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/** Checks the shape of a stored draft (meals and items included) before it is trusted. */
function validDraft(v: unknown): v is MealPlanDraft {
  if (!isRec(v) || !DIETS.includes(v.dietType as string) || !isRec(v.targets) || !Array.isArray(v.meals)) return false;
  const t = v.targets;
  if (!fin(t.calories) || (t.calories as number) <= 0) return false;
  if (!(['protein', 'carbs', 'fats'] as const).every((k) => t[k] === null || fin(t[k]))) return false;   // missing counts as invalid
  return v.meals.every((m) => {
    if (!isRec(m) || !MEAL_KEYS.includes(m.key as never) || typeof m.title !== 'string' || !Array.isArray(m.items) || !validItems(m.items)) return false;
    if (m.legacy === undefined) return true;
    return isRec(m.legacy) && typeof m.legacy.description === 'string';
  });
}

/** Clients whose stored draft was ignored as invalid: it stays in storage until the coach's next change overwrites it. */
const ignoredInvalid = new Set<string>();
const warned = new Set<string>();   // one console warning per client per session
const warnOnce = (id: string, ...args: unknown[]) => { if (!warned.has(id)) { warned.add(id); console.warn(...args); } };

/** A stored draft that is unreadable or invalid is ignored and left in storage untouched. */
function readStored(clientId: string): MealPlanDraft | null {
  try {
    const raw = localStorage.getItem(keyOf(clientId));
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    if (validDraft(v)) { ignoredInvalid.delete(clientId); return v; }
    ignoredInvalid.add(clientId);
    warnOnce(clientId, `Ignoring the saved meal plan draft for ${clientId}: it is not a valid draft.`);
  } catch (e) {
    ignoredInvalid.add(clientId);
    warnOnce(clientId, `Could not read the saved meal plan draft for ${clientId}.`, e);
  }
  return null;
}
function writeStored(clientId: string, draft: MealPlanDraft): boolean {
  try {
    localStorage.setItem(keyOf(clientId), JSON.stringify(draft));
    ignoredInvalid.delete(clientId);   // the overwrite replaced the ignored data
    return true;
  } catch { return false; }
}
const clearStored = (clientId: string) => { ignoredInvalid.delete(clientId); try { localStorage.removeItem(keyOf(clientId)); } catch { /* ignore */ } };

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
 * - publishStarted(draft) / publishEnded(): call around a publish. While it runs, a draft that differs from the one being
 *   sent is the coach's own change, even when it equals the plan that is still live (they went back, or pressed Undo or
 *   Discard). It is stored, counts as dirty, and never follows the plan that was sent. Having no draft is not a change.
 * - markPublished(draft): call right after a successful publish, passing the draft that was published. If the draft is
 *   still that plan it is kept as the baseline and the stored copy is cleared. Edits typed while publishing are kept.
 * - storedLocally: false when the last write to localStorage failed (the draft is then only in memory).
 * - When `published` changes and the coach has no unpublished edits, the draft follows it.
 */
export function useMealDraft(clientId: string, published: MealPlanDraft | null) {
  const [state, setState] = useState<State>(() => ({ clientId, draft: initial(clientId, published) }));
  const [storedLocally, setStoredLocally] = useState(true);
  const [inFlight, setInFlight] = useState<State | null>(null);   // the draft a running publish has sent
  const sent = inFlight?.clientId === clientId ? inFlight.draft : null;
  const prevPublished = useRef(published);
  const prevClient = useRef(clientId);
  const latest = useRef(state);
  useLayoutEffect(() => { latest.current = state; });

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
  const markPublished = useCallback((publishedDraft: MealPlanDraft) => {
    const s = latest.current;
    if (s.clientId !== clientId || !samePlan(s.draft, publishedDraft)) return;   // edits made during publish stay
    clearStored(clientId);
    setState((cur) => (cur.clientId === clientId && samePlan(cur.draft, publishedDraft) ? { clientId, draft: publishedDraft } : cur));
  }, [clientId]);

  const publishStarted = useCallback((draftSent: MealPlanDraft) => setInFlight({ clientId, draft: draftSent }), [clientId]);
  const publishEnded = useCallback(() => setInFlight(null), []);

  const dirty = !samePlan(draft, published) || changedSince(sent, draft);
  return { draft, setDraft, dirty, discard, markPublished, storedLocally, publishStarted, publishEnded, publishing: sent !== null };
}
