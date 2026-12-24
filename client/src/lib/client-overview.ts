/**
 * What a client's Overview and Weekly feedback tabs say. Pure: `today` is the only clock, every day is a calendar day where the
 * coach is. Relative imports only, so tsx can test it.
 */
import { differenceInCalendarDays, format, parseISO, subDays } from 'date-fns';
import { isWorkoutDay } from './checkin-utils';
import { packageWeek, weightsUpTo, type WeightPoint } from './client-facts';
import { startedOn, workoutPlanOf, type ClientRow } from './coach-roster';
import { calculateAverageNutrition } from './coach-utils';
import { dayNutrients, roundNutrients } from './nutrition/compute';
import type { MealPointer } from './nutrition/plan-io';
import { MEAL_LABELS } from './nutrition/summary';
import type { Meal, MealPlanDraft } from './nutrition/types';
import { WORKOUT_TYPE_LABELS } from './workout-constants';

export const EMPTY = '—';

// ------------------------------------------------------------------------------------------------ daily check-ins

export interface DailyRow {
  date: string;
  created_at?: string | null;
  morning_weight?: number | string | null;
  sleep_hours?: number | string | null;
  energy_level?: number | string | null;
  stress_level?: number | string | null;
  workout_status?: string | null;
  nutrition_score?: number | string | null;
}

/** A number above 0, or null: an empty value never reads 0. */
const positive = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

/** The phone's four words and the values they stand for (mobile checkin-questions.ts). The nearest; a tie takes the lower. */
const WORD_VALUES = [2, 5, 7, 9];
const wordFor = (words: string[]) => (value: unknown): string => {
  const n = positive(value);
  if (n === null) return EMPTY;
  let best = 0;
  WORD_VALUES.forEach((v, i) => { if (Math.abs(v - n) < Math.abs(WORD_VALUES[best] - n)) best = i; });
  return words[best];
};
export const energyWord = wordFor(['Low', 'Steady', 'Good', 'High']);
export const stressWord = wordFor(['Low', 'Manageable', 'Elevated', 'High']);
export const hungerWord = wordFor(['Low', 'Normal', 'Hungry', 'Very hungry']);

const WORKOUT_WORDS: Record<string, string> = {
  done: 'Done', completed: 'Done', cardio: 'Cardio', cardio_day: 'Cardio', rest: 'Rest day', rest_day: 'Rest day', no: 'Not today',
};
export const workoutWord = (status: string | null | undefined): string => (status ? WORKOUT_WORDS[status.toLowerCase()] ?? status : EMPTY);

const unit = (v: unknown, after: string) => { const n = positive(v); return n === null ? EMPTY : `${Number(n.toFixed(1))}${after}`; };

export function checkInValues(row: DailyRow) {
  return {
    weight: unit(row.morning_weight, ' kg'),
    sleep: unit(row.sleep_hours, ' h'),
    energy: energyWord(row.energy_level),
    stress: stressWord(row.stress_level),
    workout: workoutWord(row.workout_status),
    nutrition: unit(row.nutrition_score, ' / 10'),
  };
}

// ------------------------------------------------------------------------------------------------ weekly check-ins

/** A rating typed on the phone ("4") as "4 / 10"; anything else as it was typed. */
export function scoreOutOfTen(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return EMPTY;
  const n = Number(text);
  return n >= 1 && n <= 10 ? `${n} / 10` : text;
}

/** Steps are typed as text: a bare number gets its thousands separator, anything else stays as it is. */
export function stepsText(value: unknown): string | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  return /^\d+$/.test(text) ? Number(text).toLocaleString('en-US') : text;
}

const byTime = (a: string, b: string) => Date.parse(a) - Date.parse(b) || a.localeCompare(b);

/** Newest first. Rows within the same millisecond are told apart by their text, as the database keeps microseconds. */
export const latestFirst = <T extends { created_at: string }>(rows: T[]): T[] => [...rows].sort((a, b) => byTime(b.created_at, a.created_at));
/** Sent no later than `upTo`: what marking up to it covers. */
export const sentBy = (createdAt: string, upTo: string) => byTime(createdAt, upTo) <= 0;

