Superseded by 2026-12-23-dashboard-phase-3-today-and-clients.md.

# Dashboard Plan B: Coach Today, Clients and the Client Overview — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give coaches a home that shows who needs them today, a calmer client list, and a client Overview tab with "Mark reviewed".

**Architecture:**
- One pure module turns the data the coach page already loads into a per-client summary (status, reasons, review state, this week, weight trend, package), and it's unit-tested.
- One hook loads that data once, with the existing realtime refresh.
- Today, Clients and the Overview tab are views over it.
- Weekly reviews use migration 18's table and `mark_weekly_reviewed`.

**Tech Stack:** As Plan A. Runs after Plan A Tasks 1–5 and Task 7's owner gate.

**Spec:** `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md` §7–9. Visual reference: the canvas artboards "Coach · Today", "Coach · Clients" and "Client page · Overview".

## Global Constraints

Plan A's Global Constraints apply in full. In addition:
- The attention rules stay as `calculateAttentionScore` in `client/src/lib/coach-utils.ts` (level high → **Needs attention**, medium → **Watch**, low → **On track**). Do not change the scores.
- "Silent" is no daily check-in for 3 or more days. "Ending soon" is a package end within 14 days. "New" is joined within 14 days.
- Weeks start on Monday, in the coach's browser timezone.

## Review Focus

1. **A client with no check-ins at all, or no package dates.** The row must render "Never" or "No package dates", never "NaN days ago" or a crash. Test: Task 1, `entry for a client with no records`.
2. **A coach with 0 clients.** Today shows "No clients yet" with a link to Claim clients, and the tiles show 0. Test: Task 1, `counts for an empty roster`. The shot fixture adds an empty coach.
3. **Two weekly check-ins arrive before the coach reviews.** One "Mark reviewed" clears both; a check-in that arrives after it stays "To review". Test: Task 1, `review state uses the newest check-in and reviews up to it`.
4. **A client whose package started in the future, or who joined mid-week.** The days before they started show as "before start", not missed. Test: Task 1, `week dots skip days before the start`.
5. **The weight trend with one point, or none.** It shows "Not enough data", not "+0.0 kg". Test: Task 1, `weight change needs two points`.

---

### Task 1: Roster model (pure)

**Files:**
- Create: `client/src/lib/coach-roster.ts`, `scripts/coach-roster.test.ts`, `scripts/fixtures/roster.ts` (rows for the 8 canvas clients, plus one empty client)

**Interfaces (Produces):**

```ts
export type ClientStatus = 'attention' | 'watch' | 'on_track';
export type ReviewState = 'to_review' | 'reviewed' | 'overdue' | 'none';
export type DayMark = 'done' | 'missed' | 'future' | 'before_start';
export interface RosterInput { client: ClientRow; checkIns: CheckInRow[]; weekly: WeeklyRow[]; measurements: DatedRow[];
  photos: DatedRow[]; reviewedIds: Set<string>; note: string | null; today: Date }
export interface RosterEntry {
  id: string; name: string; initials: string; packageName: 'Elite' | 'Standard' | 'Beginner'; goal: string | null;
  status: ClientStatus; score: number; reasons: string[];
  lastCheckIn: string | null; daysSinceCheckIn: number | null; silent: boolean;
  week: { days: DayMark[]; checkIns: number; workouts: number; workoutTarget: number };
  weight: { points: { date: string; kg: number }[]; change30d: number | null };
  review: { state: ReviewState; daysSince: number | null; latestId: string | null; latestAt: string | null; label: string };
  pkg: { progress: number; endDate: string | null; endingSoon: boolean };
  isNew: boolean; hasPlan: boolean; note: string | null;
}
export function buildRosterEntry(input: RosterInput): RosterEntry;
export function rosterCounts(e: RosterEntry[]): { all: number; attention: number; watch: number; toReview: number; silent: number; ending: number; isNew: number };
export const VIEWS: readonly ['all', 'attention', 'watch', 'to_review', 'silent', 'ending', 'new'];
export function filterView(e: RosterEntry[], view: typeof VIEWS[number]): RosterEntry[];
export function needsYou(e: RosterEntry[]): RosterEntry[];   // attention, watch, to_review or ending; score desc, then name
export function primaryAction(e: RosterEntry): { kind: 'review' | 'renew' | 'open'; label: 'Review check-in' | 'Renew package' | 'Open client' };
export function greeting(now: Date, firstName: string): string; // "Good morning, Riya" before 12, afternoon before 17, else evening
```

**Rules:**
- **Reasons:** reword `calculateAttentionScore`'s reasons with specifics, in this order:
  - "Joint pain: {text}"
  - "Missed sessions: {text}"
  - "Recovery: {text}"
  - "No check-in in {n} days"
  - "Checked in on {x} of the last 10 days" (when compliance < 50%)
  - "No measurements in {n} days"
  - "No progress photos yet" / "No progress photos in {n} days"
