# Completed Clients Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Claim clients shows only people who never started the program, and a new Completed clients page shows those who did, with a way to start them again.

**Architecture:** One pure rule reads a client's own row and says where they are in the program. The Claim page, the new page, the counts and the admin pages all use it. The write behind "Claim" moves into one hook that both pages call.

**Tech Stack:** React 18, wouter, TanStack Query, date-fns, Supabase JS, Tailwind and shadcn. Tests: `tsx --test` and the Playwright shot harness (`npm run dash:shots`).

**Spec:** the owner's request of 25 December 2026: "In the claim clients page only the new clients who haven't started the program ever should display; those who have completed the program should be in a different page." This plan holds the decisions made from it.

## Before you start

- Branch `dash/completed-clients` from the latest `main`. Add this file to the branch if `main` doesn't have it.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.** Anon key only.
- **The repository is public.** No client names, emails, ids or counts from the live database in code, tests, commits or the PR.
- **No schema change and no new dependency.**
- **The rule reads only the client's own `users` row.** Row security doesn't let a coach read another coach's history, or the check-ins of someone without a coach.
- **Tokens only, never raw colours.** Keep the existing `data-testid`s and page patterns (`PageHeader`, `CARD`, `CardError`, 44px touch targets).
- **Copy** is plain, in sentence case, written for the coach.
- **Every task ends with** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the shots of the pages it touched.

## The rule

| State | When |
|---|---|
| `not_started` | No `package_start_date`, or no `package_duration` |
| `starts_later` | The start date is after today |
| `running` | The package's last day (`packageEnd`) is today or later |
| `completed` | The last day is before today |

For someone without a coach:
- **Claim clients** holds `not_started` and `starts_later`.
- **Completed clients** holds `completed` and `running`. A `running` one reads "Stopped early".

## Review Focus

1. **Claiming someone who has an old start date.** The claim must save today as the new start date, or their package has already ended when it begins. Someone without a start date keeps none: their first check-in sets it. Test: Task 2, `a client with an old start date starts today`.
2. **A package that ends today.** It is still running, on every page. Test: Task 1, `the last day still counts`.
3. **Two coaches start the same client again.** The second is told, and nothing is saved for them. Test: Task 4, `another coach was faster`.
4. **The answer to a save is lost.** Pressing again must not write a second start date or say that it failed. Test: Task 4, `an answer that was lost`.
5. **A client with a start date but no package, or a package but no start date.** They stay on Claim clients, with a line that says why. Test: Task 2, `what a claim card says of the past`.

---

### Task 1: The rule

**Files:**
- Create: `client/src/lib/program-state.ts`, `scripts/program-state.test.ts`

**Interfaces:**
- Consumes: `packageEnd` from `client/src/lib/client-facts.ts`.
- Produces:

```ts
export type ProgramState = 'not_started' | 'starts_later' | 'running' | 'completed';
export interface ProgramRow { package_start_date?: string | null; package_duration?: number | null; coach_id?: string | null }
/** `today` is a local day, "2026-12-25". */
export function programState(row: ProgramRow, today: string): ProgramState;
/** Those without a coach: who waits for a first one, and who was here before. Rows with a coach are in neither. */
export function splitUnassigned<T extends ProgramRow>(rows: T[], today: string): { waiting: T[]; finished: T[] };
```

- [ ] **Step 1: Write the failing tests**, with `today = '2026-12-25'`:

```ts
test('no start date or no length is not started', () => {
  assert.equal(programState({ package_start_date: null, package_duration: 3 }, today), 'not_started');
  assert.equal(programState({ package_start_date: '2026-03-01', package_duration: null }, today), 'not_started');
});
test('the last day still counts', () => {
  assert.equal(programState({ package_start_date: '2026-09-25', package_duration: 3 }, today), 'running');
  assert.equal(programState({ package_start_date: '2026-09-24', package_duration: 3 }, today), 'completed');
});
test('a start to come', () => {
  assert.equal(programState({ package_start_date: '2026-12-26', package_duration: 3 }, today), 'starts_later');
});
test('splitUnassigned leaves out those with a coach', () => {
  const rows = [
    { id: 'new', coach_id: null }, { id: 'later', coach_id: null, package_start_date: '2027-01-02', package_duration: 3 },
    { id: 'done', coach_id: null, package_start_date: '2026-01-02', package_duration: 3 },
    { id: 'stopped', coach_id: null, package_start_date: '2026-12-01', package_duration: 3 },
    { id: 'coached', coach_id: 'c1', package_start_date: '2026-01-02', package_duration: 3 },
  ];
  const { waiting, finished } = splitUnassigned(rows, today);
  assert.deepEqual(waiting.map((r) => r.id), ['new', 'later']);
  assert.deepEqual(finished.map((r) => r.id), ['done', 'stopped']);
});
```

