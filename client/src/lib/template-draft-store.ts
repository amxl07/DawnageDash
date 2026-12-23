// Templates with unsaved changes, kept in this browser until they are saved or discarded. Relative imports only, so it can be tested.
import { validDraft } from './meal-draft-store';
import type { MealTemplateItem } from './meal-template-save';
import type { MealPlanDraft } from './nutrition/types';

const PREFIX = 'dawnage-template-draft:';

export interface KeptTemplate {
  /** The template's id. A new one gets its id before it is saved, so saving it twice can't make two. */
  id: string;
  name: string;
  /** null: shared. */
  coachId: string | null;
  draft: MealPlanDraft;
  /** The saved row these changes started from; null for a template that was never saved. */
  opened: MealTemplateItem | null;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isRow = (v: unknown): v is MealTemplateItem => isRec(v) && typeof v.id === 'string' && typeof v.name === 'string' && typeof v.content === 'string' && typeof v.caloriesTarget === 'number' && typeof v.dietType === 'string';

/** Until 22 December 2026 the key had no coach. Those are read, but not made any more. */
const oldKey = (id: string) => PREFIX + id;
const keyOf = (by: string, id: string) => `${PREFIX}${by}:${id}`;

function read(key: string, id: string): KeptTemplate | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!isRec(v) || v.id !== id || typeof v.name !== 'string' || !(v.coachId === null || typeof v.coachId === 'string') || !validDraft(v.draft)) return null;
    return v.opened === null || isRow(v.opened) ? (v as unknown as KeptTemplate) : null;
  } catch { return null; }
}
/** A coach's own is theirs. Of a shared one nobody knows whose it was, so it shows until someone goes on with it. */
const readOld = (by: string, id: string) => { const kept = read(oldKey(id), id); return kept && (kept.coachId === null || kept.coachId === by) ? kept : null; };

/** `by`, here and below: the coach who is signed in. What someone else who uses this device has kept is not shown and not touched. */
export const readKept = (by: string, id: string): KeptTemplate | null => read(keyOf(by, id), id) ?? readOld(by, id);

/** False when the browser can't keep it. */
export function writeKept(by: string, kept: KeptTemplate): boolean {
  try { localStorage.setItem(keyOf(by, kept.id), JSON.stringify(kept)); } catch { return false; }
  clearOld(by, kept.id);   // from here on it is this coach's
  return true;
}

function clearOld(by: string, id: string): void {
  try { if (readOld(by, id)) localStorage.removeItem(oldKey(id)); } catch { /* it stays */ }
}
export function clearKept(by: string, id: string): void {
  try { localStorage.removeItem(keyOf(by, id)); } catch { /* nothing to clear */ }
  clearOld(by, id);
}

/** Every template with changes of this coach kept on this device. */
export function keptTemplates(by: string): KeptTemplate[] {
  try {
    const ids = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter((k): k is string => !!k && k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length))
      .map((k) => (k.startsWith(`${by}:`) ? k.slice(by.length + 1) : k));
    return Array.from(new Set(ids)).map((id) => readKept(by, id)).filter((k): k is KeptTemplate => k !== null);
  } catch { return []; }
}
