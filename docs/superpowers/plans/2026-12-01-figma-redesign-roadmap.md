# Figma Redesign Roadmap

**Goal:** the Expo app (`mobile/`) looks and behaves like the owner's Figma Make prototype, natively, before store build 1.

**Design source:**
- The original is `/Users/manojthomas/Documents/DAWNAGE/DawnageAPP`. Never edit it.
- A reference copy sits in [`mobile/design-reference/figma-make/`](../../../mobile/design-reference/figma-make/README.md). It is excluded from tsconfig, ESLint, Jest, Metro and EAS uploads.

**Spec and evidence:**
- [Research report](../../../mobile/docs/research/2026-11-27-backend-architecture/reports/Figma%20design%20replication%20plan.md)
- [Design inventory](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/design_inventory.md): every screen, token, icon path and animation.
- [270 screenshots](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/screens/): light and dark, iPhone 390×844 @2x.
- [Native technology notes](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/native_replication_tech.md)
- [Project strategy notes](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/project_strategy.md)
- [DESIGN.md "Redesign v2" section](../../../mobile/DESIGN.md)

**Decided (researched 2026-11-30):**
- **Where:** in place in `mobile/`.
- **New code:** the new kit goes in `src/design/`, new screens in `src/features/<feature>/v2/`, and a per-route switch chooses `v1` or `v2`.
- **Styling:** plain React Native StyleSheet, translated by hand from the prototype CSS.
  - RN 0.86 `boxShadow` supports inset and multiple shadows; inset needs Android 10.
  - Grid becomes flex rows.
  - Reanimated 4 CSS animations.
- **Not used:** no web views, no NativeWind, and no new app folder.
- **Delete v1** before store build 1.

## Owner decisions (decided 2026-12-01)

| # | Decision | Owner's choice |
|---|---|---|
| 1 | Navigation | Figma tabs (Home, Check In, Training, Nutrition, You) replace DESIGN.md's planned tabs. DESIGN.md updated |
| 2 | Tab bar | Custom floating capsule built to native standards (see "Tab bar spec"). No native tabs and no glass |
| 3 | Check-in answers | 4 words saved in the existing 1–10 columns: Low 2, Steady 5, Good 7, High 9. Older values show the nearest word |
| 4 | Sleep | Hours, as a fifth row in "Your numbers", pre-filled from last night |
| 5 | Extra fields | Keep all. "How did it go?" only after Done or Cardio. Macros under "Add macros". An optional note at the end. Unsettled → `diarrhea` |
| 6 | Logger | The design's set table, keeping the leave dialog, Previous/Next, value checks, rest pause and recovery |
| 7 | Duration, per-set effort chips, session effort, "Best yet" | **Changed from the default:** keep all four and store them in proper database fields for analysis (see "Workout details spec") |
| 8 | Coach card | Plan updates only for now: it shows on `plan_updated`, with "Open plan". No free-written coach messages yet |
| 9 | Text size | The prototype's 12px, honouring the OS text size (`maxFontSizeMultiplier` 1.6) |
| 10 | White on coral | `#DC6444` behind large white text (the coach card, headlines and larger). `#B9472A` behind small white text (buttons, chips). A visible edge on empty inputs |
| 11 | Android minimum | `minSdkVersion` 29 |
| 12 | Gestures | Swipes plus visible buttons. Every sheet closes with a tap outside or a button |
| 13 | Dark shadows, looping motion | Allowed as designed. All looping and decorative motion is off under Reduce Motion (see "Motion spec") |
| 14 | Sheets | Native `@gorhom/bottom-sheet`, 240 ms ease, drag down to close |
| 15 | Check-in | Hub plus a full-screen editor, styled as the design |

## Tab bar spec (decision 2, Phase 2)

**Build:**
- expo-router JS Tabs with a custom `tabBar`, all in one file, so switching back to NativeTabs is a one-file change.
- Keep `AppTabs.web.tsx` working.

