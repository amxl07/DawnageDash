import { format } from '@/lib/date-fns';
import { parseLocalDate } from '@/lib/dates';
import { paceText, runDate, runState, RUN_TYPES, timeText, weekFacts, weekNow, weekRange, weeksShown, type PlannedRun, type RunningPlan, type RunState } from '../../../../shared/running-plan';
import type { ShownLog } from './useRunning';

export type RunItem = {
  run: PlannedRun; week: number; date: string; state: RunState; log: ShownLog | null; reply: string | null;
  /** Logged, but the plan has it no longer. */
  gone?: true;
};

/** The runs of a week in the order of their days; logged ones that left the plan stand last. Each log stands once, with its run wherever that is now. */
export function weekItems(plan: RunningPlan, week: number, logs: ShownLog[], replies: Map<string, string>, today: string): RunItem[] {
  const own = logs.filter((log) => log.plan_id === plan.id);
  const inPlan = new Set(plan.weeks.flatMap((each) => each.runs.map((run) => run.id)));
  const item = (run: PlannedRun, log: ShownLog | null): RunItem => ({
    run, week, date: runDate(plan.first_monday, week, run.day), state: runState(plan, week, run, Boolean(log), today), log, reply: (log && replies.get(log.id)) ?? null,
  });
  return [
    ...[...(plan.weeks[week - 1]?.runs ?? [])].sort((a, b) => a.day - b.day).map((run) => item(run, own.find((log) => log.run_id === run.id) ?? null)),
    ...own.filter((log) => log.week_number === week && !inPlan.has(log.run_id)).sort((a, b) => a.planned.day - b.planned.day).map((log) => ({ ...item(log.planned, log), gone: true as const })),
  ];
}

/** The week a plan has reached: today's, or the one it ended in. */
export const weekReached = (plan: RunningPlan, today: string): number => weekNow(plan, plan.status === 'ended' ? plan.ended_on ?? today : today);

/** A run can be logged from the Monday of its week on, also later. In a plan that ended, only the runs of the weeks that had begun. */
export const mayLog = (plan: RunningPlan, week: number, today: string): boolean => week <= weekReached(plan, today);

/** The run planned for today; null once it is logged, also when it only waits to be sent. */
export function todaysRun(plan: RunningPlan | null, logs: ShownLog[], today: string): RunItem | null {
  if (!plan) return null;
  return weekItems(plan, weekNow(plan, today), logs, new Map(), today).find((item) => item.state === 'today') ?? null;
}

/** Of a week that has begun, the run to offer first: today's, or on a day without a run the next one. */
export function runToLog(items: RunItem[], today: string): string | null {
  const todays = items.find((item) => item.date === today && !item.gone);
  const first = todays ? (todays.state === 'today' ? todays : undefined) : items.find((item) => item.state === 'planned' && item.date > today);
  return first?.run.id ?? null;
}

/** Average pace of the Zone 2 runs of one plan per week, oldest first; [] with fewer than two such weeks. */
export function easyPaces(logs: ShownLog[]): { week: number; secondsPerKm: number }[] {
  const weeks = new Map<number, { km: number; seconds: number }>();
  for (const log of logs) {
    if (log.planned.type !== 'Zone 2') continue;
    const sum = weeks.get(log.week_number) ?? { km: 0, seconds: 0 };
    weeks.set(log.week_number, { km: sum.km + log.distance_km, seconds: sum.seconds + log.duration_seconds });
  }
  if (weeks.size < 2) return [];
  return [...weeks].sort(([a], [b]) => a - b).map(([week, { km, seconds }]) => ({ week, secondsPerKm: Math.round(seconds / km) }));
}

const count = (number: number, one: string) => `${number} ${one}${number === 1 ? '' : 's'}`;

/** "3 of 16 runs · 13.5 km" */
export function planTotals(plan: RunningPlan, logs: ShownLog[]): string {
  const { done, planned, km } = weekFacts({ note: null, runs: plan.weeks.flatMap((week) => week.runs) }, logs.filter((log) => log.plan_id === plan.id));
  return `${done} of ${count(planned, 'run')} · ${km} km`;
}

