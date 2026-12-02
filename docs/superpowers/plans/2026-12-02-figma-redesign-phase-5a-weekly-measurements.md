# Figma Redesign Phase 5a: Weekly feedback and Measurements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Weekly feedback and Measurements render in the new design behind `useDesign('weekly')` and `useDesign('measurements')`, over the same data and save logic as v1.

**Architecture:** Weekly feedback already has its controller (`useWeeklyFeedbackController`), so its v2 is views plus a review step. Measurements first moves the sheet's save logic into `useMeasurementEditor` (v1 and v2 share it), and adds a pure `weightTrend` model for the chart. Views are props-only in `src/features/<feature>/v2/`; the route files switch.

**Tech Stack:** Expo SDK 57, RN 0.86, expo-router, TanStack Query 5, react-native-svg, `@gorhom/bottom-sheet` through `DesignSheet`, Jest + RNTL.

**Spec:** [Roadmap](2026-12-01-figma-redesign-roadmap.md) Phase 5; design inventory §1.10 Weekly feedback and §1.11 Measurements (`mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma design replication plan/design_inventory.md`, lines 713–789). Sizes and copy come from there unless a ruling below overrides them.

## Global Constraints

- No `components/ui` imports and no hex literals under `/v2/` or `src/design` (`npm run verify:ui`).
- Touch targets ≥ 44 pt; every sheet closes on a tap outside or its Close button; Reduce Motion removes decorative motion.
- No database change. Weekly answers stay the web's exact strings (`WEEKLY_STEPS`, "values must match the web byte-for-byte"); measurements stay 20–250 cm.
- v1 keeps working when the switch says v1; its tests stay green unchanged except for imports.
- Accessible names and testIDs carry over from v1 (`measurement-add`, `weekly-step-title`, `progress-skeleton`).

## Rulings (decided here; cheap to flip)

1. **Weekly questions are the real ones.** The prototype's sample questions are not copied. Radio fields render as the design's answer chips (two per row, wrapping), the 1–10 stress scale as its 5×2 number chips, number fields as an input with the daily-average hint (`weeklyObservationHint`), long answers as its textarea.
2. **Review before sending** (prototype): the last step's primary is "Review answers" (validates the step); the review lists every step with "Edit" and "Send to coach" (the controller's `submit`). Editing from review shows "Back to review" on each step.
3. **Weekly dialogs keep v1's copy**: the leave Alert, the conflict screen, the "Check-in sent / Retry" cleanup screen, history and daily-record errors. The prototype's centred leave sheet is not built.
4. **Past weeks** come from `history`: week label, "Shared with {coach first name}" (or "Shared with your coach"), "Sent". Tapping a sent week opens a sheet with its answers (v1 shows them too). A draft for this week is the primary button ("Continue this week’s feedback"), not a row.
5. **Sent page:** "Sent to {coach first name}" (fallback "Sent to your coach"), the design's copy, a card with the week label, "Back to You", and v1's "Add measurements" and "Add progress photos" as links.
6. **The chart is morning weight from daily check-ins** (as the design). Daily = the last 7 days with a weight; Weekly = the last 7 Monday-first weeks' averages; Monthly = the last 7 calendar months' averages. Only recorded values are plotted; no smoothing, no invented points. Under 2 points: no line, the copy "Log your morning weight in the check-in to see a trend." The badge shows the change across the shown points ("−1.7 kg"). Weekly is the default.
7. **Measurement cards** use v1's five fields in v1's order with the latest value and the change since the previous entry that has that field; a missing value shows "—" without a change. v1's collapsible "Weight summary" is dropped (the badge covers it).
8. **The add sheet** prefills from the last entry (v1). Each row is −/+ (±0.1 cm, clamped 20–250) around a typed value, so a first entry can be typed. History rows open the same sheet in edit mode (v1: date fixed).

## Review Focus

