import assert from 'node:assert/strict';
import { test } from 'node:test';

// Before any Date is made. The fixtures' rows are stamped mid-afternoon, so their dates hold in other zones too.
process.env.TZ = 'Asia/Kolkata';

const {
  activityHref, activityTime, attentionCaption, endingCaption, notOnToday, packageEndsChip, reviewCaption, reviewChip, silentCaption, summaryLine,
} = await import('../client/src/lib/today-text');
const { buildRosterEntry } = await import('../client/src/lib/coach-roster');
const { rosterInputs } = await import('./fixtures/roster');
type Entry = import('../client/src/lib/coach-roster').RosterEntry;

/** Saturday 19 December 2026, 10:15, on the reader's clock. */
const TODAY = new Date(2026, 11, 19, 10, 15);
const design = () => rosterInputs(TODAY).map(buildRosterEntry);
/** A time of day, n days before TODAY, as a row has it. */
const at = (n: number, hour = 15, minute = 0) => new Date(2026, 11, 19 - n, hour, minute).toISOString();
const iso = (n: number) => { const d = new Date(2026, 11, 19 - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** One of the design's clients with some of it changed: only what a caption reads matters. */
function client(name: string, over: { status?: Entry['status']; lastCheckIn?: string | null; days?: number | null; joinedDaysAgo?: number; silent?: boolean; review?: Partial<Entry['review']>; pkg?: Partial<Entry['pkg']> } = {}): Entry {
  const base = design()[0];
  return {
    ...base, id: name, name, status: over.status ?? 'on_track', silent: over.silent ?? false,
    lastCheckIn: over.lastCheckIn ?? null, daysSinceCheckIn: over.days ?? null, joinedDaysAgo: over.joinedDaysAgo ?? 30,
    review: { state: 'none', daysSince: null, latestId: null, latestAt: null, label: '', ...over.review },
    pkg: { progress: 0, startDate: null, months: null, endDate: null, endingSoon: false, ended: false, toRenew: false, ...over.pkg },
  };
}

test('the line under the greeting has singulars and leaves out what is 0', () => {
  assert.equal(summaryLine(6, 4), '6 clients need you today · 4 weekly check-ins to review');
  assert.equal(summaryLine(1, 1), '1 client needs you today · 1 weekly check-in to review');
  assert.equal(summaryLine(2, 0), '2 clients need you today');
  assert.equal(summaryLine(0, 1), '1 weekly check-in to review');
  assert.equal(summaryLine(0, 0), 'Nothing is waiting for you today');
});

test('a check-in to review says when it was sent: today, yesterday, the weekday, then days', () => {
  const chip = (n: number) => reviewChip({ state: 'to_review', daysSince: n, latestId: 'w', latestAt: at(n), label: '' }, TODAY);
  assert.deepEqual(chip(0), { tone: 'brand', label: 'Weekly check-in to review · sent today' });
  assert.equal(chip(1)!.label, 'Weekly check-in to review · sent yesterday');
  assert.equal(chip(2)!.label, 'Weekly check-in to review · sent Thursday');
  assert.equal(chip(6)!.label, 'Weekly check-in to review · sent Sunday');
  assert.equal(chip(7)!.label, 'Weekly check-in to review · sent 7 days ago');
  assert.equal(chip(8)!.label, 'Weekly check-in to review · sent 8 days ago');
});

test('the day it was sent is the day where the coach is', () => {
  // 23:30 on Thursday in Kolkata is 18:00 UTC; 00:30 on Friday is still Thursday in UTC.
  const chip = (latestAt: string) => reviewChip({ state: 'to_review', daysSince: 1, latestId: 'w', latestAt, label: '' }, TODAY)!.label;
  assert.equal(chip('2026-12-17T19:00:00.123456+00:00'), 'Weekly check-in to review · sent yesterday');
  assert.equal(chip('2026-12-17T18:00:00+00:00'), 'Weekly check-in to review · sent Thursday');
});

test('an overdue one says how long ago, or that there never was one; the rest have no chip', () => {
  assert.deepEqual(reviewChip({ state: 'overdue', daysSince: 12, latestId: 'w', latestAt: at(12), label: '' }, TODAY), { tone: 'neutral', label: 'Weekly check-in 12 days ago' });
  assert.deepEqual(reviewChip({ state: 'overdue', daysSince: 20, latestId: null, latestAt: null, label: '' }, TODAY), { tone: 'neutral', label: 'No weekly check-in yet' });
  assert.equal(reviewChip({ state: 'reviewed', daysSince: 3, latestId: 'w', latestAt: at(3), label: '' }, TODAY), null);
  assert.equal(reviewChip({ state: 'none', daysSince: null, latestId: null, latestAt: null, label: '' }, TODAY), null);
});

test('a package that ends soon says which day', () => {
  const chip = (n: number, toRenew = true) => packageEndsChip({ progress: 1, startDate: '2026-01-01', months: 3, endDate: iso(-n), endingSoon: toRenew, ended: false, toRenew }, TODAY);
  assert.equal(chip(0), 'Package ends today');
  assert.equal(chip(1), 'Package ends tomorrow');
  assert.equal(chip(5), 'Package ends Thu 24 Dec');
  assert.equal(chip(14), 'Package ends Sat 2 Jan');
  assert.equal(chip(30, false), null);
});

for (const zone of ['Asia/Kolkata', 'America/New_York']) {
  test(`a lapsed package says which day it ended, for 14 days (${zone})`, () => {
    const before = process.env.TZ;
    process.env.TZ = zone;
    try {
      // Through the roster, so that the day the chip stops is the day the card does.
      const chip = (endDay: number) => {
        const [input] = rosterInputs(TODAY);
        const client = { ...input.client, package_start_date: `2026-11-${String(endDay).padStart(2, '0')}`, package_duration: 1 };
        return packageEndsChip(buildRosterEntry({ ...input, client, today: new Date(2026, 11, 19, 0, 30) }).pkg, new Date(2026, 11, 19, 0, 30));
      };
      assert.equal(chip(19), 'Package ends today');
      assert.equal(chip(18), 'Package ended yesterday');
      assert.equal(chip(14), 'Package ended Mon 14 Dec');
      assert.equal(chip(5), 'Package ended Sat 5 Dec');
      assert.equal(chip(4), null);
    } finally {
      if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
    }
  });
}

test('the design’s four captions', () => {
  const all = design();
  assert.equal(attentionCaption(all), 'Vikram, Karan');
  assert.equal(reviewCaption(all, TODAY), 'Oldest sent 8 days ago');
  assert.equal(silentCaption(all, TODAY), 'No daily check-in since Wednesday');
  assert.equal(endingCaption(all), 'Neha Kapoor · 24 Dec');
});

test('a tile that is 0 has a calm caption', () => {
  assert.equal(attentionCaption([]), 'Nobody right now');
  assert.equal(reviewCaption([], TODAY), 'All caught up');
  assert.equal(silentCaption([], TODAY), 'Nobody right now');
  assert.equal(endingCaption([]), 'None coming up');
});

test('two names, then how many more', () => {
  const five = ['Vikram Shah', 'Karan Malhotra', 'Rahul Iyer', 'Sana Qureshi', 'Asha Rao'].map((name) => client(name, { status: 'attention', pkg: { endingSoon: true, endDate: '2026-12-24' } }));
  assert.equal(attentionCaption(five), 'Vikram, Karan + 3 more');
  assert.equal(attentionCaption(five.slice(0, 2)), 'Vikram, Karan');
  assert.equal(endingCaption(five.slice(0, 2)), 'Vikram, Karan');
  assert.equal(endingCaption(five.slice(0, 3)), 'Vikram, Karan + 1 more');
});

test('the oldest check-in to review: today and yesterday in words', () => {
  const waiting = (n: number) => client('A', { review: { state: 'to_review', daysSince: n, latestAt: at(n), latestId: 'w' } });
  assert.equal(reviewCaption([waiting(0)], TODAY), 'Oldest sent today');
  assert.equal(reviewCaption([waiting(0), waiting(1)], TODAY), 'Oldest sent yesterday');
  assert.equal(reviewCaption([waiting(1), waiting(2)], TODAY), 'Oldest sent 2 days ago');
});

test('silent: the last day anyone of them checked in', () => {
  const quiet = (n: number | null, joinedDaysAgo = 30) => client(`Q${n}`, { silent: true, lastCheckIn: n === null ? null : iso(n), days: n, joinedDaysAgo });
  assert.equal(silentCaption([quiet(9), quiet(6)], TODAY), 'No daily check-in since Sunday');
  assert.equal(silentCaption([quiet(7)], TODAY), 'No daily check-in since 12 Dec');
  assert.equal(silentCaption([quiet(null), quiet(4)], TODAY), 'No daily check-in since Tuesday');
  assert.equal(silentCaption([quiet(null)], TODAY), 'No check-ins yet');
  // Only 60 days of check-ins are read: someone who joined before that may have checked in before it.
  assert.equal(silentCaption([quiet(null), quiet(null, 90)], TODAY), 'No check-in in 60 days');
});

test('when an alert arrived', () => {
  assert.equal(activityTime(at(0, 7), TODAY), 'Today, 7:00 am');
  assert.equal(activityTime(at(0, 0, 0), TODAY), 'Today, 12:00 am');
  assert.equal(activityTime(at(1, 18, 10), TODAY), 'Yesterday, 6:10 pm');
  assert.equal(activityTime(at(2, 18, 10), TODAY), 'Thursday, 6:10 pm');
  assert.equal(activityTime(at(6, 9, 5), TODAY), 'Sunday, 9:05 am');
  assert.equal(activityTime(at(7), TODAY), '12 Dec');
});

test('where an alert leads', () => {
  assert.equal(activityHref('weekly_check_in', { client_id: 'abc', url: '/coach/clients' }), '/clients/abc/overview');
  assert.equal(activityHref('clients_silent', { client_ids: ['a'], url: '/coach/clients' }), '/coach/clients?view=silent');
  assert.equal(activityHref('packages_ending', { client_ids: ['a'] }), '/coach/clients?view=ending');
  assert.equal(activityHref('run_logged', { client_id: 'abc', run_id: 'r1', url: '/clients/abc/training?view=running&run=r1' }), '/clients/abc/training?view=running&run=r1');
  assert.equal(activityHref('run_logged', { client_id: 'abc' }), '/clients/abc/training?view=running');
  assert.equal(activityHref('run_logged', { client_id: 'abc', url: 'https://elsewhere.example/clients/abc' }), '/clients/abc/training?view=running');
  assert.equal(activityHref('run_logged', { url: 7 }), null);
  assert.equal(activityHref('meals_logged', { client_id: 'abc', url: '/clients/abc/nutrition?day=2026-12-19' }), '/clients/abc/nutrition?day=2026-12-19');
  assert.equal(activityHref('meals_logged', { client_id: 'abc', url: 'https://elsewhere.example/clients/abc' }), '/clients/abc/nutrition');
  assert.equal(activityHref('meals_logged', { url: '//elsewhere.example/clients/' }), null);
  assert.equal(activityHref('certificate', { coach_id: 'abc', url: '/admin/coaches/abc/profile' }), '/admin/coaches/abc/profile');
  assert.equal(activityHref('certificate', { coach_id: 'abc', url: 'https://elsewhere.example/' }), null);
  assert.equal(activityHref('something_else', { url: '/coach/clients' }), null);
  assert.equal(activityHref(null, null), null);
});

test('who isn’t on Today: one line for each list with somebody on it', () => {
  const said = (notStarted: number, finished: number) => notOnToday({ notStarted, finished }).map(({ view, text }) => `${view}: ${text}`);
  assert.deepEqual(said(0, 0), []);
  assert.deepEqual(said(1, 0), ["not_started: 1 client hasn't started yet"]);
  assert.deepEqual(said(0, 1), ['finished: 1 client has finished']);
  assert.deepEqual(said(12, 3), ["not_started: 12 clients haven't started yet", 'finished: 3 clients have finished']);
});
