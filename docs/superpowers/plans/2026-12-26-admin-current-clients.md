# Admin Pages Use the "Current Client" Rule: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin sees the same clients needing attention as each coach does. Compliance and attention on the admin pages are about the clients being coached now, not about everyone who still has a coach's name on them.

**Architecture:** The rule exists already: `stageOf` in `client/src/lib/coach-roster.ts`. A pure function, `standingsOf`, applies it to every client who has a coach, and one hook, `useClientStandings`, does the reads it needs. The three admin pages use that hook. `calculateCoachMetrics` then averages over the current clients only.

**Tech Stack:** React 18, wouter, TanStack Query, date-fns, Supabase JS, Tailwind. Tests: `tsx --test` and the Playwright shots (`npm run dash:shots`).

**Spec:** the owner's decision of 26 December 2026: the admin pages follow the rule of the Today page. The rule is in section 7 of `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md`. This plan changes section 14.

## Before you start

- Branch `dash/admin-current-clients` from the latest `main`. Add this file to the branch if `main` doesn't have it.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.** Anon key only. No schema change: admins may read every table this needs already.
- **The repository is public.** No client names, ids, emails or live counts in code, tests, commits or the PR.
- **One rule.** Never write a second version of "who is current". Call `stageOf`. `stageOf`, `standingOf` and `calculateAttentionScore` stay as they are.
- **A number appears only when every read it rests on has arrived.** Until then it is loading, and if one failed it is "–" with Retry. Use `readState`, `Tile`, `Panel` and `whenRead`, as the pages do now.
- **No new dependency. Tokens only, never raw colours.** 44px touch targets on phones.
- **The word is "current"** on the admin pages. The chip "Active" on the admin Clients page means something else: heard from in the last 14 days.
- **Every task ends with** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the shots of the pages it touched.

## What changes and what doesn't

| Number | From now on |
|---|---|
| Compliance (Overview, Coaches, both charts) | Current clients only |
| Needs attention, Level and Score, Attention levels chart | Current clients only |
| Clients, Share of all clients, Packages, Clients over time, New clients | Everyone, as now |
| Retention, Packages ending | As now |
| Workout rate, Satisfaction | As now. They only count clients who sent something, so nobody who is gone pulls them down |

A coach **without any current client** has no compliance and no attention: "–" with "No current clients". Never 0%, never "All good". Such a coach doesn't count in the averages.

## Review Focus

1. **The admin and the coach disagree.** For the same coach, "Needs attention" must be the same number on the Coaches page and on that coach's Today. Test: Task 2, `the admin's number is the coach's own`.
2. **A coach whose clients are all finished or not started.** They must not read "0%", "All good" or "Low". Test: Task 2, `a coach without current clients`.
3. **A client claimed a minute ago.** An admin claims for a coach and goes back to Coaches. The client signed up long ago, so only the new history row makes them current. Test: Task 1, `a claim is known on the admin pages at once`.
4. **One of the new reads fails.** Nobody may be called "Finished" because the workouts didn't load. Test: Task 2 and Task 4, `… that can't be read`.
5. **A client who trains but doesn't check in.** They are current, and must not be called quiet. Test: Task 4, `who logs workouts isn't quiet`.

---

### Task 1: Who is current, for all clients at once

**Files:**
- Create: `client/src/lib/admin-standings.ts`, `client/src/hooks/useClientStandings.ts`
- Modify: `client/src/lib/admin-utils.ts`, `client/src/hooks/useClaimClient.ts`, `client/src/hooks/useClientChanges.ts`
- Test: `scripts/admin-standings.test.ts` (new), `scripts/dash-shots/admin-coaches.spec.ts`, `scripts/dash-shots/fake-supabase.ts`

**Interfaces:**
- Consumes: `stageOf`, `Stage`, `CURRENT_DAYS`, `LOADED_DAYS`, `DatedRow` from `coach-roster`; `takenOn` from `roster-reads`; `Read` from `components/admin/reads`.
- Produces:

```ts
// admin-standings.ts (relative imports only, so tsx can test it)
export interface Standing {
  stage: Stage;
  /** When the coach they have now took them on; null when the history doesn't say. */
  takenOn: string | null;
  /** The newest day ("2026-12-19") of a daily check-in, a weekly check-in or a workout among the rows read; null without one. */
  lastSign: string | null;
}
export function standingsOf(rows: {
  clients: { id: string; coach_id: string | null; created_at: string | null; package_start_date: string | null; package_duration: number | null }[];
  history: { client_id: string; coach_id: string; event_type: string; created_at: string | null }[];
  checkIns: DatedRow[];
  weekly: { id: string; user_id: string; created_at: string }[];
  workouts: DatedRow[];
}, today: Date): Map<string, Standing>;   // by client id; a client without a coach isn't in it

// useClientStandings.ts
export function useClientStandings(clients: any[] | undefined, today: Date): {
  standings: Map<string, Standing>;   // empty until every read has arrived
  reads: Read[];                      // what it rests on: check-ins, weekly, workouts, history
  checkIns: Read;                     // the 60 days of daily check-ins, for the pages to use too
  history: Read;                      // all of coach_client_history, for retention
};
```

