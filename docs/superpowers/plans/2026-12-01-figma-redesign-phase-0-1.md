# Figma Redesign: Phase 0–1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Changed 2026-12-01 (owner decision): the app is online-first and keeps minimal data on the phone.** Task 1 (the offline read cache) was built and then reverted. In its place an app-wide offline banner asks people to connect. Offline, the sign-in screen shows when the session can't renew; there is no read-only mode. The outbox for just-entered check-ins and workouts stays.

**Goal:**
- ~~Plans and history stay readable offline.~~ (removed, see above)
- The app gains the Figma design's foundations: tokens, Sora, shadows, the kit primitives, a v1/v2 switch, a gallery and diff tooling.
- No user-visible screen changes yet.

**Architecture:**
- A persisted TanStack Query cache, allowlisted and cleared when the account changes.
- A new `src/design/` kit built on new palette and token exports in `src/theme`. Hex values stay in `colors.ts` and `tokens.ts`, as `verify:ui` requires.
- Routes later choose v1 or v2 through `useDesign(screen)`.

**Tech Stack:**
- Expo SDK 57, React Native 0.86.3 (`boxShadow`, inset shadows, Reanimated 4.5.1 CSS transitions), react-native-svg 15.15.4.
- `@expo-google-fonts/sora` 0.4.2.
- `@tanstack/react-query` 5.102.8 with the persist client and AsyncStorage persister.
- puppeteer-core + pixelmatch for diffs.

**Spec:**
- `docs/superpowers/plans/2026-12-01-figma-redesign-roadmap.md`
- `mobile/docs/research/2026-11-27-backend-architecture/reports/Figma design replication plan.md`
- Design values: `.../research_notes/Figma design replication plan/design_inventory.md` §2.1–2.8.

## Global Constraints

- Never modify `/Users/manojthomas/Documents/DAWNAGE/DawnageAPP`. It is the read-only design source.
- Hex colours live only in `mobile/src/theme/colors.ts` and `mobile/src/theme/tokens.ts` (`verify:ui`). No Skia. `BlurView` intensity ≤ 20.
- v1 screens and `src/components/ui` are not edited in this plan. v2 code must not import `@/components/ui`.
- Commits are UI-only or logic-only, never both.
- Reduce Motion turns every new transition off, and every loop shows a still frame (`useMotion()`).
- Owner decisions (decided 2026-12-01; see the roadmap):
  - Text: 12px base text, OS text scaling on, `maxFontSizeMultiplier` 1.6.
  - Coral: `#DC6444` behind large white text (the coach card, headlines and larger); `#B9472A` behind small white text (buttons, chips).
  - Empty inputs have a visible edge.
  - Shadows in both themes.
  - Android: `minSdkVersion` 29.
- The prototype reference copy is in `mobile/design-reference/figma-make/`. Read it; never import from it.
- Run `npm run verify` before every merge. On the iMac, run scoped Jest locally; CI runs the full suite.

## Review Focus

1. **A different account signs in on the same phone.** User B must never see user A's cached plans or check-ins. Test: `clears the persisted cache when the signed-in user changes` (Task 1).
2. **An app update or a stale cache.** A cache written by another build, or older than 7 days, is discarded, not shown. Test: `buster and maxAge discard old caches` (Task 1).
3. **OS text size at 1.6×.** 12px design text must grow, not clip. Test: `design Text keeps font scaling with a 1.6 cap` (Task 4). Check the gallery at max size on a device (Task 8).
4. **Reduce Motion.** Progress fills and press feedback must not animate. Test: `ProgressTrack has no transition when motion is reduced` (Task 4).
5. **Dark mode contrast.** Muted and coral text stay readable on dark raised cards. Tests: `design palette meets contrast in both themes` (Task 2).

---

### Task 1: Offline read cache (Phase 0)

**Files:**
- Create: `mobile/src/lib/query-persistence.ts`
- Create: `mobile/src/lib/query-persistence.test.ts`
- Modify: `mobile/app/_layout.tsx` (replace `QueryClientProvider` with `PersistQueryClientProvider`)
- Modify: `mobile/package.json` (add `@tanstack/react-query-persist-client` and `@tanstack/query-async-storage-persister`, both pinned to `5.102.8`, the installed `@tanstack/react-query` version)

