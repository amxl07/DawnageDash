# Project strategy for the Figma redesign: build it in `mobile/` or in a new app folder?

Scope: the full UI/UX redesign of the Dawnage Expo client from the Figma Make prototype (`/Users/manojthomas/Documents/DAWNAGE/DawnageAPP`). Research date: 2026-11-30. Everything was read-only. The only command run was `node scripts/verify-ui-contracts.mjs`, which only reads files.

Repo facts cite absolute file paths as `file://` links. Line and file counts come from `find`/`wc`/`grep` runs on 2026-11-30 over `app/` and `src/`, with tests counted separately.

---

## 1. Map of the existing app: how much is presentation versus logic, data and native integration, and where are the seams?

### Takeaway
The app has about 24.7k lines of production TypeScript in 259 files.
- **About 9k lines (roughly 36%) is UI-independent:** logic, data, offline delivery and native integration. Hooks and controllers already separate most screens from that logic.
- **About 15k lines is `.tsx` presentation.**
- **Logic is still tangled into the UI in about 10 places,** totalling roughly 3k lines: the Home route, the logger route, profile, login/reset, the questionnaire, workout history, the rest dock and the release gate.

The UI layer can be swapped screen by screen once those few files are thinned.

### Cited Findings
**Stack and per-layer counts**
- Stack: Expo `~57.0.24`, React Native `0.86.3`, React 19.2.3, expo-router `~57.0.22`, TanStack Query, supabase-js, Reanimated 4.5, `@expo/ui`, `expo-widgets`, `expo-updates`, Sentry `~7.11`, HealthKit (`@kingstinct/react-native-healthkit` 16) and Health Connect (`react-native-health-connect` 4.1.3) — [mobile/package.json](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/package.json)
- Per-layer production code (non-test files / lines):

  | Layer | Files | Lines | Notes |
  |---|---|---|---|
  | `app/` routes | 21 | 3,520 | |
  | `src/components` | 97 | 8,344 | `ui/` kit: 43 files, 2,339 lines |
  | `src/features` | 86 | 7,623 | |
  | `src/hooks` | 17 | 1,757 | |
  | `src/lib` | 29 | 2,720 | |
  | `src/theme` | 5 | 482 | |
  | `src/contexts` | 1 | 147 | |
  | `plugins/` | 1 | 118 | |
  | `scripts/` | 5 | 1,235 | |
  | `../shared` | — | 638 | shared with the dashboard |

  Source: directory listing of [mobile/src](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src) and [mobile/app](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app) (counted 2026-11-30).
- By extension: 141 `.tsx` files (14,963 lines) and 118 `.ts` files (9,748 lines). Feature `.ts` files alone total 4,057 lines. The largest:
  - `useWeeklyFeedbackController.ts` 456
  - `useWorkoutSession.ts` 381
  - `workoutReducer.ts` 371
  - `useCheckInEditor.ts` 287
  - `workoutSuggestions.ts` 235
  - `native-surfaces/controller.ts` 150
  - `workoutSave.ts` 142

  Source: [mobile/src/features](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/features)

**Logic and native modules that do not depend on the UI**
- `src/lib`:
  - `asyncOutbox.ts`, `outbox.ts` and `delivery-errors.ts` (offline queue and delivery)
  - `push.ts` (Expo push token registered through the `register_push_token` RPC with the EAS `projectId`)
  - `reminders.ts`, `app-version.ts` (release-gate arithmetic and the `X-Client-Info` header)
  - `photos.ts`, `checkin-validation.ts`, `measurement-validation.ts`, `workoutPersistence.ts`, `today-action.ts`, `telemetry.ts`

  Source: [mobile/src/lib](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/lib); [push.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/lib/push.ts); [app-version.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/lib/app-version.ts)
- Native integration lives in:
  - `app.config.ts`: the HealthKit plugin, Health Connect read permissions, `./plugins/with-health-access`, and `expo-widgets` (two iOS widgets, App Group `group.com.dawnage.app${suffix}`). It also sets the conditional Sentry plugin, fingerprint `runtimeVersion` and `updates.url` from the EAS project id.
  - `src/features/native-surfaces`: 383 lines (Live Activity, widgets, rest bridge)
  - `src/features/health`: 433 lines (readers, import, review)
  - `src/features/account/deleteAccount.ts`

  Source: [app.config.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app.config.ts); [features/native-surfaces](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/features/native-surfaces); [features/health](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/features/health)

**Routes and app-level wiring**
- Tab routes are already thin re-exports:
  - `(tabs)/_layout.tsx` re-exports `AppTabs`.
  - `check-in.tsx` re-exports `CheckInHub`.
  - `nutrition.tsx` re-exports `NutritionScreen`.
  - `plans.tsx` (16 lines) wraps `TrainingScreen`.
  - `daily-check-in.tsx` re-exports `CheckInEditorScreen`.

  These files are the natural swap points. Source: [app/(app)/(tabs)](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app/(app)/(tabs)); [daily-check-in.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app/(app)/daily-check-in.tsx)
- Other routes hold their whole screen inline:
  - profile 542 lines, login 428, media 386, weekly-feedback 374, settings 335, measurements 292, logger 254
  - Home `(tabs)/index.tsx` 169, more 192, reset-password 157

  Source: [mobile/app](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app)
- App-level gating does not depend on the UI. `(app)/_layout.tsx` calls `resolveAppGate(...)`, `useNotificationRouting`, `useOutboxFlusher` and `registerPushToken()` on entry. Only `Booting`/`AccessRecovery` are small inline UIs. — [app/(app)/_layout.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app/(app)/_layout.tsx)
- The root layout wraps the app in `ReleaseGate`, `AuthProvider`, `QueryClientProvider`, `ThemeProvider` and `NativeSurfaceBootstrap`. It loads Inter fonts and has a dev-only `EXPO_PUBLIC_UI_GALLERY=1` component gallery switch. — [app/_layout.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app/_layout.tsx)

