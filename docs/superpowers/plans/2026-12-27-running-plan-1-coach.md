# Running Plan, Part 1: Database and Coach Dashboard. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coach makes a client's running plan in the dashboard, sees each logged run beside what was planned, and replies to it.

**Architecture:** Migration 22 adds three tables: `running_plans` (one row per plan, its weeks as one JSON list), `run_logs` (one row per logged run) and `run_replies`. The rules both apps need (weeks, dates, states, pace, checks) are pure functions in `shared/running-plan.ts`. The client page's Training tab gets a second view, Running. A logged run counts wherever a workout says that someone is a current client.

**Tech Stack:** Postgres with row security (Supabase), React 18, wouter, TanStack Query, date-fns, Tailwind. Tests: `tsx --test`, the Playwright shots, and `scripts/db-tests` on a throwaway Postgres.

**Spec:** `docs/superpowers/specs/2026-12-27-running-plan-design.md`, approved by the owner on 27 December 2026. It is on the branch `docs/running-plan-design`, and so is this plan. This plan covers its sections 5, 6 and 7.1. The client's screens are Part 2.

## Before you start

- Branch `feat/running-plan-coach` from the latest `main`. Bring the spec and this file onto it if `main` doesn't have them.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.
- **Migration 22 goes onto the live database before this PR is merged.** The coach's Clients page, Today and the admin pages read `run_logs` from then on, and they show nothing when one read fails. The reviewer applies it, after a backup and the owner's OK. Say this at the top of the PR.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.** SQL is tested only on the throwaway local Postgres.
- **The repository is public.** No client names, ids, emails or live counts in code, tests, commits or the PR.
- **Clients can't see running plans until Part 2 is live.** So `RUNNING_LIVE = false` hides the switch. The address `?view=running` works for those who type it.
- **Kilometres only.** Weeks run from Monday to Sunday.
- **A logged run is never lost and never rewritten.** Its log keeps a copy of what was planned.
- **One rule for "current client".** Runs join the workouts that `stageOf` gets. `stageOf`, `standingOf` and `calculateAttentionScore` stay as they are.
- **No new dependency. Tokens only, never raw colours.** 44px touch targets on phones. Reuse `Section`, `SegmentedTabs`, `CARD`, `CardError`, `StatusChip`, `AlertDialog`.
- **What can't be read is never shown as "none".** It says so, with Retry.
- **Every task ends with** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the shots of the pages it touched.

## Review Focus

1. **The client logs a run while the coach is editing the plan.** The save must not remove or change that run. Tests: Task 1 `a logged run can't be changed`, Task 5 `a run logged meanwhile`.
2. **The connection drops while a new plan replaces an old one.** The client keeps exactly one active plan. Test: Task 1 `a new plan ends the old one, or nothing happens`.
3. **"Copy week 1" in the middle of a plan.** Weeks with logged runs keep them. Tests: Task 2 `copyWeek keeps logged runs`, Task 5 `copy a week`.
4. **A run was logged from an older copy of the plan**, and the coach has taken it out since. It is still shown. Tests: Task 1 `a run that left the plan`, Task 4 `a run no longer in the plan`.
5. **A client changes coach.** The new coach sees the plan, the logs and the old replies. The old coach sees nothing. Test: Task 1 `another coach`.

---

### Task 1: Migration 22

**Files:**
- Create: `sqlmigrationfiles/2026-12-27_22_running_plans.sql`, `sqlmigrationfiles/rollback/2026-12-27_22_running_plans.rollback.sql`, `docs/review/2026-12-27-migration-22-runbook.md`, `scripts/db-tests/running-plans.mjs`
- Modify: `scripts/db-tests/permissions.mjs`, `scripts/db-tests/local-supabase-stub.sql` (only if the test needs it)

**Interfaces: the tables**, as they must be:

