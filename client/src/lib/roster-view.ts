/** The words and order of the coach's Clients page. Pure, with relative imports only, so tsx can test it. */
import { differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns';
import { soonDay } from './day-words';
import { VIEWS, type RosterEntry } from './coach-roster';

export type View = typeof VIEWS[number];
export const VIEW_LABELS: Record<View, string> = {
  all: 'All', attention: 'Needs attention', watch: 'Watch', to_review: 'To review', silent: 'Silent 3+ days', ending: 'Ending soon', new: 'New',
  not_started: 'Not started', finished: 'Finished',
};

/** The view the URL's search asks for; anything that isn't one means all. */
export function parseView(search: string): View {
  const asked = new URLSearchParams(search).get('view');
  return VIEWS.find((view) => view === asked) ?? 'all';
}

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

/** The sort the URL's search asks for; anything that isn't one means by attention. */
export function parseSort(search: string): Sort {
  const asked = new URLSearchParams(search).get('sort');
  return SORTS.find(({ id }) => id === asked)?.id ?? 'attention';
}

/** The address of the Clients page with this view and order; what is the default is left out. */
export function viewPath(view: View, sort: Sort = 'attention'): string {
  const asked = new URLSearchParams();
  if (view !== 'all') asked.set('view', view);
  if (sort !== 'attention') asked.set('sort', sort);
  // Read as text: iOS 16 has no URLSearchParams.size.
  const query = asked.toString();
  return query ? `/coach/clients?${query}` : '/coach/clients';
}

/** '' before any date: who never checked in comes first. */
const lastCheckIn = (e: RosterEntry) => e.lastCheckIn ?? '';
/** '~' after any date: a package without an end comes last. */
const end = (e: RosterEntry) => e.pkg.endDate ?? '~';
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const current = (e: RosterEntry) => Number(e.stage === 'current');

const ORDER: Record<Sort, (a: RosterEntry, b: RosterEntry) => number> = {
  attention: (a, b) => current(b) - current(a) || b.score - a.score,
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
  if (entry.stage !== 'current') return 'No check-ins expected this week';
  const days = entry.week.days.slice(0, weekday(today) + 1).filter((mark) => mark !== 'before_start');
  if (!days.length) return 'Not started yet this week';
  const done = days.filter((mark) => mark === 'done').length;
  return `Checked in on ${done} of ${days.length} ${days.length === 1 ? 'day' : 'days'} this week`;
}

export function workoutLine(entry: RosterEntry, today: Date): string {
  if (entry.stage !== 'current') return 'Nothing expected';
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
  return { text: `Ends ${soonDay(day, left)}`, tone: 'ending', progress: pkg.progress };
}
