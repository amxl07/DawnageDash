# Running Plan, Part 2: The Client's Screens. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client with a running plan sees their runs, logs each one in under a minute, also without a signal, and reads the coach's reply.

**Architecture:** One hook reads the client's running plans, logs and replies and lays the runs that wait on the phone over them. Runs are saved through the same durable outbox as check-ins (`createAsyncOutbox`). Training gets a third view, a run gets its own page, and Home shows today's run. The rules come from `shared/running-plan.ts`, which the dashboard uses already. The last task turns the feature on for coaches.

**Tech Stack:** Expo and React Native (phone and web from one code), expo-router, TanStack Query with the offline pack, Supabase JS. Tests: jest with Testing Library, and Playwright for the web export.

**Spec:** `docs/superpowers/specs/2026-12-27-running-plan-design.md`, section 4. **How it looks:** `mobile/design-reference/figma-make-running/`, the owner's Figma Make file with a picture of every screen. Read its README first.

## Before you start

- **Part 1 (PR #33) must be on `main`.** If `shared/running-plan.ts` isn't there, stop and say so. Its migration, `sqlmigrationfiles/2026-12-27_22_running_plans.sql`, is applied by the owner's reviewer, not by you.
- Branch `feat/running-plan-client` from the latest `main`. Bring this file and the design reference onto it if `main` doesn't have them.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.** No schema change.
- **The repository is public.** No client names, ids, emails or live counts.
- **A client without a running plan sees nothing new.** Training, Home and every existing test stay as they are for them.
- **The design file is a picture, not code to copy.** Build with `mobile/src/design` (`DesignScreen`, `Surface`, `Segmented`, `PillButton`, `StatusPill`, `DesignSheet`, `Icon`, `Text`) and its tokens. No raw colours (`npm run verify:ui`). Only the v2 design gets this.
- **A logged run is never lost.** It is on the phone before anything is sent, and it stays there until the server has it.
- **What can't be read is never shown as "none" or "missed".**
- **No new dependency.**
- **Works at 320 px, with large text, in dark mode and with Reduce Motion.** Touch targets are 44 pt.
- **Every task ends with** `npm run verify` in `mobile/`.

## Where the design changes, and why

| In the design file | Build this |
|---|---|
| Two controls on top of each other: Strength/Running and Plan/History | One control: **Strength · Running · History** |
| Weeks from Sunday to Saturday | Monday to Sunday, as in the dashboard and the weekly check-in |
| Strength on weekdays in the week strip | The strip shows only runs. Strength is one line, "Strength 2 of 4 this week", in the current week only, because strength plans have no weekdays |
| "Other weeks" with runs of other weeks | Left out. A missed run is reached through its week |
| Every field of Log run is filled in | Every field starts empty, no effort is chosen, and the target is marked |
| One box "min:sec" | Two number boxes, minutes and seconds. A phone's number pad has no colon |
| The effort row is wider than the sheet, and pushes it off the screen | Two rows of five |
| "RPE 4" | "Effort 4" |
| "Saved for this session only", "Demo" texts | Left out |
| "What is Zone 2?" on every run | Only when the type is "Zone 2" |
| No way to correct a run | "Edit run" on a logged run |
| – | "Same effort, faster", the states before the start and after the end, loading, failed and waiting to be sent |

## Review Focus

1. **Logged without a signal, then the app is closed.** The run is there on the next start, says that it waits, and is sent once. Test: Task 1, `offline, closed, opened again`.
2. **The answer to a save gets lost.** The phone sends it again and must not make a second run or an error. Test: Task 1, `sent twice`.
3. **The coach has changed or removed the run meanwhile.** The log still saves, with what the client saw. Test: Task 1, `a run that left the plan`.
4. **The same run is logged on the phone and on the web.** The later save wins, with one log. Test: Task 1, `logged on two devices`.
5. **A client edits a run after the coach replied.** The reply stays. Test: Task 3, `edit after a reply`.

---

### Task 1: Read, save, and send later

**Files:**
- Create in `mobile/src/features/running/`: `runOutbox.ts`, `persistRun.ts`, `useRunning.ts`, `run-id.ts`, each with its test
- Modify: `mobile/src/hooks/useOutboxFlusher.ts`, `mobile/src/lib/gym-pack.ts`, `mobile/src/hooks/usePackData.ts`, `mobile/src/lib/diagnostics.ts` (the area `run`)

**Interfaces:**

```ts
// persistRun.ts
export type RunInput = Omit<RunLog, 'created_at' | 'updated_at'>;   // id and planned are made once, when the sheet opens
export function persistRun(input: RunInput): Promise<string>;       // the id of the row that now holds this run

// runOutbox.ts
export type RunOutboxItem = { id: string; userId: string; run: RunInput; queuedAt: number; revision?: number; failure?: DeliveryFailure };
export function saveRun(userId: string, run: RunInput): Promise<OutboxSaveResult<string>>;
export function flushRunOutbox(userId: string): Promise<number>;
export function readRunOutbox(userId: string): Promise<RunOutboxItem[]>;

// useRunning.ts
export type ShownLog = RunLog & { delivery: 'synced' | 'queued' | 'blocked' };
export function useRunning(): {
  state: 'loading' | 'error' | 'none' | 'ready';      // none: no running plan at all
  plan: RunningPlan | null;                            // the active one, else the newest
  earlier: RunningPlan[];
  logs: ShownLog[];                                    // of every plan; what waits on the phone lies over what was read
  replies: Map<string, string>;                        // by run log id
  refresh: () => void;
};
```

**Rules:**
- **`persistRun`** inserts the row. On `23505` (this id, or this planned run, is there already) it updates the row of that `plan_id` and `run_id` instead. The update sends only `date`, `distance_km`, `duration_seconds`, `average_heart_rate`, `effort`, `pain`, `pain_where` and `notes`, because the database allows no other column.
- **One target per planned run:** user, plan and run id. A run that is edited while it waits keeps its log id.
- **Ids** are v4 uuids: `globalThis.crypto.randomUUID` where it exists, else made in `run-id.ts`. The phone's engine has none.
- **Reads:** `['running', userId, 'plans' | 'logs' | 'replies']`, each with every row of the client. Numbers from the database may arrive as text. The three keys go into the offline pack, and `usePackData` keeps them fetched.
- **After a delivery** `['running', userId]` and `['userProfile', userId]` are read again, because a first run can start the program.
- The flusher sends runs where it sends check-ins and workouts.

- [ ] **Step 1: Write the failing tests:** `sent twice` (insert, 23505, one update, no error); `a run that left the plan` (only the insert, with its own `planned`); `logged on two devices` (the update names plan and run, not the id); `offline, closed, opened again` (storage kept, a new module, `readRunOutbox` has it, `flushRunOutbox` returns 1 and then 0); `refused for good` stays with its failure; `the pack keeps the three reads and nothing else about running`; `what waits lies over what was read`; `a failed read isn't "none"`.
- [ ] **Step 2: Run** `npx jest src/features/running src/lib/gym-pack`. Expected: FAIL. **Step 3: Implement. Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): running plans are read, and runs saved, with or without a signal"`