- **Review state:**
  - `to_review`: the newest weekly check-in is ≤ 14 days old and unreviewed. Label "To review".
  - `overdue`: otherwise, when the newest is > 10 days old or there's none and the client joined > 14 days ago. Label "Overdue · {n} days".
  - `reviewed`: the newest is reviewed. Label "Reviewed".
  - `none`: no check-in and joined ≤ 14 days ago. Label "None yet".
- **Package:** progress = elapsed ÷ total days, clamped to 0–1. The end date is start + duration months.
- **Weight:** points = morning weights from the last 30 days, by date. `change30d` = last − first when there are 2+ points, otherwise null.

- [ ] **Step 1: Write the failing tests** with the fixture clients:
  - `Vikram needs attention with joint pain first`: status attention, `reasons[0] === 'Joint pain: Left knee, sharp on squats'`, daysSinceCheckIn 6, silent, review overdue "Overdue · 12 days".
  - `Rahul is watch and to review`.
  - `Neha is on track and ending soon` (endDate 2026-12-24).
  - `Arjun is new with no plan and review none`.
  - `counts match the canvas`: `{ all: 8, attention: 2, watch: 1, toReview: 4, silent: 3, ending: 1, isNew: 1 }`.
  - `needsYou order`: Vikram, Karan, Rahul, then Neha, Asha and Sana, in score order.
  - Plus the five Review Focus tests above.
- [ ] **Step 2: Run them.** `npx tsx --test scripts/coach-roster.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `coach-roster.ts`.** Reuse the `coach-utils.ts` helpers. Import them relatively so tsx runs it, and make no `@/` imports in this file.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(coach): roster model — status, reasons, review state, week, weight, package"`

### Task 2: `useCoachRoster` hook and weekly reviews

**Files:**
- Create: `client/src/hooks/useCoachRoster.ts`, `client/src/hooks/useWeeklyReviews.ts`
- Modify: `client/src/pages/CoachClientsPage.tsx` (move its queries and realtime block into the hook; the page keeps working)

**Interfaces:**
- Produces:
  - `useCoachRoster(coachId: string | null): { entries: RosterEntry[]; counts; isLoading; error }`. It runs the same six queries as today plus `weekly_check_in_reviews`, with the same realtime invalidation, and adds `weekly_check_in_reviews` to it.
  - `useMarkReviewed(): (clientId: string, upTo: string) => Promise<number>`. It calls `rpc('mark_weekly_reviewed', { p_client, p_up_to })` and invalidates the roster and reviews.

- [ ] **Step 1: Implement the hook.** Then check that `/coach/clients` shots are unchanged (`npm run dash:shots -- --grep coach-clients`).
- [ ] **Step 2: Run all checks and commit.** `git commit -m "feat(coach): roster hook and mark-reviewed"`

### Task 3: Today page

**Files:**
- Create: `client/src/pages/CoachTodayPage.tsx`
- Modify: `client/src/App.tsx` (add the route `/coach/today`; coaches and admins-viewing-a-coach land there), the Plan A sidebar (Today → `/coach/today`)

What it shows (spec §7, canvas "Coach · Today"):
- **Greeting:** `greeting(now, firstName)` (Sora 44/50), then "{n} clients need you today · {m} weekly check-ins to review".
- **Four `StatTile`s:** Needs attention, Check-ins to review, Silent 3+ days, Ending in 14 days. Each caption names up to 2 clients, or the oldest check-in age, or the end date. Each links to `/coach/clients?view=attention|to_review|silent|ending`.
- **"Needs you":** cards from `needsYou`, at most 5, then "Show {n} more". Each card shows:
  - Avatar, name, "{package} · {goal}" and the status chip.
  - Reason chips. The review reason uses the brand-soft chip: "Weekly check-in to review · sent {weekday}".
  - Message (WhatsApp) and the primary action:
    - Review check-in → `/clients/:id/feedback`.
    - Renew package → `PackageSelectDialog`.
    - Open client → `/clients/:id/overview`.
- **Empty state:** "Everyone's on track. Nice work." with a link to Clients. With no clients: "No clients yet" and a link to Claim clients.
- **"This week":**
  - Check-ins today "x of N".
  - Workouts logged "x of y planned" (the sum of `workoutTarget`).
  - Average nutrition score (last 7 days, roster).
  - Roster consistency (`calculateOverallConsistency` average).
- **"Recent activity":** the latest 5 of the coach's notifications, each with an icon by kind and a relative time, linking to the client when `data.client_id` is set.