```sql
create table if not exists public.running_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  created_by uuid default auth.uid() references public.users (id) on delete set null,
  first_monday date not null check (extract(isodow from first_monday) = 1),
  weeks jsonb not null check (public.running_weeks_ok(weeks)),
  status text not null default 'active' check (status in ('active', 'ended')),
  ended_on date,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists running_plans_one_active on public.running_plans (user_id) where status = 'active';

create table if not exists public.run_logs (
  id uuid primary key,                       -- made on the phone, so sending it twice can't make two
  user_id uuid not null references public.users (id) on delete cascade,
  plan_id uuid not null references public.running_plans (id) on delete cascade,
  run_id uuid not null,                      -- the planned run's id inside weeks
  week_number smallint not null check (week_number between 1 and 24),
  planned jsonb not null check (jsonb_typeof(planned) = 'object'),   -- the run as the client saw it
  date date not null,
  distance_km numeric(5,2) not null check (distance_km between 0.1 and 100),
  duration_seconds integer not null check (duration_seconds between 60 and 36000),
  average_heart_rate smallint check (average_heart_rate between 40 and 230),
  effort smallint not null check (effort between 1 and 10),
  pain text not null default 'none' check (pain in ('none', 'mild', 'moderate', 'severe')),
  pain_where text check (char_length(pain_where) <= 200),
  notes text check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, run_id)
);

create table if not exists public.run_replies (
  run_log_id uuid primary key references public.run_logs (id) on delete cascade,
  client_id uuid not null references public.users (id) on delete cascade,
  coach_id uuid default auth.uid() references public.users (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

Index `run_logs (user_id, date)`, `running_plans (user_id)` and `run_replies (client_id)`.

**The functions:**

- **`running_weeks_ok(weeks jsonb) returns boolean`**, immutable, empty `search_path`. False, never an error, unless all of this holds:
  - a list of 1 to 24 weeks, and at least one run in all;
  - a week has `note` (null, or text of at most 500 characters) and `runs` (a list of at most 7);
  - a run has `id` (a uuid, once in the whole plan), `day` (a whole number from 1 for Monday to 7, once in its week), `type` (1 to 40 characters, not blank), **exactly one** of `minutes` (a whole number from 1 to 600) and `km` (0.1 to 100), `intensity` (null or at most 100 characters), `effort` (null or a whole number from 1 to 10) and `note` (null or at most 500 characters).
- **`start_running_plan(p_client uuid, p_first_monday date, p_weeks jsonb) returns public.running_plans`**, as the caller (`security invoker`). It ends the client's active plan and adds the new one, both or neither. Refused with `42501` unless the caller is the client's coach or an admin; mind the null that `is_admin()` gives, as `mark_weekly_reviewed` does.
- **A trigger before an update of `running_plans`:** `revision` goes up by one and `updated_at` is now. `user_id` and `created_at` keep their values. In an ended plan `first_monday`, `weeks`, `status` and `ended_on` can't change (`55000`). Ending sets `ended_on` to the day in UTC. **`created_by` may always become null:** deleting a coach's account does that to every plan they made, ended ones too, and it must not be refused or undone. When a run that has a log would change, move to another week or go away, or `first_monday` would change while the plan has any log, it is refused with `55000`.
- **A trigger before an update** of `run_logs` and `run_replies` sets `updated_at`.
- **`notify_coach_run()`**, after an insert into `run_logs`: a row in `notifications` for the client's coach, kind `run_logged`.
  - Title "{name} logged a run", or with pain "{name} reported pain on a run ({pain})". The name falls back to "A client", as in `notify_coach_weekly_check_in`.
  - Data: `client_id`, `run_log_id` and `url` = `/clients/{client}/training?view=running&run={run_id}`. Dedupe key `run:{log id}`.
  - Also after an update from no pain to pain, with the pain title and the key `run-pain:{log id}`.
- **`notify_client_run_reply()`**, after an insert into `run_replies`: for the client, kind `run_reply`, title "Your coach replied about your run", data `url` = `/plans`, `view` = `running` and `run_log_id`, key `run-reply:{log id}`.
- **Reused:** `notify_client_plan_updated` after an insert or update of `running_plans` when `status` is `active`. `start_program_on_first_workout` after an insert into `run_logs`.
- No trigger function may be called through the API: revoke `execute`, as migration 20 does. `start_running_plan` is for `authenticated` only.

**Who may do what** (row security on, everything revoked from `anon`):

| Table | Read | Insert | Update | Delete |
|---|---|---|---|---|
| `running_plans` | the client, their coach, admin | coach, admin | coach, admin | nobody |
| `run_logs` | the client, their coach, admin | the client, for a plan of their own | the client, the same check | nobody |
| `run_replies` | the client, their coach, admin | the coach, as themselves, for a log of that client | the coach, as themselves | the coach |

Add `run_logs` to the publication `supabase_realtime`, if it isn't in it.

- [ ] **Step 1: Write the failing tests** in `running-plans.mjs`, each write as the signed-in person, in the way `first-workout-start.mjs` does it:
  - `the shape`: a good plan of 8 weeks with 2 runs is accepted. Each of these is refused: no weeks, 25 weeks, no run at all, two runs on one day, the same id twice, day 0 and day 8, a blank type, both minutes and km, neither, 0 minutes, effort 11, `weeks` as an object, a run without `id`.
  - `first_monday must be a Monday`.
  - `a new plan ends the old one, or nothing happens`: after `start_running_plan` twice there is one active plan, and the first has `ended_on`. With a bad second plan the first is still active and unchanged.
  - `a logged run can't be changed`: removing it, changing its minutes, and moving it to another week are refused with 55000. Changing another run in the same week works, and `revision` goes from 1 to 2.
  - `an old revision changes nothing`: an update with `revision = 1` after the change matches 0 rows.
  - `an ended plan can't be changed`.
  - `a run that left the plan`: a log for a run id that the plan no longer has is accepted.
  - `sent twice`: the same log id again is refused with 23505, and so is another id for the same run.
  - `limits`: 0.05 km, 101 km, 59 seconds, heart rate 231, effort 0 and pain "bad" are refused.
  - `who may do what`: every cell of the table, for the client, another client, their coach, another coach, an admin and `anon`.
  - `another coach`: after `coach_id` changes, the new coach reads the plan, the log and the old reply, and the old coach reads none of them.
  - `alerts`: one for a logged run, with the title for pain; one more when pain is added later; none for a client without a coach; one for the client with a reply.
  - `the first run starts the program`: `package_start_date` becomes the run's date.
  - `deleting the client` removes the plan, the log and the reply. Deleting the coach who made an active and an ended plan works, keeps both plans, the log and the reply, and leaves `created_by` and `coach_id` null.
  - `a second run of the migration is harmless`, and `the rollback removes it all` and can run twice.