### Task 2: Training, Running

**Files:**
- Create in `mobile/src/features/running/v2/`: `RunningView.tsx`, `WeekChips.tsx`, `WeekStrip.tsx`, `RunCard.tsx`, `FasterCard.tsx`; and `mobile/src/features/running/running-model.ts`
- Modify: `mobile/src/features/training/training-navigation.ts`, `mobile/src/features/training/v2/TrainingScreenV2.tsx`, `mobile/src/features/home/v2/HomeScreenV2.tsx` (only the shared count), `mobile/app/(app)/(tabs)/plans.tsx`, `mobile/src/design/Icon.tsx` (the shoe, `run`)
- Test: beside each file

**Interfaces:**

```ts
export type TrainingView = 'plan' | 'running' | 'history';       // ?view=running
// running-model.ts, pure
export type RunItem = { run: PlannedRun; week: number; date: string; state: RunState; log: ShownLog | null; reply: string | null };
export function weekItems(plan: RunningPlan, week: number, logs: ShownLog[], replies: Map<string, string>, today: string): RunItem[];
export function todaysRun(plan: RunningPlan | null, logs: ShownLog[], today: string): RunItem | null;    // null once it is logged
/** Average pace of the Zone 2 runs per week, oldest first; [] with fewer than two such weeks. */
export function easyPaces(logs: ShownLog[]): { week: number; secondsPerKm: number }[];
```

