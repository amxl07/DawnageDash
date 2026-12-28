/**
 * The rules of a running plan, for the dashboard and the phone: its weeks and dates, how a run stands, pace, and what a plan needs.
 * Pure. Dates are days as text, "2026-12-28", and are counted in UTC, so neither the hour nor the time zone can matter.
 */
export type Pain = 'none' | 'mild' | 'moderate' | 'severe';
export interface PlannedRun {
  id: string;
  /** 1 Monday … 7 Sunday */
  day: number;
  type: string;
  minutes: number | null;
  km: number | null;
  intensity: string | null;
  effort: number | null;
  note: string | null;
}
export interface RunWeek { note: string | null; runs: PlannedRun[] }
export interface RunningPlan {
  id: string; user_id: string; first_monday: string; weeks: RunWeek[];
  status: 'active' | 'ended'; ended_on: string | null; revision: number; created_at: string; updated_at: string;
}
export interface RunLog {
  id: string; user_id: string; plan_id: string; run_id: string; week_number: number;
  /** The run as the client saw it when they logged it. */
  planned: PlannedRun;
  date: string; distance_km: number; duration_seconds: number; average_heart_rate: number | null;
  effort: number; pain: Pain; pain_where: string | null; notes: string | null; created_at: string; updated_at: string;
}

export const RUN_TYPES = ['Zone 2', 'Easy', 'Long', 'Tempo', 'Intervals', 'Recovery'];
export const MAX_WEEKS = 24;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DAY = 86_400_000;
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** The day of a run; the weeks count from 1. */
export function runDate(firstMonday: string, week: number, day: number): string {
  return addDays(firstMonday, (week - 1) * 7 + day - 1);
}

/** The Monday and the Sunday of a week. */
export function weekRange(firstMonday: string, week: number): { from: string; to: string } {
  return { from: runDate(firstMonday, week, 1), to: runDate(firstMonday, week, 7) };
}

/** 0 before the first week, 1 to the number of weeks, and that number + 1 after the last. */
export function weekNow(plan: Pick<RunningPlan, 'first_monday' | 'weeks'>, today: string): number {
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${plan.first_monday}T00:00:00Z`)) / DAY;
  return Math.min(Math.max(Math.floor(days / 7) + 1, 0), plan.weeks.length + 1);
}

export type RunState = 'done' | 'today' | 'planned' | 'missed' | 'stopped';

/** A run can be done on any day of its week, so it is missed only when the week is over. */
export function runState(plan: RunningPlan, week: number, run: PlannedRun, logged: boolean, today: string): RunState {
  if (logged) return 'done';
  const { to } = weekRange(plan.first_monday, week);
  if (plan.status === 'ended') return (plan.ended_on ?? '') <= to ? 'stopped' : 'missed';
  if (today === runDate(plan.first_monday, week, run.day)) return 'today';
  return today > to ? 'missed' : 'planned';
}

/** "25 min" or "7.5 km" */
export function targetText(run: Pick<PlannedRun, 'minutes' | 'km'>): string {
  if (run.minutes != null) return `${run.minutes} min`;
  return run.km != null ? `${run.km} km` : '';
}

/** Whole seconds for one kilometre; null without a distance or a time. */
const secondsPerKm = (km: number, seconds: number) => (km > 0 && seconds > 0 ? Math.round(seconds / km) : null);

/** "6:45 /km" */
export function paceText(km: number, seconds: number): string | null {
  const pace = secondsPerKm(km, seconds);
  return pace === null ? null : `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')} /km`;
}

/** Outside 3:00 to 12:00 per km: worth asking whether the distance and the time are right. */
export function paceIsOdd(km: number, seconds: number): boolean {
  const pace = secondsPerKm(km, seconds);
  return pace !== null && (pace < 180 || pace > 720);
}

/**
 * A week in numbers, from the week and the logs of that week. A run that left the plan after it was logged still counts: it was
 * planned when it was done.
 */
export function weekFacts(week: RunWeek, logs: RunLog[]): { planned: number; done: number; km: number; averageEffort: number | null; pain: number } {
  const inPlan = new Set(week.runs.map((run) => run.id));
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  return {
    planned: week.runs.length + logs.filter((log) => !inPlan.has(log.run_id)).length,
    done: logs.length,
    // Added up in hundredths, as the database keeps them, so that no fraction gets lost before it is rounded.
    km: Math.round(sum(logs.map((log) => Math.round(Number(log.distance_km) * 100))) / 10) / 10,
    averageEffort: logs.length ? Math.round((sum(logs.map((log) => Number(log.effort))) / logs.length) * 10) / 10 : null,
    pain: logs.filter((log) => log.pain !== 'none').length,
  };
}

