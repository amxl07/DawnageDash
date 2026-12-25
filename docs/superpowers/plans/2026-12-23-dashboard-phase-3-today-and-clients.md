# Dashboard Phase 3: Coach Today, Clients and the Client Overview — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> Refreshed on 23 December, after Plan A shipped. It **supersedes** `2026-12-20-dashboard-b-today-and-clients.md`. Changes from that version:
> - The date helpers become clock-safe.
> - There is no realtime for reviews.
> - Mark reviewed is on the Today cards.
> - Denial answers are fixed.
> - Today's helpers are reused.
> - It ships as one PR.

**Goal:** Give coaches a home that shows who needs them today, a calmer client list, and a client Overview tab with "Mark reviewed".

**Architecture:**
- One pure module turns the data the clients page already loads into a per-client summary (status, reasons, review state, this week, weight trend, package), and it's unit-tested against a fixed date.
- One hook loads that data once, with the existing realtime refresh.
- Today, Clients and the Overview tab are views over it.
- Weekly reviews use migration 18's `weekly_check_in_reviews` table and the `mark_weekly_reviewed` function, both already live.

**Tech Stack:** React 18, Vite, Tailwind, shadcn/Radix, wouter, TanStack Query, recharts, date-fns, Supabase JS. Tests: `tsx --test` and the Playwright shot harness (`npm run dash:shots`, fake Supabase, fixed clock `NOW` in `scripts/dash-shots/fixtures.ts`).

**Spec:** `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md` §7–9 and §15. Visual reference: the canvas artboards "Coach · Today", "Coach · Clients" and "Client page · Overview".

## Before you start

- **Start from main only after PRs #11 and #12 are merged.** Both touch the clients list and the client page. The owner applies migration 19 (in #12), not you.
- **Branch `dash/today-clients` from that main.** Open **one draft PR into main** titled "Coach Today, Clients and client Overview".
  - Push each task as you finish it.
  - Mark the PR ready only when Task 5 and "Finish the phase" are done.
  - Don't stack PRs on other branches, and never merge.
- **First commit:**
  - Add this file to `docs/superpowers/plans/`.
  - Add one line at the top of `2026-12-20-dashboard-b-today-and-clients.md`: "Superseded by 2026-12-23-dashboard-phase-3-today-and-clients.md."

## Global Constraints

- **Plan A's rules apply in full** (`2026-12-20-dashboard-a-foundation-and-meal-builder.md`). In particular:
  - Supabase anon key only. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.
  - Never run SQL against the live database.
  - Tokens only, never raw colours (`npm run dash:colors`).
  - No new dependencies.
  - Keep existing `data-testid`s.
- **No database changes in this phase.** Read existing tables, `weekly_check_in_reviews` and `rpc('mark_weekly_reviewed', { p_client, p_up_to })` only.
- **Attention levels:** `calculateAttentionScore` in `client/src/lib/coach-utils.ts` maps level high → **Needs attention**, medium → **Watch**, low → **On track**.
  - The points are unchanged, with one fix (Task 1): an answer to joint pain, missed sessions or recovery that is only a denial ("Nil", "No pain") counts as no.
- **Definitions:**
  - **Silent:** no daily check-in for 3 or more days.
  - **Ending soon:** the package ends within 14 days.
  - **New:** joined within 14 days.
- **Weeks start on Monday**, in the coach's browser time zone.
- **Time is an argument.** No function in `coach-roster.ts` calls `new Date()`. Tests use `TODAY = '2026-12-19'` and `NOW` from `scripts/dash-shots/fixtures.ts`.
- **Reuse what exists; don't write a second version:**
  - `client-facts.ts`: `weightWithChange`, `packageWeek`, `whatsappUrl`, `firstName`.
  - `nutrition/targets.ts`: `targetBand`.
  - `checkin-utils.ts`: `isWorkoutDay`.
  - `coach-utils.ts`: `calculateEndDate`, `calculatePackageProgress`, `mapLegacyPackage`, `parseAssignedPlan`, `calculateOverallConsistency`, `calculateAverageNutrition`.
  - `clients-now.ts`: `readAll` (export it).
  - `refusal.ts`: `answered`.
- **Copy** is plain and in sentence case, written for the coach ("Asha's check-ins").
- **Accessibility:** tables use `th scope`, every chip has a text label, the focus ring is visible, and colour is never the only cue (spec §15).
- **Every task ends with:** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and `npm run dash:shots` for the pages it touched.

