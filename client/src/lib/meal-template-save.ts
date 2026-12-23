// Saving a meal template. The rules live here, apart from the database calls, so they can be tested; relative imports only.
import { toTemplateContent } from './nutrition/plan-io';
import { pairLabel } from './nutrition/template-library';
import type { MealPlanDraft } from './nutrition/types';

/** A row of public.meal_templates. */
export interface MealTemplateItem {
  id: string;
  name: string;
  caloriesTarget: number;
  dietType: string;
  /** null: shared with every coach, and what clients without a plan of their own see in the app. */
  coachId: string | null;
  content: string;
  updatedAt: string | null;
}
export type Values = Pick<MealTemplateItem, 'name' | 'caloriesTarget' | 'dietType' | 'content'>;

export interface TemplateStore {
  read(id: string): Promise<MealTemplateItem | null>;
  /** Every shared template with these calories and diet type. */
  shared(calories: number, dietType: string): Promise<MealTemplateItem[]>;
  insert(row: Omit<MealTemplateItem, 'updatedAt'>): Promise<MealTemplateItem>;
  /** Changes the row only while it is as it was `seen`. null when nothing changed: it is different now, gone, or not this coach's to change. */
  update(seen: MealTemplateItem, values: Values): Promise<MealTemplateItem | null>;
  /** False when nothing was removed. */
  remove(id: string): Promise<boolean>;
}

export interface TemplateToSave { id: string; name: string; plan: MealPlanDraft; coachId: string | null }

export type SaveResult =
  | { ok: true; saved: MealTemplateItem }
  /** Another shared template has these calories and this diet type. */
  | { ok: false; why: 'taken'; by: MealTemplateItem }
  /** Someone changed it since the coach opened it. */
  | { ok: false; why: 'changed'; now: MealTemplateItem }
  | { ok: false; why: 'gone' }
  | { ok: false; why: 'refused' };

/** Two people saved at the same moment, and this save couldn't be taken back. */
export class TwoShared extends Error {}
/** It is saved, but whether someone else saved the same pair at that moment couldn't be read. Saving again looks again. */
export class NotChecked extends Error {}

/** Migration 19's unique index: one shared template per calories and diet type. Everything here also has to be right without it. */
export const ONE_SHARED = 'meal_templates_one_shared_per_pair';
/** The constraint behind the database's "this is there already", or null for any other error. */
const duplicateOf = (error: unknown): 'pair' | 'id' | null => {
  const { code, message = '' } = error as { code?: string; message?: string };
  return code !== '23505' ? null : message.includes(ONE_SHARED) ? 'pair' : message.includes('meal_templates_pkey') ? 'id' : null;
};

const same = (a: Values, b: Values) => a.name === b.name && a.caloriesTarget === b.caloriesTarget && a.dietType === b.dietType && a.content === b.content;
const samePair = (a: Pick<Values, 'caloriesTarget' | 'dietType'>, b: Pick<Values, 'caloriesTarget' | 'dietType'>) => a.caloriesTarget === b.caloriesTarget && a.dietType === b.dietType;

/** The row a template is saved as. */
export const templateValues = ({ name, plan }: Pick<TemplateToSave, 'name' | 'plan'>): Values =>
  ({ name: name.trim(), caloriesTarget: Math.round(plan.targets.calories), dietType: plan.dietType, content: toTemplateContent(plan) });

/**
 * Saves a template over `opened`, the row the coach started from, or as a new one when that is null. `tried`: what earlier tries of
 * this save sent without a clear answer. When that is what is stored now, it is this coach's own.
 *
 * Two shared templates with the same calories and diet type are an error in the phone app for every client who relies on them
 * (T12-1), so a pair that is taken is refused, checked right before saving. The database may not forbid a second one, so it is
 * checked again right after, and what was saved is taken back when someone else was just as fast. "Saved" is only said once that
 * check has been made, also when the save itself got through earlier (I1).
 */
