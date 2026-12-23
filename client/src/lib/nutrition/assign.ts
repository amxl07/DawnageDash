// Giving one plan to other clients: what they get, and what the coach has to know first. Pure; relative imports only.
import { dayNutrients } from './compute';
import { allergenCheck, isPlainNo } from './allergens';
import { dietWarning, inWords, partFoods, type Named } from './guards';
import { splitLegacyDescription, suggestFood } from './legacy';
import { planFromSource } from './start-plan';
import { DIET_LABELS, MEAL_LABELS } from './summary';
import { pairLabel } from './template-library';
import type { ClientDiet, Food, Meal, MealPlanDraft } from './types';

/** What each client gets: the meals, the targets and the diet type (T12-7), without locks. null when the plan has no calorie target. */
export const planForOthers = (source: MealPlanDraft): MealPlanDraft | null => planFromSource(source, { targets: null, diet: null });

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const isEmpty = (m: Meal) => (m.legacy ? !m.legacy.description.trim() : m.items.length === 0);

/** What is missing in the plan itself. Allowed, but nobody looks at each client's plan afterwards. */
export function planNotes(plan: MealPlanDraft): string[] {
  const empty = plan.meals.filter(isEmpty).map((m, i) => (i === 0 ? MEAL_LABELS[m.key] : MEAL_LABELS[m.key].toLowerCase()));
  if (empty.length === plan.meals.length) return ['This plan has no foods at all.'];
  return [
    ...(dayNutrients(plan.meals).calories > 0 ? [] : ['This plan lists no calories.']),
    ...(empty.length > 0 ? [`${list(empty)} ${empty.length === 1 ? 'has' : 'have'} no foods.`] : []),
  ];
}

/** A client as they are now. */
export interface ClientNow {
  id: string;
  name: string;
  /** The plan of their own that shows in the app. */
  plan: { calories: number; diet: string; publishedAt: string | null } | null;
  /** Their targets, with or without a plan. */
  target: { calories: number; diet: ClientDiet } | null;
  allergies: string | null;
  allergiesUnknown: boolean;
  /** The coach has unpublished changes to this client's plan on this device. */
  hasDraft: boolean;
}

export interface ClientCheck {
  id: string;
  name: string;
  /** The plan they lose; null when they have none of their own. */
  replaces: { pair: string; publishedAt: string | null } | null;
  hasDraft: boolean;
  /** "Allergic to peanuts: Peanut butter", "Vegetarian now, this plan is Eggetarian: Whole egg". */
  warnings: string[];
  /** What they wrote about allergies, and whether a food here goes against it. null when they said no, or it couldn't be read. */
  allergies: { answer: string; matched: boolean } | 'none on file' | null;
  /** To check first; nothing known about their allergies; or nothing to check: they said they have none (T12-12, T12-14). */
  group: 'check' | 'no answer' | 'clear';
  /** Nothing says which diet type they are, so the foods are checked against the plan's label. */
  noDiet: boolean;
}

/** Every food of the plan, as the coach reads it, with what there is to check about it. */
function planFoods(plan: MealPlanDraft, foods: Food[]): { label: string; checked: Named[] }[] {
  const byId = new Map(foods.map((f) => [f.id, f]));
  return plan.meals.flatMap((m) => (m.legacy
    ? splitLegacyDescription(m.legacy.description).map((part) => ({ label: part.text, checked: partFoods(part, suggestFood(part, foods)) }))
    : m.items.map((i) => ({ label: i.food_name, checked: [byId.get(i.food_id) ?? inWords(i.food_name)] }))));
}

const FEW = 4;
const named = (labels: string[]) => {
  const all = Array.from(new Set(labels));
  return all.length > FEW ? `${all.slice(0, FEW).join(', ')} and ${all.length - FEW} more` : all.join(', ');
};

const offDiet = (foods: ReturnType<typeof planFoods>, diet: ClientDiet) => foods.filter((f) => f.checked.some((c) => dietWarning(c, diet))).map((f) => f.label);

