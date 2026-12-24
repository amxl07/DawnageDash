/**
 * What the Check-ins tab says: its weeks, its four numbers, its chart and its words. A missing value is a gap or "–", never 0.
 * Pure, with relative imports only, so tsx can test it.
 */
import { format, isSameMonth, isSameYear } from 'date-fns';
import type { ProcessedCheckIn, RawDailyCheckIn } from './checkin-utils';
import { weightText } from './roster-view';

export const NONE = '–';

/** A number above 0, or null. */
const positive = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

const average = (values: (number | null)[], places = 1): number | null => {
  const there = values.filter((v): v is number => v !== null);
  return there.length ? Number((there.reduce((sum, v) => sum + v, 0) / there.length).toFixed(places)) : null;
};

/** The phone's words for the stored values (mobile checkin-questions.ts). */
const DIGESTION: Record<string, string> = { none: 'Normal', bloated: 'Bloated', constipated: 'Constipated', diarrhea: 'Unsettled' };
export const digestionWord = (value: string | null | undefined): string => (value ? DIGESTION[value.toLowerCase()] ?? value : NONE);

export interface WorkoutChip { label: string; tone: 'success' | 'brand' | 'neutral' | 'warning' }

export function workoutChip(status: string | null | undefined): WorkoutChip | null {
  const s = (status ?? '').toLowerCase().trim();
  if (!s) return null;
  if (['done', 'completed', 'yes'].includes(s)) return { label: 'Done', tone: 'success' };
  if (['cardio', 'cardio_day'].includes(s)) return { label: 'Cardio', tone: 'brand' };
  if (['rest', 'rest_day'].includes(s)) return { label: 'Rest day', tone: 'neutral' };
  if (['no', 'missed'].includes(s)) return { label: 'Not today', tone: 'warning' };
  return { label: status!, tone: 'neutral' };
}

// ------------------------------------------------------------------------------------------------ weeks

/** "13–19 Dec", "29 Nov – 5 Dec"; with the year when it isn't this one. */
export function weekName(first: Date, last: Date, today: Date): string {
  const thisYear = isSameYear(first, today) && isSameYear(last, today);
  const end = format(last, thisYear ? 'd MMM' : 'd MMM yyyy');
  if (first.getTime() === last.getTime()) return end;
  if (isSameMonth(first, last)) return `${format(first, 'd')}–${end}`;
  return `${format(first, isSameYear(first, last) ? 'd MMM' : 'd MMM yyyy')} – ${end}`;
}

export interface WeekAverages {
  weight: number | null;
  calories: number | null;
  nutritionScore: number | null;
  /** Strength days, out of the days that weren't rest days. */
  workoutsDone: number;
  totalWorkouts: number;
  steps: number | null;
  sleep: number | null;
  stress: number | null;
  energy: number | null;
  hunger: number | null;
  water: number | null;
  performance: number | null;
}

export interface Week { number: number; name: string; days: ProcessedCheckIn[]; averages: WeekAverages }

function averagesOf(days: ProcessedCheckIn[]): WeekAverages {
  const rows = days.flatMap((d) => (d.status === 'done' && d.originalCheckIn ? [d.originalCheckIn] : []));
  const of = (key: keyof RawDailyCheckIn, places = 1) => average(rows.map((c) => positive(c[key])), places);
  let workoutsDone = 0;
  let totalWorkouts = 0;
  for (const c of rows) {
    const status = (c.workout_status || '').toLowerCase().trim();
    if (['done', 'completed', 'yes'].includes(status)) workoutsDone++;
    if (status && status !== 'rest_day' && status !== 'rest') totalWorkouts++;   // nothing entered isn't a day without training
  }
  return {
    weight: of('morning_weight'), calories: of('calorie_intake', 0), nutritionScore: of('nutrition_score'), workoutsDone, totalWorkouts,
    steps: of('daily_steps', 0), sleep: of('sleep_hours'), stress: of('stress_level'), energy: of('energy_level'), hunger: of('hunger_level'),
    water: of('water_liters'), performance: of('workout_performance'),
  };
}

/** Seven days at a time from the first check-in: the newest week first, its days oldest to newest. */
export function groupWeeks(history: ProcessedCheckIn[], today: Date): Week[] {
  const days = [...history].sort((a, b) => a.dayNumber - b.dayNumber);
  const weeks: Week[] = [];
  for (let i = 0; i < days.length; i += 7) {
    const week = days.slice(i, i + 7);
    weeks.push({ number: i / 7 + 1, name: weekName(week[0].date, week[week.length - 1].date, today), days: week, averages: averagesOf(week) });
  }
  return weeks.reverse();
}

// ------------------------------------------------------------------------------------------------ the four numbers

/** `totalDays`: the days from the first check-in to today. The rows may come in any order. */
export function checkInTiles(checkIns: RawDailyCheckIn[], totalDays: number) {
  const newestFirst = [...checkIns].sort((a, b) => b.date.localeCompare(a.date));
  const last7 = newestFirst.slice(0, 7);
  const score = (key: 'nutrition_score' | 'workout_performance') => average(last7.map((c) => positive(c[key])))?.toFixed(1) ?? NONE;

  const weights = newestFirst.flatMap((c) => { const kg = positive(c.morning_weight); return kg === null ? [] : [kg]; });
  let weight = { value: NONE, caption: 'Needs two weights' };
  if (weights.length > 1) {
    const change = Number((weights[0] - weights[weights.length - 1]).toFixed(1));
    weight = { value: change === 0 ? 'No change' : weightText(change), caption: 'Since the first check-in' };
  }

  const tracked = new Set(checkIns.map((c) => c.date.slice(0, 10))).size;
  return {
    nutrition: score('nutrition_score'),
    performance: score('workout_performance'),
    consistency: totalDays > 0 ? `${Math.round((tracked / totalDays) * 100)}%` : NONE,
    days: `${tracked} of ${totalDays} days since the first check-in`,
    recent: last7.length,
    weight,
  };
}

// ------------------------------------------------------------------------------------------------ chart

/** One row per day, oldest first; null where nothing was entered. */
export function chartRows(history: ProcessedCheckIn[]) {
  return [...history].sort((a, b) => a.dayNumber - b.dayNumber).map((day) => {
    const c = day.originalCheckIn;
    return {
      date: day.dateString,
      weight: positive(c?.morning_weight),
      nutrition: positive(c?.nutrition_score),
      performance: positive(c?.workout_performance),
      energy: positive(c?.energy_level),
      stress: positive(c?.stress_level),
      sleep: positive(c?.sleep_hours),
      steps: positive(c?.daily_steps),
      water: positive(c?.water_liters),
    };
  });
}

export type ChartRow = ReturnType<typeof chartRows>[number];
