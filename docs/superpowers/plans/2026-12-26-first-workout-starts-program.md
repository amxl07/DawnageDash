# First Workout Starts the Program: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client's program starts with their first daily check-in **or their first saved workout**, whichever is saved first, so nobody who trains is listed as if they never started.

**Architecture:** A small trigger on `workout_logs` sets `users.package_start_date` when it is empty, as the trigger on `daily_check_ins` already does. It is in the database because workouts come from the phone app (old versions too), its offline queue, the web app and the coach dashboard. The apps only read the date again after a workout, and say the new rule.

**Tech Stack:** Postgres (Supabase), the local harness `scripts/db-tests/with-local-pg.sh`, Expo and Jest in `mobile/`, React and the Playwright shots in `client/`.

**Spec:** the owner's decision of 26 December 2026: a first workout also sets the start date. It replaces "the first submitted daily check-in starts Day 1" in `mobile/docs/superpowers/specs/2026-09-20-daily-journey-design.md`. Signing up, being claimed, drafts, practice and looking at a plan still start nothing.

## Before you start

- Branch `db/first-workout-start` from the latest `main`. Add this file to the branch if `main` doesn't have it.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.** Test on the local Postgres only. The owner has migration 20 applied after a backup.
- **The repository is public.** No client names, ids, emails or live counts in code, tests, commits or the PR.
- **A start date that is there is never changed.** Not by a second workout, an earlier one, an edited one or a deleted one.
- **The trigger on `daily_check_ins` stays as it is.**
- **The apps must work before and after the migration**, because the code can go live first.
- **No new dependency.** Dashboard colours only from tokens.

## The rule

A new row in `workout_logs` sets `package_start_date` when all of these are true:
- The client has no start date.
- They have role `client`, a coach, and a `package_duration` above 0.

| The workout's date | The start date |
|---|---|
| Normal | The workout's date, not the day it was saved: an offline workout can arrive days later |
| Before the current coach took them on | One day before that coach's latest "assigned" row in `coach_client_history` |
| In the future | At most tomorrow |

- "Tomorrow" and "one day before" are counted in UTC. The extra day is for clients whose own day is ahead of UTC or behind it.
- Without an "assigned" row, the workout's date counts as it is.
- Why a coach and a package: without them there is no program to start. Someone who trains first and is claimed later starts with their next workout or check-in.

## Review Focus

1. **A client types in old workouts after a coach takes them on.** Their package must not lose weeks they never had with this coach. Test: Task 1, `an old workout starts it no earlier than the coach`.
2. **An offline workout arrives days later.** The program starts on the day they trained. Test: Task 1, `a workout saved late counts from its own day`.
3. **The guard on `users`.** A client may not change coaching details, but their own workout must still set the date and must never be refused because of it. Test: Task 1, `with the guard in place`.
4. **Home still says "Make today your Day 1" after the first workout.** It must show the running day without a restart. Test: Task 2, `a delivered workout reads the profile again`.
5. **The app is live before the migration.** Nothing fails, and no date appears that isn't saved. Test: Task 2, `without a start date after the workout, Home stays as it was`.

---

### Task 1: Migration 20

**Files:**
- Create: `sqlmigrationfiles/2026-12-26_20_first_workout_starts_program.sql`, `sqlmigrationfiles/rollback/2026-12-26_20_first_workout_starts_program.rollback.sql`, `scripts/db-tests/first-workout-start.mjs`

**Interfaces:**
- Produces: `public.start_program_on_first_workout()` and the trigger `workout_logs_start_program`.

The SQL. It was tried on a local Postgres with the live guard on `users`:

```sql
set local lock_timeout = '5s';

create or replace function public.start_program_on_first_workout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users u
  set package_start_date = least(
    greatest(new.date, (
      select (max(h.created_at) at time zone 'UTC')::date - 1
      from public.coach_client_history h
      where h.client_id = u.id and h.coach_id = u.coach_id and h.event_type = 'assigned')),
    (now() at time zone 'UTC')::date + 1)
  where u.id = new.user_id
    and u.package_start_date is null
    and u.role = 'client' and u.coach_id is not null and u.package_duration > 0;
  return null;
end;
$$;
revoke execute on function public.start_program_on_first_workout() from public, anon, authenticated;

drop trigger if exists workout_logs_start_program on public.workout_logs;
create trigger workout_logs_start_program after insert on public.workout_logs
  for each row execute function public.start_program_on_first_workout();
```

