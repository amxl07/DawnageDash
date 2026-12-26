# Today Shows Current Clients Only: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coach's Today page is about the clients they are coaching now. Clients who never started or finished long ago no longer count as needing attention, and are one tap away instead.

**Architecture:** One pure rule, `stageOf`, says if a client is `current`, `not_started` or `finished`. `buildRosterEntry` uses it, so Today, the Clients page and the client page's header all say the same. Two small reads are added to the roster: when the coach took each client on, and the workouts of the last 14 days.

**Tech Stack:** React 18, wouter, TanStack Query, date-fns, Supabase JS, Tailwind. Tests: `tsx --test` and the Playwright shots (`npm run dash:shots`).

**Spec:** the owner's decision of 26 December 2026: leave clients who never started, or finished long ago, out of Today. It changes sections 7 and 8 of `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md`.

## Before you start

- Branch `dash/today-current-clients` from the latest `main`. Add this file to the branch if `main` doesn't have it.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.** Anon key only. No schema change.
- **The repository is public.** No client names, ids, emails or live counts in code, tests, commits or the PR.
- **Nobody disappears.** Every client stays on the Clients page under "All", and Today links to those it leaves out.
- **`calculateAttentionScore` stays as it is.** The admin pages use it too.
- **No new dependency. Tokens only, never raw colours.** Keep the existing `data-testid`s and patterns, and 44px touch targets.
- **Copy** is plain, in sentence case, written for the coach.
- **Every task ends with** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the shots of the pages it touched.

## The rule

A client is **current** when any of these is true. Days are the coach's own calendar days, and day 14 still counts.

1. **Their package:** it runs, starts within 14 days, or ended 14 days ago or less.
2. **They sent something in the last 14 days:** a daily check-in, a weekly check-in or a workout. It doesn't matter what their package says.
3. **They are new to this coach:** taken on in the last 14 days. Without a record of that day, the day they joined counts.

Everyone else is **finished** when `programState` says `completed`, and **not started** otherwise.

- Why "starts within 14 days": an early renewal moves the start date ahead while the client still trains.
- **Added after the review:** someone whose package starts later than that is also current when they checked in, daily or weekly, during the last 60 days. Without it, a client who is renewed early and then goes quiet would read "Not started" and leave Today. Someone who finished some weeks ago and starts again later shows up early; that is the smaller harm.
- Why 14 days after the end: that is how long Today asks for a renewal already (`LAPSED_DAYS`).

What a client who isn't current looks like:

| | Not current |
|---|---|
| Status | "Not started" or "Finished", in the neutral tone |
| Reasons and score | None, and 0 |
| Silent, Needs attention, Watch, To review, Ending soon | Never |
| Weekly review | "Not due" |
| The week's dots | Empty, never "missed" |

## Review Focus

1. **Someone goes on training after their package ended.** The coach must still see them. Test: Task 1, `who sent something lately is current`.
2. **A client who has just been claimed and hasn't started.** They have to be on Today for two weeks, however long ago they signed up. Test: Task 1, `new to this coach`.
3. **An early renewal.** The start date lies ahead, and the client must stay. Test: Task 1, `the package's days`.
4. **A coach whose clients are all finished or not started.** Today must not say "Everyone's on track. Nice work." Test: Task 3, `nobody is current`.
5. **The client page contradicts the list.** The header must show the same chip as the Clients page. Test: Task 4, `the header says what the list says`.

---

### Task 1: The rule

**Files:**
- Modify: `client/src/lib/coach-roster.ts`, `client/src/components/coach/status.ts`
- Test: `scripts/coach-roster.test.ts`, `scripts/fixtures/roster.ts`

**Interfaces:**
- Consumes: `packageEnd`, `programState`.
- Produces:

