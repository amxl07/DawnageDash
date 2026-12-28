# Error Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When something breaks for a coach or an admin, the dashboard writes it to our own database, tells every admin once in the bell, and lists it on a new page "Problems".

**Architecture:** One table with one row per distinct problem, written only by the database function `report_problem`, which counts, reopens and alerts. In the browser one module notices problems (page boundary, uncaught errors, refused database requests) and one small sender calls the function. The admin page reads the table with the admin's own rights.

**Tech Stack:** Postgres (Supabase), `scripts/db-tests` on a local Postgres, React 18, TanStack Query, Playwright shots.

**Spec:** `docs/superpowers/specs/2026-12-27-error-reports-design.md`

## Global Constraints

- **Never run SQL on the live database. Never use `SUPABASE_SERVICE_ROLE_KEY`.** The owner applies migration 23.
- **The repository is public.** No client names, ids, emails or live numbers.
- The dashboard works the same before and after the migration.
- A report never breaks, slows or holds back anything: every failure of a report is silent, and a report is not "something still being saved".
- Only coaches and admins report. Only admins read. Alerts stay in the bell (`push_status = 'skipped'`).
- Colours only from tokens; touch targets on phones at least 44px; no new dependency.
- One draft PR into `main`, ready only after "Finish". Never merge.

## Review Focus

1. **A page that fails in a loop, or a timer that throws every second.** The database gets a handful of requests, not thousands. (Task 2: `the same problem is sent once a minute, and a tab sends at most 20`)
2. **The report itself fails:** migration not applied, refused, or no connection. Nothing is shown, nothing loops. (Task 2: `a report that fails is silent and is never reported itself`)
3. **Two coaches hit a new problem in the same second.** One entry, one alert per admin. (Task 1: `two at the same moment`)
4. **A message with a client's id, email or phone number in it.** It doesn't leave the browser. (Task 2: `ids, addresses, long numbers and quoted values are taken out`)
5. **An error of a browser extension, or a lost connection.** Not reported. (Task 2: `what isn't a fault of the dashboard`)

---

### Task 1: Migration 23

**Files:**
- Create: `sqlmigrationfiles/2026-12-27_23_app_problems.sql`, `sqlmigrationfiles/rollback/2026-12-27_23_app_problems.rollback.sql`, `scripts/db-tests/app-problems.mjs`, `docs/review/2026-12-27-migration-23-runbook.md`

**Interfaces:**
- Produces: table `public.app_problems (id uuid, fingerprint text unique, kind text, page text, path text, message text, detail text, version text, times integer, people uuid[], first_at timestamptz, last_at timestamptz, fixed_at timestamptz)`; `people` has the latest person first, at most 50.
- Produces: `public.report_problem(p_kind text, p_page text, p_path text, p_message text, p_detail text default null, p_version text default null) returns void`. `kind` is `page`, `script` or `refused`; anything else is refused with 22023. Lengths are cut to 200, 300, 500, 4000 and 40.

- [ ] **Step 1: Write the test** `app-problems.mjs` in the style of `admin-claims.mjs`: the stub, `notifications` as migration 16 has it (its table, grants and policies), a `cron` schema that keeps what is scheduled, then the migration. Tests:
  - `a coach's problem is one row, with who, where and when`; an admin's too
  - `the same problem again is counted, the latest person first`: times 3, people `[second, first]`
  - `a new problem tells every admin once`: one row per admin, kind `problem`, url `/admin/problems`, push `skipped`, title `Something went wrong for <name>`; no second one when it happens again
  - `after "Mark as fixed" it opens again and tells again`
  - `two at the same moment`: two connections, one row, times 2, one alert per admin
  - `a client, and nobody signed in, write nothing`: the client's call returns and leaves no row; anon gets 42501
  - `only admins read, and they change nothing but fixed_at`: a coach reads 0 rows; an admin's update of `message`, an insert and a delete are refused with 42501; a coach's update of `fixed_at` changes 0 rows
  - `long texts are cut and an unknown kind is refused`
  - `at 500 entries a new problem is left out and a known one still counts`
  - `the nightly job deletes what last happened more than 90 days ago`: run the scheduled command
  - `applying it twice changes nothing`; `the rollback takes everything away and the migration can come back`
- [ ] **Step 2: Run it.** `PG_BIN=/usr/lib/postgresql/16/bin sh scripts/db-tests/with-local-pg.sh scripts/db-tests/app-problems.mjs`. Expected: fails, the migration file is missing.
- [ ] **Step 3: Write the migration and the rollback.** The function is `security definer set search_path to ''`, returns at once unless `public.is_coach()` (which includes admins), and makes the fingerprint itself: md5 of kind, page and message. New or reopened is decided inside the one `insert … on conflict … returning`, with the old row locked first.
- [ ] **Step 4: Run it again.** Expected: all ok.
- [ ] **Step 5: Write the runbook** in the style of migration 21's: what it changes, look first, apply, check, the way back. Its queries only read.
- [ ] **Step 6: Commit.** `feat(db): the dashboard can report its own problems (migration 23)`

### Task 2: Notice and send

**Files:**
- Create: `client/src/lib/problems.ts`, `client/src/lib/problem-sender.ts`, `scripts/problems.test.ts`, `scripts/dash-shots/problems.spec.ts`
- Modify: `client/src/lib/supabase.ts`, `client/src/lib/work-going.ts`, `client/src/components/shell/PageBoundary.tsx`, `client/src/main.tsx`, `client/src/App.tsx`, `scripts/page-policy.ts` (the version in the page), `scripts/dash-shots/fake-supabase.ts`