**Rules:**
- Only `assigned` rows of the coach the client has **now** count for `takenOn`, as in `ClientHeader.tsx`.
- **Two new reads** in `admin-utils.ts`, both through `readAll`, like `fetchCheckInsForClients`:
  - `fetchRecentWeeklyForClients(clientIds)`: `weekly_check_ins`, `id, user_id, created_at`, the last `LOADED_DAYS` days.
  - `fetchRecentWorkoutsForClients(clientIds)`: `workout_logs`, `id, user_id, date`, the last `CURRENT_DAYS` days.
- **Keys:** `["admin-recent-weekly", ids, day]`, `["admin-recent-workouts", ids, day]`, `["admin-all-checkins", ids, day]` with `day = today.toDateString()`, and `["admin-coach-client-history"]`. The Overview has the day in its check-ins key already. Now all three pages share that one read, and a tab left open past midnight reads again.
- With no clients, each read is `[]` and nothing is asked for (what `ofClients` does on the Coaches page).
- **`fetchMeasurementsForClients` and `fetchPhotosForClients` go through `readAll` too**, ordered by `date` descending, then `id`. They stop at 1000 rows now, and the coach's own page doesn't, so the two would drift apart.
- **After a claim and after an unassign**, `["admin-coach-client-history"]` is invalidated wherever `["admin-all-clients"]` is, in `useClaimClient` and `unassign`.

- [ ] **Step 1: Write the failing unit tests**, with today = 26 December 2026:
  - `a client without a coach isn't in it`.
  - `each stage`: a running package is `current`; no dates and joined in January is `not_started`; 3 months from 1 March is `finished`.
  - `only the coach they have now counts`: no dates, joined in January, an `assigned` row of 20 December. By their own coach: `current`. By another coach: `not_started`.
  - `an unassigned row isn't a start`: the same with `event_type: 'unassigned'` is `not_started`.
  - `the last sign is the newest of the three`: a check-in on 10 December, a weekly check-in at `2026-12-15T19:40:00+05:30` and a workout on 12 December give `2026-12-15`. Without any of them: `null`.
- [ ] **Step 2: Run** `npx tsx --test scripts/admin-standings.test.ts`. Expected: FAIL, no such module.
- [ ] **Step 3: Implement** `standingsOf`, the reads, the hook and the two invalidations.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5:** In the shots, `a claim is known on the admin pages at once`: an admin opens Coaches, views a coach, claims a client who signed up 200 days ago, and goes back to Coaches by the menu. A request for `coach_client_history` goes out after the claim. (Task 2 adds the number to this test.) The database gives a new history row its `created_at` itself, but `scripts/dash-shots/fake-supabase.ts` doesn't: let the fake do the same for that table, or the claim has no day and the test can't pass.
- [ ] **Step 6: Commit.** `git commit -m "feat(admin): who is a current client, for every coach at once"`

### Task 2: The Coaches page

**Files:**
- Modify: `client/src/lib/admin-coaches.ts`, `client/src/lib/admin-utils.ts`, `client/src/pages/AdminCoachesPage.tsx`, `client/src/pages/AdminDashboard.tsx` (imports)
- Test: `scripts/admin-coaches.test.ts`, `scripts/dash-shots/admin-coaches.spec.ts`

**Interfaces:**
- Consumes: Task 1.
- **Move** `calculateCoachMetrics`, `calculateWorkoutCompletionRate`, `calculateClientSatisfaction`, `countExpiringPackages` and `calculateRetentionFromHistory` from `admin-utils.ts` to `admin-coaches.ts`, with relative imports. `admin-utils.ts` imports the Supabase client, which can't load in a unit test. Nothing else about them changes, except:

```ts
export function calculateCoachMetrics(
  coachId: string, clients: any[],
  checkInsByClient: Record<string, any[]>, weeklyByClient: Record<string, any[]>,
  measurementsByClient: Record<string, any[]>, photosByClient: Record<string, any[]>,
  standings: Map<string, Standing>,
): {
  totalClients: number;
  currentClients: number;                                    // new
  avgCompliance: number | null;                              // over current clients; null without one
  avgAttentionScore: number | null;                          // the same
  avgAttentionLevel: 'low' | 'medium' | 'high' | null;       // the same
  clientsNeedingAttention: number;                           // among current clients
  // activePackages, lastClientCheckIn, avgWorkoutRate, avgSatisfaction, expiringPackages: over all their clients, as now
};
// CoachFacts.avgCompliance: number | null.   coachTotals averages compliance over the coaches who have one.
```

