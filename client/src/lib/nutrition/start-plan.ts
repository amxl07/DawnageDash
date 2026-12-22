// Starting a plan: which templates to offer, and what a client gets from a template or another client's plan. Pure; relative imports only.
import { dayNutrients } from './compute';
import { fromTemplateContent, type MealPointer } from './plan-io';
import { DIET_LABELS, formatKcal, targetNote } from './summary';
import type { ClientDiet, MealPlanDraft, Nutrients, Targets } from './types';

/** A meal_templates row as useMealTemplateList gives it. */
export interface TemplateInput { id: string; name: string; caloriesTarget: number | null; dietType: string; coachId: string | null; content: string }

export interface TemplateChoice {
  id: string;
  name: string;
  /** Shared by everyone; otherwise it is the coach's own. */
  shared: boolean;
  /** null when nothing says it. */
  diet: ClientDiet | null;
  /** null when the template can't be read. */
  plan: MealPlanDraft | null;
  totals: Nutrients | null;
  /** "50 kcal over": its calories against the client's target. null without a target or without a plan. */
  fromTarget: string | null;
}

const asDiet = (v: unknown): ClientDiet | null => (typeof v === 'string' && v in DIET_LABELS ? (v as ClientDiet) : null);

/**
 * A template's plan; null when it can't be read. The row's own calories and diet type win over what the content says: they decide
 * which clients see a shared template.
 */
export function templatePlan(row: Pick<TemplateInput, 'content' | 'caloriesTarget' | 'dietType'>): MealPlanDraft | null {
  try {
    const dietType = asDiet(row.dietType) ?? asDiet((JSON.parse(row.content) as { dietType?: unknown } | null)?.dietType);
    if (!dietType) return null;   // a plan needs a diet, and guessing one would switch the warnings off
    const plan = fromTemplateContent(row.content, { dietType, calories: row.caloriesTarget ?? undefined });
    return { ...plan, dietType, targets: { ...plan.targets, calories: row.caloriesTarget || plan.targets.calories } };
  } catch { return null; }
}

/** The templates in the order to offer them: calories closest to the target first, then those without calories, then the unreadable ones. */
export function templateChoices(rows: TemplateInput[], target: number | null): TemplateChoice[] {
  const rank = (c: TemplateChoice) => (!c.totals ? 2 : c.totals.calories > 0 ? 0 : 1);
  const distance = (c: TemplateChoice) => (c.totals ? Math.abs(c.totals.calories - (target ?? 0)) : 0);
  return rows.map((row): TemplateChoice => {
    const plan = templatePlan(row);
    const totals = plan && dayNutrients(plan.meals);
    return {
      id: row.id, name: row.name, shared: row.coachId === null, diet: plan?.dietType ?? asDiet(row.dietType), plan, totals,
      fromTarget: !totals ? null : totals.calories === 0 ? 'Lists no calories' : target === null ? null : targetNote(totals.calories, target, 'kcal').note,
    };
  }).sort((a, b) => rank(a) - rank(b) || distance(a) - distance(b) || a.name.localeCompare(b.name));
}

/** What this client already has; null for what nobody has chosen for them. */
export interface OwnChoices { targets: Targets | null; diet: ClientDiet | null }

/**
 * A plan for this client from someone else's meals: a template, or another client's plan. The client's own targets and diet type
 * stay when they have any, so the numbers and the warnings are about them; otherwise the source's are taken. Locks don't come
 * along: they belong to the plan they were set on.
 * null when neither side has a calorie target, because such a plan could be neither published nor restored.
 */
export function planFromSource(source: MealPlanDraft, own: OwnChoices): MealPlanDraft | null {
  const t = source.targets;
  const some = (n: number | null) => (n !== null && n > 0 ? n : null);   // old templates list 0 for "not known"
  const targets = own.targets ?? { calories: t.calories, protein: some(t.protein), carbs: some(t.carbs), fats: some(t.fats) };
  if (!(targets.calories > 0)) return null;
  const meals = source.meals.map((m) => ({ ...m, items: m.items.map(({ locked: _locked, ...item }) => item) }));
  return { dietType: own.diet ?? source.dietType, targets, meals };
}

/** "Only the meals are used. Sana's targets and diet type stay as they are."; null when the source brings both. */
export function keptNote({ targets, diet }: OwnChoices, name: string | null): string | null {
  if (!targets && !diet) return null;
  const kept = targets && diet ? 'targets and diet type stay as they are' : targets ? 'targets stay as they are' : 'diet type stays as it is';
  return `${targets && diet ? 'Only the meals are used. ' : ''}${name ? `${name}'s` : "The client's"} ${kept}.`;
}

/**
 * What the client sees in the app while they have targets but no plan of their own. The phone then shows the one shared template
 * with exactly those calories and diet (mobile/src/hooks/usePlans.ts). null without targets, or when the templates couldn't be read.
 */
export function phoneNote(pointer: MealPointer | null, templates: TemplateInput[] | null, name: string | null): string | null {
  if (!pointer || !templates) return null;
  const who = name ?? 'Your client';
  const diet = DIET_LABELS[pointer.dietType];
  const shown = templates.filter((t) => t.coachId === null && t.caloriesTarget === pointer.calories && t.dietType === pointer.dietType);
  return shown.length === 1 && templatePlan(shown[0])
    ? `${who} currently sees the shared ${formatKcal(pointer.calories)} kcal ${diet} template in the app.`
    : `${who} has a target of ${formatKcal(pointer.calories)} kcal, ${diet}, but no plan shows in the app yet.`;
}

/** The targets the client's active plan carries. */
export const pointerTargets = ({ calories, protein, carbs, fats }: MealPointer): Targets => ({ calories, protein, carbs, fats });