**Interfaces:**
- Produces:
  - `PERSISTED_QUERY_ROOTS`: `'userProfile' | 'workoutPlanDays' | 'mealPlan' | 'coach' | 'dailyCheckIns' | 'weeklyCheckIns' | 'workoutLogs' | 'bodyMeasurements' | 'weeklyProgressPhotos' | 'previousWorkoutData' | 'homeAssessment' | 'onboardingStep'`
  - `shouldPersistQuery(query: { queryKey: readonly unknown[]; state: { status: string } }): boolean`
  - `persistOptions: PersistQueryClientOptions` without the client:
    - storage key `dawnage-query-cache-v1`
    - `maxAge` 7 days
    - `buster` = `clientInfo` from `src/lib/app-version.ts`
  - `usePersistedCacheReset(userId: string | null): void`. It clears the `QueryClient` and the persisted cache whenever `userId` changes from one non-null value to another, or to null.
- Not persisted, on purpose:
  - `signedProgressPhoto`, because signed URLs expire.
  - `homeLocalRecords` and `workoutSession*`, which are already on the device.

- [ ] **Step 1: Write the failing tests** in `query-persistence.test.ts`:
  - `persists only allowlisted, successful queries`:
    - `['workoutLogs', 'u1']` success → true.
    - `['signedProgressPhoto', 'p']` → false.
    - `['userProfile', 'u1']` with status `'error'` → false.
  - `buster and maxAge discard old caches`:
    - `persistOptions.buster === clientInfo`
    - `persistOptions.maxAge === 7 * 24 * 60 * 60 * 1000`
  - `clears the persisted cache when the signed-in user changes`:
    - Render the hook with `u1`, then `u2`.
    - Expect `queryClient.clear` to be called once and `AsyncStorage.removeItem('dawnage-query-cache-v1')` to be called.
    - Rendering `u1` → `u1` clears nothing.
- [ ] **Step 2: Run and see them fail.** Run `npx jest src/lib/query-persistence.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Install and implement.**
  - Run `npm install --save-exact @tanstack/react-query-persist-client@5.102.8 @tanstack/query-async-storage-persister@5.102.8`.
  - Implement the module with `createAsyncStoragePersister({ storage: AsyncStorage, key: 'dawnage-query-cache-v1', throttleTime: 1000 })`.
  - Track the previous user id in a `useRef`.
- [ ] **Step 4: Wire it into the root layout.**
  - In `app/_layout.tsx`, wrap the tree in `<PersistQueryClientProvider client={queryClient} persistOptions={{ ...persistOptions, dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery } }}>`.
  - Call `usePersistedCacheReset(session?.user.id ?? null)` inside `AuthProvider`'s children. Add a small `CacheReset` component next to `NativeSurfaceBootstrap`.
- [ ] **Step 5: Run the tests.** Run `npx jest src/lib/query-persistence.test.ts src/__tests__`. Expected: PASS.
- [ ] **Step 6: Commit** (logic-only): `feat(mobile): persist read cache for offline viewing, cleared on account change`.

### Task 2: Design palette

**Files:**
- Modify: `mobile/src/theme/colors.ts` (append the design palette)
- Create: `mobile/src/theme/design-palette.test.ts`

**Interfaces:**
- Produces `type DesignColors` with these keys:
  - Surfaces: `canvas`, `sunken`, `raised`, `line`
  - Text: `ink`, `muted`
  - Brand: `brand`, `brandFill`, `onBrandFill`, `brandInk`, `soft`
  - Tab bar: `tab`, `tabActive`, `tabActiveInk`
  - Status: `success`, `danger`
  - Overlays: `scrim`, `progressTrack`
  - Inputs: `inputEdge`
- Produces `designPalettes: { light: DesignColors; dark: DesignColors }`.

| key | light | dark |
|---|---|---|
| canvas | `#e8e8e8` | `#151515` |
| sunken | `#e0e0e0` | `#0b0b0b` |
| raised | `#ffffff` | `#232323` |
| line | `#d4d4d4` | `#333333` |
| ink | `#0a0a0a` | `#f5f5f5` |
| muted | `#5c5c5c` | `#a6a6a6` |
| brand | `#dc6444` | `#dc6444` |
| brandFill | `#b9472a` | `#b9472a` |
| onBrandFill | `#ffffff` | `#ffffff` |
| brandInk | `#a3401f` | `#f08a6c` |
| soft | `#f6ddd4` | `#3a2019` |
| tab | `#4f4f4f` | `#2e2e2e` |
| tabActive | `#ffffff` | `#ffffff` |
| tabActiveInk | `#0a0a0a` | `#0a0a0a` |
| success | `#1b6b40` | `#4cc27f` |
| danger | `#b3261e` | `#ff7a6e` |
| scrim | `rgba(0,0,0,0.32)` | `rgba(0,0,0,0.6)` |
| progressTrack | `#dbdbdb` | `#0b0b0b` |
| inputEdge | `#7a7a7a` | `#6b6b6b` |

