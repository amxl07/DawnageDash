/**
 * What the coach's Today page, Clients page and client Overview know about each client. Pure: `today` is the only clock,
 * and every day is a calendar day where the coach is. Relative imports only, so tsx can test it.
 */
import { addDays, differenceInCalendarDays, format, parseISO, startOfDay, startOfWeek } from 'date-fns';
import { factText, initialsOf, packageEnd, weightsUpTo, weightSummary } from './client-facts';
import {
  calculateAttentionScore, calculateAverageNutrition, calculateOverallConsistency, calculateWorkoutActivity, mapLegacyPackage,
} from './coach-utils';
import { parsePointer } from './nutrition/plan-io';
import { programState } from './program-state';

/** Is the coach coaching them now? Only a current client can need something; the others are on the Clients page. */
export type Stage = 'current' | 'not_started' | 'finished';
export type ClientStatus = 'attention' | 'watch' | 'on_track' | 'not_started' | 'finished';
export type ReviewState = 'to_review' | 'reviewed' | 'overdue' | 'none';
export type DayMark = 'done' | 'missed' | 'future' | 'before_start';

/** The columns of the rows that the model reads. */
export interface ClientRow {
  id: string;
  full_name: string | null;
  email: string | null;
  phone_number: string | null;
  avatar_url: string | null;
  created_at: string | null;
  package_type: string | null;
  package_duration: number | null;
  package_start_date: string | null;
  profile_data: Record<string, unknown> | null;
  active_meal_plan: string | null;
  active_workout_plan: string | null;
  /** When this coach took them on, from the coach's history; null when it isn't on it. */
  taken_on: string | null;
}
export interface CheckInRow {
  user_id: string;
  date: string;
  nutrition_score?: number | null;
  morning_weight?: number | string | null;
  workout_status?: string | null;
}
export interface WeeklyRow {
  id: string;
  user_id: string;
  created_at: string;
  joint_pain?: string | null;
  missed_sessions?: string | null;
  recovery_issues?: string | null;
  training_progress?: string | null;
}
export interface DatedRow { user_id: string; date: string }

export interface RosterInput {
  client: ClientRow;
  checkIns: CheckInRow[];
  weekly: WeeklyRow[];
  measurements: DatedRow[];
  photos: DatedRow[];
  /** Runs and logged meals too. The last CURRENT_DAYS are enough. */
  workouts: DatedRow[];
  reviewedIds: Set<string>;
  note: string | null;
  today: Date;
}

export interface RosterEntry {
  id: string;
  name: string;
  /** As they wrote it, or null: `name` falls back to the email. */
  fullName: string | null;
  initials: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  joined: string | null;
  joinedDaysAgo: number | null;
  packageName: 'Elite' | 'Standard' | 'Beginner';
  goal: string | null;
  stage: Stage;
  status: ClientStatus;
  score: number;
  reasons: string[];
  lastCheckIn: string | null;
  daysSinceCheckIn: number | null;
  silent: boolean;
  week: { days: DayMark[]; checkIns: number; workouts: number; workoutTarget: number };
  weight: { points: { date: string; kg: number }[]; change30d: number | null };
  review: { state: ReviewState; daysSince: number | null; latestId: string | null; latestAt: string | null; label: string };
  pkg: { progress: number; startDate: string | null; months: number | null; endDate: string | null; endingSoon: boolean; ended: boolean; toRenew: boolean };
  isNew: boolean;
  hasPlan: boolean;
  note: string | null;
}

const SILENT_DAYS = 3;
/** A package this close to its end is "ending soon": two weeks to agree the next term while this one still runs. */
const ENDING_DAYS = 14;
/** A client stays on Today this long after their package ended: a renewal often comes late, and afterwards it is no longer news. */
const LAPSED_DAYS = 14;
/** Two weeks each way: a package about to start, and a sign of life or a new client, keep someone current. The 14th day counts. */
export const CURRENT_DAYS = 14;
const NEW_DAYS = 14;
const REVIEW_DAYS = 14;
const OVERDUE_AFTER_DAYS = 10;
/** How far back the coach pages load daily check-ins: with none, "never" is only known for someone who joined since. */
export const LOADED_DAYS = 60;
/** The window of calculateCompliance, which is shorter for someone whose first check-in in it is more recent. */
const COMPLIANCE_DAYS = 30;