**What it shows:**
- **Clients** (table and cards): the number of all clients, then "{n} current" once it is known, then the packages. While it is read, or when it failed, the line is left out.
- **Compliance and Attention** of a coach with clients but no current one: "–", and under it "No current clients". A coach without any client keeps the plain "–".
- **Tiles:** Compliance reads "Average by coach, current clients, last 30 days", or "–" with "No current clients". Needs attention reads "Current clients with high attention".
- **Chart notes:** "Compliance is of current clients, over 30 days. Retention is the clients kept of those ever assigned." and, for Attention levels, "Coaches with current clients, by their average". That chart leaves out coaches without current clients, and with none left it reads "No current clients". In the compliance chart they stay, with "–", at the end.
- **Under the search box**, one muted line: "Compliance and attention are about current clients: in a program now, new to their coach, or heard from in the last 14 days."
- **Sorting** by Compliance or Score puts coaches who have none last when it runs from high to low.
- **Reads:** Compliance needs all of `useClientStandings().reads`. Attention needs those plus the full weekly check-ins, measurements and photos. Workout rate, Retention and Satisfaction need what they need now.

- [ ] **Step 1: Write the failing unit tests:**
  - `only current clients are averaged`: a coach with one current client with 100% compliance and one finished client without check-ins has `avgCompliance` 100, `totalClients` 2 and `currentClients` 1. The finished one isn't in `clientsNeedingAttention`.
  - `a coach without current clients`: `avgCompliance`, `avgAttentionScore` and `avgAttentionLevel` are `null`, `clientsNeedingAttention` is 0, and packages, satisfaction and expiring are what they were.
  - `such a coach doesn't count in the totals`: coaches with 60 and `null` give a compliance of 60.
- [ ] **Step 2: Run** `npx tsx --test scripts/admin-coaches.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In the older unit tests only a `null` for a coach without clients may change.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Write the shots.** Add to the sample users, as Riya's: `{ ...FINISHED[0], coach_id: COACH_ID }`, and one without package dates who joined 100 days ago. All 14 clients of the fixtures are current, so `NUMBERS` must not change.
  - `clients who aren't current change nothing but the number of clients`: Clients reads 16. Compliance is still "72%Fair" and Needs attention still 4. Riya's row has "10" and "8 current".
  - `the admin's number is the coach's own`: with the same two added, the number in Riya's row equals the one on the tile "Needs attention" of Today after "View as coach".
  - `a coach without current clients`: a new coach with only the finished client reads "–No current clients" for compliance and attention, and never "0%", "All good" or "Low". The averages stay.
  - `workouts that can't be read`: Compliance and Needs attention are "–" with Retry. Retention, Satisfaction and Workout rate stand. Retry brings all of `NUMBERS`.
  - `a claim is known …` from Task 1: the coach's row says one more current client.
- [ ] **Step 6: Two older tests change, for one reason:** who is current is only known with the history and the weekly check-ins. In `history that alone can't be read …` and `weekly reviews that alone can't be read …`, Compliance is now "–" without a digit. Everything else in them stays. `a phone: the Retry …` and `the table fits its box at 1440` pass unchanged.
- [ ] **Step 7: Run** the shots of `admin-coaches.spec.ts`. Expected: PASS.
- [ ] **Step 8: Commit.** `git commit -m "feat(admin): the Coaches page rates current clients"`

### Task 3: The Overview

**Files:**
- Modify: `client/src/pages/AdminDashboard.tsx`
- Test: `scripts/dash-shots/admin-overview.spec.ts`

**What it shows:**
- **Compliance:** the average over all current clients, with the caption "Current clients, last 30 days". "–" when there is none.
- **The chart "Compliance and workout rate by coach":** compliance from `calculateCoachMetrics` with the standings. The note begins "Compliance is of current clients over 30 days, workout rate over 60." A coach without current clients stays in it, at the end.
- **Coach workload:** a new column **"Current"** after "Clients". It is loading while the standings are read, and "–" when they failed, with the existing retry line, which then says "retention and current clients". If only one of the two failed, it names that one. On phones the four facts are two rows of two.
- Measurements and photos were only read here for a score this page never showed. Leave those two reads out, and pass `{}`.
- Everything else on the page counts all clients, as now.