**Look:**
- The prototype's capsule, using the `tab` token (`#4f4f4f` light, `#2e2e2e` dark).
- 64 tall, 20 from each side, with the shadow-float token.
- The active tab is a white pill holding a coral icon and its label (12px, weight 600).
- Inactive tabs show only an icon, each a 50×50 target.
- The coral check-in dot shows when a check-in is due.

**Position:** bottom = `max(safeAreaBottom − 8, 16)`.

**Large text:** at an OS font scale of 1.3 or more, every tab shows a label (icon above label). The capsule grows to 76 tall and sits 12 from each side.

**Accessibility:**
- The bar is a `tablist`, and each tab is a `tab` with a selected state.
- Labels: Home, Check In, Training, Nutrition, You. With the dot showing, the Check In label is "Check In, due today".
- Keep the testIDs `tab-home`, `tab-checkin`, `tab-training`, `tab-nutrition` and `tab-you`.

**Visibility:** hidden in the check-in editor, in the workout logger and while the keyboard is open.

**Spacing:** every tab root pads its bottom by bar height + bottom offset + 32. Footers sit above the bar, which fixes the prototype bug where the bar covers Submit, Continue and Start session.

**Motion:** the active pill grows over 200 ms, and a press scales to 0.98. Nothing animates under Reduce Motion.

**Device check:** test on the owner's iPhone with an EAS development build early in Phase 2, before any screen is built on top of it.

## Motion spec (decision 13, Phase 1)

- DESIGN.md is updated. "Dark mode uses no shadows" and "No infinite loops, except the rest timer" are gone. Dark mode uses the dark shadow tokens.
- Motion tokens, added in Phase 1:
  - press 120 ms, rise 200 ms, sheet 240 ms;
  - loops: the breathing glow on the action button, the rest-timer pulse and the loading shimmer.
- Every loop goes through `useMotion()` and shows a still frame under Reduce Motion.

## Workout details spec (decision 7, logic-only slice at the start of Phase 4)

**Goal:** the owner and coaches can analyse training in plain SQL. Examples: session effort per week, average session length, best lift per exercise over time, and how often sets are Hard or Max.

**Per session** (`workout_logs` columns):
- `started_at`, `finished_at`
- `duration_seconds`: running time, excluding paused time.
- `session_effort`: 1–10.
- Summary columns: completed sets, total volume in kg, and the plan day number.

**Per set** (a new table, one row per logged set):
- log id, user id
- exercise name, plus a normalised exercise key. Use the plan's exercise id if plans have stable ids; check this first.
- exercise order, set number
- warm-up or work, tracking type
- `reps`, `weight_kg`, `duration_seconds`
- the old numeric `rpe`, kept for older data
- `effort` (easy | good | hard | max)
- `completed`, `completed_at`, `is_best_yet`

**Analysis views** (`security_invoker = on`):
- a session summary;
- a per-exercise best-over-time view.

Document example queries alongside them.

**Rules:**
- **One source of truth.** The web dashboard (`client/src/components/WorkoutLogDialog.tsx`, where coaches edit logs) and offline replays also write `workout_logs.content`. A trigger on insert, update and delete keeps the set table and the summary columns in step with `content`, whoever writes it.
  - Bump `content` to version 3 with the new fields. The parsers keep reading v1, v2 and the legacy shapes.
  - Backfill existing logs.
  - Confirm this design after reading the code. If a better way to keep every writer consistent turns up, propose it in the PR.
- **Never pre-fill.**
  - The prototype pre-selects 7 on "How hard was today?". Don't: start empty, offer Skip, and store null when skipped.
  - Effort chips are optional and stay null if not tapped.
  - The backfill only fills what can be worked out from `content` (sets, volume, best yet). Everything else stays null.
