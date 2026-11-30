# Figma Make "DawnageApp" prototype — complete design inventory and replication map for the Expo app

Source prototype: `/Users/manojthomas/Documents/DAWNAGE/DawnageAPP` (React 19 + Vite 8 + Tailwind v4, one 864-line `src/App.tsx`, one 321-line `src/index.css`, 4 PNGs in `public/`). It was read in full, then rendered in headless Chrome. The source folder was not modified. Builds ran on a copy in the scratchpad. Target app: `/Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile` (Expo SDK 57, expo-router).

Source shorthands used in citations:
- **APP** = [App.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/App.tsx) (line numbers given as L…)
- **CSS** = [index.css](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/index.css) (L…)
- **RENDER** = values measured with `getBoundingClientRect`/`getComputedStyle` in Chrome at 390×844 CSS px, safe-area insets = 0. Screenshots are in [screens/](screens/).
- **DESIGN** = the current app's [DESIGN.md](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/DESIGN.md)

Surface legend used throughout:
- **R (raised)** = `background:var(--raised); box-shadow:var(--shadow)`
- **S (sunken / neumorphic well)** = `background:var(--sunken); box-shadow:var(--inset)`
- **hairline** = `border-bottom:1px solid var(--line)`, with the last child at `border:0`
- **pill** = `border-radius:99px` (or `999px`)
- **12m** = 12px, colour `var(--muted)`
- **12bi** = 12px, colour `var(--brand-ink)`

---

## Q1 — Every screen and state: layout, components, copy, interactions, mock data, CSS

