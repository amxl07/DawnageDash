# Dashboard Plan C: Page-by-page task cards (for Codex or smaller models)

> **For agentic workers:** each card is one pull request. Do one card at a time, on its own branch off `main`, after Plan A Tasks 1–5 are merged (and, for C11, Plan A Tasks 6–7). Steps use checkbox (`- [ ]`) syntax.

**Spec:** `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md`. Visual reference: the canvas "Dawnage coach dashboard redesign", plus the pages already rebuilt in Plans A and B. Copy their spacing, cards, chips and type.

## Rules for every card (read before starting)

1. **Change how it looks and is laid out, not what it does.** Keep every query, mutation, `supabase` call, hook, permission check, route path and `data-testid` exactly as it is. If a card seems to need a data change, stop and say so in the PR instead.
2. **Use only these pieces.** Base components in `client/src/components/ui/`, `StatusChip`, `PageHeader`, `StatTile` and `SegmentedTabs` in `client/src/components/dash/`. Theme colours only: `bg-card`, `bg-sunken`, `bg-secondary`, `text-muted-foreground`, `text-brand-ink`, `bg-success-soft text-success` and so on. No raw Tailwind palette classes and no hex values.
3. **Remove each file you finish from `scripts/dash-colors-allowlist.json`.** Never add one.
4. **Look:**
   - Raised white cards (`bg-card rounded-lg shadow-raised p-5` or `p-6`).
   - Inputs and wells sunken.
   - Sora (`font-display`) for page titles (28px), section titles (18–21px) and numbers.
   - Inter for everything else. Nothing smaller than 12px.
   - Status always pairs colour with a word.
   - Coach-facing copy names the client ("Asha's measurements").
5. **No new dependencies.** No changes outside the files the card lists, except removing your files from the allowlist and adding your routes to `scripts/dash-shots/shots.spec.ts`.
6. **Done means** all of these pass:
   - `npm run check`
   - `npm run build`
   - `npm run dash:colors`
   - `npx tsx --test scripts/*.test.ts`
   - `npm run dash:shots -- --grep "<card routes>"`
   - Then attach the **before and after screenshots** (1440 light, 1440 dark, 390 light) to the PR, and list anything you couldn't do.

---

### C1 · Client Check-ins tab
- **Files:** `client/src/pages/CheckIns.tsx`, `client/src/components/WeeklyCheckInTable.tsx`, `client/src/components/CheckInTrendsChart.tsx`
- [ ] **Header:** `PageHeader` "Check-ins", subtitle "{first name}'s daily check-ins". The add button stays hidden for coaches, as today.
- [ ] **Table:** today's columns inside a raised card. Energy, stress and hunger show their words (Low 2, Steady 5, Good 7, High 9: the nearest word) with the number in muted text. Workout status shows as a chip.
- [ ] **Chart:** ink line for the main series, brand for the highlighted one, a 40% grey grid, no legend for a single series, and tooltips with units.
- **Shots:** `/clients/<asha>/check-ins`.

### C2 · Client Progress tab (measurements and photos together)
- **Files:** create `client/src/pages/client/ProgressTab.tsx`. Restyle `MeasurementCard.tsx`, `MeasurementComparisonCard.tsx`, `MeasurementProgressChart.tsx`, `PrivatePhotoThumbnail.tsx` and `VideoDialog.tsx`. In `ClientWorkspace.tsx`, the progress tab renders `ProgressTab`.
- [ ] **Section 1, "Measurements":** the latest values with the change since the first entry, in tiles, and the chart.
- [ ] **Section 2, "Progress photos":** a grid by week (newest first), with Compare that opens the existing viewer.
- [ ] **Uploads:** no upload controls for coaches, as today.
- **Shots:** `/clients/<asha>/progress`.

### C3 · Client Training tab
- **Files:** `client/src/pages/Plans.tsx` (training section only), `client/src/components/EditableWorkoutPlan.tsx`, `client/src/components/WorkoutPlan.tsx`, `client/src/pages/WorkoutLogs.tsx`, `client/src/components/WorkoutRecordDetails.tsx`, `client/src/components/TrainingNote.tsx`, `client/src/components/CardioStepsInput.tsx`
- [ ] **Top of the tab:** the plan picker (level, type, days) becomes one raised card with three Selects in a row, with "Confirm plan" as the primary button.
- [ ] **Plan days:** raised cards with exercise rows on sunken wells, showing sets × reps, rest and notes. The editor keeps its drag and drop and actions.
- [ ] **Workout logs:** a list of raised cards (date, day, sets, volume, duration, effort) that open the existing details.
- [ ] **Notes:** training, cardio and steps notes as three small cards.
- **Shots:** `/clients/<asha>/training`.

### C4 · Client Profile tab
- **Files:** `client/src/pages/Profile.tsx` (coach view), `client/src/components/QuestionnaireSummary.tsx`
- [ ] **Groups:** contact, program and assessment as `ListGroup`-style raised cards with label and value rows.
- [ ] **Assessment:** each section collapsible, with "Not answered" in muted text.
- **Shots:** `/clients/<asha>/profile`.

### C5 · Admin Overview
- **Files:** `client/src/pages/AdminDashboard.tsx`
- [ ] **KPI cards:** the 8 become `StatTile`s in a 4-column grid (2 columns under 1024px). Compliance and workout rate use a `StatusChip` tone instead of coloured text.
- [ ] **Charts:** restyled as in C1. Package distribution as a horizontal stacked bar with labels instead of a donut.
- [ ] **Coach workload:** a plain table.
- **Shots:** `/admin/dashboard`.

