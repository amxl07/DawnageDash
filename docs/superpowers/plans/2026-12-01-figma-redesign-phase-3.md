# Figma Redesign: Phase 3 (Proving Screens) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** with the design set to `v2`, the Nutrition, You and Training tabs look like the prototype and run on real data. You gets "Export my data".

**Architecture:**
- **Logic first.** The data logic in today's screens moves into shared hooks and pure helpers (`useTrainingPlanModel`, `useWorkoutHistory`, `summarizeMeals`). The v1 screens switch to them with no visual change. The roadmap's rule is that commits are UI-only or logic-only.
- **Two parts per v2 screen:**
  - A pure **View** (`<Name>View.tsx`) takes plain props. Tests and the screen gallery render it with fixtures.
  - A thin **container** (`<Name>ScreenV2.tsx`) maps hooks to those props and owns navigation.
- **Route switch.** Each route file renders v2 when `useDesign('<screen>') === 'v2'`, and v1 otherwise.
- **Two new stack routes**, `training-day` and `workout-summary`. They sit outside the tabs, so they get native back and no tab bar over their footers.

**Tech Stack:**
- Expo SDK 57, expo-router, TanStack Query 5.
- `@gorhom/bottom-sheet` 5, react-native-svg 15.
- Reanimated 4.5.1 CSS transitions.
- `expo-file-system` 57, plus the new `expo-sharing` (installed with `npx expo install`).
- The `src/design` kit.

**Spec:**
- [Roadmap](2026-12-01-figma-redesign-roadmap.md): Phase 3's row, decisions 9, 10, 12, 13 and 14, "Prototype bugs to fix, not copy", and the workflow rules.
- [Design inventory](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/design_inventory.md):
  - §1.6 Training, §1.8 Nutrition, §1.9 You;
  - §4.2 and §4.4, the mapping to today's app and backend.
- Prototype: `mobile/design-reference/figma-make/src/App.tsx`:
  - `Training` L539–586, `Nutrition` L588–624, `You` L808–827;
  - the `Card`, `SectionTitle`, `Status` and `SubpageHeading` helpers.
- Screenshots, in the roadmap's screens folder:
  - `nutrition-*`;
  - `you-*`;
  - `training-plan`, `-history`, `-day-detail`, `-exercise-sheet`, `-workout-summary`, `-resume-banner`, `-loading`, `-empty` and `-error`.
- Export: [media note Q6](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Dawnage%20backend%20architecture%202026/media_timeseries_health.md), "Export-my-data (portability) design".

**Branch:** `design/proving-screens`, cut from `design/shell`, because PR #1 is still open. Rebase it onto `main` once PR #1 merges.

## Global Constraints

**Imports and styling**
- Files in `src/design/` or any `/v2/` folder must not import `components/ui` (`npm run verify:ui`).
- No hex literals outside `src/theme/colors.ts` and `src/theme/tokens.ts`.
- Text uses the design `Text` (`maxFontSizeMultiplier` 1.6). Nothing is smaller than 11.

**Motion and touch**
- Every animation is off under `useMotion().reduced`.
- Every pressable is at least `HIT_SLOP_MIN` (44 iOS, 48 Android) in both directions.

**Accessibility and copy**
- Accessible names and testIDs carry over from v1 wherever the same control exists, so tests port.
- Copy is sentence case with curly apostrophes (’), as in today's app.

**Data**
- Prototype mock data appears only in gallery fixtures and tests, never on a live screen.
- Online-first with the gym-ready pack (owner update, 2026-12-01; `src/lib/gym-pack.ts`):
  - v2 screens read the same queries, so Training and Nutrition keep working offline from the pack. Nothing is added to the pack's allowlist without the owner's say and its size cost.
  - Offline, a v2 load error outside the pack shows the calm "Connect to see your history" with Retry, as v1's `ErrorState` does.
  - The export file is written to the cache folder and deleted once the share sheet closes.
- No database changes. Duration, session effort and per-set effort arrive with migration 17 in Phase 4.

**Builds and sources**
- Production builds ignore design overrides. Store builds stay v1 until the switch is removed in Phase 7.
- Never edit `/Users/manojthomas/Documents/DAWNAGE/DawnageAPP`.
- Each Task's commits are UI-only or logic-only. A task that needs both makes two commits.

## Rulings (decided here; the owner can overturn any of them at plan review)

1. **No "Synced" pill on Nutrition.** The app is online-first and these screens store nothing on the phone, so the pill would say nothing.
2. **The calorie ring is drawn whole, as a target.** The prototype's half arc reads as progress, but the app doesn't track what was eaten.
3. **Left out until Phase 4 has the data:**
   - "about N min" on plan days;
   - "Effort n/10" in history;
   - the Duration tile and session effort card in the workout summary.
4. **The exercise sheet shows only stored fields:** sets × reps, rest, warm-ups, the coach's notes, the video link and alternatives. "Load", "Tempo" and "Last time" are not stored, so they're left out.
5. **Meal "items" are the lines of the coach's description.** Live data: 368 meals, 28% with line breaks, none with quantities as separate fields.
   - A description without line breaks shows in full, with no expander.
   - A description with line breaks shows its first line and expands to the rest.
6. **Work sets are `sets − warmupSets` everywhere in v2**, as in the v1 exercise sheet. The v1 plan cards show total sets; that's left as is.
7. **History keeps "Log a workout" and the saved-on-device group.** The "All workouts / This week" count cards are dropped, as in the prototype.
8. **The Training heading drops the plan summary line** ("Intermediate · Gym · 3-day"). A "Coach updated your plan N days ago" line shows only after a coach change. The "seen" marking is unchanged.
9. **Export my data:**
   - The phone builds it from the person's own rows. Row-level security already limits every read to them, so the export needs no new server function and nothing to deploy.
   - It's one JSON file through the share sheet. Photo links last 24 hours, as in the research.
   - v2 only.