export async function saveTemplate(store: TemplateStore, template: TemplateToSave, opened: MealTemplateItem | null, tried: Values[] = []): Promise<SaveResult> {
  const { id, coachId } = template;
  const values = templateValues(template);
  const now = await store.read(id);
  if (!now && opened) return { ok: false, why: 'gone' };
  const asOpened = !!now && !!opened && same(now, opened);
  if (asOpened && same(now!, values)) return { ok: true, saved: now! };
  // An earlier try got through, and only its answer was lost or its check failed.
  const landed = now && !asOpened && [values, ...tried].some((v) => same(now, v)) ? now : null;
  if (now && !asOpened && !landed) return { ok: false, why: 'changed', now };

  // It had this pair when it was opened, and has it still: an earlier try may have moved it since, and then someone else may have taken it.
  const hasPair = !!opened && !!now && samePair(opened, values) && samePair(now, values);
  const takesPair = coachId === null && !hasPair;
  const other = async () => (takesPair ? (await store.shared(values.caloriesTarget, values.dietType)).find((t) => t.id !== id) ?? null : null);
  const checked = (row: MealTemplateItem) => other().catch(() => {
    throw new NotChecked(`“${row.name}” is saved, but we couldn't check whether someone else shared a template for ${pairLabel(row.caloriesTarget, row.dietType)} at the same moment. Retry to check again.`);
  });
  /** Puts things back to how they were before this save: as it was opened, or where an earlier try left it when `second` is there by now. */
  const takeBack = async (row: MealTemplateItem, second: MealTemplateItem): Promise<SaveResult> => {
    const free = opened && [opened, now!].find((t) => !samePair(t, second));
    if (free && same(free, row)) return { ok: false, why: 'taken', by: second };
    const back = await (!opened ? store.remove(id) : free ? store.update(row, free) : Promise.resolve(null)).catch(() => null);
    if (back) return { ok: false, why: 'taken', by: second };
    if (!samePair(row, second)) throw new Error("An earlier try couldn't be taken back.");
    throw new TwoShared(`There are now two shared templates for ${pairLabel(row.caloriesTarget, row.dietType)}: “${row.name}” and “${second.name}”. Clients who rely on them see an error in the app. Delete one of them.`);
  };

  const done = landed && same(landed, values) ? landed : null;
  const there = await (done ? checked(done) : other());
  if (there) return landed ? takeBack(landed, there) : { ok: false, why: 'taken', by: there };
  if (done) return { ok: true, saved: done };

  let saved: MealTemplateItem | null;
  try { saved = now ? await store.update(now, values) : await store.insert({ id, coachId, ...values }); } catch (error) {
    const duplicate = duplicateOf(error);
    if (duplicate === 'pair') {
      const by = await other();
      if (by) return landed ? takeBack(landed, by) : { ok: false, why: 'taken', by };
    }
    // An earlier try of this insert landed after the look above (T12-22): go on from the row it made.
    if (duplicate && !now && (await store.read(id))) return saveTemplate(store, template, opened, tried);
    throw error;
  }
  if (!saved) {
    const after = await store.read(id);
    return !after ? { ok: false, why: 'gone' } : same(after, now!) ? { ok: false, why: 'refused' } : { ok: false, why: 'changed', now: after };
  }
  const second = await checked(saved);
  return second ? takeBack(saved, second) : { ok: true, saved };
}

/** Clients who see a shared template, as the start of a sentence. */
const seen = (calories: number, diet: string) => `Clients with a ${pairLabel(calories, diet)} target and no plan of their own see`;

/** Who sees this template in the app without anyone assigning it: said next to every shared one. null for a coach's own. */
export function sharedNote(coachId: string | null, opened: MealTemplateItem | null, plan: MealPlanDraft): string | null {
  if (coachId !== null) return null;
  return opened ? `${seen(opened.caloriesTarget, opened.dietType)} this template in the app.`
    : `Once it is saved, ${seen(plan.targets.calories, plan.dietType).replace(/^C/, 'c')} this template in the app.`;
}

/** The other shared templates with these calories and this diet type, as far as the list on screen knows. Saving looks again. */
export const sharedBeside = (id: string, pair: Pick<Values, 'caloriesTarget' | 'dietType'>, shared: MealTemplateItem[]): MealTemplateItem[] =>
  shared.filter((t) => t.coachId === null && t.id !== id && samePair(t, pair));

/**
 * What moving a shared template to other calories or another diet type does to clients (T12-2). null when it moves nothing.
 * `beside`, here and below: the other shared templates for its pair. There should be none; while there are, clients see an error.
 */
export function retargetNote(from: MealTemplateItem, to: { calories: number; dietType: string }, beside: MealTemplateItem[] = []): string | null {
  if (from.coachId !== null || samePair(from, { caloriesTarget: to.calories, dietType: to.dietType })) return null;
  const now = beside.length === 0 ? `${seen(from.caloriesTarget, from.dietType)} this template in the app. After this change they see no plan.`
    : `${seen(from.caloriesTarget, from.dietType)} an error in the app now, because there are ${beside.length === 1 ? 'two' : beside.length + 1} shared templates for them. ${beside.length === 1 ? `After this change they see “${beside[0].name}”.` : 'That stays so until only one is left.'}`;
  return `${now} ${seen(to.calories, to.dietType)} ${beside.length === 0 ? 'it' : 'this template'} instead.`;
}

/** What deleting a template does to clients. */
export function deleteNote(t: MealTemplateItem, beside: MealTemplateItem[] = []): string {
  const pair = pairLabel(t.caloriesTarget, t.dietType);
  const what = t.coachId !== null ? 'Clients who already have this plan keep it.'
    : beside.length === 0 ? `${seen(t.caloriesTarget, t.dietType)} this template in the app. Once it is deleted, they see no plan.`
      : beside.length === 1 ? `There is another shared template for ${pair}: “${beside[0].name}”. Clients who rely on them see an error in the app now. Once this one is deleted, they see “${beside[0].name}”.`
        : `There are ${beside.length} other shared templates for ${pair}. Clients who rely on them see an error in the app until only one is left.`;
  return `${what} This can't be undone.`;
}