## Review Focus

1. **A client with no check-ins at all, or no package dates.** The row shows "Never" or "No package dates", never "NaN days ago" or a crash. Test: Task 1, `entry for a client with no records`.
2. **A coach with 0 clients.** Today shows "No clients yet" with a link to Claim clients, and the tiles show 0. Test: Task 1, `counts for an empty roster`, plus the empty-coach shot in Task 3.
3. **Two weekly check-ins arrive before the coach reviews.** One Mark reviewed clears both. A check-in that arrives after it stays "To review". Test: Task 1, `review state uses the newest check-in and reviews up to it`.
4. **Mark reviewed is refused or the connection drops.** The chip goes back to "To review", a calm message offers Retry, and the Today card doesn't vanish. Test: Task 5, `a refused or offline Mark reviewed puts the chip back`.
5. **The weight trend with one point, or none.** It shows "Not enough data", never "+0.0 kg". Test: Task 1, `weight change needs two points`.

---

### Task 1: Clock-safe helpers, the denial fix and the roster model (pure)

**Files:**
- Modify: `client/src/lib/coach-utils.ts`
  - Add a last parameter `now: Date = new Date()` to every exported function that reads the clock: at least `calculateAttentionScore`, `calculateWorkoutActivity`, `calculateCompliance`, `checkWeeklyReviewStatus`, `calculatePackageProgress`, `calculateWeightTrend`, `checkBodyMeasurementStatus` and `checkProgressPhotoStatus`, and any helper they call.
  - Existing callers stay as they are.
- Modify: `client/src/lib/clients-now.ts` (export `readAll`).
- Create:
  - `client/src/lib/coach-roster.ts`.
  - `scripts/coach-roster.test.ts`.
  - `scripts/coach-utils-clock.test.ts`.
  - `scripts/fixtures/roster.ts`. It imports the canvas clients from `scripts/dash-shots/fixtures.ts` and adds only an empty client and a client whose package starts next week.

**Interfaces (Produces):**

```ts
// coach-utils.ts
export function saysNo(answer: string | null | undefined): boolean;

// coach-roster.ts
export type ClientStatus = 'attention' | 'watch' | 'on_track';
export type ReviewState = 'to_review' | 'reviewed' | 'overdue' | 'none';
export type DayMark = 'done' | 'missed' | 'future' | 'before_start';
export interface RosterInput { client: ClientRow; checkIns: CheckInRow[]; weekly: WeeklyRow[]; measurements: DatedRow[];
  photos: DatedRow[]; reviewedIds: Set<string>; note: string | null; now: Date }
export interface RosterEntry {
  id: string; name: string; initials: string; phone: string | null; packageName: 'Elite' | 'Standard' | 'Beginner'; goal: string | null;
  status: ClientStatus; score: number; reasons: string[];
  lastCheckIn: string | null; daysSinceCheckIn: number | null; silent: boolean;
  week: { days: DayMark[]; checkIns: number; workouts: number; workoutTarget: number };
  weight: { points: { date: string; kg: number }[]; latest: number | null; change30d: number | null };
  review: { state: ReviewState; daysSince: number | null; latestId: string | null; latestAt: string | null; label: string };
  pkg: { progress: number; endDate: string | null; endingSoon: boolean };
  isNew: boolean; hasPlan: boolean; note: string | null;
}
export function buildRosterEntry(input: RosterInput): RosterEntry;
export function rosterCounts(e: RosterEntry[]): { all: number; attention: number; watch: number; toReview: number; silent: number; ending: number; isNew: number };
export const VIEWS: readonly ['all', 'attention', 'watch', 'to_review', 'silent', 'ending', 'new'];
export type View = typeof VIEWS[number];
export function filterView(e: RosterEntry[], view: View): RosterEntry[];
export const SORTS: readonly ['attention', 'name', 'last_check_in', 'package_end'];
export function sortEntries(e: RosterEntry[], sort: typeof SORTS[number]): RosterEntry[];
export function needsYou(e: RosterEntry[]): RosterEntry[];   // attention, watch, to_review or ending; score desc, then name
export function primaryAction(e: RosterEntry): { kind: 'review' | 'renew' | 'open'; label: 'Review check-in' | 'Renew package' | 'Open client' };
export function greeting(now: Date, firstName: string): string; // "Good morning, Riya" before 12:00, "Good afternoon" before 17:00, else "Good evening"
```