/** The local day of a date ('2026-12-19') or a timestamp. parseISO reads a bare date as local, not UTC. */
const toDay = (iso: string | null | undefined): Date | null => (iso ? startOfDay(parseISO(iso)) : null);
const isoDay = (d: Date) => format(d, 'yyyy-MM-dd');
const daysSince = (day: Date, today: Date) => differenceInCalendarDays(today, day);
/** The later of two days; either may be missing. */
const later = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : a ?? b);
const oldestDate = (rows: { date: string }[]) => rows.reduce<string | null>((min, r) => (min && min <= r.date ? min : r.date), null);
const newestDate = (rows: { date: string }[]) => rows.reduce<string | null>((max, r) => (max && max >= r.date ? max : r.date), null);

/** The newest weekly check-in. Rows within the same millisecond are told apart by their text. */
function newestWeekly(rows: WeeklyRow[]): WeeklyRow | null {
  return rows.reduce<WeeklyRow | null>((max, row) => {
    if (!max) return row;
    const newer = Date.parse(row.created_at) - Date.parse(max.created_at) || row.created_at.localeCompare(max.created_at);
    return newer > 0 ? row : max;
  }, null);
}

type ScoreInput = Pick<RosterInput, 'checkIns' | 'weekly' | 'measurements' | 'photos' | 'today'> & { joined: string | null };

/** null without a check-in in the last 10 days: "No check-in in n days" already says it. */
function complianceLine(checkIns: CheckInRow[], today: Date): string | null {
  const ages = Array.from(new Set(checkIns.map((c) => c.date)), (date) => daysSince(toDay(date)!, today))
    .filter((age) => age >= 0 && age < COMPLIANCE_DAYS);
  const recent = ages.filter((age) => age < 10).length;
  if (!recent) return null;
  if (recent < 5) return `Checked in on ${recent} of the last 10 days`;
  // From half of the last 10 up, that would read as praise: name the days calculateCompliance measures instead.
  return `Checked in on ${ages.length} of the last ${Math.max(...ages) + 1} days`;
}

/** The score of calculateAttentionScore, with each of its reasons reworded with this client's specifics. */
function attention({ checkIns, weekly, measurements, photos, today, joined }: ScoreInput) {
  // The rows go in untouched, so the score is the one the other pages show. `latest` is the row the score reads.
  const result = calculateAttentionScore(checkIns, weekly, measurements, photos, today);
  const latest = [...weekly].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const given = new Set(result.reasons);
  const age = (iso: string) => daysSince(toDay(iso)!, today);
  const reasons: string[] = [];

  // An answer that scores is one saysNo doesn't take for a denial. It is read as text, whatever the row holds.
  const answered = (reason: string, label: string, text: string | null | undefined) => {
    if (given.has(reason)) reasons.push(`${label}: ${String(text).trim()}`);
  };
  answered('Joint pain reported', 'Joint pain', latest?.joint_pain);
  answered('Missed training sessions', 'Missed sessions', latest?.missed_sessions);
  answered('Recovery issues', 'Recovery', latest?.recovery_issues);
  if (given.has('No check-in in 5+ days')) {
    const last = newestDate(checkIns);
    const joinedDay = toDay(joined);
    if (last) reasons.push(`No check-in in ${age(last)} days`);
    else if (joinedDay && daysSince(joinedDay, today) > LOADED_DAYS) reasons.push(`No check-in in ${LOADED_DAYS} days`);
    else reasons.push('No check-ins yet');
  }
  if (given.has('Low compliance (<50%)')) {
    const line = complianceLine(checkIns, today);
    if (line) reasons.push(line);
  }
  if (given.has('No measurements in 14+ days')) {
    const last = newestDate(measurements);
    reasons.push(last ? `No measurements in ${age(last)} days` : 'No measurements yet');
  }
  if (given.has('No progress photos in 30+ days')) {
    const last = newestDate(photos);
    reasons.push(last ? `No progress photos in ${age(last)} days` : 'No progress photos yet');
  }
  return { score: result.score, level: result.level, reasons };
}

/** The status a score's level shows as. */
const STATUS_OF = { high: 'attention', medium: 'watch', low: 'on_track' } as const;

type StagedClient = Pick<ClientRow, 'created_at' | 'package_start_date' | 'package_duration' | 'taken_on'>;