- Give it a header like migration 19's: why, what it does, how to apply, that a second run is harmless, and where the rollback is. No `begin` or `commit` in the file.
- The rollback drops the trigger, then the function. It changes no dates.
- The migration fills in nobody. `docs/review/start-dates.sql` does that afterwards (Task 4).

- [ ] **Step 1: Write the failing database test.** Copy the opening of `scripts/db-tests/start-dates.mjs` (local database only). Load the stub, then add what it lacks:
  - on `users`: `package_duration integer`, `package_start_date date`, and the other columns the guard names;
  - `coach_client_history` as live: `id`, `coach_id`, `client_id`, `event_type varchar not null`, `package_type`, `package_duration`, `reason`, `created_at timestamptz default now()`, with row security on;
  - the guard function from `2026-11-29_14_drop_users_coach_note.sql`, with its trigger from `2026-11-22_01_block_role_escalation.sql`.

  Insert each workout as role `authenticated` with that person's `sub`. Days are relative to today in UTC. The tests:

| Test | Workout | Expected start |
|---|---|---|
| `a first workout starts the program` | today, assigned 30 days ago | today |
| `a workout saved late counts from its own day` | 3 days ago, assigned 30 days ago | 3 days ago |
| `an old workout starts it no earlier than the coach` | 20 days ago, assigned 2 days ago | 3 days ago |
| `only the current coach counts` | 10 days ago; this coach 30 days ago, another coach 1 day ago | 10 days ago |
| `a claim without a history row` | 20 days ago, no "assigned" row | 20 days ago |
| `a workout dated ahead` | in 7 days | tomorrow |
| `a start date is never changed` | today, has a start date | as it was |
| `a second workout changes nothing` | 3 days ago, then today, then 5 days ago | 3 days ago |
| `no coach, or no package` | today | none |
| `a coach logs it for the client` | today, saved by their coach | today |

  And four without a table:
  - `with the guard in place`: all of the above run with it, and every workout is saved.
  - `editing or deleting the first workout changes nothing`.
  - `nobody can call the function`: `authenticated` and `anon` get "permission denied".
  - `running it twice is harmless, and the way back removes it`: after the rollback a first workout sets no date, and the dates that were set stay.

- [ ] **Step 2: Run** `sh scripts/db-tests/with-local-pg.sh scripts/db-tests/first-workout-start.mjs`. Expected: FAIL, the migration file is missing.
- [ ] **Step 3: Write** the migration and the rollback.
- [ ] **Step 4: Run it again**, and `scripts/db-tests/start-dates.mjs`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(db): a first workout starts the program (migration 20)"`

### Task 2: The phone app reads the start date again

After a check-in the app reads the profile again. After a workout it doesn't, so Home would keep its welcome card.

**Files:**
- Create: `mobile/src/lib/after-workout.ts`, `mobile/src/lib/after-workout.test.ts`
- Modify: `mobile/src/hooks/useOutboxFlusher.ts`, `mobile/src/features/workout/useWorkoutSession.ts` (both places that refresh `workoutLogs`), `mobile/src/features/workout/useLoggerController.ts`, `mobile/src/features/training/useWorkoutHistory.ts`
- Test: `mobile/src/hooks/useOutboxFlusher.test.tsx`, `mobile/src/features/workout/useWorkoutSession.test.tsx`, `mobile/src/screens/__tests__/tabs/index.test.tsx`

**Interfaces:**

```ts
/** After a workout was saved: the logs are read again, and once it has reached the server the profile too, as it may have started the program. */
export function rereadAfterWorkout(queryClient: Pick<QueryClient, 'invalidateQueries'>, userId: string, delivered: boolean): void;
```

- It always refreshes `['workoutLogs']`, and `['userProfile', userId]` only when `delivered` is true.
- `delivered` is true for a save or a retry that ends as `synced`, and for a flush that sent at least one workout. A queued workout isn't delivered.
- The app never works out or writes a start date for a workout itself.

- [ ] **Step 1: Write the failing tests:**
  - `a delivered workout reads the profile again` (the helper, the flusher and the session).
  - `a queued workout does not`.
  - In `index.test.tsx`: `after a first workout, Home shows Day 1 and no welcome`, with no check-ins and `package_start_date` today.
  - `without a start date after the workout, Home stays as it was`.