- [ ] **Step 2: Run** `sh scripts/db-tests/with-local-pg.sh scripts/db-tests/running-plans.mjs`. Expected: FAIL, no such file.
- [ ] **Step 3: Write the migration and the rollback**, with a head comment like migration 20's: why, what it does, how to apply, rollback. `set local lock_timeout = '5s'`, no `begin` or `commit`.
- [ ] **Step 4: Run the tests again.** Expected: every line `ok`. Run the other files in `scripts/db-tests` too.
- [ ] **Step 5: Add the three tables to `permissions.mjs`**, only when they exist, as it does for migration 17's table.
- [ ] **Step 6: Write the runbook** in the form of migration 20's: status "not applied yet", what it changes, order (**before the merge**), backup (nothing existing changes, so the last nightly backup or a fresh export is enough), apply, read-only checks with their expected results (three tables, row security on, the policies by name, the triggers, the publication), and the way back.
- [ ] **Step 7: Commit.** `git commit -m "feat(db): running plans, run logs and replies (migration 22)"`

### Task 2: The rules both apps share

**Files:**
- Create: `shared/running-plan.ts`
- Test: `scripts/running-plan.test.ts`

**Interfaces.** Pure, relative imports only, dates as `yyyy-MM-dd`:

```ts
export type Pain = 'none' | 'mild' | 'moderate' | 'severe';
export interface PlannedRun {
  id: string; day: number;                 // 1 Monday … 7 Sunday
  type: string; minutes: number | null; km: number | null;
  intensity: string | null; effort: number | null; note: string | null;
}
export interface RunWeek { note: string | null; runs: PlannedRun[] }
export interface RunningPlan {
  id: string; user_id: string; first_monday: string; weeks: RunWeek[];
  status: 'active' | 'ended'; ended_on: string | null; revision: number; created_at: string; updated_at: string;
}
export interface RunLog {
  id: string; user_id: string; plan_id: string; run_id: string; week_number: number; planned: PlannedRun;
  date: string; distance_km: number; duration_seconds: number; average_heart_rate: number | null;
  effort: number; pain: Pain; pain_where: string | null; notes: string | null; created_at: string; updated_at: string;
}
export const RUN_TYPES = ['Zone 2', 'Easy', 'Long', 'Tempo', 'Intervals', 'Recovery'];
export type RunState = 'done' | 'today' | 'planned' | 'missed' | 'stopped';

export function runDate(firstMonday: string, week: number, day: number): string;           // week from 1
export function weekRange(firstMonday: string, week: number): { from: string; to: string };
/** 0 before the first week, 1 to the number of weeks, and that number + 1 after the last. */
export function weekNow(plan: Pick<RunningPlan, 'first_monday' | 'weeks'>, today: string): number;
export function runState(plan: RunningPlan, week: number, run: PlannedRun, logged: boolean, today: string): RunState;
export function targetText(run: Pick<PlannedRun, 'minutes' | 'km'>): string;                // "25 min", "5 km", "7.5 km"
export function paceText(km: number, seconds: number): string | null;                       // "6:45 /km"
export function paceIsOdd(km: number, seconds: number): boolean;                            // outside 3:00 to 12:00 per km
export function weekFacts(week: RunWeek, logs: RunLog[]): { planned: number; done: number; km: number; averageEffort: number | null; pain: number };
/** Copies the runs of week `from` (from 1) to every later week, with new ids. */
export function copyWeek(weeks: RunWeek[], from: number, loggedIds: ReadonlySet<string>, newId: () => string): RunWeek[];
export interface PlanProblem { week: number; runId: string | null; field: 'day' | 'type' | 'amount' | 'intensity' | 'effort' | 'note' | 'plan'; message: string }
export function planProblems(weeks: RunWeek[]): PlanProblem[];                               // the rules of running_weeks_ok, in words
```