**What it shows** (pictures `r3`, `r4` and `r9`):
- **The control** has "Running" only when `useRunning` is `ready`. `?view=running` without a plan opens Strength.
- **Top:** "Week 3 of 8", or "Starts Monday 4 January", or "Plan complete" with the runs done and the kilometres, or "Your coach ended this plan". Then the bar and the week chips. The current week is open, and is scrolled into view.
- **The strip,** Monday to Sunday, with the shoe on the run days.
- **The week's numbers** from `weekFacts`, with the minutes. The target beside the average effort only when every run of the week has the same one. In the current week also the strength line, with the same count as "sessions into this week" on Home (`goal` in `HomeScreenV2.tsx`). Move that count into one function that both use.
- **The coach's note for the week,** when there is one.
- **A card per run,** by day: the title "Run 1 · Tuesday", the state (Done, Today, To do, Missed, Not done), the type and target, and when logged the time, distance, pace and effort. "Log run" as the large button on today's run, or on the next one when today has none; "Log it anyway" on a missed one; "Log run" as text on another run of the current week. The chips "Coach replied" and "Pain reported". A run that left the plan stands last.
- **A run that waits:** "Saved on this phone. It will be sent when you're online." **One that was refused:** "This run couldn't be sent", with "Try again". Its values stay.
- **"Same effort, faster":** bars per week, with "Your Zone 2 pace: 6:52 → 6:38 /km". When the newest isn't faster than the first, only the paces and no praise.
- **"Earlier plans"** at the end, each opening the same view to read only.
- Loading is a skeleton. A failed first read is a `StateCard` with "Try again".

- [ ] **Step 1: Write the failing tests:** `without a plan Training is as before` (two options, the same tree); the three options with one; `weekItems` for each state; `todaysRun` is null once logged, also when it only waits; `easyPaces` ignores other types and needs two weeks; before the start, complete and ended; the coach's note; queued and refused; the failed read; a run that left the plan.
- [ ] **Step 2: Run** `npx jest src/features/running src/features/training`. Expected: FAIL. **Step 3: Implement. Step 4: Run it again.** Expected: PASS, with the older tests unchanged.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): the running plan in Training"`

### Task 3: One run, and logging it

**Files:**
- Create: `mobile/app/(app)/run.tsx`, and in `mobile/src/features/running/v2/`: `RunScreen.tsx`, `LogRunSheet.tsx`, `EffortPicker.tsx`; and `mobile/src/features/running/run-form.ts`
- Modify: `mobile/app/(app)/_layout.tsx` (a v2 subpage)
- Test: beside each file

**Interfaces:**

```ts
// run-form.ts, pure. Fields are what was typed.
export type RunForm = { date: string; km: string; minutes: string; seconds: string; heartRate: string; effort: number | null; pain: Pain; painWhere: string; notes: string };
export function readRunForm(form: RunForm): { ok: true; values: Pick<RunLog, 'date' | 'distance_km' | 'duration_seconds' | 'average_heart_rate' | 'effort' | 'pain' | 'pain_where' | 'notes'>; odd: boolean } | { ok: false; problems: Partial<Record<keyof RunForm, string>> };
/** The days a run can be logged on: from the Monday of its week to today, newest first. */
export function runDays(plan: RunningPlan, week: number, today: string): string[];
```

**The run's page** (pictures `r5` and `r8`), `/run?plan=…&run=…`:
- **Not logged:** type, target, intensity when there is one, target effort with the ten bars and what it feels like, the coach's note, "Last time" (the newest earlier run of the same type), "What is Zone 2?" for that type. "Log this run" stays in reach at the bottom, and isn't there in a week that hasn't begun.
- **Logged:** planned beside done, from the log's own copy; pain; notes; "Runs 2 of 2 this week"; the coach's reply, or "Your coach will see this run."; "Edit run".

**Log run** (pictures `r6` and `r7`), a `DesignSheet`:
- **Date:** today, or the planned day when its week is over. Tapping it lists `runDays`.
- **Distance** takes "4.2" and "4,2". **Time** is minutes and seconds; empty seconds are 0, and minutes may go over 59. **The pace** appears while typing.
- **"How hard was it?"** in two rows of five with 44 pt buttons, "Comfortable" and "Max effort" at the ends, the target marked and named in the label.
- **Pain:** No or Yes. Yes needs mild, moderate or severe; "Where?" is optional, at most 200 characters.
- **Heart rate** (40 to 230) and **notes** (at most 2,000 characters) are optional.
- **Save run** checks distance 0.1 to 100 km, time 1 minute to 10 hours and an effort. Each problem is said at its field and read aloud. An odd pace asks once "Check distance or time": "It's right, save" or "Change it".
- **After saving** the page shows the logged run: "Nice and easy." when the effort is at most the target and there is no pain, else "Run recorded.", and with pain "Your coach will see that it hurt." Without a signal: "Saved on this phone. It will be sent when you're online."
- **Closing the sheet with something typed** asks "Discard this run?".