**Usage rule (decision 10):**
- `brand` (`#DC6444`) carries white text only at large sizes: the coach card, and `designType.headline` and larger.
- Small white text (buttons, chips) sits on `brandFill` (`#B9472A`).

- [ ] **Step 1: Write the failing test** `design palette meets contrast in both themes`, using a WCAG relative-luminance helper inside the test. Assert, for both themes:
  - `onBrandFill`/`brandFill` ≥ 4.5 (small text)
  - `onBrandFill`/`brand` ≥ 3 (large text only)
  - `muted`/`raised` ≥ 4.5
  - `muted`/`sunken` ≥ 4.5
  - `brandInk`/`raised` ≥ 4.5
  - `ink`/`canvas` ≥ 7
  - `inputEdge`/`sunken` ≥ 3 (WCAG 1.4.11)

  If a value fails, adjust it until it passes, and record the new value in the roadmap's decision 10.
- [ ] **Step 2: Run it and see it fail.** Run `npx jest src/theme/design-palette.test.ts`.
- [ ] **Step 3: Add the type and values.**
- [ ] **Step 4: Run.** The test passes, and `npm run verify:ui` passes.
- [ ] **Step 5: Commit** (UI-only): `feat(mobile): add Figma design palette tokens`.

### Task 3: Sora, the type scale, shadows and radii

**Files:**
- Modify: `mobile/src/theme/tokens.ts`
- Modify: `mobile/app/_layout.tsx` (`useFonts` also loads Sora)
- Modify: `mobile/package.json` (`@expo-google-fonts/sora@0.4.2`)
- Create: `mobile/src/theme/design-tokens.test.ts`

**Interfaces:**
- Produces `designFonts`:

  ```
  { regular: 'Sora_400Regular', medium: 'Sora_500Medium',
    semiBold: 'Sora_600SemiBold', bold: 'Sora_700Bold' }
  ```

  Every weight is its own family. `fontWeight` is never relied on.
- Produces `designType: Record<DesignTypeVariant, TextStyle>`, sizes from inventory §2.2 (size / line height, weight, tracking):

  | Variant | Size / line height | Weight | Tracking |
  |---|---|---|---|
  | greeting | 38/41 | 500 | −1.2 |
  | headline | 31/36 | 500 | −0.7 |
  | question | 28/34 | 500 | −0.6 |
  | title | 25/30 | 500 | −0.5 |
  | value | 23/28 | 500 | −0.5 |
  | section | 21/28 | 500 | −0.3 |
  | button | 14/18 | 600 | — |
  | list | 13/18 | 700 | — |
  | input | 13/18 | 400 | — |
  | body | 12/18 | 400 | — |
  | bodyStrong | 12/18 | 600 | — |
  | kicker | 12/18 | 700 | +0.8, uppercase |
  | note | 11/18 | 400 | — |

  All variants include `fontVariant: ['tabular-nums']`.
