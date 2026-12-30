/**
 * A day and its meals in words. The coach reads the same ones on the dashboard (client/src/lib/meals.ts), so a change here belongs there too:
 * scripts/meal-words.test.ts compares the two. Only "Anything else" is called "Extra" there.
 * Pure; relative imports only, so that tsx can compare the two. A number that isn't known is left out, never 0.
 */
import { format } from '../../../lib/date-fns';
import { localDateString, parseLocalDate } from '../../../lib/dates';
import { dayFacts, isTyped, knownNumber, plannedCopy, standingOfMeal, type Amounts, type DayPlan, type EatenFood, type LoggedMealType, type MealLog, type MealStanding, type PlannedMeal } from '../../../../../shared/meal-log';
import { MEAL_PHOTO_DAYS } from '../../../../../shared/meal-photos';
import { itemLine } from '../../../../../shared/nutrition/describe';
import { mealsLogged } from '../day-model';
import type { MealAnswer } from '../useMeals';

const NAMES: Record<LoggedMealType, string> = {
  Breakfast: 'Breakfast', 'Mid Morning Snack': 'Mid-morning snack', Lunch: 'Lunch', 'Evening Snack': 'Evening snack', Dinner: 'Dinner', Extra: 'Anything else',
};
export const mealName = (meal: LoggedMealType): string => NAMES[meal];

/** Only what is on plan has a colour. Nothing says that a meal was wrong. */
const STANDINGS: Record<MealStanding, { label: string; tone: 'success' | 'muted' } | null> = {
  as_planned: { label: 'As planned', tone: 'success' }, close: { label: 'Close to plan', tone: 'success' }, different: { label: 'Different', tone: 'muted' },
  skipped: { label: 'Skipped', tone: 'muted' }, no_numbers: { label: 'No numbers', tone: 'muted' }, extra: null, no_plan: null,
};
/** null when there is nothing to compare the meal with. */
export const standingWords = (log: Parameters<typeof standingOfMeal>[0]) => STANDINGS[standingOfMeal(log)];

export const numberWords = (value: number) => Math.round(value).toLocaleString('en-US');
export const kcalWords = (calories: number | null): string | null => (calories === null ? null : `${numberWords(calories)} kcal`);
/** "347 kcal · 16 g protein", or in the short words, beside those, "539 kcal · 24 g". null when neither is known. */
export function amountsWords({ calories, protein }: Pick<Amounts, 'calories' | 'protein'>, words: 'whole' | 'short' = 'whole'): string | null {
  const grams = protein === null ? (words === 'whole' && calories !== null ? 'protein not known' : null) : `${numberWords(protein)} g${words === 'whole' ? ' protein' : ''}`;
  return [kcalWords(calories), grams].filter(Boolean).join(' · ') || null;
}