```ts
export type Stage = 'current' | 'not_started' | 'finished';
export type ClientStatus = 'attention' | 'watch' | 'on_track' | 'not_started' | 'finished';
// ClientRow gets:    taken_on: string | null    (a timestamp: when this coach took them on)
// RosterInput gets:  workouts: DatedRow[]       (the last 14 days are enough)
// RosterEntry gets:  stage: Stage
export function stageOf(input: Pick<RosterInput, 'checkIns' | 'weekly' | 'workouts' | 'today'>
  & { client: Pick<ClientRow, 'created_at' | 'package_start_date' | 'package_duration' | 'taken_on'> }): Stage;
/** Stage, status, score and reasons together: for the roster and for the client page's header. */
export function standingOf(input: Pick<RosterInput, 'checkIns' | 'weekly' | 'measurements' | 'photos' | 'workouts' | 'today'>
  & { client: Pick<ClientRow, 'created_at' | 'package_start_date' | 'package_duration' | 'taken_on'> }):
  { stage: Stage; status: ClientStatus; score: number; reasons: string[] };
```

- `STATUS` gets `not_started: { tone: 'neutral', label: 'Not started' }` and `finished: { tone: 'neutral', label: 'Finished' }`.
- `needsYou` asks for `attention` or `watch` by name. "Not on track" would let the two new ones in.
- `rosterCounts` gets `current`, `notStarted` and `finished`.

- [ ] **Step 1: Write the failing tests**, with today = 26 December 2026. A client joined on 1 January and was taken on on 1 February unless a row says otherwise.

| Test | Client | Stage |
|---|---|---|
| `the package's days` | 3 months from 1 November | current |
| | 3 months from 12 September (ended 14 days ago) | current |
| | 3 months from 11 September (ended 15 days ago) | finished |
| | starts 9 January (in 14 days) | current |
| | starts 10 January | not started |
| `no package dates` | no start date; or a start date without a length | not started |
| `who sent something lately is current` | from 1 March, a check-in on 12 December | current |
| | from 1 March, a check-in on 11 December | finished |
| | from 1 March, a workout on 25 December | current |
| | from 1 March, a weekly check-in on 13 December | current |
| `new to this coach` | no dates, taken on 12 December | current |
| | no dates, taken on 11 December | not started |
| | no dates, no record, joined 20 December | current |

  And: `a client who isn't current` has the values of the table "What a client who isn't current looks like", and isn't in `needsYou`.

- [ ] **Step 2: Run** `npx tsx --test scripts/coach-roster.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The eight clients of the design are all current and must not change. Three older tests use a client without a package, who isn't current any more: `entry for a client with no records`, `last check-in labels, with and without one` and `silent is 3 days without a check-in, …`. Give the last two a running package, so that they still test what their names say, and let the first expect "Not started".
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): one rule for who is a current client"`

### Task 2: The two reads

**Files:**
- Modify: `client/src/hooks/useCoachRoster.ts`, `client/src/lib/roster-reads.ts`
- Test: `scripts/roster-reads.test.ts`, `scripts/dash-shots/roster.spec.ts`

**Rules:**
- **`taken_on`** is read with the clients, as the notes are: `coach_client_history`, `client_id, created_at`, for these ids, this `coach_id` and `event_type = 'assigned'`. The newest row counts. Someone who isn't on it gets `null`.
- **`workouts`** is one more list, `["workout_logs", "coach-client-workouts"]`: `id, user_id, date` from 14 days ago on. Add it to `TABLES`, so a new workout updates the page. The table is published for realtime already.
- Both are part of "only a whole roster is shown": while one is missing, nobody is judged.
- **`week`** ("This week" on Today) is worked out over current clients only.

- [ ] **Step 1: Write the failing tests:** `each client gets their workouts and the day they were taken on`; `a roster without its workouts isn't shown`; in the shots, `a workout that arrives brings a finished client back` and `only this coach's own record counts`.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): the roster knows workouts and when a client was taken on"`

### Task 3: Today

**Files:**
- Create: `client/src/components/today/NotOnToday.tsx`
- Modify: `client/src/components/today/NeedsYou.tsx`, `client/src/lib/today-text.ts`
- Test: `scripts/today-text.test.ts`, `scripts/dash-shots/coach-today.spec.ts`

