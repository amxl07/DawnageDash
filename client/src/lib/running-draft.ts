/** A running plan while a coach writes it: what the fields hold, and the plan they make. Pure; relative imports only, so tsx can test it. */
import { MAX_WEEKS, copyWeek, planProblems, runDate, type PlanProblem, type PlannedRun, type RunWeek, type RunningPlan } from '../../../shared/running-plan';

/** Everything as typed. A half-typed number is never turned into another one. */
export interface RunDraft { id: string; day: number; type: string; amount: string; unit: 'min' | 'km'; intensity: string; effort: string; note: string }
export interface WeekDraft { note: string; runs: RunDraft[] }
/** The runs of the plan that have a log, by id, as the plan has them. */
export type Logged = ReadonlyMap<string, PlannedRun>;

export const blankRun = (day: number, id: string): RunDraft => ({ id, day, type: '', amount: '', unit: 'min', intensity: '', effort: '', note: '' });

/** `count` weeks with one empty run on each of these days. */
export const blankWeeks = (count: number, days: number[], newId: () => string): WeekDraft[] =>
  Array.from({ length: count }, () => ({ note: '', runs: [...days].sort((a, b) => a - b).map((day) => blankRun(day, newId())) }));

export const draftOf = (weeks: RunWeek[]): WeekDraft[] => weeks.map((week) => ({
  note: week.note ?? '',
  runs: week.runs.map((run) => ({
    id: run.id, day: run.day, type: run.type, amount: String(run.minutes ?? run.km ?? ''), unit: run.km == null ? 'min' : 'km',
    intensity: run.intensity ?? '', effort: run.effort == null ? '' : String(run.effort), note: run.note ?? '',
  })),
}));

const text = (typed: string) => typed.trim() || null;
/** null when empty; NaN for what isn't a number, which the plan's rules refuse. */
const number = (typed: string) => (typed.trim() ? Number(typed.trim().replace(',', '.')) : null);

const runOf = (run: RunDraft): PlannedRun => ({
  id: run.id, day: run.day, type: run.type.trim(), minutes: run.unit === 'min' ? number(run.amount) : null, km: run.unit === 'km' ? number(run.amount) : null,
  intensity: text(run.intensity), effort: number(run.effort), note: text(run.note),
});

/** The plan that was typed. A logged run is the plan's own: the database refuses any other. */
export const weeksOf = (weeks: WeekDraft[], logged: Logged): RunWeek[] =>
  weeks.map((week) => ({ note: text(week.note), runs: week.runs.map((run) => logged.get(run.id) ?? runOf(run)) }));

/** As it is saved: each week's runs in the order of their days. */
export const byDay = (weeks: RunWeek[]): RunWeek[] => weeks.map((week) => ({ ...week, runs: [...week.runs].sort((a, b) => a.day - b.day) }));

const inOrder = (weeks: RunWeek[]) => JSON.stringify(weeks.map((week) => [week.note, week.runs.map((run) =>
  [run.id, run.day, run.type, run.minutes ?? null, run.km ?? null, run.intensity, run.effort, run.note])]));
/** Whether the plan already says this. The database gives the fields of a run back in an order of its own. */
export const saysTheSame = (plan: Pick<RunningPlan, 'first_monday' | 'weeks'>, firstMonday: string, weeks: RunWeek[]): boolean =>
  plan.first_monday === firstMonday && inOrder(plan.weeks) === inOrder(weeks);

/** What keeps it from being published. Of two runs on one day it is the one that isn't logged that has to move. */
export const planProblemsOf = (weeks: WeekDraft[], logged: Logged): PlanProblem[] =>
  planProblems(weeksOf(weeks, logged).map((week) => ({ ...week, runs: [...week.runs].sort((a, b) => Number(logged.has(b.id)) - Number(logged.has(a.id))) })));

/** The first weekday without a run; null when each has one. */
export const freeDay = (runs: RunDraft[]): number | null => [1, 2, 3, 4, 5, 6, 7].find((day) => !runs.some((run) => run.day === day)) ?? null;

const written = (run: RunDraft) => [run.type, run.amount, run.intensity, run.effort, run.note].some((typed) => typed.trim());
const same = (a: RunDraft, b: RunDraft) => JSON.stringify(runOf({ ...a, id: '' })) === JSON.stringify(runOf({ ...b, id: '' }));

/** Copying week `from` to the later ones would take away a run that somebody has written, or change it. */
export function copyReplaces(weeks: WeekDraft[], from: number, logged: ReadonlySet<string>): boolean {
  const source = weeks[from - 1].runs;
  return weeks.slice(from).some((week) => week.runs.some((run) => !logged.has(run.id) && written(run) && !source.some((other) => same(run, other))));
}

export const copyToLater = (weeks: WeekDraft[], from: number, logged: ReadonlySet<string>, newId: () => string): WeekDraft[] => copyWeek(weeks, from, logged, newId);

/** "weeks 2 to 8", or "week 8" when only one comes after. */
export const laterWeeks = (from: number, count: number): string => (from + 1 === count ? `week ${count}` : `weeks ${from + 1} to ${count}`);

/** The Monday of a day's week. */
const mondayOf = (day: string) => runDate(day, 1, 1 - ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/** The first Mondays to choose from: this week's and the next eight. */
export const mondays = (today: string): string[] => Array.from({ length: 9 }, (_, i) => runDate(mondayOf(today), i + 1, 1));

/** Next week's Monday, or today when it is one. */
export const startMonday = (today: string): string => (mondayOf(today) === today ? today : mondays(today)[1]);

/** The number of weeks as typed; null when a plan can't have that many. */
export function weekCount(typed: string): number | null {
  const count = number(typed);
  return count !== null && Number.isInteger(count) && count >= 1 && count <= MAX_WEEKS ? count : null;
}