- [ ] **Step 2: Run** `npm test -- after-workout useOutboxFlusher useWorkoutSession tabs/index` in `mobile/`. Expected: the first two FAIL.
- [ ] **Step 3: Implement**, and use the helper in all five places.
- [ ] **Step 4: Run** `npm run verify` in `mobile/`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(mobile): read the start date again after a workout"`

### Task 3: Say the new rule

**Files:**
- Modify: `mobile/src/features/onboarding/v2/SetupViews.tsx`, `mobile/src/features/onboarding/SetupStage.tsx`, `mobile/app/(app)/onboarding.tsx`, `mobile/app/(auth)/login.tsx`, `mobile/src/features/checkin/CheckInEditorScreen.tsx`, `mobile/src/features/program/program-status.ts` (its comment), `mobile/DESIGN.md`
- Modify: `client/src/components/WorkoutLogDialog.tsx`, `client/src/hooks/useClaimClient.ts` (its comment)
- Test: the tests that name the old texts, and `scripts/dash-shots/training.spec.ts`

**Exact copy:**

| Where | New text |
|---|---|
| Third setup page, both designs | Your program starts with your first check-in, or with your first workout once you have a coach. |
| "Wait for my coach" | Explore your Home and learn how check-ins work. Your program starts with your first check-in, or your first workout with your coach. |
| Sign-up note | Your coach can connect after you join. Day 1 begins with your first daily check-in, or with your first workout once you have a coach. |
| Check-in review, when the status is unknown | If your program hasn’t started yet, submitting this starts Day 1 on the reporting date above. Saving a draft does not start your program. |

- "Start with a check-in", the first check-in notice and "Save check-in & start Day 1" stay. They show only while the program hasn't started, so they are still true.
- **`DESIGN.md`, "Program day":** the program starts with the first submitted check-in or the first saved workout, whichever is saved first. A workout needs a coach and a package, and the database sets the date. Drafts, practice and coach assignment never start it. Correct the "Program welcome" line too.
- The practice check-in in the setup saves nothing, so it still starts nothing.
- **Dashboard:** when a coach saves a workout for a client, also refresh `["client-header", clientId]`, so the week appears at once.

- [ ] **Step 1: Write the failing tests:** the four texts, and in the dashboard shots `a coach logs a first workout: the header shows week 1`. The fake Supabase has no triggers, so the test sets the client's start date itself when the workout arrives.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Search** `mobile/src`, `mobile/app` and `client/src` for "first check-in", "first submission" and "Day 1", and correct any other sentence that is no longer true. Leave old reports and research notes alone.
- [ ] **Step 6: Commit.** `git commit -m "docs(app): the first check-in or workout starts the program"`

### Task 4: The runbook

**Files:**
- Create: `docs/review/2026-12-26-migration-20-runbook.md`
- Modify: the opening comment of `docs/review/start-dates.sql`: from migration 20 on, a first workout sets the date, and this file is only for those who trained before it.

**The steps, each with its query in a box:**
1. **Backup:** export `id, package_start_date` of `users` as CSV, and keep it private.
2. **Look first** (reads only): how many clients with a coach and a package have a workout and no start date.
3. **Apply** the migration file, whole, in one run.
4. **Check** (reads only): the trigger is there and enabled, `authenticated` can't execute the function, and no start date changed.
5. **Fill in those who trained before:** part 1 of `start-dates.sql`. If `over_with_a_coach` is 0, part 2. Then step 2 again: expected 0.
6. **The way back:** the rollback file. Dates that were set stay, and are right.

- [ ] **Step 1: Write it.** Run every query of it, in order, in `first-workout-start.mjs`, as `convert-templates.mjs` does with its runbook. Expected: PASS.
- [ ] **Step 2: Commit.** `git commit -m "docs: runbook for migration 20"`

### Finish

- [ ] In the root: `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, `npm run dash:shots`, and all database tests. In `mobile/`: `npm run verify`, `npm run web:export:smoke` and `npx playwright test`, as `.github/workflows/mobile.yml` does. Fix a test that fails even once.
- [ ] PR description: the rule in one table, the new texts, and "Migration 20 is not applied yet. The code can be merged before or after it". Say that the dates work with today's phone app too, and that only the new texts and the quicker refresh need a new version.
- [ ] Mark the PR ready. Don't merge and don't run any SQL.

## Not in this plan

- Start dates that are there already, also those from an old check-in.
- A start date for someone without a coach or a package who trains.
- Changing the start date when the first workout is edited or deleted. A coach can do that in "Edit package".