/**
 * Copies the runs of week `from` (from 1) to every later week. A later week keeps its note and its logged runs, and gets no copy on a
 * weekday where a logged run stands. A copy that takes the place of a run on the same weekday keeps that run's id, so that a client who
 * logs it offline still logs a run of the plan. Every other copy has a new id.
 */
export function copyWeek<Week extends { runs: { id: string; day: number }[] }>(weeks: Week[], from: number, loggedIds: ReadonlySet<string>, newId: () => string): Week[] {
  const source = weeks[from - 1]?.runs ?? [];
  return weeks.map((week, i) => {
    if (i < from) return week;
    const kept = week.runs.filter((run) => loggedIds.has(run.id));
    const taken = new Set(kept.map((run) => run.day));
    const replaced = week.runs.filter((run) => !loggedIds.has(run.id));
    const copies = source.filter((run) => !taken.has(run.day)).map((run) => {
      const at = replaced.findIndex((old) => old.day === run.day);
      return { ...run, id: at < 0 ? newId() : replaced.splice(at, 1)[0].id };   // each id once, also when two runs stand on one day
    });
    return { ...week, runs: [...kept, ...copies].sort((a, b) => a.day - b.day) };
  });
}

/** "27:00", "1:05:09" */
export function timeText(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** "Moderate · Left shin", in the client's own words; null without pain. */
export function painText(log: Pick<RunLog, 'pain' | 'pain_where'>): string | null {
  if (log.pain === 'none') return null;
  return [`${log.pain[0].toUpperCase()}${log.pain.slice(1)}`, log.pain_where?.trim()].filter(Boolean).join(' · ');
}

/** The weeks of a plan, and those it had when a run was logged in them. A run is never out of sight because its week was taken out. */
export function weeksShown(plan: RunningPlan, logs: RunLog[]): RunWeek[] {
  const last = Math.max(plan.weeks.length, ...logs.filter((log) => log.plan_id === plan.id).map((log) => log.week_number));
  return Array.from({ length: last }, (_, i) => plan.weeks[i] ?? { note: null, runs: [] });
}

export interface PlanProblem {
  /** From 1. */
  week: number;
  /** null: about the week or the whole plan. */
  runId: string | null;
  field: 'day' | 'type' | 'amount' | 'intensity' | 'effort' | 'note' | 'plan';
  message: string;
}

const whole = (value: number, from: number, to: number) => Number.isInteger(value) && value >= from && value <= to;

/** What keeps a plan from being saved, in the order of the page: the rules of running_weeks_ok (migration 22), in words. */
export function planProblems(weeks: RunWeek[]): PlanProblem[] {
  if (!weeks.length) return [{ week: 1, runId: null, field: 'plan', message: 'Add a week' }];
  if (weeks.length > MAX_WEEKS) return [{ week: weeks.length, runId: null, field: 'plan', message: `A plan has at most ${MAX_WEEKS} weeks` }];
  if (!weeks.some((week) => week.runs.length)) return [{ week: 1, runId: null, field: 'plan', message: 'Add at least one run' }];
  return weeks.flatMap((week, i) => {
    const found: PlanProblem[] = [];
    const say = (runId: string | null, field: PlanProblem['field'], message: string) => found.push({ week: i + 1, runId, field, message });
    if ((week.note?.length ?? 0) > 500) say(null, 'note', 'Use at most 500 characters');
    const days = new Set<number>();
    for (const run of week.runs) {
      if (!whole(run.day, 1, 7)) say(run.id, 'day', 'Choose a day');
      else if (days.has(run.day)) say(run.id, 'day', `There is already a run on ${WEEKDAYS[run.day - 1]}`);
      days.add(run.day);
      if (!run.type.trim()) say(run.id, 'type', 'Say what kind of run it is');
      else if (run.type.length > 40) say(run.id, 'type', 'Use at most 40 characters');
      if (run.minutes == null && run.km == null) say(run.id, 'amount', 'Say how long or how far');
      else if (run.minutes != null && run.km != null) say(run.id, 'amount', 'Give minutes or kilometres, not both');
      else if (run.minutes != null && !whole(run.minutes, 1, 600)) say(run.id, 'amount', 'Give whole minutes, from 1 to 600');
      else if (run.km != null && !(run.km >= 0.1 && run.km <= 100)) say(run.id, 'amount', 'Give 0.1 to 100 km');
      if ((run.intensity?.length ?? 0) > 100) say(run.id, 'intensity', 'Use at most 100 characters');
      if (run.effort != null && !whole(run.effort, 1, 10)) say(run.id, 'effort', 'Give a whole number from 1 to 10');
      if ((run.note?.length ?? 0) > 500) say(run.id, 'note', 'Use at most 500 characters');
    }
    return found;
  });
}