1. A weekly draft restored mid-flow, then "Review answers" with a required field emptied: the review is not shown and the error summary is → Task 1 test `review needs a valid last step`.
2. Sending from review while history is not ready: v1's "Retry submitted history before sending" shows, nothing is sent → Task 1 test.
3. Weight data with gaps (no weights for two weeks): weekly points skip the empty weeks instead of plotting 0 → Task 3 test `empty buckets are skipped`.
4. A measurement edited while a background refetch replaces the row: the sheet keeps the opened values (the v1 open-session rule) → Task 3 `useMeasurementEditor` test.
5. Typing "78,4" or "300" in a measurement row: an error, nothing saved → Task 4 test.

---

### Task 1: Weekly feedback views and the review step

**Files:**
- Create: `mobile/src/features/weekly/v2/WeeklyViews.tsx` (props only: `WeeklyLanding`, `WeeklyStep`, `WeeklyReview`, `WeeklySent`, `WeeklyAnswersSheet`), `mobile/src/features/weekly/v2/WeeklyFeedbackV2.tsx` (controller → views, plus the v1 non-ready states restyled), `weeklyFixtures.ts`
- Modify: `mobile/src/features/weekly/useWeeklyFeedbackController.ts` (return `validateCurrentStep`), `mobile/app/(app)/weekly-feedback.tsx` (switch on `useDesign('weekly')`), gallery fixtures (`weekly-list`, `weekly-step`, `weekly-review`, `weekly-sent`)
- Test: `WeeklyViews.test.tsx`, `WeeklyFeedbackV2.integration.test.tsx` (mocks as in `CheckInFlowV2.integration.test.tsx`; the controller's own data hooks mocked as in its existing tests)

**Interfaces:**
- Consumes: `useWeeklyFeedbackController()` (existing return plus `validateCurrentStep(): boolean`), `useCoach()` (`data.kind === 'assigned' ? data.coach.full_name`), `WEEKLY_STEPS`.
- Produces: `WeeklyFeedbackV2()`; `WeeklyStep({ step, total, title, description, fields, form, errors, hint(key), onChange(key, value), onBack, onContinue, continueLabel, backToReview })`.

- [ ] **Step 1: Failing tests:** views — `radio fields are answer chips with selected state`; `stress is 1–10 number chips`; `step header reads "Step n of 5" and the percentage`. Integration — `start, answer five steps, review, send` (submit called once with the answers); `review needs a valid last step`; `Edit from review returns with Back to review`; `history not ready blocks sending with v1 copy`; `a sent week opens its answers`.
- [ ] **Step 2:** `npx jest src/features/weekly --forceExit` → fail.
- [ ] **Step 3:** Implement. Flow top bar: Close (router.back → the controller's leave Alert), "Step n of 5" + title, percentage; 5 px progress; footer Back / Continue (or "Review answers"). Landing: "COACHING" / "Weekly feedback", "A private weekly reflection shared with {coach}.", primary "Start this week’s feedback" / "Continue this week’s feedback", "Past weeks".
- [ ] **Step 4:** `npx jest src/features/weekly app --forceExit`, `npx tsc --noEmit`, `npm run verify:ui` → pass.
- [ ] **Step 5:** Commit `feat(mobile): weekly feedback in the new design`.

### Task 2: `useMeasurementEditor` (no visual change)

**Files:**
- Create: `mobile/src/features/measurements/useMeasurementEditor.ts`
- Modify: `mobile/src/components/measurements/MeasurementSheet.tsx` (renders from the hook)
- Test: `useMeasurementEditor.test.tsx`

**Interfaces:**
- Produces: `useMeasurementEditor({ visible, editing, previous, onSaved, onClose })` → `{ date, draft, errors, saveError, saving, hintFor(key), setField(key, value), save() }`, moving v1's open-session, revision, payoff and haptics logic unchanged.

- [ ] **Step 1: Failing test:** `a refetch while open keeps the opened values` (rerender with a new `previous` object, same key → draft unchanged); `edited during save reports earlier values saved`; `payoff names the waist change`.
- [ ] **Step 2:** Move the logic; `MeasurementSheet` keeps layout only.
- [ ] **Step 3:** `npx jest src/components/measurements src/features/measurements app --forceExit` green and unchanged; `npx tsc --noEmit`.
- [ ] **Step 4:** Commit `refactor(mobile): useMeasurementEditor holds the measurement sheet's logic`.

### Task 3: Weight trend model and chart

**Files:**
- Create: `mobile/src/features/measurements/weightTrend.ts`, `mobile/src/features/measurements/v2/WeightChart.tsx`
- Test: `weightTrend.test.ts`, `WeightChart.test.tsx`

**Interfaces:**
- Produces: `weightTrend(rows: { date: string; morning_weight: number | string | null }[], range: 'daily' | 'weekly' | 'monthly', today: string): { points: { key: string; label: string; value: number }[]; change: number | null }` (weights outside 20–400 kg ignored, as Home); `WeightChart({ points, change, selected, onSelect })`.

- [ ] **Step 1: Failing tests:** `daily takes the last 7 recorded days`; `weekly averages Monday-first weeks`; `empty buckets are skipped`; `monthly labels are month names`; `change is last minus first, null under 2 points`; chart — `tapping a point selects it and the header shows its value`; `under 2 points shows the trend hint`.
- [ ] **Step 2:** Implement. SVG viewBox 336×150: dashed grid at y 30/75/120, ink polyline width 3, points r5 (r7 selected), the latest brand; x spread evenly over the shown points; y = 28 + (max − v) / spread × 92 (spread ≥ 0.5 kg so a flat line sits mid-chart). Each point is a ≥ 44 pt pressable with an accessible label "{label}: {value} kg".
- [ ] **Step 3:** `npx jest src/features/measurements --forceExit` → pass.
- [ ] **Step 4:** Commit `feat(mobile): morning weight trend for the new measurements screen`.

### Task 4: Measurements screen and sheet

**Files:**
- Create: `mobile/src/features/measurements/v2/MeasurementsView.tsx` (props only), `MeasurementSheetV2.tsx`, `MeasurementsV2.tsx`, `measurementFixtures.ts`
- Modify: `mobile/app/(app)/measurements.tsx` (switch on `useDesign('measurements')`), gallery fixtures (`measurements`, `measurements-monthly`, `measurements-sheet`, `measurements-empty`)
- Test: `MeasurementsView.test.tsx`, `MeasurementsV2.integration.test.tsx`

**Interfaces:**
- Consumes: `useMeasurements()`, `useDailyCheckIns()`, `useMeasurementEditor(...)`, `weightTrend`, `WeightChart`.

- [ ] **Step 1: Failing tests:** `cards show the latest value and the change since the previous entry`; `a missing field shows — without a change`; `history row opens the sheet in edit mode with its date`; `−/+ steps 0.1 and clamps at 20 and 250`; `typing 78,4 or 300 shows an error and does not save`; `saving shows the payoff`; loading (`progress-skeleton`), error with Retry, and empty ("Add your first") states.
- [ ] **Step 2:** Implement. Heading "PROGRESS" / "Measurements"; segmented Daily / Weekly / Monthly; the chart card ("MORNING WEIGHT", selected value, change badge); "Latest measurements" with "Add measurements" (`measurement-add`); a two-column card grid; "History" rows ("14 June 2025 · 5 measurements"). Sheet: "Add measurements" (or "Edit 14 Jun 2025"), date line, five rows, "Save measurements", v1's save error and payoff.
- [ ] **Step 3:** `npx jest src/features/measurements src/components/measurements app --forceExit`, `npx tsc --noEmit`, `npm run verify:ui` → pass.
- [ ] **Step 4:** Commit `feat(mobile): measurements in the new design`.

### Task 5: Docs and full verification

- [ ] DESIGN.md "Built in Phase 5a"; roadmap Phase 5 row (5a built; 5b photos and 5c profile, assessment and settings next).
- [ ] Full verify: `npx tsc --noEmit`, the CI-like typecheck, `npm run lint`, `npm run verify:ui`, `npx jest --forceExit`.
- [ ] Commit `docs: Phase 5a weekly feedback and measurements`.
