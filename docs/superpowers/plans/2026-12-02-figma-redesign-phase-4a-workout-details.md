# Figma Redesign: Phase 4a (Workout Details Data) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** session length, session effort, per-set effort and "best yet" are stored in a form the owner can analyse in plain SQL, kept in step with `workout_logs.content` whoever writes it.

**Architecture:**
- **Content (mobile):** the workout record gains optional fields. Per session: `startedAt`, `finishedAt`, `durationSeconds`, `sessionEffort`. Per set: `effort`, `completedAt`. Parsers keep reading every older shape.
- **Database (migration 17):** `content` stays the one source of truth.
  - A BEFORE trigger derives summary columns on `workout_logs`.
  - An AFTER trigger rebuilds a `workout_log_sets` row per logged set and recomputes "best yet" for the exercises touched.
  - Two `security_invoker` views and example queries for analysis.
- **Testing:** a throwaway local Postgres 16 with Supabase stubs runs the SQL tests. The live database is never touched by this plan. The migration is applied only after the owner approves it and the nightly backup has run.

**Tech Stack:**
- Postgres 17 on Supabase (tested on local Homebrew Postgres 16), plpgsql, `pg` 8 in `scripts/db-tests`.
- Mobile: TypeScript and Jest.

**Spec:** [Roadmap](2026-12-01-figma-redesign-roadmap.md): "Workout details spec (decision 7, logic-only slice at the start of Phase 4)".

**Facts read from the live database (2026-12-02, read-only):**
- `workout_logs` has these columns: `id uuid`, `user_id uuid`, `date date`, `title varchar not null`, `content text`, `created_at`, `updated_at`.
- It has no triggers. Its policies follow migration 15's style: owner or `is_coach_of(user_id)` for writes, plus `(select is_admin())` for reads.
- It holds 953 logs from 61 clients, with 5,779 exercises and 16,097 sets.
  - Every log is the web's legacy array: `[{exercise, sets: [{setNumber, reps, weight, rpe}]}]`.
  - No v2 rows exist yet, and no set carries `completed`.
- Plan exercises carry an `id` only sometimes. So the stable exercise key is the normalised name (lowercase, trimmed, spaces collapsed).
- `is_admin()` and `is_coach_of(uuid)` are security-definer functions with `search_path ''`. Their definitions are copied verbatim into the local stub.

## Global Constraints

**Database**
- No migration is applied to the live database by this plan.
  - The owner applies `sqlmigrationfiles/2026-12-02_17_workout_details.sql` after approving the PR and confirming the nightly backup ran.
  - Running `scripts/db-tests/permissions.mjs --migration …` against the live database is also an owner step, because it locks `workout_logs` while it runs.
- Additive only: new columns are nullable or have defaults, and nothing existing is dropped. The rollback file removes exactly what this migration adds.
- Nobody writes `workout_log_sets` directly; only the trigger functions do.
  - Clients read their own rows, assigned coaches read their clients' rows, and admins read everything (migration 15's style).
  - Functions are `security definer set search_path to ''`, with execute revoked from `public`, `anon` and `authenticated`.

**Content**
- Never pre-fill: session effort, per-set effort and timestamps stay absent or null unless the logger records them. The backfill fills only what `content` determines: sets, volume, plan day and best yet.
- A set counts as completed under the same rule as `parseWorkoutContent` in `mobile/src/lib/workout-content.ts`:
  - version 2: only `completed: true`;
  - legacy arrays: `completed: true`, or both reps and weight filled.
- Volume and completed sets match the app's `totalVolume` and `countSets`: every completed set where reps and weight are finite numbers, warm-ups included. The app's summaries and the database must agree.
- The web dashboard is unchanged and must keep editing app-logged workouts.

## Rulings (decided here)
1. **No version bump.** The new fields are optional keys on version 2, not "content v3" as the roadmap says.
   - `client/src/lib/workout-record.ts` marks any version other than 2 as read-only. A v3 record would stop coaches editing app-logged workouts on the web.
   - The web serializer deep-copies the original and rewrites only reps, weight, RPE and duration, so unknown keys survive a coach's edit.
   - The roadmap allows this: "If a better way to keep every writer consistent turns up, propose it."
   - Cost if wrong: a future web serializer that drops unknown keys would lose effort data on coach edits. That's covered by the round-trip test in Task 1.