10. **Exit check.** The owner compares the device side by side with the screenshots, using a fixture gallery (`EXPO_PUBLIC_UI_GALLERY=screens`), instead of an automated pixel diff. The web build keeps the v1 shell, and live data never matches mock data. Add an automated web capture if device checks start missing layout drift.

## Review Focus

1. **Long text at 1.6× text size:** a 142-character meal description, a long exercise name, a long full name. It wraps and is never clipped. `numberOfLines` is used only where an expander shows the rest (Task 4 `a meal without line breaks shows its whole description and no expander`; Task 7 `long exercise names wrap`).
2. **Unlisted numbers.** A meal with null calories or macros shows "—" and a "not listed" label, never `NaN`, `null g` or a false total (Task 4 `shows a dash for a macro some meals do not list`).
3. **A plan day that no longer exists.** The coach edited the plan while the day screen was open, or a link carries an old number. The screen explains and offers Back, and never starts the logger (Task 7 `a day missing from the plan explains and offers Back`).
4. **A long-time client exports.** Over 1,000 check-ins come back complete, not cut at the API's row limit (Task 5 `pages past 1000 rows`).
5. **The export fails or is cancelled.** No file is left on the phone, and the person sees why (Task 5 `deletes the file after sharing, even when sharing fails` and `fails without writing a file when a table cannot be read`).

---

### Task 1: Shared logic for the three tabs (logic-only)

**Files:**
- Create: `mobile/src/features/training/useTrainingPlanModel.ts`
- Create: `mobile/src/features/training/useWorkoutHistory.ts`
- Create: `mobile/src/features/nutrition/nutrition-model.ts`
- Create: `mobile/src/features/nutrition/nutrition-model.test.ts`
- Modify: `mobile/src/features/training/training-plan.tsx` (uses the model, renders as today)
- Modify: `mobile/src/features/training/workout-history.tsx` (uses the hook, renders as today)
- Modify: `mobile/src/features/nutrition/MealPlanDetails.tsx` (uses `summarizeMeals`)

**Interfaces:**
- Produces:
  - `useTrainingPlanModel(): TrainingPlanModel`. Everything `TrainingPlan` derives today, including the `markSeen` effect:
    ```ts
    type TrainingPlanModel = {
      phase: 'loading' | 'error' | 'empty' | 'ready'; // same conditions as today's render branches
      source: 'user' | 'template' | 'none';
      pointer: ActivePlan | null;                     // export ActivePlan and parseActivePlan from here
      days: PlanDay[];
      statusOf: (dayNumber: number) => PlanDayStatus | 'unknown';
      focusedDay: PlanDay | undefined;
      provenance: { hasChanged: boolean; updatedAt: string | null };
      notes: { training: string | null; cardio: string | null; steps: string | null };
      errors: { key: 'profile' | 'plan' | 'progress'; hasData: boolean; retry: () => void }[];
      startDay: (day: PlanDay) => void;               // router.push logger with { day }
    };
    ```
  - `useWorkoutHistory(): WorkoutHistoryModel`. The query, paging, outbox reading and flushing, and metrics move out of `WorkoutHistory`:
    ```ts
    type WorkoutHistoryModel = {
      logs: LogRow[]; total: number; thisWeek: number;
      isLoading: boolean; isError: boolean; refetch: () => void; loadMore: () => void;
      localRecords: OutboxItem[]; localError: string | null;
      queuedCount: number; blockedCount: number; reloadLocal: () => void;
    };
    export type LogRow = { id: string; date: string; title: string | null; content: string | null };
    ```
  - `summarizeMeals(meals: Meal[], targetCalories: number): MealSummary`:
    ```ts
    type NutrientTotal = { total: number; listed: number; complete: boolean };
    type MealSummary = { calories: NutrientTotal; protein: NutrientTotal; carbs: NutrientTotal; fats: NutrientTotal;
      missingCalories: number; difference: number | null };
    ```

- [ ] **Step 1: Write `nutrition-model.test.ts`**
  ```ts
  it('totals each nutrient and marks it complete only when every meal lists it', () => {
    const s = summarizeMeals([meal({ calories: 480, protein: 35 }), meal({ calories: 620, protein: null })], 2100);
    expect(s.calories).toEqual({ total: 1100, listed: 2, complete: true });
    expect(s.protein).toEqual({ total: 35, listed: 1, complete: false });
  });
  it('compares with the target only when every meal lists calories', () => {
    expect(summarizeMeals([meal({ calories: 2000 })], 2100).difference).toBe(-100);
    expect(summarizeMeals([meal({ calories: null })], 2100)).toMatchObject({ difference: null, missingCalories: 1 });
  });
  ```
