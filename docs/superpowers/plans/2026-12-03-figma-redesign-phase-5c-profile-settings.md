# Figma Redesign Phase 5c: Settings, Coaching Assessment and Profile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Settings, the coaching assessment and Profile in the new design, over v1's logic.

**Architecture:** Same pattern as 4c, 5a and 5b. Each screen's logic moves into a hook with no visual change: `useReminderSettings` from `settings.tsx`, `useAssessment` from `QuestionnaireWizard`, `useProfileEditor` from `profile.tsx`. The v2 views render from those hooks behind `useDesign('settings' | 'profile')`. The assessment lives inside the profile route, as in v1 (`?assessment=1`).

**Tech Stack:** Expo SDK 57, expo-router, `@react-native-community/datetimepicker` (v1's), the `@/design` kit.

**Spec:** [Roadmap](2026-12-01-figma-redesign-roadmap.md) Phase 5; design inventory §1.13 Coaching assessment, §1.14 Profile, §1.15 Settings (`mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma design replication plan/design_inventory.md`, lines 820–893).

## Rulings

### Settings

1. Each reminder row has:
   - its name;
   - the time, with the day for weekly ("Sunday · 6:00 pm"), or "Off";
   - "Scheduled on this device" or "Not scheduled", from v1's delivery state;
   - a toggle;
   - "Change time", which opens v1's native time picker.
   
   Weekly also gets "Change day", using v1's day sheet. The prototype's two-value time toggle is not replicated.
2. Turning a reminder on without permission opens the design's sheet:
   - "Turn on reminders?" / "Allow Dawnage to keep your daily and weekly check-ins on track." / "Turn on reminders" / "Not now".
   - Granting turns on only the reminder that was tapped (v1); the prototype's "both" is not replicated.
   - A denial, an unavailable device and errors keep v1's copy, with "Open Settings".
3. Appearance: Light | Dark | Match device, mapped to `useThemePreference` (`light` / `dark` / `system`).
4. Then the version line. "Redesign preview" stays for development and preview builds only.

### Assessment

5. **Overview:**
   - "A FULLER PICTURE OF YOU" / "Coaching assessment";
   - a progress card: "n of 10", an 8 px bar, "You can complete this a section at a time.";
   - section rows (number disc, or ink check when complete; "Completed" / "Not completed"), from v1's completed-section history, never static;
   - "View answer summary".
6. **Section:**
   - "Section n of 10", the title and n0 %, a 5 px bar;
   - "Your answers help {coach first name, or 'your coach'} shape a plan around your life.";
   - every visible question of the real section (v1's conditional visibility and required checks).
   
   Controls by type:
   - textarea: multi-line;
   - text;
   - number: a typed value with −/+ steps and no prefilled default, so nothing is saved that the client didn't enter;
   - radio and select: chips;
   - rating: a 5-column grid.
   
   Footer: "Back" and "Save and continue"; the last section says "Review answers". Errors keep v1's copy.
7. **Leave:** v1's exit guard. With unsaved changes, the design's sheet:
   - "Keep your answers?" / "Save this section as a draft, or discard your latest changes."
   - "Keep answers" saves the section; "Discard changes" drops the edits.
   - Both then leave. The prototype's "nothing happens" is not replicated.
8. **Summary:** "YOUR ANSWERS" / "Assessment summary"; numbered sections ("01") with Edit; "Not answered" for blanks.

### Profile

9. **Groups:**
   - BASIC DETAILS: Full name, Email (read-only, "Can't be changed here"), Phone, Country, Timezone.
   - ASSESSMENT: Goal, Workout days per week, Injuries, Medical conditions, Food allergies.
   - PROGRAM: Start and End, only when set.
10. **Rows:**
    - A row opens an edit sheet: "Edit {field}", one input, Save.
    - Save writes through v1's crash-safe save (recovery journal, assessment sync), and its errors and "Retry" show in the sheet.
    - Country and Timezone use v1's pickers until Phase 6 restyles them.
11. **Coaching assessment row:** "n of 10 sections completed", opening the v2 assessment.
12. **Sign out** (pill, danger) opens the design's sheet:
    - "Sign out?" / "Your saved drafts will stay on this device." / "Sign out" / "Cancel".
    - The copy is accurate: drafts and queued saves wait for the same account (`useSignOutCleanup`).
    - v1's pending-save and recovery dialogs still come first.

## Global Constraints

- Nothing outside `mobile/` and `docs/` changes. `shared/` is untouched.
- No DB change.
- `verify:ui`: no `components/ui` and no hex in `/v2/`.
- The v1 screens and their tests are unchanged.

## Review Focus

- Leaving Profile with a pending recovery entry shows v1's dialogs.
- A conditional question appears only when its parent is "Yes".
- A failed section save keeps the answers and shows v1's copy.
- Permission denied leaves the toggle off with Open Settings.
- The assessment's progress counts only valid completed sections.

---

### Task 1: Settings

**Files:** `src/features/settings/useReminderSettings.ts`, `src/features/settings/v2/{SettingsView,SettingsV2}.tsx`, `app/(app)/settings.tsx`, plus tests.

- [ ] `useReminderSettings()` returns v1's state and the `toggle`, `enable`, `persist`, `refreshScheduled`, `setPicker` and `setDayPicker` handlers. v1 renders from it and its tests pass unchanged.
- [ ] v2 per Rulings 1–4; route switch; gallery `settings`, `settings-permission`.
- [ ] Tests:
  - toggling on without permission opens the sheet, and "Turn on reminders" enables only that reminder;
  - Off/On text;
  - the appearance segment sets the preference.
- [ ] Commit.

### Task 2: Coaching assessment

**Files:** `src/features/assessment/useAssessment.ts`, `src/features/assessment/v2/{AssessmentViews,AssessmentV2}.tsx`, `src/components/questionnaire/QuestionnaireWizard.tsx`, plus tests.

- [ ] `useAssessment({ onGuardChange })` returns the wizard's state and its `load`, `save`, `requestExit`, `setAnswer` and navigation. v1 renders from it, with tests unchanged.
- [ ] Views per Rulings 5–8.
- [ ] Tests:
  - the overview counts completed sections;
  - a conditional question shows after "Yes";
  - a required error;
  - Save and continue advances;
  - the leave sheet;
  - the summary shows "Not answered".
- [ ] Commit.

### Task 3: Profile

**Files:** `src/features/profile/useProfileEditor.ts`, `src/features/profile/v2/{ProfileView,ProfileV2}.tsx`, `app/(app)/profile.tsx`, plus tests.

- [ ] `useProfileEditor()` returns the profile save state machine (load, `set`, `save`, `requestExit`, the route guard, recovery). v1 renders from it, with tests unchanged.
- [ ] v2 per Rulings 9–12, with `?assessment=1` opening `AssessmentV2`; gallery `profile`.
- [ ] Tests:
  - editing the full name saves through the pipeline;
  - a save error stays in the sheet;
  - sign out asks first;
  - the assessment row count.
- [ ] Commit.

### Task 4: Docs and full verification

- [ ] DESIGN.md "Built in Phase 5c"; roadmap Phase 5 row built.
- [ ] Full verify (both typechecks, lint, `verify:ui`, `jest`).
- [ ] Commit `docs: Phase 5c settings, assessment and profile`.