- [ ] **Step 1: Write the failing shots:**
  - `clients who aren't current don't pull compliance down`: with the two of Task 2 added, Clients reads 16 and Compliance still "71%Fair". Riya's row reads `['10', '8', '63%', '100%', 'View as coach']`.
  - `workouts that can't be read`: Compliance is "–" with Retry, the column "Current" is "–", and Clients, Check-ins today and Workout rate stand.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Older tests that change:**
  - The workload's headers are now Coach, Clients, Current, Share of all clients, Retention, View, and the rows have the extra cell.
  - In `retention that can't be read …`, "Current" is "–" as well until Retry.
  - `the weekly check-ins, which nothing here shows, aren't read` becomes `only the last 60 days of weekly check-ins are read`: every request for them has a `created_at=gte.` and asks for `id,user_id,created_at` only. Add that measurements and photos aren't asked for.
- [ ] **Step 5: Run** the shots of `admin-overview.spec.ts`. Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(admin): the Overview rates current clients and shows who has them"`

### Task 4: The Clients page

**Files:**
- Modify: `client/src/lib/admin-clients.ts`, `client/src/pages/AdminClientsPage.tsx`
- Test: `scripts/admin-clients.test.ts`, `scripts/dash-shots/admin-clients.spec.ts`

**Interfaces:**

```ts
/** `standing` is undefined for a client without a coach. */
export function clientStatus(client: ProgramRow & { created_at?: string | null }, standing: Standing | undefined, now: Date): { tone: StatusTone; label: string };
```

The first line that fits is the status. Days are calendar days, and day 14 still counts.

| Client | Status | Tone |
|---|---|---|
| No coach | "Completed" or "Unassigned", as now | neutral |
| Stage `not_started` | "Not started" | neutral |
| Stage `finished` | "Finished" | neutral |
| Last sign 14 days ago or less | "Active" | success |
| No sign, and taken on 14 days ago or less (without that day: joined) | "No check-ins yet" | neutral |
| Else | "Quiet for 14 days" | warning |

**Rules:**
- Take the two new labels from `STATUS` in `client/src/components/coach/status.ts`, so both sides say the same. Import only what tsx can load in the unit test.
- **A third filter, "Status":** All statuses, Current, Not started, Finished. The last three hold only clients with a coach. It is disabled until the standings have arrived. It works together with the other two filters.
- The status needs all of `useClientStandings().reads`. Compliance and Last check-in need the check-ins only. When the weekly check-ins, workouts or history failed, a line above the lists says "Couldn't load the statuses" with a Retry named "Retry the statuses". The check-ins keep their own line.
- The sections, the columns, the sorting and the numbers in the headings stay.

- [ ] **Step 1: Write the failing unit tests:** one per line of the table; the edges at 14 and 15 days; `who logs workouts isn't quiet` (last check-in 20 days ago, a workout 3 days ago: "Active"); and `new to this coach` (joined 200 days ago, taken on yesterday, no sign: "No check-ins yet"). The older tests of `clientStatus` move to the new signature with a `current` standing, and their labels stay.
- [ ] **Step 2: Run** `npx tsx --test scripts/admin-clients.test.ts`. Expected: FAIL. **Step 3: Implement. Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Write the shots**, with the two clients of Task 2 added:
  - `who isn't current says so`: "Finished" and "Not started" in their rows, "Active" in Asha's.
  - `the filter by status`: "Finished" leaves one client, "Current" leaves 14, and "Current" with the coach Dev Patel leaves 3. A client without a coach is in none of the three.
  - `workouts that can't be read`: no status in any row with a coach, "Couldn't load the statuses", and Compliance and Last check-in stand. Retry brings them.
  - At 1024 every table still fits its box, and on a phone nothing scrolls sideways.
- [ ] **Step 6: Run them.** Expected: PASS. In the older shots, only the reads named as failed may change: a failed check-ins read now takes the statuses with it, as before.
- [ ] **Step 7: Commit.** `git commit -m "feat(admin): Clients says who hasn't started and who has finished"`

### Task 5: Write it down

**Files:**
- Modify: `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md`

- [ ] **Step 1:** Add to section 14: the table "What changes and what doesn't", what a coach without current clients shows, the workload's column "Current", and the filter by status. Point to section 7 for the rule. Don't repeat it.
- [ ] **Step 2: Commit.** `git commit -m "docs: the admin pages follow the current client rule"`

### Finish

- [ ] Run everything, with the full `npm run dash:shots`. Fix a test that fails even once.
- [ ] PR description: what changed for an admin, and screenshots of the three pages at 1440 and 390, with a coach who has no current clients. Say that no migration is needed.
- [ ] Mark the PR ready. Wait until the check `dashboard` is green. Don't merge.

## Not in this plan

- **Business and Payouts.** Money follows its own rules.
- **Workout rate and Satisfaction** over current clients only.
- **"Needs attention", "Watch" and "On track" on the admin Clients page.** They would need every weekly check-in, measurement and photo there.
- **The word "active" on the coach's Clients page** ("8 active of 11").
- Taking anyone off a coach's list.