/**
 * Current is who has a package that runs, starts within 14 days or ended 14 days ago or less; who sent something in the last
 * 14 days, whatever their package says; and who this coach took on in the last 14 days. An early renewal moves the start date
 * ahead while the client still trains, and a renewal often comes after the end. The package before it isn't kept, so whoever
 * checked in during the last LOADED_DAYS counts as renewed, however far ahead the new start is: they are missed if they go quiet.
 */
export function stageOf({ client, checkIns, weekly, workouts, today }: Pick<RosterInput, 'checkIns' | 'weekly' | 'workouts' | 'today'> & { client: StagedClient }): Stage {
  const lately = (iso: string | null, days = CURRENT_DAYS) => { const day = toDay(iso); return !!day && daysSince(day, today) <= days; };
  const checkedIn = (days: number) => checkIns.some((c) => lately(c.date, days)) || weekly.some((w) => lately(w.created_at, days));
  const start = toDay(client.package_start_date);
  const end = packageEnd(client.package_start_date, client.package_duration);
  const inPackage = !!start && !!end && (daysSince(start, today) >= -CURRENT_DAYS || checkedIn(LOADED_DAYS)) && daysSince(end, today) <= LAPSED_DAYS;
  if (inPackage || checkedIn(CURRENT_DAYS) || workouts.some((w) => lately(w.date)) || lately(client.taken_on ?? client.created_at)) return 'current';
  return programState(client, isoDay(today)) === 'completed' ? 'finished' : 'not_started';
}

/** Stage, status, score and reasons together: for the roster and for the client page's header. */
export function standingOf(input: Pick<RosterInput, 'checkIns' | 'weekly' | 'measurements' | 'photos' | 'workouts' | 'today'> & { client: StagedClient }):
  { stage: Stage; status: ClientStatus; score: number; reasons: string[] } {
  const stage = stageOf(input);
  if (stage !== 'current') return { stage, status: stage, score: 0, reasons: [] };
  const { score, level, reasons } = attention({ ...input, joined: input.client.created_at });
  return { stage, status: STATUS_OF[level], score, reasons };
}

/** Nothing is expected of someone who isn't a current client, so no day of theirs is missed. */
const EMPTY_WEEK = { days: Array<DayMark>(7).fill('before_start'), checkIns: 0 };

function weekOf(checkIns: CheckInRow[], start: Date | null, today: Date) {
  const monday = startOfWeek(today, { weekStartsOn: 1 });
  const checked = new Set(checkIns.map((c) => c.date));
  const days = Array.from({ length: 7 }, (_, i): DayMark => {
    const day = addDays(monday, i);
    if (checked.has(isoDay(day))) return 'done';
    if (start && day < start) return 'before_start';
    return day >= startOfDay(today) ? 'future' : 'missed'; // today isn't over yet
  });
  return { days, checkIns: days.filter((d) => d === 'done').length };
}

function weightOf(checkIns: CheckInRow[], today: Date): RosterEntry['weight'] {
  const points = weightsUpTo(checkIns, isoDay(today)).filter((p) => p.age <= 30).map(({ date, kg }) => ({ date, kg }));
  return { points, change30d: weightSummary(checkIns, isoDay(today)).change };
}

/**
 * Where one weekly check-in stands: reviewed, still to review (sent within 14 days), or not reviewed and past that. The one rule
 * for the Clients page, Today and the client's own tabs.
 */
export function checkInReview(createdAt: string, reviewed: boolean, today: Date): 'reviewed' | 'to_review' | 'not_reviewed' {
  if (reviewed) return 'reviewed';
  return daysSince(toDay(createdAt)!, today) <= REVIEW_DAYS ? 'to_review' : 'not_reviewed';
}

/**
 * The day someone started: the later of joined and package start, but no later than their first check-in. Someone who has checked
 * in has started, whatever the package says: a renewal can move its start past this week.
 */
export function startedOn(client: Pick<ClientRow, 'created_at' | 'package_start_date'>, checkIns: { date: string }[]): Date | null {
  const planned = later(toDay(client.created_at), toDay(client.package_start_date));
  const first = toDay(oldestDate(checkIns));
  return planned && first && first < planned ? first : planned;
}