2. **Best yet compares lexicographically** on (weight, reps) against every earlier completed work set. That is exactly "heavier, or the same weight for more reps". An empty weight counts as 0 (bodyweight). Timed exercises compare duration.
   - "Earlier" orders sets by log date, then log `created_at`, then log `id`, then exercise order, then set number.
   - A set needs at least one earlier *log* of that exercise to count.
3. **Rows that can't be parsed** (text or invalid JSON) produce no sets and zero totals. Their `content` is untouched.

## Review Focus
1. **A coach edits an app-logged workout on the web.** The effort and timing fields survive (Task 1 `a coach edit through the web serializer keeps the new fields`).
2. **The same offline save replays twice** (an outbox at-least-once replay). Sets aren't duplicated and best-yet flags stay correct (Task 3 `replaying the same content leaves one copy of each set`).
3. **Junk inside content**, such as `"weight": "60kg"`, `"reps": "8-10"`, a bad timestamp or a huge number. The trigger never fails the save; those values are null (Task 3 `junk values never fail a save`).
4. **Editing or deleting an earlier workout** moves "best yet" to the right later set (Task 3 `deleting the earlier best hands best yet to the next record`).
5. **A client reads another client's sets**, through the table or a view. Nothing comes back (Task 3 `another client sees no sets, directly or through the views`).

---

### Task 1: Optional session and set details in workout content (mobile, logic-only)

**Files:**
- Modify: `mobile/src/lib/workout-content.ts`
- Modify: `mobile/src/lib/workout-content.test.ts`; create it if missing (`ls` first)
- Create: `mobile/src/features/workout/bestYet.ts` and `bestYet.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type SetEffort = 'easy' | 'good' | 'hard' | 'max';
  // LoggedSet gains: effort?: SetEffort; completedAt?: string (ISO)
  export type SessionDetails = { startedAt?: string; finishedAt?: string; durationSeconds?: number; sessionEffort?: number };
  // ParsedContent 'exercises' gains: session?: SessionDetails (only when at least one field is valid)
  // serializeWorkoutContent(input: Omit<WorkoutContentV2, 'version'> & { session?: SessionDetails }) writes them as top-level keys
  export function isBestYet(candidate: BestYetSet, earlier: readonly BestYetSet[], hasEarlierSession: boolean): boolean;
  export type BestYetSet = { tracking: 'weight-reps' | 'duration'; weight: string; reps: string; duration: string; kind?: 'warmup' | 'work'; completed: boolean };
  ```
- Validation:
  - `effort` must be one of the four words.
  - `completedAt`, `startedAt` and `finishedAt` must parse with `Date.parse`.
  - `durationSeconds` must be an integer from 0 to 86,400.
  - `sessionEffort` must be an integer from 1 to 10.
  - An invalid value is dropped, never coerced.

- [ ] **Step 1: Write the failing tests:**
  - `workout-content.test.ts`:
    - `reads session and set details from version 2`
    - `drops invalid details instead of guessing`: an effort of `"very hard"` and a session effort of 11 are both dropped.
    - `round-trips the details through serialize and parse`
    - `legacy arrays and plain version 2 parse exactly as before`: snapshot the current parse of a live-shaped legacy log and of a v2 log without details.
    - `a coach edit through the web serializer keeps the new fields`: import `serializeWorkoutRecord` and `readWorkoutRecord` from `../../../client/src/lib/workout-record`, change one set's reps, re-parse, and check that `effort`, `completedAt` and `sessionEffort` are still there. If Jest can't resolve the client file, copy its two functions into a fixture and record a ruling.
  - `bestYet.test.ts`:
    - `heavier beats, and the same weight needs more reps`
    - `the first ever session is never best yet`
    - `warm-ups and incomplete sets neither count nor are beaten`
    - `bodyweight sets compare reps`
    - `timed sets compare duration`