- **Per-set effort:** the v2 logger records it with the chips (Easy, Good, Hard, Max) shown during rest. Old numeric `rpe` values stay as they are and show as numbers in history.
- **"Best yet":** a completed work set (not a warm-up) that beats every earlier completed work set of the same exercise by that client.
  - Beating means a heavier weight, or the same weight for more reps. For timed exercises, a longer duration.
  - It needs at least one earlier session of that exercise.
  - The phone works it out from the history it has already loaded.
  - The database has the final say: it recomputes the client's affected exercises in date order whenever a log is added, edited or deleted.
- **Duration** comes from timestamps, not a JS counter, so it survives the app being closed and restored.
- **Security:**
  - Clients read their own rows, assigned coaches read their clients' rows, and admins read everything.
  - Nobody writes the set table directly; only the trigger does.
  - Follow migration 15's policy style, and extend `scripts/db-tests/permissions.mjs`.
- **Migration:** `sqlmigrationfiles/<date>_17_workout_details.sql`, with a rollback file in `rollback/`. Apply it **only after the owner approves the PR, and only after confirming the nightly backup ran**.
- **Tests:**
  - `content` v3 round-trip, and parsing of the old shapes.
  - SQL tests for the trigger and for best yet.
  - Replaying the same offline save twice doesn't duplicate sets.
  - RLS.
- **Scope:** the web dashboard is unchanged in this roadmap and keeps reading `content`.

## Prototype bugs to fix, not copy

These are the 15 items in the report section "Fifteen prototype flaws to fix rather than copy". The most important:
- The tab bar covers the Submit, Continue and Start session footers. The tab bar spec fixes this.
- Hidden stacked cards.
- A rest ring with no progress.
- Dead buttons, including Sign out.
- Contradictory mock data.
- The pre-selected effort of 7. The workout details spec fixes this.

Each screen task cites the matching screenshot.

## Phases