export function weekTitle(weekStart: string | null | undefined, today: Date): string | null {
  if (!weekStart) return null;
  const day = parseISO(weekStart);
  return `Week of ${format(day, day.getFullYear() === today.getFullYear() ? 'd MMMM' : 'd MMMM yyyy')}`;
}

// ------------------------------------------------------------------------------------------------ adherence

export const ADHERENCE_DAYS = 28;

export interface Adherence {
  /** Per week, over the last 4 weeks, or over the weeks since someone started. */
  checkIns: number | null;
  /** Days with strength or cardio, as the Clients page counts them. */
  workouts: number | null;
  /** The plan's days per week; 0 without a plan. */
  target: number;
  nutrition: number | null;
  /** The day they started, when that is less than 4 weeks ago. */
  since: Date | null;
  /** The day they start, when that is still to come: there are no numbers yet. */
  starts?: Date;
}

export function adherence(
  client: Pick<ClientRow, 'created_at' | 'package_start_date' | 'active_workout_plan'>,
  checkIns: DailyRow[],
  today: Date,
): Adherence {
  const age = (date: string) => differenceInCalendarDays(today, parseISO(date));
  const recent = checkIns.filter((c) => age(c.date) >= 0 && age(c.date) < ADHERENCE_DAYS);
  const start = startedOn(client, checkIns);
  const days = start ? differenceInCalendarDays(today, start) : null;
  const target = workoutPlanOf(client.active_workout_plan).target;
  if (days !== null && days < 0) return { checkIns: null, workouts: null, target, nutrition: null, since: null, starts: start! };
  const since = days !== null && days < ADHERENCE_DAYS ? start : null;
  const weeks = since ? Math.max(1, (days! + 1) / 7) : ADHERENCE_DAYS / 7;
  const perWeek = (rows: DailyRow[]) => Math.round((new Set(rows.map((r) => r.date)).size / weeks) * 100) / 100;
  return {
    checkIns: perWeek(recent),
    workouts: perWeek(recent.filter((c) => isWorkoutDay(c.workout_status))),
    target,
    nutrition: calculateAverageNutrition(recent),
    since,
  };
}

// ------------------------------------------------------------------------------------------------ weight

export const CHART_DAYS = 56;

/** The weights of the last 8 weeks: `day` counts from the first of them; whole-kg ticks and up to 4 dates. */
export function weightChart(checkIns: WeightPoint[], today: string) {
  const rows = weightsUpTo(checkIns, today).filter((p) => p.age < CHART_DAYS);
  if (!rows.length) return { points: [], yTicks: [] as number[], xTicks: [] as number[] };
  const oldest = rows[0].age;
  const points = rows.map((p) => ({ date: p.date, kg: p.kg, day: oldest - p.age }));
  const [min, max] = [Math.min(...points.map((p) => p.kg)), Math.max(...points.map((p) => p.kg))];
  let [low, high] = [Math.floor(min), Math.ceil(max)];
  while (high - low < 2) { if (high - max <= min - low) high += 1; else low -= 1; }
  // Steps of 1 kg; only a range too wide to read (a typing mistake among the weights) takes larger ones.
  const step = Math.max(1, Math.ceil((high - low) / 10));
  const bottom = Math.floor(low / step) * step;
  const yTicks = Array.from({ length: Math.ceil((high - bottom) / step) + 1 }, (_, i) => bottom + i * step);
  const last = points[points.length - 1].day;
  const xTicks = Array.from(new Set([0, 1, 2, 3].map((i) => Math.round((last * i) / 3))));
  return { points, yTicks, xTicks };
}

/** The date `day` days after the chart's first point. */
export const chartDate = (firstDate: string, day: number) => subDays(parseISO(firstDate), -day);

// ------------------------------------------------------------------------------------------------ progress

export function waistSummary(rows: { date: string; waist?: number | string | null }[]) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const waists = sorted.flatMap((r) => { const value = positive(r.waist); return value === null ? [] : [{ value, date: r.date }]; });
  const latest = waists[waists.length - 1];
  return {
    lastMeasured: sorted.length ? sorted[sorted.length - 1].date : null,
    waist: latest ? { ...latest, change: waists.length > 1 ? Number((latest.value - waists[0].value).toFixed(1)) : null } : null,
  };
}

