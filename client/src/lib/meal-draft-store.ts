// The unpublished draft of each client's plan, kept in this browser. Relative imports only so `tsx --test` can run it.
import { samePlan } from './nutrition/draft';
import { validItems } from './nutrition/plan-io';
import { MEAL_KEYS, type MealPlanDraft } from './nutrition/types';

const keyOf = (clientId: string) => `dawnage-meal-draft:${clientId}`;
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

/** Clients whose stored draft was ignored as invalid: it stays in storage until the coach's next change overwrites it. */
export const ignoredInvalid = new Set<string>();
const warned = new Set<string>();   // one console warning per client per session
const warnOnce = (id: string, ...args: unknown[]) => { if (!warned.has(id)) { warned.add(id); console.warn(...args); } };

/** A stored draft that is unreadable or invalid is ignored and left in storage untouched. */
export function readStored(clientId: string): MealPlanDraft | null {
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
export function writeStored(clientId: string, draft: MealPlanDraft): boolean {
  try {
    localStorage.setItem(keyOf(clientId), JSON.stringify(draft));
    ignoredInvalid.delete(clientId);   // the overwrite replaced the ignored data
    return true;
  } catch { return false; }
}
export const clearStored = (clientId: string) => { ignoredInvalid.delete(clientId); try { localStorage.removeItem(keyOf(clientId)); } catch { /* ignore */ } };

/** After a publish: the stored draft goes only when it is the plan that was published. Newer edits, or data that can't be read, stay. */
export function clearStoredIfSame(clientId: string, plan: MealPlanDraft): void {
  const stored = readStored(clientId);
  if (stored && samePlan(stored, plan)) clearStored(clientId);
}