- Produces `designShadow`, as React Native `boxShadow` strings copied from inventory §2.4:
  - `raised(dark: boolean)`: light `0 10px 28px rgba(0,0,0,0.07), 0 1px 2px rgba(0,0,0,0.04)`; dark `0 12px 30px rgba(0,0,0,0.32), 0 1px 2px rgba(0,0,0,0.4)`.
  - `inset(dark: boolean)`: light `inset 0 2px 6px rgba(0,0,0,0.07), inset 0 -1px 0 rgba(255,255,255,0.55)`; dark `inset 0 3px 8px rgba(0,0,0,0.55), inset 0 -1px 0 rgba(255,255,255,0.05)`.
  - `tabBar` and `sheet`: `0 14px 34px rgba(0,0,0,0.22)`.
  - `activeTab`: `0 3px 10px rgba(0,0,0,0.18)`.
  - `brandButton`: `0 6px 16px rgba(220,100,68,0.27)`.
- Produces `designRadius`: `{ chip: 16, input: 20, tile: 22, list: 24, card: 26, sheet: 32, pill: 999 }`.
- Produces `designSpacing`: `{ gutter: 20, gutterCompact: 16, card: 18, gap: 12, sectionTop: 31, sectionBottom: 13 }`.
- Produces `designMotion` (decision 13):
  - Durations: `{ press: 120, rise: 200, sheet: 240, questionIn: 280, completePop: 450, progress: 250 }` in ms, eased with `cubic-bezier(0.25, 0.1, 0.25, 1)` (CSS `ease`).
  - Loops:
    - `breathe`: the glow on the brand action button. Starts at 2400 ms; tune it on the device in Task 8.
    - `restPulse`: 1200 ms, scale 1 → 1.015 → 1.
    - `shimmer`: 1300 ms, translateX −100% → 100%.

- [ ] **Step 1: Write the failing tests:**
  - `every design type variant uses a Sora family matching its weight`
  - `nothing is smaller than 11`
  - `shadows match the prototype recipes`, asserting the exact strings above.
  - `motion tokens match the design`: press 120, rise 200, sheet 240, and the three loops are defined.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Install and implement.**
  - Run `npx expo install @expo-google-fonts/sora`. Expected: 0.4.2.
  - Add the exports.
  - In `app/_layout.tsx`, load `Sora_400Regular`, `Sora_500Medium`, `Sora_600SemiBold` and `Sora_700Bold` from `@expo-google-fonts/sora/<weight>`, the same import style as Inter.
- [ ] **Step 4: Run.** The tests pass. `CI=1 EXPO_OFFLINE=1 npx expo install --check` passes.
- [ ] **Step 5: Commit** (UI-only): `feat(mobile): load Sora and add design type, shadow and radius tokens`.

### Task 4: Kit primitives in `src/design/`

**Files:**
- Create: `mobile/src/design/theme.ts`, `Text.tsx`, `Surface.tsx`, `PillButton.tsx`, `Icon.tsx`, `ProgressTrack.tsx`, `index.ts`
- Tests: `mobile/src/design/*.test.tsx`

