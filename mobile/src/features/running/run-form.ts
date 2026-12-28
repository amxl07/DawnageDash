import { paceIsOdd, paceText, runDate, weekRange, type Pain, type RunLog, type RunningPlan } from '../../../../shared/running-plan';

/** What was typed and chosen in "Log run". "yes" is pain of which the degree isn't chosen yet. */
export type RunForm = { date: string; km: string; minutes: string; seconds: string; heartRate: string; effort: number | null; pain: Pain | 'yes'; painWhere: string; notes: string };
export type RunProblems = Partial<Record<keyof RunForm, string>>;
type RunValues = Pick<RunLog, 'date' | 'distance_km' | 'duration_seconds' | 'average_heart_rate' | 'effort' | 'pain' | 'pain_where' | 'notes'>;

export const PAIN_WHERE_MAX = 200;
export const NOTES_MAX = 2000;

const whole = (text: string): number | null => (/^\d+$/.test(text.trim()) ? Number(text) : null);
/** "4.2", "4,2" and "4." while it is being typed. */
const kilometres = (text: string): number | null => (/^(\d+[.,]?\d*|[.,]\d+)$/.test(text.trim()) ? Number(text.trim().replace(',', '.')) : null);
/** Empty seconds are 0. */
const secondsOf = (text: string): number | null => (text.trim() === '' ? 0 : whole(text));

export function readRunForm(form: RunForm): { ok: true; values: RunValues; odd: boolean } | { ok: false; problems: RunProblems } {
  const problems: RunProblems = {};
  const km = kilometres(form.km);
  if (km === null || km < 0.1 || km > 100) problems.km = 'Give the distance in kilometres, from 0.1 to 100.';
  else if (Number(km.toFixed(2)) !== km) problems.km = 'Use at most two decimal places.';

  const minutes = whole(form.minutes);
  const seconds = secondsOf(form.seconds);
  const time = (minutes ?? 0) * 60 + (seconds ?? 0);
  if (seconds === null || seconds > 59) problems.seconds = 'Seconds go from 0 to 59.';
  if (minutes === null) problems.minutes = 'Give the time in minutes and seconds.';
  else if (!problems.seconds && (time < 60 || time > 36_000)) problems.minutes = 'The time is from 1 minute to 10 hours.';

  if (form.effort === null) problems.effort = 'Choose how hard it was.';
  if (form.pain === 'yes') problems.pain = 'Say how bad it was.';
  const painWhere = form.pain === 'none' ? '' : form.painWhere.trim();
  if (painWhere.length > PAIN_WHERE_MAX) problems.painWhere = 'Use at most 200 characters.';

  const heartRate = form.heartRate.trim() === '' ? null : whole(form.heartRate) ?? NaN;
  if (heartRate !== null && !(heartRate >= 40 && heartRate <= 230)) problems.heartRate = 'Give a heart rate from 40 to 230, or leave it empty.';
  const notes = form.notes.trim();
  if (notes.length > NOTES_MAX) problems.notes = 'Use at most 2,000 characters.';

  if (km === null || form.effort === null || form.pain === 'yes' || Object.keys(problems).length) return { ok: false, problems };
  return {
    ok: true,
    values: { date: form.date, distance_km: km, duration_seconds: time, average_heart_rate: heartRate, effort: form.effort, pain: form.pain, pain_where: painWhere || null, notes: notes || null },
    odd: paceIsOdd(km, time),
  };
}

/** The pace while distance and time are being typed; null until they make one. */
export function paceOf({ km, minutes, seconds }: Pick<RunForm, 'km' | 'minutes' | 'seconds'>): string | null {
  const [distance, full, rest] = [kilometres(km), whole(minutes), secondsOf(seconds)];
  return distance === null || full === null || rest === null || rest > 59 ? null : paceText(distance, full * 60 + rest);
}

/** The days a run can be logged on: from the Monday of its week to today, newest first. */
export function runDays(plan: Pick<RunningPlan, 'first_monday'>, week: number, today: string): string[] {
  const days: string[] = [];
  for (let day = 1, date = runDate(plan.first_monday, week, day); date <= today; day += 1, date = runDate(plan.first_monday, week, day)) days.unshift(date);
  return days;
}

/** Nothing is filled in but the day: today, or the planned day once its week is over. */
export function emptyForm(plan: Pick<RunningPlan, 'first_monday'>, week: number, day: number, today: string): RunForm {
  const over = today > weekRange(plan.first_monday, week).to;
  return { date: over ? runDate(plan.first_monday, week, day) : today, km: '', minutes: '', seconds: '', heartRate: '', effort: null, pain: 'none', painWhere: '', notes: '' };
}

/** A logged run, to edit. */
export function formOf(log: RunValues): RunForm {
  return {
    date: log.date, km: String(log.distance_km), minutes: String(Math.floor(log.duration_seconds / 60)), seconds: String(log.duration_seconds % 60).padStart(2, '0'),
    heartRate: log.average_heart_rate === null ? '' : String(log.average_heart_rate), effort: log.effort, pain: log.pain, painWhere: log.pain_where ?? '', notes: log.notes ?? '',
  };
}