- [ ] **Step 2: Run** `cd mobile && npx jest src/lib/workout-content.test.ts src/features/workout/bestYet.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the details in the parser and serializer, and `isBestYet` (Ruling 2). Parse numbers with the existing `finiteNumber`.
- [ ] **Step 4: Run** the same tests plus `npx jest src/features/workout src/lib`. Expected: PASS.
- [ ] **Step 5: Commit (logic-only):** `feat(mobile): optional session and set details in workout content`.

### Task 2: Migration 17 and its rollback

**Files:**
- Create: `sqlmigrationfiles/2026-12-02_17_workout_details.sql`
- Create: `sqlmigrationfiles/rollback/2026-12-02_17_workout_details.rollback.sql`

**What the migration contains** (written in the style of `2026-11-29_13_coach_notes_table.sql`: a header comment, `comment on`, revokes, then grants):
1. **Columns on `public.workout_logs`:**
   - `started_at timestamptz`, `finished_at timestamptz`
   - `duration_seconds integer check (duration_seconds between 0 and 86400)`
   - `session_effort smallint check (session_effort between 1 and 10)`
   - `completed_sets integer not null default 0`
   - `total_volume_kg numeric(12,2) not null default 0`
   - `plan_day_number integer`
2. **Table `public.workout_log_sets`:**
   - `id bigint generated always as identity primary key`
   - `log_id uuid not null references public.workout_logs (id) on delete cascade`
   - `user_id uuid not null references public.users (id) on delete cascade`
   - `log_date date not null`
   - `exercise_name text not null`, `exercise_key text not null`
   - `exercise_order integer not null`, `set_number integer not null`
   - `set_kind text not null check (set_kind in ('warmup','work'))`
   - `tracking text not null check (tracking in ('weight-reps','duration'))`
   - `reps integer`, `weight_kg numeric(8,2)`, `duration_seconds integer`, `rpe numeric(4,1)`
   - `effort text check (effort in ('easy','good','hard','max'))`
   - `completed boolean not null`, `completed_at timestamptz`
   - `is_best_yet boolean not null default false`
   - `unique (log_id, exercise_order, set_number)`
   - An index on `(user_id, exercise_key, log_date)`.
3. **Pure helpers** (`immutable`, `set search_path to ''`):
   - `public.workout_number(text) returns numeric`: a trimmed `^\d+(\.\d+)?$` within numeric(8,2) range, else null.
   - `public.workout_timestamptz(text) returns timestamptz`: catches cast errors and returns null.
4. **`public.workout_sets_from_content(content text)`** returns a table of:
   - exercise_order, exercise_name, exercise_key;
   - tracking, set_number, set_kind;
   - reps, weight_kg, duration_seconds, rpe, effort;
   - completed, completed_at.

   It reads legacy arrays and version 2 objects with the completion rule from Global Constraints. Invalid JSON returns no rows.
5. **`public.workout_session_from_content(content text)`** returns `(plan_day_number, started_at, finished_at, duration_seconds, session_effort)`, with invalid values null.
6. **Trigger `workout_logs_derive`** (BEFORE INSERT OR UPDATE OF content). It sets the seven columns from the two functions, which overrides anything a client sends for them.
7. **`public.recompute_best_yet(p_user uuid, p_keys text[])`.** One `UPDATE … FROM (window over the user's completed work sets of those keys, joined to workout_logs for ordering)`, using Ruling 2.
8. **Trigger `workout_logs_sets_sync`** (AFTER INSERT OR UPDATE OF content, date, user_id).
   - It deletes the log's sets and inserts them from content.
   - It then recomputes best yet for the old and new keys of both the old and the new user.
9. **Trigger `workout_logs_sets_remove`** (BEFORE DELETE). It collects the log's keys, deletes its sets and recomputes best yet for that user without them.
10. **Views (`with (security_invoker = on)`):**
    - `public.workout_session_summary`: one row per log with the derived columns.
    - `public.exercise_best_over_time`: per user, exercise key and log date, the top completed work weight, reps and duration, and whether any set was best yet.
11. **Row-level security on `workout_log_sets`:** enable it; `revoke all … from anon, authenticated`; `grant select … to authenticated`; one select policy `(user_id = (select auth.uid())) or public.is_coach_of(user_id) or (select public.is_admin())`. Revoke all on both views from `anon`.
12. **Backfill.**
    - `update public.workout_logs set <seven columns> = …` from the functions. This doesn't fire the content trigger, and the header comment says it emits one realtime change per log.
    - Then call the sync body for every log and recompute best yet per user.
13. **Example queries** as a comment block at the end:
    - session effort per week;
    - average session length;
    - best lift per exercise over time;
    - how often sets are Hard or Max.

**The rollback** drops, in this order: the views, the triggers, the functions, the table, and the seven columns.

- [ ] **Step 1:** Write both files. Verified in Task 3.
- [ ] **Step 2: Commit** together with Task 3 (the SQL has no test of its own until the harness exists).

### Task 3: Local Postgres harness and SQL tests

**Files:**
- Create: `scripts/db-tests/with-local-pg.sh`.
  - `initdb` a temp directory with Homebrew `postgresql@16` (or `$PG_BIN`), on port 55432 with trust auth.
  - Start it, run `node "$@"` with `LOCAL_DATABASE_URL`, then stop and delete it on exit.
- Create: `scripts/db-tests/local-supabase-stub.sql`.
  - Roles `anon` and `authenticated`.
  - Schema `auth` with `auth.uid()` reading `current_setting('request.jwt.claims', true)::json->>'sub'`.
  - `public.users (id uuid pk, role text, coach_id uuid)`.
  - `public.workout_logs` with the live columns and the four live policies.
  - `is_admin` and `is_coach_of`, copied from the live definitions above.
- Create: `scripts/db-tests/workout-details.mjs`.
  - It loads the stub, applies migration 17, runs the tests below as plain `node:assert` checks, then applies the rollback and checks that the schema is back.
  - Each test runs in a savepoint.
  - It acts as a user with `set local role authenticated; set local request.jwt.claims = '{"sub":"…"}'`.

**Tests** (names printed as they pass):
- `legacy arrays become sets, completed when reps and weight are filled`: uses a live-shaped log.
- `version 2 counts only completed sets and keeps effort and completedAt`
- `summary columns match the app's volume and set count`: the same fixture as the mobile `totalVolume` test.
- `session details come from content and are never invented`
- `replaying the same content leaves one copy of each set`
- `junk values never fail a save`: `"60kg"`, `"8-10"`, `"2026-13-45"`, `1e309`, text content and invalid JSON.
- `best yet: heavier, same weight more reps, first session never, warm-ups ignored, timed by duration`
- `deleting the earlier best hands best yet to the next record`
- `moving a log to another date or client recomputes both`
- `the owner and the assigned coach read sets; an admin reads all; another client sees no sets, directly or through the views`
- `nobody can insert, update or delete sets directly`
- `backfill derives every existing log once` (the migration runs over pre-inserted fixture logs)
- `rollback removes everything the migration added`

- [ ] **Step 1: Write** the harness, stub and test file.
- [ ] **Step 2: Run** `sh scripts/db-tests/with-local-pg.sh scripts/db-tests/workout-details.mjs`. Expected: FAIL first. Run it before Task 2's files exist, or with them stubbed to empty, to watch it fail.
- [ ] **Step 3:** Fix the migration until every test passes. Run the same command. Expected: every test printed `ok`, and exit 0.
- [ ] **Step 4: Commit:** `feat(db): migration 17 workout details (not applied) with a local test harness`.

### Task 4: Live permission checks (written, owner-run) and the apply runbook

**Files:**
- Modify: `scripts/db-tests/permissions.mjs`. Add `workout_log_sets` to its read and write matrix: client A reads own, coach C1 reads A's, C2 and client B read none, admin reads all, and nobody writes.
- Create: `docs/review/2026-12-02-migration-17-runbook.md`, in plain language for the owner. It covers:
  - what the migration adds;
  - its size (953 logs and about 16k set rows);
  - that it emits one realtime event per log during the backfill;
  - the steps:
    1. confirm last night's backup;
    2. `node scripts/db-tests/permissions.mjs --migration sqlmigrationfiles/2026-12-02_17_workout_details.sql` (rolled back);
    3. apply;
    4. `node scripts/db-tests/permissions.mjs`;
    5. run the example queries;
  - how to roll back.
- Modify: the roadmap's Phase 4 row (4a done; migration pending owner) and `docs/ROADMAP.md`'s DB row.

- [ ] **Step 1: Run** `node --check scripts/db-tests/permissions.mjs`. Expected: no syntax errors. The live run is the owner's step.
- [ ] **Step 2: Commit:** `docs: migration 17 runbook and live permission checks`.