**Rules:**
- **`runState`:** logged is `done`, whatever the date. Not logged: `today` on its own day; `missed` when its week is over; else `planned`. In an ended plan, a run whose week wasn't over on `ended_on` is `stopped`.
- **`paceText`** rounds to whole seconds and carries: 419.6 seconds per km is "7:00 /km". Null for 0 or less.
- **`copyWeek`** never touches the week itself, an earlier week or a week's note. A later week keeps its logged runs, loses its other runs, and gets the copied ones except on a weekday where a logged run stands.
- Numbers from the database may be text (`numeric`). `weekFacts` sums them as numbers, km to one decimal, the average effort to one decimal.

- [ ] **Step 1: Write the failing tests:**
  - `runDate('2026-12-28', 1, 2)` is `2026-12-29`, and `('2026-12-28', 2, 7)` is `2027-01-10`.
  - `weekNow` for 8 weeks from 2026-12-28: 0 on 2026-12-27, 1 on 2026-12-28 and 2027-01-03, 2 on 2027-01-04, 9 on 2027-02-22.
  - `runState`: each of the five, with the edges on the Sunday and the Monday after it.
  - `paceText(4, 1620)` is `6:45 /km`, `paceText(1, 419.6)` is `7:00 /km`, `paceText(0, 100)` is null. `paceIsOdd` is false at 180 and 720 seconds per km, and true at 179 and 721.
  - `copyWeek keeps logged runs`: week 1 has Tuesday and Thursday; week 3 has a logged Tuesday and a Friday. After the copy week 3 has its own Tuesday and a new Thursday, and week 2 has two runs with new ids.
  - `planProblems` finds each case that Task 1's test `the shape` refuses and that a form can make, and is empty for a good plan.
  - `weekFacts` with `distance_km: '5.20' as unknown as number`.