function reviewOf(weekly: WeeklyRow[], reviewedIds: Set<string>, start: Date | null, today: Date, due: boolean): RosterEntry['review'] {
  const latest = newestWeekly(weekly);
  // Without any check-in, the wait is counted from the day they started.
  const from = latest ? toDay(latest.created_at) : start;
  const age = from ? daysSince(from, today) : null;
  const base = { daysSince: latest ? age : null, latestId: latest?.id ?? null, latestAt: latest?.created_at ?? null };
  const overdue = { ...base, daysSince: age, state: 'overdue' as const, label: `Overdue · ${age} days` };

  if (!due) return { ...base, state: 'none', label: 'Not due' };
  if (!latest) return age !== null && age > REVIEW_DAYS ? overdue : { ...base, state: 'none', label: 'None yet' };
  if (checkInReview(latest.created_at, reviewedIds.has(latest.id), today) === 'to_review') return { ...base, state: 'to_review', label: 'To review' };
  if (age! > OVERDUE_AFTER_DAYS) return overdue;
  return { ...base, state: 'reviewed', label: 'Reviewed' };
}

function packageOf(client: ClientRow, today: Date): RosterEntry['pkg'] {
  const start = toDay(client.package_start_date);
  const months = client.package_duration || null;
  const known = { startDate: client.package_start_date, months };
  const end = packageEnd(client.package_start_date, months);
  if (!start || !end) return { ...known, progress: 0, endDate: null, endingSoon: false, ended: false, toRenew: false };
  const left = differenceInCalendarDays(end, today);
  const progress = Math.min(1, Math.max(0, daysSince(start, today) / differenceInCalendarDays(end, start)));
  const toRenew = left >= -LAPSED_DAYS && left <= ENDING_DAYS;
  return { ...known, progress, endDate: isoDay(end), endingSoon: left >= 0 && left <= ENDING_DAYS, ended: left < 0, toRenew };
}

export function workoutPlanOf(json: string | null): { target: number; own: boolean } {
  try {
    const plan = JSON.parse(json ?? 'null');
    const days = Number(plan?.daysPerWeek);
    // Claiming a client gives everyone the assessment plan, so it isn't a plan of their own.
    return { target: days > 0 ? days : 0, own: !!plan?.workoutType && plan.workoutType !== 'ASSESSMENT' };
  } catch {
    return { target: 0, own: false };
  }
}

const PACKAGE_NAMES: Record<string, RosterEntry['packageName']> = { elite: 'Elite', standard: 'Standard', beginner: 'Beginner' };
const packageNameOf = (raw: string | null): RosterEntry['packageName'] => {
  const key = mapLegacyPackage(raw);
  return Object.hasOwn(PACKAGE_NAMES, key) ? PACKAGE_NAMES[key] : 'Standard';
};

export function buildRosterEntry(input: RosterInput): RosterEntry {
  const { client, checkIns, weekly, reviewedIds, note, today } = input;
  const joined = toDay(client.created_at);
  const joinedDaysAgo = joined ? daysSince(joined, today) : null;
  const start = startedOn(client, checkIns);
  const { stage, status, score, reasons } = standingOf(input);
  const current = stage === 'current';
  const lastCheckIn = newestDate(checkIns);
  const daysSinceCheckIn = lastCheckIn ? Math.max(0, daysSince(toDay(lastCheckIn)!, today)) : null;
  // Without any check-in, quiet since joining: a renewal or a later package start doesn't reset it.
  const quietDays = daysSinceCheckIn ?? joinedDaysAgo ?? Infinity;
  const plan = workoutPlanOf(client.active_workout_plan);
  const name = client.full_name?.trim() || client.email || 'Client';

  return {
    id: client.id,
    name,
    fullName: client.full_name?.trim() || null,
    initials: initialsOf(name),
    email: client.email,
    // As text whatever the row holds: one odd value must not take the whole list down.
    phone: client.phone_number == null ? null : String(client.phone_number),
    avatarUrl: client.avatar_url,
    joined: joined ? isoDay(joined) : null,
    joinedDaysAgo,
    packageName: packageNameOf(client.package_type),
    goal: factText(client.profile_data?.goal),
    stage,
    status,
    score,
    reasons,
    lastCheckIn,
    daysSinceCheckIn,
    silent: current && quietDays >= SILENT_DAYS,
    week: {
      ...(current ? weekOf(checkIns, start, today) : EMPTY_WEEK),
      workouts: calculateWorkoutActivity(checkIns, plan.target, today).completed,
      workoutTarget: plan.target,
    },
    weight: weightOf(checkIns, today),
    review: reviewOf(weekly, reviewedIds, start, today, current),
    pkg: packageOf(client, today),
    isNew: joinedDaysAgo !== null && joinedDaysAgo <= NEW_DAYS,
    hasPlan: plan.own || parsePointer(client.active_meal_plan) !== null,
    note,
  };
}

