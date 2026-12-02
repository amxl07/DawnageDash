# Figma Redesign: Phase 4b (Home and Check-in) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home, the Check In hub and a one-question-at-a-time check-in editor in the prototype's design, behind the per-screen design switch, with every existing data guarantee kept (drafts, the outbox, offline pack, blocked delivery, past days).

**Architecture:**
- **Home:** first move every derivation out of `app/(app)/(tabs)/index.tsx` into `useHomeModel` with no visual change (the existing 320-line route test proves it). Then a pure `HomeView` (props only) and `HomeScreenV2` that maps the model to props.
- **Check-in:** the v2 editor is a new view over the **unchanged** `useCheckInEditor` (drafts, outbox, receipts, date changes, blocked delivery). It needs only two small hook options. Words map to fixed numbers in the existing 1–10 columns; nothing changes in the database.
- **Switch:** `useDesign('home')` in the Home route and `useDesign('checkin')` in the check-in tab and editor routes, like Phase 3.

**Tech Stack:** Expo SDK 57, RN 0.86, expo-router, TanStack Query 5, Reanimated 4, `@gorhom/bottom-sheet` 5 (through `DesignSheet`), react-native-gesture-handler, Jest + Testing Library.

**Spec:**
- [Roadmap](2026-12-01-figma-redesign-roadmap.md): owner decisions 3, 4, 5, 8, 12 and 15; "Prototype bugs to fix, not copy".
- Design inventory: `mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma design replication plan/design_inventory.md` §1.3 Home, §1.4 Daily check-in flow, §1.5 Check-in history. Each view task cites its section; values (sizes, copy) come from there unless this plan overrides them.

## Global Constraints