- [ ] **Step 2: Run** `npx tsx --test scripts/running-plan.test.ts`. Expected: FAIL. **Step 3: Implement. Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat: the rules of a running plan, shared by both apps"`

### Task 3: A run keeps someone a current client

**Files:**
- Modify: `client/src/hooks/useCoachRoster.ts`, `client/src/components/client/ClientHeader.tsx`, `client/src/lib/admin-utils.ts`
- Test: `scripts/dash-shots/roster.spec.ts`, `scripts/dash-shots/admin-clients.spec.ts`

**Rules:** the three reads of the last `CURRENT_DAYS` days of `workout_logs` (`coach-client-workouts`, `useClientActivity`, `fetchRecentWorkoutsForClients`) also read `run_logs` (`id, user_id, date`, the same days, through `readAll` where they use it) and put both lists together. The keys stay. If one of the two fails, the whole read fails. The roster's realtime list gets `run_logs` with the key `coach-client-workouts`.

- [ ] **Step 1: Write the failing shots:**
  - `a client who only runs is current`: a client of Riya with a package that ended 60 days ago, no check-ins, no workouts, and a run 3 days ago. They are in Riya's roster and not "Finished", also in the header of their page. On the admin's Clients page they read "Active".
  - `runs that can't be read`: the roster says it couldn't load, with Retry, and calls nobody finished.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run** `roster.spec.ts`, `coach-today.spec.ts`, `coach-clients.spec.ts` and the three admin files. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): a logged run keeps a client current"`

### Task 4: The Running view: weeks, runs and replies

**Files:**
- Create: `client/src/pages/client/TrainingTab.tsx`, `client/src/pages/client/RunningView.tsx`, `client/src/components/running/WeekCard.tsx`, `client/src/components/running/RunRow.tsx`, `client/src/components/running/ReplyBox.tsx`, `client/src/hooks/useRunningPlan.ts`, `client/src/lib/running.ts`
- Modify: `client/src/pages/client/ClientWorkspace.tsx`, `scripts/dash-shots/fake-supabase.ts`, `scripts/dash-shots/fixtures.ts`, `scripts/dash-shots/shots.spec.ts`
- Test: `scripts/dash-shots/running.spec.ts` (new)

**Interfaces:**

```ts
// lib/running.ts
export const RUNNING_LIVE = false;      // Part 2 turns it on, together with the client's screens
export const runningPath = (clientId: string, runId?: string): string;   // /clients/:id/training?view=running[&run=…]

// hooks/useRunningPlan.ts: one client's plans (newest first), logs and replies, each on its own read, FRESH and again on window focus
export function useRunningPlan(clientId: string): {
  plans: RunningPlan[] | undefined; logs: RunLog[] | undefined; replies: RunReply[] | undefined;
  strengthDays: string[] | undefined;   // the dates of their workout_logs since the first day of the oldest plan; [] without a plan
  failed: boolean; retry: () => void;
};
export interface RunReply { run_log_id: string; client_id: string; coach_id: string | null; body: string; updated_at: string }
```

