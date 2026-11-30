# Figma Redesign Roadmap

**Goal:** the Expo app (`mobile/`) looks and behaves like the owner's Figma Make prototype (`/Users/manojthomas/Documents/DAWNAGE/DawnageAPP`, read-only), natively, before store build 1.

**Spec and evidence:**
- [Research report](../../../mobile/docs/research/2026-11-27-backend-architecture/reports/Figma%20design%20replication%20plan.md)
- [Design inventory](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/design_inventory.md): every screen, token, icon path and animation.
- [270 screenshots](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/screens/): light and dark, iPhone 390×844 @2x.
- [Native technology notes](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/native_replication_tech.md)
- [Project strategy notes](../../../mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma%20design%20replication%20plan/project_strategy.md)

**Decided (researched 2026-11-30):**
- **Where:** in place in `mobile/`.
- **New code:** the new kit goes in `src/design/`, new screens in `src/features/<feature>/v2/`, and a per-route switch chooses `v1` or `v2`.
- **Styling:** plain React Native StyleSheet, translated by hand from the prototype CSS.
  - RN 0.86 `boxShadow` supports inset and multiple shadows; inset needs Android 10.
  - Grid becomes flex rows.
  - Reanimated 4 CSS animations.
- **Not used:** no web views, no NativeWind, and no new app folder.
- **Delete v1** before store build 1.

## Owner decisions (status: PENDING)

Phase 1 uses the defaults for decisions 9, 10 and 11. Phases 2–6 wait for the rest.

| # | Decision | Default | Blocks |
|---|---|---|---|
| 1 | Figma navigation replaces DESIGN.md's planned "Today · Training · Nutrition · Progress · Coach" | Yes; update DESIGN.md | Phase 2 |
| 2 | Custom floating pill tab bar instead of native tabs | Custom bar, hidden on flows | Phase 2 |
| 3 | Check-in words vs stored 1–10 | Keep 1–10 columns. Low=2, Steady=5, Good=7, High=9; old values show the nearest word. Coaches confirm | Phase 4 |
| 4 | Sleep quality vs sleep hours | Ask hours (fifth "Your numbers" row) | Phase 4 |
| 5 | Unasked fields (note, macros, performance, "Unsettled") | Optional note card. Optional number rows if coaches use them. Unsettled → `diarrhea` | Phase 4 |
| 6 | Logger: design set table vs one-set editor | Design table, keeping the leave dialog, Prev/Next, value checks, rest pause and recovery | Phase 4 |
| 7 | Duration, per-set effort, session effort, "Best yet" | Store inside the versioned workout `content` JSON | Phase 4 |
| 8 | Coach card / "Riya's notes" | Show on `plan_updated`, with "Open plan". Per-day notes from plan exercise notes | Phase 4 |
| 9 | 12px text vs the 14pt rule | 12px, honour the OS text size (`maxFontSizeMultiplier` 1.6) | Phase 1 |
| 10 | White on coral 3.53:1 | `#dc6444` decorative. `#B9472A` behind white text. Visible edge on empty inputs | Phase 1 |
| 11 | Inset wells vanish below Android 10 | `minSdkVersion` 29 (Android 10) | Phase 1 |
| 12 | Gesture-only actions; sheets without close | Keep swipes plus visible buttons. Every sheet has a tap-out | Phases 4–5 |
| 13 | Dark-mode shadows; looping motion | Allowed; off under Reduce Motion. Update DESIGN.md | Phase 1 |
| 14 | Sheet motion | Native `@gorhom/bottom-sheet`, 240 ms ease open | Phase 4 |
| 15 | Check-in inside the tab vs hub plus full-screen editor | Keep the hub plus editor split, styled as the design | Phase 4 |

## Prototype bugs to fix, not copy

These are the 15 items in the report section "Fifteen prototype flaws to fix rather than copy". The most important:
- The tab bar covers the Submit, Continue and Start session footers.
- Hidden stacked cards.
- A rest ring with no progress.
- Dead buttons, including Sign out.
- Contradictory mock data.

Each screen task cites the matching screenshot.

## Phases

| Phase | Scope | Exit check | Detailed plan |
|---|---|---|---|
| 0 | Offline read cache (persisted TanStack Query) | Cached plans and history show offline; sign-out clears the cache | [phase-0-1](2026-12-01-figma-redesign-phase-0-1.md) |
| 1 | Design tokens (colours, Sora, shadows, type), the `src/design` kit primitives, the v1/v2 switch, the gallery, the `verify:ui` rule, the capture/diff tooling, Android 10 minimum | Gallery on a device matches the prototype; `npm run verify` green | [phase-0-1](2026-12-01-figma-redesign-phase-0-1.md) |
| 2 | App shell: pill tab bar (`expo-router` JS tabs, custom `tabBar`), header with logo, offline banner. Footers sit above the bar | Tested on an EAS dev build; `tab-*` testIDs and labels kept | Written after decisions 1–2 |
| 3 | Proving screens: Nutrition, You, Training (plan and history), plus "Export my data" in You | Screenshot diff within threshold vs the `nutrition-*`, `you-*` and `training-*` captures | Written after Phase 1 |
| 4 | Core loop: Home, Check-in hub and editor, Workout logger. Extract `useHomeModel` and `useLoggerController` first, with no visual change | `CheckInJourney` and `workoutRecovery` integration suites ported and green; Maestro `home-checkin` and `workout-interruption` pass on a preview build | Written after decisions 3–8, 12, 14, 15 |
| 5 | Weekly feedback, Measurements, Progress photos (512 px thumbnails, WebP, batched signing with a 1 h TTL, path-keyed cache), Profile/Assessment, Settings | Diffs within threshold; photo egress check | Written after Phase 4 |
| 6 | Auth and setup (first run) | Reviewer path (sign-up → setup → home) on a device | Written after Phase 5 |
| 7 | Widgets/Live Activity layouts, icon, splash. Then delete v1: `src/components/ui`, v1 screens and tests, the switch. Move `v2/` up. Update DESIGN.md. First preview builds | Every route on v2, owner sign-off on a device, `npm run verify` green, store build 1 cut | Written at the end |

**Logic extraction:** done just before each screen's rework, not as a separate big step, so v1 and v2 share one hook from the start. Hooks: `useHomeModel`, `useLoggerController`, `useProfileEditor`, `useSignIn`, `useResetPassword`, `useQuestionnaire`, `useWorkoutHistory`, `useRestPreference`, `useReleasePolicy`.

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
