/**
 * "Meals logged" on a client's page, in words: its address, its weeks and days, and how a meal reads beside the plan. Pure; relative
 * imports only, so tsx can test it. A number that isn't known is left out, never 0.
 */
import { addDays, differenceInCalendarDays, format, isSameDay, isSameMonth, isSameYear, parseISO, startOfWeek } from 'date-fns';
import { dayFacts, eatenAmounts, isTyped, knownNumber, standingOfMeal, type Amounts, type LoggedMealType, type MealLog, type MealStanding, type PlannedMeal } from '../../../shared/meal-log';
import { MEAL_PHOTO_DAYS } from '../../../shared/meal-photos';
import { amountLabel, itemLine } from '../../../shared/nutrition/describe';
import { MEAL_KEYS, MEAL_TYPES } from '../../../shared/nutrition/types';
import { validDate } from '../../../shared/progress-photos';
import { clientPath } from './client-routes';
import { formatAmount, formatKcal, MEAL_LABELS } from './nutrition/summary';

export { dayText } from './running';

/** Clients can log their meals. While this is off, only an address with `?day=` shows them to the coach. */
export const MEALS_LIVE = false;

export const mealsPath = (clientId: string, day: string): string => `${clientPath(clientId, 'nutrition')}?day=${day}`;

const isoDay = (day: Date) => format(day, 'yyyy-MM-dd');
export const mondayOf = (day: string): string => isoDay(startOfWeek(parseISO(day), { weekStartsOn: 1 }));
export const weekLater = (monday: string, weeks: number): string => isoDay(addDays(parseISO(monday), 7 * weeks));
export const sundayOf = (monday: string): string => isoDay(addDays(parseISO(monday), 6));

/** "14–20 Dec", "28 Dec – 3 Jan". The year is there when no day of the week is in this one. */
export function weekWords(monday: string, today: string): string {
  const [first, last, now] = [parseISO(monday), parseISO(sundayOf(monday)), parseISO(today)];
  const year = isSameYear(first, now) || isSameYear(last, now) ? '' : ' yyyy';
  if (isSameMonth(first, last)) return `${format(first, 'd')}–${format(last, `d MMM${year}`)}`;
  return `${format(first, isSameYear(first, last) ? 'd MMM' : `d MMM${year}`)} – ${format(last, `d MMM${year}`)}`;
}

/** The days of a week up to today, and any later one that has a meal: it can be tomorrow already where the client is. */
export function daysShown(monday: string, logs: MealLog[], today: string): string[] {
  return Array.from({ length: 7 }, (_, i) => isoDay(addDays(parseISO(monday), i))).filter((day) => day <= today || logs.some((log) => log.date === day));
}

/** The day of `?day=`, when it is one that can have a meal. */
export const askedDay = (day: string | null, today: string): string | null => (day && validDate(day) && day <= isoDay(addDays(parseISO(today), 1)) ? day : null);

const NAMES = new Map<string, string>(MEAL_KEYS.map((key) => [MEAL_TYPES[key], MEAL_LABELS[key]]));
export const mealName = (meal: LoggedMealType): string => NAMES.get(meal) ?? meal;

const CHIPS: Record<MealStanding, { label: string; tone: 'success' | 'neutral' } | null> = {
  as_planned: { label: 'As planned', tone: 'success' }, close: { label: 'Close to plan', tone: 'success' }, different: { label: 'Different', tone: 'neutral' },
  skipped: { label: 'Skipped', tone: 'neutral' }, no_numbers: { label: 'No numbers', tone: 'neutral' }, extra: null, no_plan: null,
};
/** null when there is nothing to compare the meal with. */
export const standingChip = (log: MealLog) => CHIPS[standingOfMeal(log)];

const meals = (count: number) => `${count} meal${count === 1 ? '' : 's'}`;
const grams = (value: number) => String(Math.round(value));

export interface DayWords {
  /** "4 of 5 on plan"; "2 meals logged" without a plan. */
  meals: string;
  /** "1,640 of 1,800 kcal"; null when no meal says how many. */
  calories: string | null; withoutCalories: string | null;
  protein: string | null; withoutProtein: string | null;
}
export function dayWords(logs: MealLog[]): DayWords {
  const facts = dayFacts(logs);
  const eaten = logs.filter((log) => log.status !== 'skipped').length;
  const against = (value: number, target: number | null, show: (n: number) => string) => (target === null ? show(value) : `${show(value)} of ${show(target)}`);
  const unknown = (without: number) => without > 0 && without === eaten;
  return {
    // A plan can become shorter during the day: every meal that was logged was in one.
    meals: facts.meals === null ? `${meals(logs.length)} logged` : `${facts.onPlan} of ${Math.max(facts.meals, facts.logged)} on plan`,
    calories: unknown(facts.withoutCalories) ? null : `${against(facts.calories, facts.target.calories, formatKcal)} kcal`,
    withoutCalories: facts.withoutCalories ? `${meals(facts.withoutCalories)} without numbers` : null,
    protein: unknown(facts.withoutProtein) ? null : `${against(facts.protein, facts.target.protein, grams)} g protein`,
    // A meal without any number is already said beside the calories.
    withoutProtein: facts.withoutProtein > facts.withoutCalories ? `${meals(facts.withoutProtein)} without protein` : null,
  };
}

/** The planned meal as the client saw it. */
export const plannedText = (planned: PlannedMeal): string | null => planned.description?.trim() || planned.items?.map(itemLine).join('\n') || null;

export interface EatenLine { name: string; amount: string | null; calories: string | null; typed: boolean }
export function foodsEaten(log: MealLog): EatenLine[] {
  return (log.items ?? []).map((food) => {
    const { calories } = eatenAmounts([food]);
    return {
      name: isTyped(food) ? food.name : food.food_name, amount: isTyped(food) ? null : amountLabel(food),
      calories: calories === null ? null : `${formatKcal(calories)} kcal`, typed: isTyped(food),
    };
  });
}

/** "520 kcal · 18.3 g protein"; null when neither is known. */
export function totalWords(amounts: Pick<Amounts, 'calories' | 'protein'>): string | null {
  const [calories, protein] = [knownNumber(amounts.calories), knownNumber(amounts.protein)];
  if (calories === null && protein === null) return null;
  return [
    calories === null ? null : `${formatKcal(calories)} kcal`,
    protein === null ? 'protein not known' : `${formatAmount(Math.round(protein * 10) / 10)} g protein`,
  ].filter(Boolean).join(' · ');
}

/** "Logged 1:20 pm"; "Logged Sun 20 Dec, 8:05 am" when it was another day. */
export function loggedWords(log: Pick<MealLog, 'created_at' | 'date'>): string {
  const at = parseISO(log.created_at);
  return `Logged ${isSameDay(at, parseISO(log.date)) ? '' : `${format(at, 'EEE d MMM')}, `}${format(at, 'h:mm aaa')}`;
}

export type PhotoState = 'none' | 'loading' | 'there' | 'unavailable' | 'deleted';
/** `url`: undefined until the photo was asked for, "" when there is no address to be had. */
export function photoOf(log: MealLog, url: string | undefined, today: string): PhotoState {
  if (!log.photo) return 'none';
  if (log.photo_removed_at) return 'deleted';
  if (url === undefined) return 'loading';
  if (url) return 'there';
  // The server deletes the file first and notes it after, so an old one that is gone was deleted too.
  return differenceInCalendarDays(parseISO(today), parseISO(log.date)) > MEAL_PHOTO_DAYS ? 'deleted' : 'unavailable';
}