### C6 · Admin Coaches
- **Files:** `client/src/pages/AdminCoachesPage.tsx`
- [ ] **Table:** in the Plan B Clients table style (plain `<table>`, 64px rows).
- [ ] **Approval and permission states:** chips.
- [ ] **"View as coach":** a secondary button per row.
- [ ] **Dialogs:** restyled. Their logic is unchanged.
- **Shots:** `/admin/coaches`.

### C7 · Admin Clients
- **Files:** `client/src/pages/AdminClientsPage.tsx`
- [ ] **Order:** unassigned clients first, under their own heading, then the rest.
- [ ] **Table:** in the Clients style, with a "Coach" column. "Open" goes to `/clients/:id/overview`.
- **Shots:** `/admin/clients`.

### C8 · Admin Business
- **Files:** `client/src/pages/AdminBusinessPage.tsx`, `client/src/lib/admin-business-utils.ts` (display helpers only)
- [ ] **Tiles:** Revenue, Collected, Pending and Coach commissions as `StatTile`s. Amounts use `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })` with tabular figures.
- [ ] **Payment status:** chips (Paid success, Partly paid warning, Pending neutral, Overdue danger).
- [ ] **Recent transactions:** a plain table.
- **Shots:** `/admin/business`.

### C9 · Admin Payouts
- **Files:** `client/src/pages/AdminPayoutsPage.tsx`
- [ ] **Look:** the same as C8. Payout states as chips. Actions are secondary buttons, and the confirming dialogs keep their text.
- **Shots:** `/admin/payouts`.

### C10 · Templates → Workouts
- **Files:** `client/src/pages/TemplateBuilderPage.tsx` (Workouts tab only), `client/src/components/WorkoutTemplateTable.tsx`, `client/src/components/AssignTemplateToClientsDialog.tsx`, `client/src/components/PushToGlobalDialog.tsx`
- [ ] **Scope:** a `SegmentedTabs` with "Mine" and "Global" instead of the Select.
- [ ] **Template tree:** the list is a raised card with level groups. The selected template opens on the right in the C3 plan-day style.
- **Shots:** `/coach/templates`.

### C11 · Food list page (`/foods`)
- **Needs:** Plan A Tasks 6–7, with migration 18 live.
- **Files:** create `client/src/pages/FoodListPage.tsx` and `client/src/components/foods/FoodEditDialog.tsx`. Reuse `CustomFoodDialog` from Plan A Task 11 for the form fields, `checkFood` from `client/src/lib/nutrition/food-checks.ts`, and `useFoods`. Add the route `/foods` in `App.tsx`.
- [ ] **Coaches see:**
  - Search, filters (All · Verified · Mine · Fails calorie check), and a table: name, base ("per 100 g", "per piece"), kcal, P, C, F, diet tag, units ("katori 150 g · roti 30 g"), and a status chip (Verified, Unverified, Fails check).
  - "Add food" for their own foods, and Edit or Delete on their own rows only.
- [ ] **Admins also get:**
  - Edit on any row.
  - Verify (sets `verified = true`, allowed only when `checkFood` returns no flags).
  - Hide (`hidden = true`).
  - The units editor (label, plural, grams per unit, step).
- [ ] **Writes:** go through `supabase.from('food_items')`. Row security decides what's allowed. Show the refusal message if it refuses.
- **Shots:** `/foods` as a coach and as an admin.

### C12 · Sign-in and small pages
- **Files:** `client/src/pages/Login.tsx`, `client/src/pages/ResetPassword.tsx`, `client/src/pages/Privacy.tsx`, `client/src/pages/not-found.tsx`, `client/src/components/ClientAppMoved.tsx`
- [ ] **Sign-in and reset:** a centred raised card on the canvas with the ink wordmark, an eyebrow, a Sora headline, sunken inputs with labels and errors, and a primary button. The logic, steps and copy of errors are unchanged.
- [ ] **Privacy:** a readable column (max 720px) on a raised card.
- [ ] **Not found:** "Page not found" with a link home.
- [ ] **Client app moved:** the same card style as sign-in.
- **Shots:** `/login`, `/reset-password`, `/privacy`, `/does-not-exist`.

### C13 · Claim clients
- **Files:** `client/src/pages/CoachClaimPage.tsx`
- [ ] **Page:** a `PageHeader` "Claim clients" with the waiting count. A list of raised cards (name, joined date, goal, package) with a primary "Claim" button. The confirmation dialog is unchanged.
- **Shots:** `/coach/claim`.

### C14 · Cleanup (only after clients have used the web app for 2 weeks)
- **Files:** only deletions and `App.tsx` imports.
- [ ] **Delete client-only screens.** With `VITE_CLIENT_APP_URL` live, clients see `ClientAppMoved`, so delete the screens nobody can reach.
  - Before deleting each file, prove it has no remaining imports with `grep -rn "<ComponentName>" client/src`.
  - Candidates: `AppSidebar.tsx`, `CoachSidebar.tsx`, `AdminSidebar.tsx`, `OnboardingFlow.tsx`, `QuestionnaireWizard.tsx` (keep it if Profile still imports it), `CheckInForm.tsx`, `CheckInDialog.tsx`, `WorkoutLogDialog.tsx`, `workout-mobile/*`, `PhotosUploadDialog.tsx`, `PhotoUpload.tsx`, `MealPlan.tsx`, `hooks/useOnboarding.ts` and `hooks/useWorkoutDraft.ts`.
- [ ] **Allowlist:** `scripts/dash-colors-allowlist.json` must end as `[]`.
- [ ] **Fonts:** remove any remaining Poppins references.
- **Shots:** every route in the harness. Expected: nothing changed visually.