**What it shows:**
- The greeting line, the tiles, the queue and "This week" follow from Tasks 1 and 2. "Check-ins today" reads "{n} of {current clients}".
- **`NotOnToday`**, a quiet card under the queue and its "Show more" button, only when somebody is left out:
  - "{n} clients haven't started yet" with the link "See who" to `/coach/clients?view=not_started`.
  - "{n} clients have finished" with the link "See who" to `/coach/clients?view=finished`.
  - Under them, muted: "They come back here when they check in, log a workout or renew."
  - One client reads "1 client hasn't started yet" and "1 client has finished". A line with 0 is left out. Each link's accessible name says which list it opens.
- **Nobody is current** (there are clients, but none is current): the card reads "No active clients right now." and "Nobody on your list is in a program at the moment.", followed by `NotOnToday`. No praise and no "haven't checked in".

**Interfaces:**

```ts
/** The lines of NotOnToday; an empty list when everyone is current. */
export function notOnToday(counts: { notStarted: number; finished: number }): { view: 'not_started' | 'finished'; text: string }[];
```

- [ ] **Step 1: Write the failing tests.** Unit: the texts for 0, 1 and several. Shots, at 1440, 1024 and 390, light and dark:
  - `who never started or finished long ago is not in the queue, the tiles or this week`.
  - `the two lines lead to their lists, and the numbers are the lengths of those lists`.
  - `nobody is current`.
  - `everyone is current: no card about others`.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them.** Expected: PASS, and the older tests of `coach-today.spec.ts` pass unchanged.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): Today is about current clients"`

### Task 4: Clients and the client page

**Files:**
- Modify: `client/src/lib/coach-roster.ts` (`VIEWS`), `client/src/lib/roster-view.ts`, `client/src/components/coach/RosterViews.tsx`, `client/src/pages/CoachClientsPage.tsx`, `client/src/components/client/ClientHeader.tsx`
- Test: `scripts/roster-view.test.ts`, `scripts/dash-shots/coach-clients.spec.ts`, `scripts/dash-shots/client-pages.spec.ts`

**Rules:**
- **Two more views, last in the row:** "Not started" (`not_started`) and "Finished" (`finished`), with their counts. The row scrolls sideways when it doesn't fit, as today.
- **The order "Attention"** puts current clients first, then by score. The other orders stay.
- **The count beside the title:** "{current} active of {all}", or "{all} active" when everyone is current.
- **`weekLabel`** of someone who isn't current: "No check-ins expected this week".
- **The client page's header** uses `standingOf`. `useClientActivity` also reads the workouts of the last 14 days and the newest `assigned` row of this client. All of it is read or none, as now. "Not started" and "Finished" have no reasons, so no tooltip and no line under them.

- [ ] **Step 1: Write the failing tests.** Unit: the two views, the order and the label. Shots: the two lists; the number beside the title; the row of views at 1024 and 390; `the header says what the list says`, for one client of each stage; and a finished client who logs a workout reads "Needs attention" in both places.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): Clients and the client page know who is current"`

### Task 5: Write it down

**Files:**
- Modify: `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md`, `docs/review/2026-12-26-migration-20-runbook.md`, `docs/review/2026-12-26-migration-21-runbook.md`

- [ ] **Step 1:** Add the rule to section 7, and the two views to section 8.
- [ ] **Step 2:** Both runbooks say "not applied yet". Both migrations were applied on 26 December 2026 and checked. Correct the "Status" line in each, and nothing else.
- [ ] **Step 3: Commit.** `git commit -m "docs: who is a current client; migrations 20 and 21 are applied"`

### Finish

- [ ] Run everything, with the full `npm run dash:shots`. Fix a test that fails even once.
- [ ] PR description: the rule, and screenshots of Today (with people left out, and with nobody current), the two new lists and a client page of each stage. Say that no migration is needed.
- [ ] Mark the PR ready. Don't merge.

## Not in this plan

- **The admin pages.** The Coaches page and the Overview still count every client with a coach, so their "Needs attention" and "Compliance" differ from what the coach sees. The owner decides if they follow.
- **The daily alert "N clients haven't checked in for 3+ days".** The database leaves out ended packages and people who never checked in already.
- **Workouts as a sign of life.** A current client who trains but doesn't check in still reads "No check-in in n days".
- Taking anyone off a coach's list.
