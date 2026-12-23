/** The words and order of the coach's Clients page. Pure, with relative imports only, so tsx can test it. */
import { differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns';
import { VIEWS, type RosterEntry } from './coach-roster';

export type View = typeof VIEWS[number];
export const VIEW_LABELS: Record<View, string> = {
  all: 'All', attention: 'Needs attention', watch: 'Watch', to_review: 'To review', silent: 'Silent 3+ days', ending: 'Ending soon', new: 'New',
};

/** The view the URL's search asks for; anything that isn't one means all. */
export function parseView(search: string): View {
  const asked = new URLSearchParams(search).get('view');
  return VIEWS.find((view) => view === asked) ?? 'all';
}

export const viewPath = (view: View) => (view === 'all' ? '/coach/clients' : `/coach/clients?view=${view}`);

/** Name or e-mail, case and outer spaces ignored. */
export function searchEntries(entries: RosterEntry[], query: string): RosterEntry[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return entries;
  return entries.filter((e) => e.name.toLowerCase().includes(wanted) || !!e.email?.toLowerCase().includes(wanted));
}

export const SORTS = [
  { id: 'attention', label: 'Attention' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'checkin', label: 'Last check-in' },
  { id: 'ending', label: 'Package end' },
] as const;
export type Sort = typeof SORTS[number]['id'];

/** '' before any date: who never checked in comes first. */
const lastCheckIn = (e: RosterEntry) => e.lastCheckIn ?? '';
/** '~' after any date: a package without an end comes last. */
const end = (e: RosterEntry) => e.pkg.endDate ?? '~';
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const ORDER: Record<Sort, (a: RosterEntry, b: RosterEntry) => number> = {
  attention: (a, b) => b.score - a.score,
  name: () => 0,
  checkin: (a, b) => byText(lastCheckIn(a), lastCheckIn(b)),
  ending: (a, b) => byText(end(a), end(b)),
};

export const sortEntries = (entries: RosterEntry[], sort: Sort): RosterEntry[] =>
  [...entries].sort((a, b) => ORDER[sort](a, b) || a.name.localeCompare(b.name) || byText(a.id, b.id));

export function clientLine(entry: RosterEntry): string {
  return [entry.packageName, entry.hasPlan ? entry.goal : 'No plan yet'].filter(Boolean).join(' · ');
}

/** Monday is 0, as in the week's marks. */
const weekday = (date: Date) => (date.getDay() + 6) % 7;

/** One name for the seven marks: it counts the days since their start and up to today. */
export function weekLabel(entry: RosterEntry, today: Date): string {
  const days = entry.week.days.slice(0, weekday(today) + 1).filter((mark) => mark !== 'before_start');
  if (!days.length) return 'Not started yet this week';
  const done = days.filter((mark) => mark === 'done').length;
  return `Checked in on ${done} of ${days.length} ${days.length === 1 ? 'day' : 'days'} this week`;
}

export function workoutLine(entry: RosterEntry, today: Date): string {
  const monday = format(startOfWeek(today, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  if (entry.joined && entry.joined >= monday) return `Joined ${format(parseISO(entry.joined), 'EEEE')}`;
  const { workouts, workoutTarget } = entry.week;
  if (workoutTarget) return `${workouts}/${workoutTarget} workouts`;
  if (!workouts) return 'No workout plan';
  return `${workouts} ${workouts === 1 ? 'workout' : 'workouts'}`;
}

export function weightText(change: number | null): string {
  if (change === null) return 'Not enough data';
  const sign = change < 0 ? '−' : change > 0 ? '+' : '';
  return `${sign}${Math.abs(change).toFixed(1)} kg`;
}

/** Beyond this, a day and a month alone could be read as the nearer one. */
const YEAR_AFTER_DAYS = 330;

export function packageLine(pkg: RosterEntry['pkg'], today: Date): { text: string; tone: 'plain' | 'ending' | 'ended' | 'none'; progress: number } {
  if (!pkg.endDate) return { text: 'No package dates', tone: 'none', progress: 0 };
  const day = parseISO(pkg.endDate);
  const left = differenceInCalendarDays(day, today);
  const year = Math.abs(left) > YEAR_AFTER_DAYS ? ' yyyy' : '';
  if (pkg.ended) return { text: `Ended ${format(day, `d MMM${year}`)}`, tone: 'ended', progress: 1 };
  if (!pkg.endingSoon) return { text: `Ends ${format(day, `d MMM${year}`)}`, tone: 'plain', progress: pkg.progress };
  const text = left <= 0 ? 'Ends today' : left === 1 ? 'Ends tomorrow' : `Ends ${format(day, 'EEE d MMM')}`;
  return { text, tone: 'ending', progress: pkg.progress };
}