**Interfaces:**
- Consumes the Task 2 and Task 3 exports, plus `useTheme()` and `useMotion()` from `@/theme`.
- Produces:
  - `useDesignTheme(): { colors: DesignColors; isDark: boolean; shadow: { raised: string; inset: string } }`
  - `Text(props: TextProps & { variant?: DesignTypeVariant; tone?: 'ink' | 'muted' | 'brandInk' | 'onBrandFill' })`. Defaults: `body`, `ink`, `maxFontSizeMultiplier` 1.6.
  - `Surface(props: ViewProps & { variant: 'raised' | 'sunken'; radius?: keyof typeof designRadius })`. Raised uses `colors.raised` plus `shadow.raised`; sunken uses `colors.sunken` plus `shadow.inset`.
  - `PillButton(props: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'brand'; disabled?: boolean; testID?: string })`:
    - primary: `ink` fill with `canvas` label, height 52.
    - secondary: `raised` fill, height 50.
    - brand: `brandFill` fill with `onBrandFill` label. Button text is small, so it is never on `brand`.
    - Pressed scale 0.98, which Reduce Motion turns off.
    - `accessibilityRole="button"`.
  - `Icon(props: { name: IconName; size?: number; color?: string })`:
    - The 29 names from inventory §2.5 with their exact SVG paths.
    - `viewBox 0 0 24 24`, `strokeWidth` 2, round caps and joins, `fill none`, default size 22.
  - `ProgressTrack(props: { value: number; accessibilityLabel: string })`:
    - The `progressTrack` well, with a `raised` fill whose width animates over 250 ms through a Reanimated CSS `transitionProperty: 'width'`.
    - Clamped to 0..1.
    - `accessibilityRole="progressbar"`.
  - `useDesignLoop(kind: 'breathe' | 'restPulse' | 'shimmer'): ViewStyle`:
    - Returns the Reanimated CSS animation style (`animationName`, `animationDuration`, `animationIterationCount: 'infinite'`).
    - When `useMotion()` reports reduced motion, it returns a still-frame style with no animation.

- [ ] **Step 1: Write the failing tests:**
  - `design Text keeps font scaling with a 1.6 cap`
  - `Surface uses the inset recipe for sunken`
  - `PillButton fires onPress and not when disabled`
  - `Icon renders every one of the 29 names`: the list must equal `IconName` values, and each renders an `Svg`.
  - `ProgressTrack clamps value and has no transition when motion is reduced`, mocking `useMotion` as reduced.
  - `useDesignLoop returns a still frame under Reduce Motion`: with reduced motion there is no `animationName`; otherwise `animationIterationCount` is `'infinite'`.
- [ ] **Step 2: Run them and see them fail.** Run `npx jest src/design`.
- [ ] **Step 3: Implement the five primitives.** `index.ts` re-exports them.
- [ ] **Step 4: Run** `npx jest src/design` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** (UI-only): `feat(mobile): add design kit primitives`.

### Task 5: The v1/v2 switch

**Files:**
- Create: `mobile/src/design/variant.ts`, `mobile/src/design/variant.test.ts`

**Interfaces:**
- Produces `type DesignScreen = 'shell' | 'home' | 'checkin' | 'logger' | 'training' | 'nutrition' | 'you' | 'weekly' | 'measurements' | 'photos' | 'profile' | 'settings' | 'auth' | 'setup'`.
- Produces `BUILD_DESIGN: 'v1' | 'v2'`, which is `'v2'` only when `process.env.EXPO_PUBLIC_DESIGN === 'v2'`.
- Produces `useDesign(screen: DesignScreen): 'v1' | 'v2'`:
  - In production (`Constants.expoConfig?.extra?.appVariant === 'production'`), it always returns `BUILD_DESIGN`.
  - Otherwise, the AsyncStorage map `dawnage-design-overrides` (`{ global?: 'v1' | 'v2'; [screen]?: 'v1' | 'v2' }`) applies. A per-screen value beats `global`.
- Produces `setDesignOverride(target: DesignScreen | 'global', value: 'v1' | 'v2' | null): Promise<void>`.

- [ ] **Step 1: Write the failing tests:**
  - `production ignores device overrides`
  - `per-screen override beats global in dev`
  - `defaults to the build setting`
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** They pass.
- [ ] **Step 5: Commit** (logic-only): `feat(mobile): add per-screen design switch`.

### Task 6: Design gallery and the `verify:ui` rule

**Files:**
- Create: `mobile/src/design/DesignGallery.tsx`, `mobile/src/design/DesignGallery.test.tsx`
- Modify: `mobile/app/_layout.tsx`. When `__DEV__ && process.env.EXPO_PUBLIC_UI_GALLERY === 'design'`, render `<DesignGallery />`. The existing `'1'` value keeps `NativeControlGallery`.
- Modify: `mobile/scripts/verify-ui-contracts.mjs`. Files under `src/design/` or any `/v2/` path must not import `@/components/ui` or a relative `components/ui`.
- Modify: `mobile/src/__tests__/ui-contract-script.test.ts`