- [ ] **Step 2: Run** `npx jest src/features/nutrition/nutrition-model.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `summarizeMeals`.** Move `MealPlanDetails`' sums into it, and have `MealPlanDetails` call it.
- [ ] **Step 4: Extract the two hooks.** Move the logic verbatim. The components keep their JSX and their testIDs.
- [ ] **Step 5: Run** `npx jest src/features/nutrition src/features/training src/screens/__tests__/tabs src/components/plans`. Expected: PASS with no test edited. The v1 screen tests are the proof of "no visual change".
- [ ] **Step 6: Commit (logic-only).** `refactor(mobile): share training, history and meal logic for the v2 screens`.

### Task 2: Screen kit in `src/design` (UI-only)

**Files:**
- Create in `mobile/src/design/`:
  - `Screen.tsx`
  - `PageHeading.tsx` (also `SubpageHeading`)
  - `SectionTitle.tsx`
  - `StatusPill.tsx`
  - `List.tsx` (`ListGroup`, `ListRow`)
  - `Segmented.tsx`
  - `Avatar.tsx`
  - `Skeleton.tsx`
  - `StateCard.tsx`
- Create: `mobile/src/design/screen-kit.test.tsx`
- Modify:
  - `src/design/index.ts`: export all of the above.
  - `src/design/Icon.tsx`: add `download` = `M12 3v12M7 10l5 5 5-5M5 21h14`.
  - `src/theme/tokens.ts`: add `designType.label = sora(designFonts.medium, 12, 18, 0.6)`, the prototype's page-heading and "Daily target" line.

**Interfaces:**
- Consumes:
  - `useFloatingTabBarClearance()` (Phase 2);
  - `useDesignTheme`, `Text`, `Icon`, `Surface`, `PillButton`, `useDesignLoop('shimmer')`;
  - `designRadius`, `designSpacing`, `getResponsiveMode`.
- Produces (all props are exact):
  - `DesignScreen({ children, root?: boolean, footer?: ReactNode, refreshing?: boolean, onRefresh?: () => void, testID?: string })`:
    - A ScrollView on `canvas`, with `useScrollToTop`.
    - Gutter: 20, or 16 when `getResponsiveMode` is `'compact'`.
    - When `root`: top padding 4 (the logo header sits above), and bottom padding is the clearance (or 32 without the v2 shell).
    - Otherwise: top is safe top + 16, and bottom is safe bottom + 32, plus the footer height.
    - `footer`: pinned to the bottom on `canvas` with `designShadow.sheet`, padding 14/20/safe bottom + 16.
  - `useDesignScreenInsets(root: boolean): { paddingTop: number; paddingBottom: number; paddingHorizontal: number }`, for screens that own a FlatList.
  - `PageHeading({ kicker?: string; title: string; accessory?: ReactNode })`:
    - The kicker uses `label`, muted. The title uses `headline` with role `header`.
    - The accessory sits on the right, aligned to the bottom. Margin bottom 23.
  - `SubpageHeading({ kicker: string; title: string; onBack: () => void })`. The back control is a 44 raised circle holding `arrow` rotated 180°, labelled "Back". The title uses `title`.
  - `SectionTitle({ title: string })`: `section` variant, role `header`, margin 31 above and 13 below.
  - `StatusPill({ label: string; icon?: IconName; tone?: 'brand' | 'muted' })`: a raised pill, min height 32, a 13pt icon and `body` text. The brand tone uses `brandInk`.
  - `ListGroup({ children })`: Surface `raised`, radius `list`.
  - `ListRow({ title, subtitle?, icon?: IconName, onPress, divider?, disabled?, busy?, testID?, accessibilityLabel? })`:
    - Min height 72, padding 12/15.
    - A 40 `sunken` icon circle, title in `list`, subtitle in `body` muted.
    - Chevron `arrow` 22.
    - Role `button`, with state `{ disabled, busy }`.
  - `Segmented<T extends string>({ label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void })`:
    - A sunken pill, 48 tall, padding 5. The active option sits on a raised pill.
    - Each option has role `button`, `accessibilityState.selected`, and its label as its name. The group is labelled `label`.
  - `Avatar({ name: string | null; size: 'small' | 'large' })`: 38 or 82, an `ink` circle, `initial(name)` in `canvas`. Hidden from accessibility.
  - `initial(name: string | null | undefined): string`: the first letter, uppercased, or "—".
  - `Skeleton({ height: number; radius?: keyof typeof designRadius })`: `sunken` with the shimmer loop, still under Reduce Motion.
  - `StateCard({ icon: IconName; title: string; message?: string; actionLabel?: string; onAction?: () => void })`: raised, padding 20, a 56 icon circle, title in `section`, message in `body` muted, and a primary `PillButton` only when both action props are set.

- [ ] **Step 1: Write `screen-kit.test.tsx`:**
  - `DesignScreen pads a tab root by the floating bar clearance`: in `FloatingTabBarContext value={122}`, bottom padding is 122.
  - `DesignScreen pads a subpage by the safe areas`: insets 47/34 give top 63 and bottom 66.
  - `PageHeading marks the title as a header`
  - `Segmented reports the selected option and calls onChange`
  - `ListRow is a button named by its title, at least 44 tall`
  - `StateCard shows its action only with a handler`
  - `Skeleton holds still under Reduce Motion`: no animation style.
  - `Avatar shows the first letter, or a dash for no name`
  - `download is one of the icons`
- [ ] **Step 2: Run** `npx jest src/design/screen-kit.test.tsx`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** the components from the prototype CSS classes in §1.6–1.9 of the inventory:
  - `.page-heading`, `.section-title`, `.status`;
  - `.list-group` and `.list-icon`;
  - `.segmented`, `.large-avatar`, `.coach-avatar-small`;
  - `.skeleton`, `.shared-error` and `.training-empty`.
- [ ] **Step 4: Run** the test and `npm run verify:ui`. Expected: PASS, and the UI contract passes.
- [ ] **Step 5: Commit (UI-only).** `feat(mobile): design screen kit (screen, headings, lists, segmented, states)`.

### Task 3: Design sheet

**Files:**
- Create: `mobile/src/components/sheet/useSheetModal.ts`. It holds the non-visual half of `components/ui/Sheet.tsx`: syncing visibility to present and dismiss, title focus, return focus, Android back and controlled dismissal.
- Modify: `mobile/src/components/ui/Sheet.tsx` to use it. Nothing visible changes.
- Create: `mobile/src/design/Sheet.tsx` and `mobile/src/design/Sheet.test.tsx`.
- Modify: `src/design/index.ts` to export `Sheet as DesignSheet` and `SheetScrollView`.

**Interfaces:**
- Produces:
  - `useSheetModal({ visible, onClose, dismissible, returnFocusRef })`. It returns what the render needs: the modal ref, the title ref and the change/dismiss handlers. The implementer picks the exact shape, as long as `Sheet.test.tsx` passes unchanged.
  - `DesignSheet({ visible, onClose, kicker?: string, title: string, children })` (decisions 12 and 14):
    - On `raised` with a 32 top radius and a grabber.
    - The kicker in `kicker` muted, and the title in `title` with role `header`.
    - A 44 close button labelled `Close ${title}`.
    - Opens over 240 ms with `Easing.bezier(0.25, 0.1, 0.25, 1)`, or 0 ms under Reduce Motion.
    - Pan down, a backdrop tap and the button all close it.
    - Fits its content up to 90% of the height.

- [ ] **Step 1:** Extract `useSheetModal`. Run `npx jest src/components/ui/Sheet.test.tsx`. Expected: PASS, unchanged.
- [ ] **Step 2: Commit (logic-only).** `refactor(mobile): share sheet behaviour`.
- [ ] **Step 3: Write `src/design/Sheet.test.tsx`:**
  - `shows the kicker, the title as a header and a close button named after it`
  - `the close button calls onClose`
  - `opens over 240 ms, and instantly under Reduce Motion`
- [ ] **Step 4: Run** it. Expected: FAIL. **Implement.** Run it again. Expected: PASS.
- [ ] **Step 5: Commit (UI-only).** `feat(mobile): design sheet`.

### Task 4: Nutrition v2 and the screen gallery

**Files:**
- Create:
  - `mobile/src/features/nutrition/v2/NutritionView.tsx`
  - `NutritionView.test.tsx`
  - `NutritionScreenV2.tsx`
- Modify: `nutrition-model.ts`. Add `mealLines(description: string | null): { first: string; rest: string[] }`, which splits on line breaks, trims, and drops empty lines.
- Modify: `mobile/app/(app)/(tabs)/nutrition.tsx`. When `useDesign('nutrition') === 'v2'`, render `NutritionScreenV2`.
- Create: `mobile/src/features/shell/v2/ScreenGallery.tsx`, `galleryFixtures.ts` and `ScreenGallery.test.tsx`.
- Modify: `mobile/app/_layout.tsx`. When `__DEV__ && EXPO_PUBLIC_UI_GALLERY === 'screens'`, render `<ScreenGallery />`. The `'design'` and `'1'` values are unchanged.
- Modify: `src/screens/__tests__/tabs/nutrition.test.tsx`. Add the v2 route test.

**Interfaces:**
- Consumes:
  - `useMealPlan`, `useUserProfile`, `readSupplements`, `useCoach`;
  - `summarizeMeals` (Task 1);
  - the Task 2 kit.
- Produces:
  ```ts
  type NutritionViewProps = {
    kicker: string;                       // `${weekday}’S PLAN`, uppercase, local date
    state: { kind: 'loading' } | { kind: 'empty' } | { kind: 'error'; title: string; onRetry: () => void }
      | { kind: 'ready'; calories: number | null; dietType: string; meals: Meal[] };
    refreshError: { title: string; onRetry: () => void } | null; // data shown, refresh failed
    supplements: { kind: 'none' } | { kind: 'ready'; items: Supplement[] } | { kind: 'invalid'; onRetry: () => void };
    coachNote: { text: string; coachName: string | null } | null;
  };
  ```
- `ScreenGallery`:
  - A `Segmented` picker over `GALLERY_SCREENS: { name: string; render: () => ReactNode }[]` from `galleryFixtures.ts`.
  - It renders the chosen View in a plain ScrollView at the prototype's gutter.
  - Fixtures reproduce the prototype's mock data, for example Breakfast "Greek yogurt bowl" 480 kcal 35/52/14.
  - This task adds `nutrition`, `nutrition-meal-expanded`, `nutrition-loading`, `nutrition-empty` and `nutrition-error`. Tasks 6–8 add theirs.

**Layout (inventory §1.8):**
- **Hero card** (padding 20, gap 20):
  - A 94 ring: a 10 stroke on `line` with the full circle in `brand`, decorative and hidden from accessibility.
  - The kcal in `value` with "kcal" in `body` muted, or "—".
  - The right column: "Daily target" in `label` muted, `dietType` in `section`, then three tiles (`sunken`, radius 13): "160 g" in `bodyStrong` plus "Protein".
  - A tile shows "—" and is labelled "Protein not listed" unless the nutrient is `complete`.
  - The hero is one accessible element labelled `Daily target, 2,100 kcal, Vegetarian`.
- **"Your meals":** one card per meal.
  - The meal type in `label` muted, the first line in `input`, and kcal in `value` with "kcal" on the right.
  - Macro pills "P **35g**", or "P —".
  - A chevron that turns 90° over 200 ms, shown only when `rest` has lines.
  - Expanded: the `rest` lines as hairline rows. The meal button keeps v1's accessible name and `expanded` state.
- **"Daily total"** row: `2,080 kcal · 160 g protein` when complete.
  - Otherwise: "Calories missing for 1 of 4 meals".
  - Plus "100 kcal below daily target" when `difference` is non-zero.
- **"Supplements"** card: rows of the name in `list`, the timing in `body` muted, and the serving in `bodyStrong`.
- **"Coach notes"** card: a small `Avatar` of the coach plus the note.

- [ ] **Step 1: Write `NutritionView.test.tsx`:**
  - `shows the daily target, diet type and macro totals from the meals`
  - `shows a dash for a macro some meals do not list`
  - `a meal without line breaks shows its whole description and no expander`
  - `a meal with line breaks expands to its remaining lines`
  - `the daily total names missing calories and the gap to target`
  - `lists supplements with timing and serving`
  - `shows the coach note with the coach's initial`
  - `loading, empty and error states` (Retry calls `onRetry`)
  - `the ring is hidden from accessibility and the hero reads as one line`
  - In `ScreenGallery.test.tsx`: `every gallery screen renders`
