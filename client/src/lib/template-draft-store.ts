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

export function readKept(id: string): KeptTemplate | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(PREFIX + id) ?? 'null');
    if (!isRec(v) || v.id !== id || typeof v.name !== 'string' || !(v.coachId === null || typeof v.coachId === 'string') || !validDraft(v.draft)) return null;
    return v.opened === null || isRow(v.opened) ? (v as unknown as KeptTemplate) : null;
  } catch { return null; }
}

/** False when the browser can't keep it. */
export function writeKept(kept: KeptTemplate): boolean {
  try { localStorage.setItem(PREFIX + kept.id, JSON.stringify(kept)); return true; } catch { return false; }
}

export function clearKept(id: string): void {
  try { localStorage.removeItem(PREFIX + id); } catch { /* nothing to clear */ }
}

/** Every template with changes kept on this device. */
export function keptTemplates(): KeptTemplate[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter((k): k is string => !!k && k.startsWith(PREFIX))
      .map((k) => readKept(k.slice(PREFIX.length)))
      .filter((k): k is KeptTemplate => k !== null);
  } catch { return []; }
}