`ClientRow`, `CheckInRow`, `WeeklyRow` and `DatedRow` are defined in `coach-roster.ts` from the columns the clients page selects today. Don't widen any query to fill them.

**Rules:**
- **`saysNo` and the denial fix:**
  - `saysNo` is true for an empty answer, or one that is only a denial.
  - To test an answer: lowercase it, collapse the spaces, and strip anything other than letters, digits, spaces and "/" at both ends. It is a denial when it is then one of: `no`, `none`, `nil`, `nill`, `nothing`, `nope`, `nah`, `na`, `n/a`, `0`, `zero`, `no pain`, `no issue`, `no issues`, `no problem`, `no problems`, `not really`, `all good`, `nahi`, `nahin`, `nhi`, `koi nahi`.
  - `calculateAttentionScore` uses `saysNo` in place of its `"no"` / `"none"` / `"0"` comparisons for `missed_sessions`, `joint_pain` and `recovery_issues`.
  - Nothing else in the scoring changes.
- **Reasons:** reword `calculateAttentionScore`'s reasons with specifics, in this order. `{text}` is the client's answer on one line, cut at a word to 48 characters with "…".
  1. "Joint pain: {text}"
  2. "Missed sessions: {text}"
  3. "Recovery: {text}"
  4. "No check-in in {n} days", or "No check-ins yet"
  5. "Checked in on {x} of the last 10 days" (when compliance is below 50%)
  6. "No measurements in {n} days", or "No measurements yet"
  7. "No progress photos in {n} days", or "No progress photos yet"
- **Review state:**
  - `to_review`: the newest weekly check-in is at most 14 days old and unreviewed. Label "To review".
  - `overdue`: otherwise, when the newest is more than 10 days old, or there's none and the client joined more than 14 days ago. Label "Overdue · {n} days".
  - `reviewed`: the newest is reviewed. Label "Reviewed".
  - `none`: no check-in, and joined at most 14 days ago. Label "None yet".
- **This week:**
  - `days` holds Monday to Sunday: `done` when there's a daily check-in that day, `before_start` before the package start (or join date when there's no start), `future` after today, and `missed` otherwise.
  - `workouts` counts this week's days where `isWorkoutDay(workout_status)` is true.
  - `workoutTarget` is the plan's training days per week from `parseAssignedPlan`, or 5 with no plan (today's default).
- **Package:** progress = elapsed ÷ total days, clamped to 0–1. The end date comes from `calculateEndDate`. With no start date: progress 0, `endDate` null, label "No package dates".
- **Weight:** points are the morning weights from the last 30 days, by date. `latest` and `change30d` come from `weightWithChange(checkIns, today)`, so the list, header and Overview always agree. `change30d` is null with fewer than 2 points.

- [ ] **Step 1: Write the failing tests.**
  - In `scripts/coach-utils-clock.test.ts`:
    - `scores don't depend on the computer's clock`: every fixture client, scored with `NOW`, gets the same level as with the clock set to `NOW`.
    - `a denial is not a reason`:
      - "Nil.", "No pain", "  NONE ", "n/a" and "" → `saysNo` true.
      - "No pain but knee is stiff" and "Left knee, sharp on squats" → false.
      - A client whose `joint_pain` is "No pain" has no joint pain reason and no 20 points.
  - In `scripts/coach-roster.test.ts`, with the fixture clients and `NOW`:
    - `Vikram needs attention with joint pain first`: status attention, `reasons[0] === 'Joint pain: Left knee, sharp on squats'`, daysSinceCheckIn 6, silent, review overdue "Overdue · 12 days".
    - `Rahul is watch and to review`.
    - `Neha is on track and ending soon` (endDate 2026-12-24).
    - `Arjun is new with no plan and review none`.
    - `counts match the canvas`: `{ all: 8, attention: 2, watch: 1, toReview: 4, silent: 3, ending: 1, isNew: 1 }`.
    - `needsYou order`: Vikram, Karan, Rahul, then Neha, Asha and Sana, in score order.
    - `greeting at 11:59, 12:00, 16:59 and 17:00`.
    - `week dots skip days before the start`: uses the client starting next week and a client who joined on a Wednesday.
    - The Review Focus tests 1, 2, 3 and 5.

  These canvas numbers must hold. If the harness fixtures give different ones, keep the rules, adjust only those clients' fixture rows, and list every screenshot that changed in the PR.