| Phase | Scope | Exit check | Detailed plan |
|---|---|---|---|
| 0 | **Updated 2026-12-01 (owner): online-first plus a gym-ready pack.** Still no offline mode and no toggle, but training and the check-in never wait for signal. A small allowlisted pack (one JSON file in the cache folder, at most 256 KB and 14 days old, deleted on sign-out) keeps this week's plan, the meal plan and supplements, "last time" per exercise, profile basics, this week's workout ids and dates, and the last check-in. A workout started offline syncs through the outbox and never overwrites a same-day row: it stays blocked and asks. Other screens show "Connect to see your history" with Retry | Airplane-mode cold start: Training shows today's day, the workout starts, Finish queues it and it syncs on reconnect; the check-in submits offline; the pack stays under 256 KB (large fixture: 78.9 KB) | [phase-0-1](2026-12-01-figma-redesign-phase-0-1.md), [device footprint](../../../mobile/docs/review/2026-12-01-device-footprint/README.md) |
| 1 | Design tokens (palette with both coral tiers, Sora, shadows, type, motion tokens and loops), the `src/design` kit, the v1/v2 switch, the gallery, the `verify:ui` rule, Android 10 minimum, capture and diff tooling | Gallery on a device matches the prototype; `npm run verify` green | [phase-0-1](2026-12-01-figma-redesign-phase-0-1.md) |
| 2 | App shell to the tab bar spec: header with logo, offline banner restyled in v2 | Device check on the owner's iPhone with an EAS dev build; `tab-*` testIDs and labels kept | [phase-2](2026-12-01-figma-redesign-phase-2.md) |
| 3 | Proving screens: Nutrition, You, Training (plan and history), plus "Export my data" in You. **Built 2026-12-02** behind the design switch; the screenshot diff became a device side-by-side with the fixture gallery (`EXPO_PUBLIC_UI_GALLERY=screens`) | Device side-by-side of each gallery screen against the `nutrition-*`, `you-*` and `training-*` captures; export opens the share sheet | [phase-3](2026-12-01-figma-redesign-phase-3.md) |
| 4 | First the workout details logic slice (migration 17, `content` v3, parsers, trigger, views, tests). Then Home, Check-in hub and editor (decisions 3–5, 15) and the Workout logger (6, 7). Extract `useHomeModel` and `useLoggerController` first, with no visual change | `CheckInJourney` and `workoutRecovery` integration suites ported and green; Maestro `home-checkin` and `workout-interruption` pass on a preview build; owner approves migration 17 | [4a workout details](2026-12-02-figma-redesign-phase-4a-workout-details.md) — **built 2026-12-02**: content details as optional version-2 keys (the web can still edit them), migration 17 written and tested locally, [runbook](../../review/2026-12-02-migration-17-runbook.md); **not applied** (owner approval + backup). [4b Home and check-in](2026-12-02-figma-redesign-phase-4b-home-checkin.md) — **built 2026-12-02** behind the design switch (`.maestro/v2/home-checkin.yaml` waits for the owner's Android phone). [4c logger](2026-12-02-figma-redesign-phase-4c-logger.md) — **built 2026-12-02** behind the design switch: session start/finish/duration, per-set and session effort as optional version-2 keys (`.maestro/v2/workout.yaml` waits for the owner's phone). **Phase 4 built**; device runs and migration 17 wait for the owner |
| 5 | Weekly feedback, Measurements, Progress photos (512 px thumbnails, WebP, batched signing with a 1 h TTL, path-keyed cache), Profile/Assessment, Settings. **Built: 5a (weekly feedback, measurements) and 5b (photos) 2026-12-02, 5c (settings, assessment, profile) 2026-12-03** | Diffs within threshold; photo egress check | [phase-5a](2026-12-02-figma-redesign-phase-5a-weekly-measurements.md), [phase-5b](2026-12-02-figma-redesign-phase-5b-photos.md), [phase-5c](2026-12-03-figma-redesign-phase-5c-profile-settings.md) |
| 6 | Auth and setup (first run). **Built 2026-12-03** behind the design switch, with the v2 country and timezone pickers | Reviewer path (sign-up → setup → home) on a device | [phase-6](2026-12-03-figma-redesign-phase-6-auth-setup.md) |
| 7 | Widgets/Live Activity layouts, icon, splash. **Part A built 2026-12-03:** v2 self-contained (checked by `verify:ui`), widget palette and splash in v2 builds. **Part B, after device sign-off:** delete v1: `src/components/ui`, v1 screens and tests, the switch. Move `v2/` up. Remove the superseded v1 rules from DESIGN.md. First preview builds | Every route on v2, owner sign-off on a device, `npm run verify` green, store build 1 cut | [phase-7](2026-12-03-figma-redesign-phase-7-finish.md) |

**Logic extraction:** done just before each screen's rework, so v1 and v2 share one hook from the start. Hooks: `useHomeModel`, `useLoggerController`, `useProfileEditor`, `useSignIn`, `useResetPassword`, `useQuestionnaire`, `useWorkoutHistory`, `useRestPreference`, `useReleasePolicy`.

**Workflow rules:**
- Short branches `design/<slice>` off `main`, merged when CI is green.
- Commits are UI-only or logic-only.
- JS-only iterations ship to the `preview` channel through EAS Update.
- Accessible names and testIDs carry over from v1, so tests port.

**Verification loop:**
1. Render the prototype and the app's Expo web export in headless Chrome, then pixel-diff them (catches layout mistakes).
2. Test an EAS development build on a phone. This is the final judge for shadows, fonts and motion.
3. EAS Workflows Maestro screenshots for repeatable native captures.

## Not in this roadmap (tracked in `docs/ROADMAP.md`)

- Owner console actions.
- The legacy key rotation (by 31 Dec).
- The `workout_logs` unique `(user_id, date)` constraint, after the owner resolves the 18 duplicate days. Replays are already safe, because a save updates the same day's row when one exists.