**What it shows:**
- **TrainingTab** is what the tab shows now, or the Running view with `?view=running`. The switch "Strength | Running" (`SegmentedTabs`, real links) is there when `RUNNING_LIVE`, or when the address has `view=running`.
- **Without a plan:** "No running plan yet" and the button "Create running plan" (Task 5).
- **With one:** the heading has the dates and "Week 3 of 8", or "Starts Mon 28 Dec", or "Plan complete". Then a card per week, "Week 3 · 11–17 Jan", closed except the current week (before the start the first, after the end the last) and the one named by `&run=`.
  - **Its head:** "1 of 2 runs", kilometres, average effort, "Pain reported" in the danger tone if there was any, and "Strength 3 of 4". Strength is the number of `strengthDays` in those seven days, of `daysPerWeek` in `active_workout_plan`. Without that number it is only the count.
  - **A run not logged:** weekday and date, type, target, intensity, target effort, the note, and its state as a chip: Today, To do, Missed or Not done.
  - **A logged run:** planned beside done: target, distance, time, pace, effort against target, heart rate, the date if it wasn't the planned day, pain with where, and the client's notes. **Planned comes from the log's own copy.**
  - **A run no longer in the plan** stands last in its week, with "Not in the plan any more".
- **Reply:** a text box under each logged run, "Reply to {first name}", with "Send reply". A sent reply shows with "Edit" and "Delete". Saved as an upsert on `run_log_id` with `client_id` and the coach's own id. If saving fails, the words stay and the message says so. An admin sees replies but no box.
- **Earlier plans:** a closed list under the plan, by dates, each opening the same cards to read only.
- `&run=` opens its week and puts the focus on that run's heading.

**The fake database:** `start_running_plan` as in Task 1; `revision` goes up with every change of `running_plans`; the fixtures get one plan of 8 weeks for Asha, with one run logged with pain, one without, one missed and one reply.

- [ ] **Step 1: Write the failing shots:**
  - `the switch`: the plain Training tab has none. With `?view=running` it is there, and "Strength" leads to the tab as it was.
  - `a week in progress`: the head's facts, one done, one to do. `planned beside done`: 25 min against 4 km in 27:00, "6:45 /km", effort 5 against 4.
  - `pain is said`: with where and how bad, on the run and on its week.
  - `a run no longer in the plan`.
  - `reply, edit, delete`: the writes and what the page shows. `a reply that didn't save keeps its words`. `an admin can't reply`.
  - `before the start, after the end, no plan`.
  - `the logs can't be read`: no run is called missed, and Retry brings them.
  - `an alert opens its run`: with `&run=`, that week is open and the run has the focus.
  - At 390, 1024 and 1440 nothing scrolls sideways.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them again.** Expected: PASS, and `training.spec.ts` unchanged.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): a client's running plan, their runs and the coach's replies"`

### Task 5: Making and changing a plan

**Files:**
- Create: `client/src/components/running/PlanEditor.tsx`, `client/src/components/running/RunFields.tsx`, `client/src/components/running/useSaveRunningPlan.ts`
- Modify: `client/src/pages/client/RunningView.tsx`
- Test: `scripts/dash-shots/running-editor.spec.ts` (new)