**Clean seams (hook or controller → presentational screen)**
- **Check-in:** `useCheckInEditor` returns `draftState, setField, updateForm, submit, flushDraft, requestDateChange, discardDraft, retryLoad, startLocalDraft, refreshDelivery, setStep, firstInvalidField, checkIns, existing…`. — [useCheckInEditor.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/features/checkin/useCheckInEditor.ts)
- **Weekly:** `weekly-feedback.tsx` gets everything from `useWeeklyFeedbackController()`. — [weekly-feedback.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app/(app)/weekly-feedback.tsx)
- **Others:**
  - Nutrition: `useMealPlan`, `useUserProfile`, `readSupplements`
  - Media: `useProgressPhotos`
  - Measurements: `useMeasurements`, `useDailyCheckIns`
  - CheckInHub: `useDailyCheckIns`, `useHomeLocal`
  - More/You: `useCoach`, `deleteAccount`
  - Onboarding: `useSetupController`

  Source: grep of imports in those files.
- **Workout:** `workoutReducer` already supports `ADD_EXERCISE` and `REPLACE_EXERCISE`, so the prototype's "Add an exercise" and "Replace exercise" helpers map onto existing logic. — [workoutReducer.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/features/workout/workoutReducer.ts)

**Where logic is tangled into components**
- Direct `supabase.` calls inside `.tsx` UI files:
  - `app/(app)/logger.tsx` (also NetInfo, `useQuery`, `flushOutbox`)
  - `app/(app)/profile.tsx` (`saveProfilePatch`, `saveAssessment`, exit guard)
  - `app/(auth)/login.tsx`, `app/(auth)/reset-password.tsx`
  - `src/components/ReleaseGate.tsx` (queries `app_release_policy`)
  - `src/components/questionnaire/QuestionnaireWizard.tsx` (358 lines, also AsyncStorage)
- `useQuery` in `.tsx`: `logger.tsx`, `profile.tsx`, `features/training/workout-history.tsx` (372 lines), `QuestionnaireWizard.tsx`.
- AsyncStorage inside UI: `components/logger/RestDock.tsx` (105 lines).

Source: grep over app/src, and [ReleaseGate.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/ReleaseGate.tsx).
- Home `(tabs)/index.tsx` builds about 60 lines of view-model derivation inline. It covers pending-record prioritisation, `actionReadiness`, `resolveTodayAction`, `resolveProgramStatus`, week records and `sessionInHero`, all in the component body. The helpers it calls are pure and tested. — [app/(app)/(tabs)/index.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app/(app)/(tabs)/index.tsx)
- `CheckInEditorScreen.tsx` (362 lines) holds screen orchestration: focus effects, AppState, keyboard, exit-guard registration, the intent queue and numeric commits. A v2 screen would reuse it or need it extracted. — [CheckInEditorScreen.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/features/checkin/CheckInEditorScreen.tsx)

### Inferences
**Presentation versus logic**
- Rough split by value:
  - ~36% of production lines (lib + hooks + contexts + feature `.ts` + logic `.tsx` such as native-surfaces hooks) is reusable unchanged by any new UI.
  - ~5% is native and config (app.config, plugin, widgets, health).
  - ~59% is presentation, about 3k lines of which contain embedded logic.
- The logic share is also where the hard-won November work landed: outbox, retries, release gate, push, role routing and account deletion. It is the most expensive part to duplicate.

**Seams and pre-work**
- The cleanest swap points are the route files: keep the routes and swap what each one exports.
- One small refactor would make every screen swappable without copying logic: extract `useHomeModel`, `useLoggerController`, `useProfileEditor`, `useSignIn`/`useResetPassword`, `useQuestionnaire`, `useWorkoutHistory`, `useRestPreference` and `useReleasePolicy`. That is about 3k lines touched, and no visual change.

### Gaps
- I did not trace every one of the 141 `.tsx` files. The ~3k "tangled" figure covers the files found by grep for `supabase.`, `useQuery`/`useMutation`, AsyncStorage and inline derivation. Smaller inline logic, such as copy decisions in components, is not counted.

---

## 2. Tests and contracts: what is UI-coupled and what survives a redesign? What does `verify:ui` enforce? Are there Maestro flows?

### Takeaway
**Tests:**
- About 46% of statically counted test cases are pure logic and survive a redesign untouched.
- About 54% are render tests. They query mostly by role and accessibility label, not by style, and there are no snapshots. They break only where a redesign changes accessible names, copy or structure.

**`verify:ui`** enforces only three rules, and all of them help a new design system:
- no hex colours outside `src/theme/colors.ts` and `tokens.ts`
- no Skia
- BlurView intensity ≤ 20

**Maestro:** six flows target stable testIDs and visible copy, so keeping testIDs and accessible names across the redesign preserves them.

### Cited Findings
**Test inventory and coupling**
- There are 173 test files: 90 `.tsx` and 83 `.ts`. About 1,089 static `it`/`test` declarations (495 in `.ts`, 594 in `.tsx`); `it.each` expansion explains the reported 1,418 runtime tests.
  - Static cases by folder: `src/components` 250, `src/features` 373 (229 `.ts`, 144 `.tsx`), `src/screens/__tests__` 190, `src/lib` 156, `src/hooks` 77, `src/__tests__` 27, theme 9, contexts 6.
  - Source: test counts over [mobile/src](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src).
- Query mix across render tests:

  | Query | Uses |
  |---|---|
  | `getByRole` | 266 |
  | `getByLabelText` | 180 |
  | `getByText` | 148 |
  | `getByTestId` | 122 |
  | `queryByText` | 63 |

  No `toMatchSnapshot` anywhere. 29 test files inspect styles (`toHaveStyle`/`props.style`/`StyleSheet.flatten`). 42 inspect tree structure (`toJSON`/`findAll`/`UNSAFE_`). Source: grep over test files.
- Screen tests mock the UI kit wholesale: 47 test files `jest.mock('@/components/ui')` and 71 mock `@/theme`. Example: `logger.test.tsx` replaces `Button`, `Input`, `Sheet` and `StickyActionBar` with role/label stand-ins and mocks `useWorkoutSession`. These tests check screen behaviour, not the look. — [src/screens/__tests__/logger.test.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/screens/__tests__/logger.test.tsx)
- A typical tab test asserts copy and labels such as `getByText('Your first check-in is waiting to sync')`, `getByRole('button', { name: 'Resume workout' })` and `getByTestId('home-today-action')`. — [src/screens/__tests__/tabs/index.test.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/screens/__tests__/tabs/index.test.tsx)
- Five contract tests read files on disk:
  - `ui-validation-matrix`, `maestro-contract`, `oss-ledger`
  - `ProgressBar`
  - `native-surfaces/config`

  `app-config.test.ts` pins the production identity, the APP_VARIANT handling and the OTA config. — [src/__tests__](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/__tests__)