**Interfaces:**
- Consumes all Task 4 primitives.
- `DesignGallery` shows:
  - Every primitive in light and dark.
  - All 29 icons.
  - Every `designType` variant.
  - A replica of the Home "week" card: kicker, 3/4 progress and the coral bolt button. Compare it with `screens/home-light.png` and `screens/home-dark.png`.

- [ ] **Step 1: Write the failing tests:**
  - `verify-ui rejects components/ui imports in v2 code`, using a fixture file in the script test's temporary tree.
  - `DesignGallery renders all icons`
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement** the rule and the gallery.
- [ ] **Step 4: Run** `npx jest src/__tests__/ui-contract-script.test.ts src/design` and `npm run verify:ui`. Expected: PASS.
- [ ] **Step 5: Commit** (UI-only): `feat(mobile): design gallery and v2 import rule`.

### Task 7: Android 10 minimum

**Files:**
- Modify: `mobile/app.config.ts`, adding the plugin `['expo-build-properties', { android: { minSdkVersion: 29 } }]`
- Modify: `mobile/package.json` (`npx expo install expo-build-properties`)
- Test: `mobile/src/__tests__/app-config.test.ts`

- [ ] **Step 1: Write the failing test** `Android minimum is 10 so inset shadows render`, asserting the plugin entry with `minSdkVersion: 29`.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Install and add the plugin.**
- [ ] **Step 4: Run** `npx jest src/__tests__/app-config.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** (logic-only): `build(mobile): require Android 10 for inset shadows`.

### Task 8: Capture and diff tooling, plus the device acceptance check

**Files:**
- Create in `scripts/design-diff/`:
  - `package.json`, pinning `puppeteer-core`, `pixelmatch` and `pngjs`.
  - `capture-prototype.mjs`
  - `diff.mjs`
  - `states.json`
- Location: repo root, outside `mobile/`, so Metro and Jest never see it.

**Interfaces:**
- `node scripts/design-diff/capture-prototype.mjs --source <copy of DawnageAPP> --out <dir> [--theme light|dark]`:
  - Builds or serves a copy of the prototype. It never touches the original.
  - Drives it with the installed Chrome at 390×844 @2x.
  - Saves the states named in `states.json`, using inventory §3.1 for the method and the URL params.
- `node scripts/design-diff/diff.mjs <expected.png> <actual.png> [--out diff.png]`:
  - Prints the mismatch percentage, using pixelmatch threshold 0.1.
  - Exits 1 above `--max` (default 2%).

- [ ] **Step 1: Write a self-check:** `node scripts/design-diff/diff.mjs --selftest`. Identical images give 0%. A 10×10 changed block gives more than 0%.
- [ ] **Step 2: Implement** both scripts. The self-check passes.
- [ ] **Step 3: Device acceptance (manual).**
  - Make an EAS development build for Android and iOS, with `EXPO_PUBLIC_UI_GALLERY=design`.
  - Open the gallery in light and dark. Compare the week-card replica with `home-light.png` and `home-dark.png`.
  - Confirm:
    - Inset wells show on Android 10+.
    - Sora weights 400–700 render.
    - Tabular numbers line up. If Sora lacks the `tnum` feature, record it and use fixed `minWidth` on numbers.
    - Text grows at the maximum OS size without clipping.
  - Record the result in the roadmap's Phase 1 row.
- [ ] **Step 4: Commit** (tooling): `chore: prototype capture and screenshot diff tooling`.

---

## Self-review notes

- **Phase 0 coverage:** only the offline cache is here. The roadmap's own finding: replays already update the same day's row, so duplicate-day protection is a database constraint, deferred to `docs/ROADMAP.md` until the owner resolves the 18 duplicate days. Logic extraction moves to each screen's phase.
- **Phase 1 coverage:** decisions 9, 10, 11 and 13 are implemented as decided on 2026-12-01. The others belong to later phases, as the roadmap's phase table shows.