**What it does:**
- **A new plan, first step:** the first Monday (this week's and the next eight; next week's is chosen, or today's on a Monday), the number of weeks (1 to 24, 8 is filled in) and the running days, none chosen. "Set up weeks" makes the weeks with one empty run on each chosen day.
- **Then a card per week,** week 1 open: a note for the week, and its runs. A run has a weekday, a type (`RUN_TYPES` are offered, any other word can be typed), a number with min or km, intensity, target effort and a note. "Add run" takes the first free weekday, and isn't offered with 7 runs. "Remove run". Below the weeks "Add a week" and "Remove last week", the latter not when it has a logged run.
- **"Copy week 1 to all weeks"**; on the others "Copy week 4 to later weeks", with `copyWeek`. If a later week has runs that differ, it asks first: "This replaces the runs in weeks 2 to 8. Logged runs stay."
- **A logged run** is shown but can't be changed or removed, with the chip "Logged". The first Monday can't be changed once a run is logged.
- **Publish:** `planProblems` first. Every problem is said at its field, and the first one gets the focus. A new plan goes through `start_running_plan`. A change is an update filtered by `id` and `revision`.
  - While a plan is active, "New plan" says before publishing: "This ends the current plan. Logged runs stay."
  - Next to Publish, while `RUNNING_LIVE` is false: "Clients can't see running plans yet."
  - **No row changed, or the error 55000:** "The plan changed while you were editing", with "Load the newest plan" and "Keep editing". Nothing is overwritten.
  - **Any other failure** keeps everything typed. Publish can be pressed again.
- **"End plan"** asks: "End this plan? {First name} keeps the runs they logged." It is an update of `status`, filtered by `id` and `revision`.
- **Leaving with changes** asks first, through `useLeaveGuard` and `beforeunload`: "Leave without publishing?".

- [ ] **Step 1: Write the failing shots:**
  - `an 8-week plan in two minutes`: days Tuesday and Thursday, week 1 filled in, copied, published. The one write is `rpc/start_running_plan` with 8 weeks and 16 runs with 16 different ids, and the view then shows the plan.
  - `copy a week` in the middle: the logged run stays and the question is asked.
  - `what is missing is said at its field`: no amount, no type.
  - `change a week and publish`: one update with the revision in its address.
  - `a run logged meanwhile` and `changed by somebody else`: the message, what was typed stays, and "Load the newest plan" shows theirs.
  - `publishing fails`: what was typed stays, and the second try works.
  - `leaving asks`, by the menu, by a tab and by an alert.
  - `end the plan`: afterwards it is under "Earlier plans", and "Create running plan" is offered.
  - `by keyboard`: a run added and filled in without a mouse. At 390 the fields stack and nothing scrolls sideways.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): make, change and end a running plan"`

### Task 6: Alerts and the dot

**Files:**
- Modify: `client/src/lib/today-text.ts`, `client/src/components/today/RecentActivity.tsx`, `client/src/pages/client/ClientTabs.tsx`, `client/src/hooks/useRunningPlan.ts`
- Test: `scripts/today-text.test.ts`, `scripts/dash-shots/running.spec.ts`

**Rules:**
- `activityHref('run_logged', data)` is `data.url` when it begins with `/clients/`, else `runningPath(client_id)`. Its icon is `Footprints`. The bell uses `data.url` already.
- **The dot on "Training"**, "a run to reply to": a run logged in the last 14 days (by its date) has no reply. For the client's coach, not for an admin. It needs a small read of its own, `useRunsToAnswer(clientId): boolean`: those logs (`id, date`) and their replies (`run_log_id`). While it is read, or when it failed, there is no dot. Sending a reply takes the dot away at once.

- [ ] **Step 1: Write the failing tests:** the unit test of `activityHref`; in the shots `an alert on Today leads to the run`, `the dot comes and goes with the reply`, and `a run of 15 days ago has no dot`.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them again,** with `coach-today.spec.ts` and `client-pages.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): alerts for logged runs, and a dot for those without a reply"`

### Task 7: Write it down

**Files:**
- Modify: `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md`

- [ ] **Step 1:** Section 9: the Training tab's Running view, in three lines, with a pointer to the running plan's design. Section 12: migration 22. Section 7: a logged run counts for "current", like a workout.
- [ ] **Step 2: Commit.** `git commit -m "docs: the running plan in the dashboard's design"`

### Finish

- [ ] Run everything: every file in `scripts/db-tests`, and the full `npm run dash:shots`. Fix a test that fails even once.
- [ ] PR description: at the top "Apply migration 22 before merging". Then what a coach can do, what is hidden until Part 2, and screenshots at 1440 and 390 of the plan, a logged run with pain and a reply, and the editor.
- [ ] Mark the PR ready. Wait until the check `dashboard` is green. Don't merge.

## Not in this plan

- **The client's side** (Running, Log run, Home, "Export my data"): Part 2, after the Figma screens. It also sets `RUNNING_LIVE` to true.
- GPS, a run timer, watches, miles, running templates, copying a plan to another client, runs that aren't in the plan.
- Pain on a run in the attention score.