/** Whether a plan is ahead, running or over, in words. */
export function planStands(plan: RunningPlan, logs: ShownLog[], today: string): { kind: 'ahead' | 'running' | 'over'; title: string; detail: string | null } {
  const weeks = plan.weeks.length;
  if (plan.status === 'ended') {
    // Making a new plan ends the old one, also when all its weeks are over: then it is complete.
    const inTime = (plan.ended_on ?? '') <= weekRange(plan.first_monday, weeks).to;
    return { kind: 'over', title: inTime ? 'Your coach ended this plan' : 'Plan complete', detail: planTotals(plan, logs) };
  }
  const week = weekNow(plan, today);
  if (week === 0) return { kind: 'ahead', title: `Starts ${format(parseLocalDate(plan.first_monday), 'EEEE d MMMM')}`, detail: `${count(weeks, 'week')} · ${count(plan.weeks.reduce((sum, each) => sum + each.runs.length, 0), 'run')}` };
  return week > weeks ? { kind: 'over', title: 'Plan complete', detail: planTotals(plan, logs) } : { kind: 'running', title: `Week ${week} of ${weeks}`, detail: null };
}

/** "14–20 Dec", "30 Nov – 6 Dec" */
export function dayRange({ from, to }: { from: string; to: string }): string {
  const [first, last] = [parseLocalDate(from), parseLocalDate(to)];
  return first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear() ? `${format(first, 'd')}–${format(last, 'd MMM')}` : `${format(first, 'd MMM')} – ${format(last, 'd MMM')}`;
}

/** "3 Aug – 27 Sep 2026" */
export function planRange(plan: RunningPlan): string {
  const { to } = weekRange(plan.first_monday, plan.weeks.length);
  return `${dayRange({ from: plan.first_monday, to })} ${to.slice(0, 4)}`;
}

/** "27:10 · 4.1 km · 6:38 /km · Effort 4" */
export function loggedText(log: Pick<ShownLog, 'duration_seconds' | 'distance_km' | 'effort'>): string {
  return [timeText(log.duration_seconds), `${log.distance_km} km`, paceText(log.distance_km, log.duration_seconds), `Effort ${log.effort}`].filter(Boolean).join(' · ');
}

/** One run of a plan with its number in the week (null once it left the plan) and how much of that week is done. */
export function findRun(plan: RunningPlan, id: string, logs: ShownLog[], replies: Map<string, string>, today: string): { item: RunItem; number: number | null; week: { done: number; planned: number } } | null {
  for (let week = 1; week <= weeksShown(plan, logs.filter((log) => log.plan_id === plan.id)).length; week += 1) {
    const items = weekItems(plan, week, logs, replies, today);
    const at = items.findIndex((item) => item.run.id === id);
    if (at >= 0) return { item: items[at], number: items[at].gone ? null : at + 1, week: { done: items.filter((item) => item.log).length, planned: items.length } };
  }
  return null;
}

/** The newest other run of the same type, of any plan. */
export function lastOfType(logs: ShownLog[], run: PlannedRun): ShownLog | null {
  return logs.filter((log) => log.planned.type === run.type && log.run_id !== run.id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))[0] ?? null;
}

/** "Zone 2 run"; a type that is a name of its own stays as the coach wrote it. */
export const runTitle = (type: string): string => (RUN_TYPES.includes(type) && type !== 'Intervals' ? `${type} run` : type);

const FEELS = ['Very easy: it takes almost no effort.', 'Easy: you can talk in full sentences.', 'Moderate: you can talk in short sentences.', 'Hard: you can say only a few words.', 'Max: you can’t talk.'];
/** What an effort from 1 to 10 feels like. */
export const effortFeel = (effort: number): string => FEELS[Math.min(4, Math.max(0, Math.ceil(effort / 2) - 1))];