**What `verify:ui` enforces**
- `verify-ui-contracts.mjs` parses every non-test `.ts`/`.tsx` under `app/` and `src/` and fails on three things:
  1. A Skia import (`@shopify/react-native-skia`): "Skia is outside the approved architecture".
  2. Any `#rgb`–`#rrggbbaa` string literal outside `src/theme/colors.ts` and `src/theme/tokens.ts`: "move hard-coded colors into semantic theme tokens".
  3. `BlurView intensity` > 20.

  It does not check font sizes, spacing or radii. The regex catches only `#hex`, not `rgba(...)`. — [scripts/verify-ui-contracts.mjs](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/scripts/verify-ui-contracts.mjs)
- Running it today prints "UI contracts passed for 259 source files". The task brief's figure of 255 is slightly stale. — local run of `node scripts/verify-ui-contracts.mjs`, 2026-11-30
- CI runs `npm run verify` (typecheck, lint, Jest, verify:ui), then `expo install --check` and `expo export`, with `working-directory: mobile`. — [.github/workflows/mobile.yml](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/.github/workflows/mobile.yml)

**Maestro flows**
- `.maestro/` holds `onboarding`, `home-checkin`, `workout-interruption`, `progress`, `checkin-backfill`, `helpers/sign-in` and `manual/` offline flows. They target the `com.dawnage.app.dev`/`.preview` app ids and derive deep-link schemes from them.
- They tap testIDs (`checkin-start`, `checkin-energy-rating-5`, `checkin-next`) and visible copy ("Check in for today.*", "Close check-in", "Saved on this device").
- Sources: [.maestro/README.md](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/.maestro/README.md); [.maestro/home-checkin.yaml](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/.maestro/home-checkin.yaml)
- Tab testIDs and labels the flows and tests depend on: `tab-home`, `tab-checkin`, `tab-training`, `tab-nutrition`, `tab-you`, plus accessibility labels such as "Home, your dashboard". — [AppTabs.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/navigation/AppTabs.tsx)

### Inferences
- **Survive a redesign untouched (about 500 static cases):**
  - `src/lib` 156, `src/hooks` 77, feature `.ts` 229
  - most `src/__tests__` contract tests
  - hook tests that use `renderHook`
- **UI-coupled (about 580 static cases):**
  - `src/components` 250 (minus a few pure `.ts` helpers such as `swipeDecision`, `chartSelection`, `timeSeries`, `checkin-presentation`)
  - `src/screens` 190
  - feature `.tsx` 144

  Because they query by role and label, many v2 screen tests can start as copies of the v1 tests with the same assertions, provided v2 keeps the same accessible names and testIDs.
- `verify:ui` helps a new design system. It already forces every colour through the theme, so a new palette reaches every screen from two files.
- The Skia ban rules out Skia-drawn neumorphism. RN's native `boxShadow` covers it (see §3).
- If the old and new kits coexist, adding one rule ("files under the new kit or v2 screens may not import `@/components/ui`") is a cheap guard.
- Keeping the existing testIDs and accessibility labels in v2 is the single cheapest way to keep Maestro flows, the 266 role queries and the 180 label queries valid.

### Gaps
- I did not run Jest; counts are static. The October rollback notes that the full suite on the iMac did not finish within 17 minutes (see §7). So "green" verification realistically happens on CI, not locally.
- The Maestro flows are documented as having "local syntax validation only until executed against an installed native build". Whether they pass today is unknown.

---

## 3. The current design system: can the new tokens (colours, Sora, neumorphic raised/inset shadows, radii) be swapped in at theme level, or do components hard-code the look?

### Takeaway
- **Swappable at theme level:** colours, the font family, radii and shadow tokens.
- **Not swappable:**
  - the neumorphic visual grammar (sunken wells, raised pills, inset progress tracks)
  - the floating pill tab bar
  - the stacked question cards

  These are composition decisions spread through 491 inline style objects and ~80 screens and components. The iOS kit also renders native SwiftUI buttons and segmented controls, and the tab bar is the native `NativeTabs`; neither can take the neumorphic look.
- **Conclusion:** a token swap is a good first step, but it is not the redesign.

### Cited Findings
**Colours and tokens**
- `colors.ts` is documented as "the single source of colour truth: StyleSheet, Reanimated, charts, the tab bar and StatusBar all read from here. No hex literals anywhere else." Every value has a measured WCAG ratio.
  - The `ColorScheme` keys are background, card, elevated, scrim, foreground, mutedForeground, primary/primaryFill/primarySoft/primaryPressed, pressed, onPrimary, success, gold, orange, destructive, border, borderStrong, focusRing and chart1–4.
  - Source: [src/theme/colors.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/theme/colors.ts)
- `tokens.ts` defines:
  - `spacing` (4–48)
  - `radius` (sm 8, input 12, button 14, card 24, sheet 28, pill 999)
  - Inter font names
  - a type scale in which iOS uses the system font (`uiFont` is `undefined` on iOS) and Android/web use Inter
  - `motion`
  - `shadow.card` and `shadow.sheet`, written as iOS `shadowColor/Opacity/Radius/Offset`, Android `elevation` and a web `boxShadow` string, with no shadow in dark mode

  Source: [src/theme/tokens.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/theme/tokens.ts)
- Token adoption outside `src/theme`:

  | Pattern | Count |
  |---|---|
  | `spacing.*` uses | 614 |
  | `colors.*` uses | 491 |
  | `radius.*` uses | 80 |
  | raw numeric `borderRadius` | 29 |
  | raw numeric padding/margin/gap | 33 |
  | raw `fontSize` | 2 |
  | raw `fontWeight` | 3 |
  | inline `style={{` objects | 491 |
  | files with `StyleSheet.create` | 17 |
  | files importing `@/components/ui` | 80 |
  | files importing `lucide-react-native` | 50 |

  Source: grep over app/src (non-test), 2026-11-30.
- `Card` takes `surface` (`grouped | metric | hero`) and `elevation` (`flat | raised | overlay`) and maps them to `colors.card`/`colors.elevated`, `radius.card`, `borderCurve: 'continuous'` and the `shadow` tokens. — [src/components/ui/Card.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/ui/Card.tsx)