/** "Labelled Vegetarian, but has Chicken breast.": the foods that break the plan's own label. null when none does. */
export function labelNote(plan: MealPlanDraft, foods: Food[]): string | null {
  const off = Array.from(new Set(offDiet(planFoods(plan, foods), plan.dietType)));
  return off.length === 0 ? null : `Labelled ${DIET_LABELS[plan.dietType]}, but has ${list(off.length > FEW ? [...off.slice(0, FEW), `${off.length - FEW} more`] : off)}.`;
}

/**
 * Said where a plan is shared with other coaches. A coach's own food is only in that coach's list: its numbers are in the plan, but
 * its diet type and other names are not. null when there is none, or the list isn't there to tell.
 */
export function ownFoodsNote(plan: MealPlanDraft, foods: Food[]): string | null {
  const own = new Set(foods.filter((f) => f.coach_id !== null).map((f) => f.id));
  const names = Array.from(new Set(plan.meals.flatMap((m) => m.items).filter((i) => own.has(i.food_id)).map((i) => i.food_name)));
  if (names.length === 0) return null;
  const [are, their, them] = names.length === 1 ? ["is a coach's own food", 'its name', 'it'] : ["are a coach's own foods", 'their names', 'them'];
  return `${list(names.length > FEW ? [...names.slice(0, FEW), `${names.length - FEW} more`] : names)} ${are}. Other coaches' diet and allergy checks see only ${their}, so they can miss what is in ${them}.`;
}

/** What the plan does to each client. Those with a warning come first, then the other groups in order; each by name. */
export function checkClients(plan: MealPlanDraft, clients: ClientNow[], foods: Food[]): ClientCheck[] {
  const all = planFoods(plan, foods);
  const check = ({ target, allergies, allergiesUnknown }: ClientNow): Pick<ClientCheck, 'warnings' | 'allergies' | 'group' | 'noDiet'> => {
    const against = allergenCheck(allergies);
    const found = new Map<string, string[]>();
    for (const { label, checked } of all) for (const allergen of checked.flatMap(against)) found.set(allergen, [...(found.get(allergen) ?? []), label]);
    const warnings = Array.from(found.entries()).map(([allergen, labels]) => `Allergic to ${allergen}: ${named(labels)}`);
    if (allergiesUnknown) warnings.push(allergies ? "The assessment couldn't be read, so only the allergies in the profile are checked" : "Allergies couldn't be read, so they aren't checked");
    // The label says what the plan is called, not what is in it, so the foods are checked either way (T12-15).
    const diet = target?.diet ?? plan.dietType;
    const off = offDiet(all, diet);
    if (diet !== plan.dietType) warnings.push(`${DIET_LABELS[diet]} now, this plan is ${DIET_LABELS[plan.dietType]}${off.length > 0 ? `: ${named(off)}` : ''}`);
    else if (off.length > 0) warnings.push(`Not ${DIET_LABELS[diet].toLowerCase()}: ${named(off)}`);
    const wrote = !allergies ? (allergiesUnknown ? null : 'none on file') : isPlainNo(allergies) ? null : { answer: allergies.replace(/\s+/g, ' '), matched: found.size > 0 };
    return { warnings, noDiet: target === null, allergies: wrote, group: warnings.length > 0 || (wrote && wrote !== 'none on file') ? 'check' : wrote ? 'no answer' : 'clear' };
  };
  const place = (c: ClientCheck) => (c.warnings.length > 0 ? 0 : ['check', 'no answer', 'clear'].indexOf(c.group) + 1);
  return clients.map((c): ClientCheck => ({
    id: c.id, name: c.name, hasDraft: c.hasDraft, ...check(c),
    replaces: c.plan && { pair: pairLabel(c.plan.calories, c.plan.diet), publishedAt: c.plan.publishedAt },
  })).sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name));
}