/** What the plan says of a meal: the lines of its text, or its foods when it has none. The first line is what the coach called it. */
export function planLines(planned: Pick<PlannedMeal, 'description' | 'items'> | null): string[] {
  const lines = (planned?.description ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  return lines.length ? lines : (planned?.items ?? []).map(itemLine);
}

/** Dots between the foods: some names have commas of their own ("Rice, white, cooked"). */
export const foodsLine = (foods: EatenFood[] | null): string | null => foods?.map((food) => (isTyped(food) ? food.name : food.food_name)).join(' · ') || null;

/** "1,240" and "of 1,626 kcal": the first stands out. `share` is how much of the target that is, at most all of it; null without a target. */
export type AmountWords = { value: string; rest: string; share: number | null };
export type DayWords = {
  /** "3 of 5"; null without a plan. */
  onPlan: { count: string; share: number } | null;
  /** Without a plan: "2 meals logged". */
  logged: string | null;
  /** null when no meal says how many. */
  calories: AmountWords | null; protein: AmountWords | null;
  /** The meals that aren't in these numbers. */
  notes: string[];
};
const meals = (count: number) => `${count} meal${count === 1 ? '' : 's'}`;
const shareOf = (part: number, all: number) => Math.min(1, part / all);

/** The day of these meals, by dayFacts. Until a meal of the plan is logged there is no copy of it yet, so the targets are those of the plan now. */
export function dayWords(logs: MealLog[], plan: DayPlan | null): DayWords {
  const facts = dayFacts(logs);
  const day = facts.logged === 0 && plan?.meals.length ? plannedCopy(plan, plan.meals[0].meal_type)?.day : undefined;
  const { of } = mealsLogged(logs, plan);
  const eaten = logs.filter((log) => log.status !== 'skipped').length;
  const amount = (value: number, target: number | null, unit: string, without: number): AmountWords | null => {
    if (without > 0 && without === eaten) return null;
    return { value: numberWords(value), rest: target === null ? unit : `of ${numberWords(target)} ${unit}`, share: target ? shareOf(value, target) : null };
  };
  const { withoutCalories, withoutProtein } = facts;
  const words = {
    calories: amount(facts.calories, facts.target.calories ?? day?.calories ?? null, 'kcal', withoutCalories),
    protein: amount(facts.protein, facts.target.protein ?? day?.protein ?? null, 'g protein', withoutProtein),
    notes: [
      withoutCalories ? `${meals(withoutCalories)} without numbers` : '',
      // A meal without any number is already said.
      withoutProtein > withoutCalories ? `${meals(withoutProtein)} without protein` : '',
    ].filter(Boolean),
  };
  // Meals that were logged without a plan have nothing to be "on", also when there is a plan by now.
  if (of === null || (facts.meals === null && !day)) return logs.length ? { onPlan: null, logged: `${meals(logs.length)} logged`, ...words } : { onPlan: null, logged: 'No meals logged', calories: null, protein: null, notes: [] };
  return { onPlan: { count: `${facts.onPlan} of ${of}`, share: shareOf(facts.onPlan, of) }, logged: null, ...words };
}

export const dayName = (date: string, today: string): string => (date === today ? 'Today' : format(parseLocalDate(date), 'EEEE'));

/** "Logged 1:20 pm"; "Logged Sun 20 Dec, 8:05 am" when it was another day. By the clock of this phone. */
export function loggedWords({ date, created_at }: Pick<MealLog, 'date' | 'created_at'>): string {
  const at = new Date(created_at);
  return `Logged ${localDateString(at) === date ? '' : `${format(at, 'EEE d MMM')}, `}${format(at, 'h:mm aaa')}`;
}

const firstName = (coach: string | null): string | null => coach?.trim().split(/\s+/)[0] || null;
const likedBy = (coach: string | null) => `${firstName(coach) ?? 'Your coach'} liked this`;

/** All that the coach said about a meal, for its own page. */
export function fromCoach(answer: MealAnswer | null, coach: string | null): { who: string; body: string | null; liked: string | null } {
  const name = firstName(coach);
  return { who: name ? `${name} · Coach` : 'Your coach', body: answer?.body?.trim() || null, liked: answer?.liked ? likedBy(coach) : null };
}

/** What the coach did with a meal, for its card: the first line of their reply, else that they liked it. */
export function coachWords(answer: MealAnswer | null, coach: string | null): { icon: 'heart' | 'chat'; text: string; spoken: string } | null {
  const liked = likedBy(coach);
  const line = answer?.body?.split('\n').map((each) => each.trim()).find(Boolean);
  if (line) return { icon: answer?.liked ? 'heart' : 'chat', text: line, spoken: answer?.liked ? `${liked}, and replied: ${line}` : `${firstName(coach) ?? 'Your coach'} replied: ${line}` };
  return answer?.liked ? { icon: 'heart', text: liked, spoken: liked } : null;
}

const sentence = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(', ');
const planOf = (planned: Pick<PlannedMeal, 'description' | 'items' | 'calories'> | null) => sentence([planLines(planned)[0], kcalWords(knownNumber(planned?.calories))]);

/** A meal of the plan that isn't logged, for a screen reader. */
export const openLabel = (meal: LoggedMealType, plan: DayPlan['meals'][number] | null, next: boolean): string =>
  [mealName(meal), next && 'Next', planOf(plan)].filter(Boolean).map((part) => `${part}.`).join(' ');

/** All that a logged card shows, for a screen reader. `coach`: what they said about it. */
export function loggedLabel(log: MealLog, coach: string | null): string {
  const standing = standingWords(log)?.label;
  const eaten = log.status === 'other' ? sentence([foodsLine(log.items), kcalWords(log.calories)]) : '';
  const planned = planOf(log.planned);
  const parts = log.status === 'as_planned' ? [sentence([standing]) + (planned && `: ${planned}`)] : [standing, eaten && `Eaten: ${eaten}`, planned && `Planned: ${planned}`];
  return [mealName(log.meal_type), ...parts, log.photo && !log.photo_removed_at && 'With a photo', coach].filter(Boolean).map((part) => `${part}${/[.!?]$/.test(String(part)) ? '' : '.'}`).join(' ');
}

/** Where a meal or its photo is, when that isn't simply with the coach. */
export const WAITS = 'Saved on this phone. It will be sent when you’re online.';
/** The browser keeps a photo only as long as its page is open. */
export const PAGE_WAITS = 'Keep this page open until the photo is sent.';
export const REFUSED = 'This meal couldn’t be sent';
export const NOT_SAVED = 'This meal couldn’t be saved on your phone. Try again.';
export const PHOTO_ONLY = 'Your coach sees the photo. This meal won’t have numbers.';
export const PHOTO_NOT_ADDED = 'This photo couldn’t be added. Try another one.';
/** Taken back, and yet it is there. */
export const ANSWERED = 'Your coach has answered this meal, so it stays. You can still change it.';
export const CHANGED_ELSEWHERE = 'This meal was changed on another device, so it stays. You can still take it back.';
export const NOT_TAKEN_BACK = 'This meal couldn’t be taken back. Try again.';
export const COACH_WILL_SEE = 'Your coach will see this meal.';
export const PHOTO_GONE = 'The photo isn’t on this device any more. Take it again, or add what you ate.';
export const PHOTO_UNAVAILABLE = 'Photo unavailable';
export const PHOTO_DELETED = `Photo deleted after ${MEAL_PHOTO_DAYS} days`;