- [ ] **Step 2: Run** `npx tsx --test scripts/coach-utils-clock.test.ts scripts/coach-roster.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the `now` parameters, `saysNo` and `coach-roster.ts`. Import helpers relatively, with no `@/` imports in `coach-roster.ts`, so tsx runs it.
- [ ] **Step 4: Run the tests.** Expected: PASS. All the existing unit tests still pass.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): clock-safe helpers, denial answers, and the roster model"`

### Task 2: `useCoachRoster` hook and weekly reviews

**Files:**
- Create: `client/src/hooks/useCoachRoster.ts`, `client/src/hooks/useWeeklyReviews.ts`
- Modify:
  - `client/src/pages/CoachClientsPage.tsx`: move its queries and realtime block into the hook. The page keeps working, unchanged.
  - `scripts/dash-shots/fake-supabase.ts`: answer `rpc/mark_weekly_reviewed` and record the write.
  - `scripts/dash-shots/fixtures.ts`: add `weekly_check_in_reviews` rows, with one client already reviewed.

**Interfaces:**
- Consumes: Task 1's `buildRosterEntry`, `rosterCounts` and `readAll`.
- Produces:
  - `useCoachRoster(coachId: string | null): { entries: RosterEntry[]; counts: ReturnType<typeof rosterCounts>; isLoading: boolean; error: unknown }`
  - `useMarkReviewed(): { mark: (clientId: string, upTo: string) => Promise<number>; pendingFor: string | null }`

**Rules:**
- **Queries:** the hook runs the same six queries as the page does today, plus `weekly_check_in_reviews` (`.in('client_id', ids)` through `readAll`). It keeps the page's realtime channel for `daily_check_ins`, `users`, `weekly_check_ins`, `body_measurements` and `weekly_progress_photos`.
- **No realtime for reviews:** `weekly_check_in_reviews` is **not** in the realtime publication, and this phase changes no database. So don't subscribe to it. The reviews query uses `staleTime: 60_000` and `refetchOnWindowFocus: true`, so a review made by an admin shows when the coach comes back to the tab.
- **`mark`:**
  1. Optimistically sets that client's entry to `reviewed` for check-ins up to `upTo`.
  2. Calls the function.
  3. Invalidates the roster and reviews.
  4. Resolves with the number it marked.
- **When `mark` fails:**
  - It rolls the entry back and rejects.
  - Refused by the server (`answered(error)` true, code `42501`): "Only {first name}'s coach or an admin can mark this reviewed."
  - Anything else: "Couldn't mark it reviewed. Check your connection and try again."
- **Fake Supabase:** `rpc/mark_weekly_reviewed` replies with the number of the client's weekly rows up to `p_up_to` that aren't reviewed yet, adds them to `weekly_check_in_reviews`, and can be told to refuse (42501) or drop the connection.

- [ ] **Step 1: Take the before shots.** `npm run dash:shots -- --grep coach-clients`, then copy the images aside.
- [ ] **Step 2: Implement the hooks and the harness handler.** Move the page onto `useCoachRoster` without changing what it renders.
- [ ] **Step 3: Compare the after shots.** Run the same shots. Expected: the images are identical to the before shots.
- [ ] **Step 4: Run all checks and commit.** `git commit -m "feat(coach): roster hook and mark reviewed"`

### Task 3: Today page

**Files:**
- Create: `client/src/pages/CoachTodayPage.tsx`, `client/src/components/coach/NeedsYouCard.tsx`
- Modify:
  - `client/src/App.tsx`: add the route `/coach/today`. The two coach redirects (today `<Redirect replace to="/coach/clients" />`) now go to `/coach/today`. Add `/coach/today` to the check that clears `viewedUserId`.
  - `client/src/components/shell/AppSidebar2.tsx`: Today → `url: "/coach/today"`. Remove the interim comment and `activeFor`.
  - `scripts/dash-shots/`: Today specs.

What it shows (spec §7, canvas "Coach · Today"):
- **Greeting:** `greeting(now, firstName)` in Sora 44/50. Under it, "{n} clients need you today · {m} weekly check-ins to review", or "Everyone's on track today" when both are 0.
- **Four `StatTile`s:** Needs attention, Check-ins to review, Silent 3+ days, Ending in 14 days.
  - Each caption names up to 2 clients, or the oldest check-in's age, or the end date.
  - Each tile links to `/coach/clients?view=attention|to_review|silent|ending`.