- No `components/ui` imports and no hex literals under `/v2/` or `src/design` (`npm run verify:ui`).
- Text honours the OS text size: `maxFontSizeMultiplier` 1.6 (the kit's `Text` does this).
- White on coral: `#DC6444` (`brand`) only behind large white text; `#B9472A` (`brandStrong`/button token) behind small white text.
- Touch targets ≥ 44 pt (use `hitSlop` where the drawn size is smaller).
- Every gesture has a visible button too (decision 12); every sheet closes on a tap outside or a button.
- Reduce Motion: no auto-advance animation, no loops; the 400 ms confirm still advances.
- No new database columns, tables or queries beyond `notifications` (read unread `plan_updated`, mark read — both already allowed by migration 16's policies).
- v1 screens keep working unchanged when the switch says v1.

## Rulings (decided here; cheap to flip)

1. **Word values** (decision 3): every 4-word question saves 2, 5, 7, 9 (first word to last). Older values show the **nearest** word; a tie (6 or 8) shows the **lower** word. An untouched old value is never rewritten: only tapping a word writes its number.
2. **Sleep** (decision 4): the prototype's "How did you sleep?" quality question is dropped; sleep hours is the second row of "Your numbers". "Pre-filled from last night" = the previous check-in's hours shown as "Last time" and applied by "All same as last time", like the other numbers (no Health sleep import yet).
3. **Optional in v2** (decision 5): notes, protein, carbs and fats. The other numbers and every question stay required. v1 keeps its rules.
4. **"How did it go?"** (decision 5): asked right after "Did you train today?" only for Done or Cardio. Words: Tough 2, Okay 5, Good 7, Strong 9. Changing the answer to Rest day or Not today removes the question; `toPayload` already sends null.
5. **Coach card** (decision 8): shows only for an unread `plan_updated` notification. Copy is neutral (no words put in the coach's mouth): pill "{Coach first name}, your coach", text "Your plan has been updated. Have a look before your next session." "Not now" and "Open plan" both mark it read; "Open plan" then opens Training.
6. **No invented numbers:** no step goal ring (no target exists), no "about N min" session estimate, no "Compared with last week" insight card. They return when real data exists.
7. **Weigh-in tile** → `/(app)/measurements` with the label "Progress" (the morning weight is part of the check-in).
8. Weekly feedback stays reachable from You; it is not on v2 Home (Phase 5 redesigns it).

## Review Focus

1. Editing an older record whose energy is 6: review shows "Steady"; saving without touching energy keeps 6 (Task 2, Task 5 test).
2. Leaving the editor mid-way (back gesture, tab, app to background) never loses an answer: the draft flushes and the hub shows "Continue where you left off" (Task 5 test).
3. Offline: a check-in submits to the outbox, the done view says "Saved on this device", and Home's week strip marks today done (Task 5, Task 3 tests).
4. A blocked delivery shows its reason and "Retry sync" in the editor, and Home's "needs attention" card links to it (Task 3, Task 5 tests).
5. Switching "Did you train today?" from Done to Rest day after answering "How did it go?" submits `workout_performance: null` (Task 5 test).

---

### Task 1: `useHomeModel` (no visual change)

**Files:**
- Create: `mobile/src/features/home/useHomeModel.ts`
- Modify: `mobile/app/(app)/(tabs)/index.tsx`
- Test: `mobile/src/screens/__tests__/tabs/index.test.tsx` (unchanged, must stay green)

**Interfaces:**
- Produces: `useHomeModel(): HomeModel`, where `HomeModel` is every value `index.tsx` lines 27–76 compute today, under the same names: `today, data, local, profile, rows, plan, assigned, pending, needsAttention, pendingDays, logged, trainingCurrent, nextSession, queuedToday, action, program, sessionInHero, showWelcome, showDailySummary, week, weeklyIsOptional, refresh`, plus `coachLookup` (`data.coach` mapped exactly as `TodayBrief`'s `coach` prop is today).

- [ ] **Step 1:** Move the derivations verbatim into `useHomeModel`; `HomeScreen` calls it and keeps its JSX and navigation callbacks.
- [ ] **Step 2:** Run `npx jest src/screens/__tests__/tabs/index.test.tsx src/features/home --forceExit` → all pass, no test edited.
- [ ] **Step 3:** Commit `refactor(mobile): useHomeModel holds Home's derived state`.

### Task 2: Check-in words, questions and v2 validation

**Files:**
- Create: `mobile/src/features/checkin/v2/checkin-questions.ts`, test `checkin-questions.test.ts`
- Modify: `mobile/src/lib/checkin-validation.ts` (+ its test), `mobile/src/features/checkin/useCheckInEditor.ts` (+ its test)

**Interfaces:**
- Produces:
  - `type ChoiceQuestion = { id: 'energyLevel' | 'stressLevel' | 'hungerLevel' | 'digestion' | 'workoutStatus' | 'workoutPerformance' | 'nutritionScore'; group: 'Readiness' | 'Recovery' | 'Training & nutrition'; kicker: string; question: string; hint: string; choices: readonly { label: string; value: number | string }[]; low?: string; high?: string; compact?: boolean }`
  - `CHECK_IN_QUESTIONS: readonly ChoiceQuestion[]` in this order (copy from inventory §1.4, minus sleep): energy (Low, Steady, Good, High; low "Running low", high "Full of energy"), stress (Low, Manageable, Elevated, High; "At ease" / "Under pressure"), hunger (Low, Normal, Hungry, Very hungry; "Not hungry" / "Very hungry"), digestion (Normal `none`, Bloated `bloated`, Constipated `constipated`, Unsettled `diarrhea`; compact), training → `workoutStatus` (Done `done`, Cardio `cardio_day`, Rest day `rest_day`, Not today `no`; compact), `workoutPerformance` (kicker "Training", question "How did it go?", hint "Compared with what you planned.", Tough/Okay/Good/Strong), nutrition (Not today, Somewhat, Mostly, On plan; "Off plan" / "On plan"; hint "An honest answer helps your coach.").
  - `visibleQuestions(form: FormState): readonly ChoiceQuestion[]` — drops `workoutPerformance` unless `requiresWorkoutPerformance(form.workoutStatus)`.
  - `selectedChoice(question, value): number` (index, or −1) — exact match for strings; nearest for numbers, ties to the lower word.
  - `type NumberRow = { id: 'morningWeight' | 'sleepHours' | 'dailySteps' | 'waterLiters' | 'calorieIntake' | 'protein' | 'carbs' | 'fats'; label: string; unit: string; step: number; decimals: number; min: number; max: number; macro?: true }`
  - `CHECK_IN_NUMBERS: readonly NumberRow[]` — Weight kg .1/1, Sleep h .5/1, Steps steps 500/0, Water L .1/1, Calories kcal 50/0, then macros Protein/Carbs/Fats g 5/0 (`macro: true`). min/max from `CHECK_IN_FIELDS` (macros: 0–1000).
  - `V2_OPTIONAL: readonly (keyof FormState)[] = ['notes', 'protein', 'carbs', 'fats']`
  - `firstUnanswered(form): number` — index into `visibleQuestions(form)`, or its length when all are answered (the numbers step).
  - `validateCheckIn(form, optional?: readonly (keyof FormState)[])` and `validateCheckInStep(step, form, optional?)`: an optional field that is null or blank has no error; a filled one keeps its range check.
  - `useCheckInEditor(initialDate, options?: { optional?: readonly (keyof FormState)[] })` — passes `optional` to `validateCheckIn` in `submit`.

- [ ] **Step 1: Failing tests** in `checkin-questions.test.ts`:
  - `test('words save fixed numbers')`: every 4-word numeric question's values are `[2, 5, 7, 9]`.
  - `test('older values show the nearest word, ties go lower')`: energy `selectedChoice` for 1,2,3,4,5,6,7,8,9,10 → `[0,0,0,1,1,1,2,2,3,3]`; `null` → −1.
  - `test('How did it go? only after Done or Cardio')`: ids of `visibleQuestions` with `workoutStatus` `done` include `workoutPerformance` right after `workoutStatus`; with `rest_day` they don't.
  - `test('first unanswered question')`: empty form → 0; energy+stress answered → 2; all answered with `no` → 6 (numbers).
  - In `checkin-validation.test.ts`: `test('optional fields may be blank but not out of range')`: a complete form with notes '' and protein null → `validateCheckIn(form, V2_OPTIONAL).errors` is `{}`; protein −1 → has `protein`; without `optional` the old errors remain.
  - In `useCheckInEditor.test.tsx`: `test('submits without notes or macros when they are optional')` → `submit()` resolves `'synced'` (or `'queued'`) instead of `'invalid'`.
- [ ] **Step 2:** Run `npx jest src/features/checkin src/lib/checkin-validation --forceExit` → the new tests fail.
- [ ] **Step 3:** Implement as above.
- [ ] **Step 4:** Same command → pass.
- [ ] **Step 5:** Commit `feat(mobile): check-in words, questions and v2 optional fields`.

### Task 3: Home v2

**Files:**
- Create: `mobile/src/features/home/v2/HomeView.tsx` (+ `HomeView.test.tsx`), `mobile/src/features/home/v2/HomeScreenV2.tsx`, `mobile/src/features/home/useCoachPlanNotice.ts` (+ test)
- Modify: `mobile/app/(app)/(tabs)/index.tsx` (default export switches on `useDesign('home')`; v1 body becomes `HomeScreenV1`), `mobile/src/features/shell/v2/galleryFixtures.tsx` (home, home-loading, home-empty, home-error, home-offline, home-attention)

**Interfaces:**
- Consumes: `useHomeModel()` (Task 1); kit `DesignScreen`, `Surface`, `Text`, `PillButton`, `ProgressTrack`, `Avatar`/`initial`, `Icon`, `SectionTitle`, `StateCard`, `Skeleton`.
- Produces:
  - `useCoachPlanNotice(): { notice: { id: string } | null; dismiss: () => void }` — query key `['notifications', uid, 'plan-updated']`, `select id from notifications where kind = 'plan_updated' and read_at is null order by created_at desc limit 1`; `dismiss` sets `read_at = now()` and removes it from the cache at once (optimistic). Not in the gym-ready pack.
  - `HomeView(props: HomeViewProps)` where `HomeViewProps = { state: { kind: 'loading' } | { kind: 'error'; onRetry } | { kind: 'ready' }; dateLabel: string; greeting: string; firstName: string; dayNumber: number | null; goal: { done: number; planned: number } | null; action: { label: string; onPress } | null; attention: { title: string; message: string; onOpen } | null; coach: { name: string; onDismiss; onOpen } | null; session: { title: string; detail: string; onStart } | null; week: { label: string; date: number; state: 'done' | 'miss' | 'today' | 'future' | 'attention' }[]; metrics: { steps: { value: number; when: string } | null; weight: { value: number; bars: number[] } | null }; weekly: { sessions: { done: number; planned: number } | null; checkIns: { done: number; elapsed: number } }; assessment: { completed: number; total: number } | null; onProfile; onCheckIn; onTraining; onNutrition; onProgress; onHistory; onAssessment }`.

Layout and copy: inventory §1.3 items 1–10 in order, with Rulings 5–8. Goal card: "You're {done} of {planned} sessions into this week" (no plan: "Your plan comes next"); its small link and the bolt button run `action` (`TodayAction.title`), falling back to "Check in for today". `attention` renders as a `StateCard` (kind local) above the goal card with "Review". Week strip maps `RecordDay`: synced/queued → done; blocked → attention (brand ring); today without a record → today (plus); past absent → miss; later → future. Weight bars: the last 7 morning weights scaled to 12–31 px; the newest bar is brand. Loading/empty/error per §1.3 "Preview states"; offline with nothing cached uses `StateCard` kind network.

- [ ] **Step 1: Failing tests** (`HomeView.test.tsx`, fixtures from the gallery):
  - `test('shows the week goal and the next session')`: text "You're 3 of 4 sessions into this week" and "Start session" present; pressing it calls `session.onStart`.
  - `test('coach card only for an unread plan update')`: `coach: null` → no "Open plan"; with `coach` → "Riya, your coach", and "Not now" calls `onDismiss`.
  - `test('a blocked record needs attention first')`: `attention` set → its title appears before the goal card text; "Review" calls `onOpen`.
  - `test('week strip states are labelled')`: each day cell's accessibility label is "{weekday} {date}, {Checked in|Missed|Today|Needs attention|Upcoming}".
  - `test('no numbers are invented')`: `metrics.steps: null` and `weight: null` → no "Steps"/"Morning weight" cards; no "%" anywhere.
  - `useCoachPlanNotice.test.ts`: `test('dismiss marks read and hides the card at once')`.
- [ ] **Step 2:** Run `npx jest src/features/home --forceExit` → fail.
- [ ] **Step 3:** Implement `useCoachPlanNotice`, `HomeView`, then `HomeScreenV2` (maps `useHomeModel` + `useCoachPlanNotice` + `weeklyRecap` to props; navigation exactly as v1: check-in → `/(app)/(tabs)/check-in`, training → `plans` `view=plan`, session → `/(app)/logger` with `day`, history → check-in tab `history=1`, progress → `/(app)/measurements`, assessment → `/(app)/profile` `assessment=1`, avatar → `/(app)/(tabs)/more`), the route switch and the gallery fixtures.
- [ ] **Step 4:** `npx jest src/features/home src/screens/__tests__/tabs src/features/shell --forceExit` → pass; `npm run verify:ui` → pass.
- [ ] **Step 5:** Commit `feat(mobile): Home in the new design`.

### Task 4: Check In hub v2 and history

**Files:**
- Create: `mobile/src/features/checkin/v2/CheckInHubView.tsx` (+ test), `CheckInHubV2.tsx`, `CheckInCalendar.tsx` (+ test)
- Modify: `mobile/app/(app)/(tabs)/check-in.tsx` (switch on `useDesign('checkin')`), gallery fixtures (checkin-hub-start, checkin-resume, checkin-recorded, checkin-history)

**Interfaces:**
- Consumes: the same reads as `CheckInHub` (it stays the v1 hub and the source of the entry/param logic — reuse `resolveCheckInEntry`, `localCheckInDays`, `useHomeLocal`, `useRecentCheckIns`, `useLatestCheckIn`, `useDailyCheckIns(enabled)`); `firstUnanswered`, `visibleQuestions` (Task 2).
- Produces: `CheckInHubView({ today, state, week, calendar, pastDays, onOpen, onHistoryMonth })` with `state` one of `{ kind: 'loading' } | { kind: 'start' } | { kind: 'resume'; answered: number; total: number } | { kind: 'recorded'; dayNumber: number | null; pending: 'queued' | 'blocked' | null } | { kind: 'earlier-draft'; date: string }`.
  - `CheckInCalendar({ month: string /* YYYY-MM */, marked: Record<string, 'done' | 'queued' | 'blocked'>, today, minMonth, onMonth, onSelect })` — previous/next clamp to `[minMonth, current month]`; future days disabled; 44 pt cells.

Layout: inventory §1.4 "Resume" and "Submitted / summary", §1.5 list view. Recorded state: completion mark, day pill, "Today is recorded.", week reward (7 days, done = record exists), "Edit today's check-in" and "Start today's session". Queued shows "Saved on this device"; blocked shows "Your record needs attention" with "Review". "Past days" lists up to 14 records: date, "{energy word} energy · {weight} kg", status pill. Tapping a day opens the editor for that date.

- [ ] **Step 1: Failing tests:**
  - `test('resume shows how many answers are saved')`: `{ kind: 'resume', answered: 3, total: 8 }` → "3 of 8 answered", "Continue check-in".
  - `test('recorded today offers edit and the session')`.
  - `test('calendar never goes past this month or before the first record')`: next disabled on the current month; previous disabled on `minMonth`; a future day isn't pressable.
  - `test('past days use the nearest word')`: a row with energy 6 reads "Steady energy".
- [ ] **Step 2:** `npx jest src/features/checkin/v2 --forceExit` → fail.
- [ ] **Step 3:** Implement; the hub's resume count = `firstUnanswered(draft.form)` of `visibleQuestions(draft.form).length + 1`.
- [ ] **Step 4:** Same command + `npx jest src/features/checkin/CheckInHub.test.tsx --forceExit` + `npm run verify:ui` → pass.
- [ ] **Step 5:** Commit `feat(mobile): Check In hub and history in the new design`.

### Task 5: Check-in editor v2

**Files:**
- Create in `mobile/src/features/checkin/v2/`: `CheckInFlowV2.tsx` (screen + editor wiring), `QuestionCard.tsx`, `NumbersCard.tsx`, `NumberSheet.tsx`, `CheckInReview.tsx`, `CheckInDone.tsx`; tests `QuestionCard.test.tsx`, `NumberSheet.test.tsx`, `CheckInFlowV2.integration.test.tsx`
- Modify: `mobile/app/(app)/daily-check-in.tsx` (switch on `useDesign('checkin')`), gallery fixtures (checkin-question, checkin-numbers, checkin-number-sheet, checkin-review, checkin-done)

**Interfaces:**
- Consumes: `useCheckInEditor(date, { optional: V2_OPTIONAL })` (no `NumericCommitProvider`: every number commits through the sheet's "Use this value"), `registerCheckInExitGuard`, `findPreviousCheckIn`, `prefillFrom`, `resolveProgramStatus`, Task 2 exports.
- Produces: `CheckInFlowV2()` route component; `NumberSheet({ row, value, last, onUse, onClose })`; `QuestionCard({ question, value, onChoose, position, total })`.

Behaviour (inventory §1.4, minus Rulings 2 and 6):
- Position is local state: questions (`visibleQuestions`), then numbers, then review. On load it starts at `firstUnanswered(form)` for a draft, at review for a submitted record being edited, at 0 otherwise. The receipt (done) view shows when `useCheckInEditor` says so (same `showReceipt` rule as v1).
- Choosing a word: `setField`, show the confirm state, advance after 400 ms. Back link and a right swipe (> 70 px) go back one step.
- Numbers: 5 required rows, "Add macros" reveals 3 optional rows; each row shows the value or "Last time · {value} {unit}" as a placeholder. "All same as last time" fills only empty rows from `prefillFrom(previous)` and goes to review. Continue validates the numbers step with `V2_OPTIONAL` and opens the first invalid row's sheet.
- Number sheet: −/+ 64 pt with press-and-hold repeat every 130 ms, clamped to min/max and rounded to `decimals`; "Type it" ↔ "Use stepper"; "Use this value" commits. The value starts at the current answer, else the last value, else the row's min.
- Review: groups Readiness (energy, stress), Recovery (hunger, digestion), Training & nutrition (training, how it went, nutrition), Your numbers (5 rows + filled macros); chips jump to their step. Then "Anything to tell your coach?" (optional, multiline, 500 chars). Footer: primary label as v1 (`Save changes` / `Save check-in & start Day 1` / `Submit check-in` / `Submit for this day`) and a status line ("Saved on this device" while a draft is stored). The editor is a stack screen, so no tab bar covers it.
- Done: completion mark (halo only with motion on), day pill, "Day {n} recorded" just after submit or "Today is recorded." on revisit, `p` "Saved on this device. It sends when you're back online." when queued, week reward, "Back to Home", "Start today's session", "Edit today's check-in".
- Kept from v1, same copy: invalid/future date screen, load error with "Start a local record for this day", blocked delivery reason + "Retry sync", storage failure + "Retry saving" / "Discard draft", leave guard (`usePreventRemove` + flush + `registerCheckInExitGuard`), flush on background. "Start again" (first question, when a draft exists) calls `discardDraft`.

- [ ] **Step 1: Failing tests:**
  - `QuestionCard.test.tsx`: `test('the selected word is announced')` (`accessibilityState.selected`, role radio); `test('an older value selects the nearest word')`.
  - `NumberSheet.test.tsx`: `test('stepper clamps and rounds')` (weight 399.95 + → 400.0, steps 0 − → 0); `test('typed text commits only on Use this value')`; `test('holding + repeats')` (fake timers: press-in, advance 390 ms → +3 steps).
  - `CheckInFlowV2.integration.test.tsx` (harness from `CheckInJourney.integration.test.tsx`: mocked Supabase, outbox, AsyncStorage):
    - `it('records a full day offline and shows Saved on this device')`: answer 6 questions, fill numbers via "All same as last time", submit offline → outbox has one item with `energy_level` 7 for "Good", `notes` null, `protein` from last time; done view text.
    - `it('restores a half-finished draft at the first unanswered question')`: answer 3, unmount, remount → question 4 shown; hub resume count.
    - `it('keeps an untouched older value')`: existing row energy 6 → edit → change stress only → submitted payload `energy_level` 6.
    - `it('drops How did it go? when training changes to Rest day')` → payload `workout_performance` null.
    - `it('shows the blocked reason and retries')`: a 403 delivery → "This account does not currently have permission…" and "Retry sync".
    - `it('flushes the draft when leaving mid-way')`: answer 2, trigger the exit guard → draft stored with both answers.
- [ ] **Step 2:** `npx jest src/features/checkin/v2 --forceExit` → fail.
- [ ] **Step 3:** Implement the cards, sheet, review, done, then `CheckInFlowV2` and the route switch.
- [ ] **Step 4:** `npx jest src/features/checkin --forceExit` + `npx tsc --noEmit` + `npm run verify:ui` → pass.
- [ ] **Step 5:** Commit `feat(mobile): one-question check-in editor in the new design`.

### Task 6: Device flow file, docs and full verification

**Files:**
- Create: `mobile/.maestro/v2/home-checkin.yaml` (runs on a build with `EXPO_PUBLIC_DESIGN=v2`: sign in → Home "Check in" tile → answer every question → "All same as last time" → Submit → "Today is recorded." visible on the hub after relaunch). Add it to `src/__tests__/maestro-contract.test.ts`'s `flows`.
- Modify: `mobile/DESIGN.md` ("Built in Phase 4b"), roadmap Phase 4 row, `.superpowers` ledger.

- [ ] **Step 1:** Write the flow; `npx jest src/__tests__/maestro-contract.test.ts --forceExit` → pass.
- [ ] **Step 2:** Docs.
- [ ] **Step 3:** Full verify: `npx tsc --noEmit`, the CI-like typecheck (tsconfig with `typeRoots`, `app/**` + `src/**` only), `npx eslint .`, `npm run verify:ui`, `npx jest --forceExit` → all pass. Device run of the flow is deferred to the owner's Android phone.
- [ ] **Step 4:** Commit `docs: Phase 4b Home and check-in`.
