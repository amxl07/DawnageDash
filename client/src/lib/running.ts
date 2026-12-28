/** The coach's Running view in words: its addresses, and how its dates, times and pain read. Pure; relative imports only, so tsx can test it. */
import { format, isSameYear, parseISO } from 'date-fns';
import { weekNow, weekRange, type RunLog, type RunWeek, type RunningPlan } from '../../../shared/running-plan';
import { clientPath } from './client-routes';

/** Clients can't see a running plan before their screens are there (Part 2), which turn this on. Until then only `?view=running` leads to it. */
export const RUNNING_LIVE = false;

export const runningPath = (clientId: string, runId?: string): string =>
  `${clientPath(clientId, 'training')}?view=running${runId ? `&run=${runId}` : ''}`;

/** "11–17 Jan", "28 Dec – 3 Jan" */
export function weekDates(firstMonday: string, week: number): string {
  const { from, to } = weekRange(firstMonday, week);
  const [first, last] = [parseISO(from), parseISO(to)];
  return first.getMonth() === last.getMonth() ? `${format(first, 'd')}–${format(last, 'd MMM')}` : `${format(first, 'd MMM')} – ${format(last, 'd MMM')}`;
}

const withYear = (day: Date, year: boolean) => format(day, year ? 'd MMM yyyy' : 'd MMM');

/** "7 Dec – 31 Jan 2027": a year only when it isn't this one, and once when both days share it. */
export function planDates(plan: Pick<RunningPlan, 'first_monday' | 'weeks'>, today: string): string {
  const now = parseISO(today);
  const [first, last] = [parseISO(plan.first_monday), parseISO(weekRange(plan.first_monday, plan.weeks.length).to)];
  return `${withYear(first, !isSameYear(first, now) && !isSameYear(first, last))} – ${withYear(last, !isSameYear(last, now))}`;
}

/** "Week 2 of 8", "Starts Mon 28 Dec", "Plan complete" or "Ended 18 Dec" */
export function planStands(plan: RunningPlan, today: string): string {
  if (plan.status === 'ended') {
    const day = plan.ended_on ? parseISO(plan.ended_on) : null;
    return day ? `Ended ${withYear(day, !isSameYear(day, parseISO(today)))}` : 'Ended';
  }
  const week = weekNow(plan, today);
  if (week === 0) return `Starts ${dayText(plan.first_monday)}`;
  return week > plan.weeks.length ? 'Plan complete' : `Week ${week} of ${plan.weeks.length}`;
}

/** "Tue 15 Dec" */
export const dayText = (day: string): string => format(parseISO(day), 'EEE d MMM');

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
