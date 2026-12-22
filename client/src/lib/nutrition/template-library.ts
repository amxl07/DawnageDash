// The list of meal templates: what each card shows, the filters, and what is wrong with the list. Pure; relative imports only.
import { shortDate } from '../short-date';
import { dayNutrients } from './compute';
import { templatePlan, type TemplateInput } from './start-plan';
import { DIET_LABELS, formatKcal } from './summary';
import type { ClientDiet, Nutrients } from './types';

export interface LibraryCard {
  id: string;
  name: string;
  shared: boolean;
  diet: ClientDiet | null;
  /** The calories it is meant for. */
  calories: number;
  /** What its meals add up to; null when the template can't be read. */
  totals: Nutrients | null;
  /** Some of its meals are still text. */
  written: boolean;
}

const isDiet = (v: string): v is ClientDiet => v in DIET_LABELS;
const DIET_ORDER = Object.keys(DIET_LABELS);

/** "1,600 kcal Vegetarian": how a coach knows a shared template, and how the phone finds it. */
export const pairLabel = (calories: number, diet: string): string => `${formatKcal(calories)} kcal ${isDiet(diet) ? DIET_LABELS[diet] : diet}`;

/** Fewest calories first, then by diet type and name. */
export function libraryCards(rows: TemplateInput[]): LibraryCard[] {
  return rows.map((row): LibraryCard => {
    const plan = templatePlan(row);
    return {
      id: row.id, name: row.name, shared: row.coachId === null, diet: isDiet(row.dietType) ? row.dietType : null, calories: row.caloriesTarget ?? 0,
      totals: plan && dayNutrients(plan.meals), written: plan !== null && plan.meals.some((m) => m.legacy),
    };
  }).sort((a, b) => a.calories - b.calories || DIET_ORDER.indexOf(a.diet ?? '') - DIET_ORDER.indexOf(b.diet ?? '') || a.name.localeCompare(b.name));
}

/** The template's status chip. `updatedAt` has no time zone in the database; it is UTC. */
export function templateStatus({ dirty, storedLocally, justSaved, opened }: { dirty: boolean; storedLocally: boolean; justSaved: boolean; opened: { updatedAt: string | null } | null }):
  { tone: 'neutral' | 'warning' | 'danger' | 'success'; label: string } {
  if (dirty) return { tone: storedLocally ? 'warning' : 'danger', label: `${opened ? 'Unsaved changes' : 'Not saved yet'} · ${storedLocally ? '' : 'not '}kept on this device` };
  if (justSaved) return { tone: 'success', label: 'Saved just now' };
  const at = opened?.updatedAt;
  return { tone: 'neutral', label: at ? `Saved ${shortDate(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at}Z`)}` : 'Saved' };
}

export const CALORIE_RANGES = {
  'under-1500': { label: 'Under 1,500 kcal', from: 0, to: 1499 },
  '1500-1999': { label: '1,500 to 1,999 kcal', from: 1500, to: 1999 },
  '2000-2499': { label: '2,000 to 2,499 kcal', from: 2000, to: 2499 },
  'from-2500': { label: '2,500 kcal and more', from: 2500, to: Infinity },
} as const;
export type CalorieRange = keyof typeof CALORIE_RANGES;

export interface LibraryFilter { find: string; diet: ClientDiet | 'all'; calories: CalorieRange | 'all' }

/** Every word of the search has to be in the name, the diet type or the calories. */
export function filterTemplates(cards: LibraryCard[], { find, diet, calories }: LibraryFilter): LibraryCard[] {
  const words = find.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').split(/\s+/).filter(Boolean);
  const range = calories === 'all' ? null : CALORIE_RANGES[calories];
  return cards.filter((c) => {
    const text = `${c.name} ${c.diet ? DIET_LABELS[c.diet] : ''} ${c.calories} kcal`.toLowerCase();
    return (diet === 'all' || c.diet === diet) && (!range || (c.calories >= range.from && c.calories <= range.to)) && words.every((w) => text.includes(w));
  });
}

/** Shared templates with the same calories and diet type. The phone can't choose, so clients who rely on them see an error. */
export function sharedClashes(rows: Pick<TemplateInput, 'name' | 'coachId' | 'caloriesTarget' | 'dietType'>[]): { pair: string; names: string[] }[] {
  const byPair = new Map<string, string[]>();
  for (const t of rows) {
    if (t.coachId !== null) continue;
    const pair = pairLabel(t.caloriesTarget ?? 0, t.dietType);
    byPair.set(pair, [...(byPair.get(pair) ?? []), t.name]);
  }
  return Array.from(byPair.entries()).filter(([, names]) => names.length > 1).map(([pair, names]) => ({ pair, names }));
}
