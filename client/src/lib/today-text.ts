/** The words of the coach's Today page: captions, chips and times. Relative imports only, so tsx can test it. */
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { firstName } from './client-facts';
import { clientPath } from './client-routes';
import { filterView, LOADED_DAYS, type RosterEntry } from './coach-roster';
import { soonDay } from './day-words';
import { runningPath } from './running';

const NAMES_SHOWN = 2;

const ageOf = (iso: string, today: Date) => differenceInCalendarDays(today, parseISO(iso));
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function summaryLine(needs: number, toReview: number): string {
  const parts = [
    needs ? `${count(needs, 'client needs', 'clients need')} you today` : null,
    toReview ? `${count(toReview, 'weekly check-in', 'weekly check-ins')} to review` : null,
  ].filter(Boolean);
  return parts.join(' · ') || 'Nothing is waiting for you today';
}

export interface Chip { tone: 'brand' | 'neutral'; label: string }

export function reviewChip(review: RosterEntry['review'], today: Date): Chip | null {
  if (review.state === 'overdue') {
    return { tone: 'neutral', label: review.latestId === null ? 'No weekly check-in yet' : `Weekly check-in ${review.daysSince} days ago` };
  }
  if (review.state !== 'to_review' || !review.latestAt) return null;
  const age = ageOf(review.latestAt, today);
  const sent = age <= 0 ? 'today' : age === 1 ? 'yesterday' : age <= 6 ? format(parseISO(review.latestAt), 'EEEE') : `${age} days ago`;
  return { tone: 'brand', label: `Weekly check-in to review · sent ${sent}` };
}

export function packageEndsChip(pkg: RosterEntry['pkg'], today: Date): string | null {
  if (!pkg.toRenew || !pkg.endDate) return null;
  const age = ageOf(pkg.endDate, today);
  const day = parseISO(pkg.endDate);
  if (age <= 0) return `Package ends ${soonDay(day, -age)}`;
  return `Package ended ${age === 1 ? 'yesterday' : format(day, 'EEE d MMM')}`;
}

/** "Vikram, Karan + 3 more" */
function names(entries: RosterEntry[]): string {
  const shown = entries.slice(0, NAMES_SHOWN).map((e) => firstName(e.name) ?? e.name).join(', ');
  return entries.length > NAMES_SHOWN ? `${shown} + ${entries.length - NAMES_SHOWN} more` : shown;
}

/** The names in the queue's order. */
export function attentionCaption(entries: RosterEntry[]): string {
  return names(filterView(entries, 'attention').sort((a, b) => b.score - a.score)) || 'Nobody right now';
}

export function reviewCaption(entries: RosterEntry[], today: Date): string {
  const ages = filterView(entries, 'to_review').map((e) => ageOf(e.review.latestAt!, today));
  if (!ages.length) return 'All caught up';
  const oldest = Math.max(...ages);
  return `Oldest sent ${oldest <= 0 ? 'today' : oldest === 1 ? 'yesterday' : `${oldest} days ago`}`;
}

/** The newest daily check-in among the silent: none of them has sent one since. */
export function silentCaption(entries: RosterEntry[], today: Date): string {
  const silent = filterView(entries, 'silent');
  if (!silent.length) return 'Nobody right now';
  const last = silent.reduce<string | null>((max, e) => (e.lastCheckIn && (!max || e.lastCheckIn > max) ? e.lastCheckIn : max), null);
  if (last) return `No daily check-in since ${format(parseISO(last), ageOf(last, today) <= 6 ? 'EEEE' : 'd MMM')}`;
  return silent.some((e) => (e.joinedDaysAgo ?? Infinity) > LOADED_DAYS) ? `No check-in in ${LOADED_DAYS} days` : 'No check-ins yet';
}

export function endingCaption(entries: RosterEntry[]): string {
  const ending = filterView(entries, 'ending');
  if (!ending.length) return 'None coming up';
  return ending.length === 1 ? `${ending[0].name} · ${format(parseISO(ending[0].pkg.endDate!), 'd MMM')}` : names(ending);
}

/** The lines of NotOnToday; an empty list when everyone is current. */
export function notOnToday({ notStarted, finished }: { notStarted: number; finished: number }): { view: 'not_started' | 'finished'; text: string }[] {
  const lines: ReturnType<typeof notOnToday> = [];
  if (notStarted) lines.push({ view: 'not_started', text: `${count(notStarted, "client hasn't", "clients haven't")} started yet` });
  if (finished) lines.push({ view: 'finished', text: `${count(finished, 'client has', 'clients have')} finished` });
  return lines;
}

/** "Today, 7:00 am", a weekday within the last week, else the date. */
export function activityTime(iso: string, now: Date): string {
  const then = parseISO(iso);
  const age = differenceInCalendarDays(now, then);
  if (age > 6) return format(then, 'd MMM');
  const day = age <= 0 ? 'Today' : age === 1 ? 'Yesterday' : format(then, 'EEEE');
  return `${day}, ${format(then, 'h:mm a').toLowerCase()}`;
}

/** The page an alert is about, or null. */
export function activityHref(kind: string | null | undefined, data: { client_id?: unknown; url?: unknown } | null | undefined): string | null {
  // A logged run's own address opens it in its week.
  if (kind === 'run_logged' && typeof data?.url === 'string' && data.url.startsWith('/clients/')) return data.url;
  if (kind === 'run_logged' && typeof data?.client_id === 'string') return runningPath(data.client_id);
  // Logged meals: the address is the day's.
  if (kind === 'meals_logged' && typeof data?.url === 'string' && data.url.startsWith('/clients/')) return data.url;
  if (kind === 'meals_logged' && typeof data?.client_id === 'string') return clientPath(data.client_id, 'nutrition');
  if (typeof data?.client_id === 'string') return clientPath(data.client_id);
  // Only admins hear of a certificate.
  if (kind === 'certificate') return typeof data?.url === 'string' && data.url.startsWith('/admin/coaches/') ? data.url : null;
  if (kind === 'clients_silent') return '/coach/clients?view=silent';
  return kind === 'packages_ending' ? '/coach/clients?view=ending' : null;
}