/** The first and the latest front photo; one only once. */
export function frontPhotos<T extends { date: string; front_url?: string | null }>(rows: T[]): T[] {
  const fronts = rows.filter((r) => r.front_url).sort((a, b) => a.date.localeCompare(b.date));
  return fronts.length > 1 ? [fronts[0], fronts[fronts.length - 1]] : fronts;
}

/**
 * The week of the package a photo was taken in, by the client header's own count. null without a package, and for a photo from
 * before it started (an earlier package): then only its date is true.
 */
export function photoWeek(date: string, packageStart: string | null | undefined, months: number | null | undefined): number | null {
  return packageStart && date >= packageStart ? packageWeek(packageStart, months, date)?.week ?? null : null;
}

// ------------------------------------------------------------------------------------------------ plans

/** "Intermediate gym · 4 days", in the words of the Plans page. `assessment`: the plan every claimed client gets, not their own. */
export function trainingWords(json: string | null | undefined): { words: string; assessment: boolean } | null {
  let plan: { level?: unknown; workoutType?: unknown; daysPerWeek?: unknown } | null;
  try { plan = JSON.parse(json || 'null'); } catch { return null; }
  if (!plan || typeof plan.workoutType !== 'string' || !plan.workoutType) return null;
  const days = Number(plan.daysPerWeek) > 0 ? ` · ${Number(plan.daysPerWeek)} days` : '';
  if (plan.workoutType === 'ASSESSMENT') return { words: `Assessment plan${days}`, assessment: true };
  const type = (WORKOUT_TYPE_LABELS[plan.workoutType] ?? plan.workoutType).replace(/ Workout$/, '').toLowerCase();
  const level = typeof plan.level === 'string' ? plan.level : '';
  const words = level ? `${level} ${type}` : type.charAt(0).toUpperCase() + type.slice(1);
  return { words: `${words}${days}`, assessment: false };
}

export function updatedWords(iso: string | null | undefined, today: Date): string | null {
  if (!iso) return null;
  const days = differenceInCalendarDays(today, parseISO(iso));
  if (days <= 0) return 'Updated today';
  return days === 1 ? 'Updated yesterday' : `Updated ${days} days ago`;
}

/** users.supplements_data in one line: only what the coach entered. "Creatine 5 g, Morning + 2 more". */
export function supplementsLine(raw: unknown): string {
  let list = raw;
  if (typeof raw === 'string') { try { list = JSON.parse(raw); } catch { return 'None set'; } }
  const named = Array.isArray(list)
    ? list.flatMap((s) => {
      const [name, serving, timing] = [s?.name, s?.serving, s?.timing].map((v) => String(v ?? '').trim());
      return name ? [[[name, serving].filter(Boolean).join(' '), timing].filter(Boolean).join(', ')] : [];
    })
    : [];
  if (!named.length) return 'None set';
  return named.length > 1 ? `${named[0]} + ${named.length - 1} more` : named[0];
}

export interface MealTotal {
  /** The day's total; null while a meal lists no number for it: a partial sum is not the day's total. */
  planned: number | null;
  target: number | null;
  /** Which meals keep the total from being known. */
  missing: string | null;
}

const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0]);

function total(meals: Meal[], key: 'calories' | 'protein', word: string, target: number | null): MealTotal {
  const without = meals.filter((m) => m.legacy && m.legacy[key] === null);
  if (!without.length) return { planned: roundNutrients(dayNutrients(meals))[key], target, missing: null };
  const names = list(without.map((m, i) => (i ? MEAL_LABELS[m.key].toLowerCase() : MEAL_LABELS[m.key])));
  return { planned: null, target, missing: `${names} ${without.length > 1 ? 'list' : 'lists'} no ${word}, so there’s no total.` };
}

/** The published plan's calories and protein against the targets it was published with. */
export function mealTotals(draft: MealPlanDraft, pointer: MealPointer): { kcal: MealTotal; protein: MealTotal } {
  return {
    kcal: total(draft.meals, 'calories', 'calories', pointer.calories),
    protein: total(draft.meals, 'protein', 'protein', pointer.protein),
  };
}