- [ ] **Step 1: Build the page.** Add `/coach/today` to the shots, plus an empty-coach shot.
- [ ] **Step 2: Run `npm run dash:shots`.** Expected: it matches the canvas Today, with the empty states rendered.
- [ ] **Step 3: Run all checks and commit.** `git commit -m "feat(coach): Today page"`

### Task 4: Clients page

**Files:**
- Modify: `client/src/pages/CoachClientsPage.tsx` (rewritten on the roster)
- Create: `client/src/components/coach/RosterTable.tsx`, `RosterCard.tsx`, `WeekDots.tsx`, `WeightSparkline.tsx`, `ClientNotePopover.tsx`
- Delete after the switch: `client/src/components/CoachClientTable.tsx`, `client/src/components/ClientDetailsSheet.tsx`

What it shows (spec §8, canvas "Coach · Clients"):
- **Header:** "Clients" plus "{n} active", search (name or email), and "Claim clients" with a count of unassigned clients (the same query as `CoachClaimPage`).
- **Views:** `SegmentedTabs` with live counts, reflected in `?view=`. Sort by Attention (default), Name, Last check-in or Package end.
- **Table** (plain `<table>`, `th scope`, 64px rows), with these columns:
  - **Client:** avatar, name, "{package} · {goal}", and an outlined "New" label.
  - **Status:** chip, with the top reason in a tooltip.
  - **Last check-in:** relative, in warning colour when silent.
  - **This week:** `WeekDots` (7 marks: done = ink, missed = sunken, future = outline, before start = dashed) and "x/y workouts".
  - **Weight, 30 days:** `WeightSparkline` (60×26, ink line, brand last point) and the change, or "Not enough data".
  - **Weekly review:** chip.
  - **Package:** thin bar and "Ends {d MMM}", in warning colour when ending soon.
  - **Actions:** note icon (popover read and edit, same save as today) and a menu (Edit package, Unassign, Message on WhatsApp).
- **Rows:** clicking a row opens `/clients/:id/overview`.
- **Under 1024px:** `RosterCard`s with the same facts.

- [ ] **Step 1: Build it.** Shots at 1440, 1024 and 390.
- [ ] **Step 2: Check.** No wrapped chips at 1440, horizontal scroll only inside the table box, and the cards stack at 390.
- [ ] **Step 3: Delete the two replaced components and their imports. Run all checks and commit.** `git commit -m "feat(coach): Clients page with views, status, week dots and weight trend"`

### Task 5: Client Overview tab and Weekly feedback tab

**Files:**
- Create: `client/src/pages/client/OverviewTab.tsx`, `client/src/pages/client/FeedbackTab.tsx`
- Modify: `client/src/pages/client/ClientWorkspace.tsx` (overview → `OverviewTab`, feedback → `FeedbackTab`), `client/src/components/ClientWeeklyFeedbackView.tsx` (restyle; each check-in shows its review chip and a "Mark reviewed" button)

What Overview shows (spec §9, canvas "Client page · Overview"):
- **Weight:** recharts line over 8 weeks of morning weights. The y-axis is in 1 kg steps, the line is ink, the last point is brand, and there's no legend. Above it, the current kg and "−x kg in 30 days".
- **Adherence (4-week averages):** daily check-ins per week (of 7), workouts per week (of the plan's days), and the nutrition score.
- **Latest weekly check-in:** "Week of {d MMMM} · sent {weekday d MMM, time}", the review chip, and the answers:
  - Wins this week = `weekly_wins`.
  - Followed the meal plan = `nutrition_adherence`.
  - Overall feeling · stress = `overall_feeling` · `stress_level`/10.
  - Joint pain · missed sessions.
  - Then **Mark reviewed** = `useMarkReviewed()(clientId, latest.created_at)`, and "See all weekly check-ins".
- **Current plans:**
  - Training: level, type and days, "Updated {n} days ago", Edit → training.
  - Meal plan: kcal and protein against targets with bars (`targetBand` colours), Edit → nutrition.
  - Supplements: a one-line summary.
- **Today's check-in:** weight, sleep, energy, stress (the words Low/Steady/Good/High from the 1–10 values, as in the phone app), workout and nutrition. Or "No check-in yet today".
- **Progress:** waist change since the first measurement, the last measured date, and the first and latest front photos with `PrivatePhotoThumbnail`. "Open progress" goes to the progress tab.

- [ ] **Step 1: Build both tabs.** Shots for `/clients/<asha>/overview` and `/feedback`.
- [ ] **Step 2: Test Mark reviewed in the harness.** The `rpc/mark_weekly_reviewed` echo returns 1. Afterwards the chip reads "Reviewed" (optimistic update, then invalidate).
- [ ] **Step 3: Run all checks and commit.** `git commit -m "feat(client): Overview tab and weekly feedback with mark reviewed"`
