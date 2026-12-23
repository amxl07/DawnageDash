// The unpublished draft of each client's plan, kept in this browser for the coach who made it. Relative imports only so `tsx --test` can run it.
import { samePlan } from './nutrition/draft';
import { validItems } from './nutrition/plan-io';
import { MEAL_KEYS, type MealPlanDraft } from './nutrition/types';
import type { Base } from './plan-base';

/** Until 22 December 2026 the key had no coach, and the draft came without what it started from. Those are read, but not made any more. */
const oldKey = (clientId: string) => `dawnage-meal-draft:${clientId}`;
const keyOf = (clientId: string, coachId: string) => `${oldKey(clientId)}:${coachId}`;
const DIETS = ['Vegetarian', 'Eggetarian', 'Non-Vegetarian'];

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/** Checks the shape of a stored draft (meals and items included) before it is trusted. */
export function validDraft(v: unknown): v is MealPlanDraft {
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

/** As it is stored. */
export interface KeptDraft {
  plan: MealPlanDraft;
  /** The published plan the changes started from. Left out when that isn't known. */
  from: Base;
  /** When they were last changed; null when that isn't known. */
  at: string | null;
}

const isTime = (v: unknown) => v === null || (typeof v === 'string' && !Number.isNaN(Date.parse(v)));
const isKept = (v: unknown): v is KeptDraft => isRec(v) && validDraft(v.plan) && (v.from === undefined || isTime(v.from)) && isTime(v.at);

const warned = new Set<string>();   // one console warning per key per session
const warnOnce = (key: string, ...args: unknown[]) => { if (!warned.has(key)) { warned.add(key); console.warn(...args); } };

const get = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
/** Something unreadable or invalid is ignored. It stays in storage until the coach's next change overwrites it. */
function read(key: string): KeptDraft | null {
  const raw = get(key);
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (validDraft(v)) return { plan: v, from: undefined, at: null };
    if (isKept(v)) return { plan: v.plan, from: v.from, at: v.at };
  } catch { /* not JSON */ }
  warnOnce(key, `Ignoring the saved meal plan draft ${key}: it is not a valid draft.`);
  return null;
}

/**
 * What this tab has loaded or written last, for each key. Another tab may have written its own changes there since: only what is in
 * here is this tab's to remove.
 */
const mine = new Map<string, string>();
const isMine = (key: string) => mine.has(key) && get(key) === mine.get(key);
const remove = (key: string) => {
  if (isMine(key)) try { localStorage.removeItem(key); } catch { /* it stays */ }
  mine.delete(key);
};

/** This coach's changes. Those kept under the old key belong to nobody in particular, so they show until someone takes them on. */
export const readStored = (clientId: string, coachId: string): KeptDraft | null => read(keyOf(clientId, coachId)) ?? read(oldKey(clientId));

/** The same, for the editor that goes on with them. */
export function loadStored(clientId: string, coachId: string): KeptDraft | null {
  for (const key of [keyOf(clientId, coachId), oldKey(clientId)]) {
    const kept = read(key);
    if (kept) { mine.set(key, get(key)!); return kept; }
  }
  return null;
}

export function writeStored(clientId: string, coachId: string, plan: MealPlanDraft, from: Base): boolean {
  const [key, value] = [keyOf(clientId, coachId), JSON.stringify({ plan, from, at: new Date().toISOString() } satisfies KeptDraft)];
  try { localStorage.setItem(key, value); } catch { return false; }
  mine.set(key, value);
  remove(oldKey(clientId));   // loaded from there: from here on it is this coach's
  return true;
}

/** Nothing on this page is unpublished any more: published, discarded, or changed back. */
export function clearStored(clientId: string, coachId: string): void {
  remove(keyOf(clientId, coachId));
  remove(oldKey(clientId));
}

/**
 * After this coach's own publish, which replaced `from`. The stored draft goes only when it is the plan that was published. Newer
 * edits of this tab stay, and go on from the plan that is published now.
 */
export function settleStored(clientId: string, coachId: string, plan: MealPlanDraft, from: Base, publishedAt: string | null): void {
  for (const key of [keyOf(clientId, coachId), oldKey(clientId)]) {
    const kept = read(key);
    if (!kept || !isMine(key)) continue;
    if (samePlan(kept.plan, plan)) remove(key);
    else if (publishedAt && kept.from === from) writeStored(clientId, coachId, kept.plan, publishedAt);
  }
}

/** Calls back when another tab has written over this coach's changes to the client's plan. */
export function watchStored(clientId: string, coachId: string, onTaken: () => void): () => void {
  const heard = (e: StorageEvent) => { if (e.key === keyOf(clientId, coachId) && !isMine(e.key)) onTaken(); };
  window.addEventListener('storage', heard);
  return () => window.removeEventListener('storage', heard);
}

/** When someone else who uses this device last changed this client's plan without publishing it. null: nobody has. They are not shown and not touched. */
export function keptByOthers(clientId: string, coachId: string): string | null {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter((k): k is string => !!k && k.startsWith(`${oldKey(clientId)}:`) && k !== keyOf(clientId, coachId))
      .map((k) => read(k)?.at ?? null)
      .reduce<string | null>((latest, at) => (at && (!latest || at > latest) ? at : latest), null);
  } catch { return null; }
}
