/**
 * What a client's Training tab says about their logged workouts and plan. Pure: `today` is the only clock. Relative imports only, so tsx can test it.
 * Sets and volume follow the phone's rule (mobile/src/lib/workout-content.ts: countSets, totalVolume) and the database's, so coach and client
 * see the same numbers. A completed warm-up set counts there, so it counts here.
 */
import { addDays, differenceInCalendarDays, format, getYear, isSameMonth, parseISO, startOfWeek } from 'date-fns';
import { SUB_CATEGORY_LABELS, WORKOUT_TYPE_LABELS } from './workout-constants';
import { readWorkoutRecord, type WorkoutRecordSet } from './workout-record';

export type SessionFacts = {
  exercises: number;
  /** Completed sets. */
  sets: number;
  /** Sets written down, completed or not. */
  recorded: number;
  volume: number;
  effort: number | null;
  timedSeconds: number;
  textOnly: boolean;
};

/** The shared number rule: up to 6 digits and 2 decimals, optionally negative. */
const number = (value: string): number | null => {
  const match = /^\s*(-?\d{1,6}(\.\d{1,2})?)\s*$/.exec(value);
  return match ? Number(match[1]) : null;
};
const reps = (value: string): number | null => {
  const n = number(value);
  return n !== null && Number.isInteger(n) && n >= 0 && n <= 10000 ? n : null;
};

export function sessionFacts(content: unknown): SessionFacts {
  const record = readWorkoutRecord(content);
  // The phone reads only these two shapes as sets; anything else is a note to it.
  const counted = record.format === 'v2' || record.format === 'legacy';
  const all = counted ? record.exercises.flatMap((e) => e.sets.map((set) => ({ set, timed: e.tracking === 'duration' }))) : [];
  const isDone = (set: WorkoutRecordSet) => set.completed === true || (record.format !== 'v2' && set.reps.trim() !== '' && set.weight.trim() !== '');
  const done = all.filter(({ set }) => isDone(set));
  let volume = 0;
  let timedSeconds = 0;
  const efforts: number[] = [];
  for (const { set, timed } of done) {
    const [w, r, rpe, seconds] = [number(set.weight), reps(set.reps), number(set.rpe), number(set.duration)];
    if (w !== null && w >= 0 && r !== null) volume += w * r;
    if (rpe !== null && rpe > 0 && rpe <= 10) efforts.push(rpe);
    if (timed && seconds !== null && seconds > 0) timedSeconds += seconds;
  }
  return {
    exercises: record.exercises.length,
    sets: done.length,
    recorded: all.length,
    volume: Math.round(volume),
    effort: efforts.length ? Math.round((efforts.reduce((a, b) => a + b, 0) / efforts.length) * 10) / 10 : null,
    timedSeconds: Math.round(timedSeconds),
    textOnly: !record.exercises.length && Boolean(record.text?.trim()),
  };
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const duration = (seconds: number) => [seconds >= 60 ? `${Math.floor(seconds / 60)} min` : '', seconds % 60 ? `${seconds % 60} s` : ''].filter(Boolean).join(' ');

/** "5 exercises", "15 sets", "4,860 kg", "effort 7". What isn't known is left out, never 0. */
export function factsLine(facts: SessionFacts): string[] {
  if (facts.textOnly) return ['Written note only'];
  if (!facts.exercises) return ['No exercises recorded'];
  return [
    count(facts.exercises, 'exercise'),
    facts.sets ? count(facts.sets, 'set') : facts.recorded ? 'no sets completed' : '',
    facts.volume ? `${facts.volume.toLocaleString('en-US')} kg` : '',
    facts.timedSeconds ? `${duration(facts.timedSeconds)} timed` : '',
    facts.effort !== null ? `effort ${facts.effort}` : '',
  ].filter(Boolean);
}

/** Monday-to-Sunday weeks, newest first, each with its newest day first. `key` is the Monday. */
export function weekGroups<T extends { date: string }>(logs: T[]): { key: string; logs: T[] }[] {
  const weeks = new Map<string, T[]>();
  for (const log of [...logs].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = format(startOfWeek(parseISO(log.date), { weekStartsOn: 1 }), 'yyyy-MM-dd');
    weeks.set(key, [...(weeks.get(key) ?? []), log]);
  }
  return Array.from(weeks, ([key, group]) => ({ key, logs: group }));
}

/** "14–20 Dec · 3 workouts". */
export function weekTitle(monday: string, workouts: number, today: Date): string {
  const start = parseISO(monday);
  const end = addDays(start, 6);
  const year = getYear(end) === getYear(today) && getYear(start) === getYear(end) ? '' : ` ${getYear(end)}`;
  const from = getYear(start) !== getYear(end) ? `${format(start, 'd MMM yyyy')} – ` : isSameMonth(start, end) ? `${format(start, 'd')}–` : `${format(start, 'd MMM')} – `;
  return `${from}${format(end, 'd MMM')}${year} · ${count(workouts, 'workout')}`;
}

/** "Thu 17 Dec", with the year when it isn't this one. */
export const logDay = (date: string, today: Date): string => format(parseISO(date), getYear(parseISO(date)) === getYear(today) ? 'EEE d MMM' : 'EEE d MMM yyyy');

export function logStats(logs: { date: string; content: unknown }[], today: Date) {
  const first = logs.reduce((a, log) => (log.date < a ? log.date : a), logs[0]?.date ?? '');
  const weeks = first ? Math.max(Math.ceil((today.getTime() - parseISO(first).getTime()) / (7 * 24 * 60 * 60 * 1000)), 1) : 1;
  return {
    total: logs.length,
    last7: logs.filter((log) => { const ago = differenceInCalendarDays(today, parseISO(log.date)); return ago >= 0 && ago < 7; }).length,
    perWeek: (logs.length / weeks).toFixed(1),
    exercises: logs.reduce((sum, log) => sum + readWorkoutRecord(log.content).exercises.length, 0),
  };
}

/** "3 × 10–12"; with one of the two missing, the one there is. */
export function setsReps(sets: unknown, target: unknown): string {
  const s = sets === null || sets === undefined || Number.isNaN(sets) ? '' : String(sets).trim();
  const r = target === null || target === undefined ? '' : String(target).trim().replace(/(\d)\s*-\s*(\d)/g, '$1–$2');
  if (s && r) return `${s} × ${r}`;
  if (s) return `${s} ${s === '1' ? 'set' : 'sets'}`;
  return r ? (/[a-z]/i.test(r) ? r : `${r} reps`) : '';
}

export function planName(plan: { level: string; workoutType: string; subCategory?: string | null; daysPerWeek: number }): string {
  return [
    plan.level,
    WORKOUT_TYPE_LABELS[plan.workoutType] ?? plan.workoutType,
    plan.subCategory ? SUB_CATEGORY_LABELS[plan.subCategory] ?? plan.subCategory : '',
    count(plan.daysPerWeek, 'day'),
  ].filter(Boolean).join(' · ');
}