- **"Needs you":** `NeedsYouCard`s from `needsYou`, at most 5, then "Show {n} more". Each card shows:
  - Avatar, name, "{package} · {goal}" and the status chip.
  - Reason chips. The review reason uses the brand-soft chip: "Weekly check-in to review · sent {weekday}".
  - Message on WhatsApp, only when `whatsappUrl(phone)` isn't null.
  - The primary action from `primaryAction`:
    - Review check-in → `/clients/:id/feedback`.
    - Renew package → `PackageSelectDialog`.
    - Open client → `/clients/:id/overview`.
  - When the state is `to_review`, a secondary **Mark reviewed** (`mark(id, review.latestAt)`).
    - While it runs, the button reads "Marking…" and is disabled.
    - On success, the review chip goes. The card leaves the queue unless another reason keeps it there.
    - On failure, the card stays, with Task 2's message and Retry.
- **Empty states:**
  - With clients: "Everyone's on track. Nice work." and a link to Clients.
  - With no clients: "No clients yet" and a link to Claim clients.
- **"This week":**
  - Check-ins today: "x of N".
  - Workouts logged: "x of y planned" (the sum of `workoutTarget`).
  - Average nutrition score: `calculateAverageNutrition` over the last 7 days, across the roster.
  - Roster consistency: the average of `calculateOverallConsistency`.
- **"Recent activity":**
  - The latest 5 notifications where `user_id` is the coach, newest first.
  - Each has an icon by `kind`, a relative time, and a link to the client when `data.client_id` is set.
  - With none: "No recent activity".
- **Loading and errors:** skeletons shaped like the tiles and cards while loading. On error, "Couldn't load your clients." with Retry.

- [ ] **Step 1: Build the page and the route changes.**
- [ ] **Step 2: Add the shots.** `/coach/today` at 1440, 1024 and 390, light and dark. Also a coach with 0 clients, a coach whose clients are all on track, and a Mark reviewed on Rahul's card. In that last shot Rahul's review chip goes, and his card stays only if he still has another reason.
- [ ] **Step 3: Run `npm run dash:shots`.** Expected: it matches the canvas Today, the empty states render, and signing in as a coach lands on `/coach/today`.
- [ ] **Step 4: Run all checks and commit.** `git commit -m "feat(coach): Today page"`

### Task 4: Clients page

**Files:**
- Modify: `client/src/pages/CoachClientsPage.tsx` (rewritten on the roster)
- Create, in `client/src/components/coach/`: `RosterTable.tsx`, `RosterCard.tsx`, `WeekDots.tsx`, `WeightSparkline.tsx`, `ClientNotePopover.tsx`
- Delete after the switch: `client/src/components/CoachClientTable.tsx`, `client/src/components/ClientDetailsSheet.tsx`. Only this page uses them.

What it shows (spec §8, canvas "Coach · Clients"):
- **Header:** "Clients" plus "{n} active".
- **Toolbar:**
  - Search by name or email.
  - Sort with `sortEntries`.
  - "Claim clients" with the count of unassigned clients, from the same query as `CoachClaimPage`.
- **Views:** `SegmentedTabs` over `VIEWS` with live counts.
  - The view and sort are kept in `?view=` and `?sort=`.
  - An unknown value falls back to all and attention.
  - The browser's back button walks through view changes.