- [ ] **Step 2: Run** `npx tsx --test scripts/program-state.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both functions. Compare days as `yyyy-MM-dd` text, so the hour and the time zone can't matter.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): one rule for where a client is in the program"`

### Task 2: Claim clients shows only those who never started

**Files:**
- Create: `client/src/hooks/useClaimClient.ts`
- Modify: `client/src/hooks/useUnassignedClients.ts`, `client/src/lib/claim-list.ts`, `client/src/pages/CoachClaimPage.tsx`, `client/src/pages/CoachClientsPage.tsx` (`ClaimButton`)
- Test: `scripts/claim-list.test.ts`, `scripts/dash-shots/claim.spec.ts`

**Interfaces:**
- Consumes: `splitUnassigned`.
- Produces:

```ts
// useUnassignedClients.ts: the same query and key; the split is worked out from its rows
export function useUnassignedClients(): { waiting: UserRow[] | undefined; finished: UserRow[] | undefined; isError: boolean; refetch: () => Promise<unknown> };

// useClaimClient.ts: the whole write that CoachClaimPage does today, for both pages
export type ClaimResult = 'saved' | 'taken' | 'failed';
export function useClaimClient(): { isSaving: boolean;
  claim: (client: { id: string; name: string }, choice: { packageType: PackageType; duration: number; startDate?: string }) => Promise<ClaimResult> };

// claim-list.ts
/** "Had a coach before, never started" · "Uses the app, never had a package" · null */
export function pastLine(row: Record<string, any>): string | null;
/** The start date a claim has to save: `today` when the row has one from before, else undefined. */
export function claimStart(row: { package_start_date?: string | null }, today: string): string | undefined;
```

**Rules:**
- The hook keeps everything the page does now: `coach_id is null` in the filter, the count, the read when nothing changed, the history row, the toasts and the lists it reads again.
- `package_start_date` is in the update only when `startDate` is given.
- `pastLine`: a length but no start date gives the first line; a start date but no length gives the second.
- `waitingLine` and the button's number count `waiting` only.

- [ ] **Step 1: Write the failing tests.** Unit: `what a claim card says of the past` (the three results) and `claimStart gives today only when there is an old date`. Shots, in `claim.spec.ts`:
  - `someone who completed the program is not here`.
  - `the number on Clients is the length of this list`.
  - `a client with an old start date starts today`: the recorded write has `package_start_date` equal to the harness's day.
  - `a new client is claimed without a start date`: the recorded write has no `package_start_date` key.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Move the write into the hook first, with the page behaving the same, then add the split.
- [ ] **Step 4: Run them.** Expected: PASS, and every older test in `claim.spec.ts` still passes unchanged.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): Claim clients lists only those who never started"`

### Task 3: The Completed clients page

**Files:**
- Create: `client/src/pages/CoachCompletedPage.tsx`, `client/src/lib/completed-list.ts`, `scripts/completed-list.test.ts`, `scripts/dash-shots/completed.spec.ts`
- Modify: `client/src/App.tsx` (the route `/coach/completed`, next to `/coach/claim`), `client/src/components/shell/AppSidebar2.tsx` (add it to Clients' `activeFor`), `client/src/pages/CoachClientsPage.tsx` (a "Completed" button with its count, beside Claim clients), `client/src/pages/CoachClaimPage.tsx` (a link to it), `scripts/dash-shots/fixtures.ts`

**Interfaces:**
- Consumes: `useUnassignedClients().finished`, `claimFacts`, `whatsappUrl`, `packageEnd`.
- Produces:

```ts
export interface CompletedCard { id: string; name: string; initials: string; avatarUrl: string | null; email: string | null; goal: string | null;
  ended: string;            // "Finished 12 Dec 2026" · "Stopped early, was due to end 1 Mar 2027"
  pkg: string | null;       // "Elite, 3 months"
  whatsapp: string | null }
/** The most recently finished first; those who stopped early before them. */
export function completedCards(rows: Record<string, any>[], today: string): CompletedCard[];
export function searchCompleted(cards: CompletedCard[], q: string): CompletedCard[];   // name or email
```

What it shows:
- Header "Completed clients", with "{n} people have finished their program".
- A search box, then the cards in the Claim page's grid. Each has the facts above, **Message on WhatsApp** (only with a number) and **Start again**.
- Nobody: "Nobody has finished a program yet." No match: "No completed client matches “{q}”."
- Loading and failed states like the Claim page's.

- [ ] **Step 1: Write the failing tests.** Unit: the two `ended` texts, the order, a row without a number, and a search by email. Shots: the page at 1440, 1024 and 390, light and dark; the two empty states; a failed read with Retry; the count on Clients equal to the list; the link both ways between the two pages.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Start again opens the dialog in Task 4; leave the button out until then.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): Completed clients page"`

