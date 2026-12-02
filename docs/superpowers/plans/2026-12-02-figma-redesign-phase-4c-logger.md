# Figma Redesign: Phase 4c (Workout Logger) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the workout logger in the prototype's design (decision 6), recording duration, per-set effort, session effort and "Best yet" (decision 7) into `content` v2 keys that migration 17 reads, with every v1 guarantee kept (drafts, the outbox, recovery, choose-log, legacy text, leave dialog, rest timer).

**Architecture:**
- **Data first, no visual change:** the reducer, the draft and `serializeWorkoutExercises` learn the session details (4a's deferred Minor 7). v1 keeps working and starts saving `completedAt`.
- **Then `useLoggerController`:** every piece of state, effect and handler in `app/(app)/logger.tsx`'s `WorkoutEditor` moves into one hook with no visual change; the existing logger and `workoutRecovery` suites prove it.
- **Then the v2 view** over the same controller, and the route switches on `useDesign('logger')`. Phase 3's `/(app)/training-day` already is the prototype's "start" stage, and `/(app)/workout-summary` its saved view, so the v2 logger opens straight into the active stage.

**Tech Stack:** Expo SDK 57, RN 0.86, expo-router, TanStack Query 5, Reanimated 4, `@gorhom/bottom-sheet` 5 via `DesignSheet`, gesture handler, Jest + Testing Library.

**Spec:**
- [Roadmap](2026-12-01-figma-redesign-roadmap.md): decisions 6, 7, 12; "Workout details spec"; "Prototype bugs to fix, not copy".
- Design inventory §1.7 Workout logger (`mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma design replication plan/design_inventory.md`). Sizes and copy come from there unless overridden here.
- [4a plan](2026-12-02-figma-redesign-phase-4a-workout-details.md) and migration 17 (the keys the database reads).

## Global Constraints

- No `components/ui` imports and no hex literals under `/v2/` or `src/design` (`npm run verify:ui`). The plate colours come from new tokens, not literals.
- Touch targets ≥ 44 pt; every gesture has a visible button (decision 12); every sheet closes on a tap outside or its Close button.
- Reduce Motion: no rest pulse loop, no auto-advance slide; the 650 ms auto-advance still moves to the next exercise.
- No database change. Content stays `version: 2`; new keys are optional and absent unless recorded.
- v1 keeps working when the switch says v1 (it gains `completedAt`, nothing visible).

## Rulings (decided here; cheap to flip)

1. **Started at:** stamped once when a **new** workout first becomes ready in the logger (no saved log, no draft carrying it). Existing logs and old drafts without it stay without it; nothing is back-dated.
2. **Finished at:** stamped once on the first "Save workout" and kept on later edits. **Duration** = finishedAt − startedAt in whole seconds, stored only when 1 s ≤ d ≤ 43 200 s (12 h); otherwise absent. There is no pause in v1 or the prototype, so "excluding paused time" has nothing to exclude.
3. **Per-set effort:** the chips show during rest for the set just completed; tapping one sets it, tapping it again clears it. Un-completing a set clears its `completedAt` and `effort`.
4. **Session effort:** "How hard was today?" 1–10 starts empty with "Skip" (stores nothing). The prototype's default 7 is not copied.
5. **Best yet:** `isBestYet` (4a) against `history` already loaded; the tag shows on completed work sets only. The database recomputes the final flag.
6. **Not built (no data or a prototype stub):** "Demo" shows only when the plan exercise has a `videoLink` (opens it with `Linking`); "Coach notes" only when it has `notes`. "Remove exercise", the fixed Add/Replace lists and the static plate drawing are not copied: Add uses the existing name field with suggestions, Replace uses the plan's `substitutions`, plates use `PlateCalculatorSheet`'s maths.
7. **Leave dialog, choose-log, recovery, legacy text and "couldn't open" screens** keep v1's copy and actions, restyled with `StateCard`/`PillButton`.

## Review Focus

1. An offline workout replayed twice, or edited after a queued save: `finishedAt` and `startedAt` do not move, `completedAt` per set is kept → test in Task 1 (`serialize is stable across re-saves`).
2. A set completed, un-completed, completed again: one `completedAt` (the latest), effort cleared in between → Task 1 reducer test.
3. Opening yesterday's saved log and saving it: no `startedAt` appears, no duration → Task 1 (`existing logs are never back-dated`).
4. The rest dock and effort chips over the "Add set" button (a prototype defect): the chips sit inside the dock, never over content → Task 3 view test asserts both are reachable.
5. The app killed mid-session and reopened: the elapsed clock continues from `startedAt` → Task 3 (`elapsed comes from startedAt`).

---

### Task 1: Session details in the reducer, draft and content

**Files:**
- Modify: `mobile/src/features/workout/workoutReducer.ts`, `workoutSave.ts`, `useWorkoutSession.ts` (`asDraft`, `exercisesFromContent`, the `save` call), `mobile/src/hooks/useWorkoutDraft.ts` (`DraftData.session?`)
- Test: `workoutReducer.test.ts`, `workoutSave.test.ts`, `useWorkoutSession.test.tsx`

**Interfaces:**
- Produces: `WorkoutSet.effort?: SetEffort`, `WorkoutSet.completedAt?: string`; `WorkoutState.session: { startedAt?: string; finishedAt?: string; sessionEffort?: number }` (initial `{}`); actions `START_SESSION { at }`, `FINISH_SESSION { at }` (both no-ops when already set), `SET_EFFORT { exerciseIndex, setIndex, effort: SetEffort | null }`, `SET_SESSION_EFFORT { value: number | null }`; `COMPLETE_SET`/`TOGGLE_SET` take `at?: string`. `serializeWorkoutExercises(exercises, selectedDay, session?)` writes `startedAt`, `finishedAt`, `durationSeconds` (Ruling 2), `sessionEffort`. `useWorkoutSession(...).startSession()` and `save()` stamping `FINISH_SESSION` before serialising.

- [ ] **Step 1: Failing tests:** reducer — `completing stamps completedAt; un-completing clears it and effort`; `START_SESSION and FINISH_SESSION never overwrite`; `SET_EFFORT toggles`. Save — `duration only within 1 s–12 h`; `serialize is stable across re-saves` (two serialisations after a title edit keep the same session keys); `existing logs are never back-dated` (`exercisesFromContent` of a log without session keys → `session` `{}`, and the session hook does not stamp `startedAt` for a `logId`). Round-trip: content with effort/completedAt/session → `exercisesFromContent` → serialise → equal keys.
- [ ] **Step 2:** `npx jest src/features/workout --forceExit` → fail.
- [ ] **Step 3:** Implement. The reducer stays pure (callers pass `at: new Date().toISOString()`). `startSession` dispatches `START_SESSION` once when the entry is ready, the source is not `server`, and `state.existingLogId` is null.
- [ ] **Step 4:** `npx jest src/features/workout src/hooks app --forceExit` + `npx tsc --noEmit` → pass.
- [ ] **Step 5:** Commit `feat(mobile): logger records set times, effort and session details`.

### Task 2: `useLoggerController` (no visual change)

**Files:**
- Create: `mobile/src/features/workout/useLoggerController.ts`
- Modify: `mobile/app/(app)/logger.tsx` (`WorkoutEditor` renders from the controller)

**Interfaces:**
- Produces: `useLoggerController({ userId, date, logId, outboxId, initialDay })` returning `{ session, state, edit, index, setIndex, current, prescription, history, exerciseSuggestions, localStatus, review, result, submittedReview, receiptRevision, openReview, closeReview, save, finish, continueWorkout, continueLabel, chooseDay, addExercise, newExercise, setNewExercise, completeSet(setId, suggestion), toggleSet(setId), restPreference, restActions, activity, localError, requestLeave }` where `requestLeave` holds the v1 leave-dialog logic (Alert copy unchanged) and `chooseDay` the day-replace dialog.

- [ ] **Step 1:** Move the logic; the route keeps only layout.
- [ ] **Step 2:** `npx jest app src/components/logger src/features/workout --forceExit` (logger, `ExerciseSlide`, `workoutRecovery`) unchanged and green; `npx tsc --noEmit`.
- [ ] **Step 3:** Commit `refactor(mobile): useLoggerController holds the logger's state`.

### Task 3: v2 active logger

**Files:**
- Create in `mobile/src/features/workout/v2/`: `LoggerView.tsx` (props only: header, progress, exercise head, set rows, Add set, tools, rest dock with effort chips, undo toast), `SetEditorSheet.tsx`, `loggerFixtures.ts`; tests `LoggerView.test.tsx`, `SetEditorSheet.test.tsx`
- Move: `NumberStepper` from `features/checkin/v2/NumberSheet.tsx` to `src/design/NumberStepper.tsx` with a `{ label, unit, step, decimals, min, max }` row and an optional `extra` link slot (for "Use BW"); the check-in imports it from there.
- Add tokens: `plate20`, `plate10`, `plate5` (+ ink on each) in `@/theme/tokens`.

Behaviour (inventory §1.7 "Stage active", minus Ruling 6):
- Header: Close (keeps the draft, through `requestLeave`), title + elapsed `m:ss` from `session.startedAt` (no clock when absent), overview button.
- Progress "Exercise n of N" + "done/total sets", 5 px track.
- Rows: current (first undone) / done / warm-up states; tap weight or reps → `SetEditorSheet` (±2.5 kg / ±1 rep / ±5 s, "Use BW" for weight, "Type it"); the check completes through `completeSet` (rest auto-start as v1); "Best yet" tag (Ruling 5). Swipe a row left > 65 px removes it (at least one set stays) with the undo toast for 5 s; the row also has a "Remove set" accessibility action.
- All sets done → next unfinished exercise after 650 ms. Swipe > 70 px or Previous/Next buttons change exercise.
- Rest dock (v1 timer): ring, "REST"/"TIME FOR SET n", −15 s, +15 s, Skip; effort chips inside the dock while rest runs (Ruling 3).
- Timed exercise: "Start {n} s timer" / "Stop timer" counts the current set's seconds.

- [ ] **Step 1: Failing tests:** `the current set is the first undone`; `completing calls completeSet and shows effort chips while rest runs`; `effort chip toggles`; `elapsed comes from startedAt` (fake clock: startedAt 19:02 ago → "19:02"); `no clock without startedAt`; `best yet shows only on a completed work set`; `swipe-remove keeps one set and offers Undo`; `editor stepper clamps; Use BW sets 0`.
- [ ] **Step 2:** `npx jest src/features/workout/v2 --forceExit` → fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Pass + `npx tsc --noEmit` + `npm run verify:ui`.
- [ ] **Step 5:** Commit `feat(mobile): active workout logger in the new design`.

### Task 4: v2 sheets, review, summary and the route

**Files:**
- Create in `mobile/src/features/workout/v2/`: `LoggerSheets.tsx` (overview, options with the auto-start toggle and Replace from `substitutions`, add with suggestions, coach notes, plates over `PlateCalculatorSheet` maths), `LoggerReview.tsx`, `LoggerSummary.tsx` (stats from `reviewWorkout`, this session's best, "How hard was today?" with Skip), `LoggerScreenV2.tsx` (controller → views, plus the v1 non-ready screens restyled); test `LoggerScreenV2.integration.test.tsx` (harness from `workoutRecovery.integration.test.tsx`)
- Modify: `mobile/app/(app)/logger.tsx` (switch on `useDesign('logger')`), `src/design/variant.ts` (`'logger'` screen key if missing), gallery fixtures (logger-active, logger-rest, logger-editor, logger-review, logger-summary, logger-overview)

- [ ] **Step 1: Failing integration tests:** `it('logs a session offline with effort and duration')` (start → complete sets → effort Hard → Finish → effort 8 → Save offline → queued content has `startedAt`, `finishedAt`, `durationSeconds`, `sessionEffort` 8, set `effort` 'hard'); `it('Skip stores no session effort')`; `it('recovers a blocked save as in v1')`; `it('the leave dialog keeps the draft')`; `it('editing a saved log keeps its times')`.
- [ ] **Step 2:** fail → implement → `npx jest src/features/workout app --forceExit`, `npx tsc --noEmit`, `npm run verify:ui` pass.
- [ ] **Step 3:** After save, success routes to `/(app)/workout-summary` with the log id (synced) or shows the saved-on-this-device state (queued), with "Back to Training".
- [ ] **Step 4:** Commit `feat(mobile): workout review, summary and sheets in the new design`.

### Task 5: Device flow, docs and full verification

- Create `mobile/.maestro/v2/workout.yaml` (sign in → Training → Start session → complete two sets → effort chip → Finish → Skip → Save → kill and relaunch → the session is in history) and add it to the v2 contract test.
- DESIGN.md "Built in Phase 4c", roadmap Phase 4 row (Phase 4 built; device runs and migration 17 wait for the owner).
- Full verify: `npx tsc --noEmit`, the CI-like typecheck, `npm run lint`, `npm run verify:ui`, `npx jest --forceExit`.
- Commit `docs: Phase 4c workout logger`.