- **Table:** a plain `<table>` with `th scope` and 64px rows. Columns:
  - **Client:** avatar, name, "{package} · {goal}", and an outlined "New" label. The name is a link to `/clients/:id/overview`, which is how keyboard users open the client.
  - **Status:** chip, with the top reason in a tooltip.
  - **Last check-in:** relative time, or "Never". In warning colour when silent.
  - **This week:** `WeekDots` and "x/y workouts".
    - `WeekDots` has 7 marks: done = ink, missed = sunken, future = outline, before start = dashed.
    - Its accessible name is "Checked in {n} of {d} days so far this week".
  - **Weight, 30 days:** `WeightSparkline` (60×26, ink line, brand last point) and the change, or "Not enough data".
  - **Weekly review:** chip.
  - **Package:** thin bar and "Ends {d MMM}", in warning colour when ending soon, or "No package dates".
  - **Actions:**
    - A note icon (`ClientNotePopover`: read and edit, with the same save and rules as today's note).
    - A menu: Edit package, Unassign (the same confirm and history write as today), and Message on WhatsApp (only with a phone number).
- **Rows:** clicking anywhere on a row opens `/clients/:id/overview`. Clicks on the note and the menu don't.
- **Empty states:**
  - A view with nobody: "Nobody here right now." with a link back to All.
  - A search with no match: "No clients match "{q}"."
- **Under 1024px:** `RosterCard`s with the same facts, one per row.

- [ ] **Step 1: Build it.** Add shots at 1440, 1024 and 390, for every view, light and dark.
- [ ] **Step 2: Check the shots.**
  - No chips wrap at 1440.
  - Horizontal scrolling happens only inside the table box.
  - The cards stack at 390.
  - The Unassign and note shots behave exactly as before.
- [ ] **Step 3: Delete the two replaced components and their imports. Run all checks and commit.** `git commit -m "feat(coach): Clients page with views, status, week dots and weight trend"`

### Task 5: Client Overview tab and Weekly feedback tab

**Files:**
- Create: `client/src/pages/client/OverviewTab.tsx`, `client/src/pages/client/FeedbackTab.tsx`
- Modify:
  - `client/src/pages/client/ClientWorkspace.tsx`: in `TAB_BODIES`, overview → `OverviewTab` and feedback → `FeedbackTab`.
  - `client/src/components/ClientWeeklyFeedbackView.tsx`: restyle it. Each check-in shows its review chip, and an unreviewed one has **Mark reviewed**, which marks it and every older one.

What Overview shows (spec §9, canvas "Client page · Overview"):
- **Weight:** a recharts line over 8 weeks of morning weights. The y-axis is in 1 kg steps, the line is ink, the last point is brand, and there's no legend. Above it: the current kg and "−x kg in 30 days", both from `weightWithChange`.
- **Adherence (4-week averages):** daily check-ins per week (of 7), workouts per week (of the plan's days), and the nutrition score.
- **Latest weekly check-in:**
  - "Week of {d MMMM} · sent {weekday d MMM, time}" and the review chip.
  - The answers:
    - Wins this week = `weekly_wins`.
    - Followed the meal plan = `nutrition_adherence`.
    - Overall feeling · stress = `overall_feeling` · `stress_level`/10.
    - Joint pain · missed sessions = `joint_pain` · `missed_sessions`.
  - Then **Mark reviewed** (`mark(clientId, latest.created_at)`) and "See all weekly check-ins".
- **Current plans:**
  - Training: level, type and days, "Updated {n} days ago", and Edit → training.
  - Meal plan: kcal and protein against the targets, with bars coloured by `targetBand(planned, target).status`, and Edit → nutrition.
  - Supplements: a one-line summary.
- **Today's check-in:** weight, sleep, energy, stress, workout and nutrition. Energy and stress are shown as words (Low, Steady, Good, High) from their 1–10 values, as in the phone app. With none: "No check-in yet today".
- **Progress:** waist change since the first measurement, the last measured date, and the first and latest front photos with `PrivatePhotoThumbnail`. "Open progress" goes to the progress tab.
- **Loading and errors:** skeletons for each card. A card that can't load says so, with Retry, and the other cards still show.

- [ ] **Step 1: Build both tabs.** Add shots for `/clients/<asha>/overview` and `/clients/<asha>/feedback`, light and dark, at 1440 and 390.
- [ ] **Step 2: Test Mark reviewed in the harness.**
  - `mark reviewed clears this and older check-ins`: the fake replies 2, and both chips read "Reviewed".
  - `a refused or offline Mark reviewed puts the chip back`: tell the fake to refuse, then to drop the connection. Each time the chip reads "To review" again and Task 2's message shows with Retry. Retry then succeeds.
- [ ] **Step 3: Run all checks and commit.** `git commit -m "feat(client): Overview tab and weekly feedback with mark reviewed"`

### Finish the phase

- [ ] **Run everything on the branch:** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the full `npm run dash:shots`, twice. Any test that fails only once is flaky: fix it before marking the PR ready.
- [ ] **Write the PR description:**
  - What changed for coaches, in plain words.
  - Before and after shots of Today, Clients, Overview and Weekly feedback.
  - The list of fixture rows changed in Task 1, if any.
  - One line on the denial fix: which answers now count as no.
- [ ] **Mark the PR ready for review.** Don't merge.