### Task 4: Start again

**Files:**
- Modify: `client/src/components/PackageSelectDialog.tsx` (`mode: 'restart'`), `client/src/pages/CoachCompletedPage.tsx`
- Test: `scripts/dash-shots/completed.spec.ts`

**Interfaces:**
- Consumes: `useClaimClient().claim` with `startDate`.

**Rules:**
- Title "Start again: {name}". Text: "Choose the package and the day the new one starts." The package and length start as their last ones, the date as today.
- An emptied date counts as today, as `renew` does with its own date.
- **Changed on 25 December 2026, by the owner:** someone who stopped early may only be changing coach. Their date starts as their old start date, the text says that the package isn't over, and an emptied date counts as that date. A later date begins a new package.
- `saved`: "{name} is on your list again. Their new package starts {day}." The card leaves the list.
- `taken`: the Claim page's words, and the list is read again.
- `failed`: the dialog stays open with its choices.
- After a lost answer, the read also gets `package_start_date`, and the message uses what was saved.

- [ ] **Step 1: Write the failing shots tests:**
  - `starts again today`: the write has the coach, package, length and today's date, and the history has one "assigned" row.
  - `starts on a chosen day`.
  - `another coach was faster`: the message, no history row, and the card gone.
  - `an answer that was lost`: the second press writes one history row and no second start date.
  - `a refused save keeps the dialog`.
  - `the client then reads Week 1`: open their page after a start today.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): start a completed client again with a new start date"`

### Task 5: The admin pages use the same rule

**Files:**
- Modify: `client/src/lib/admin-clients.ts`, `client/src/pages/AdminClientsPage.tsx`, `client/src/pages/AdminDashboard.tsx`, `client/src/pages/AdminCoachesPage.tsx`
- Test: `scripts/admin-clients.test.ts`, `scripts/dash-shots/admin-clients.spec.ts`, `scripts/dash-shots/admin-overview.spec.ts`

**Rules:**
- `splitByCoach(rows, today)` returns `{ waiting, finished, withCoach }`. The sections are "Waiting for a coach", "With a coach" and "Completed", in that order; an empty one is left out.
- The Coach filter's "Unassigned" becomes "Waiting for a coach", and gets "Completed" after it.
- `clientStatus` says "Completed" for a finished client without a coach, and "Unassigned" for a waiting one.
- The Overview tile keeps its label and counts `waiting` only. The Coaches page's caption reads "{n} waiting · {m} completed", without a part that is 0.

- [ ] **Step 1: Write the failing tests** for the split, the status and both filters, and update the shots that count.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(admin): separate who waits for a coach from who completed"`

### Task 6: The SQL for missing start dates (written, not run)

Some clients logged workouts but never a daily check-in, and only a daily check-in sets the start date. They would stay on Claim clients.

**Files:**
- Create: `docs/review/start-dates.sql`

- [ ] **Step 1: Write the file** with three parts, each marked:
  1. **Look first** (read only): how many clients have a `package_duration`, no `package_start_date` and at least one `workout_logs` row, and the oldest and newest day it would set. No names or ids in the result.
  2. **The fix**, in one transaction with `set local lock_timeout = '5s'`: set `package_start_date` to the day of their first workout log, only for those clients and only while it is null. It ends with the number of rows changed.
  3. **The way back:** keep the ids in a private table that the API can't reach, made in the same transaction, and an update that sets those rows to null again.
- [ ] **Step 2: Test it** on the local Postgres (`scripts/db-tests/with-local-pg.sh`) with a client of each kind: it changes only the right one, twice changes nothing more, and the way back works.
- [ ] **Step 3: Commit.** `git commit -m "docs: SQL to fill missing start dates, for the owner to run"`

### Finish

- [ ] Run everything, with the full `npm run dash:shots`. Fix a test that fails even once.
- [ ] PR description: what coaches and admins will see, the screenshots, and "The owner decides about `docs/review/start-dates.sql`".
- [ ] Mark the PR ready. Don't merge and don't run any SQL.

## Not in this plan

- Clients whose package ended but who still have a coach stay on that coach's list. They move when the coach unassigns them.
- How a returning client counts in Payouts. The owner decides that separately.