**Native controls**
- iOS-specific kit files use SwiftUI through `@expo/ui`: `Button.ios.tsx`, `SegmentedControl.ios.tsx`, `ToolbarAction.ios.tsx` and widget `layouts.ios.tsx`. JS fallbacks already exist: `ButtonFallback.tsx`, `SegmentedControlFallback.tsx` and `ToolbarActionFallback.tsx`. — [src/components/ui](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/ui)
- Tabs:
  - Native: `NativeTabs` from `expo-router/unstable-native-tabs`, with SF Symbols and Material icons and a system-drawn tab bar.
  - Web: a JS `Tabs` from `expo-router/js-tabs` with lucide icons, so the repo already has a JS tab implementation.
  - Sources: [AppTabs.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/navigation/AppTabs.tsx); [AppTabs.web.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/navigation/AppTabs.web.tsx)

**The new design's tokens**
- The prototype's tokens are CSS variables:
  - light: `--canvas #e8e8e8`, `--sunken #e0e0e0`, `--raised #fff`, `--line #d4d4d4`, `--ink #0a0a0a`, `--muted #5c5c5c`, `--brand #dc6444`, `--brand-ink #a3401f`, `--soft #f6ddd4`, `--tab #4f4f4f`
  - `--shadow: 0 10px 28px rgba(0,0,0,.07), 0 1px 2px rgba(0,0,0,.04)`
  - `--inset: inset 0 2px 6px rgba(0,0,0,.07), inset 0 -1px 0 rgba(255,255,255,.55)`
  - a full `.dark` set
  - the Sora font (400–700) with tabular numbers
  - radii of 20–26px for cards and 99px for pills

  Source: [DawnageAPP/src/index.css](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/index.css)