export function lastCheckInLabel(entry: RosterEntry): string {
  const days = entry.daysSinceCheckIn;
  if (days === null) return (entry.joinedDaysAgo ?? 0) <= LOADED_DAYS ? 'Never' : `None in ${LOADED_DAYS} days`;
  if (days === 0) return 'Today';
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

export const VIEWS = ['all', 'attention', 'watch', 'to_review', 'silent', 'ending', 'new', 'not_started', 'finished'] as const;

const IN_VIEW: Record<typeof VIEWS[number], (e: RosterEntry) => boolean> = {
  all: () => true,
  attention: (e) => e.status === 'attention',
  watch: (e) => e.status === 'watch',
  to_review: (e) => e.review.state === 'to_review',
  silent: (e) => e.silent,
  ending: (e) => e.pkg.endingSoon,
  new: (e) => e.isNew,
  not_started: (e) => e.stage === 'not_started',
  finished: (e) => e.stage === 'finished',
};

export function filterView(entries: RosterEntry[], view: typeof VIEWS[number]): RosterEntry[] {
  return entries.filter(IN_VIEW[view]);
}

export function rosterCounts(entries: RosterEntry[]) {
  const count = (view: typeof VIEWS[number]) => filterView(entries, view).length;
  return {
    all: count('all'), attention: count('attention'), watch: count('watch'), toReview: count('to_review'),
    silent: count('silent'), ending: count('ending'), isNew: count('new'),
    current: entries.filter((e) => e.stage === 'current').length, notStarted: count('not_started'), finished: count('finished'),
  };
}

export function needsYou(entries: RosterEntry[]): RosterEntry[] {
  return entries
    .filter((e) => e.status === 'attention' || e.status === 'watch' || e.review.state === 'to_review' || e.pkg.toRenew)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export function primaryAction(entry: RosterEntry):
  { kind: 'review' | 'renew' | 'open'; label: 'Review check-in' | 'Renew package' | 'Open client' } {
  if (entry.review.state === 'to_review') return { kind: 'review', label: 'Review check-in' };
  if (entry.pkg.toRenew) return { kind: 'renew', label: 'Renew package' };
  return { kind: 'open', label: 'Open client' };
}

export function greeting(now: Date, firstName: string): string {
  const hour = now.getHours();
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return `Good ${part}, ${firstName}`;
}

/** The Today page's "This week", over the clients it is given: the current ones. null where there is nothing to average. */
export function rosterWeek(inputs: RosterInput[]): {
  clients: number; checkedInToday: number; workouts: number; workoutTarget: number;
  nutrition: number | null; consistency: number | null;
} {
  const weeks = inputs.map((i) => {
    const target = workoutPlanOf(i.client.active_workout_plan).target;
    return { workouts: calculateWorkoutActivity(i.checkIns, target, i.today).completed, target };
  });
  const lastSevenDays = inputs.flatMap((i) => i.checkIns.filter((c) => {
    const age = daysSince(toDay(c.date)!, i.today);
    return age >= 0 && age < 7;
  }));
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  // Workouts against planned ones are only a comparison over the same clients; with no plans at all, just the total.
  const planned = weeks.filter((w) => w.target > 0);
  return {
    clients: inputs.length,
    checkedInToday: inputs.filter((i) => i.checkIns.some((c) => c.date === isoDay(i.today))).length,
    workouts: sum((planned.length ? planned : weeks).map((w) => w.workouts)),
    workoutTarget: sum(planned.map((w) => w.target)),
    nutrition: calculateAverageNutrition(lastSevenDays),
    consistency: inputs.length
      ? Math.round(sum(inputs.map((i) => calculateOverallConsistency(i.checkIns, i.today))) / inputs.length)
      : null,
  };
}
