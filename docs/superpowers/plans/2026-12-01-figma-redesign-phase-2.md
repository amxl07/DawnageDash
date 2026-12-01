# Figma Redesign: Phase 2 (App Shell) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** when the `shell` design is `v2`, the app's tab area looks like the prototype: the logo header, the floating capsule tab bar and the offline strip. The existing v1 screens sit inside it unchanged.

**Architecture:**
- `AppTabs.tsx` (native) picks the shell with `useDesign('shell')`. v1 keeps today's `NativeTabs`. v2 renders `DesignTabs`: expo-router JS `Tabs` with a custom `tabBar`, all in one file, and the `AppHeader` above it.
- Tab roots learn the bar's clearance from a `FloatingTabBarContext`, so `Screen archetype="root"` pads correctly. No screen computes tab heights itself.
- The root `OfflineNotice` takes the v2 look when the shell is v2. It sits below the header while the tabs are focused, and at the top safe area everywhere else.

**Tech Stack:**
- Expo SDK 57, expo-router JS tabs (`expo-router/js-tabs`).
- Reanimated 4.5.1 CSS transitions, react-native-svg 15.15.4.
- The Phase 1 `src/design` kit and tokens.

**Spec:**
- [Roadmap](2026-12-01-figma-redesign-roadmap.md): "Tab bar spec", decisions 2, 9, 10, 12 and 13, and Phase 2's row.
- Prototype: `mobile/design-reference/figma-make/src/App.tsx` (`Header`, `BrandLogo`, the `tabs` array, `nav.tabbar`) and `src/index.css` (`.topbar`, `.brand-logo`, `.tabbar*`, `.tab-icon i`, `.offline-global`, line 320's mobile overrides).
- Screenshots: `home-light.png` and `home-dark.png` under the roadmap's screenshots folder.

## Global Constraints

- Files under `src/design/` or any `/v2/` folder must not import `components/ui` (`npm run verify:ui` enforces this).
- No hex literals outside `src/theme/colors.ts` and `src/theme/tokens.ts`.
- Text uses the design `Text` (`maxFontSizeMultiplier` 1.6). Nothing smaller than 11.
- Every animation is off under `useMotion().reduced`.
- Keep the testIDs `tab-home`, `tab-checkin`, `tab-training`, `tab-nutrition` and `tab-you`.
- `AppTabs.web.tsx` stays as it is, and the web bundle must not import the v2 shell.
- Online-first: no new on-device storage beyond the existing design-override key.
- Production builds ignore design overrides, and the dev toggle never shows in production.
- Never edit `/Users/manojthomas/Documents/DAWNAGE/DawnageAPP`. Copy assets from `mobile/design-reference/figma-make/public/`.

## Review Focus

1. **Re-pressing the active tab.** Users expect it to scroll the screen to the top, as v1 does. The custom bar must emit `tabPress` so `useScrollToTop` keeps working (Task 1 test `emits tabPress and only navigates when the tab is not focused`).
2. **Largest text (1.6×) on a 375-wide phone.** All five labels must show on one line, shrinking to fit, with no overlapping tabs (Task 1 test `labels every tab on one line at large text`).
3. **Going offline while on a tab, then opening the logger.** The strip must sit under the logo, not on it. On the logger, which has no header, it moves to the top (Task 3 test `sits below the header only while the header is showing`).
4. **The keyboard opening on a tab root.** The bar hides while the keyboard is open and comes back when it closes (Task 1 test `hides while the keyboard is open`).
5. **Reduce Motion.** There's no pill transition and no press scale (Task 1 test `does not animate under Reduce Motion`).

---

### Task 1: Floating tab bar and the v2 tabs navigator

**Files:**
- Create: `mobile/src/features/shell/v2/DesignTabs.tsx`
- Create: `mobile/src/features/shell/v2/DesignTabs.test.tsx`
- Modify: `mobile/src/theme/colors.ts`: add `tabInk`, `#ffffff` in both palettes, for the inactive icon and label on the capsule.
- Modify: `mobile/src/theme/design-palette.test.ts`: `tabInk` on `tab` is at least 4.5:1 in both themes.
- Modify: `mobile/src/components/navigation/NavigationChrome.tsx`: add `FloatingTabBarContext = createContext<number | null>(null)` and `useFloatingTabBarClearance()`.

**Interfaces:**
- Consumes:
  - `useDesignTheme`, `Text`, `Icon` (`home`, `check`, `training`, `food`, `user`) from `@/design`;
  - `designShadow.tabBar`, `designShadow.activeTab`, `designMotion`, `designRadius.pill`;
  - `useMotion` from `@/theme`;
  - `useCheckInTabStatus().needsCheckIn`.
- Produces:
  - `tabBarMetrics(fontScale: number, safeBottom: number): { height: number; side: number; bottom: number; clearance: number; labelAll: boolean }`;
  - `DesignTabBar(props: BottomTabBarProps)`;
  - `DesignTabs()`, which renders `<AppHeader />` from Task 2 and `Tabs`, wrapped in `FloatingTabBarContext` with `clearance`.

**Values (from the spec):**
- **Normal:** `height` 64, `side` 20, `bottom` = `max(safeBottom − 8, 16)`, `clearance` = `height + bottom + 32`.
- **Large text:** at `fontScale >= 1.3`, `height` 76, `side` 12 and `labelAll` true.
- **Capsule:**
  - `tab` background, radius pill, padding 7, `boxShadow: designShadow.tabBar`, `justifyContent: 'space-around'`, absolutely positioned.
  - **Inactive tab:** 50 tall, `minWidth` 49, padding 0 13, icon `tabInk`.
  - **Active tab:** `tabActive` background, `minWidth` 104, `boxShadow: designShadow.activeTab`, a `brand` icon, a gap of 7, and the label in `bodyStrong` with `tabActiveInk`.
  - **Large text:** every tab shows its label under its icon and takes an equal share (`flex: 1`). Labels use `numberOfLines={1}`, `adjustsFontSizeToFit` and `minimumFontScale={0.8}`.
- **Dot:** 6×6, `brand`, at right −4 and top −3 of the icon. It shows only when `needsCheckIn` is true and Check In is not the focused tab.
- **Routes, labels and testIDs:**

  | Route | Label | testID |
  |---|---|---|
  | `index` | Home | `tab-home` |
  | `check-in` | Check In | `tab-checkin` |
  | `plans` | Training | `tab-training` |
  | `nutrition` | Nutrition | `tab-nutrition` |
  | `more` | You | `tab-you` |

  - With the dot showing, the Check In label is `Check In, due today`.
  - The bar is `accessibilityRole="tablist"`. Each tab is `accessibilityRole="tab"` with `accessibilityState={{ selected }}`.
- **Motion:**
  - Each tab is an `Animated.View` with `transitionProperty: ['minWidth', 'backgroundColor']`, `transitionDuration: designMotion.duration.rise` (200) and `transitionTimingFunction: designMotion.easing`.
  - A press scales to 0.98.
  - Under `reduced`, there's no transition style and no scale.
- **Keyboard:** the bar returns `null` while the keyboard is visible. Listen to `keyboardWillShow` and `keyboardWillHide` on iOS, and the `Did` events on Android.
- **Navigator:** `Tabs` from `expo-router/js-tabs` with `screenOptions={{ headerShown: false, animation: 'none' }}` and `tabBar={(props) => <DesignTabBar {...props} />}`. Declare the screens in the route order above.

- [ ] **Step 1: Write the failing tests** in `DesignTabs.test.tsx`. Use a fake `BottomTabBarProps` with the five routes and `navigation.emit` and `navigate` as `jest.fn()`. Mock `useWindowDimensions().fontScale`, `useSafeAreaInsets`, `useMotion`, `useCheckInTabStatus` and `Keyboard.addListener`. Write these tests:
  - `tabBarMetrics follows the spec`:
    - `tabBarMetrics(1, 34)` → `{ height: 64, side: 20, bottom: 26, clearance: 122, labelAll: false }`;
    - `tabBarMetrics(1, 0).bottom` → 16;
    - `tabBarMetrics(1.3, 34)` → `{ height: 76, side: 12, labelAll: true, clearance: 134 }`.
  - `exposes a tablist of five tabs with the spec labels and testIDs`: every testID exists, roles are correct, and only the focused tab is `selected`.
  - `shows the check-in dot and the due label only when Check In is due and not focused`:
    - due, focused `index` → the Check In label is `Check In, due today` and one node has `testID="tab-checkin-dot"`;
    - due, focused `check-in` → the label is `Check In`, with no dot.
  - `emits tabPress and only navigates when the tab is not focused`:
    - pressing `tab-training` emits `{ type: 'tabPress', target: <plans key>, canPreventDefault: true }`, then calls `navigate('plans')`;
    - pressing the focused `tab-home` emits `tabPress` and does not navigate.
  - `labels every tab on one line at large text`: with `fontScale` 1.6, all five labels render, each with `numberOfLines` 1 and `adjustsFontSizeToFit`.
  - `hides while the keyboard is open`: after the keyboard show listener fires, `tab-home` is gone; after hide, it's back.
  - `does not animate under Reduce Motion`: no tab style has `transitionProperty`, and the pressed style has no `transform`.

- [ ] **Step 2: Run it and watch it fail.** Run `npx jest src/features/shell/v2/DesignTabs.test.tsx`. Expected: FAIL, "Cannot find module './DesignTabs'".

- [ ] **Step 3: Implement it.** Add `tabInk` and the context, then write `DesignTabs.tsx` with the values above. `DesignTabs` imports `AppHeader` from `./AppHeader`. Until Task 2, create `AppHeader.tsx` as `export function AppHeader() { return null; }`.

- [ ] **Step 4: Run the tests.** Run `npx jest src/features/shell/v2 src/theme/design-palette.test.ts` and `npx tsc --noEmit`. Expected: PASS, and tsc exits 0.

- [ ] **Step 5: Commit.**
```bash
git add mobile/src/features/shell mobile/src/theme/colors.ts mobile/src/theme/design-palette.test.ts mobile/src/components/navigation/NavigationChrome.tsx
git commit -m "feat(mobile): v2 floating tab bar to the tab bar spec"
```

### Task 2: Logo header

**Files:**
- Create: `mobile/assets/images/dawnage-logo-black.png` and `dawnage-logo-white.png`. Copy them byte for byte from `mobile/design-reference/figma-make/public/`. Each is 872×120.
- Modify: `mobile/src/features/shell/v2/AppHeader.tsx`, replacing the stub.
- Test: `mobile/src/features/shell/v2/AppHeader.test.tsx`

**Interfaces:**
- Consumes:
  - `useDesignTheme().isDark` and `colors.canvas`;
  - `useSafeAreaInsets`;
  - `useIsFocused` from `expo-router/react-navigation`;
  - `setOfflineNoticeTop` from Task 3. Until Task 3, add a no-op export of that name in `OfflineNotice.tsx`.
- Produces: `AppHeader()` and `HEADER_HEIGHT = 72`.

**Values (from line 320 of `index.css`):**
- **Height:** `72 + insets.top`.
- **Padding:** top `16 + insets.top`, sides 20, bottom 8. Background `canvas`, row centred vertically.
- **Logo:** height 20 and width `20 * 872 / 120`. Use the white file in dark mode and the black file in light mode. `accessibilityRole="image"`, `accessibilityLabel="Dawnage"`.
- **Fade:** an absolutely positioned 24-tall view just below the header, with `pointerEvents="none"`. It's a react-native-svg `LinearGradient` from `canvas` at opacity 1 to `canvas` at opacity 0. The prototype's blur is skipped.
- **Offline strip position:** while focused, call `setOfflineNoticeTop(72 + insets.top)`. On blur or unmount, call `setOfflineNoticeTop(null)`.

- [ ] **Step 1: Write the failing tests:**
  - `shows the logo for the theme`: in light mode the image source is the black logo; with `isDark` it's the white one. The label is `Dawnage` and the style height is 20.
  - `clears the status bar`: with `insets.top` 47, the container height is 119 and its `paddingTop` is 63.
  - `tells the offline strip where the header ends while focused`:
    - focused → `setOfflineNoticeTop(119)`;
    - unfocused, or after unmount → `setOfflineNoticeTop(null)`.
- [ ] **Step 2: Run them and watch them fail.** Run `npx jest src/features/shell/v2/AppHeader.test.tsx`. Expected: FAIL, because the stub renders nothing.
- [ ] **Step 3: Implement `AppHeader`** with the values above.
- [ ] **Step 4: Run the tests.** Run `npx jest src/features/shell/v2`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `feat(mobile): v2 logo header`.

### Task 3: Offline strip in the v2 look

**Files:**
- Modify: `mobile/src/components/OfflineNotice.tsx`
- Modify: `mobile/src/components/OfflineNotice.test.tsx`

**Interfaces:**
- Consumes: `useDesign('shell')`, plus `useDesignTheme`, `Text` and `Icon` from `@/design`.
- Produces: `setOfflineNoticeTop(top: number | null): void`. It's a module-level store read with `useSyncExternalStore`.

**Values:**
- **Copy:** keep it unchanged: "You're offline. Connect to the internet to sign in and keep using Dawnage."
- **v1:** unchanged.
- **v2:** a pill with `minHeight` 36, radius pill, background `ink`, text `canvas` (`body` variant), and the `clock` icon at 15 in `canvas`.
  - Gap 7, padding 6 by 13, left and right 20, `pointerEvents="none"`.
  - `top` is the stored top when set, otherwise `insets.top + 8`.

- [ ] **Step 1: Write the failing tests.** Add these to `OfflineNotice.test.tsx`, mocking `@/design/variant` `useDesign` to return `'v2'`:
  - `takes the v2 look in the v2 shell`: offline → the message renders inside a view whose `backgroundColor` is the design `ink`.
  - `sits below the header only while the header is showing`:
    - after `setOfflineNoticeTop(119)`, the outer `top` is 119;
    - after `setOfflineNoticeTop(null)`, it's `insets.top + 8`.
- [ ] **Step 2: Run them and watch them fail.** Run `npx jest src/components/OfflineNotice.test.tsx`. Expected: the two new tests fail.
- [ ] **Step 3: Implement it.** Branch on `useDesign('shell')`. The v2 branch uses only `@/design` and the tokens, and the v1 branch stays exactly as it is now.
- [ ] **Step 4: Run the tests.** Run `npx jest src/components/OfflineNotice.test.tsx src/features/shell/v2`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `feat(mobile): v2 offline strip under the logo header`.

### Task 4: Wire the shell, tab-root clearance and the dev design toggle

**Files:**
- Modify: `mobile/src/components/navigation/AppTabs.tsx`. Rename the current body to `NativeAppTabs`. The new `AppTabs()` returns `useDesign('shell') === 'v2' ? <DesignTabs /> : <NativeAppTabs />`.
- Modify: `mobile/src/components/ui/Screen.tsx`. When `useFloatingTabBarClearance()` is a number and `archetype === 'root'`:
  - `paddingTop` = `spacing.base`, because the header owns the safe area;
  - `paddingBottom` = clearance + `bottomInset`, with no automatic insets.
- Modify: `mobile/src/design/variant.ts`. Export `designOverridesAllowed(): boolean`, which is `!isProduction()`.
- Modify: `mobile/app/(app)/settings.tsx`. Add a "Redesign preview" switch, shown only when `designOverridesAllowed()`. On is `setDesignOverride('global', 'v2')`; off is `setDesignOverride('global', null)`. Its value comes from `useDesign('shell') === 'v2'`.
- Test:
  - `mobile/src/components/ui/__tests__/Screen.test.tsx`, or the existing Screen test file if there is one;
  - `mobile/src/components/navigation/AppTabs.test.tsx`;
  - the existing settings screen test.

**Interfaces:**
- Consumes:
  - `DesignTabs` and `FloatingTabBarContext` (Task 1);
  - `useDesign`, `setDesignOverride` and `designOverridesAllowed` (`src/design/variant.ts`).

- [ ] **Step 1: Write the failing tests:**
  - `AppTabs` renders `DesignTabs` when `useDesign('shell')` returns `'v2'`, and `NativeTabs` for `'v1'`.
  - `Screen` root inside `FloatingTabBarContext` value 122 → content `paddingBottom` 122, and `paddingTop` is `spacing.base`. Outside the context, nothing changes, and the existing Screen tests stay green.
  - Settings shows the switch when overrides are allowed and hides it in production. Turning it on calls `setDesignOverride('global', 'v2')`.
- [ ] **Step 2: Run them and watch them fail.**
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run the full check.** Run `CI=1 npm run verify`. Expected: the run exits 0 and verify:ui passes. Also confirm that `AppTabs.web.tsx` has no import of `features/shell`.
- [ ] **Step 5: Commit.** Message: `feat(mobile): switch to the v2 shell per design setting; tab roots clear the floating bar`.

### Task 5: Docs and the owner's device check

**Files:**
- Modify: `mobile/DESIGN.md`, the "Redesign v2" navigation part. Record:
  - the v2 shell files;
  - `FloatingTabBarContext` as the only source of tab clearance;
  - the dev "Redesign preview" switch.
- Modify: `docs/superpowers/plans/2026-12-01-figma-redesign-roadmap.md`, linking Phase 2's row to this plan.

- [ ] **Step 1: Update the docs and commit them.** Message: `docs: phase 2 shell`.
- [ ] **Step 2: Hand the device check to the owner. This one needs the owner's iPhone.**
  - **Build:** `cd mobile && npx eas build --profile development --platform ios`. This is a new native build, because Phases 0–1 added `expo-file-system`, minSdk 29 and `allowBackup`.
  - **Set up:** install the build, then turn on Settings → Redesign preview.
  - **Check against `home-light.png` and `home-dark.png`:**
    1. The logo header and its fade.
    2. The capsule's position, at 16 or more from the bottom, clearing the home indicator.
    3. The active pill growing on each tab change.
    4. The check-in dot.
    5. Re-pressing a tab scrolls it to the top.
    6. At the largest text size, every tab is labelled.
    7. Turning on Airplane mode puts the strip under the logo.
    8. The bar hides in the check-in editor, in the logger, and while the keyboard is open.
    9. Turning on Reduce Motion stops the pill animation.
    10. The Phase 1 design gallery, which was deferred to this check.
  - **Record the result** in `mobile/docs/review/2026-12-xx-shell-device-check.md`.