### Takeaway
The prototype has 16 screen functions with about 60 distinct visual states, all driven by local `useState`. The UI is a neumorphic, monochrome, Sora-set interface: grey canvas, white raised cards, inset "well" controls, black primary pills and a single coral accent (#dc6444). A floating dark pill tab bar sits at the bottom. Nearly every label is 12px. Several layout defects mean the prototype cannot be copied blindly. For example, the tab bar covers three sticky footers, and the check-in "stack" cards are invisible. There is no backend: every number is mock data.

### Cited Findings

#### 1.0 App shell, global chrome and navigation state machine
- **Root state** — APP L829–864.
  - `theme` ('light' default), `entry` ('auth' → 'setup' → 'app').
  - `active` tab: 'home' | 'checkin' | 'training' | 'nutrition' | 'you'.
  - `checkInDone`, `checkInDraft` (lifted, so they survive tab switches), `workoutOpen`, `workoutDraft` (boolean).
  - `assessmentOpen`, `previewState` ('normal' | 'loading' | 'offline' | 'attention' | 'error' | 'empty').
  - `isOnline` comes from `navigator.onLine` plus the online/offline events.
- **Render tree.**
  - Auth: `AuthScreen` only.
  - Setup: `SetupFlow` only.
  - Workout open: `WorkoutLogger` full screen, with no header and no tab bar.
  - Assessment open: `Assessment` full screen.
  - Otherwise: `Header` + offline banner + the active tab's screen + `nav.tabbar` (APP L845–861).
  - All "You" sub-screens (feedback, measurements, photos, profile, settings) render **inside** the tabbed layout, so the logo header and tab bar stay visible (APP L808–820).
- **There is no UI to change `previewState`.**
  - Only `setPreviewState('normal')` is ever called (APP L850, L852). The loading/empty/error states exist in code but cannot be reached in the prototype.
  - `'attention'` is declared (APP L181) but never rendered. Orphan `.attention-strip` CSS exists (CSS L317).
- **`.app`** (CSS L25–26, L321):
  - `min-height:100vh; display:flex; justify-content:center; background:#d2d2d2` (dark `#080808`), `transition:background .25s`.
  - Below 500px the background becomes `var(--canvas)`.
  - The theme class is set on `.app` (`app light` / `app dark`), and `.dark` redefines the custom properties (CSS L18–23).
- **`.phone-shell`** (CSS L27, L202–206, L321):
  - Base: `width:390px; height:844px; background:var(--canvas); color:var(--ink); position:relative; overflow:hidden; isolation:isolate; box-shadow:0 30px 80px rgba(0,0,0,.18); transition:background .25s,color .25s`.
  - ≥600px: a device frame (`margin:28px 0; border-radius:46px; border:7px solid rgba(255,255,255,.7)`).
  - ≤499px: full-bleed `width:100%; height:100dvh`, no shadow, border or radius. This is the state captured at 390px.
- **Header `.topbar`** (APP L68–73; CSS L30–31, L320):
  - `position:absolute; inset:0 0 auto; z-index:5; height:72px; padding:calc(16px + env(safe-area-inset-top)) 20px 8px; background:var(--canvas)`. Flex, space-between, align centre. `pointer-events:none`, but children are `auto`.
  - `::after`: a 24px band below it, `linear-gradient(var(--canvas),transparent)` with `filter:blur(4px)`. This is a soft fade where content scrolls under the header.
  - Contents: the `BrandLogo` `<img class="brand-logo">` only, `height:20px; width:auto` (RENDER: x20 y30, 145×20).
  - `dawnage-logo-black.png` is used in light mode and `-white.png` in dark (APP L64–66).
  - `Header` accepts a `title` prop for `h1.page-title`, but it is never passed, and `.page-title` has no CSS.
- **Offline banner `.offline-global`** (APP L849; CSS L320):
  - Shown when `!isOnline`.
  - `position:absolute; z-index:12; top:calc(72px + env(safe-area-inset-top)); left:20px; right:20px; min-height:36px`. Pill, `background:var(--ink); color:var(--canvas)`, 12px, gap 7, padding 6 13. Clock icon 15.
  - Copy: "You’re offline. Saving on this device."
  - `.phone-shell.is-offline` pushes `.tab-page`, `.home-content` and `.checkin-flow` to `padding-top:calc(132px + env(safe-area-inset-top))`.
  - See screens `home-offline-*`, `checkin-offline-*`.
- **Tab bar `nav.tabbar`** (APP L44–50, L855–860; CSS L107–111, L206, L320):
  - Container: floating, `position:absolute; z-index:10; left:20px; right:20px; bottom:calc(12px + env(safe-area-inset-bottom)); height:64px`. Pill, `background:var(--tab)` (#4f4f4f light / #2e2e2e dark), `box-shadow:0 14px 34px rgba(0,0,0,.22)`. Flex, `justify-content:space-around`, padding 7. RENDER: x20 y768 350×64.
  - Buttons: `height:50px; min-width:49px; padding:0 13px; gap:7px`, pill, `color:#fff`, transparent, `transition:all .2s`. Press `transform:scale(.98)`.
  - Active button: `background:#fff; color:#0a0a0a; min-width:104px; box-shadow:0 3px 10px rgba(0,0,0,.18)`. The icon turns `var(--brand)`. The label `<span>` (12px/600) renders **only for the active tab**, so the active pill expands (RENDER: active 104×50, inactive 49×50).
  - Tabs: Home (`home` icon), "Check in" (`check`), Training (`training`), Nutrition (`food`), You (`user`).
  - Badge: a 6×6 `var(--brand)` dot at `right:-4px; top:-3px` on the Check in icon whenever that tab is not active. It is unconditional, so it shows even after the check-in is submitted.
  - At ≤389px: insets 14, padding 0 10, active min-width 94.
- **Bottom-sheet system** (CSS L229–232, L268):
  - `.sheet-layer`: `position:absolute; inset:0; z-index:30; background:rgba(0,0,0,.32)` (dark `.6`), flex `align-items:flex-end`. Tapping the scrim closes the sheet. The sheet `section` stops propagation.
  - Sheets: `width:100%; border-radius:32px 32px 0 0; background:var(--raised); padding:12px 20px 28–32px; animation:sheet-up .24s ease both`. Some sheets add `box-shadow:0 14px 34px rgba(0,0,0,.22)`.
  - `.grabber`: 42×5, pill, `background:var(--line); margin:0 auto 24px`.
  - There is no close (X) button on any sheet and no exit animation. The scrim does not fade.
- **Shared micro-components** (APP L52–62, L626–628):
  - `Card` = `<section class="card">`: `border:0; border-radius:26px`, R.
  - `SectionTitle`:
    - `.section-title`: flex, space-between, `margin:31px 2px 13px`.
    - `h2`: 21px/28px, weight 500, letter-spacing −.3px.
    - Optional link button: 12px/600 brand-ink, padding 10 0. Every link in the prototype is a no-op.
  - `Status` pill: `.status` (inline-flex, gap 5, R, padding 7 10, pill, 12px, `color:#1b6b40`, dark `#4cc27f`, nowrap). Check icon 13, "Synced". `.local` variant: muted, clock icon, "Saved on this device".
  - `SubpageHeading`:
    - `.history-heading`: flex, gap 12, align centre, margin-bottom 22.
    - Back button: 44×44 circle, R, containing the `arrow` icon 19 rotated 180° (it is a chevron).
    - Text: `small` 12m with letter-spacing .7px (kicker), then `h1` 25px weight 500, letter-spacing −.5px, margin 3 0 0.
- **Common page paddings:**
  - `.content`: `height:100%; overflow-y:auto; padding:0 20px calc(156px + env(safe-area-inset-bottom))`, hidden scrollbar.
  - Top padding by screen: `.home-content` 72; `.tab-page` 91; `.profile-page`, `.profile-subpage`, `.checkin-history`, `.training-detail` and `.feedback-review` 88; `.checkin-summary` and `.resume-view` 91; `.checkin-flow` calc(94px+top); `.feedback-flow` calc(92px+top); `.feedback-sent` 132 (CSS L39, L113, L124, L169, L193–196, L259, L263, L320).

#### 1.1 AuthScreen — 6 modes plus the country sheet (APP L75–148; CSS L299–306)
**Layout.**
- Container: `.entry-screen`, `position:absolute; inset:0; z-index:30; background:var(--canvas); overflow-y:auto; padding:20px 20px 48px` (≤499px: top calc(20px+top), bottom calc(48px+bottom)).
- `.entry-brand`: 48px tall, logo left-aligned (RENDER: y20).
- `.auth-copy` (`margin-top:45px`) contains three pieces:
  - `.eyebrow`: 12px/700, letter-spacing .8px, brand-ink, `display:block; margin-bottom:10px`.
  - `h1`: 37px/42px, weight 500, letter-spacing −.9px, margin 0 0 11px (RENDER: y141).
  - `p`: 12px/19px, muted, `max-width:320px`.

**Copy per mode** (APP L110–117):

| mode | eyebrow | headline | line |
|---|---|---|---|
| signin | DAWNAGE DAILY | Welcome back. | Check in, train, and stay connected to your coach. |
| create | YOUR DAWNAGE ACCOUNT | Start with clarity. | Create your private account. You decide when your program begins. |
| verify | ONE LAST STEP | Verify your email | Your private Dawnage account is almost ready. |
| forgot | ACCOUNT RECOVERY | Reset your password. | We’ll send a private reset link to your email. |
| forgotSent | CHECK YOUR INBOX | Reset link sent. | Use the link in your email to choose a new password. |
| update | ACCOUNT RECOVERY | Choose a new password. | Use something secure that you can remember. |

**Form** (`.auth-form`, margin-top 28).
- Field (`label.auth-field`, mb14): `span` 12m (margin 0 0 7 4), then `.auth-input`, then an optional hint, then an optional error.
  - `.auth-input`: h54, radius 20, S, padding 0 15. The input is 13px ink on transparent. Placeholder colour is `color-mix(in srgb,var(--muted),transparent 30%)`, i.e. muted at 70% alpha.
  - Hint `small`: 12m, margin 6 4 0.
  - Error `small.field-error`: 12px `#b3261e` (dark `#ff7a6e`).
- Fields by mode:
  - signin: Email ("name@example.com" placeholder), Password.
  - create: Full name ("Your full name"), Email, Phone number, Password (hint "At least 6 characters"), Confirm password.
  - forgot: Email.
  - update: New password, Confirm password.
- Password visibility: a trailing 44×44 transparent muted button with the `eye`/`eyeOff` icon at 19px, `margin-right:-10px`. One toggle controls both password fields.
- Phone row `.phone-input` (padding-left 6):
  - Country button: h42, pill, R, padding 0 11, 12px, gap 4, `margin-right:9px`. Shows "+91" plus the `arrow` icon at 14 rotated 90° (a down chevron).
  - Input: `inputMode="tel"`, placeholder "98765 43210".
- "Forgot password?" (signin only): `.forgot-link`, 12px/600 brand-ink, right-aligned, `margin:-8px 0 4px auto`, min-h44.
- Submit `.primary.auth-submit`: h54, margin-top 3. Label: "Sign in" / "Create my account" / "Send reset link" / "Update password".
- Footer links `.auth-link`: 12m centred, min-h44, mt8, with a `strong` in brand-ink.
  - "New to Dawnage? **Create an account**"
  - "Already have an account? **Sign in**"
  - "Back to sign in"
- Success notice `.auth-notice`: min-h44, centred, gap 7, `#1b6b40` (dark `#4cc27f`), 12px, check icon 15.

**Validation** (APP L97–106).
- Email must contain "@" and ".". Error: "Enter a valid email address."
- Password ≥6 characters. Error: "Password must be at least 6 characters."
- create/update: the confirm field must match. Error: "Passwords do not match."
- Errors clear per field as the user types. Pressing Enter moves focus to the next input (refs).
- Outcomes:
  - signin valid → app (Home).
  - create valid → verify.
  - forgot valid → forgotSent.
  - update valid → signin with the notice "Your password has been updated."

**Verify** (`.verify-content`, mt26).
- `p` 12/18 muted (mb17): "We sent a verification link to **{email}**".
- Card `.next-steps` (padding 19, mb15):
  - `small` "WHAT HAPPENS NEXT" (12bi, letter-spacing .6).
  - 3 rows (min-h53, hairline, gap 11), each a 27px sunken number disc (12px) plus text:
    1. "Open the email from Dawnage"
    2. "Tap the private verification link"
    3. "Return here to finish setup"
- Buttons:
  - `.secondary` h50 "Resend verification email" → notice "A new verification email is on its way."
  - `.auth-text-button` (12/600 brand-ink) "Use a different email" → create.
  - `.primary.demo-verify` (mt5) "I’ve verified" → SetupFlow. This is a demo shortcut.
  - `.auth-link` "Back to sign in".

**forgotSent** (`.forgot-confirm`, centred, mt68).
- `.mail-disc`: 72px ink circle with a check icon (28), mb22.
- `p` 12/20 muted, max-w280, mb27: "Reset instructions are on their way to **{email}**."
- Primary "Open reset link" → update, then "Back to sign in".

**Country sheet** (`.country-sheet`).
- `max-height:650px`, radius 32 top, R + sheet shadow, padding 12 20 25.
- `h2` 22/500, mb15: "Country code".
- Search: `label` h50, radius 18, S, gap 9, padding 0 14. Search icon 18; input 12px, placeholder "Search country", autofocus. It filters by name + code.
- List (mt10): rows min-h52, hairline, grid `1fr auto 24px`, 12px. Name, then `strong` code (mr12), then a check icon 17 on the selected row.
- Data: India +91, United Kingdom +44, United States +1, Australia +61, Singapore +65, United Arab Emirates +971.

**Screens:** auth-signin, auth-signin-password-visible, auth-signin-errors, auth-create, auth-country-sheet, auth-create-mismatch, auth-verify, auth-verify-resent, auth-forgot, auth-forgot-sent, auth-update, auth-signin-updated.

#### 1.2 SetupFlow — 3 steps (APP L150–179; CSS L307–311)
**Container and shared parts.**
- `.setup-screen` uses the same recipe as `.entry-screen`, with `padding-bottom:130px`.
- Logo, then `.setup-progress` (margin 25 0 30):
  - Row: "SETUP" (12m, letter-spacing .5) and `b` "Step n of 3" (ink).
  - 5px S track, mt9, with an ink fill at `width:step/3`, `transition:width .25s`.
- `.setup-body`:
  - `h1` 32/38, weight 500, letter-spacing −.8, mb10.
  - `p` 12/18 muted, mb23, max-w330.
- Footer `.setup-footer`:
  - Absolute, z4, bottom 0, min-h105, canvas background, `box-shadow:0 -16px 28px color-mix(in srgb,var(--canvas),transparent 8%)`.
  - Grid `72px 1fr`, gap 9, padding 13 20 24.
  - "Back": transparent, muted 12px, h52, `:disabled` opacity .35.
  - Primary: `:disabled` opacity .45.
  - Hint (step 1 with no goal): `small`, column 2, centred, 12m, margin-top −5: "Choose a focus to continue."

**Step 1.** "Make this your beginning." / "Choose a focus. Your coach will help shape the plan."
- `.goal-options` (grid, gap 10).
- Each option button: min-h91, radius 24, S, grid `46px 1fr 30px`, gap 12, padding 14.
  - `.goal-icon`: 44 circle, R, icon 22.
  - `strong` 13px title, then `small` 12/14 muted copy (mt4).
- Selected state: R, the icon disc inverts to ink/canvas, and `.goal-check` appears (28 ink circle, check 17).
- Options:
  - flame "Fat loss" — "Build habits that support sustainable change."
  - training "Build muscle" — "Get stronger with purposeful training."
  - chart "Performance" — "Train for what you want to do better."
  - calendar "Consistency" — "Find a routine that fits your life."

**Step 2.** "A little each day.↵A clearer way forward." / "Two simple habits, with your coach alongside you." (The copy says two but lists three.)
- `.setup-explain`: R, radius 26, padding 5 18.
- 3 rows: min-h102, hairline, gap 13, padding 18 0. Each row has a 34px S disc with brand-ink 12/700 numbers "01/02/03", then `strong` 12 and `small` 12/15 muted.
  1. "Check in with your day" — "Share how you felt, slept, trained and ate. Your first submitted check-in starts Day 1."
  2. "Log as you train" — "Record every set as you go, with a rest timer."
  3. "Connect with your coach" — "Your coach sees your check-ins and shapes your plan."
- Footnote (centred 12m, margin 20 0): "No perfect days required. Just a clearer picture of you."

**Step 3.** "Your Day 1.↵When you’re ready." / "Your first submitted check-in starts your program. You choose when to begin."
- `.start-choices` (gap 11): option cards, min-h142, radius 25, S, grid `1fr 30px`, padding 19. `strong` 14 + `small` 12/15 muted (mt7). Selected = R + check.
  - "Start with a check-in" — "Begin on your own today. Day 1 starts when you submit, even if your coach hasn’t connected yet."
  - "Wait for my coach" — "Explore your Home and learn how check-ins work. Your program stays unstarted until your first submission."
- `.timezone-row`: min-h68, radius 20, R, padding 13 16, mt12. Contents: "Your timezone" (12m), `strong` "Asia/Kolkata", `b` "Change" (12bi). Tapping toggles to Europe/London.
- CTA: "Start my first check-in" → app on the Check in tab, or "Go to my Home" → app on Home.

**Screens:** setup-step1, setup-step1-selected, setup-step2, setup-step3, setup-step3-wait.

#### 1.3 Home (APP L183–250; CSS L39–105) — geometry from RENDER
Layout runs top to bottom (y in CSS px at 390 wide).
1. **`.date-profile`** (y72, h44).
   - "Friday, 14 June": 12m.
   - Avatar button: 40 circle, ink background, canvas text 12/700, "AS". Taps → You tab.
2. **`.greeting`** (padding 20 0 28, centred).
   - `h1` 38/41, weight 500, letter-spacing −1.2: "Good morning,↵Asha" (y136, h82).
   - `.day-pill`: inline-flex, min-h28, padding 0 13, pill, R, muted 12px, "Day 12" (68×28).
3. **`.goal-card`** (y287, 350×151): S card, padding 22 20 20.
   - Left: `button.goal-entry` with
     - `h2` 18/24, **weight 400** (heading weights are reset by Tailwind preflight), letter-spacing −.3: "You're 3 of 4 sessions↵into this week".
     - `small` 12/600 brand-ink, mb18: "Check in for today".
     - Both tap → Check in.
   - Right: `.icon-button.orange` (44 circle, `background:var(--brand)`, white `bolt` icon, `box-shadow:0 6px 16px rgba(220,100,68,.27)`) → Check in.
   - `.progress-row` (gap 13):
     - Track: h17, pill, `box-shadow:var(--inset)`, `background:color-mix(in srgb,var(--sunken),#000 2%)`, padding 3.
     - Fill: a `span` at width 75%, R-coloured (`var(--raised)`), pill, `box-shadow:0 2px 4px rgba(0,0,0,.1)`.
     - Then `strong` 14px "3" + `span` muted 400 "/4".
4. **`.quick-actions`** (y460): grid of 4 columns, gap 9, margin 22 0 32.
   - Each tile: 81×105, **radius 999 (vertical stadium)**, S, column, padding 9 4, gap 8.
   - A 48 R disc holds a 22 icon, with a 12/14 label below.
   - Tiles: Check in → checkin; Workout → training; Meals → nutrition; Weigh-in (`scale` icon) → you.
5. **`.coach-note`** (y597, 350×248, min-h248): `background:var(--brand)`, white text, centred, padding 32 22 20, `overflow:visible`.
   - `.coach-avatar`: 50 circle, `#191919`, `border:6px solid var(--canvas)`, positioned `top:-25px` and horizontally centred, "R" 17/700, z2.
   - `.rings`: a 100px circle, `1px solid rgba(255,255,255,.25)`, `right:-26px; top:-28px`. Two inner rings (`inset:10px` and `21px`, `rgba(255,255,255,.2)`) extend outside the card.
   - `.coach-pill`: white background, `#0a0a0a` text, min-h29, "Riya, your coach".
   - `p` 18/25, weight 700, letter-spacing −.25, margin 20 0 22: "Your lower-body plan is ready. Keep the first session controlled and leave a little in reserve."
   - `.coach-buttons`: 2 columns, gap 10, h44, pill, 13/600.
     - "Not now" (no-op): white text, `1px solid rgba(255,255,255,.7)`, `rgba(255,255,255,.08)` fill.
     - "Open plan": white background, black text → Training.
6. **SectionTitle "Your training"** with link "Your plan" (no-op).
   - `.session-card` (padding 20; 350×180):
     - Eyebrow "NEXT SESSION".
     - `h3` 19px (weight 400): "Day 3 — Lower".
     - `p` 12m, mb16: "6 exercises · about 50 min".
     - `.primary.small` h44 "Start session" → WorkoutLogger.
7. **SectionTitle "This week"** with link "History" (no-op).
   - `.week-strip` (y1189): grid of 7, gap 5, S, radius 24, padding 7, h93.
   - Cells: radius 19, column, padding 9 0 5, gap 5. Day `small` 12m, date `strong` 12/500, then a state marker:
     - done: 18 ink circle with a 12 check in canvas colour.
     - miss: 16 circle with a 1.5px line-colour border.
     - today: the cell becomes R (44×79), with an 18 brand circle holding a white plus.
     - future: empty.
   - Data: Mon 10 done, Tue 11 done, Wed 12 done, Thu 13 miss, Fri 14 today, Sat 15 future, Sun 16 future.
8. **`.metric-grid`** (2 columns, gap 12, mt12). Cards: min-h138, padding 17.
   - Steps card:
     - "Steps" (12m), `strong` 23px/500, letter-spacing −.5, mt7: "7,420".
     - `.mini-ring`: 45×45, `border:6px solid var(--line)` with the top and right borders ink, `transform:rotate(-25deg)`, at right 17 / bottom 16. `b` "74%" 12px, counter-rotated.
   - Weight card:
     - "Morning weight", "72.4" + `small` "kg" (12m, weight 400).
     - `.bars`: h39, flex-end, gap 6, at bottom 16 / left 18. Seven 5px bars, radius 5, heights [12,20,17,25,22,31,27]px.
     - Bar colours: `var(--line)`; the 4th and 6th are ink; the last is brand.
9. **`.weekly-card`** (h154, mt12, S, overflow hidden, content justified to the end, padding 15).
   - `.arcs`: a 180 circle with a `17px solid var(--ink)` border, right and bottom borders transparent, `left:-80px; top:-13px; rotate(35deg)`.
   - Inner `i`: inset 14, `13px solid var(--brand)` border, right and bottom transparent.
   - `.weekly-legend` (R, radius 20, padding 15, w220, z1):
     - "This week" (12m).
     - Two rows, 12px, mt10, gap 6. Each has a 7px dot (ink / brand) and a value right-aligned via `b` `margin-left:auto`.
     - "Training **3/4** sessions" and "Check-ins **5/7** days".
10. **`button.assessment`** (min-h74, mt12, padding 13, radius 22, R, gap 12).
    - `.list-icon`: 40 S circle with a clipboard icon.
    - `small` 12 ink (mb4) "A fuller picture of you", then `strong` 12 muted 400 "Assessment · 4 of 10 sections", then a chevron 22.
    - Taps → Assessment.

**Preview states** (only reachable by patching the copy; see Q3).
- *loading* (APP L188; CSS L317):
  - `.state-heading-skeleton`: 62%×43, radius 14, margin 15 0 27.
  - `.hero-skeleton`: h170, radius 27.
  - `.skeleton-actions`: 4 columns, gap 9, margin 20 0, tiles h100 pill.
  - `.card-skeleton`: h145, radius 26, mb13. `.short`: h76.
  - All are S, with a shimmer `::after`: `linear-gradient(90deg,transparent,raised@75%,transparent)`, `skeleton-shine 1.3s ease infinite`.
- *empty*:
  - date row (avatar "A").
  - `.shared-empty`: padding 165 24 0, centred. List-icon 58 (`home`), `h1` 26/500 "Your day starts here.", `p` 12/17 muted "Your check-ins, training and coaching updates will appear as your program gets underway."
- *error*:
  - Card `.shared-error`: padding 25, centred, mt100. List-icon 54 (`training`).
  - `h1` 23/500 "Your plan couldn’t load.", `p` "Your daily record is still available." (mb21).
  - Primary "Open daily record" → Check in. `.retry-state` "Try again" (12/600 brand-ink) clears the preview.

**Screens:** home(+full), home-scrolled, home-loading, home-empty, home-error, home-offline.

#### 1.4 Daily check-in flow (APP L252–368; CSS L124–188, L212–262, L320)
**Data model** (APP L258–271).
- 7 choice questions, each with: kind, id, group, kicker, question, hint, choices, and optional low/high labels.

| id | group | kicker | question | hint | choices | low / high |
|---|---|---|---|---|---|---|
| energy | Readiness | How you feel | How is your energy? | Go with your first instinct. | Low, Steady, Good, High | Running low / Full of energy |
| sleep | Recovery | Last night | How did you sleep? | Quality matters more than the exact hours. | Poorly, Restless, Okay, Restful | Poor sleep / Deeply rested |
| stress | Readiness | Right now | Where is your stress? | There is no right answer here. | Low, Manageable, Elevated, High | At ease / Under pressure |
| hunger | Recovery | Today | How is your hunger? | Think about the day as a whole. | Low, Normal, Hungry, Very hungry | Not hungry / Very hungry |
| digestion | Recovery | Recovery | How is your digestion? | Choose the closest match. | Normal, Bloated, Constipated, Unsettled | — |
| training | Training & nutrition | Movement | Did you train today? | Rest days are part of the plan. | Done, Cardio, Rest day, Not today | — |
| nutrition | Training & nutrition | Nutrition | How closely did you follow your plan? | An honest answer helps Riya coach you. | Not today, Somewhat, Mostly, On plan | Off plan / On plan |

- 4 metric questions:

| metric | last | unit | increment |
|---|---|---|---|
| Morning weight | 72.6 | kg | .1 (1 decimal) |
| Steps | 7420 | steps | 500 |
| Water | 2.4 | L | .1 (1 decimal) |
| Calories | 2080 | kcal | 50 |

- 1 note question ("Anything to tell your coach?"). It is **never shown in the flow**. It appears only in the history record.

**Question step (steps 0–6).**
- `.ritual-top.simplified`:
  - Date "Friday, 14 June" (12m, centred).
  - Encouragement `p` (12m, centred, h18, margin 10 0 12). It cycles by `step%3`: "A quick honest check-in is enough." / "Notice what is true today." / "Consistency builds a clearer picture." On review it reads "Take one last look."
  - `.ritual-meta` is right-aligned. `b` 12/700 ink "n of 8".
  - `.ritual-progress`: h5, S, pill, mt8, ink fill at `(step+1)/8`, `transition:width .3s ease`.
- `.question-stage` (mt8, `animation:question-in .28s ease both`, re-keyed per question so it replays).
  - Two `.stack-card`s:
    - `.stack-back-one`: top 10, left/right 12, opacity .68.
    - `.stack-back-two`: top 20, left/right 22, opacity .42.
    - Both are R, radius 26, height 90%.
  - The `.ritual-card` sits above them (`min-height:430px; padding:28px 22px 22px; z-index:2; transition:transform .22s ease; overflow:hidden`; RENDER: y191, 350×430).
  - The stack cards are 387px tall and start 10/20px lower, so they end above the card's bottom edge. **They are completely hidden** (confirmed in screenshots).
- Card contents:
  - `.question-kicker`: 12/700, letter-spacing .8, uppercase, brand-ink.
  - `h1`: 28/34, weight 500, letter-spacing −.6, margin 12 0 8, max-w280.
  - `p`: 12m, mb27.
  - `.choice-grid`: 2 columns, gap 10. Tiles are 148×106 (`.compact` = 100 tall, used for digestion and training), radius 22, S, padding 15. Column layout, content at flex-end, left-aligned.
    - Label `span` 14/600.
    - Optional `small` 12m (mt5): the low hint on the first tile, the high hint on the last.
  - Selected tile: ink background, canvas text, `box-shadow:var(--shadow)`, check icon 17 at top 13 / right 13. The small text becomes `color-mix(canvas, transparent 25%)`.
  - Tiles press to `scale(.98)`, `transition:transform .16s, background .16s, color .16s`.
- **Choose interaction** (APP L332–335):
  - Tapping saves the answer (and the draft) and sets `confirming`.
  - `.question-stage.confirming .ritual-card` gets `transform:scale(.98) translateY(-3px)`.
  - The card's `::after` (a 54px ink disc at top 18 / right 18, from `opacity:0; scale(.7)` to `1/scale(1)`, `transition:all .2s`) fades in. It is an empty dark disc with no glyph.
  - After **400ms** the flow auto-advances to the next step.
- "Back" link (`.back-link`, 12m, padding 14 20, margin 14 auto 0) appears on steps >0.
- Swiping right more than 70px also goes back.

**Numbers step (step 7)** — card `.numbers-card`.
- Kicker "YOUR NUMBERS", `h1` "Your numbers", `p` "Review today’s numbers. Tap any row to adjust it."
- `.numbers-list`: S, radius 21, padding 4 14.
  - 4 rows: min-h68, hairline, grid `1fr auto 18px`, gap 8.
  - Each: `strong` 13 label (Weight/Steps/Water/Calories) and `small` 12m "Last time · 72.6 kg".
  - `b` 12: the current answer, or the last value as a placeholder. Then a chevron 17.
  - Tapping opens the stepper sheet.
- `.same-all` (12/600 brand-ink, clock 17): "All same as last time". It fills all four with the last values and jumps to review.
- Primary "Continue" → review.
- Quirk: a row not opened stays "Not answered" in review, although the list displays the last value.

**Metric stepper sheet** (`.stepper-sheet`, centred, padding 12 20 32).
- Kicker = question name (uppercase), e.g. "MORNING WEIGHT".
- `p` 12m (margin 8 0 22): "Last time **72.6 kg**".
- `.large-stepper`: grid `64px 1fr 64px`, gap 12.
  - −/+ are 64 circles, S, with 28px minus/plus icons, `touch-action:none`.
  - **Press-and-hold repeats every 130ms** (pointerdown → setInterval; stops on pointerup/leave/cancel).
  - Value well: h126, radius 24, S. `strong` 42px/500, letter-spacing −1, then the unit `span` 12m.
- `.type-it` (12/600 brand-ink, margin 9 0): "Type it" ↔ "Use stepper". Typing mode shows `.type-metric` (h126, radius 24, S, padding 0 25) with a numeric input at 42/500, centred, plus the unit.
- Primary "Use this value". The value is formatted with `toLocaleString('en-US')` to the question's decimals.

**Review (step 8).**
- `.review-stage` (`question-in` animation).
- `.review-intro` (centred, margin 2 0 20):
  - `.review-check`: 48 ink circle with a check (23).
  - `h1` 28/500, letter-spacing −.6: "That’s today."
  - `p` 12m: "A quick, honest picture for you and Riya."
- Four groups. Each has a `small` 12m uppercase label (letter-spacing .7, margin 0 0 7 5).
  - READINESS: energy, stress.
  - RECOVERY: sleep, hunger, digestion.
  - TRAINING & NUTRITION: training, nutrition.
  - YOUR NUMBERS: weight, steps, water, calories.
- Answer chips wrap with gap 7. Each chip: min-h44, pill, R, padding 6 13, gap 6. `span` 12m label + `strong` 12 value (or "Not answered"). Tapping jumps to that step.
- `.submit-footer`:
  - `position:absolute; z-index:9; bottom:0; padding:13px 20px calc(24px+bottom)`, canvas background, `box-shadow:0 -14px 28px canvas@98%`.
  - Primary "Submit check-in".
  - `p` 12m with a check or clock icon 13: "Synced" / "Saved on this device".
  - **The tab bar (z10) covers the lower half of the Submit button.** The CSS L320 override replaced the original 88px bottom padding. See `checkin-review-light.png`.

**Submitted / summary** (`.checkin-summary`, centred, padding-top 91, bottom calc(190px+bottom)).
- `.summary-history-link`: absolute, top 80 / right 20, "History" (12/600 brand-ink).
- `.completion-mark`: 68 ink circle with a check (32), margin 10 auto 13.
  - `.arrive` (right after submit): `complete-pop .45s` plus a halo `box-shadow:0 0 0 10px brand@17%, 0 0 0 22px brand@8%`.
  - `.draw` has no CSS. A "draw the check" animation was intended but is missing.
- `.day-pill` "Day 12".
- `h1` 27/34, weight 500, letter-spacing −.6: "Day 12 recorded" (just finished) or "Today is recorded." (revisit).
- `p` 12/17 muted, max-w290: "A clear picture of today, saved." / "Your check-in is ready for Riya."
- `Status` (mb18).
- Card `.week-reward` (padding 18, mt18):
  - 7 columns, gap 6. Each: day letter 12m above a 28 S circle (12m).
  - The first 5 are filled (ink with a check 11); the 5th (Friday) is brand with white. Future days show dates "15", "16".
  - `strong` 21/500, letter-spacing −.3: "5 " + `span` 12m "of 7 days this week". `small` 12m "A weekly count, held gently."
- Card `.insight-card` (padding 15, gap 12, mt12):
  - List-icon `chart` 19.
  - `small` 12bi letter-spacing .5 "COMPARED WITH LAST WEEK", `strong` 12 "Sleep 7.4 h, up 0.6 h", `span` 12m "Your recovery is moving in a steady direction."
- `.finish-actions` (gap 9, mt17): primary "Back to Home", secondary "Start today’s session" (→ Training tab).
- `.edit-record` (12/600 brand-ink): "Edit today’s check-in" → back to step 0 with the answers kept.

**Resume** (shown when the tab remounts with a draft; `.resume-view`, centred, pt91).
- Day pill.
- `p` 12m "Friday, 14 June" (margin 20 0 7).
- `h1` 34/39, weight 500, letter-spacing −.8: "Continue where↵you left off."
- `p` 12m (margin 9 0 24): "Your answers are saved on this device."
- `.resume-card` (padding 24, left-aligned):
  - 50 ink circle with a check (24), mb23.
  - `small` 12bi letter-spacing .7 "DAILY CHECK-IN".
  - `h2` 20 (weight 400) "3 of 8 answered".
  - `p` 12m "Your next answer is ready when you are."
  - 8px S progress bar (margin 20 0) with an ink fill.
  - Primary "Continue check-in".
- `.start-over` (12m): "Start again" clears the draft.

**Screens:** checkin-q1-energy, checkin-q1-confirming, checkin-q2-sleep, checkin-resume, checkin-q4-hunger, checkin-q5-digestion, checkin-q6-training, checkin-q7-nutrition, checkin-numbers(+full), checkin-metric-sheet, checkin-metric-typing, checkin-review(+full), checkin-review-offline, checkin-done(+full), checkin-recorded(+full), checkin-offline.

#### 1.5 Check-in history (APP L283–306; CSS L263–267)
**List view.**
- Heading: "YOUR RECORDS" / "Check-in history".
- `.calendar-card` (padding 17):
  - `.calendar-title`: grid `44px 1fr 44px`. Previous chevron (rotated 180) / `strong` 12 month / next.
  - Months: "May 2025", "June 2025", "July 2025" (clamped). **The day data is the same static grid for every month.**
  - Labels: M T W T F S S (12m, h24).
  - Grid: 7 columns, gap 5, 35 cells, offset 5. Days 1–30 are buttons, h37, `border-radius:50%`. Because the cells are about 41 wide, the days render as slight ellipses.
  - Marked days [2,3,5,6,9,10,11,12,14]: ink background, canvas text, plus a 10px check badge at bottom-right (raised background, ink, round, padding 1).
  - Day 14 = brand background, white text. The rest are muted 12px.
- SectionTitle "Past days".
- `.record-list`: R, radius 24.
  - Rows: min-h72, grid `1fr auto 18px`, gap 8, padding 12 14, hairline. `strong` date, `small` 12m detail, a status pill (12), then a chevron.
  - Data:
    - "Friday, 14 June · Good energy · 72.4 kg · Synced"
    - "Wednesday, 12 June · Steady energy · 72.6 kg · Synced"
    - "Tuesday, 11 June · Low energy · 72.8 kg · Saved here" (muted, clock)
    - "Monday, 10 June · Good energy · 72.7 kg · Synced"

**Record detail.**
- Heading: "READ-ONLY RECORD" / date. `Status` "Synced".
- Card `.today-summary` (padding 18):
  - `small` "DAY 12" (12m, letter-spacing .7), `h2` 18 "Daily check-in".
  - `.summary-grid`: 2 columns, gap 8. 11 tiles: min-h58, radius 16, S, padding 10 12. Each has a label (12m) and a value (`strong` 12). The 11th (Calories) spans both columns.
  - Values: Energy Good, Sleep Restful, Stress Manageable, Hunger Normal, Digestion Normal, Training Done, Nutrition Mostly, Weight 72.4 kg, Steps 8,120 steps, Water 2.6 L, Calories 2,100 kcal.
- Card `.record-note`: "NOTE FOR RIYA" (12bi), `p` 12/18 "Knee felt good during warm-up."

**Screens:** checkin-history(+full), checkin-history-record(+full).

#### 1.6 Training tab (APP L539–586; CSS L113–121, L193, L295)
**Page header.**
- `.page-heading` (flex, align flex-end, space-between, mb23):
  - `small` 12m, letter-spacing .6: "Assigned by Riya".
  - `h1` 31/36, weight 500, letter-spacing −.7: "Training".
  - `.status.coach-status` (brand-ink, check): "Coach assigned".
- `.segmented` (h48, padding 5, pill, S, 2-column grid, mb20):
  - Buttons: 12m.
  - Active: R, ink, 600 (RENDER 170×38).
  - Segments: Plan | History.

**Plan segment.**
- Optional `.workout-resume-banner` when a workout draft exists:
  - min-h74, radius 22, `background:var(--soft)`, gap 11, padding 12, mb12.
  - List-icon `clock`, `small` 12bi letter-spacing .5 "YOUR SESSION IS STILL HERE", `strong` 12 "Day 3 — Lower · 2 exercises started", chevron.
  - Taps reopen the logger in resume mode.
- `.plan-day-list` (gap 12): Card `.plan-day-card` (padding 0, overflow hidden).
  - `.plan-day-main` (min-h74, padding 12 15, gap 12):
    - `.plan-num`: 38 circle, S, 12px. Variants:
      - done: ink with check 17.
      - next: brand with white "3".
      - later: muted text "4".
    - `strong` 13 title, `small` 12m meta.
    - "Up next" badge for the next day: `b.up-next-label` (min-h24, pill, soft background, brand-ink 12/700, padding 0 9, mt7).
    - Chevron 17 → day detail.
  - `.plan-day-action` (min-h44, top hairline, content right-aligned, padding 5 14):
    - done: muted "✓ Logged this week".
    - next: button h36, min-w80, pill, ink/canvas, 12/600 "Start" → logger.
    - later: "Later this week".
  - Data:
    - Day 1 — Upper · 6 exercises · about 45 min (done)
    - Day 2 — Lower · 5 · about 50 min (done)
    - Day 3 — Full body · 6 · about 50 min (next)
    - Day 4 — Conditioning · 5 · about 35 min (later)
  - Inconsistency: Home and the logger call the next session "Day 3 — Lower".

**History segment** (`.workout-history`, gap 22).
- Week labels: 12m, uppercase, letter-spacing .7, margin 0 0 8 5.
- Item buttons: min-h86, radius 22, R, padding 14 15.
  - Left: `small` 12bi date, `strong` 12 day (margin 5 0), `i` 12m detail.
  - Right: `b` 12m/500 "Effort n/10" + chevron.
- Data:
  - "This week": "Friday, 7 June · Day 2 — Lower · 18 sets · 4,820 kg volume · Effort 8/10"; "Monday, 3 June · Day 1 — Upper · 20 sets · 4,140 kg volume · Effort 7/10".
  - "27 May – 2 June": "Tuesday, 28 May · Full body · 16 sets · 3,760 kg volume · Effort 7/10".

**Workout summary detail.**
- Heading: "WORKOUT SUMMARY" / tapped title. `Status`.
- Card (padding 20, mt14):
  - Eyebrow "COMPLETED · 7 JUNE". `h2` 20 (weight 400) "Day 2 — Lower" (hard-coded, whatever row was tapped).
  - `.workout-stats`: 3 columns, gap 8. Tiles h85, radius 20, S. `strong` 17/500 + `span` 12m. Values: "52:14 Duration", "18 Sets done", "4,820 Volume · kg".
- SectionTitle "Exercises". `.history-exercises` (R, radius 24, padding 4 16):
  - Rows min-h58, hairline, gap 12: "01" 12m, name `strong` 12, `small` "4 of 4 sets" / "3 of 3 sets" / "3 sets completed", check 17.
- Card `.effort-summary`: "Session effort" (12m), `strong` 22 "8 / 10", `small` "Hard, with good form throughout".

**Day detail.**
- Heading: "YOUR PLAN" / day title.
- `.coach-day-note` card (padding 18, gap 13):
  - `.coach-avatar-small`: 38 ink circle, "R" 12/700.
  - `small` "RIYA’S NOTE" (12bi, letter-spacing .6).
  - `p` 12/17: "Keep every rep controlled today. Leave two good reps in reserve and focus on strong positions."
- SectionTitle "Exercises". `.day-exercises` (R, radius 24, mb95):
  - Rows min-h72, padding 11 14, gap 11, hairline: plan-num "01"…, name, `small` target (+" · 1 warm-up set" on the first), chevron.
  - Taps open the exercise sheet.
- `.training-sticky-footer` (absolute, z8, padding 14 20 calc(24px+bottom), canvas, top shadow) with primary "Start session". **The tab bar covers it too.**

**Exercise detail sheet** (`.exercise-detail-sheet`, max-h760, scrollable).
- Eyebrow "EXERCISE DETAILS". `h2` 25/500 (margin 6 0 17) name.
- 2×2 `.exercise-detail-grid` (gap 8, tiles min-h66, radius 18, S, padding 12). Labels and values:
  - "Sets × reps" = target part 1
  - "Load" = target part 2, else "Bodyweight". This is a bug for Wall sit, which shows "rest 45 s".
  - "Rest" = "90 sec"
  - "Tempo" = "3–1–1" (constant)
- Card `.sheet-note` (padding 15, margin 12 0): "RIYA’S NOTES" / "Brace before every rep. Move smoothly and stop if your position changes."
- `.demo-area` (h150 here, 230 elsewhere; radius 24, S, centred):
  - 64 ink circle with a play icon (30).
  - Absolute caption `p` (margin-top 110, 12m): "0:42 · Technique guide".
- `.last-time` (12m): "Last time: 60 kg × 8, 8, 7". Primary "Done".

**Preview states.**
- loading: heading skeleton, segment skeleton h48, 4× card skeletons h118 radius 24.
- empty: page heading + `.training-empty` (padding 90 20, list-icon 56): "Your plan comes next." (22/500) / "Your training plan will appear here when it is assigned."
- error: page heading + shared-error card ("Your plan couldn’t load." / "Your daily record is still available." / "Try again").

**Screens:** training-plan(+full), training-history, training-workout-summary(+full), training-day-detail(+full), training-exercise-sheet, training-resume-banner(+full), training-loading, training-empty, training-error.

#### 1.7 Workout logger (APP L370–537; CSS L270–296, L320)
**Data.**
- Six exercises, each `{name, target, last, rest, timed?}`:
  - Back squat — "4 × 8 · 60 kg · rest 90 s" — last "60 kg × 8, 8, 7"
  - Romanian deadlift — "3 × 10 · 55 kg · rest 90 s" — last "52.5 kg × 10, 10, 9"
  - Reverse lunge — "3 × 10 / side · 16 kg · rest 60 s" — last "14 kg × 10, 10, 10"
  - Leg curl — "3 × 12 · 35 kg · rest 60 s" — last "35 kg × 12, 11, 10"
  - Wall sit — "3 × 45 s · rest 45 s" — last "45 s, 42 s, 40 s" — timed
  - Standing calf raise — "3 × 15 · 40 kg · rest 45 s" — last "40 kg × 15, 14, 13"
- Sets: Back squat has 5 (set 1 is a warm-up at 30 kg × 8, then 4 × 60 × 8). Every other exercise has 3. 20 sets in total.
- Resume mode marks exercise 1 and RDL set 1 done, opens at exercise 2, with elapsed 19:02.

**Container.** `.workout-full`: `position:absolute; inset:0; z-index:20; background:var(--canvas); overflow-y:auto; padding:28px 20px calc(170px+bottom)`, top `calc(28px+top)` at ≤499px. It covers the header and the tab bar.

**Stage "start"** (pt34).
- `.workout-close`: 44 R circle with an X. Calls `onClose(true)` (treated as saved, so no draft is kept).
- Eyebrow "TODAY’S PLAN" (block, mt30).
- `h1` 34/39, weight 500, letter-spacing −.8, margin 7 0 4: "Day 3 — Lower". `p` 12m (mb22): "6 exercises · about 50 min".
- Card `.coach-workout-note` (padding 18, gap 13): avatar-small "R"; "RIYA’S NOTE" (12bi, letter-spacing .7); `p` 12/17 "Keep the first working sets controlled. Strong positions matter more than adding load today."
- `.start-exercise-list` (margin 20 0 120): rows min-h59, hairline, gap 13. "01"–"06" (12m), name `strong` 12, target `small` 12m.
- `.workout-start-footer` (absolute bottom, padding 18 20 calc(24px+bottom), canvas, `box-shadow:0 -18px 30px canvas@92%`):
  - Primary h58 "Start".
  - `p` 12m centred mt8: "Your progress saves on this device."

**Stage "active".**
- `.logger-header`: grid `44px 1fr 44px`.
  - Close button: 44 R circle, X. Keeps the draft and returns.
  - Centre: `strong` 12 "Day 3 — Lower" + `span` 12m elapsed "m:ss", ticking every 1s.
  - Right button: `list` icon → overview sheet.
- `.logger-progress` (margin 18 2 21):
  - Row: 12m "Exercise n of 6" + `b` ink "done/20 sets".
  - 5px S track with ink fill `(i+1)/6`, `transition:width .25s`.
- `.exercise-head`:
  - `.exercise-count`: absolute top-right, 34 S circle, 12m, "01".
  - `h1` 27/33, weight 500, letter-spacing −.6, margin-right 45: name.
  - `p` 12 target, then `small` 12m "Last time: …".
  - Button row (gap 8, mt15): pills min-h44, R, padding 0 13, 12/600, icon 17. "Coach notes" (clipboard), "Demo" (play).
- `.set-list` (gap 8, mt19), row `.logger-set`:
  - Base: h68, radius 22, S, grid `38px 1fr 1fr 52px`, padding 7 8 7 10, `transition:all .2s`.
  - `.set-number`: 30 R circle, 12/600, "W" or n.
  - Weight cell: transparent h48 button, baseline-aligned. `strong` 18/500 value ("BW" if 0, "Timed" for timed) + `small` 12m "kg" / "exercise".
  - Reps cell: `strong` reps + `small` "reps" / "sec".
  - `.set-check`: 48 circle. When empty it is transparent with a `2px solid var(--ink)` ring.
  - **current** (first undone): h84, `background:var(--soft)` + inset.
  - **done**: h61, R, `transform:scale(.985)`. The number disc inverts. The check becomes 44 ink with check 22 and no border.
  - **warmup**: opacity .72.
  - `.best-tag`: absolute right 59 / top −6, h18, pill, brand/white 12/700, "Best yet". It appears when a completed non-warm-up set's weight exceeds `parseFloat(last)`.
  - Tapping weight or reps opens the editor sheet. Tapping the check toggles done.
- `.add-set`: h50, radius 20, R, 12/600, plus icon 18. "Add set" copies the current set's weight and reps.
- `.exercise-tools` (centred, gap 8, margin 12 0): transparent 12m buttons, icon 18: "Plates" (calculator), "Options" (list).
- Timed exercise with an undone current set: `.timed-control` (full width, h56, pill, ink/canvas, 12/600, gap 8, play icon) "Start 45 s timer". Running: brand/white, check icon, "Stop timer". The set's seconds count down every 1s.
- `.finish-workout-link` (12/600 brand-ink, margin 12 auto 210): "Finish workout" → review.
- **Rest dock** `.rest-dock` (after a set is completed, when auto-rest is on):
  - `position:absolute; z-index:8; left/right 14; bottom:calc(18px+bottom); min-height:89px; border-radius:27px`, R, `box-shadow:0 14px 34px rgba(0,0,0,.24)`.
  - Grid `52px 1fr auto auto auto`, gap 5, padding 10.
  - `.rest-ring`: 50, `6px solid var(--line)` with top and right brand, clock 18.
  - `small` 12/700 brand-ink "REST" (or "TIME FOR SET n"), `strong` 26/29, weight 500, "1:29".
  - Buttons: h44, min-w44, pill, sunken background without inset, 12/600, padding 0 8: "−15 s", "+15 s", "Skip".
  - At 0: `.ready` → `rest-pulse 1.2s ease infinite`. The ring fills brand, the icon switches to a check, and the label reads "TIME FOR SET n".
  - The ring sets `--rest-progress`, **but no CSS uses it, so the ring never shows progress**.
- **Effort chips** `.effort-chips` (while rest > 0): absolute, z7, left/right 20, bottom calc(116px+bottom), h40, grid `auto repeat(4,1fr)`, gap 7.
  - "Effort" 12m, then pills h40, R, 12px: Easy, Good, Hard, Max. Selected = ink/canvas.
  - Kept only in local state and reset on the next set.
  - In the screenshot it overlaps the "Add set" button text (`workout-rest-light.png`).
- **Undo toast** `.undo-toast` (after swiping a set row left more than 65px; at least 1 set must remain):
  - Absolute, z9, centred, bottom calc(170px+bottom), h48, pill, ink/canvas, 12px, gap 18, padding 0 9 0 17.
  - "Set removed" + an R pill button h36 "↶ Undo" (icon 16). Auto-dismisses after 5s.
- Gestures:
  - Horizontal swipe on the screen (more than 70px) → next/previous exercise. Only the X button and the overview sheet are non-gesture alternatives.
  - When every set of an exercise is done, the logger auto-advances after **650ms**.
- **Set editor sheet** (`.stepper-sheet`):
  - Kicker "WEIGHT" / "REPS".
  - Large stepper ±2.5 kg / ±1 with hold-repeat. "Type it" mode.
  - `.editor-links`: "Use BW" (weight only, sets 0) and "Type it" / "Use stepper".
  - Primary "Use this value".

**Helper sheets** (`.workout-sheet`: max-h720, R + shadow, padding 12 20 30; `h2` 22/500, letter-spacing −.3, mb18; `.sheet-copy` 12/19 muted, margin −7 0 24):
- **Overview**: "Workout overview".
  - Rows h61, hairline, gap 11: a 30 sunken (no inset) circle with the number, name `strong` 12, `small` 12m "done/total sets", chevron. Tapping jumps to that exercise.
  - Secondary "＋ Add an exercise" → add sheet.
- **Notes**: "Riya’s notes" / "Keep your ribs stacked and let the knees travel naturally. Stop with two good reps left." / primary "Got it".
- **Demo**: "{name} demo" / `.demo-area` h230 / primary "Back to sets".
- **Plate calculator**:
  - `.plate-target` (h82, radius 22, S, padding 0 18): "Target load" 12m, `strong` 27/500 "60 kg".
  - `.bar-choice` (3 columns, gap 8, margin 12 0): pills h44 sunken 12px. "20 kg bar", "15 kg bar", "Custom" (= 10 kg). Selected = ink.
  - `.plate-visual` (h105, centred), a **static** drawing:
    - Sleeves 55×7 muted; collars 8×48 ink radius 4.
    - Plates 15 wide, radius 4, vertical text: 20 = h75 brand/white, 10 = h62 `#1b6b40`/white, 5 = h48 `#e2b84b`/black.
  - `.plate-copy` 12m: "20 kg per side" (computed as (load − bar)/2).
  - `.plate-adjust` (2 columns, gap 8): pills h44 sunken, "−2.5" / "+2.5".
  - Primary "Use this load" sets the current set's weight.
- **Options**: "Exercise options".
  - `.toggle-row` (min-h70, hairline): "Auto-start rest" / "Start the timer after each set". Switch 52×30, pill, sunken; knob 24, R, `translateX(22px)` when on, `transition:transform .2s`; on = ink track.
  - `.sheet-row` (min-h58, hairline, 12px): "Replace exercise ›" → replace sheet.
  - `.danger-row` `#b3261e`: "Remove exercise" (only closes).
- **Replace**: "Replace exercise" / "Choose a coach-approved alternative." / rows Goblet squat, Leg press, Hack squat (›). All only close.
- **Add**: "Add an exercise" / "Add extra work to today’s session." / rows Hip thrust, Seated calf raise, Hamstring curl (＋). All only close.

**Stage "review"** (pt36).
- X → back to active. Eyebrow "BEFORE YOU FINISH" (mt28).
- `h1` 31/500, letter-spacing −.7: "Review workout". `p` 12/16 muted (mb20): "Check the completed and incomplete work before saving."
- Card `.review-workout-list` (padding 7 16): rows min-h62, hairline, gap 11.
  - A 32 sunken circle with the number, or ink with check 16 when complete.
  - `strong` 12 name, `small` 12m "x of y sets completed", chevron 18 → jump to that exercise.
- Footer (mt16): primary "Finish anyway", then a muted 12 link "Go back".

**Stage "summary"** (pt36).
- `.summary-check`: 55 ink circle with a check (28), mb23. Eyebrow "SESSION COMPLETE".
- `h1` 34/39, weight 500, letter-spacing −.8: "Strong work,↵Asha."
- `.workout-stats`: elapsed / completed sets / "4,860" Volume · kg (hard-coded).
- `.bests-card` (padding 15, gap 12, mt12): chart list-icon; "THIS SESSION’S BEST" (12bi, letter-spacing .6); "Romanian deadlift · 55 kg × 10"; "2.5 kg above your last session."
- `.finish-rating` (margin 25 0 20):
  - `h2` 16/500 "How hard was today?"
  - A 10-column S pill track, padding 5, gap 3. Buttons h30 round, 12px. Selected = ink. Default 7.
  - Ends: "Comfortable" / "Max effort" (12m).
- Primary h58 "Save workout".

**Stage "saved"** (pt130, centred).
- `.completion-mark.arrive.draw` (check 34).
- `h1` 28/34, weight 500, letter-spacing −.6, margin 27 0 7:
  - Online: "Workout saved and synced" / "Riya can now see today’s session."
  - Offline: "Saved on this device" / "It will sync when you are back online."
- `Status`.
- `.saved-session-card` (padding 20, margin 26 0 17): "DAY 3 — LOWER" (12bi), `strong` 15 "n sets · 4,860 kg volume", `span` 12m "m:ss total time".
- Primary "Back to Training".

**Screens:** workout-start(+full), workout-active(+full), workout-edit-weight, workout-rest, workout-rest-ready, workout-undo-toast, workout-overview-sheet, workout-add-sheet, workout-notes-sheet, workout-demo-sheet, workout-plates-sheet, workout-options-sheet, workout-replace-sheet, workout-best(+full), workout-timed, workout-timed-running, workout-review(+full), workout-summary(+full), workout-saved, workout-saved-offline.

#### 1.8 Nutrition tab (APP L588–609; CSS L190–191)
- Page heading: "FRIDAY’S PLAN" / "Nutrition", with a `Status` pill ("Synced").
- Card `.nutrition-hero` (padding 20, gap 20):
  - `.cal-ring`: 94, `10px solid var(--line)` with top and right brand, `rotate(20deg)`. It is static at about half.
  - Inside, counter-rotated: `b` 18 "2,100" / `small` 12m "kcal".
  - Right side: "Daily target" (12m), `h2` 19 (weight 400) "High protein".
  - `.target-stats`: 3 columns, gap 5, mt12. Tiles radius 13, S, padding 8 5, 12m: `b` 12 ink "160 g" + "Protein"; "225 g" Carbs; "65 g" Fats.
- SectionTitle "Your meals". `.meal-list` (gap 12). Each meal card (padding 0) holds a `.meal-button` (min-h118, padding 18):
  - `.meal-top`: `small` 12m meal name, `h3` 13 (weight 400) food, right `strong` 15 kcal + `small` 12/400 "kcal".
  - `.macros` (gap 7, mt14): pills, S, padding 7 10, 12m: "P **35g**", "C **52g**", "F **14g**".
  - Chevron 17 (`margin-left:auto`), rotating 90° when expanded (`transition:transform .2s`).
  - Expanded: `.meal-items` (top hairline, padding 6 18 12), rows min-h44, 12px. Ingredient (muted) and quantity (`strong`).

| Meal | Food | kcal | P / C / F | Items |
|---|---|---|---|---|
| Breakfast | Greek yogurt bowl | 480 | 35/52/14 | Greek yogurt 250 g; Blueberries 100 g; Granola 45 g; Honey 1 tsp |
| Lunch | Chicken, rice and greens | 620 | 48/67/17 | Chicken breast 160 g; Basmati rice 180 g cooked; Mixed greens 2 cups; Olive oil 1 tsp |
| Snack | Protein shake and banana | 280 | 29/34/4 | Whey protein 1 scoop; Banana 1 medium; Almond milk 250 ml |
| Dinner | Salmon with roasted potatoes | 700 | 48/72/24 | Salmon fillet 180 g; Roasted potatoes 260 g; Green beans 120 g |

- `.daily-total` (padding 19 2, 12m): "Daily total" — **"2,080 kcal · 160 g protein"** in ink.
- SectionTitle "Supplements". `.supplement-list` card (padding 4 18): rows min-h64, hairline. `strong` 12 name / `small` 12m timing, with `b` 12bi dose.
  - Creatine 5 g, With breakfast.
  - Vitamin D3 1 capsule, With lunch.
  - Magnesium 300 mg, Before bed.
- SectionTitle "Coach notes". `.nutrition-note` card (padding 18, gap 13): avatar-small "R", `p` 12/17 "Keep meals simple this week. Aim to include a protein source each time you eat, and drink water with every meal."
- **Screens:** nutrition(+full), nutrition-meal-expanded(+full).

#### 1.9 You tab (APP L808–827; CSS L195)
- `.profile-hero` (centred, mb32):
  - `.large-avatar`: 82 ink circle, "A" 23/600 canvas.
  - `h1` 26 (weight 400), margin 15 0 5: "Asha Rao".
  - `p` 12m (mb12): "Day 12 of your program".
  - `.status.coach-status`: "Coach assigned".
- Groups (mb24): `.group-label` (12m, uppercase, letter-spacing .8, margin 0 0 9 5) above a `.list-group` (R, radius 24).
  - Rows: min-h72, padding 12 15, gap 12, hairline. List-icon 40, `strong` 13, `small` 12m (mt4), chevron 22.
  - COACHING: Weekly feedback — "Reflect on your week" (clipboard).
  - PROGRESS: Measurements — "Body measurements and trends" (chart); Progress photos — "Front, side and back" (camera).
  - ACCOUNT: Profile — "Personal details" (user); Settings — "Reminders and theme" (bell).
- Secondary "Sign out" (mt4). **It has no click handler.**
- `.version` (12m, margin 18): "Dawnage · Version 1.4.2".
- **Screens:** you(+full).

#### 1.10 Weekly feedback (APP L611–662; CSS L196)
**Landing.**
- Heading: "COACHING" / "Weekly feedback".
- `.subpage-copy` (12/17 muted, margin −8 2 20): "A private weekly reflection shared with Riya."
- Primary h58 "Start this week’s feedback". Once answers exist it reads "Continue this week’s feedback".
- SectionTitle "Past weeks". `.feedback-weeks` (R, radius 24): rows min-h74, grid `34px 1fr auto 18px`, gap 10, padding 12 14, hairline.
  - Status disc 32: Draft = soft background, brand-ink clock; Sent = ink/canvas check.
  - `strong` date, `small` "Shared with Riya" or "n answers saved", `b` 12m status, chevron.
  - Data: 9–15 June Draft; 2–8 June Sent; 26 May–1 June Sent; 19–25 May Sent. Only the draft row opens.

**Flow.**
- Top bar `.feedback-flow-top`: grid `44px 1fr 44px`.
  - Close: 44 R circle, X 20 → leave sheet.
  - Centre: "Step n of 5" (12m) / `strong` 12 title.
  - `b` 12bi right-aligned: "20%…100%".
- `.feedback-progress`: 5px, margin 16 0 27, ink fill, `transition:width .25s`.
- Intro: eyebrow "WEEKLY FEEDBACK", `h1` 29/500, letter-spacing −.7: step title, `p` 12m (mb25) "Take your time. A few honest words are enough."
- Questions (grid gap 23): `label` 12/18, weight 600, margin 0 3 9. Controls:
  - **Yes/No chips** `.answer-chips`: 2 columns, gap 9, min-h54, pill, S, 12px. Selected = ink, R shadow, check 15.
  - **Stress 1–10** `.number-chips`: 5 columns × 2, gap 7, h48, radius 16, S. Selected = ink.
  - **Textarea**: min-h126, radius 22, S, padding 16, `font:400 11px/18px Sora`, resize vertical, placeholder "Write your answer…".
- Steps (questions verbatim; ✓ = yes/no chips):
  1. Weekly overview: How are you feeling overall this week? · What were your wins this week?
  2. Nutrition: Did you stick to your nutrition plan? ✓ · How was your digestion? · Are you enjoying your meals? ✓ · How were your hunger levels? · Any nutrition questions?
  3. Training: Are you progressing in your training? ✓ · Are you enjoying your training? ✓ · Did you miss any sessions? ✓ · Any joint pain? ✓ · Average daily step count? · Any training questions?
  4. Wellbeing: Any recovery issues? ✓ · Average daily water intake (litres)? · Stress level this week (1–10). (number chips)
  5. Feedback: How has your overall experience been? · Anything else you want to share?
- `.feedback-footer`: absolute, z8, canvas + top shadow, padding 14 20 calc(24px+bottom), grid `76px 1fr`, gap 10. "Back" (muted 12, transparent) / primary "Continue" or "Review answers".
  - **The tab bar covers it** (`feedback-step2-light.png` shows only the Continue button's edge).

**Leave sheet** (`.leave-sheet`, centred).
- `h2` 23/500 "Leave weekly feedback?", `p` 12m "Your answers can stay here until you are ready."
- Primary "Keep draft". `.discard-draft` (12/600 `#b3261e`, min-h44) "Discard draft".

**Review.**
- Heading: "ONE LAST LOOK" / "Review feedback".
- Per step: header grid (`small` "STEP n" 12m, `strong` 13 title, an "Edit" 12/600 brand-ink button spanning two rows), then a card (padding 5 17) with rows (padding 13 0, hairline): question 12m, answer `p` 12/16, or "No answer yet".
- Primary "Send to coach".

**Sent** (pt132, centred).
- `.completion-mark.arrive`, eyebrow, `h1` 30/500 "Sent to Riya".
- `p` 12/17 muted, max-w285: "Your reflections are with your coach. You can return to them any time."
- `.sent-card`: "9–15 JUNE" / "Weekly feedback sent" (14) / "Today · just now".
- Primary "Back to You".

**Screens:** feedback-list, feedback-step1…5(+full), feedback-leave-sheet, feedback-review(+full), feedback-sent.

#### 1.11 Measurements (APP L664–690; CSS L198)
- Heading: "PROGRESS" / "Measurements".
- 3-segment control: Daily | **Weekly** (default) | Monthly.
- Card `.weight-chart` (padding 19 16 13):
  - Header: `small` "MORNING WEIGHT" (12m, letter-spacing .6), `strong` 23/500 "72.4 kg" (the selected point's value), and a range badge `b` (12bi on soft background, padding 7 10, pill).
  - SVG, viewBox `0 0 336 150`, width 100%, h150, overflow visible:
    - Dashed grid lines at y = 30/75/120 from x20 to 320. `stroke:var(--line)`, `stroke-dasharray:3 5`.
    - Polyline: `stroke:var(--ink)`, width 3, round caps and joins.
    - Points at `x = 24 + i*48`, `y = 28 + ((max − v)/spread)*92`.
    - Circles: r5, r7 when selected. `fill:var(--raised)`, `stroke:var(--ink)` width 3. The latest point is filled and stroked brand. Tapping selects a point.
  - `.chart-labels`: flex space-between, 12m.
  - Data:
    - Daily: 72.9, 72.8, 72.7, 72.8, 72.6, 72.5, 72.4 — labels 8 Jun, 9, 10, 11, 12, 13, Today.
    - Weekly: 74.1, 73.8, 73.6, 73.4, 73.0, 72.7, 72.4 — labels 3 May, 10, 17, 24, 31, 7 Jun, Today.
    - Monthly: 76.2, 75.7, 75.0, 74.3, 73.7, 73.0, 72.4 — labels Dec … Jun.
- Header row: SectionTitle "Latest measurements" with a right button "Add measurements" (12/600 brand-ink). It sits visibly higher than the title (see screenshot).
- `.measurement-grid` (2 columns, gap 10): cards min-h112, padding 16.
  - Name (12m), `strong` 20/500 value + "cm", `b` 12 muted delta.
  - Waist 78.4 ↓ −0.1; Chest 92.1 ↑ +0.2; Hips 99.3 ↓ −0.3; Arms 30.8 ↓ −0.4; Thighs 57.6 ↓ −0.5.
  - The fifth card sits alone on the last row.
- SectionTitle "History". `.measurement-history` (R, radius 24): rows min-h65, hairline. "14 June 2025 · 5 measurements", "7 June 2025 · 5 measurements", "31 May 2025 · 4 measurements". All are no-ops.
- **Sheet** `.measurement-sheet`:
  - `h2` 22/500 "Add measurements", `p` 12m "Friday, 14 June".
  - Five rows `.measurement-stepper` (min-h62, hairline, grid `1fr 44px 80px 44px`, gap 6):
    - Name 12px.
    - −/+ buttons: 44 S circles with icons 18.
    - Value `strong` 14 + "cm". Steps are ±0.1.
  - Primary "Save measurements" (mt15).
- **Screens:** measurements(+full), measurements-monthly, measurements-sheet.

#### 1.12 Progress photos (APP L692–720; CSS L200)
**Grid page.**
- Heading: "PROGRESS" / "Progress photos". Copy: "Private to you and Riya. Use the guides for consistent photos."
- `.photo-date`: "14 June 2025" (12/600) + "View history" (12/600 brand-ink).
- `.photo-grid` (2 columns, gap 11). Slots: h222, radius 24, `1px solid var(--line)`, S.
  - Empty slot:
    - `PoseGuide` silhouette: absolute 52×140 at top 31, opacity .18. Head is a 28 circle with a 2px ink border. Torso 42×68, radius `45% 45% 28% 28%`. Two legs 13×58, pill, rotated ±3°.
    - `.camera-disc`: 44 R circle with a camera icon (19), mt50.
    - Name `strong` 12, then "Add photo" (12m).
  - Filled slot: R without border. Image `object-fit:cover`. A caption bar with `linear-gradient(transparent,rgba(0,0,0,.78))`, white, padding 34 14 13, 12/600: name + "14 Jun" (400).
  - Slots: Front (filled), Side left (filled), Side right (empty), Back (empty). All filled slots use the same `progress-photo.png`.
- Card `.photo-tip` (padding 15, gap 12): sun icon 19 brand-ink, "For a clearer comparison" / "Use the same lighting, distance and relaxed pose each time."

**Capture sheet** (`.capture-sheet`; `h2` 22/500 slot name).
1. **choose**: `.capture-guide` (h310, radius 24, S) with the pose guide at scale 1.45 and the caption "Align your full body with the guide". Buttons: primary "📷 Take photo" (icon 18) and secondary "Choose from library". Both jump to preview; there is no real camera.
2. **preview**: image + guide (opacity .4, scale 1.5). Primary "Use this photo", `.retake` (12/600 `#b3261e`) "Retake".
3. **uploading**: overlay `rgba(0,0,0,.48)`. The bar is 70%×7, pill, `linear-gradient(90deg, brand 74%, rgba(255,255,255,.3) 74%)`. Label "Uploading… 74%". A disabled secondary button reads "Uploading".
4. **uploaded** (after 700ms): a 52 white circle with a black check, "Uploaded", primary "Done".

**Viewer** (`.photo-viewer`: absolute, inset 0, z25, `#0b0b0b`, white).
- Header (h82, grid `54px 1fr 60px`): X; "Progress photos" + date (12 `#aaa`); "Compare" / "Single" text button.
- Image area: `#171717` background, image cover.
- `.viewer-dates` (h98): 44 `#222` circular arrows and "n of 2 · Swipe between dates" (12 `#aaa`). Swiping more than 60px changes the date. The dates are 31 May 2025 and 14 June 2025, but both show the same image.
- **Compare mode**:
  - `.compare-image` (left part, width = slider %, `border-right:2px solid #fff`, image width 390, `filter:saturate(.75) brightness(.9)`).
  - Handle: a 2px white line with a 44 white circle "↔".
  - Range input 10–90 (default 52, `accent-color:var(--brand)`) between "31 May" and "14 June".

**Screens:** photos(+full), photos-capture-choose, photos-capture-preview, photos-capture-uploading, photos-capture-uploaded, photos-viewer, photos-compare.

#### 1.13 Coaching assessment (APP L722–772; CSS L316)
**Container.** `.assessment-full`: absolute, inset 0, z24, canvas, scrollable, padding 88 20 40. No header or tab bar.

**Sections.** 10 titles, matching the real questionnaire (minus "Section N:"):
1. Your Basic Details
2. Body Measurements
3. Your Goals
4. Lifestyle Commitment
5. Training History
6. Your Nutrition History
7. Health & Medical Background
8. Daily Activity & Habits
9. Sleep & Recovery
10. Stress & Gut Health

Each section shows only 3–4 sample questions. Field kinds: `text` (textarea), `chips`, `stepper`, `scale` (1–10).

**Overview.**
- Heading: "A FULLER PICTURE OF YOU" / "Coaching assessment".
- `.assessment-progress-card` (padding 19): "YOUR PROGRESS" / `strong` 14 "4 of 10", an 8px bar at 40%, "You can complete this a section at a time."
- Section list (R, radius 24): rows min-h68, padding 10 13, gap 11. A 34 S disc with the number, or an ink check when complete. Title, "Completed" / "Not completed", chevron.
- Sections 1–4 are always complete (static).
- Secondary "View answer summary".

**Section screen** (padding-top calc(25px+top)).
- `.assessment-section-head`: grid `44px 1fr 44px`. Back button (rotated arrow), "Section n of 10" / title, and "n0%" (12bi).
- 5px progress bar.
- `.assessment-copy`: eyebrow "COACHING ASSESSMENT", `h1` 29/35, weight 500, letter-spacing −.7, `p` 12/16 muted "Your answers help Riya shape a plan around your life."
- Fields (gap 24): `label` 12/17/600. Controls:
  - Textarea: min-h120, 11px text.
  - Chips: wrapping pills, min-h48, padding 0 15, S. Selected = ink with check 14.
  - Scale: 5-column grid, h48, radius 16.
  - Stepper `.assessment-stepper`: h78, radius 22, S, grid `54px 1fr 54px`, padding 8. Buttons are 48 R circles. Value `strong` 21/500 + unit `small`.
  - Stepper defaults: steps 7000 (±500), kg 72, cm 80, other 3 (±0.5).
- `.assessment-footer`: "Back" / primary "Save and continue" (section 10: "Review answers").
- Unsaved changes + back → leave sheet: "Keep your answers?" / "Save this section as a draft, or discard your latest changes." / "Keep answers" / "Discard changes". Both options just close; nothing is discarded.

**Summary.**
- Heading: "YOUR ANSWERS" / "Assessment summary".
- Ten numbered headers ("01" 12bi + title + "Edit"), each above a card of Q/A rows.
- Unanswered rows show "Not answered".
- Prefilled answers: "Asha Rao", "12 March 1992", "Woman", "Fat loss".

**Screens:** assessment-overview(+full), assessment-section1(+full), assessment-leave-sheet, assessment-section3(+full), assessment-section4(+full), assessment-summary(+full).

#### 1.14 Profile (APP L774–788; CSS L314)
- Heading: "ACCOUNT" / "Profile".
- BASIC DETAILS group: R list, radius 24, rows min-h68, padding 11 15, gap 10. Label `strong` 12 / value `small` 12m, chevron.
  - Full name "Asha Rao"; Email "asha.rao@example.com"; Phone "+91 98765 43210".
- ASSESSMENT group: Goal "Fat loss"; Workout days per week "4 days"; Injuries "Previous right knee pain"; Medical conditions "None"; Food allergies "Peanuts".
- `.open-assessment` row: soft background, radius 22, mt9. A 38 R circle holds the clipboard icon (padding 9). "Coaching assessment" / "4 of 10 sections completed".
- `.sign-out-button`: h52, pill, R, `#b3261e`, 12/600, margin 5 0 25.
- **Edit sheet** `.edit-profile-sheet`:
  - `h2` 22/500 "Edit full name". Label 12m.
  - Input: h56, radius 20, S, padding 0 16, 12px.
  - Primary "Save".
- **Sign-out sheet**: "Sign out?" / "Your saved drafts will stay on this device." / primary "Sign out" (→ auth) / red "Cancel".
- **Screens:** profile(+full), profile-edit-sheet, profile-signout-sheet.

#### 1.15 Settings (APP L790–806; CSS L315)
- Heading: "ACCOUNT" / "Settings".
- SectionTitle "Reminders". `.settings-card` (padding 0 17). Rows `.reminder-row`: min-h126, hairline, grid `1fr 54px`, padding 14 0 44, relative.
  - `strong` 12 name, `small` 12 ink time (or "Off"), `span` 12m "Scheduled on this device" / "Not scheduled".
  - `.settings-toggle`: 52×30, S; on = ink.
  - `.change-time`: absolute bottom 7, 12/600 brand-ink, "Change time". It only toggles between 8:00 pm ↔ 7:30 am, and Sunday · 6:00 pm ↔ Saturday · 10:00 am.
  - Defaults: Daily check-in reminder ON at 8:00 pm; Weekly check-in reminder OFF.
  - Turning an OFF reminder on opens the permission sheet. Granting turns **both** on.
- SectionTitle "Appearance". 3-segment control: Light | Dark | Match device. "Match device" reads `matchMedia` once and does not listen for changes.
- Version line.
- **Permission sheet**:
  - `.permission-icon`: 54 soft circle with a brand-ink bell (24).
  - "Turn on reminders?" / "Allow Dawnage to keep your daily and weekly check-ins on track." / "Turn on reminders" / "Not now".
- **Screens:** settings, settings-permission-sheet, settings-reminders-on.

#### 1.16 Prototype defects and inconsistencies (observed in render; do not replicate)
1. **Tab bar overlaps sticky footers.** It sits at z10, bottom 12. It covers `.submit-footer` (z9), `.feedback-footer` and `.training-sticky-footer` (z8). The original `.submit-footer` padding of 88px was overridden to 24px+safe at CSS L320. Evidence: `checkin-review-light.png`, `feedback-step2-light.png`.
2. The check-in **stack cards are invisible** behind the 430px card.
3. **Rest ring** never shows progress: `--rest-progress` is unused.
4. `.completion-mark.draw` has no CSS (APP L347, L501).
5. **Effort chips overlap** "Add set" / "Finish workout" while resting (`workout-rest-*`).
6. The check-in **note question is never asked**. Untouched numbers are recorded as "Not answered".
7. The check-in tab badge shows permanently.
8. These controls do nothing:
   - You → "Sign out" button
   - Home "Not now", "Your plan" and "History" links
   - measurement history rows, calendar days, past feedback weeks
   - Remove/Replace/Add exercise (they only close)
   - the "Discard changes" option in the assessment
9. **Mock contradictions**, for example:
   - Next session "Day 3 — Lower" vs plan "Day 3 — Full body"
   - Thursday missed on Home but filled in the check-in reward strip
   - The workout-summary title differs from its card
   - Wall sit's "Load" reads "rest 45 s"
   - Hard-coded volume 4,860
   - "Two simple habits" lists three items
10. **Closing from the workout start screen** counts as "saved" (`onClose(true)`).
11. **Topbar height is fixed at 72px** while its top padding includes the safe area. On a notched phone the logo would be squashed. Natively, height = 72 + insetTop.
12. `index.html` has no `viewport-fit=cover`. In the browser every `env(safe-area-inset-*)` resolves to 0, so the safe-area maths was never exercised.

### Inferences
- The prototype is a **visual and interaction spec, not a product spec**. Its state machine is shallow, and it has no persistence, sync, dates, validation of check-in data, or error recovery. Every behaviour needs mapping onto the existing app's real logic rather than copying.
- The visual signature that must survive a native rebuild:
  - the raised/sunken pair of surfaces
  - black pill CTAs (white in dark mode)
  - the floating dark tab bar with an expanding white active pill
  - large weight-500 Sora headlines with negative tracking
  - uppercase coral kickers
  - the coral coach-message hero
  - bottom sheets with a grabber
  - auto-advancing check-in cards
- Defects 1–5 are design bugs. The rebuild should fix them deliberately: hide the tab bar on flows and present them as modal stack screens; animate the rest ring; add a check-draw animation; reposition the effort chips.

### Gaps
- The prototype gives no intent for the `attention` state, `.draw`, or the stack-card peek. Their designs must be inferred or asked of the designer.
- These are unspecified: real date handling, past-day check-ins, multi-day drafts, sync-failure ("blocked") states, the coach-missing state, and a sign-up flow with real email verification.
- The orphan CSS for `.sync-strip`, `.attention-strip`, `.plan-hero`, `.progress-dots`, `.metric-number`, `.note-question`, `.review-card`, `.preview-states`, `.training-fab`, `.coach-sees`, `.history-card`, `.simulate-offline` and `.empty-preview-link` (CSS L46–51, L120–122, L132–135, L218–228, L246–247, L294–295, L315, L317) suggests earlier iterations had a sync strip, a dot progress indicator, a single-metric screen, a note step and a preview-state switcher. None of these is reachable now.

---

## Q2 — Design system: tokens, type, spacing, radii, shadows, icons, motion, safe areas

### Takeaway
The system is small: 12 colour tokens × 2 themes, one font (Sora 400/500/600/700), and two shadow recipes. `--shadow` makes surfaces raised; `--inset` makes neumorphic wells. Radii run 16–32 plus circles and pills. Spacing is an ad-hoc 3–34px scale centred on 12/20. There are 5 keyframes, 14 `animation` declarations and 18 `transition` declarations. Typography is dominated by 12px: 306 of 385 `font-size` declarations.

### Cited Findings

#### 2.1 Colour tokens (CSS L12–23)
| Token | Light | Dark | Role |
|---|---|---|---|
| `--canvas` | `#e8e8e8` | `#151515` | screen background, primary-button text, sticky footer fill |
| `--sunken` | `#e0e0e0` | `#0b0b0b` | inset wells, tracks, chips, tiles |
| `--raised` | `#ffffff` | `#232323` | cards, sheets, raised pills |
| `--line` | `#d4d4d4` | `#333333` | hairlines, grabber, ring tracks, inactive bars |
| `--ink` | `#0a0a0a` | `#f5f5f5` | text, primary button fill, selected states, chart line |
| `--muted` | `#5c5c5c` | `#a6a6a6` | secondary text |
| `--brand` | `#dc6444` | (same; not overridden) | accent fills: coach hero, today marker, orange icon button, latest chart point, rest ring |
| `--brand-ink` | `#a3401f` | `#f08a6c` | coral text: kickers, links, eyebrows |
| `--soft` | `#f6ddd4` | `#3a2019` | tinted backgrounds: current set, up-next badge, resume banner, draft disc |
| `--tab` | `#4f4f4f` | `#2e2e2e` | tab bar body |
| `--shadow` | `0 10px 28px rgba(0,0,0,.07), 0 1px 2px rgba(0,0,0,.04)` | `0 12px 30px rgba(0,0,0,.32), 0 1px 2px rgba(0,0,0,.4)` | raised elevation |
| `--inset` | `inset 0 2px 6px rgba(0,0,0,.07), inset 0 -1px 0 rgba(255,255,255,.55)` | `inset 0 3px 8px rgba(0,0,0,.55), inset 0 -1px 0 rgba(255,255,255,.05)` | sunken wells |

- **Hard-coded colours outside the tokens** (CSS L7, L25–26, L66–74, L109, L116–117, L196, L200, L289, L302–304):
  - Page backgrounds `#d2d2d2` / `#080808`.
  - Coach avatar `#191919`.
  - Active tab pill `#fff` with `#0a0a0a` text.
  - Success green `#1b6b40` (dark `#4cc27f`).
  - Danger `#b3261e`, with a dark field-error `#ff7a6e`.
  - Plate colours `#1b6b40` / `#e2b84b`.
  - Viewer `#0b0b0b` / `#171717` / `#222` / `#aaa`.
  - White-alpha borders on the coach hero.
  - Scrim `rgba(0,0,0,.32)` (dark `.6`).
- **`color-mix()` values**, precomputed for React Native (CSS L58, L154, L171, L193, L196, L248, L276, L302, L311, L317):

  | Use | Light | Dark |
  |---|---|---|
  | progress track | sunken + 2% black → `#dbdbdb` | `#0b0b0b` |
  | selected-tile small text | canvas @75% → `rgba(232,232,232,.75)` | `rgba(21,21,21,.75)` |
  | completion halo | brand @17% and @8% → `rgba(220,100,68,.17)` / `rgba(220,100,68,.08)` | same |
  | sticky-footer shadows | canvas @95% / 98% / 92% | canvas @95% / 98% / 92% |
  | auth placeholder | muted @70% → `rgba(92,92,92,.7)` | `rgba(166,166,166,.7)` |
  | skeleton shimmer | raised @75% | raised @75% |

- **WCAG contrast of the design palette** (computed with the WCAG relative-luminance formula from the hex values above):
  - Muted on raised: 6.69:1 light / 6.46:1 dark.
  - Muted on sunken: 5.07:1 light / 8.09:1 dark.
  - Brand-ink on raised: 6.34:1 light / 6.40:1 dark.
  - **White on `--brand` #dc6444: 3.53:1.** This fails AA for the coach-hero body copy (18px/700 is just under the 18.66px bold large-text threshold) and for the 13px "Not now" button.
  - Surface separation is very low: raised vs canvas 1.23:1 light / 1.16:1 dark; tab bar vs canvas (dark) 1.34:1.

#### 2.2 Typography
- **Font.** Sora 400/500/600/700, from Google Fonts with `display=swap` (CSS L1).
  - `:root { font-family:'Sora',sans-serif; font-variant-numeric:tabular-nums }` (CSS L5). Tabular figures apply globally, not only to numbers.
  - Textareas use `font:400 11px/18px 'Sora'` (CSS L196, L316).
  - The render confirmed Sora loaded: `document.fonts.check('500 12px Sora') === true`.
- **Tailwind v4 Preflight effects**, verified in the render:
  - Default `line-height:1.5`, so an unspecified 12px renders 12/18.
  - `h1`–`h6` inherit size and **weight**. Headings without an explicit weight render at **400**: `.goal-entry h2`, `.session-card h3`, `.profile-hero h1`, `.resume-card h2`, `.nutrition-hero h2`, `.meal-top h3`, `.workout-history-summary h2`, `.summary-heading h2`.
  - `strong`/`b` are `bolder`, rendering at 700.
  - `small` is 80% (almost always overridden to 12px).
- **Type scale in use** (size/line-height, weight, tracking → where):

| Size | Weight | Tracking | Where |
|---|---|---|---|
| 46/54 | 500 | −1.2 | orphan `.metric-number` |
| 42 | 500 | −1 | stepper value, typed value |
| 38/41 | 500 | −1.2 | Home greeting |
| 37/42 | 500 | −.9 | auth headline |
| 34/39 | 500 | −.8 | resume headline, workout start, workout summary |
| 32/38 | 500 | −.8 | setup headline |
| 31/36 | 500 | −.7 | page headings (Training, Nutrition), workout review |
| 30 | 500 | — | feedback sent |
| 29/35 | 500 | −.7 | feedback step title, assessment section title |
| 28/34 | 500 | −.6 | check-in question, review intro, workout saved |
| 27/33 | 500 | −.6 | exercise name; check-in done (27/34); plate target 27 |
| 26 | 500 / 400 | — | rest countdown 26/29; empty-state h1 26; profile name 26 (400) |
| 25 | 500 | −.5 | subpage title; exercise-sheet h2 |
| 23 | 500 | −.5 | metric value, chart value, error h1, leave-sheet h2 |
| 22 | 500 | −.3 | sheet titles, training-empty h2; effort-summary 22/700 |
| 21/28 | 500 | −.3 | section titles; week-reward count; assessment stepper value |
| 20 | 500 / 400 | — | measurement value; resume-card h2 (400); workout-history h2 (400) |
| 19 | 400 | — | session-card h3, nutrition target h2 |
| 18/24–25 | 400 / 700 | −.3 / −.25 | goal card (400), coach hero body (700), logger set values (500), summary h2 (400), cal-ring number (700) |
| 17 | 500 / 700 | — | workout stat values (500); coach avatar initial (700) |
| 16 | 500 | — | finish-rating h2 |
| 15 | 700 | — | meal kcal, saved-session strong |
| 14 | 600 / 700 | — | **button labels (600)**, choice-tile label (600), check-in progress "3" (700), measurement stepper value |
| 13 | 400 / 700 | — | inputs (400), list titles in Home/You/plan (`strong` 13 = 700), coach buttons 13/600, meal food h3 13/400 |
| 12/18 | 400 / 600 / 700 | +.5 to +.8 on kickers | **everything else**: body copy, captions, labels, kickers, eyebrows (700, +.8), group labels (uppercase, +.8), tab labels (600), chips, list subtitles |
| 11/18 | 400 | — | textareas |

- Tracking tokens observed: −1.2, −1, −.9, −.8, −.7, −.6, −.5, −.4, −.3, −.25 (headlines) and +.5, +.6, +.7, +.8 (kickers and labels).

#### 2.3 Spacing, sizing and radii
- **Gutters and rhythm.**
  - Screen horizontal gutter 20 (16 at ≤389px). Sheet padding 12 20 28–32.
  - Card padding is mostly 15–20 (15 ×7, 18 ×10, 20 ×6).
  - Inter-card gap 12.
  - Section-title margins 31 above, 13 below.
  - Footer padding 13–18 / 20 / 24 + safe area.
- **`gap` values** (111 uses): 7 ×17, 12 ×15, 8 ×14, 5 ×12, 10 ×11, 6 ×11, 11 ×8, 9 ×7, 13 ×6, 4 ×3, plus single uses of 3, 16, 18, 20, 22, 23 and 24.
  - The practical scale is {4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 20, 24}. It is near-continuous; no 4/8 grid is used.
- **Control heights** (min-height 44 appears 28 times):
  - 44: hit-target floor, icon buttons, links.
  - 48: segmented control, numeric chips.
  - 50/52/54/56/58: secondary h50, primary h52, auth submit h54, timed control h56, hero CTAs h58.
  - 64: tab bar, stepper buttons.
  - List rows: 58 / 62 / 65 / 68 / 72 / 74 / 86.
- **Radii** (183 uses):
  - Circles `50%` ×60; pills `99px` ×51 / `999px` ×3.
  - Lists and photo slots 24 ×17; tiles 22 ×11; inputs 20 ×8; **sheets `32px 32px 0 0` ×8**; cards 26.
  - Others: 16 ×4 (numeric chips), 18 ×3, 27 ×2 (rest dock, hero skeleton), and 13, 14, 19, 21 and 25 once each.
  - Desktop frame 46.

#### 2.4 Shadows and surface recipes
- **R raised:** `var(--shadow)`, 49 uses.
- **S sunken:** `var(--inset)`, 54 uses. A soft concave well: a dark inner top shadow plus a 1px light inner bottom highlight. The highlight is at 55% white in light mode and only 5% in dark.
- **Special shadows:**

  | Element | Shadow |
  |---|---|
  | phone frame | `0 30px 80px rgba(0,0,0,.18)` |
  | tab bar | `0 14px 34px rgba(0,0,0,.22)` |
  | active tab | `0 3px 10px rgba(0,0,0,.18)` |
  | sheets | `0 14px 34px rgba(0,0,0,.22)` |
  | rest dock | `0 14px 34px rgba(0,0,0,.24)` |
  | rest-dock pulse | `0 14px 34px rgba(220,100,68,.28)` |
  | orange icon button | `0 6px 16px rgba(220,100,68,.27)` |
  | progress fill | `0 2px 4px rgba(0,0,0,.1)` |
  | completion halo | two spread rings |
  | sticky footers (upward fade) | `0 -14px 28px` / `0 -16px 28px` / `0 -18px 30px` in canvas colour |

- Other effects: the topbar fade (gradient + 4px blur); the photo caption gradient; the compare image filter `saturate(.75) brightness(.9)`.

#### 2.5 Icons (APP L3–42)
- A custom `Icon` component: inline SVG, `viewBox 0 0 24 24`, `fill:none`, `stroke:currentColor`, `strokeWidth:2`, round caps and joins. Default size 22; sizes used: 10–34.
- 29 names, with their exact geometry:

| name | SVG children |
|---|---|
| home | rect(3,3,7,7,rx2) rect(14,3,7,7,rx2) rect(3,14,7,7,rx2) rect(14,14,7,7,rx2) — a 4-tile grid, not a house |
| check | circle(12,12,r9) + path `m8 12 2.6 2.6L16.5 9` |
| training | path `M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12` (dumbbell) |
| food | path `M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M16 3v18M16 3c3 1 4 4 4 7h-4` (fork + knife) |
| user | circle(12,8,r4) + path `M4.5 21a7.5 7.5 0 0 1 15 0` |
| bolt | path `m13 2-8 12h7l-1 8 8-12h-7z` |
| scale | path `M5 7h14l1 14H4L5 7Z` + `M9 7a3 3 0 0 1 6 0M12 11v3` (kettlebell-like weight) |
| water | path `M12 2S5 10 5 15a7 7 0 0 0 14 0c0-5-7-13-7-13Z` |
| steps | two footprints `M8 13c-2 1-4 .4-5-1.5S3 7 5.5 6 10 8 10 10s-.5 2-2 3ZM16 18c2 1 4 .4 5-1.5s0-4.5-2.5-5.5-4.5 2-4.5 4 .5 2 2 3Z` + toes `M7 6V3M11 6l1-3M17 11V8M21 12l1-2` |
| arrow | path `m9 18 6-6-6-6` (chevron right; rotated 90/180 for down/back) |
| calendar | rect(3,5,18,16,rx3) + `M8 3v4M16 3v4M3 10h18` |
| clock | circle(12,12,r9) + `M12 7v5l3 2` |
| sun | circle(12,12,r4) + 8 rays `M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4` |
| moon | path `M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z` (unused) |
| plus | `M12 5v14M5 12h14` |
| minus | `M5 12h14` |
| flame | `M13 2s1 4-2 7c-2-2-3-3-3-3s-4 4-4 9a8 8 0 0 0 16 0c0-5-3-8-7-13Z` |
| camera | rect(3,6,18,14,rx3) + circle(12,13,r4) + `m8 6 1.5-2h5L16 6` |
| chart | `M4 19V9M10 19V5M16 19v-7M22 19V2` (4 vertical bars) |
| bell | `M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9` + `M10 21h4` |
| clipboard | rect(5,4,14,17,rx2) + `M9 4V2h6v2M9 10h6M9 14h6` |
| close | `m6 6 12 12M18 6 6 18` |
| list | `M9 6h11M9 12h11M9 18h11` + 3 circles r1 at (4,6) (4,12) (4,18) |
| play | `m8 5 11 7-11 7z` |
| calculator | rect(4,2,16,20,rx2) + `M8 6h8` + 9 dot-strokes `M8 11h.01…M16 19h.01` |
| undo | `M9 7 4 12l5 5` + `M20 17a8 8 0 0 0-16-5` |
| eye | `M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z` + circle(12,12,r2.5) |
| eyeOff | `m3 3 18 18` + `M10.5 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a16 16 0 0 1-2.1 2.8M6.6 6.6C3.6 8.4 2 12 2 12s3.5 6 10 6c1.7 0 3.2-.4 4.5-1` + `M9.9 9.9a3 3 0 0 0 4.2 4.2` |
| search | circle(11,11,r7) + `m20 20-4-4` |

- Text glyphs used as icons: "↔" (compare handle), "↑/↓" (measurement deltas), "−" (U+2212) in "−15 s" and "−2.5".

#### 2.6 Images and logos
Files in the prototype's `public/`:
- `dawnage-logo-black.png` and `dawnage-logo-white.png`: 872×120 RGBA. Rendered at 20px tall ≈ 145.3px wide. The wordmark is "DAWNAGE" in an italic heavy sans with a bird/arrow glyph.
- `progress-photo.png`: 960×1280, no alpha. A woman in side profile on a beige wall. It is reused for every photo.
- `favicon.png`: 96×96.
- The current app's `assets/wordmark.png` is 1643×226. That is the same 7.27:1 aspect ratio, and very likely the same artwork at higher resolution. The md5 hashes differ.

#### 2.7 Motion
- **5 keyframes** (CSS L187–188, L268, L296, L317):

| Keyframes | Definition | Used with |
|---|---|---|
| `question-in` | `from{opacity:0;transform:translateX(18px)} to{opacity:1;transform:translateX(0)}` | `.28s ease both` |
| `complete-pop` | `0%{scale(.65)} 60%{scale(1.08)} 100%{scale(1)}` | `.45s ease both` |
| `sheet-up` | `from{translateY(40px);opacity:.5} to{translateY(0);opacity:1}` | `.24s ease both` |
| `rest-pulse` | `0%,100%{scale(1)} 50%{scale(1.015); box-shadow:0 14px 34px rgba(220,100,68,.28)}` | `1.2s ease infinite` |
| `skeleton-shine` | `translateX(-100%)→translateX(100%)` | `1.3s ease infinite` |

- **14 `animation` declarations:**
  - `sheet-up` ×8: exercise-detail, leave, measurement, capture, stepper, workout, country and edit-profile sheets.
  - `question-in` ×2: `.question-stage`, `.review-stage`.
  - `complete-pop` ×1, `rest-pulse` ×1, `skeleton-shine` ×1.
  - `animation:none!important` ×1 under reduced motion.
- **18 `transition` declarations:**
  1. `.app` background .25s
  2. `.phone-shell` background/color .25s
  3. `.icon-button` transform .15s
  4. `.quick-actions button` transform .15s
  5. `.tabbar button` **all .2s** — the active pill grows from 49 to 104 wide and changes colour
  6. `.ritual-progress span` width .3s ease
  7. `.progress-dots button` all .2s (orphan)
  8. `.ritual-card` transform .22s ease
  9. `.ritual-card:after` all .2s
  10. `.choice-grid button` transform / background / color .16s
  11. `.macros svg` transform .2s
  12. `.feedback-progress span` width .25s
  13. `.toggle-row` knob transform .2s
  14. `.logger-progress` fill width .25s
  15. `.logger-set` all .2s — height 68→84→61, background, scale
  16. `.setup-progress` fill width .25s
  17. `.settings-toggle` knob transform .2s
  18. `transition:none!important` under reduced motion
- **JS-timed motion and behaviour:**
  - check-in choice confirm 400ms → advance
  - auto-advance to the next exercise 650ms
  - photo upload 700ms
  - undo toast 5000ms
  - press-and-hold repeat 130ms
  - workout clock, rest countdown and timed-set countdown: 1000ms ticks
- **`:active` states:** `transform:scale(.98)` on `.icon-button`, `.quick-actions button`, `.tabbar button`, `.primary` and `.choice-grid button` (CSS L35, L149). Secondary buttons, list rows and chips have **no** pressed state.
- **Static transforms:**
  - chevron rotations (90° / 180°)
  - ring rotations: mini-ring −25° (text counter-rotated +25°), cal-ring 20°/−20°, arcs 35°
  - pose-guide legs ±3°, guide scales 1.45 / 1.5
  - `.logger-set.done` scale .985
  - toggle knob `translateX(22px)`
  - `translate(-50%,-50%)` / `translateX(-50%)` centring
  - orphan `.bird` −8°
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` disables all transitions and animations and sets `scroll-behavior:auto` (CSS L208–210).

#### 2.8 Safe area and responsive rules
- **18 rules use `env(safe-area-inset-*)`** (CSS L320–321):
  - top: topbar padding-top 16+top; offline banner top 72+top; feedback-flow 92+top; assessment-section 25+top; checkin-flow 94+top; offline content shift 132+top; ≤499px entry/setup 20+top; workout-full 28+top.
  - bottom:
    - `.content` 156+bottom; tab bar 12+bottom; feedback-flow 148+bottom.
    - Five sticky footers (feedback, assessment, training, submit, workout-start) 24+bottom.
    - assessment-section 145+bottom; checkin-flow 170+bottom; reviewing 270+bottom; checkin-summary 190+bottom.
    - workout-full 170+bottom; workout-active 220+bottom.
    - rest dock 18+bottom; effort chips 116+bottom; undo toast 170+bottom.
    - entry/setup 48+bottom.
- **Media queries:**
  - `min-width:600px`: rounded device frame.
  - `max-width:389px`: 100vw shell, 16 gutters, tighter tab bar.
  - `prefers-reduced-motion`.
  - **`max-width:499px`**: full-bleed phone mode — `.app` background = canvas; shell `width:100%; height:100dvh`, no shadow, border or radius; entry/setup safe-area paddings; workout-full top inset.
- `html, body, #root { height:100%; overflow:hidden }`. Only inner `main` elements scroll, with hidden scrollbars. `* { -webkit-tap-highlight-color: transparent }` (CSS L6, L320).

### Inferences
- **Token mapping for React Native.** The 12 tokens map one-to-one onto a theme object. `--shadow` and `--inset` would need RN's `boxShadow` style, which supports `inset` on the New Architecture (RN ≥0.76, so RN 0.86 qualifies) — **to verify on device**. The current app uses only iOS `shadow*` props plus an Android `elevation` and a web `boxShadow` ([tokens.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/theme/tokens.ts)).
- **Precompute `color-mix()`** values as constants.
- **Line heights.** Default line-height 1.5 must be made explicit in RN, where the default differs. Use 12/18, 13/19.5, 14/21 and so on wherever CSS left it implicit.
- **Heading weight 400 is real.** Several "headings" render at 400 because of Preflight. The screenshots, not the class names, are the visual truth.
- **Sora in Expo** needs a font package (e.g. `@expo-google-fonts/sora`) and per-weight family names. RN does not synthesise `bolder`.
- **The icon set** is pure stroke SVG on a 24 grid, so it ports directly to `react-native-svg` (already installed).

### Gaps
- No design tokens were exported from Figma itself; the `.figma/` folder holds only scripts and `site.json`. Token values here come from CSS, not a Figma variables collection.
- Dark-mode `--brand` is not redefined, so it is the same #dc6444. Whether that was intended is unknown.
- **Haptics, sound and focus-ring styles are not specified.** Inputs set `outline:0` with no focus replacement.

---

## Q3 — Rendered screenshots of every screen and state (light + dark)

### Takeaway
Rendering succeeded on the first attempt. **270 PNGs** were captured (135 states × light/dark) at 390×844 CSS px with deviceScaleFactor 2 (780×1688 px images), plus "-full" captures of scrolling screens. Total size is 36 MB. All states were reached by clicking through the real UI. Two exceptions required a minimal patch to the copy (described below): the loading/empty/error states, and the dark theme for auth/setup. Offline was simulated by overriding `navigator.onLine` and dispatching the `offline` event.

### Cited Findings

#### 3.1 Method (reproducible)
1. **Copy.** `rsync` of the prototype (excluding `node_modules`) to `…/scratchpad/figma-render/`. The `pnpm-lock.yaml` was removed in the copy only, then `npm install` (44 packages).
   - `vite.config.ts` needed no stubs: `.figma/make/site.json` exists in the copy.
   - `npx vite build`, then `vite preview` served it at `127.0.0.1:5199`.
2. **Patch in the copy only** (`src/App.tsx` L830–839): three `useState` initialisers read URL params:
   - `?theme=dark` (theme)
   - `?entry=app` (skip auth for later batches)
   - `?state=loading|empty|error` (preview states, which have no UI trigger)
   
   Nothing else was changed. The original folder is untouched.
3. **Driver.** `puppeteer-core` was installed in `…/scratchpad/pptr/` and launched `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` headless.
   - Viewport `{width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}`.
   - Navigation used DOM clicks by visible text or selector. The set-row swipe used real touch events (`page.touchscreen`).
   - Each shot waited 550ms (800ms after completion animations) so `sheet-up` / `question-in` / `complete-pop` finish.
   - Shots of deliberately transient states were timed: `checkin-q1-confirming` at 110ms, `photos-capture-uploading` at about 180ms.
   - **"-full" captures** resize the viewport height to the scrolling `main`'s `scrollHeight` (the shell is `100dvh` at ≤499px). They show the whole scroll length with fixed elements at the bottom.
4. **Font.** Sora loaded from Google Fonts (`document.fonts.check` returned true).
5. **First-run issue.** The first light run failed at the verify step: triple-click did not clear a password field. It was fixed with Backspace and only the auth/setup batch was re-run. The stale file was deleted. The final runs reported 0 errors in both themes.

Scripts (scratchpad, may be cleared): `…/scratchpad/pptr/capture.js` and `…/scratchpad/pptr/measure.js`. Machine-readable indexes are saved alongside the PNGs: `screens/_manifest-light.json`, `_manifest-light-auth.json`, `_manifest-dark.json`.

#### 3.2 Screenshot index
All files are in [screens/](screens/). The "-full" rows show the full scroll length.

| # | Light | Dark | What it shows |
|---|---|---|---|
| 1 | [auth-signin-light.png](screens/auth-signin-light.png) | [auth-signin-dark.png](screens/auth-signin-dark.png) | Sign in (default auth mode) |
| 2 | [auth-signin-password-visible-light.png](screens/auth-signin-password-visible-light.png) | [auth-signin-password-visible-dark.png](screens/auth-signin-password-visible-dark.png) | Sign in with password typed and eye toggle switched to visible (eyeOff icon) |
| 3 | [auth-signin-errors-light.png](screens/auth-signin-errors-light.png) | [auth-signin-errors-dark.png](screens/auth-signin-errors-dark.png) | Sign in submitted empty: inline field errors (red small text) |
| 4 | [auth-create-light.png](screens/auth-create-light.png) | [auth-create-dark.png](screens/auth-create-dark.png) | Create account form (name, email, phone with country code, password, confirm) |
| 5 | [auth-create-light-full.png](screens/auth-create-light-full.png) | [auth-create-dark-full.png](screens/auth-create-dark-full.png) | Create account form (name, email, phone with country code, password, confirm) (full scroll length, 954px CSS) |
| 6 | [auth-country-sheet-light.png](screens/auth-country-sheet-light.png) | [auth-country-sheet-dark.png](screens/auth-country-sheet-dark.png) | Country code bottom sheet with search and list |
| 7 | [auth-create-mismatch-light.png](screens/auth-create-mismatch-light.png) | [auth-create-mismatch-dark.png](screens/auth-create-mismatch-dark.png) | Create account with mismatched confirm password: error under confirm field |
| 8 | [auth-create-mismatch-light-full.png](screens/auth-create-mismatch-light-full.png) | [auth-create-mismatch-dark-full.png](screens/auth-create-mismatch-dark-full.png) | Create account with mismatched confirm password: error under confirm field (full scroll length, 930px CSS) |
| 9 | [auth-verify-light.png](screens/auth-verify-light.png) | [auth-verify-dark.png](screens/auth-verify-dark.png) | Verify email state (numbered next-steps card + resend + demo verify button) |
| 10 | [auth-verify-resent-light.png](screens/auth-verify-resent-light.png) | [auth-verify-resent-dark.png](screens/auth-verify-resent-dark.png) | Verify email after tapping resend: green success notice |
| 11 | [setup-step1-light.png](screens/setup-step1-light.png) | [setup-step1-dark.png](screens/setup-step1-dark.png) | Setup step 1 of 3: choose a focus (nothing selected, Continue disabled, hint under button) |
| 12 | [setup-step1-selected-light.png](screens/setup-step1-selected-light.png) | [setup-step1-selected-dark.png](screens/setup-step1-selected-dark.png) | Setup step 1 with "Fat loss" selected (raised card, inverted icon disc, check) |
| 13 | [setup-step2-light.png](screens/setup-step2-light.png) | [setup-step2-dark.png](screens/setup-step2-dark.png) | Setup step 2 of 3: how it works (01/02/03 explainer card) |
| 14 | [setup-step3-light.png](screens/setup-step3-light.png) | [setup-step3-dark.png](screens/setup-step3-dark.png) | Setup step 3 of 3: Day 1 start choice (Start with a check-in selected) + timezone row |
| 15 | [setup-step3-wait-light.png](screens/setup-step3-wait-light.png) | [setup-step3-wait-dark.png](screens/setup-step3-wait-dark.png) | Setup step 3 with "Wait for my coach" selected and timezone toggled to Europe/London; CTA reads "Go to my Home" |
| 16 | [auth-forgot-light.png](screens/auth-forgot-light.png) | [auth-forgot-dark.png](screens/auth-forgot-dark.png) | Forgot password (email only) |
| 17 | [auth-forgot-sent-light.png](screens/auth-forgot-sent-light.png) | [auth-forgot-sent-dark.png](screens/auth-forgot-sent-dark.png) | Reset link sent confirmation (black check disc) |
| 18 | [auth-update-light.png](screens/auth-update-light.png) | [auth-update-dark.png](screens/auth-update-dark.png) | Choose a new password (new + confirm) |
| 19 | [auth-signin-updated-light.png](screens/auth-signin-updated-light.png) | [auth-signin-updated-dark.png](screens/auth-signin-updated-dark.png) | Back on sign in after password update: green "Your password has been updated." notice |
| 20 | [home-light.png](screens/home-light.png) | [home-dark.png](screens/home-dark.png) | Home (normal state), first viewport |
| 21 | [home-light-full.png](screens/home-light-full.png) | [home-dark-full.png](screens/home-dark-full.png) | Home (normal state), first viewport (full scroll length, 1840px CSS) |
| 22 | [home-scrolled-light.png](screens/home-scrolled-light.png) | [home-scrolled-dark.png](screens/home-scrolled-dark.png) | Home scrolled ~520px: topbar fade over coach note / training card |
| 23 | [home-loading-light.png](screens/home-loading-light.png) | [home-loading-dark.png](screens/home-loading-dark.png) | Home preview state: loading |
| 24 | [training-loading-light.png](screens/training-loading-light.png) | [training-loading-dark.png](screens/training-loading-dark.png) | Training preview state: loading |
| 25 | [home-empty-light.png](screens/home-empty-light.png) | [home-empty-dark.png](screens/home-empty-dark.png) | Home preview state: empty |
| 26 | [training-empty-light.png](screens/training-empty-light.png) | [training-empty-dark.png](screens/training-empty-dark.png) | Training preview state: empty |
| 27 | [home-error-light.png](screens/home-error-light.png) | [home-error-dark.png](screens/home-error-dark.png) | Home preview state: error |
| 28 | [training-error-light.png](screens/training-error-light.png) | [training-error-dark.png](screens/training-error-dark.png) | Training preview state: error |
| 29 | [home-offline-light.png](screens/home-offline-light.png) | [home-offline-dark.png](screens/home-offline-dark.png) | Home while offline: black pill banner under the topbar, content pushed down |
| 30 | [checkin-offline-light.png](screens/checkin-offline-light.png) | [checkin-offline-dark.png](screens/checkin-offline-dark.png) | Check-in question while offline (banner + pushed content) |
| 31 | [checkin-q1-energy-light.png](screens/checkin-q1-energy-light.png) | [checkin-q1-energy-dark.png](screens/checkin-q1-energy-dark.png) | Check-in question 1 of 8 (energy): stacked cards, 2x2 choice grid with low/high hints |
| 32 | [checkin-q1-confirming-light.png](screens/checkin-q1-confirming-light.png) | [checkin-q1-confirming-dark.png](screens/checkin-q1-confirming-dark.png) | Check-in choice tapped: selected tile inverts, card scales .98 and lifts 3px during the 400ms confirm |
| 33 | [checkin-q2-sleep-light.png](screens/checkin-q2-sleep-light.png) | [checkin-q2-sleep-dark.png](screens/checkin-q2-sleep-dark.png) | Check-in question 2 (sleep) with Back link |
| 34 | [checkin-resume-light.png](screens/checkin-resume-light.png) | [checkin-resume-dark.png](screens/checkin-resume-dark.png) | Check-in resume view (draft with 3 answers): Continue check-in / Start again |
| 35 | [checkin-q4-hunger-light.png](screens/checkin-q4-hunger-light.png) | [checkin-q4-hunger-dark.png](screens/checkin-q4-hunger-dark.png) | Check-in question 4 (hunger) |
| 36 | [checkin-q5-digestion-light.png](screens/checkin-q5-digestion-light.png) | [checkin-q5-digestion-dark.png](screens/checkin-q5-digestion-dark.png) | Check-in question 5 (digestion) — compact grid, no low/high hints |
| 37 | [checkin-q6-training-light.png](screens/checkin-q6-training-light.png) | [checkin-q6-training-dark.png](screens/checkin-q6-training-dark.png) | Check-in question 6 (did you train) — compact grid |
| 38 | [checkin-q7-nutrition-light.png](screens/checkin-q7-nutrition-light.png) | [checkin-q7-nutrition-dark.png](screens/checkin-q7-nutrition-dark.png) | Check-in question 7 (nutrition adherence) |
| 39 | [checkin-numbers-light.png](screens/checkin-numbers-light.png) | [checkin-numbers-dark.png](screens/checkin-numbers-dark.png) | Check-in step 8: "Your numbers" list (weight, steps, water, calories) + All same as last time |
| 40 | [checkin-numbers-light-full.png](screens/checkin-numbers-light-full.png) | [checkin-numbers-dark-full.png](screens/checkin-numbers-dark-full.png) | Check-in step 8: "Your numbers" list (weight, steps, water, calories) + All same as last time (full scroll length, 984px CSS) |
| 41 | [checkin-metric-sheet-light.png](screens/checkin-metric-sheet-light.png) | [checkin-metric-sheet-dark.png](screens/checkin-metric-sheet-dark.png) | Metric stepper sheet (Morning weight) with 64px round −/+ and big value well |
| 42 | [checkin-metric-typing-light.png](screens/checkin-metric-typing-light.png) | [checkin-metric-typing-dark.png](screens/checkin-metric-typing-dark.png) | Metric sheet in "Type it" mode (number input) |
| 43 | [checkin-review-light.png](screens/checkin-review-light.png) | [checkin-review-dark.png](screens/checkin-review-dark.png) | Check-in review: grouped answer pills + sticky submit footer |
| 44 | [checkin-review-light-full.png](screens/checkin-review-light-full.png) | [checkin-review-dark-full.png](screens/checkin-review-dark-full.png) | Check-in review: grouped answer pills + sticky submit footer (full scroll length, 1112px CSS) |
| 45 | [checkin-review-offline-light.png](screens/checkin-review-offline-light.png) | [checkin-review-offline-dark.png](screens/checkin-review-offline-dark.png) | Check-in review while offline: footer reads "Saved on this device" with clock icon |
| 46 | [checkin-done-light.png](screens/checkin-done-light.png) | [checkin-done-dark.png](screens/checkin-done-dark.png) | Check-in submitted: "Day 12 recorded" with pop-in completion mark + coral halo rings |
| 47 | [checkin-done-light-full.png](screens/checkin-done-light-full.png) | [checkin-done-dark-full.png](screens/checkin-done-dark-full.png) | Check-in submitted: "Day 12 recorded" with pop-in completion mark + coral halo rings (full scroll length, 1053px CSS) |
| 48 | [checkin-recorded-light.png](screens/checkin-recorded-light.png) | [checkin-recorded-dark.png](screens/checkin-recorded-dark.png) | Check-in tab revisited after submit: "Today is recorded." summary |
| 49 | [checkin-recorded-light-full.png](screens/checkin-recorded-light-full.png) | [checkin-recorded-dark-full.png](screens/checkin-recorded-dark-full.png) | Check-in tab revisited after submit: "Today is recorded." summary (full scroll length, 1053px CSS) |
| 50 | [checkin-history-light.png](screens/checkin-history-light.png) | [checkin-history-dark.png](screens/checkin-history-dark.png) | Check-in history: month calendar with marked days + past days list |
| 51 | [checkin-history-light-full.png](screens/checkin-history-light-full.png) | [checkin-history-dark-full.png](screens/checkin-history-dark-full.png) | Check-in history: month calendar with marked days + past days list (full scroll length, 1009px CSS) |
| 52 | [checkin-history-record-light.png](screens/checkin-history-record-light.png) | [checkin-history-record-dark.png](screens/checkin-history-record-dark.png) | Read-only past check-in record |
| 53 | [checkin-history-record-light-full.png](screens/checkin-history-record-light-full.png) | [checkin-history-record-dark-full.png](screens/checkin-history-record-dark-full.png) | Read-only past check-in record (full scroll length, 977px CSS) |
| 54 | [training-plan-light.png](screens/training-plan-light.png) | [training-plan-dark.png](screens/training-plan-dark.png) | Training tab — Plan segment: plan day cards |
| 55 | [training-plan-light-full.png](screens/training-plan-light-full.png) | [training-plan-dark-full.png](screens/training-plan-dark-full.png) | Training tab — Plan segment: plan day cards (full scroll length, 935px CSS) |
| 56 | [training-history-light.png](screens/training-history-light.png) | [training-history-dark.png](screens/training-history-dark.png) | Training tab — History segment: grouped past workouts |
| 57 | [training-workout-summary-light.png](screens/training-workout-summary-light.png) | [training-workout-summary-dark.png](screens/training-workout-summary-dark.png) | Past workout summary (stats, exercises, effort) |
| 58 | [training-workout-summary-light-full.png](screens/training-workout-summary-light-full.png) | [training-workout-summary-dark-full.png](screens/training-workout-summary-dark-full.png) | Past workout summary (stats, exercises, effort) (full scroll length, 1077px CSS) |
| 59 | [training-day-detail-light.png](screens/training-day-detail-light.png) | [training-day-detail-dark.png](screens/training-day-detail-dark.png) | Plan day detail: coach note + exercise list + sticky Start session |
| 60 | [training-day-detail-light-full.png](screens/training-day-detail-light-full.png) | [training-day-detail-dark-full.png](screens/training-day-detail-dark-full.png) | Plan day detail: coach note + exercise list + sticky Start session (full scroll length, 1046px CSS) |
| 61 | [training-exercise-sheet-light.png](screens/training-exercise-sheet-light.png) | [training-exercise-sheet-dark.png](screens/training-exercise-sheet-dark.png) | Exercise detail bottom sheet (prescription grid, coach notes, demo, last time) |
| 62 | [workout-start-light.png](screens/workout-start-light.png) | [workout-start-dark.png](screens/workout-start-dark.png) | Workout start: plan preview + coach note + sticky Start |
| 63 | [workout-start-light-full.png](screens/workout-start-light-full.png) | [workout-start-dark-full.png](screens/workout-start-dark-full.png) | Workout start: plan preview + coach note + sticky Start (full scroll length, 990px CSS) |
| 64 | [workout-active-light.png](screens/workout-active-light.png) | [workout-active-dark.png](screens/workout-active-dark.png) | Workout logger active: exercise 1 (warm-up W row + current set highlighted) |
| 65 | [workout-active-light-full.png](screens/workout-active-light-full.png) | [workout-active-dark-full.png](screens/workout-active-dark-full.png) | Workout logger active: exercise 1 (warm-up W row + current set highlighted) (full scroll length, 1293px CSS) |
| 66 | [workout-edit-weight-light.png](screens/workout-edit-weight-light.png) | [workout-edit-weight-dark.png](screens/workout-edit-weight-dark.png) | Set editor sheet for weight (−/+ 2.5 kg, Use BW, Type it) |
| 67 | [workout-rest-light.png](screens/workout-rest-light.png) | [workout-rest-dark.png](screens/workout-rest-dark.png) | After completing the warm-up: rest dock (ring, countdown, −15/+15/Skip) + effort chips |
| 68 | [workout-rest-ready-light.png](screens/workout-rest-ready-light.png) | [workout-rest-ready-dark.png](screens/workout-rest-ready-dark.png) | Rest finished: dock pulses, ring fills coral, "TIME FOR SET 2" |
| 69 | [workout-undo-toast-light.png](screens/workout-undo-toast-light.png) | [workout-undo-toast-dark.png](screens/workout-undo-toast-dark.png) | Swiped a set row left: set removed + Undo toast |
| 70 | [workout-overview-sheet-light.png](screens/workout-overview-sheet-light.png) | [workout-overview-sheet-dark.png](screens/workout-overview-sheet-dark.png) | Workout overview sheet (exercise list + Add an exercise) |
| 71 | [workout-add-sheet-light.png](screens/workout-add-sheet-light.png) | [workout-add-sheet-dark.png](screens/workout-add-sheet-dark.png) | Add an exercise sheet |
| 72 | [workout-notes-sheet-light.png](screens/workout-notes-sheet-light.png) | [workout-notes-sheet-dark.png](screens/workout-notes-sheet-dark.png) | Coach notes sheet |
| 73 | [workout-demo-sheet-light.png](screens/workout-demo-sheet-light.png) | [workout-demo-sheet-dark.png](screens/workout-demo-sheet-dark.png) | Demo sheet (placeholder video area) |
| 74 | [workout-plates-sheet-light.png](screens/workout-plates-sheet-light.png) | [workout-plates-sheet-dark.png](screens/workout-plates-sheet-dark.png) | Plate calculator sheet (target load, bar choice, plate drawing) |
| 75 | [workout-options-sheet-light.png](screens/workout-options-sheet-light.png) | [workout-options-sheet-dark.png](screens/workout-options-sheet-dark.png) | Exercise options sheet (auto-start rest toggle, replace, remove) |
| 76 | [workout-replace-sheet-light.png](screens/workout-replace-sheet-light.png) | [workout-replace-sheet-dark.png](screens/workout-replace-sheet-dark.png) | Replace exercise sheet (coach-approved alternatives) |
| 77 | [workout-best-light.png](screens/workout-best-light.png) | [workout-best-dark.png](screens/workout-best-dark.png) | Exercise 2 (RDL) after completing set 1 above last time: "Best yet" tag + rest dock |
| 78 | [workout-best-light-full.png](screens/workout-best-light-full.png) | [workout-best-dark-full.png](screens/workout-best-dark-full.png) | Exercise 2 (RDL) after completing set 1 above last time: "Best yet" tag + rest dock (full scroll length, 1134px CSS) |
| 79 | [workout-timed-light.png](screens/workout-timed-light.png) | [workout-timed-dark.png](screens/workout-timed-dark.png) | Timed exercise (Wall sit): "Timed/exercise" + "45 sec" cells and Start 45 s timer button |
| 80 | [workout-timed-running-light.png](screens/workout-timed-running-light.png) | [workout-timed-running-dark.png](screens/workout-timed-running-dark.png) | Timed exercise running: coral "Stop timer" button, seconds counting down |
| 81 | [workout-review-light.png](screens/workout-review-light.png) | [workout-review-dark.png](screens/workout-review-dark.png) | Review workout before finishing (completed vs incomplete per exercise) |
| 82 | [workout-review-light-full.png](screens/workout-review-light-full.png) | [workout-review-dark-full.png](screens/workout-review-dark-full.png) | Review workout before finishing (completed vs incomplete per exercise) (full scroll length, 905px CSS) |
| 83 | [workout-summary-light.png](screens/workout-summary-light.png) | [workout-summary-dark.png](screens/workout-summary-dark.png) | Session complete summary: stats, best, 1–10 effort rating, Save |
| 84 | [workout-saved-offline-light.png](screens/workout-saved-offline-light.png) | [workout-saved-offline-dark.png](screens/workout-saved-offline-dark.png) | Workout saved while offline: "Saved on this device" + local status pill |
| 85 | [workout-saved-light.png](screens/workout-saved-light.png) | [workout-saved-dark.png](screens/workout-saved-dark.png) | Workout saved and synced receipt |
| 86 | [training-resume-banner-light.png](screens/training-resume-banner-light.png) | [training-resume-banner-dark.png](screens/training-resume-banner-dark.png) | Training tab after closing an unsaved workout: resume banner |
| 87 | [training-resume-banner-light-full.png](screens/training-resume-banner-light-full.png) | [training-resume-banner-dark-full.png](screens/training-resume-banner-dark-full.png) | Training tab after closing an unsaved workout: resume banner (full scroll length, 1021px CSS) |
| 88 | [nutrition-light.png](screens/nutrition-light.png) | [nutrition-dark.png](screens/nutrition-dark.png) | Nutrition tab: calorie ring hero, meals, daily total, supplements, coach note |
| 89 | [nutrition-light-full.png](screens/nutrition-light-full.png) | [nutrition-dark-full.png](screens/nutrition-dark-full.png) | Nutrition tab: calorie ring hero, meals, daily total, supplements, coach note (full scroll length, 1618px CSS) |
| 90 | [nutrition-meal-expanded-light.png](screens/nutrition-meal-expanded-light.png) | [nutrition-meal-expanded-dark.png](screens/nutrition-meal-expanded-dark.png) | Nutrition with Breakfast expanded (ingredient rows, chevron rotated 90deg) |
| 91 | [nutrition-meal-expanded-light-full.png](screens/nutrition-meal-expanded-light-full.png) | [nutrition-meal-expanded-dark-full.png](screens/nutrition-meal-expanded-dark-full.png) | Nutrition with Breakfast expanded (ingredient rows, chevron rotated 90deg) (full scroll length, 1813px CSS) |
| 92 | [you-light.png](screens/you-light.png) | [you-dark.png](screens/you-dark.png) | You tab: profile hero + grouped list (Coaching, Progress, Account) + Sign out + version |
| 93 | [you-light-full.png](screens/you-light-full.png) | [you-dark-full.png](screens/you-dark-full.png) | You tab: profile hero + grouped list (Coaching, Progress, Account) + Sign out + version (full scroll length, 1102px CSS) |
| 94 | [feedback-list-light.png](screens/feedback-list-light.png) | [feedback-list-dark.png](screens/feedback-list-dark.png) | Weekly feedback landing: start CTA + past weeks list |
| 95 | [feedback-step1-light.png](screens/feedback-step1-light.png) | [feedback-step1-dark.png](screens/feedback-step1-dark.png) | Weekly feedback step 1 of 5 (Weekly overview): textareas + sticky Back/Continue |
| 96 | [feedback-step2-light.png](screens/feedback-step2-light.png) | [feedback-step2-dark.png](screens/feedback-step2-dark.png) | Weekly feedback step 2 (Nutrition): Yes/No chips (one selected) + textareas |
| 97 | [feedback-step2-light-full.png](screens/feedback-step2-light-full.png) | [feedback-step2-dark-full.png](screens/feedback-step2-dark-full.png) | Weekly feedback step 2 (Nutrition): Yes/No chips (one selected) + textareas (full scroll length, 1191px CSS) |
| 98 | [feedback-step3-light.png](screens/feedback-step3-light.png) | [feedback-step3-dark.png](screens/feedback-step3-dark.png) | Weekly feedback step 3 (Training) |
| 99 | [feedback-step3-light-full.png](screens/feedback-step3-light-full.png) | [feedback-step3-dark-full.png](screens/feedback-step3-dark-full.png) | Weekly feedback step 3 (Training) (full scroll length, 1216px CSS) |
| 100 | [feedback-step4-light.png](screens/feedback-step4-light.png) | [feedback-step4-dark.png](screens/feedback-step4-dark.png) | Weekly feedback step 4 (Wellbeing): 1–10 number chips with 7 selected |
| 101 | [feedback-step4-light-full.png](screens/feedback-step4-light-full.png) | [feedback-step4-dark-full.png](screens/feedback-step4-dark-full.png) | Weekly feedback step 4 (Wellbeing): 1–10 number chips with 7 selected (full scroll length, 874px CSS) |
| 102 | [feedback-step5-light.png](screens/feedback-step5-light.png) | [feedback-step5-dark.png](screens/feedback-step5-dark.png) | Weekly feedback step 5 (Feedback): CTA becomes "Review answers" |
| 103 | [feedback-leave-sheet-light.png](screens/feedback-leave-sheet-light.png) | [feedback-leave-sheet-dark.png](screens/feedback-leave-sheet-dark.png) | Leave weekly feedback? sheet (Keep draft / Discard draft) |
| 104 | [feedback-review-light.png](screens/feedback-review-light.png) | [feedback-review-dark.png](screens/feedback-review-dark.png) | Weekly feedback review: per-step cards with Edit links + Send to coach |
| 105 | [feedback-review-light-full.png](screens/feedback-review-light-full.png) | [feedback-review-dark-full.png](screens/feedback-review-dark-full.png) | Weekly feedback review: per-step cards with Edit links + Send to coach (full scroll length, 2109px CSS) |
| 106 | [feedback-sent-light.png](screens/feedback-sent-light.png) | [feedback-sent-dark.png](screens/feedback-sent-dark.png) | Weekly feedback sent confirmation |
| 107 | [measurements-light.png](screens/measurements-light.png) | [measurements-dark.png](screens/measurements-dark.png) | Measurements: Daily/Weekly/Monthly segment, weight line chart, measurement grid, history |
| 108 | [measurements-light-full.png](screens/measurements-light-full.png) | [measurements-dark-full.png](screens/measurements-dark-full.png) | Measurements: Daily/Weekly/Monthly segment, weight line chart, measurement grid, history (full scroll length, 1375px CSS) |
| 109 | [measurements-monthly-light.png](screens/measurements-monthly-light.png) | [measurements-monthly-dark.png](screens/measurements-monthly-dark.png) | Measurements in Monthly range with chart point 3 selected (r=7, value in header) |
| 110 | [measurements-sheet-light.png](screens/measurements-sheet-light.png) | [measurements-sheet-dark.png](screens/measurements-sheet-dark.png) | Add measurements sheet (5 cm steppers) |
| 111 | [photos-light.png](screens/photos-light.png) | [photos-dark.png](screens/photos-dark.png) | Progress photos: 2x2 pose grid (2 filled, 2 empty with pose guide) + tip card |
| 112 | [photos-light-full.png](screens/photos-light-full.png) | [photos-dark-full.png](screens/photos-dark-full.png) | Progress photos: 2x2 pose grid (2 filled, 2 empty with pose guide) + tip card (full scroll length, 982px CSS) |
| 113 | [photos-capture-choose-light.png](screens/photos-capture-choose-light.png) | [photos-capture-choose-dark.png](screens/photos-capture-choose-dark.png) | Capture sheet: pose guide + Take photo / Choose from library |
| 114 | [photos-capture-preview-light.png](screens/photos-capture-preview-light.png) | [photos-capture-preview-dark.png](screens/photos-capture-preview-dark.png) | Capture sheet preview: photo with pose overlay + Use this photo / Retake |
| 115 | [photos-capture-uploading-light.png](screens/photos-capture-uploading-light.png) | [photos-capture-uploading-dark.png](screens/photos-capture-uploading-dark.png) | Capture sheet uploading overlay (74% bar) |
| 116 | [photos-capture-uploaded-light.png](screens/photos-capture-uploaded-light.png) | [photos-capture-uploaded-dark.png](screens/photos-capture-uploaded-dark.png) | Capture sheet uploaded overlay (white check disc) |
| 117 | [photos-viewer-light.png](screens/photos-viewer-light.png) | [photos-viewer-dark.png](screens/photos-viewer-dark.png) | Full-screen photo viewer (black), date arrows |
| 118 | [photos-compare-light.png](screens/photos-compare-light.png) | [photos-compare-dark.png](screens/photos-compare-dark.png) | Photo viewer compare mode: before/after split with handle + range slider |
| 119 | [profile-light.png](screens/profile-light.png) | [profile-dark.png](screens/profile-dark.png) | Profile: Basic details + Assessment groups, assessment link, Sign out |
| 120 | [profile-light-full.png](screens/profile-light-full.png) | [profile-dark-full.png](screens/profile-dark-full.png) | Profile: Basic details + Assessment groups, assessment link, Sign out (full scroll length, 1134px CSS) |
| 121 | [profile-edit-sheet-light.png](screens/profile-edit-sheet-light.png) | [profile-edit-sheet-dark.png](screens/profile-edit-sheet-dark.png) | Edit full name sheet |
| 122 | [profile-signout-sheet-light.png](screens/profile-signout-sheet-light.png) | [profile-signout-sheet-dark.png](screens/profile-signout-sheet-dark.png) | Sign out? confirmation sheet |
| 123 | [settings-light.png](screens/settings-light.png) | [settings-dark.png](screens/settings-dark.png) | Settings: reminders card (daily on, weekly off), appearance segment, version |
| 124 | [settings-permission-sheet-light.png](screens/settings-permission-sheet-light.png) | [settings-permission-sheet-dark.png](screens/settings-permission-sheet-dark.png) | Turn on reminders? permission explainer sheet |
| 125 | [settings-reminders-on-light.png](screens/settings-reminders-on-light.png) | [settings-reminders-on-dark.png](screens/settings-reminders-on-dark.png) | Settings with both reminders on (Change time links) |
| 126 | [assessment-overview-light.png](screens/assessment-overview-light.png) | [assessment-overview-dark.png](screens/assessment-overview-dark.png) | Coaching assessment overview: progress card + 10 sections list |
| 127 | [assessment-overview-light-full.png](screens/assessment-overview-light-full.png) | [assessment-overview-dark-full.png](screens/assessment-overview-dark-full.png) | Coaching assessment overview: progress card + 10 sections list (full scroll length, 1085px CSS) |
| 128 | [assessment-section1-light.png](screens/assessment-section1-light.png) | [assessment-section1-dark.png](screens/assessment-section1-dark.png) | Assessment section 1 (Your Basic Details): textareas + chips, sticky Back/Save and continue |
| 129 | [assessment-section1-light-full.png](screens/assessment-section1-light-full.png) | [assessment-section1-dark-full.png](screens/assessment-section1-dark-full.png) | Assessment section 1 (Your Basic Details): textareas + chips, sticky Back/Save and continue (full scroll length, 1039px CSS) |
| 130 | [assessment-leave-sheet-light.png](screens/assessment-leave-sheet-light.png) | [assessment-leave-sheet-dark.png](screens/assessment-leave-sheet-dark.png) | Keep your answers? sheet after unsaved change |
| 131 | [assessment-section3-light.png](screens/assessment-section3-light.png) | [assessment-section3-dark.png](screens/assessment-section3-dark.png) | Assessment section 3 (Your Goals): chips, text, stepper, 1–10 scale |
| 132 | [assessment-section3-light-full.png](screens/assessment-section3-light-full.png) | [assessment-section3-dark-full.png](screens/assessment-section3-dark-full.png) | Assessment section 3 (Your Goals): chips, text, stepper, 1–10 scale (full scroll length, 966px CSS) |
| 133 | [assessment-section4-light.png](screens/assessment-section4-light.png) | [assessment-section4-dark.png](screens/assessment-section4-dark.png) | Assessment section 4 (Lifestyle Commitment): stepper + chips + text |
| 134 | [assessment-summary-light.png](screens/assessment-summary-light.png) | [assessment-summary-dark.png](screens/assessment-summary-dark.png) | Assessment answer summary (10 numbered cards with Edit) |
| 135 | [assessment-summary-light-full.png](screens/assessment-summary-light-full.png) | [assessment-summary-dark-full.png](screens/assessment-summary-dark-full.png) | Assessment answer summary (10 numbered cards with Edit) (full scroll length, 3011px CSS) |

#### 3.3 Visual style, from viewing samples
Viewed: home light/dark full, check-in q1, check-in review, check-in done full, metric sheet dark, training plan, workout rest, workout best dark, nutrition full, measurements, photos, setup step 1, feedback step 2, auth sign-in.

**Light theme.**
- A flat light-grey canvas (#e8e8e8) carries pure-white cards with large radii (26) and very soft, wide shadows that read as a gentle float.
- Interactive wells (inputs, choice tiles, the week strip, segmented tracks, quick-action stadiums) are slightly darker grey (#e0e0e0) and look **pressed into** the surface. The faint top inner shadow plus the bottom highlight give a soft-UI / neumorphic effect.
- Selection inverts a well to solid black with white text (check-in tiles, chips, segmented active state = white raised pill).
- The **only colour** is the coral #dc6444. It appears as:
  - the big coach-message card (white bold centred text, decorative concentric rings bleeding off the top-right corner, a black "R" avatar notched into the top edge with a canvas-coloured ring)
  - the orange bolt button and the "today" plus marker
  - the latest chart point, the rest-timer arc, the active tab icon and the "Best yet" tag
  - darker coral (#a3401f) for uppercase kickers and text links
- Primary CTAs are full-width black pills with white 14px/600 labels. Secondary CTAs are white pills.
- Headlines are large, light (500) and tightly tracked. Everything else is small 12px grey text, which reads as calm but very small at arm's length.
- The bottom tab bar is a dark-grey floating capsule with white outline icons. The active tab becomes a white capsule with a coral icon and a bold label.

**Dark theme.**
- Near-black canvas (#151515); cards are charcoal (#232323) with heavy black drop shadows.
- Wells become almost pure black (#0b0b0b) with deep inner shadows, so they look carved in.
- **Primary buttons invert to off-white with near-black text.** Avatars and selected states invert to white.
- Coral stays the same fill. Coral text lightens to #f08a6c. The tab bar is #2e2e2e with the same white active capsule.
- The current workout set is a dark rust-brown (#3a2019).

**Rendering defects visible in the shots:**
- The tab bar covers the Submit / Continue / Start-session footers.
- Effort chips overlap "Add set".
- The completion halo crowds the "Day 12" pill.
- The "Add measurements" link sits higher than its section title.
- Calendar day circles are slightly elliptical.

### Inferences
- The screenshots, together with the CSS values in Q1/Q2, are enough to rebuild each screen without reopening the prototype.
- Where a screenshot and a class name disagree (for example a heading's weight), the screenshot wins.
- The "-full" captures are the best reference for vertical rhythm. The viewport captures are the reference for what fits above the fold on a 390×844 device. Note that the 2× captures have zero safe-area insets: on a real iPhone, add about 47–59pt at the top and 34pt at the bottom.

### Gaps
- **Not captured:**
  - Hover states (none exist).
  - Mid-animation frames other than the two timed captures.
  - The Settings → Appearance live switch. The dark set covers its result.
  - The "Match device" option.
  - Country search filtering.
  - Typed values in check-in "Type it" mode.
  - Measurement Daily range.
  - Training History → other rows.
  - Assessment sections 2 and 5–10. They use the same field kinds as the captured sections 1, 3 and 4.
- **Safe-area behaviour cannot be screenshot faithfully.** The prototype lacks `viewport-fit=cover`, so `env()` was 0.

---

## Q4 — Gap analysis against the current Expo app

### Takeaway
Every design screen has a counterpart route in the current app, so this is a **re-skin plus several behaviour changes**, not a greenfield build. The biggest conflicts are:
1. **The check-in data model.** The design uses 4-word choices; the backend stores 1–10 integers plus sleep hours and macros.
2. **The design-system rules in the app's DESIGN.md.**
   - 14pt text floor vs 12px everywhere.
   - Native tabs / Liquid Glass vs a custom floating tab bar.
   - Flat cards and no dark-mode shadows vs the design's neumorphic shadows and wells.
   - The contrast rule vs white-on-#dc6444.
3. **Missing platform features.** The design omits health import, account deletion, privacy, the update gate, outbox states and multi-day logic, all of which the app already ships.

### Cited Findings

#### 4.1 Current app baseline
- **Routes.**
  - Tabs `(tabs)/index`, `check-in`, `plans`, `nutrition`, `more`.
  - Stack screens: `daily-check-in`, `logger`, `logs`, `measurements`, `media`, `onboarding`, `profile`, `settings`, `weekly-feedback`.
  - Auth: `login`, `reset-password`; plus `health-access` ([app/](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/app); DESIGN L508–530).
- **Tabs.** Expo Router `NativeTabs` with SF Symbols (`house`, `checkmark.circle`, `dumbbell`, `fork.knife`, `person.crop.circle`), a check-in "•" badge and Liquid Glass ([AppTabs.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/components/navigation/AppTabs.tsx) L10–42).
- **Theme.**
  - Light: canvas `#F2F2F7`, card `#FFFFFF`, primary text-coral `#C2302A`, fill `#D6362C`, foreground `#1D1D1F`.
  - Dark: background `#0B0B0C`, card `#131416`, primary `#F04E45`.
  - Fonts: SF Pro on iOS, Inter elsewhere.
  - Type floor 14 (caption 14/20, body 17/24, h1 28/34, display 34/40, all weight 600 for headings). Radii: card 24, sheet 28, button 14.
  - Shadows: card `0 2 10 rgba(0,0,0,.04)` in light only; none in dark.
  - Motion tokens: press scale .97, durations 120–500 ms.
  - Sources: [colors.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/theme/colors.ts), [tokens.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/theme/tokens.ts).
- **DESIGN.md rules that conflict with the design** (DESIGN L280–346, L403, L416, L459, L491–500):
  - "The Fourteen Floor Rule": nothing readable below 14pt.
  - "The Fill-or-Text Rule": white only on the fill tier.
  - "Flat-by-Default": only the hero card is raised.
  - "Don't add shadows in dark mode."
  - "The Glass Is Native Rule": translucency only from the native tab bar.
  - "Never a card inside a card."
  - Sheets must have a visible close button.
  - "Don't use gesture-only actions."
  - "Don't animate layout properties or loop animations."
  - "No hex value outside `src/theme/`", enforced by `npm run verify:ui`.

#### 4.2 Screen-by-screen mapping
| Design screen | Existing route / feature / components | What changes |
|---|---|---|
| AuthScreen (6 modes, country sheet) | `app/(auth)/login.tsx` (428 lines; sign in, sign up, forgot, verify with resend countdown), `reset-password.tsx`, `components/auth/CountryPicker.tsx` | Restyle to the eyebrow/headline/line copy. The design adds **phone at sign-up**, **confirm password** and a **"Reset link sent" screen**. Drop the demo "I’ve verified" button: verification comes back via deep link. Keep the resend countdown (DESIGN L795–799). |
| SetupFlow (3 steps) | `app/(app)/onboarding.tsx`, `features/onboarding/` (`SetupStage`, `useSetupController`, `setup-model`), `components/onboarding/TimezonePicker.tsx`, `VideoStep.tsx` | Same three concepts (focus, rhythm, start choice + timezone; DESIGN L801–806). Restyle the option cards and add the step progress header. The timezone row must open the real `TimezonePicker`, not toggle. |
| Home | `(tabs)/index.tsx` + `features/home/` (`TodayBrief`, `NextSessionCard`, `WeekRecordStrip`, `weekly-recap-card`, `ProgressSummary`, `RecentRecord`, `WeeklyReflection`), `features/program/ProgramWelcome` | **New widgets:** sessions-this-week goal card, 4 quick-action stadiums, coral coach-message hero, steps ring card, weight mini-bars, weekly arcs legend. **Keep but restyle:** the next session card, week strip (it needs 5 record states, not done/miss/today) and assessment row. The design drops the `resolveTodayAction` single next action, pending/blocked strip, program-welcome/waiting variants, weekly reflection prompt, pull-to-refresh and per-block error states (DESIGN L538–556). |
| Check-in (cards → numbers → review → done; resume) | Tab hub `(tabs)/check-in` → `CheckInHub`; editor `daily-check-in` → `CheckInEditorScreen`, `useCheckInEditor`, `components/checkin/*` (4 stages, 16 fields, sticky Continue/Back, validation, previous-value chips, health import) | **Largest behavioural change.** One-question-per-card, auto-advance after 400 ms, instead of 4 stages. Choice words must map onto the 1–10 integer fields, or the schema must change (4.4). Sleep hours, workout performance, protein/carbs/fats and notes have **no screen** in the design. The design's "Your numbers" + "All same as last time" maps onto the existing carry-forward logic. Auto-advance conflicts with "never auto-submit" only at the final step; the design still requires an explicit Submit. Tapping the tab opens the flow directly; the hub disappears. |
| Check-in history (calendar + list + record) | `features/checkin/history.ts`, `dateHistory.ts`, history sheet | New month calendar UI. Read-only record detail as a tile grid. Must use real dates and the 5 record states. |
| Training (Plan/History, day detail, exercise sheet, workout summary, states) | `(tabs)/plans.tsx` → `features/training/training-screen.tsx`, `training-plan.tsx`, `workout-history.tsx`, `components/plans/PlanDayCard.tsx`, `ExercisePrescriptionSheet.tsx`, `app/(app)/logs.tsx` | Restyle. The design adds the "Up next" badge, per-day "Logged this week / Start / Later this week" footer, resume banner and history effort ("Effort 8/10"), which needs a stored session effort. Provenance text ("Coach update 3 days ago", template fallback label) is missing from the design. |
| Workout logger (start, active, 7 helper sheets, rest dock, effort chips, undo, timed, review, summary, saved) | `app/(app)/logger.tsx` + `components/logger/` (`ExerciseSlide`, `SwipeableSlide`, `CurrentSetEditor`, `CompactSetRow`, `RestDock`, `useRestTimer`, `PlateCalculatorSheet`, `WorkoutOverviewSheet`, `WorkoutSummary`, `WorkoutRecovery`) + `features/workout/*` | **Interaction model differs.** The design uses an inline set table with tap-to-edit cells and a check per row; the app uses a current-set editor card with steppers and Complete set. The design also adds: a pre-session **start screen**, a **session clock**, **per-set effort chips**, **session effort 1–10**, **"Best yet"** (PRs are planned Phase 3), a timed-set countdown button, and **replace/add exercise** sheets (substitutions already exist). The design drops: Previous/Next buttons (it is swipe-only), Pause/Resume rest and presets 60/90/120/180, suggestion chips (Use suggestion / target / previous), validation errors, the leave dialog (Keep editing / Discard / Save draft & exit), workout date choice and multi-log recovery (DESIGN L632–683). |
| Nutrition | `(tabs)/nutrition` → `features/nutrition/nutrition-screen.tsx`, `MealPlanDetails.tsx`; `lib/supplements.ts` | Restyle. The design adds a calorie ring hero with a named target ("High protein"), macro target tiles, expandable meals with ingredient quantities, and a daily total. The app's meals are Breakfast / Mid Morning Snack / Lunch / Evening Snack / Dinner (DESIGN L756–759); the design shows 4 meals. |
| You | `(tabs)/more.tsx` (Coaching / Progress / Account groups; coach status card; Privacy policy; Delete account with confirmation) | Add the profile hero (avatar, name, "Day N of your program", coach pill). The design omits the **privacy policy link** and **Delete account** (more.tsx L70–80, L140–187), plus the coach contact card. Keep them. |
| Weekly feedback (landing, 5-step flow, leave, review, sent) | `app/(app)/weekly-feedback.tsx` (374 lines), `components/weekly/steps.ts`, `features/weekly/*` (`WeeklyFeedbackHistoryCard`, `readWeeklyDraft`, controller, history) | Same 5 steps, but the answer types differ. The app uses Adherence Yes/No/**Mostly**, Hunger 4 options, Progressing Yes/No/**Stalled**, and pre-fills steps, water and stress from daily check-ins (DESIGN L702–726). The design adds a landing list of past weeks and a per-step review with Edit. The receipt differs: "Sent to Riya" vs the app's "Check-in submitted" with Add measurements / Add progress photos / Done. |
| Measurements | `app/(app)/measurements.tsx`, `features/measurements/MeasurementProgress.tsx`, `components/measurements/MeasurementSheet.tsx`, `MeasurementHistoryRow.tsx`, `components/charts/LineChart.tsx` | The design adds a weight trend chart with Daily/Weekly/Monthly ranges (from `daily_check_ins.morning_weight`), latest-value cards with deltas and history rows. The app has per-measurement charts with All/1M/3M/6M plus weight-change cards. Validation (20–250 cm) is not in the design. |
| Progress photos | `app/(app)/media.tsx`, `components/media/PhotoSlot`, `PoseGuide`, `PhotoCaptureSheet`, `PhotoViewer`, `PrivatePhoto` | Restyle the grid and slots. Add the **compare slider** and upload progress. The app's ghost overlay of last time's photo and its "Week 0 · Baseline" numbering are missing from the design. |
| Assessment | `app/(app)/profile.tsx` + `components/questionnaire/` (`QuestionnaireWizard`, `QuestionnaireSummary`, `QuestionField`), `shared/questionnaire.ts` | The 10 section titles are identical (shared/questionnaire.ts uses "Section 1: Your Basic Details" … "Section 10: Stress & Gut Health"). The design shows sample questions only; the real set is 87 questions (DESIGN L808). Restyle field kinds to chips / scale / stepper / textarea and add the overview list and summary. |
| Profile | `app/(app)/profile.tsx` (542 lines; form + Save changes + save recovery + sign-out confirm) | The design uses **tap-row → edit sheet per field** instead of a form. Program details are missing from the design. |
| Settings | `app/(app)/settings.tsx` (reminders, permission explainer, Open Settings, refresh status, appearance System/Light/Dark) | The design's "Change time" must open real time and day pickers. "Match device" = "System". The design lacks the denied-permission path and the "Times follow your device timezone" note. |

#### 4.3 What each side has that the other lacks
**Design features the app or backend lacks:**
- A **coach message card** on Home (with "Not now" / "Open plan"). Today there is only `notifications` (kinds include `plan_updated`, `weekly_check_in`). `coach_messages` is planned but not built (DESIGN L779–788). `coach_notes` is coach-private (migration `2026-11-29_13`).
- Coach-authored **per-day and per-session notes** ("Riya’s note") and **tempo** ("3–1–1"). Prescriptions carry notes and demo links (DESIGN L750).
- **Session clock / duration.** DESIGN lists "session duration" as deferred (DESIGN L697).
- Per-set **effort labels** and a session **effort 1–10**. The app has optional numeric RPE only.
- **"Best yet"** and "This session’s best" (planned Phase 3).
- **Replace / add exercise** sheets as designed. Add exercise exists in the overview.
- **Sessions-this-week goal card**, **steps ring %** (needs a step goal), **weekly arcs**, **quick actions**.
- **Sleep-trend insight** "Sleep 7.4 h, up 0.6 h". The design never collects sleep hours.
- **Check-in month calendar**.
- **Weekly-feedback landing** with past weeks.
- **Measurement deltas** and the weight range switcher.
- **Photo compare slider**.
- **Phone + confirm password at sign-up**.
- **Profile hero** with "Day N".

**App features the design does not show:**
- Health import (Apple Health / Health Connect, review-before-apply sheet, `health-access` consent screen).
- iOS widgets and the Workout Live Activity.
- Rest-timer Pause/Resume and presets. The rest timer itself is in the design.
- Plate calculator logic. It is in the design, but only as a static drawing.
- Reminder day picker, and the denied/blocked states.
- **Account deletion**, **Privacy policy link**.
- **Update-required gate** (`ReleaseGate`), `MissingConfigScreen`, `AppErrorBoundary`.
- Coach/admin redirect (`ClientOnlyGate`).
- **Offline outbox states**: queued / blocked / "Couldn't sync" with Retry (DESIGN L852–875). The design shows only Synced / Saved on this device.
- **Coach badge/contact card** (`CoachBadge`, `CoachStatusCard`). The design shows only a "Coach assigned" pill.
- Past-day check-ins and future-day refusal; previous-value copy chips with Undo; recent-range captions; per-stage validation messages.
- Workout multi-log recovery; leave-logger dialog; Previous/Next exercise buttons; suggestions.
- Weekly pre-fill from daily check-ins; the "never sent twice" guard.
- Measurement validation; Week-0 baseline and ghost overlay for photos; private signed-URL photos.
- Notification routing; pull-to-refresh; Dynamic Type layout switching; haptics.

#### 4.4 Data shown by the design that the backend does not store (or stores differently)
- **`daily_check_ins`.** Columns: `morning_weight, sleep_hours, workout_status, workout_performance, nutrition_score, calorie_intake, water_liters, daily_steps, protein, carbs, fats, energy_level, hunger_level, stress_level, digestion, notes` ([db.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/types/db.ts) L9–31).

  | Design field | Backend column | Status |
  |---|---|---|
  | Energy Low/Steady/Good/High | `energy_level` 1–10 int | **type mismatch** |
  | Stress Low/Manageable/Elevated/High | `stress_level` 1–10 int | **type mismatch** |
  | Hunger Low/Normal/Hungry/Very hungry | `hunger_level` 1–10 int | **type mismatch** |
  | Nutrition Not today/Somewhat/Mostly/On plan | `nutrition_score` 1–10 int | **type mismatch** |
  | Sleep quality Poorly/Restless/Okay/Restful | — (only `sleep_hours`) | **no column** |
  | Digestion Normal/Bloated/Constipated/**Unsettled** | `digestion` none/bloated/constipated/**diarrhea** | **vocabulary mismatch** on the last option |
  | Training Done/Cardio/Rest day/Not today | `workout_status` done/cardio_day/rest_day/no | maps cleanly |
  | Weight, Steps, Water, Calories | `morning_weight`, `daily_steps`, `water_liters`, `calorie_intake` | map cleanly |

  - Backend fields the design never collects: `sleep_hours`, `workout_performance`, `protein`, `carbs`, `fats`, and `notes` (the note question exists in the data but is not shown).
  - Per-record sync status ("Saved here") is local-outbox state, not a column.
- **`workout_logs`**: `id, user_id, date, title, content TEXT(JSON v2)` (migration `supabase_new_tables_migration.sql`). Per-set effort label, session effort 1–10, session duration, "best" flags, and replaced/added exercise provenance are **not written today**. They could be added to the versioned JSON without a schema change.
- **`weekly_check_ins`**: all-text columns from `overall_feeling` to `feedback`, plus `week_start_date` (optional) and `created_at` (`create_weekly_check_ins.sql`).
  - The design's Yes/No chips and textareas fit the TEXT columns.
  - The landing list's per-week **Draft** status is local only. The week label needs `week_start_date`.
  - The design moves "overall experience" to step 5 and makes Feedback a question pair. Same columns, different grouping.
- **Coach message on Home and "Riya’s notes"**: no client-readable message table (see 4.3).
- **Coach name "Riya"**: comes from the coach's `users.full_name` via `users.coach_id`. The current app already shows coach details on You.
- **Steps goal (74%)**: no numeric goal column; only `users.steps_note` (text).
- **Nutrition target name ("High protein"), macro targets and ingredient quantities**: depend on the `users.active_meal_plan` TEXT JSON and the `meal_templates` / `food_items` tables. Not verified here (see Gaps).
- **"Day 12"**: derived from `users.package_start_date` (DESIGN L616–618).
- **Profile goal, injuries, allergies, days per week, timezone**: stored in `users.profile_data` JSONB and questionnaire answers.
- **Weekly progress photos**: `weekly_progress_photos(date, front_url, back_url, side_left_url, side_right_url)` fits the 4-slot design.
- **Measurements**: `body_measurements(chest, waist, hips, thighs, arms)` fits the 5 cards. Deltas are derived.
- **Reminders and appearance**: device-local in both designs.

### Inferences
- The fastest faithful path:
  1. Keep every existing route, data hook and outbox.
  2. Introduce a "Dawnage Figma" theme (tokens, Sora, two shadow recipes).
  3. Restyle the shared UI kit.
  4. Re-compose each screen to the design's layout.
- Then decide three product questions explicitly:
  1. **Check-in model.** Either keep the 1–10 integers (show four labelled bands that map to integers, e.g. Low=2, Steady=5, Good=7, High=9) or change the schema. Add a sleep-hours step and a macros step, or decide to drop them.
  2. **Logger model.** Use the design's inline set table, or the app's current-set editor.
  3. **DESIGN.md conflicts.** Either amend DESIGN.md (12px floor → 14, contrast of the coral hero) or adapt the design (bump 12→14, darken the hero fill to about #B9472A for white text at 4.5:1).
- The design's custom floating tab bar cannot be produced with `NativeTabs`. It needs expo-router `Tabs` with a custom `tabBar` (JS), which gives up Liquid Glass and native badges. Flows (check-in, weekly feedback, assessment, logger) should be modal stack screens without the tab bar. That also fixes defect 1.16-1.

### Gaps
- Contents of `users.active_meal_plan` / `meal_templates` / `food_items` were not inspected. Whether ingredient quantities and named targets exist is unverified.
- Whether a client can read a coach-authored per-day note today is unverified. The RLS on prescriptions and plans was not inspected.
- The live DB was not queried; the column lists come from migration files and the hand-written `db.ts`.
- Whether DESIGN.md's rules should yield to the new design is an owner decision, not a research finding.

---

## Q5 — How many reusable components a native rebuild needs; per-screen size

### Takeaway
A pixel-faithful native rebuild needs about **52 reusable components**: 34 shared primitives and patterns, plus 18 feature composites. About 30 of them have a direct counterpart in the current app to restyle; about 22 are new. Of the roughly 40 screen-states that need their own layout, 4 are complex (Home, Check-in flow, Workout logger active, Photo capture/viewer), about 14 are medium, and the rest are simple.

### Cited Findings

#### 5.1 Shared primitives and patterns (34)
Existing counterparts are in `src/components/ui|…`. "new" means there is no counterpart.

| # | Component | Variants and specs (from Q1/Q2) | Existing counterpart |
|---|---|---|---|
| 1 | `Icon` | 29 stroke glyphs, 24 grid, stroke 2 | `AppSymbol` (SF Symbols) → **replace** |
| 2 | `Text` variants | the 12–42 scale in 2.2, Sora weights | `Text` → re-token |
| 3 | `Surface` | raised R / sunken S / soft / brand | `Card` |
| 4 | `Button` | primary (ink pill 52/54/58), secondary (raised), small 44/36, text-link brand-ink, muted link, danger text; press .98 | `Button`, `InlineAction` |
| 5 | `IconButton` | 44 circle raised; orange; close; back (rotated chevron) | (part of `Button`/`ToolbarAction`) |
| 6 | `Pill` | day pill, coach pill, up-next badge, range badge | `Badge` |
| 7 | `StatusPill` | synced / local / coach-assigned (plus app-only queued / blocked) | `StatusPill`, `RecordStatus` |
| 8 | `Kicker` / `Eyebrow` | 12/700 +.8 brand-ink, optionally uppercase | `Text` overline |
| 9 | `SectionTitle` | 21/500 + optional link | `Section` |
| 10 | `PageHeading` | kicker + 31 h1 + trailing slot | `PageHeader` |
| 11 | `SubpageHeading` | 44 back button + kicker + 25 h1 | `PageHeader` |
| 12 | `BrandTopbar` | logo 20px + canvas fade | `Logo` |
| 13 | `FloatingTabBar` | dark capsule, expanding white active pill, dot badge | `AppTabs` (NativeTabs) → **new** |
| 14 | `OfflineBanner` | ink pill below the topbar | new |
| 15 | `ListGroup` + `ListRow` | leading disc/number/icon, title, subtitle, trailing value / status / chevron / toggle; hairlines | `ListRow`, `OptionRow`, `SwitchRow` |
| 16 | `NumberDisc` | 27–38 circle; states plain / sunken / done ink / next brand / later muted | new |
| 17 | `Avatar` | initials; 38 / 40 / 50 (ringed) / 82 | new |
| 18 | `SegmentedControl` | 2 or 3 segments, sunken track, raised active | `SegmentedControl` (native iOS) → custom |
| 19 | `ProgressBar` | 5px thin, 8px, 17px goal track with raised fill; animated width | `ProgressBar` |
| 20 | `ChoiceTile` | 2×2 check-in tile 106/100 with hint + check, inverts on select | `OptionRow` (different) → new |
| 21 | `ChoiceChip` | yes/no, assessment chips, effort chips, bar choice, review answer chip | `RatingRow` / `OptionRow` |
| 22 | `NumberScale` | 1–10 as a 5×2 grid or a 10-in-track | `CheckInRatingScale`, `RatingRow` |
| 23 | `Stepper` | large (64 buttons + 126 well, hold-repeat 130 ms, Type-it mode), inline (78 well), row (44 buttons) | `CurrentSetEditor` steppers, `MeasurementSheet` |
| 24 | `TextField` | label, hint, error, trailing eye; `PhoneField` with a country button | `Input`, `CountryPicker` |
| 25 | `TextArea` | sunken, 11px | `Input` multiline |
| 26 | `Toggle` | 52×30 sunken/ink, knob 24 | `SwitchRow` |
| 27 | `BottomSheet` | grabber, scrim .32/.6, radius 32, sheet-up 240 ms | `Sheet` (Gorhom) |
| 28 | `ConfirmSheet` | title / copy / primary / red text | new on top of `Sheet` |
| 29 | `StickyFooter` | canvas + upward fade; 1 button or `72|76 + 1fr` grid | `StickyActionBar` |
| 30 | `CompletionMark` | ink disc, pop .45 s, coral halo | `completion/CompletionLayout` |
| 31 | `Skeleton` | shimmer 1.3 s | `Skeleton` |
| 32 | `EmptyState` / `ErrorState` | list-icon disc + h1 + copy + actions | `EmptyState`, `ErrorState` |
| 33 | `Toast` | ink pill with action | new |
| 34 | `ListIconDisc` | 40 sunken circle with icon | new |

#### 5.2 Feature composites (18)
1. `CoachHeroCard` (coral, notched avatar, rings) — new
2. `QuickActionTile` (stadium) — new
3. `GoalProgressCard` — new
4. `WeekStrip` (Home) — `WeekRecordStrip`
5. `WeekRewardDots` — new
6. `RingGauge` (mini-ring / cal-ring / rest ring with real progress via react-native-svg) — new
7. `MiniBars` and `ArcsLegendCard` — new
8. `MonthCalendar` — new
9. `WeightLineChart` (dashed grid, ink line, brand last point) — `LineChart`
10. `StatTiles` (3-up) — `MetricCard`
11. `SetRow` (current / done / warm-up / best) — `CompactSetRow`
12. `RestDock` + `EffortChips` — `RestDock`
13. `PlateVisual` — `PlateCalculatorSheet`
14. `MealCard` (expandable) + `MacroChip` / target tiles — `MealPlanDetails`
15. `PhotoSlot` + `PoseGuide` — existing
16. `PhotoViewer` with `CompareSlider` — `PhotoViewer` + new slider
17. `SelectableOptionCard` (setup goals / start choices) — `SetupStage`
18. `CoachNoteCard` (avatar + kicker + text) — `CoachStatusCard` (different)

#### 5.3 Screen-state complexity (size estimate)
| Screen / state | Size | Why |
|---|---|---|
| Home (normal) | **complex** | 10 bespoke blocks, 4 custom graphics (ring, bars, arcs, coral hero with overflowing rings), notched avatar |
| Home loading / empty / error | simple | shared patterns |
| Auth (6 modes, one component) | medium | form, validation, sheet, 3 non-form modes |
| Setup steps 1–3 | medium | selectable cards, sticky footer, progress |
| Check-in flow (cards, confirm, auto-advance, swipe-back, numbers, stepper sheet, review, submit) | **complex** | animation choreography (confirm scale + disc, slide-in), hold-to-repeat stepper, data mapping |
| Check-in done / recorded | medium | completion animation, week dots, insight |
| Check-in resume | simple | |
| Check-in history calendar + list | medium | calendar grid |
| Check-in record detail | simple | |
| Training plan / history | medium | segmented, plan cards with footers, resume banner |
| Plan day detail + exercise sheet | medium | |
| Past workout summary | simple | |
| Workout start | simple | |
| Workout active | **complex** | live clock, set rows with 4 states and layout transitions, row swipe-to-delete + undo, exercise swipe, rest dock + pulse, effort chips, timed sets, 7 sheets |
| Workout review / saved | simple | |
| Workout summary | medium | rating track, bests |
| Nutrition | medium | ring, expandable meal cards |
| You root | simple | |
| Weekly feedback landing / review / sent | simple | |
| Weekly feedback step flow | medium | 3 control kinds, sticky footer, leave sheet |
| Measurements (+ sheet) | medium | SVG chart with ranges and point selection |
| Progress photos grid | medium | pose guide, slots |
| Photo capture sheet + viewer / compare | **complex** | camera/library, upload progress, full-screen viewer, swipe, compare slider |
| Assessment overview / summary | simple | |
| Assessment section | medium | 4 field kinds × 10 sections, dirty-state guard |
| Profile (+ edit sheet, sign-out sheet) | simple | |
| Settings (+ permission sheet) | simple–medium | real time pickers needed |

### Inferences
- **Build order.** Tokens + Sora + `Icon` + `Surface`/shadows come first; everything else depends on them. Then `Button`, `ListRow` and `BottomSheet`, which cover about 60% of the surface area across screens. Then the 4 complex screens.
- **Reuse vs new.** About 30 of the 52 components map onto existing ones (restyle). About 22 are net-new, mostly decorative graphics and the custom tab bar.
- **Sizing proxy.** The prototype implements the entire UI in about 860 dense JSX lines plus 320 CSS lines. The current app's 15 route files alone total about 3,130 lines, before features and components. The rebuild is dominated by preserving existing logic, not by new UI.

### Gaps
- Component counts depend on two open decisions: the logger interaction model (inline table vs current-set editor) and whether the custom tab bar replaces `NativeTabs`. Either could add or remove 2–4 components.
- No effort estimate in days is given. The task asked only for simple/medium/complex.
