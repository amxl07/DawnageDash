# Figma Redesign Phase 7: Finish (v2 self-contained, native surfaces, then delete v1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every screen v2 can reach renders in the new design, proven by a check. Widgets and the splash follow the design in v2 builds. Then, after the owner's device sign-off, v1 is deleted.

**Architecture:**
- **Part A** removes the last v1 UI that v2 still reaches:
  - the app gate screens;
  - Health access;
  - the health import;
  - the practice check-in guide;
  - `useRestPreference`'s home.

  Then `verify:ui` gains a reachability check: no module reachable from v2 (the `/v2/` folders, `src/design`, the app layouts and the v2-only routes) imports `components/ui`.
- **Part B** is the roadmap's deletion. It waits for the owner's sign-off on a device, which the roadmap requires.

**Tech Stack:** Expo SDK 57, expo-router, expo-widgets, expo-splash-screen, the `@/design` kit.

**Spec:** [Roadmap](2026-12-01-figma-redesign-roadmap.md) Phase 7.

## Rulings

1. **Gate screens** (`app/(app)/_layout.tsx`'s loading and access-recovery screens, and `ClientOnlyGate`) and **Health access** switch on `useDesign('shell')`, with the same copy and actions. They are not tied to one feature, so the shell's switch fits.
2. **Health import:** the controller moves into `useHealthImport` with no behaviour change.
   - v2 renders "Import from health app" as a design link, and the review in a `DesignSheet`.
   - The review keeps v1's copy, its checkbox semantics, and the replace-versus-use wording.
   - `HEALTH_ACCESS_EXPLANATION` moves to `health-model.ts`, which has no UI.
3. **Practice guide (v2):**
   - the same copy;
   - the practice question uses the check-in's four words (Low, Steady, Good, High), as the v2 check-in does;
   - "Practice — nothing is saved";
   - "Got it".
4. **`useRestPreference`** moves to `src/features/workout/useRestPreference.ts`. RestDock re-exports it.
5. **Widgets:**
   - In v2 builds (`EXPO_PUBLIC_DESIGN=v2`), the check-in and training widgets use the design palette: ink, muted, brand ink, raised.
   - The Live Activity uses system colours, unchanged.
6. **Splash:** v2 builds use the design canvas, `#e8e8e8` light and `#151515` dark, so there's no flash before the first screen. The images are unchanged.
7. **Icon:** unchanged. The prototype has no app icon; its favicon is a placeholder, and its logos are the app's own.

## Global Constraints

- Nothing outside `mobile/` and `docs/` changes. No DB change.
- v1 keeps working until Part B. The v1 tests pass unchanged.

## Review Focus

- A health value the user didn't select is never written; replacing an existing entry still needs an explicit selection.
- The health review closes when the timezone changes in the background (v1).
- The access-recovery retry and sign-out still work from v2.
- The reachability check fails when a v2 file imports a v1 component through a chain.

---

## Part A (now)

### Task 1: Gate screens, Health access, the guide, the rest preference

**Files:** `app/(app)/_layout.tsx`, `src/components/auth/ClientOnlyGate.tsx`, `app/health-access.tsx`, `src/features/shell/v2/{GateScreens,HealthAccessV2}.tsx`, `src/features/program/v2/CheckInGuideSheetV2.tsx`, `src/features/onboarding/v2/SetupV2.tsx`, `src/features/workout/useRestPreference.ts`, `src/components/logger/RestDock.tsx`, `src/features/workout/useLoggerController.ts`, plus tests.

- [ ] Rulings 1, 3 and 4.
- [ ] Tests:
  - the v2 recovery screen's Try again and Sign out call through;
  - the guide's practice choice is local, and "Got it" closes it;
  - Health access shows the platform's manage-access path.
- [ ] Commit.

### Task 2: Health import

**Files:** `src/features/health/{useHealthImport.ts,health-model.ts,health-import.tsx,health-review-sheet.tsx}`, `src/features/health/v2/HealthImportV2.tsx`, `src/features/checkin/v2/CheckInFlowV2.tsx`, plus tests.

- [ ] Ruling 2. v1 renders from `useHealthImport`, with its tests unchanged.
- [ ] Tests:
  - the intro shows the explanation and the read button;
  - result rows are checkboxes, with "Replace" when an entry exists;
  - Apply is disabled until one is selected.
- [ ] Commit.

### Task 3: v2 is self-contained; native surfaces

**Files:** `scripts/verify-ui-contracts.mjs` (or the existing `verify:ui` script), `src/features/native-surfaces/widgets.ios.ts`, `app.config.ts`, plus tests.

- [ ] Add the reachability check to `verify:ui`. It prints the import chain of any v1 UI module reachable from v2. It is green after Tasks 1–2, apart from these exceptions, each removed in Part B:
  - the dev-only `NativeControlGallery`;
  - the `logs` route's legacy re-export.
- [ ] Rulings 5 and 6.
- [ ] Tests:
  - the palette follows `BUILD_DESIGN`;
  - the config's splash colours follow `EXPO_PUBLIC_DESIGN`.
- [ ] Commit.

### Task 4: Docs and full verification

- [ ] DESIGN.md "Built in Phase 7 (Part A)"; roadmap row.
- [ ] Full verify. Commit.

## Part B (after the owner's sign-off on a device; not started without it)

1. A preview build with `EXPO_PUBLIC_DESIGN=v2`. The owner checks every route on Android (iOS when the Apple account is approved).
2. Delete v1:
   - `src/components/ui`;
   - the v1 screens and their tests;
   - the v1-only components (`components/checkin`, `logger`, `questionnaire`, `media`, `measurements`, `plans`, `dashboard`, the v1 home pieces);
   - `NativeControlGallery`;
   - the `logs` re-export;
   - `useDesign` and the overrides, the gallery switch and `BUILD_DESIGN`.
3. Move each `v2/` folder up a level and drop the "V2" suffixes.
4. Make the widget palette and splash v2-only; remove the superseded v1 rules from DESIGN.md.
5. Full verify; the first store build.