**Interfaces:**
- Produces in `problems.ts` (no import of `supabase.ts`, which imports it):
  - `type ProblemKind = "page" | "script" | "refused"`; `interface Problem { kind: ProblemKind; page: string; path: string; message: string; detail: string | null; version: string | null }`
  - `withoutPersonal(text: string): string`, `pageOf(path: string): string` (ids become `:id`), `isFault(error: unknown): boolean`
  - `noticeProblem(kind: "page" | "script", error: unknown): void`
  - `watchedFetch(send: typeof fetch): typeof fetch`, `watchForErrors(target: Window): void`
  - `sendProblems(send: ((problem: Problem) => Promise<boolean>) | null): void`: a sender for a coach or admin, null for anyone else. Until it is called at most 10 problems wait. A sender that answers false (the function isn't there) stops all reports of this tab.
- Produces in `problem-sender.ts`: `sendProblem(problem: Problem): Promise<boolean>`, which calls `report_problem`.
- Produces in the page: `<meta name="app-version" content="abc1234">` from `VERCEL_GIT_COMMIT_SHA`. In the page and not in the code, or every release would rename every file.
- `fakeSupabase` returns `problems: Row[]` (the arguments of each report; not in `writes`) and has the fault `reportProblem: 'missing' | 'drop'`.

- [ ] **Step 1: Write the unit tests** `scripts/problems.test.ts`:
  - `ids, addresses, long numbers and quoted values are taken out`
  - `a page is named without the client's id`: `/clients/<uuid>/plans` → `/clients/:id/plans`
  - `what isn't a fault of the dashboard`: failed to fetch in three browsers' words, AbortError, TimedOut, PageCodeMissing, a chunk that can't be loaded, "ResizeObserver loop", "Script error.", an extension's stack
  - `what the database refuses is noticed, reading and saving`: kind `refused`, message `42501 new row violates …`, detail `POST /rest/v1/meal_plans`, no address parameters; whoever asked still gets the whole answer
  - `refusals that are expected, a session that ended and a server that is down are not`: 23505, 22023, PGRST116, status 401, 503 without a code, 08006, auth and storage addresses
  - `the same problem is sent once a minute, and a tab sends at most 20`
  - `before it is known who is signed in they wait; for a client they are dropped`
  - `a report that fails is silent and is never reported itself`; `without the function reports stop`
  - in `work-going.test.ts`: `a report is not work that holds back a reload`
  - in `page-policy.test.ts`: `the page says which version it is`
- [ ] **Step 2: Run them.** Expected: FAIL, no module.
- [ ] **Step 3: Write the modules and join them up.** `supabase.ts`: `countedFetch(watchedFetch(…))`. `Boundary` gets `componentDidCatch`. `main.tsx` calls `watchForErrors(window)` before the first render, not while developing. `AppContent` calls `sendProblems` when the signed-in person or their role changes.
- [ ] **Step 4: Write the browser tests** in `problems.spec.ts`: a page that can't be drawn is reported once with its page and no id, and Reload isn't held back; an error in a page; a refused save, and the page still says so itself; a lost connection isn't; a client reports nothing; without the function the page works and one request is sent.
- [ ] **Step 5: Run all of them.** Expected: PASS, and the unit tests.
- [ ] **Step 6: Commit.** `feat(dash): problems are noticed and reported`

### Task 3: The page "Problems"

**Files:**
- Create: `client/src/lib/problem-list.ts`, `client/src/pages/AdminProblemsPage.tsx`, `scripts/problem-list.test.ts`
- Modify: `client/src/App.tsx` (route `/admin/problems`, for an admin only), `client/src/components/shell/AppSidebar2.tsx` (last in the admin's menu), `scripts/dash-shots/problems.spec.ts`, `scripts/dash-shots/fixtures.ts`

**Interfaces:**
- Consumes: the table of Task 1, `FRESH` and `readState` from `@/components/admin/reads`.
- Produces in `problem-list.ts`: `interface ProblemRow` (the table's columns), `problemTitle(row)`, `whoWords(people: string[], names: Map<string, string>)`, `timesWords(times)`, `lastWords(stamp: string, now: Date)`, `openAndFixed(rows): { open: ProblemRow[]; fixed: ProblemRow[] }`, `reportText(row)`, `clientOf(path): string | null`.

- [ ] **Step 1: Write the unit tests**: `Clients couldn't be shown`, `Something failed on Clients`, `The database refused something on Clients`; a client's tab is "a client's Nutrition"; a page without a name keeps its address; `Riya Menon`, `Riya Menon and 1 other`, `Riya Menon and 2 others`, `Someone` for a person who is gone; `once`, `4 times`; `today, 10:15`, `yesterday, 23:50`, `Mon 7 Dec, 10:15`; open ones by the latest first; `the report has no names and no ids`.
- [ ] **Step 2: Run them, see them fail, write the module, see them pass.**
- [ ] **Step 3: Write the browser tests**: the list with the open one first and "2 open"; Copy report puts the text on the clipboard and says so; Mark as fixed moves it to "Fixed" and "Open again" brings it back; a refused change says so and leaves it; no problems says "No problems"; a failed read has Retry; a coach who types the address gets to their own page; the bell's alert opens the page; at 390 nothing scrolls sideways and buttons are 44px; at 1024 the menu's label has room (the existing test covers it).
- [ ] **Step 4: Write the page, see them pass, look at pictures** at 1440 and 390, light and dark.
- [ ] **Step 5: Commit.** `feat(admin): Problems lists what broke, for whom and how often`

### Finish

- [ ] Section 14 of `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md`: one line that points to the new spec.
- [ ] Run everything, with the full browser tests. Fix a test that fails even once.
- [ ] One final review of the whole branch; fix what matters.
- [ ] PR description: what an admin gets, pictures, and that migration 23 is applied before the merge.
- [ ] Wait for the GitHub check `dashboard`, then mark the PR ready. Don't merge.