- [ ] **Step 2: Run** `npx jest src/features/nutrition src/features/shell/v2/ScreenGallery.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the View, the container and the gallery.
  - The container maps `isLoading && !data` to `loading`, an error with no data to `error`, a missing pointer to `empty`, and an error with data to `refreshError`.
  - It passes `profile.nutrition_note` and the coach name from `useCoach`.
- [ ] **Step 4: Run** the step 2 tests plus `src/screens/__tests__/tabs/nutrition.test.tsx`, with the v2 route test added: `renders the v2 screen when the nutrition design is v2`. Expected: PASS.
- [ ] **Step 5: Commit (UI-only).** `feat(mobile): v2 Nutrition and the screen gallery`.

### Task 5: Export my data (logic-only)

**Files:**
- Modify: `mobile/package.json` via `npx expo install expo-sharing`. This needs the new dev build that Phase 2 already needs.
- Create: `mobile/src/features/account/exportMyData.ts` and `exportMyData.test.ts`.

**Interfaces:**
- Consumes:
  - `supabase` and `supabaseUrl`;
  - `canonicalPhotoReference`, `PHOTO_COLUMNS` and `PHOTO_BUCKET` from `shared/progress-photos`;
  - `File` and `Paths` from `expo-file-system`, and `expo-sharing`.
- Produces:
  ```ts
  export const EXPORT_TABLES = ['daily_check_ins', 'weekly_check_ins', 'body_measurements', 'workout_logs',
    'weekly_progress_photos', 'onboarding_questionnaire', 'workout_plans', 'meal_plans', 'notifications'] as const;
  export type MyDataExport = {
    format: 'dawnage-export'; version: 1; exportedAt: string; photoLinksExpireAt: string;
    profile: Record<string, unknown> | null;                       // users row, id = me
    tables: Record<(typeof EXPORT_TABLES)[number], Record<string, unknown>[]>;
    photos: { date: string; angle: 'front' | 'back' | 'side_left' | 'side_right'; url: string | null }[];
  };
  export async function collectMyData(userId: string, now?: Date): Promise<MyDataExport>;
  export async function shareMyData(data: MyDataExport): Promise<void>;
  export function useExportMyData(): { exporting: boolean; exportData: () => Promise<void> };
  ```

**Rules:**
- **Reading rows.** Read every table with `.select('*').eq('user_id', userId).order('id').range(from, from + 999)` until a page has fewer than 1,000 rows. All nine tables have `id` and `user_id`, checked against the live schema on 2026-12-01.
  - Read `users` with `.eq('id', userId).maybeSingle()`.
  - Any read error throws before anything is written.
- **Workout logs.** Each `workout_logs.content` becomes parsed JSON when it parses. Otherwise it stays the original string.
- **Photos.**
  - Each non-null photo column goes through `canonicalPhotoReference(ref, supabaseUrl, userId)`. A reference that throws gets `url: null`.
  - Valid paths are signed with `createSignedUrls(batch, 86400)`, 100 at a time.
  - `photoLinksExpireAt` is `exportedAt` plus 24 h.
- **Sharing.**
  - `shareMyData` returns early, with an error, if `Sharing.isAvailableAsync()` is false, and writes nothing.
  - Otherwise it writes `dawnage-my-data-<yyyy-MM-dd>.json` to `Paths.cache`.
  - It calls `shareAsync(uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Export my data' })`.
  - It deletes the file in `finally`.
- **The hook.**
  - It ignores presses while `exporting`.
  - On failure: `Alert.alert('Couldn’t export your data', 'Check your connection and try again.')`. The SDK error text is never shown.

- [ ] **Step 1: Write `exportMyData.test.ts`:**
  - `collects every table for the signed-in user only`: every query is filtered by the user's id.
  - `pages past 1000 rows`: 1,000 then 1 row gives 1,001.
  - `turns workout content into JSON when it parses, and keeps text otherwise`
  - `signs photo links for 24 hours in batches of 100 and leaves unreadable references without a link`
  - `fails without writing a file when a table cannot be read`
  - `deletes the file after sharing, even when sharing fails`
  - `writes no file when sharing is unavailable`
  - `shows one plain message when the export fails and ignores a second press while busy`
- [ ] **Step 2: Run** `npx jest src/features/account/exportMyData.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Run it again. Expected: PASS.
- [ ] **Step 4: Commit (logic-only).** `feat(mobile): export my data as a JSON file`.

### Task 6: You v2

**Files:**
- Create:
  - `mobile/src/features/you/you-model.ts` and `you-model.test.ts`
  - `mobile/src/features/you/v2/YouView.tsx`, `YouView.test.tsx`, `YouScreenV2.tsx`
- Modify: `mobile/app/(app)/(tabs)/more.tsx`. Rename the current default export to `MoreScreen` (kept in the file). The new default renders `YouScreenV2` when `useDesign('you') === 'v2'`.
- Modify:
  - `galleryFixtures.ts`: add `you` and `you-exporting`.
  - `src/screens/__tests__/tabs/more.test.tsx`: add the v2 route test.

**Interfaces:**
- Consumes:
  - `useUserProfile` and `useCoach`;
  - `useExportMyData` (Task 5);
  - `deleteAccount`, `signOut` and `privacyPolicyUrl`;
  - `Constants.expoConfig?.version`.
- Produces:
  ```ts
  export function programDayLabel(startDate: string | null | undefined, today: string): string | null;
  // valid start ≤ today → "Day 12 of your program"; start > today → "Your program starts 3 March"; else null
  type YouRoute = 'weekly-feedback' | 'measurements' | 'media' | 'profile' | 'settings';
  type YouViewProps = {
    name: string | null; programLabel: string | null; coachAssigned: boolean;
    onOpen: (route: YouRoute) => void; onPrivacyPolicy: (() => void) | null;
    exporting: boolean; onExport: () => void;
    deleting: boolean; onSignOut: () => void; onDelete: () => void; version: string | null;
  };
  ```

**Layout (inventory §1.9):**
- **Hero:** a large `Avatar` and the name in `title` ("Your account" when the name is empty). Then `programLabel` in `body` muted, and "Coach assigned" as a `StatusPill` when assigned.
- **Groups**, each with a `kicker` label:
  - COACHING: Weekly feedback ("Reflect on your week", `clipboard`).
  - PROGRESS: Measurements ("Body measurements and trends", `chart`) and Progress photos ("Front, side and back", `camera`).
  - ACCOUNT:
    - Profile ("Personal details", `user`);
    - Settings ("Reminders and theme", `bell`);
    - Export my data ("Download a copy of your records", `download`; "Preparing your file…" and busy while exporting);
    - Privacy policy (`list`, only with a URL).
- **Buttons and footer:** a secondary "Sign out" pill, then a destructive "Delete account" text button ("Deleting account…" while busy), then "Dawnage · Version x".
- **Confirmations** use `Alert`, as v1 does:
  - "Sign out?" / "Your unsent drafts stay on this phone for this account."
  - The delete text is v1's plus "Export my data first if you want a copy."

- [ ] **Step 1: Write the tests:**
  - `you-model.test.ts`:
    - `counts the program day from the start date`: today gives Day 1, 11 days later gives Day 12.
    - `says when a future program starts`
    - `has no program line without a valid start date`
  - `YouView.test.tsx`:
    - `shows the profile hero with the program day and coach pill`
    - `rows open their screens`
    - `keeps Privacy policy and Delete account`
    - `Export my data shows progress and cannot be pressed twice`
    - `shows the version`
  - `more.test.tsx`:
    - `renders the v2 screen when the you design is v2`
    - `v2 sign out asks first`
    - `v2 delete confirmation mentions export`
- [ ] **Step 2: Run** `npx jest src/features/you src/screens/__tests__/tabs/more.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Run the same tests. Expected: PASS.
- [ ] **Step 4: Commit.** First `you-model.ts` on its own (logic-only): `feat(mobile): program day label`. Then the rest (UI-only): `feat(mobile): v2 You with Export my data`.

### Task 7: Training v2: plan, day detail and exercise sheet

**Files:**
- Create: `mobile/src/features/training/plan-labels.ts` and `plan-labels.test.ts`.
- Create in `mobile/src/features/training/v2/`:
  - `TrainingScreenV2.tsx`: the heading plus `Segmented`. Plan renders `PlanView`. History renders nothing until Task 8 plugs in `HistoryList`; the route still shows v1 until then.
  - `PlanView.tsx` and `PlanView.test.tsx`
  - `TrainingDayScreen.tsx`, `TrainingDayView.tsx` and `TrainingDayView.test.tsx`
  - `ExerciseSheet.tsx` and `ExerciseSheet.test.tsx`
- Create: `mobile/app/(app)/training-day.tsx`. It reads the `day` param and renders `TrainingDayScreen`. The header is hidden, because the view draws `SubpageHeading`.
- Modify: `galleryFixtures.ts`. Add `training-plan`, `training-resume-banner`, `training-day-detail`, `training-exercise-sheet`, `training-loading`, `training-empty` and `training-error`.
- Not yet: the `plans.tsx` route switch, which lands in Task 8 once History exists.

**Interfaces:**
- Consumes:
  - `useTrainingPlanModel` (Task 1), `useCoach`;
  - `DesignSheet` (Task 3);
  - the Task 2 kit and `WebBrowser.openBrowserAsync`.
- Produces:
  ```ts
  export type DayCardState = 'done' | 'next' | 'active' | 'later' | 'unknown' | 'preview';
  export function dayCardState(status: PlanDayStatus | 'unknown', source: 'user' | 'template' | 'none'): DayCardState;
  // template → preview; complete → done; today → next; active → active; upcoming → later; unknown → unknown
  export function dayTitle(day: PlanDay): string;               // "Day 3 — Full body" | "Day 3"
  export function workSetCount(exercise: PlanExercise): number; // max(0, sets − warmupSets)
  export function exerciseTargetLabel(exercise: PlanExercise): string; // "3 × 8" | "3 × 45 sec" | "3 × —"
  ```
  - `TrainingScreenV2({ initialView, onViewChange })` has the same props as v1's `TrainingScreen`.
  - The heading:
    - Kicker "Assigned by <coach first name>". Without a name, "Assigned plan"; for templates, "Training template".
    - Title "Training".
    - A "Coach assigned" `StatusPill` when assigned.
  - The `Segmented` is labelled "Training view" with Plan and History.

**Plan layout (inventory §1.6):**
- **Under the segmented control:**
  - The changed-plan line: "Coach updated your plan 3 days ago" in `brandInk`, from `relativeDays`.
  - For templates: v1's preview sentence.
- **The resume banner**, when `focusedDay` is `active`: on `soft`, the clock icon, "YOUR SESSION IS STILL HERE", then `dayTitle`. A press continues the day.
- **Day cards**, each raised and unpadded:
  - A main button (min height 74) holding a 38 number circle. `done` is `ink` with a check; `next` and `active` are `brand` with the number; the rest are `sunken` with a muted number.
  - `dayTitle` in `list`, plus "6 exercises" (or "No exercises listed") in `body` muted.
  - An "Up next" badge for `next`, or "In progress" for `active`. A chevron.
  - A press opens `/(app)/training-day?day=N`.
- **The footer row** (min height 44, a hairline above):
  - `done`: "Logged this week" with a check.
  - `next`: an ink "Start" pill labelled `Start Day N`.
  - `active`: "Continue", labelled `Continue Day N`.
  - `later`: "Later this week".
  - `preview`: "Preview".
  - `unknown`: no footer row.
- **"Coach notes":** a small `Avatar`, the training note, then "Cardio" and "Steps" kickers with their notes.
- **States:**
  - Loading: two skeletons, 48 and 118 × 3, radius 24.
  - Empty: the `training` icon, "Your plan comes next." / "Your training plan will appear here when it is assigned."
  - Error: v1's titles and messages, with Retry.
  - Refresh errors show as `StateCard`s above the content.

**Day detail:**
- `SubpageHeading` with "YOUR PLAN" and `dayTitle`.
- The coach note card, only when `day.notes` is set: "<COACH FIRST NAME>’S NOTE", or "COACH’S NOTE".
- **"Exercises":** rows (min height 72) with "01", the name in `list`, then `exerciseTargetLabel` plus " · 1 warm-up set" / " · 2 warm-up sets", and a chevron. A press opens the sheet.
- **The footer** `PillButton` primary: "Start session" (`next`, `later`, `unknown`), "Continue session" (`active`) or "Repeat session" (`done`). There's no footer for templates. A press calls `startDay`.
- **A missing day number:** `StateCard` with "This session isn’t in your plan anymore." / "Your coach may have changed your plan." and "Back to plan".

**Exercise sheet:**
- `DesignSheet`, kicker "EXERCISE DETAILS", the exercise name as the title.
- **Tiles** (2 per row, `sunken`, radius 18), each only when it has a value: "Sets × reps", "Rest" (`90 sec`) and "Warm-up" (`1 set`).
- The coach notes card. A video tile when `videoLink` is set: a 64 ink circle with `play`, and "Technique video". It opens the link.
- **"Alternatives":** a list of the substitutions with their targets.
- A primary "Done" pill.

- [ ] **Step 1: Write the tests:**
  - `plan-labels.test.ts`:
    - `dayCardState maps every status`
    - `exerciseTargetLabel counts work sets only`: `{ sets: 4, warmupSets: 1, reps: '8' }` gives `'3 × 8'`.
    - `exerciseTargetLabel falls back to duration`
    - `dayTitle with and without a focus`
  - `PlanView.test.tsx`:
    - `a logged day shows a check and Logged this week`
    - `the next day shows Up next and a Start named for the day`
    - `an active session shows the resume banner and Continue`
    - `later days say Later this week and still open their detail`
    - `template plans show Preview and no Start`
    - `a day with no exercises says so`
    - `the changed-plan line shows only after a coach change`
    - `loading, empty and error states`
    - `coach notes show cardio and steps`
  - `TrainingDayView.test.tsx`:
    - `lists exercises with work sets and warm-ups`
    - `long exercise names wrap` (no `numberOfLines`)
    - `shows the coach's day note only when the day has notes`
    - `the footer follows the day state`
    - `a day missing from the plan explains and offers Back`
    - `template days have no Start`
  - `ExerciseSheet.test.tsx`:
    - `shows only the prescription fields the plan has`
    - `the technique video opens its link and is hidden without one`
    - `lists alternatives`
  - `TrainingScreenV2` test, in `PlanView.test.tsx`: `switches between Plan and History and reports the view`.
- [ ] **Step 2: Run** `npx jest src/features/training`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `plan-labels.ts` goes first as a logic-only commit. Run the same tests. Expected: PASS.
- [ ] **Step 4: Commit (UI-only).** `feat(mobile): v2 Training plan, day detail and exercise sheet`.

### Task 8: Training v2 history, workout summary, route switch and docs

**Files:**
- Create: `mobile/src/features/training/history-model.ts` and `history-model.test.ts`.
- Create in `mobile/src/features/training/v2/`:
  - `HistoryList.tsx` and `HistoryList.test.tsx`
  - `WorkoutSummaryScreen.tsx`, `WorkoutSummaryView.tsx` and `WorkoutSummaryView.test.tsx`
- Create: `mobile/app/(app)/workout-summary.tsx`. It reads the `logId` param, with the header hidden.
- Modify: `TrainingScreenV2.tsx` so its History segment renders `HistoryList`.
- Modify: `mobile/app/(app)/(tabs)/plans.tsx`. When `useDesign('training') === 'v2'`, render `TrainingScreenV2` with the same `view` param handling.
- Modify: `src/screens/__tests__/tabs/plans.test.tsx`, and add `training-history` and `training-workout-summary` to the gallery.
- Docs:
  - `mobile/DESIGN.md`: Phase 3 built notes under "Redesign v2", with the Rulings above.
  - Roadmap Phase 3 row: link this plan.
  - `docs/ROADMAP.md`: mark the export done in row 7.

**Interfaces:**
- Consumes:
  - `useWorkoutHistory` and `LogRow` (Task 1);
  - `parseWorkoutContent`, `countSets` and `totalVolume`;
  - `TrainingScreenV2` (Task 7).
- Produces:
  ```ts
  export function historySections(logs: LogRow[], today: Date): { label: string; rows: LogRow[] }[];
  // Monday-start weeks, newest first; the current week is "This week", others "27 May – 2 June"
  export type LogSummary = { sets: number; volume: number; text: string | null;
    exercises: { name: string; done: number; total: number }[] };
  export function logSummary(content: string | null): LogSummary;
  export function historyDetail(summary: LogSummary): string; // "18 sets · 4,820 kg volume" | "18 sets" | "Notes only"
  ```

**History layout (inventory §1.6):**
- A secondary "Log a workout" pill opens the logger for today, as v1 does.
- When there are device records, a "SAVED ON THIS DEVICE" group comes first:
  - a `StatusPill` with "2 waiting to sync · 1 needs attention" (v1 text);
  - rows open the logger exactly as v1's `openLocalRecord` does;
  - `localError` shows a `StateCard` with "Reload saved workouts".
- **Week sections:** the label in `kicker` muted.
- **Rows** (min height 86, radius 22, raised):
  - The date as "Friday, 7 June" in `bodyStrong` muted, the title in `list`, and `historyDetail` in `body` muted, plus a chevron.
  - The name is `${title}, ${d MMMM yyyy}, ${detail}`.
  - A press opens `/(app)/workout-summary?logId=…`.
- A FlatList over the flattened sections: `onEndReached` calls `loadMore`, `useScrollToTop`, and padding from `useDesignScreenInsets(true)`.
- **States:**
  - Loading: skeleton rows.
  - Error: `StateCard` with Retry.
  - Empty: "No workouts logged yet" / v1's message, with "Log a workout".

**Workout summary:**
- `SubpageHeading` with "WORKOUT SUMMARY" and the title, or "Workout".
- **A card:**
  - "COMPLETED · 7 JUNE" in `kicker` muted, and the title in `section`.
  - Two tiles, "Sets done" and "Volume · kg", with the values in `value`.
  - Tiles are left out for text-only logs, which show their text instead.
- **"Exercises":** rows with "01", the name, "4 of 4 sets", and a check when every set is done.
- A secondary "Edit workout" pill opens the logger with `{ date, logId }`, as v1's Edit does.
- The data comes from `useQuery(['workoutLog', userId, logId])`: one row by id and user.
- A missing log shows `StateCard`: "This workout isn’t available." / "It may have been deleted." and "Back to history".

- [ ] **Step 1: Write the tests:**
  - `history-model.test.ts`:
    - `groups by Monday-start week with This week first`
    - `labels older weeks by their date range`
    - `summarises sets, volume and per-exercise completion`
    - `treats text-only logs as notes`
  - `HistoryList.test.tsx`:
    - `rows show date, title and sets with volume and open the summary`
    - `saved-on-device workouts come first with their sync status and open the logger`
    - `Log a workout opens the logger for today`
    - `loads more at the end of the list`
    - `the empty state offers Log a workout`
  - `WorkoutSummaryView.test.tsx`:
    - `shows sets and volume, with no duration or effort yet`
    - `lists each exercise with done of total sets`
    - `Edit workout opens the logger for that log`
    - `a missing log explains and offers Back`
  - `plans.test.tsx`:
    - `renders the v2 screen when the training design is v2`
    - `v2 keeps the view param`
- [ ] **Step 2: Run** `npx jest src/features/training src/screens/__tests__/tabs/plans.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `history-model.ts` goes first as a logic-only commit. Then run the same tests. Expected: PASS.
- [ ] **Step 4: Run** `npm run verify`. Expected: typecheck, lint (0 errors), every test and `verify:ui` pass.
- [ ] **Step 5: Run the CI-only checks** (memory "Mobile CI gotchas"):
  - the typecheck without `expo-env.d.ts`;
  - from the repo root: `node --experimental-vm-modules --test scripts/mobile-photo-upload.test.mjs scripts/progress-photo-access.test.mjs scripts/web-photo-upload-card.test.mjs`.
  - Expected: both pass.
- [ ] **Step 6: Commit (UI-only).** `feat(mobile): v2 Training history and workout summary; switch the Training route`. Docs go in a separate commit: `docs: phase 3 proving screens`.

---

## Exit check (owner, on the iPhone)

1. **Build.** Make a new dev build, because `expo-sharing` is native: `cd mobile && npx eas build --profile development --platform ios`. Then turn on **Settings → Redesign preview**.
2. **Live screens.** Walk Nutrition, You and Training (Plan → a day → an exercise, History → a workout). Check:
   - light and dark;
   - the largest text;
   - VoiceOver;
   - Airplane mode, where the strip shows and nothing breaks.
3. **Fixtures.** Restart with `EXPO_PUBLIC_UI_GALLERY=screens npx expo start --dev-client`. Compare every gallery screen side by side with the PNG of the same name.
4. **Export.** Tap **You → Export my data**, save to Files, open the JSON, and check that a photo link opens.
5. **Record the result** in `mobile/docs/review/2026-12-xx-phase-3-device-check.md`.