- RN `boxShadow` "is only available on the New Architecture. Outset shadows are only supported on Android 9+. Inset shadows are only supported on Android 10+." It takes a CSS-style string or an array of `BoxShadowValue` objects, and multiple shadows can be composed. — [React Native 0.86 View style props](https://reactnative.dev/docs/0.86/view-style-props); introduced in 0.76 per [RN 0.76 release post](https://reactnative.dev/blog/2024/10/23/release-0.76-new-architecture)
- `experimental_backgroundImage` (linear-gradient from 0.76, radial from 0.80) is marked "experimental… Don't use them in production". — [React Native 0.86 View style props](https://reactnative.dev/docs/0.86/view-style-props)

**Contrast and accessibility**
- `colors.ts` already records that white on the coral `#F04E45` is "only 3.57:1". That is why it keeps a separate `primaryFill` for white labels. — [colors.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/theme/colors.ts)
- DESIGN.md requires `borderStrong` (≥3:1) "when a control's boundary is its only affordance (WCAG 1.4.11)". — [DESIGN.md](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/DESIGN.md) (Colors section, and [colors.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/theme/colors.ts) comments)

### Inferences
**What a token swap covers**
- A theme-level swap is cheap. Because of `verify:ui`, every colour already flows from `colors.ts`/`tokens.ts`. It changes four things:
  - the palette values
  - the font (switch `fonts`/`uiFont` to Sora, including on iOS, and load Sora in `app/_layout.tsx` next to or instead of Inter)
  - `radius`
  - `shadow`, rewritten as `boxShadow` strings or arrays, which is allowed because `verify:ui` does not flag `rgba()`
- `ColorScheme` needs new semantic slots for the neumorphic grammar: canvas, sunken, raised, line, ink, brand-ink, soft, tab, and shadow raised/inset. The existing `elevated` ("inset fills inside cards: inputs, tracks, chips") is the closest match to `sunken`.

**What a token swap does not cover**
- Layout: inset wells, pill groups and the 4-up circular quick actions are composed per screen (491 inline style objects). They need new kit components and new screen JSX.
- Native controls:
  - The SwiftUI-backed iOS Button and SegmentedControl must give way to JS components; the existing `*Fallback.tsx` files are a starting point.
  - The floating dark pill tab bar requires replacing `NativeTabs` with `expo-router/js-tabs` and a custom `tabBar`, as the web build already does. That gives up the system tab bar, whose behaviours `Screen` currently relies on (`disableAutomaticContentInsets`, `NativeTabsContext`, tab-bar insets).
  - This is a product decision and should be made before building screens.

**Contrast risk (my calculations with the WCAG formula, not a cited source)**

| Pair | Ratio | Verdict |
|---|---|---|
| White on prototype `--brand #dc6444` | 3.53:1 | fails AA for normal text (the coach note card and orange buttons use it) |
| `--sunken #e0e0e0` vs `--canvas #e8e8e8` | 1.08:1 | far below 3:1 |
| `--raised #fff` vs canvas | 1.23:1 | far below 3:1 |
| `--line #d4d4d4` on canvas | 1.21:1 | far below 3:1 |
| `--muted` on sunken | 5.07:1 | passes |
| `--brand-ink` on canvas | 5.18:1 | passes |

The neumorphic surfaces would therefore rely on shadow alone for control boundaries, which conflicts with the current WCAG 1.4.11 rule. The v2 tokens should keep the existing primary/primaryFill split and add a visible-boundary token for interactive wells.

### Gaps
- I did not verify that an `@expo-google-fonts/sora` package exists. Only `inter` and `material-symbols` are installed under `node_modules/@expo-google-fonts`.
- I did not verify iOS-specific behaviour or performance of many `inset` `boxShadow`s in long lists on RN 0.86. The RN docs list no iOS restriction, but the on-device cost is unmeasured.

---

## 4. The new design source (`DawnageAPP`): is its information architecture close to the current app, and where does it differ?

### Takeaway
- **Same IA as the current build:** the same five tabs (Home, Check in, Training, Nutrition, You) and the same "You" sub-screens. No route changes are needed.
- **Real differences are interaction models:**
  - check-in inside the tab as a one-question card stack
  - a floating pill tab bar
  - a staged logger (start/active/review/summary/saved)
  - a coach-note card on Home
- **It conflicts with DESIGN.md's planned Phase 7 IA** (Today · Training · Nutrition · Progress · Coach). The owner must confirm that Figma supersedes Phase 7.

### Cited Findings
**What the prototype is**
- The prototype is a Figma Make app: React 19, Vite 8, Tailwind v4, with only `react`/`react-dom` as runtime dependencies. `src/App.tsx` is 864 lines, `index.css` 321 lines, and all data is mock (e.g. "Asha Rao", "Riya, your coach"). — [DawnageAPP/package.json](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/package.json); [DawnageAPP/AGENTS.md](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/AGENTS.md); [DawnageAPP/src/App.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/App.tsx)
- Prototype tabs: `home 'Home'`, `checkin 'Check in'`, `training 'Training'`, `nutrition 'Nutrition'`, `you 'You'`. The tab bar is a pill whose active item expands to show its label, with a dot badge on Check in. — [App.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/App.tsx) (`const tabs`, `<nav className="tabbar">`)
- Prototype screens:
  - `AuthScreen` (sign-in, sign-up, verify), `SetupFlow`, `Home`
  - `CheckIn` + `CheckInHistory`
  - `WorkoutLogger`, with stages `start|active|review|summary|saved` and helpers `overview|notes|demo|plate|options|replace|add`
  - `Training` (Plan/History), `Nutrition`
  - `WeeklyFeedback`, `Measurements` (Daily/Weekly/Monthly), `ProgressPhotos` with `PoseGuide`
  - `Assessment`, `ProfileScreen`, `SettingsScreen`
  - under `You`: Weekly feedback, Measurements, Progress photos, Profile, Settings

  It also has preview states (`loading`, `empty`, `error`) and offline banners. — [App.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/App.tsx)
- Prototype check-in: 7 choice questions, then a numbers step (morning weight, steps, water, calories), then "Anything to tell your coach?" and a review. One question per card with stacked "back" cards. — [App.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/App.tsx) (`checkInQuestions`, `.ritual-card`, `.stack-card` in index.css)

**What the current app has**
- Current tabs: `index` (Home), `check-in` (Check In hub; the editor is the stack screen `daily-check-in`), `plans` (Training, Plan/History), `nutrition`, `more` (labelled "You"). The "You" tab holds Weekly check-in, Measurements, Progress photos, Profile and Settings. — [DESIGN.md "Navigation (current)"](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/DESIGN.md); [AppTabs.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/navigation/AppTabs.tsx)
- The current check-in model has four stages: `'readiness' | 'recovery' | 'adherence' | 'finish'`. — [src/features/checkin/model.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/features/checkin/model.ts)
- DESIGN.md's planned Phase 7 navigation is "Today · Training · Nutrition · Progress · Coach". Under it, check-in "no longer needs its own tab", and Profile/Settings/Measurements/Photos/Weekly "move behind the avatar on Today". — [DESIGN.md "Navigation (target)"](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/DESIGN.md)
- Stack screens with gestures disabled for editors (`daily-check-in`, `logger`). The logger needs that because "The exercise carousel owns horizontal pans". — [app/(app)/_layout.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app/(app)/_layout.tsx)

### Inferences
**Routes stay**
- Because the IA matches, the redesign needs no route or deep-link changes. That keeps the following working:
  - widgets ("Open your Dawnage daily check-in")
  - notification routing
  - Maestro deep links
  - the `logs` legacy redirect
- The prototype renders check-in inside the tab. The production app can match it visually while keeping the hub-tab plus editor-stack split, which is safer for exit guards, drafts and deep links.

**Interaction changes the hooks already support**
- The question-per-card check-in can sit on top of `useCheckInEditor` (`setStep`, `setField`, `validateCheckInStep`) by paging fields within the four stages. The model need not change.
- The logger's add/replace helpers already exist in `workoutReducer`.

**Features to confirm**
- The Home "coach note" card with "Not now / Open plan" has no confirmed data source. It probably maps to the existing "plan updated" push or plan provenance. A free-form coach message thread is "Planned · Phase 2" in DESIGN.md. Confirm before building.

### Gaps
- I skimmed the 864-line prototype by component, not line by line. Smaller per-screen differences, such as which fields or copy are new, were not inventoried here.

---

## 5. Repository topology: what would a new folder need, and what is the drift risk?

### Takeaway
Everything that makes a build shippable is tied to `mobile/`:
- the root `.easignore` allowlist
- the Metro and Jest resolution of `../shared`
- the CI working directory
- the EAS project id and owner
- the `com.dawnage.app[.dev|.preview]` identities with their widget App Group and HealthKit entitlements
- the OTA URL

On the backend, the release gate is keyed by platform and build number, and push sending is scoped per EAS project. So a second app folder would either take over all of that identity, which makes `mobile/` dead code, or run as a second identity that the backend gate and push do not model.

The repo has also tried separate app folders twice. Neither shipped.

### Cited Findings
**Build and resolution config tied to `mobile/`**
- Root `.easignore`: "EAS archives this Git repository root, even when invoked from mobile/. Keep the mobile app and its shared runtime contract only." It contains `/*`, `!/mobile` and `!/shared`, so a new top-level folder would be excluded from EAS uploads until this file changes. — [/.easignore](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/.easignore)
- `metro.config.js` adds `../shared` to `watchFolders` and forces `resolver.nodeModulesPaths = [mobile/node_modules]`, because "../shared has no node_modules of its own; EAS and CI install only mobile/". `jest.config.js` mirrors this with `modulePaths`. — [metro.config.js](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/metro.config.js); [jest.config.js](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/jest.config.js)

**App identity**
- `app.json`: `owner: "amxlm"`, `slug: "dawnage"`, `extra.eas.projectId: "08d6bcb5-ebb0-4c32-96c4-22c777b33f2d"`, `bundleIdentifier`/`package` `com.dawnage.app`, plus splash, notification colour and image-picker permission strings. — [app.json](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app.json)
- `app.config.ts` derives `com.dawnage.app` + `''|.dev|.preview`, the widget bundle `com.dawnage.app${suffix}.widgets`, the App Group `group.com.dawnage.app${suffix}`, the schemes `dawnage[-dev|-preview]`, fingerprint `runtimeVersion` and `updates.url = https://u.expo.dev/${projectId}`. It also rejects EAS builds that lack a valid Supabase URL/key or, in production, a privacy URL. — [app.config.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app.config.ts)
- `eas.json` has profiles `development`, `preview`, `preview-simulator` and `production`, each with channels `development`/`preview`/`production`, `appVersionSource: "remote"` and `autoIncrement` for production. — [eas.json](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/eas.json)

**Backend contracts**
- Release gate:
  - `ReleaseGate` reads `app_release_policy.select('min_build,store_url,message').eq('platform', Platform.OS)`.
  - `updateRequired` blocks when `build > 0 && build < policy.min_build`.
  - `appBuild` is the native build number, which EAS autoIncrement keeps rising per platform.
  - The policy has no app or bundle dimension.
  - Sources: [ReleaseGate.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/ReleaseGate.tsx); [app-version.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/lib/app-version.ts)
- Push:
  - `push.ts` reads `Constants.expoConfig.extra.eas.projectId`, calls `getExpoPushTokenAsync({ projectId })` and stores the token through the `register_push_token` RPC. — [push.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/lib/push.ts)
  - Expo's push service rejects requests mixing projects ("You are trying to send push notifications to different Expo experiences… remove any from another experience"), and batched requests must be "all for the same project". — [Expo docs: Sending notifications](https://docs.expo.dev/push-notifications/sending-notifications/)

**CI**
- `.github/workflows/mobile.yml` runs with `working-directory: mobile`. A second job installs `mobile/` to run `shared/` and photo tests. — [mobile.yml](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/.github/workflows/mobile.yml)

**Change velocity in `mobile/`**
- `main` has 7 commits touching `mobile/` since 2026-11-01:
  - account deletion and privacy
  - CI/EAS shared resolution
  - photo storage and retries
  - OTA, version gate and role claim
  - coach alerts and push

  The diff from the last pre-November commit to `main` touches 412 files (+28,341/−10,624). — `git log main --since=2026-11-01 -- mobile`; `git diff --stat` (read-only)
- More work is still queued in `mobile/`: offline cache persistence, photo thumbnails/WebP/batched signing, "Export my data", workout-save idempotency (18 duplicate workout days exist) and key rotation before 31 Dec. — [docs/review/2026-11-29-pre-ui-rework/README.md](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/docs/review/2026-11-29-pre-ui-rework/README.md)

**Earlier separate-folder attempts**
- `mobile-2/`:
  - a separate Expo SDK 56 / RN 0.85.3 app aimed at "a SparkyFitness-compatible self-hosted server"
  - 86 tracked files, all commits dated 2026-09-01, none since
- `DawnageMobile/` contains only `plans/` (one tracked file, last commit 2026-09-20).

  Sources: [mobile-2/README.md](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile-2/README.md); `git log -- mobile-2 DawnageMobile`
- The current branch `codex/native-ui-modernization` is at the same commit as `main` (`0d410b4`; 0 ahead, 0 behind). — `git log main..HEAD`, `git log HEAD..main`

**Expo monorepo constraints**
- From SDK 52, "Expo configures Metro automatically for monorepos". Older manual options like `watchFolders` and `resolver.nodeModulesPaths` should be removed.
- Workspaces are detected from a root `package.json` `workspaces` field or `pnpm-workspace.yaml`.
- "Multiple React Native versions in one monorepo are not supported"; duplicate React causes runtime errors; "Native modules should never be duplicated".
- The page has no EAS Build guidance.
- Source: [Expo docs: Work with monorepos](https://docs.expo.dev/guides/monorepos/)
- Changing the expo-router root directory "is highly discouraged", and Expo won't accept bug reports for projects with custom roots. — [Expo docs: src directory / custom root](https://docs.expo.dev/router/reference/src-directory/)

### Inferences
**What a new folder would need, item by item**
1. `.easignore` allowlist edits.
2. A Metro and Jest strategy for `shared/`, ideally converting the repo to npm workspaces. The Expo docs say to remove the manual `watchFolders`/`nodeModulesPaths` that the current setup relies on.
3. A copy of `app.config.ts`, `app.json`, `plugins/with-health-access.js`, the widget config, the Sentry setup and the assets.
4. A decision on the EAS project:
   - **Same project id:** the app keeps OTA and push, but two folders would publish to the same channels.
   - **New project:** new `updates.url`, and push tokens from the two projects could not be sent in one request.
5. Bundle ids. To ship as `com.dawnage.app`, the new folder must take over the identity outright. Otherwise both apps' build numbers feed one `app_release_policy` row per platform.
6. A new CI job.
7. Ports of every fix that keeps landing in `mobile/`.

**Drift risk**
- `mobile/` changed in 412 files in the last month, with launch-blocking items still queued. A parallel folder would double every fix or fall behind within weeks.
- The repo's history shows separate folders being started and abandoned, not finished.

### Gaps
- I did not read the server-side push sender (pg_net/pg_cron) to confirm whether it batches tokens per request. The cross-project constraint applies only if it does.

---

## 6. Options A–D compared

### Takeaway
- **A and B reuse nearly 100%** of the logic, native configuration and app identity.
- **B adds only a tiny switch** so old and new screens coexist, with on-device side-by-side comparison and per-screen rollback.
- **C has the cost of a monorepo migration plus a fork,** for no benefit the IA requires.
- **D re-implements months of offline, delivery and native work,** and the abandoned `mobile-2` is the precedent.

### Cited Findings
**Presentation work and test harnesses**
- The presentation to rewrite is the same in every option: about 15k lines of `.tsx` in `mobile/`. The prototype is mock-only (864 + 321 lines) and has no loading/stale/offline/error wiring beyond preview states. — §1 counts; [DawnageAPP/src/App.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/App.tsx)
- Existing comparison and installation hooks:
  - The `.dev` and `.preview` bundle suffixes let development, preview and production builds sit side by side on one phone.
  - `EXPO_PUBLIC_UI_GALLERY=1` already swaps the root to a component gallery in dev.
  - Sources: [app.config.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app.config.ts); [app/_layout.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app/_layout.tsx)
- `EXPO_PUBLIC_*` variables are inlined at bundle time by EAS Build and EAS Update. They must be referenced statically as `process.env.EXPO_PUBLIC_X`; destructuring "will not be inlined". — [Expo docs: Environment variables](https://docs.expo.dev/guides/environment-variables/)

**Outside evidence on incremental redesigns**
- **Fullscript (28 May 2026):**
  - A major design-system upgrade on mobile used "build flags (frontend compile-time feature flags)". Old and new libraries were installed side by side, Metro `resolveRequest` redirected imports, and thin adapters mapped old props to new components.
  - CI type-checked both flag values on every pull request.
  - 230 migration-related changes merged over six weeks across four teams, with at least two store submissions during the work.
  - Their advice: "Plan for the teardown on Day 1". They also called their setup "a bit like mad science".
  - Source: [Fullscript Builders — Feature-Flagging a Major Design System Upgrade](https://builders.fullscript.com/posts/feature-flagging-a-major-design-system-upgrade)
- **Martin Fowler's site (Foster and Regida, 5 Nov 2024):**
  - Incremental replacement was chosen over an estimated two-year rewrite so as to "deliver value into the hands of customers much sooner with less duplication than in a full rewrite".
  - Routing between old and new happens at "points of interception" (navigation entry points), one domain at a time.
  - Source: [Using the Strangler Fig with Mobile Apps](https://www.martinfowler.com/articles/strangler-fig-mobile-apps.html)

**Options compared**

| | A. In place, long-lived branch | B. In place, new kit plus per-route switch | C. New folder importing shared logic | D. New app from scratch |
|---|---|---|---|---|
| **Extra effort beyond rewriting ~15k lines of presentation** | None in code. Repeated merges of `main` into the branch while backend and launch fixes keep landing | About 30–50 lines of switch, temporary duplicate screens, and roughly a day of teardown at the end | Convert to npm workspaces, extract ~9k lines of logic plus tests into `packages/` and rewrite 80+ import sites, duplicate app.config/plugins/assets, update `.easignore`/CI, decide EAS project and identity | Rewrite ~9k lines of logic, ~10k lines of logic tests, the native config, widgets and Live Activity |
| **Risk** | Medium: branch drift and merge conflicts; rollback only by git revert (October precedent, §7) | Low: everything merges to `main` continuously, every screen can be flipped back, logic is shared | High: lockstep RN/Expo versions anyway; two app identities against one release-policy row and push service; repo precedent of abandoned folders | Very high: loses tested delivery and offline semantics |
| **Reused** | All logic, native code, config and logic tests | All logic, native code, config and logic tests; v1 UI tests keep running until teardown | Logic, after an extraction refactor | Backend only |
| **Old versus new comparison** | Two installs: preview build from `main` and dev build from the branch | Same build, same data: a dev/preview-only toggle per screen, plus the two-install method | Two installs, which need different bundle ids | Two installs |
| **No half-built UI for users** | Do not merge or store-build until done | Production profile pins v1 until teardown (no users exist yet anyway) | The new app is not shipped until done | Same as C |
| **Store build** | From `main` after the merge | From `main`: v1 any time if launch pressure requires it, v2 after teardown | The new folder must take over `com.dawnage.app`, EAS project and slug, then `mobile/` is deleted | Same as C |

### Inferences
- **A versus B:** the decisive difference is whether `main` stays the single integration line. Backend-contract and launch fixes keep landing in `mobile/` (§5), and the owner has already reversed one redesign (§7). B's switch costs a few dozen lines and buys:
  - continuous integration
  - instant per-screen rollback
  - same-data comparison
  - the option to launch v1 first if the redesign slips
- **C** brings none of a monorepo's usual benefits:
  - There is no second product: the IA is identical (§4).
  - Native modules and RN versions must match anyway.
  - The work moves into infrastructure (workspaces, `.easignore`, CI, EAS identity) instead of screens.
- **D** discards the most valuable 36% of the code (§1).
- **Fullscript's machinery is heavier than Dawnage needs.** Dawnage is not swapping a package in place; it is adding new components beside old ones. A per-route component switch avoids Metro redirects, aliasing and adapters.

### Gaps
- No calendar-time estimate. There is no velocity data for AI-assisted screen rewrites on this codebase, and the effort column is relative, by line counts.
- I found no named engineering write-up of a full React Native app redesign done by strangler pattern. Fullscript, a design-system upgrade on mobile, is the closest primary source.

---

## 7. Recommendation: branch strategy, folder layout, migration order, tests, release gate and OTA, and when to delete the old UI

### Takeaway
**Recommend Option B in its lightest form.** Build the redesign inside `mobile/`:
- Use short-lived branches off `main`, not a long-lived branch or a new folder.
- Put the new design system in `src/design/` and new screens in `src/features/<feature>/v2/`.
- Each route chooses v1 or v2 through one tiny switch: fixed at build time for production, toggled on the device in dev and preview builds.
- Migrate the core loop early. Keep testIDs and accessible names identical.
- Delete v1, the switch and its tests before store build 1, so the store binary contains only the new UI.

Do not create "figma version mobile app".

### Cited Findings
**Lessons from past redesigns**
- The 9 October "minimization" and the 10 October theme change were reversed on 13 October because "the minimalist version felt empty".
  - The rollback had to use "verified working-source snapshots rather than Git HEAD", and it preserved reliability and accessibility fixes that were "mixed into the October 9 session".
  - The affected Jest run "was interrupted after 13 minutes 27 seconds", and the full suite after "more than 17 minutes".
  - Source: [docs/review/2026-10-13-design-rollback/README.md](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/docs/review/2026-10-13-design-rollback/README.md)

**Launch state**
- "Nothing blocks the UI/UX rework". These launch items are still open:
  - first preview builds and a device acceptance checklist
  - workout-save idempotency
  - key rotation by 31 Dec
  - Sentry DSN
  - store paperwork

  Source: [docs/review/2026-11-29-pre-ui-rework/README.md](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/docs/review/2026-11-29-pre-ui-rework/README.md)

**OTA and the release gate**
- OTA uses `runtimeVersion: { policy: 'fingerprint' }`. Per the comment in `app.config.ts`: "a build only takes updates made from the same native fingerprint". Channels are `development`/`preview`/`production`. — [app.config.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app.config.ts); [eas.json](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/eas.json)
- Unknown builds (0: dev, web, tests) and an unreachable policy never trigger the release gate. — [app-version.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/lib/app-version.ts)

**Mechanisms to build on**
- `EXPO_PUBLIC_*` values are inlined at bundle time for both EAS Build and EAS Update. — [Expo docs: Environment variables](https://docs.expo.dev/guides/environment-variables/)
- Fullscript: "Plan for the teardown on Day 1"; afterwards they removed "the flags, bundler redirects, and dual package installs". — [Fullscript Builders](https://builders.fullscript.com/posts/feature-flagging-a-major-design-system-upgrade)
- A dev component gallery already exists (`src/testing/NativeControlGallery.tsx`, gated by `EXPO_PUBLIC_UI_GALLERY`), as do redesign fixtures (`src/testing/redesignFixtures.*`). — [src/testing](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/testing)

### Inferences (the recommended plan)

**Branch strategy**
- Work trunk-based on `main`, one short-lived branch per slice: `design/foundation`, `design/shell`, `design/nutrition`, `design/home`, `design/check-in`… Merge each within days, after CI's `npm run verify` is green.
- Retire the stale `codex/native-ui-modernization` branch, which is identical to `main` today.
- Commit discipline, the lesson from October: commits are UI-only or logic-only, never mixed. A design reversal is then a flag flip or a clean `git revert`, never a manual snapshot restore.

**Folder layout**
```
mobile/
  app/                         # routes unchanged (IA identical); each route picks v1 or v2
  src/theme/                   # stays the only place for colours (verify:ui). Add v2 palette slots
                               #   (canvas/sunken/raised/line/ink/brandInk/soft/tab), Sora, radii,
                               #   and shadow.raised / shadow.inset as RN boxShadow values
  src/design/                  # NEW kit, permanent name: Surface(raised|sunken), PillButton,
                               #   PillTabBar, SegmentedWell, IconWell, MetricTile, WeekStrip,
                               #   QuestionCard, ProgressTrack, Sheet, ListGroup, Text (Sora)
  src/design/variant.ts        # the switch (one line at build time plus a dev/preview-only toggle)
  src/features/<f>/v2/         # NEW screens beside their hooks; v1 stays where it is
  src/components/ui/           # OLD kit, deleted at teardown
```
- The switch, roughly:
  - `const BUILD_DEFAULT = process.env.EXPO_PUBLIC_DESIGN === 'v2' ? 'v2' : 'v1'`
  - In non-production variants (`extra.appVariant !== 'production'`), an AsyncStorage toggle reachable from Settings (or the dev menu) overrides it per screen or globally.
  - Route files become `export default function Home() { return useDesign() === 'v2' ? <HomeV2 /> : <HomeV1 />; }`.
- Add one `verify:ui` rule: no `@/components/ui` imports under `src/design` or any `/v2/`.
- Reuse the existing `EXPO_PUBLIC_UI_GALLERY` gallery for the new kit.

**Migration order (by risk and value)**
0. **Foundation, no visual change:** extract logic from the tangled files into hooks (`useHomeModel`, `useLoggerController`, `useProfileEditor`, `useSignIn`/`useResetPassword`, `useQuestionnaire`, `useWorkoutHistory`, `useRestPreference`, `useReleasePolicy`). Logic tests stay green; v1 then also uses these hooks. This step is worth doing under any option.
1. **Tokens, Sora and kit primitives, the switch and gallery.** Resolve the contrast issues in §3 here, once, at token level.
2. **App shell:**
   - Pill tab bar through `expo-router/js-tabs` with a custom `tabBar` (precedent: `AppTabs.web.tsx`).
   - Keep the `tab-*` testIDs, accessibility labels and the check-in badge.
   - Verify on an EAS dev build early, because this replaces native tabs and their insets.
3. **Proving screens (low risk, read-only):** Nutrition, You/More, Training Plan/History.
4. **Core daily loop (highest value):** Home, then the Check-in hub and editor (card-per-question on `useCheckInEditor`), then the Workout logger (gestures, rest timer, Live Activity bridge and recovery are the riskiest).
5. **Secondary records:** Weekly feedback, Measurements, Progress photos (fold in the planned thumbnail/WebP work), Profile and assessment, Settings.
6. **First run:** auth, onboarding and setup. Store reviewers see these first, and they depend on the 1.4.11 and contrast rules.
7. **Native surfaces last:** widget and Live Activity layouts (`layouts.ios.tsx`), splash and icon in `app.json`. These need a new native build, so batch them into the store-build-1 binary.

**Tests**
- **Logic:** about 500 static cases of logic tests stay untouched throughout.
- **v1:** v1 render tests keep passing until teardown because v1 code is not edited.
- **v2:** each v2 screen gets tests started by copying the v1 screen test. They are behavioural (role and label queries), so most assertions carry over if v2 keeps accessible names and testIDs.
- **Integration safety nets:** the `CheckInJourney.integration` and `workoutRecovery.integration` suites are the ones to port first.
- **Running them:**
  - Locally, run scoped Jest per feature on the iMac.
  - Rely on CI for the full `npm run verify`.
  - Run the Maestro core flows (`home-checkin`, `workout-interruption`) on a preview build after the shell, check-in and logger slices.

**Release gate and OTA**
- No build is installed on any user device, so neither the gate nor OTA constrains the redesign.
- During development, JS-only design iterations can go to internal preview builds through EAS Update on the `preview` channel, as long as the native fingerprint is unchanged. Adding Sora through `expo-font` and switching to JS tabs are JS-level changes. Icon, splash and new native modules need a new build.
- Keep one app identity (`com.dawnage.app`, one EAS project), so `app_release_policy` (per platform) and push (per project) stay correct.
- After launch, `min_build` remains the tool for forcing upgrades. The redesign should not need it, because v2 ships in build 1.

**When to delete the old UI**
- When every route renders v2, and the owner has accepted v2 on a device preview build against the validation matrix. Do this before cutting store build 1.
- Teardown:
  - delete `src/components/ui`, the v1 screens and their tests
  - delete the switch and the AsyncStorage toggle
  - move `v2/` files up
  - update DESIGN.md
- Separately, the owner may delete `mobile-2/` and `DawnageMobile/` to remove confusion.

**Risks and their mitigations**
1. **The owner reverses a direction again (October precedent).** Mitigation: per-screen flip; UI-only commits.
2. **The neumorphic palette fails contrast (§3 numbers).** Mitigation: fix at token level before screens.
3. **Replacing `NativeTabs` loses the native tab behaviours and the iOS Liquid Glass look.** Mitigation: decide explicitly; prototype on device in step 2.
4. **Dark mode doubles the visual QA.** The prototype defines a `.dark` token set, and the current app supports system, light and dark.
5. **Slow local Jest on the 2015 iMac.** Mitigation: scoped runs; CI as the gate.
6. **Temporary duplicate screens drift from logic changes.** Mitigation: logic lives in shared hooks (step 0), so v1 and v2 differ only in JSX.
7. **DESIGN.md's Phase 7 IA conflicts with the Figma IA.** Mitigation: the owner confirms that Figma wins, and DESIGN.md's target section is updated.

### Gaps
- No timeline estimate (see §6).
- Whether app-store review treats a large OTA-delivered UI change as acceptable was not researched. It matters only if the owner chooses to launch v1 first and deliver v2 over the air, which this plan avoids by shipping v2 in build 1.
- The coach-note card's data source and any new prototype fields need a screen-by-screen spec, which is outside this strategy note.