- [ ] **Step 1: Write the failing tests:** `readRunForm` for "4,2", "4.2", "0", "abc", 65 minutes, 60 seconds, a heart rate of 20, no effort, pain without a degree; the odd pace at 2:59 and 12:01; `runDays`; nothing is filled in and nothing chosen at the start; save sends one `saveRun` with `planned` as it was shown; `edit after a reply` keeps the id and the reply; the discard question; the page before its week; a run id that doesn't exist says so and leads back.
- [ ] **Step 2: Run** `npx jest src/features/running`. Expected: FAIL. **Step 3: Implement. Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): one run, its log and the coach's reply"`

### Task 4: Home, notifications and the export

**Files:**
- Modify: `mobile/src/features/home/v2/HomeScreenV2.tsx`, `mobile/src/features/home/v2/HomeView.tsx`, `mobile/src/hooks/useNotificationRouting.ts`, `mobile/src/hooks/useNotificationRouting.web.ts`, `mobile/src/features/account/exportMyData.ts`
- Test: beside each file

**Rules:**
- **Home:** under the next session a card "Today's run", with the type, the target and "Log run", which opens the run's page. It goes away once the run is logged, also when it only waits. While the plan is read, or when that failed, there is no card.
- **The notice that the coach updated the plan** opens Training as now. It comes for a running plan already, from the database.
- **A tap on a notification** with `url` `/plans` and `view` `running` opens Running. Other values of `view` are ignored.
- **"Export my data"** has `running_plans`, `run_logs` and `run_replies`. The replies have `client_id` instead of `user_id` and `run_log_id` instead of `id`.

- [ ] **Step 1: Write the failing tests:** the card with a run today, without one, and once logged; both notification cases; the export asks for the three tables with the right columns, page by page.
- [ ] **Step 2: Run** `npx jest src/features/home src/hooks src/features/account`. Expected: FAIL. **Step 3: Implement. Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): today's run on Home, and runs in the export"`

### Task 5: The whole way in a browser, and turning it on

**Files:**
- Modify: `mobile/e2e/web/fake-supabase.ts`, `client/src/lib/running.ts`, `scripts/running-view.test.ts`, `scripts/dash-shots/running.spec.ts`, `scripts/dash-shots/running-editor.spec.ts`, `docs/superpowers/specs/2026-12-27-running-plan-design.md`
- Create: `mobile/e2e/web/running.spec.ts`

- [ ] **Step 1: Write the browser tests** at 390 and 320 px: a client with a plan goes from Home to the run, logs it, and sees it done; without a connection the run waits, and is sent when the connection is back; without a plan nothing about running is on Home or Training; nothing scrolls sideways, with the sheet open too.
- [ ] **Step 2: Run** `npm run web:export:smoke && npx playwright test` in `mobile/`. Expected: PASS.
- [ ] **Step 3: Turn it on:** `RUNNING_LIVE = true`. The dashboard's tests that expect the hidden switch and "Clients can't see running plans yet." now expect the switch on every Training tab, and no such line. Next to Publish it says: "Clients see it in the web app. The phone app shows it from its next version on."
- [ ] **Step 4:** In the spec, section 4: replace the first paragraph with a pointer to the design reference and to this plan's table of changes.
- [ ] **Step 5: Commit.** `git commit -m "feat: running plans are on for coaches and clients"`

### Finish

- [ ] In `mobile/`: `npm run verify`, the web export and every Playwright test. In the root: `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the full `npm run dash:shots`. Fix a test that fails even once.
- [ ] PR description: what a client can do, and pictures at 390 in light and dark next to the design's: Running, one run, Log run with pain, the logged run with a reply, Home. Say that no migration is needed, and that the phone app needs a new version.
- [ ] Mark the PR ready. Wait until GitHub's checks are green. Don't merge.

## Not in this plan

- The run timer, GPS, a watch, miles, runs that aren't in the plan, deleting a logged run.
- The old design (v1).
- The meal logger and the coach profile. They get their own designs and plans.
