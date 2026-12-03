# Figma prototype vs the built app: side-by-side review

**Date:** 3 December 2026
**Compared:** the v2 design as built on `main` (merge `dcd13da`) against the Figma Make prototype captures in
`docs/research/2026-11-27-backend-architecture/research_notes/Figma design replication plan/screens/` (270 images).
**Rule for this review:** look only. No app code, config or data was changed to make these images.

## Verdict

The build is **close to the prototype, but not yet "almost exactly" the same**.

- Layout, type scale, spacing, corner radii, shadows, icons and the light and dark palettes match on most screens.
- Of the 50 screens in the scorecard, 13 are near-identical, 27 have small gaps, and 8 have gaps you would notice at a glance.
  One differs by an owner decision, and one prototype state (the empty Home) isn't built.
- Most of the visible gaps come from a short list of shared design-kit choices (the "systemic" list below). Fixing those
  ten items would close most of the distance on every screen at once.
- The screens furthest from the prototype are **Home**, the **completion screens** (check-in done and recorded, past workout,
  saved offline, weekly sent), the **exercise sheet**, and the **loading, empty and error states**.

## How the comparison was made

1. The app ran in Google Chrome through Expo web, with the new design switched on (`EXPO_PUBLIC_DESIGN=v2`).
2. The viewport matched the prototype captures exactly: 390 × 844 CSS pixels at 2× (780 × 1688 image pixels).
3. **Screen gallery:** the dev-only gallery (`EXPO_PUBLIC_UI_GALLERY=screens`) renders the 60 v2 screens with the
   prototype's own sample data. Each screen was captured in light and dark, at screen height and at full length.
4. **Real routes:** the real sign-in route and 12 real signed-in routes were captured with a fake client session.
   Every Supabase request was answered inside the test browser, so nothing reached the live project.
5. Each of our screens was paired with its prototype frame: **Figma on the left, ours on the right**, same scale.
6. Every pair was reviewed by eye. Where a difference needed confirming, the prototype's CSS
   (`DawnageAPP/src/index.css`) and our design-kit code were read for the exact values.

### Read these caveats before acting on a finding

- **Header and tab bar are missing from every "ours" image.** The gallery shows screen content only, and on web the real
  routes use the old tab bar (`src/components/navigation/AppTabs.web.tsx`). Phones use the new logo header and floating bar.
  Those two were compared in code against the prototype CSS instead (see "Header and tab bar").
- **Motion was turned off** (`reducedMotion: 'reduce'`) for stable screenshots. Our skeleton shimmer and other animations
  therefore do not appear. Our skeletons *do* shimmer on a device; only their shapes are compared here.
- **Sample data differs in places.** The gallery uses relative dates (December 2026) and some fixture values
  (coach "Maya" on weekly screens, "Waist: Asha Rao" on the assessment summary). Differences that are only data are marked
  *(data)* and are not design issues.
- **Web rendering.** Chrome draws shadows and fonts slightly differently from Android. Confirm subtle shadow and weight
  findings on a device.
- **A red developer toast** sits at the bottom of most "ours" images: "Received `false` for a non-boolean attribute" or
  "`<button>` cannot contain a nested `<button>`". It is a web dev warning, not part of the design (see "Other issues").
- **Web start-up crash:** Expo web crashes at start-up because `expo-file-system`'s web stub has no `validatePath`. The
  offline gym pack calls it. The capture browser patched the downloaded bundle (`this.validatePath();` →
  `this.validatePath?.();`). The phone app is unaffected and the repo was not changed.

## Where the images are

| Folder | What it holds |
| --- | --- |
| `pairs/` | 231 side-by-side images. Name: `<our screen>-<light\|dark>[-full].jpg`. `-full` is the whole scroll length. |
| `sheets/` | 13 overview sheets with several pairs each, for a quick scan. |
| `ours-only/` | 24 screenshots of our screens that have no prototype frame. |

Extra pairs made for specific checks:
`checkin-question-selected-light` (answer selected), `checkin-hub-vs-history-light-full` (our hub vs the prototype's history page),
`weekly-step-vs-step2-light-full` (the matching Nutrition step), `home-attention-*` (vs the prototype's offline Home),
`checkin-recorded-offline-*` (vs the prototype's offline check-in) and `shell-*` (real routes).

An index of every image, grouped by screen, is at the end of this file.

## Scorecard

Ratings: **Match** = near-identical; **Minor** = small details differ; **Visible** = differences you notice at a glance;
**Decision** = differs because of an owner decision; **Missing** = the prototype state is not built.

| Area | Screen | Rating | Main differences | Pair |
| --- | --- | --- | --- | --- |
| Home | Home | Visible | Grey cards (should be white), no steps ring, faint weight bars, "Progress" not "Weigh-in", no "Your plan" link, coach card rings and button style, "A" not "AS" | `home-light-full` |
| Home | Loading | Minor | Quick-action skeletons square, not tall ovals | `home-loading-light` |
| Home | Error | Minor | Card pinned to the top; "Try again" outside the card; no date row | `home-error-light` |
| Home | Empty ("Your day starts here.") | Missing | State not built | `home-no-plan-light` |
| Home | Offline banner | Minor | Same pill shape; longer copy | `home-attention-light` |
| Check-in | Question | Match | Step bar colour only | `checkin-question-light-full` |
| Check-in | Numbers | Minor | "All same as last time" left-aligned; no stacked-card effect | `checkin-numbers-light-full` |
| Check-in | Number sheet | Minor | Sheet header; unit below the value | `checkin-number-sheet-light` |
| Check-in | Review | Match | Content differs by decision | `checkin-review-light-full` |
| Check-in | Resume | Minor | No "Start again"; grey kicker; white bar | `checkin-resume-light-full` |
| Check-in | Done | Visible | No Synced pill, single halo, no comparison card, no "Start today's session", today not coral | `checkin-done-light-full` |
| Check-in | Recorded | Visible | Same as Done, plus generic coach wording | `checkin-recorded-light-full` |
| Check-in | History / hub | Decision | Hub layout by decision; also no check badges, status as text not pills | `checkin-hub-vs-history-light-full` |
| Training | Header + plan | Minor | No "about 45 min"; chip alignment | `training-plan-light-full`, `shell-training-tab-light` |
| Training | History | Minor | Dates grey (should be coral); no "Effort 8/10" | `training-history-light-full` |
| Training | Day detail | Minor | No load or rest in rows; grey note kicker | `training-day-detail-light-full` |
| Training | Exercise sheet | Visible | No Load or Tempo tiles; notes card style; no "Last time"; header | `training-exercise-sheet-light-full` |
| Training | Resume banner | Minor | Icon disc; no "2 exercises started" | `training-resume-banner-light-full` |
| Training | Loading / empty / error | Minor | Fewer skeleton rows; card pinned to top | `training-loading-light` etc. |
| Training | Past workout summary | Visible | No Synced pill, no Duration, no Session effort card | `training-workout-summary-light-full` |
| Logger | Active | Minor | No Demo chip; Plates/Options coral; no target load | `logger-active-light-full` |
| Logger | Rest | Minor | Ring has no progress arc; Effort row inside the dock | `logger-rest-light-full` |
| Logger | Rest ready | Minor | ±15 s and Skip replaced by Close | `logger-ready-light` |
| Logger | Weight editor | Minor | No "Use BW"; unit below; extra "Last time" | `logger-editor-light` |
| Logger | Review | Match | Kicker colour only | `logger-review-light-full` |
| Logger | Summary | Visible | Stats in one card instead of three tiles; labels | `logger-summary-light-full` |
| Logger | Saved offline | Minor | No halo; no "Saved on this device" pill | `logger-saved-offline-light` |
| Logger | Undo toast | Match | — | `logger-undo-light` |
| Weekly | List | Match | Date format | `weekly-light-full` |
| Weekly | Step | Minor | Single-line inputs instead of text areas | `weekly-step-vs-step2-light-full` |
| Weekly | Scale step | Match | — | `weekly-scale-light-full` |
| Weekly | Review | Match | — | `weekly-review-light-full` |
| Weekly | Sent | Minor | No halo; grey kickers | `weekly-sent-light` |
| Assessment | Overview | Minor | Progress card layout | `assessment-light-full` |
| Assessment | Section | Minor | Yes/No are circles, not pills | `assessment-section-light-full` |
| Assessment | Summary | Minor | "Not answered" weight | `assessment-summary-light-full` |
| Auth | Sign in | Match | Label weight; placeholder | `shell-login-light` |
| Auth | Create account | Match | No phone by decision; label weight | `auth-create-light-full` |
| Auth | Verify email | Minor | No "I've verified" button | `auth-verify-light-full` |
| Auth | Reset link sent | Minor | No "Open reset link" button | `auth-forgot-sent-light` |
| Setup | Step 1 | Match | Title wrap | `setup-1-light` |
| Setup | Step 2 | Match | Copy; practice link (intended) | `setup-2-light` |
| Setup | Step 3 | Match | Check icon position | `setup-3-light` |
| You | You tab | Match | Extra rows by decision | `you-light-full` |
| You | Profile | Visible | Large headings instead of small caps labels | `profile-light-full` |
| You | Settings | Minor | Row labels; version line | `settings-light-full` |
| Progress | Photos | Visible | Empty slot style (raised white vs sunken well) | `photos-empty-light-full` |
| Progress | Measurements | Minor | Heading wraps; units; deltas; tile order; odd tile | `measurements-light-full` |
| Progress | Measurements monthly | Minor | Same as Measurements | `measurements-monthly-light-full` |
| Nutrition | Nutrition | Minor | No Synced pill; full ring; supplement amounts black | `nutrition-light-full` |
| Shell | Logo header | Match (code) | — | — |
| Shell | Floating tab bar | Match (code) | Bottom offset; dot size | — |

## Systemic differences (fix once, improves many screens)

### S1. In-card kickers are grey; the prototype makes them coral
- **Prototype:** the small capitals label inside a card or flow is coral (`--brand-ink`). Examples: NEXT SESSION,
  COMPLETED · 7 JUNE, RIYA'S NOTE / RIYA'S NOTES, EXERCISE DETAILS, SESSION COMPLETE, BEFORE YOU FINISH, DAILY CHECK-IN,
  WEEKLY FEEDBACK, COACHING ASSESSMENT, WHAT HAPPENS NEXT, DAY 3 — LOWER, MORNING WEIGHT (sheet), WEIGHT (sheet), 9–15 JUNE.
- **Ours:** most of these use `<Text variant="kicker" tone="muted">` (28 uses, against 14 coral ones).
- **Correct as-is:** page-heading kickers above a title (YOUR PLAN, PROGRESS, ACCOUNT, COACHING, YOUR ANSWERS,
  A FULLER PICTURE OF YOU) and list group labels (THIS WEEK, READINESS) are grey in both.
- **Weight:** several of our grey kickers are also bolder than the prototype's (RIYA'S NOTE, THIS WEEK in history,
  YOUR PROGRESS).
- **Screens:** Home, check-in resume, day detail, exercise sheet, past workout, logger review, summary and saved offline,
  weekly steps and sent, assessment section, verify email.

### S2. Step progress bars use the wrong fill colour and height
- **Prototype:**
  - Step progress (check-in `.ritual-progress`, weekly `.feedback-progress`) is a **5 px** track filled with **ink**:
    black in light mode, white in dark.
  - The resume card (`.resume-progress`) is **8 px**, ink fill.
  - Only Home's week bar (`.progress`) is **17 px** with a 3 px inner gap and a **white** (raised) fill.
- **Ours:** one `ProgressTrack` (`src/design/ProgressTrack.tsx`) for everything. It is **10 px** with a `colors.raised` fill:
  white in light, dark grey in dark.
- **Effect:**
  - In light mode the step bar is a white bar that is hard to see.
  - In dark mode it is dark grey on a near-black track: almost invisible.
  - Home's week bar is thinner than the prototype's.
- **Screens:** check-in steps, resume, weekly steps, assessment, setup 1–3, logger header, Home.

### S3. "Synced" and "Saved on this device" pills are missing, and there is no green tone
- **Prototype:** a raised pill with an icon:
  - "(check) Synced" in **green** (`#1b6b40` light, `#4cc27f` dark);
  - "(clock) Saved here" / "Saved on this device" in grey.
- **Ours:** `StatusPill` (`src/design/StatusPill.tsx`) exists, but only with coral and grey tones, and the screens
  below don't show it.
- **Where the prototype shows one:**
  - the Nutrition header;
  - the past workout summary;
  - check-in done and recorded;
  - logger saved offline;
  - each row of check-in history.
- **Ours shows instead:** history rows put "· Synced" / "· Saved here" as plain text in the meta line.

### S4. Completion moments are flatter
- **Prototype:** the check mark disc has **two concentric coral-tinted halos** (check-in done, logger saved offline,
  weekly sent). Home's coach card has faint **concentric rings** in its top-right corner.
- **Ours:** check-in done has one faint halo. Saved offline and weekly sent have none. The coach card has no rings.

### S5. Shared bottom-sheet header differs
- **Prototype:**
  - **Value sheets** (morning weight, weight): a grabber and one **centred coral** caps line ("MORNING WEIGHT",
    "WEIGHT"). There is no close button.
  - **Exercise sheet:** a coral kicker, about 20 px of space, then a large title. There is no close button.
- **Ours:** `DesignSheet` (`src/design/Sheet.tsx`) always shows a **left-aligned grey** kicker, a large title right under it
  and a **round × close button**.
- **Example:** the check-in number sheet reads "YOUR NUMBERS / Weight" where the prototype reads "MORNING WEIGHT".

### S6. Number stepper unit sits under the value
- **Prototype:** the unit ("kg") is small and grey, inline to the right of the number, on its baseline.
- **Ours:** `NumberStepper` puts the unit centred on its own line under the number.
- **Screens:** the check-in number sheet and the logger weight editor.

### S7. Loading, empty and error states
- **Empty and error cards:**
  - Prototype: the page header stays; the state is **centred in the page**. Empty states have **no card**; error states
    sit in a card in the middle of the page.
  - Ours: the shared `StateCard` (16 features) is a **card pinned to the top** of the content.
- **"Try again" on Home's error:**
  - Prototype: inside the card, as a coral link under the button.
  - Ours: outside the card, below it.
- **Skeleton shapes:**
  - Prototype skeletons copy the real layout: four **tall oval** quick-action pills on Home (`.skeleton-actions i`,
    100 px high, fully rounded), and five list rows plus title and segmented-control blocks on Training.
  - Ours: rounded squares, and only three tall blocks on Training.
  - The prototype skeleton also has an inset shadow; ours does not. (The shimmer exists in ours; see caveats.)

### S8. Surface levels (raised vs sunken) are swapped in several places
The prototype uses **raised white** for content you act on and **sunken grey** for wells and inputs. Ours flips this in these places:

| Place | Prototype | Ours |
| --- | --- | --- |
| Home: Next session, Steps, Morning weight cards | raised white | grey (canvas or sunken) |
| Exercise sheet: coach notes | raised white card | sunken tile |
| Photos: empty slot | sunken well with an outline figure | raised white card with a filled figure |
| Logger summary: stats | three separate sunken tiles | one raised card |
| Weekly feedback text answers | tall sunken text area (about 80 px) | single-line input (about 36 px) |

### S9. Secondary information the prototype shows and ours leaves out
Some of these may only be missing in the sample data. Check them on a device with a real plan.

| Information | Where |
| --- | --- |
| Session length: "· about 45 min" | Home next session, Training plan cards |
| Target load: "60 kg" | Day detail rows, logger meta line |
| Rest: "rest 90 s" | Day detail rows |
| Load and Tempo tiles | Exercise sheet |
| "Last time: 60 kg × 8, 8, 7" | Exercise sheet |
| "Effort 8/10" | Training history rows |
| Duration stat | Past workout summary |
| "Session effort 8 / 10" card | Past workout summary |
| "Demo" chip | Logger |
| "Use BW" | Logger weight editor |
| "Start again" | Check-in resume |
| "COMPARED WITH LAST WEEK" card | Check-in done and recorded |
| "A weekly count, held gently." | Check-in done and recorded |
| "Start today's session" | Check-in done |
| "History" link | Check-in done and recorded |
| "I've verified" | Verify email |
| "Open reset link" | Reset link sent |
| "Your plan" link | Home |

### S10. Label weight
- **Form field labels** (Email, Password, Full name): prototype grey regular; ours ink semibold.
- **Answer text:** prototype bold ink; ours "Not answered" is regular grey (assessment summary).

## Screen-by-screen findings

### Home (`pairs/home-*`)
- **Avatar:** prototype "AS" initials; ours "A". The prototype itself uses "A" on its error and empty frames, but "AS" on
  the main Home.
- **Week card title wraps differently:** prototype "You're 3 of 4 sessions / into this week"; ours
  "You're 3 of 4 sessions into / this week". Our text column is wider.
- **Week card bar:** see S2 (17 px with an inner gap in the prototype; 10 px in ours).
- **Fourth quick action:** prototype "Weigh-in" with a scale icon; ours "Progress" with a bar-chart icon.
- **Coach card:**
  - Faint concentric rings top-right in the prototype; none in ours.
  - The message is bold (about 600–700) in the prototype and medium (about 500) in ours.
  - "Not now" is transparent with a light border and white text in the prototype; ours is a filled darker-coral pill.
  - The avatar disc, "Riya, your coach" pill and "Open plan" white pill match.
- **"Your training" heading:** the prototype has a coral "Your plan" link on the right; ours has none.
- **Next session card:**
  - The prototype card is raised white; ours is grey.
  - Kicker NEXT SESSION coral vs grey.
  - Meta "6 exercises · about 50 min" vs "6 exercises".
  - The black "Start session" button matches.
- **This week strip:** matches (Friday raised chip with a coral plus; black done discs; empty Thursday).
- **Steps card:**
  - The prototype card is white with a **74% ring**; ours is grey with no ring.
  - Ours adds a "Yesterday" caption.
- **Morning weight card:**
  - The prototype card is white with seven **ink bars** and a coral last bar.
  - Ours is grey with **very faint grey bars**. In dark mode our bars are visible.
- **Weekly rings card:**
  - The arcs match.
  - Check-ins read "5/7 days" in the prototype and "5/5 days" in ours, so the denominator differs: 7 days in the week
    vs days so far.
- **Assessment card:** "A fuller picture of you · Assessment · 4 of 10 sections" matches.
- **Dark mode:** same gaps. The prototype's Next session, Steps and Weight cards are raised dark grey; ours are near-black.
- **Loading** (`home-loading`):
  - The prototype shows a title bar, a week card, **four tall oval pills**, a coach card and a small card.
  - Ours shows a small pill, a big block, **four rounded squares**, a big block and a block.
  - Neither keeps the date row.
- **Error** (`home-error`):
  - The prototype keeps the date and avatar row and places the card about a quarter of the way down, with "Try again"
    inside the card.
  - Ours has no date row, pins the card to the top and puts "Try again" outside it.
  - The icon disc, title, copy and black "Open daily record" button match.
- **Empty** (`home-empty` vs our `home-no-plan`):
  - The prototype's empty Home is a centred icon, "**Your day starts here.**" and two lines of copy, with no card.
  - This copy does not exist anywhere in `src` or `app`, so the state is **not built**.
  - Our "no plan" Home is a different state: greeting, "Your plan comes next" card, quick actions, This week and rings.
- **Offline** (`home-offline` vs our `home-attention`):
  - The prototype shows a black pill banner under the logo: "(clock) You're offline. Saving on this device."
  - Ours has the same pill (ink, clock icon) in `src/design/Screen.tsx`, with longer copy: "You're offline. Your workout
    saves on this phone and sends when you're back online." The offline state was not simulated, so it isn't in an image.
  - Our "A saved record needs attention" card is an ours-only state. There is no prototype frame to compare.
- **Real route** (`shell-home-*`, empty account): the no-plan card's coral link reads "Daily check-in" there, but
  "Check in for today" in the gallery.

### Check-in
**Question** (`checkin-question-*`, `checkin-question-selected-light`)
- The card, the coral HOW YOU FEEL kicker, the title, the helper, the 2 × 2 answer tiles and the selected black tile with
  a check all match.
- The prototype card has about 40 px more empty space at the bottom. Its tiles have a faint inset edge; ours are flat.
- The prototype's "confirming" frame shows a black disc growing from the card's top-right as the answer is confirmed,
  with the card slightly scaled down. Motion wasn't compared (see caveats).

**Flow header** (`shell-checkin-editor-light`, real route)
- The date and "A quick honest check-in is enough." match.
- The counter reads "1 of 7" in ours and "1 of 8" in the prototype, because ours moved Sleep into the numbers.
- The bar is white in ours and black in the prototype (S2).
- Ours shows a coral "Close" at top-left. The prototype keeps the logo header and tab bar during the check-in; ours opens
  a full-screen editor (part of the hub decision).

**Numbers** (`checkin-numbers-*`)
- The card, coral YOUR NUMBERS kicker, title, helper and sunken list rows match.
- Ours adds a Sleep row (decision). Empty values show "Add" *(data)*.
- "(clock) All same as last time" is **centred** in the prototype and **left-aligned** in ours. Ours adds
  "+ Add macros" above it (decision).
- The prototype shows a **stacked-deck effect**: two faint card edges under the active card. Ours has none.
- The muted "Back" link under the card exists in our flow (`CheckInFlowV2`), outside the gallery card.

**Number sheet** (`checkin-number-sheet-*`)
- The stepper sizes match: round raised − and + buttons, and a sunken value box of about 197 × 125 CSS px. The coral
  "Type it" and black "Use this value" match.
- The unit sits under the value (S6).
- Sheet header (S5): the prototype reads "MORNING WEIGHT" (centred coral) and then "Last time 72.6 kg". Ours reads
  "YOUR NUMBERS" (grey) / "Weight" with a × button. The label is "Weight" where the prototype says "Morning weight".

**Review** (`checkin-review-*`)
- The check disc, "That's today.", the grey section labels and the chips (raised white pill, grey label, bold value) match.
- The subtitle reads "…for you and **Riya**." in the prototype and "…for you and **your coach**." in ours.
- Content follows the owner decisions:
  - Sleep is a number (7.5 h), not a "Restful" chip.
  - Ours adds "How it went".
  - Ours adds a NOTE FOR YOUR COACH text area.
- "Stress Manageable" vs "Stress Low" is *(data)*. The "Submit check-in" button is present in both.

**Resume** (`checkin-resume-*`)
- The prototype has a "Day 12" pill at top-left above the date; ours doesn't (the screen sits inside the hub).
- The title "Continue where you left off." and "Your answers are saved on this device." match.
- Card:
  - The check disc and "3 of 8 answered" match.
  - Kicker DAILY CHECK-IN coral vs grey (S1); bar black vs white (S2).
  - The black "Continue check-in" button matches.
- The muted "**Start again**" link under the card is **missing**.

**Done** (`checkin-done-*`)
- The coral "History" link at top-right is missing.
- The halo is double in the prototype and single and faint in ours (S4).
- The "Day 12" pill over the halo, "Day 12 recorded" and "A clear picture of today, saved." match.
- The green "(check) Synced" pill is **missing** (S3).
- Week card:
  - Today (Friday) should be a **coral disc with a check**; ours shows 14 grey, like a future day.
  - "A weekly count, held gently." is missing.
  - "5 of 7" vs "4 of 7" is *(data)*.
- The **COMPARED WITH LAST WEEK** card is missing. It has a bar icon in a sunken disc, a coral kicker,
  "Sleep 7.4 h, up 0.6 h" and "Your recovery is moving in a steady direction."
- Buttons:
  - "Back to Home" matches.
  - "**Start today's session**" (white) is missing.
  - The coral "**Edit today's check-in**" is missing here (ours has it on Recorded).

**Recorded** (`checkin-recorded-*`)
- It has the same gaps as Done: no Synced pill, no comparison card, no "weekly count" line, today not coral, and no
  History link (history is on the same hub page).
- The subtitle reads "ready for **Riya**." in the prototype and "ready for **your coach**." in ours.
- Ours shows "Start today's session" and "Edit today's check-in" but no "Back to Home" (not needed inside the hub).

**Offline** (`checkin-recorded-offline-*` vs the prototype's `checkin-offline`)
- The prototype shows the black offline banner at the top of the flow.
- Our recorded-offline state shows "Saved on this device. It sends when you're back online." as text, with no banner and
  no grey "Saved on this device" pill.

**History** (`checkin-hub-vs-history-light-full`; the prototype's separate page vs our hub section)
- Calendar:
  - The prototype's done days are black discs with a **small check badge** at the bottom-right; ours have no badges.
  - Today: the prototype uses bright coral with a badge; ours uses a darker coral (contrast decision) without a badge.
  - Future days are normal ink in the prototype and greyed out in ours. Ours also greys out the "next month" arrow.
  - The prototype's June 2025 grid **leaves out the 30th** (a prototype bug); ours is correct.
  - Our discs and rows are slightly larger (row pitch about 46 vs 42 CSS px).
- Past days:
  - The prototype puts the status in a **pill** on the right ("(check) Synced" in green, "(clock) Saved here" in grey).
    Ours puts it as text in the meta line.
  - The prototype includes today in Past days; ours starts at yesterday.
- Page:
  - The prototype has a separate page with a back button, "YOUR RECORDS" kicker and "Check-in history" title.
  - Ours has a section in the hub (decision).
  - The hub title reads "Check **In**"; the tab label is "Check in".

### Training
**Header** (`shell-training-tab-*`, real route)
- "Assigned by Riya", "Training", the "Coach assigned" chip and the Plan/History control match.
- The prototype aligns the chip with the **bottom** of the title (`.page-heading` uses `align-items: flex-end`). Ours puts
  it at the top, beside the kicker line.

**Plan** (`training-plan-*`)
- The day cards match: status disc, title, meta, chevron, divider, footer ("Logged this week", "Later this week"),
  "Up next" pill and black "Start".
- "· about 45 min" is missing from every card (S9).
- The Day 3 disc is bright coral in the prototype and darker coral in ours (decision).

**History** (`training-history-*`)
- Group labels like THIS WEEK are **regular** weight in the prototype and **bold** in ours.
- Range label: the prototype writes "27 MAY – 2 JUNE"; ours writes "23 NOVEMBER – 29 NOVEMBER", repeating the month even
  inside one month.
- The card date line is **coral** regular in the prototype and **grey** semibold in ours.
- "**Effort 8/10**" on the right of each row is **missing**.
- The title, "18 sets · 4,820 kg volume", the chevron and the card shape match.

**Day detail** (`training-day-detail-*`)
- The back button, "YOUR PLAN" and the title match. Our kicker is slightly bolder.
- Coach note: the kicker RIYA'S NOTE is coral regular in the prototype and grey bold in ours. The avatar disc and text
  match.
- The "Exercises" list matches: sunken number discs 01–06, bold names, chevrons, dividers.
- Row meta: the prototype reads "4 × 8 · 60 kg · rest 90 s · 1 warm-up set"; ours reads "3 × 8 · 1 warm-up set".
  Load and rest are missing. The unit is "45 s" in the prototype and "45 sec" in ours.
- Ours adds a black "Start session" under the list. The prototype has none (an acceptable extra).

**Exercise sheet** (`training-exercise-sheet-*`)
- The prototype sheet rises higher (top at about 210 CSS px, page dimmed behind). Ours starts at about 300 px.
- The header follows S5. The prototype uses a coral EXERCISE DETAILS kicker, a gap and a large title, with no ×.
- Tiles: the prototype shows 2 × 2 (Sets × reps, **Load 60 kg**, Rest 90 sec, **Tempo 3-1-1**). Ours shows
  Sets × reps, Rest, and Warm-up as a full-width odd tile. **Load and Tempo** are not shown.
- Coach notes: the prototype has a **raised white** card with a coral kicker; ours has a **sunken** tile with a grey kicker.
- The video tile caption reads "0:42 · Technique guide" in the prototype and "Technique video" in ours.
- "**Last time: 60 kg × 8, 8, 7**" above Done is **missing**. The "Done" button matches.

**Resume banner** (`training-resume-banner-*`)
- The coral-tint banner, clock, kicker YOUR SESSION IS STILL HERE and chevron match.
- The prototype's clock sits in a round white disc; ours is a bare coral icon.
- The second line reads "Day 3 — Lower · **2 exercises started**" in the prototype and "Day 3 — Full body" in ours.
- Our Day 3 card shows "In progress" and "Continue", which makes sense. The prototype frame still shows "Up next" and
  "Start".

**Loading, empty and error** (`training-loading`, `training-empty`, `training-error`)
- Loading: the prototype shows a title bar, a segmented-control bar and five rows; ours shows three tall blocks.
- Empty: the prototype shows the header, then a centred icon, "Your plan comes next." and copy, with no card. Ours shows
  the same content in a white card pinned to the top.
- Error: the prototype's card sits in the middle of the page with "Try again" inside; ours has the same card pinned to
  the top.

**Past workout summary** (`training-workout-summary-*`)
- The header matches.
- The green "(check) Synced" pill is missing.
- Card:
  - Kicker COMPLETED · 7 JUNE coral vs grey.
  - The card title is regular weight in the prototype and semibold in ours.
- Stats: the prototype has three sunken tiles (**Duration**, Sets done, Volume · kg); ours has two. Duration is missing.
- The exercise list matches.
- The "**Session effort 8 / 10 — Hard, with good form throughout**" card is missing.
- Ours adds a white "Edit workout" button (fine).

### Workout logger
**Active** (`logger-active-*`)
- The top bar (round ×, title and timer, list button) and "Exercise 1 of 6" with "0/20 sets" match. The bar is white
  (S2).
- "Back squat", the "01" badge and "Last time" match. The meta line drops the load: "4 × 8 · rest 90 s".
- "Coach notes" matches. The "(play) **Demo**" chip is missing.
- Set rows: the coral current row, sunken upcoming rows with white number discs, outline completion rings and small grey
  units all match.
  - Ours also shows completed rows (white, black number disc, black check) and a coral "Best yet" pill. The prototype
    has these as separate frames.
- "+ Add set" matches.
- "Plates" and "Options" are **grey** in the prototype and **coral** in ours.
- Ours adds a right-aligned coral "Next exercise". "Finish workout" matches.

**Rest** (`logger-rest-*`)
- The dock has the same parts in both.
- The rest ring is a **coral progress arc** around a clock in the prototype. Ours is a plain 6 px grey circle with no
  arc (`LoggerDock` in `src/features/workout/v2/LoggerView.tsx`).
- The Effort row is **above** the dock in the prototype, with **white** pills (Easy, Good, Hard, Max). Ours puts it
  **inside** the dock with **sunken** pills.
- The gallery shows our dock after the content. Whether it's pinned to the bottom on a phone wasn't screenshotted.

**Rest ready** (`logger-ready-*`)
- The coral circle with a check, coral "TIME FOR SET 2" and "0:00" match.
- The prototype keeps "−15 s", "+15 s" and "Skip". Ours hides ±15 s and shows a single "Close".

**Weight editor** (`logger-editor-*`)
- The header follows S5; the prototype shows only a centred coral "WEIGHT".
- Ours adds a "Last time 60 kg" line.
- The unit sits under the value (S6).
- "**Use BW**" is missing; only "Type it" shows. "Use this value" matches.

**Review** (`logger-review-*`)
- This matches apart from the kicker colour (BEFORE YOU FINISH is grey in ours).

**Summary** (`logger-summary-*`)
- Ours adds a round × at the top.
- Kicker SESSION COMPLETE coral vs grey.
- Stats:
  - The prototype has **three separate sunken tiles**, centred: "0:24 Duration", "6 Sets", "4,860 Volume · kg".
  - Ours has **one white card** with left-aligned columns: "48:12 Time", "17 Completed sets" (wraps to two lines),
    "4,860 Volume · kg".
  - The labels differ: Duration → Time, Sets → Completed sets.
- Session best: the prototype's bar icon sits in a sunken round disc with a regular coral kicker. Ours has a bare icon and
  a bold kicker.
- The 1–10 effort track, "Comfortable / Max effort" and "Save workout" match. Ours adds "Skip and save" and an
  incomplete-sets note.

**Saved offline** (`logger-saved-offline-*`)
- The prototype has a double halo; ours has none.
- The "(clock) Saved on this device" pill is missing.
- The card kicker is coral in the prototype and grey in ours.
- "Back to Training" matches. Ours adds "Return to editing".

**Undo** (`logger-undo-*`)
- The black "Set removed" pill with a white "Undo" pill matches.

### Weekly feedback
**List** (`weekly-*`)
- The structure matches.
- Ours adds a date-range line under the description.
- Row titles: the prototype writes "2–8 June"; ours writes "23 Nov–29 Nov 2026", repeating the month and adding the year.
- The prototype also has a **Draft** row (coral clock disc, "3 answers saved"). The sample data has no draft.

**Step** (`weekly-step-vs-step2-light-full`)
- The header (×, step and name, coral %) matches. Our header is tighter vertically.
- The bar is white (S2). The WEEKLY FEEDBACK kicker is grey (S1).
- Questions:
  - Ours adds a "Mostly" option.
  - Hunger is four choice pills in ours and a text area in the prototype.
  - Text answers are single-line inputs in ours and tall text areas in the prototype (S8).

**Scale step** (`weekly-scale-*`)
- The Yes/No pills and the 1–10 scale (two rows of five) match.
- Ours adds helpful "Average from 5 check-ins" hints. The sample shows a validation error state.

**Review** (`weekly-review-*`)
- This matches: back button, ONE LAST LOOK, step headers with a coral "Edit", and question and answer cards.

**Sent** (`weekly-sent-*`)
- The halo is missing, and the WEEKLY FEEDBACK and date-range kickers are grey.
- "Sent to Riya" vs "Sent to Maya" is *(data)*.
- Ours adds "Add measurements" and "Add progress photos" links.

### Assessment
**Overview** (`assessment-*`)
- The prototype's progress card puts "**4 of 10**" right-aligned on the kicker line, with a full-width black bar below.
  Ours puts "4 of 10" on its own line with a short white bar beside it.
- Section rows and "View answer summary" match.
- Section names differ:
  - Prototype: "Your Basic Details", "Body Measurements", "Your Goals", "Lifestyle Commitment", "Training History",
    "Your Nutrition History", "Health & Medical Background", "Daily Activity & Habits", "Sleep & Recovery",
    "Stress & Gut Health".
  - Ours: "About you", "Measurements", "Goals", "Your routine", "Training", "Eating habits", "Health", "Daily activity",
    "Sleep", "Wellbeing & digestion".
  - Confirm whether this was intended.

**Section** (`assessment-section-*`)
- The header and the tall text areas match. The bar is white and the kicker grey.
- Yes/No are **small round circles** (about 32 px) in ours. The prototype uses **pill chips**, like
  "Woman ✓ / Man / Non-binary / Prefer not to say", with the selected one black with a check.
- The footer ("Back" plus a black "Save and continue" pill) isn't visible in the gallery capture.

**Summary** (`assessment-summary-*`)
- The structure matches: coral "01", section name, coral "Edit", question and answer cards.
- The prototype writes answers and "Not answered" in **bold ink**. Ours writes "Not answered" in regular grey.

### Sign in, account and setup
**Sign in** (`shell-login-*`, real route)
- This matches.
- The field labels are grey regular in the prototype and ink semibold in ours.
- Ours has the placeholder "Enter your password"; the prototype field is empty.
- The gallery's own sign-in sample has no "Forgot password?", but the real route has it.

**Create account** (`auth-create-*`)
- This matches. There is no phone field, by decision.
- Error styling: ours also adds a red border to the field.

**Verify email** (`auth-verify-*`)
- The WHAT HAPPENS NEXT kicker is grey (S1).
- The black "**I've verified**" button is missing.
- Ours shows the cool-down state ("Resend in 42s") and a coral "Back to sign in", which is grey in the prototype.

**Reset link sent** (`auth-forgot-sent-*`)
- The prototype has a black "Open reset link" and a grey "Back to sign in".
- Ours has a black "Back to sign in" and "Didn't get it? Check your spam folder."

**Setup step 1** (`setup-1-*`)
- This matches. The title wraps differently ("Make this your / beginning." vs "Make this / your beginning.").
- The bar is white.

**Setup step 2** (`setup-2-*`)
- This matches. The bar is white.
- The step copy differs slightly.
- Ours adds "Try a practice check-in" (intended).

**Setup step 3** (`setup-3-*`)
- This matches. The bar is white.
- The selected option's check is top-right in ours; the prototype centres it vertically.
- The option copy differs slightly.

### You, profile and settings
**You** (`you-*`, `shell-you-tab-*`)
- This matches.
- Export my data, Privacy policy and Delete account are added by decision.
- Our avatar is slightly larger.

**Profile** (`profile-*`)
- The prototype labels sections with **small grey caps**: BASIC DETAILS, ASSESSMENT. Ours uses **large headings**:
  "Basic details", "Assessment", "Program".
- Ours adds Country, Timezone, "Can't be changed here" and a Program section.
- The coral-tint "Coaching assessment" card and "Sign out" match.

**Settings** (`settings-*`)
- Row labels: the prototype says "Daily check-in reminder" and "Weekly check-in reminder"; ours says "Daily check-in" and
  "Weekly check-in".
- Ours adds "Times follow your device timezone."
- The version line reads "Dawnage · Version 1.4.2" in the prototype. Ours reads "Dawnage 1.4.0" in the gallery and
  "Dawnage 1.0.0" on the real route, while our own You tab shows "Dawnage · Version 1.4.2". The format and the number
  should be the same everywhere.

### Progress
**Photos** (`photos-empty-*`)
- The structure matches.
- Empty slot: the prototype uses a **sunken well** with an **outline** figure. Ours uses a **raised white card** with a
  **filled** grey figure, which is very bright in dark mode.

**Measurements** (`measurements-*`, `measurements-monthly-*`)
- The chart badge shows the **period** ("Weekly") in the prototype and the **change** ("−1.7 kg") in ours.
- "Latest measurements" wraps onto two lines in ours.
- Tiles:
  - The prototype writes the value at 20 px with a small grey "cm".
  - The prototype's change line "↓ −0.1 cm" carries the unit and is **green** for decreases and grey for increases.
  - Ours shows "cm" at the same size as the number and a grey "↑ +0.2" without a unit.
- Tile order: the prototype runs Waist, Chest, Hips, Arms, Thighs; ours runs Chest, Waist, Hips, Thighs, Arms.
- The odd last tile is half width in the prototype and full width in ours.

### Nutrition (`nutrition-*`)
- The green "(check) Synced" pill is missing.
- The calorie ring is a **partial** coral arc with a grey remainder in the prototype and a **full** coral ring in ours.
- Supplement amounts are **coral** in the prototype and **black** in ours.
- Everything else matches: target card, macro tiles, meal cards, daily total and coach notes. Ours adds
  "20 kcal below daily target".

### Header and tab bar (compared in code)
Our `AppHeader` and `DesignTabs` were checked against the prototype's `.topbar` and `.tabbar` CSS. Bar: 64 px high, fully
rounded, 20 px from the sides, dark `--tab` colour and shadow. Active tab: white, at least 104 px wide. Label: 12 px
semibold.

Both match except:
- The bar's bottom gap: the prototype uses a fixed 18 px; ours uses `max(safe area − 8, 16)`.
- The check-in dot is 9 px with a 1.5 px border in ours and 6 px in the prototype.

These need a device check, because the browser can't show them.

## Deliberate differences (no action needed)
- The check-in hub with its calendar and past days, the full-screen check-in editor, Sleep as a number, "Add macros" and
  the coach note.
- No phone or country code at sign-up, and no demo buttons.
- Export my data, Privacy policy and Delete account on You; Country, Timezone and Program on Profile.
- A darker coral wherever white text sits on coral (contrast).
- The practice check-in link in setup, and "Average from N check-ins" hints.

## Ours-only screens (no prototype frame to compare)
`home-attention`, `nutrition-loading`, `nutrition-empty`, `nutrition-error`, `measurements-empty`,
`photos-unavailable`, `you-exporting`, `checkin-recorded-offline`. Their screenshots are in `ours-only/` (light and dark).
They follow the same design kit, so S1, S7 and S8 apply.

## Prototype frames not compared (no matching gallery screen)
These need a check on a device:
- **Sign in and account:** `auth-forgot`, `auth-update`, `auth-signin-errors`, `auth-signin-password-visible`,
  `auth-signin-updated`, `auth-country-sheet`, `auth-create-mismatch`, `auth-verify-resent`.
- **Check-in:** `checkin-q2-sleep` to `checkin-q7-nutrition`, `checkin-metric-typing`, `checkin-review-offline`,
  `checkin-history-record`.
- **Weekly feedback and assessment:** `feedback-step3`, `feedback-step5`, `feedback-leave-sheet`,
  `assessment-section3`, `assessment-section4`, `assessment-leave-sheet`.
- **Home, progress and nutrition:** `home-scrolled`, `measurements-sheet`, `nutrition-meal-expanded`,
  `photos-capture-*` (4), `photos-compare`, `photos-viewer`.
- **Profile, settings and setup:** `profile-edit-sheet`, `profile-signout-sheet`, `settings-permission-sheet`,
  `settings-reminders-on`, `setup-step1-selected`, `setup-step3-wait`.
- **Workout:** `workout-add-sheet`, `workout-best`, `workout-demo-sheet`, `workout-notes-sheet`,
  `workout-options-sheet`, `workout-overview-sheet`, `workout-plates-sheet`, `workout-replace-sheet`, `workout-saved`,
  `workout-start`, `workout-timed`, `workout-timed-running`.

## Other issues found (not design)
1. **Web start-up crash:** `expo-file-system`'s web stub has no `validatePath`, and the gym pack calls it. Web only.
2. **Web uses the old tab bar:** `AppTabs.web.tsx` always renders the v1 tabs and no logo header, so a browser can never
   show the v2 shell.
3. **Developer warnings on web:**
   - "Received `false` for a non-boolean attribute" on almost every screen.
   - "`<button>` cannot contain a nested `<button>`" on Measurements, Nutrition and You.
4. **Version label differs** between Settings and You (see Settings).
5. **Gallery sample data mixes up details:**
   - The coach is "Maya" on weekly screens and "Riya" elsewhere.
   - "Waist: Asha Rao" on the assessment summary.
   - The sign-in sample lacks "Forgot password?".

## Suggested fix order
1. **S2** progress fill and height. It's one component and fixes about 12 screens, and dark mode too.
2. **S1** coral in-card kickers. It's a tone change at about 20 call sites.
3. **S3** Synced and Saved pills, with a new green tone in `StatusPill`.
4. **S4** halos, plus the coach-card rings.
5. **S7** state layout (`StateCard` placement, skeleton shapes) and **S5** sheet header variants.
6. **Home:** white cards, steps ring, weight bars, "Weigh-in", "Your plan" link, coach card button and type weight, "AS".
7. **Completion screens:** the comparison card, "weekly count" line, today coral, "Start today's session" and History link.
8. **S9:** the missing secondary information. Check first which fields the data provides.
9. **S6, S8 and S10,** then the smaller per-screen items above.

## Image index

Each link opens a side-by-side image (Figma left, ours right).

| Our screen | Images |
| --- | --- |
| `assessment` | [dark-full](pairs/assessment-dark-full.jpg) · [dark](pairs/assessment-dark.jpg) · [light-full](pairs/assessment-light-full.jpg) · [light](pairs/assessment-light.jpg) |
| `assessment-section` | [dark-full](pairs/assessment-section-dark-full.jpg) · [dark](pairs/assessment-section-dark.jpg) · [light-full](pairs/assessment-section-light-full.jpg) · [light](pairs/assessment-section-light.jpg) |
| `assessment-summary` | [dark-full](pairs/assessment-summary-dark-full.jpg) · [dark](pairs/assessment-summary-dark.jpg) · [light-full](pairs/assessment-summary-light-full.jpg) · [light](pairs/assessment-summary-light.jpg) |
| `auth-create` | [dark-full](pairs/auth-create-dark-full.jpg) · [dark](pairs/auth-create-dark.jpg) · [light-full](pairs/auth-create-light-full.jpg) · [light](pairs/auth-create-light.jpg) |
| `auth-forgot-sent` | [dark-full](pairs/auth-forgot-sent-dark-full.jpg) · [dark](pairs/auth-forgot-sent-dark.jpg) · [light-full](pairs/auth-forgot-sent-light-full.jpg) · [light](pairs/auth-forgot-sent-light.jpg) |
| `auth-signin` | [dark-full](pairs/auth-signin-dark-full.jpg) · [dark](pairs/auth-signin-dark.jpg) · [light-full](pairs/auth-signin-light-full.jpg) · [light](pairs/auth-signin-light.jpg) |
| `auth-verify` | [dark-full](pairs/auth-verify-dark-full.jpg) · [dark](pairs/auth-verify-dark.jpg) · [light-full](pairs/auth-verify-light-full.jpg) · [light](pairs/auth-verify-light.jpg) |
| `checkin-done` | [dark-full](pairs/checkin-done-dark-full.jpg) · [dark](pairs/checkin-done-dark.jpg) · [light-full](pairs/checkin-done-light-full.jpg) · [light](pairs/checkin-done-light.jpg) |
| `checkin-hub-start` | [dark-full](pairs/checkin-hub-start-dark-full.jpg) · [dark](pairs/checkin-hub-start-dark.jpg) · [light-full](pairs/checkin-hub-start-light-full.jpg) · [light](pairs/checkin-hub-start-light.jpg) |
| `checkin-hub-vs-history` | [light-full](pairs/checkin-hub-vs-history-light-full.jpg) |
| `checkin-number-sheet` | [dark-full](pairs/checkin-number-sheet-dark-full.jpg) · [dark](pairs/checkin-number-sheet-dark.jpg) · [light-full](pairs/checkin-number-sheet-light-full.jpg) · [light](pairs/checkin-number-sheet-light.jpg) |
| `checkin-numbers` | [dark-full](pairs/checkin-numbers-dark-full.jpg) · [dark](pairs/checkin-numbers-dark.jpg) · [light-full](pairs/checkin-numbers-light-full.jpg) · [light](pairs/checkin-numbers-light.jpg) |
| `checkin-question` | [dark-full](pairs/checkin-question-dark-full.jpg) · [dark](pairs/checkin-question-dark.jpg) · [light-full](pairs/checkin-question-light-full.jpg) · [light](pairs/checkin-question-light.jpg) |
| `checkin-question-selected` | [light](pairs/checkin-question-selected-light.jpg) |
| `checkin-recorded` | [dark-full](pairs/checkin-recorded-dark-full.jpg) · [dark](pairs/checkin-recorded-dark.jpg) · [light-full](pairs/checkin-recorded-light-full.jpg) · [light](pairs/checkin-recorded-light.jpg) |
| `checkin-recorded-offline` | [dark](pairs/checkin-recorded-offline-dark.jpg) · [light](pairs/checkin-recorded-offline-light.jpg) |
| `checkin-resume` | [dark-full](pairs/checkin-resume-dark-full.jpg) · [dark](pairs/checkin-resume-dark.jpg) · [light-full](pairs/checkin-resume-light-full.jpg) · [light](pairs/checkin-resume-light.jpg) |
| `checkin-review` | [dark-full](pairs/checkin-review-dark-full.jpg) · [dark](pairs/checkin-review-dark.jpg) · [light-full](pairs/checkin-review-light-full.jpg) · [light](pairs/checkin-review-light.jpg) |
| `home-attention` | [dark](pairs/home-attention-dark.jpg) · [light](pairs/home-attention-light.jpg) |
| `home` | [dark-full](pairs/home-dark-full.jpg) · [dark](pairs/home-dark.jpg) · [light-full](pairs/home-light-full.jpg) · [light](pairs/home-light.jpg) |
| `home-error` | [dark-full](pairs/home-error-dark-full.jpg) · [dark](pairs/home-error-dark.jpg) · [light-full](pairs/home-error-light-full.jpg) · [light](pairs/home-error-light.jpg) |
| `home-loading` | [dark-full](pairs/home-loading-dark-full.jpg) · [dark](pairs/home-loading-dark.jpg) · [light-full](pairs/home-loading-light-full.jpg) · [light](pairs/home-loading-light.jpg) |
| `home-no-plan` | [dark-full](pairs/home-no-plan-dark-full.jpg) · [dark](pairs/home-no-plan-dark.jpg) · [light-full](pairs/home-no-plan-light-full.jpg) · [light](pairs/home-no-plan-light.jpg) |
| `logger-active` | [dark-full](pairs/logger-active-dark-full.jpg) · [dark](pairs/logger-active-dark.jpg) · [light-full](pairs/logger-active-light-full.jpg) · [light](pairs/logger-active-light.jpg) |
| `logger-editor` | [dark-full](pairs/logger-editor-dark-full.jpg) · [dark](pairs/logger-editor-dark.jpg) · [light-full](pairs/logger-editor-light-full.jpg) · [light](pairs/logger-editor-light.jpg) |
| `logger-ready` | [dark-full](pairs/logger-ready-dark-full.jpg) · [dark](pairs/logger-ready-dark.jpg) · [light-full](pairs/logger-ready-light-full.jpg) · [light](pairs/logger-ready-light.jpg) |
| `logger-rest` | [dark-full](pairs/logger-rest-dark-full.jpg) · [dark](pairs/logger-rest-dark.jpg) · [light-full](pairs/logger-rest-light-full.jpg) · [light](pairs/logger-rest-light.jpg) |
| `logger-review` | [dark-full](pairs/logger-review-dark-full.jpg) · [dark](pairs/logger-review-dark.jpg) · [light-full](pairs/logger-review-light-full.jpg) · [light](pairs/logger-review-light.jpg) |
| `logger-saved-offline` | [dark-full](pairs/logger-saved-offline-dark-full.jpg) · [dark](pairs/logger-saved-offline-dark.jpg) · [light-full](pairs/logger-saved-offline-light-full.jpg) · [light](pairs/logger-saved-offline-light.jpg) |
| `logger-summary` | [dark-full](pairs/logger-summary-dark-full.jpg) · [dark](pairs/logger-summary-dark.jpg) · [light-full](pairs/logger-summary-light-full.jpg) · [light](pairs/logger-summary-light.jpg) |
| `logger-undo` | [dark-full](pairs/logger-undo-dark-full.jpg) · [dark](pairs/logger-undo-dark.jpg) · [light-full](pairs/logger-undo-light-full.jpg) · [light](pairs/logger-undo-light.jpg) |
| `measurements` | [dark-full](pairs/measurements-dark-full.jpg) · [dark](pairs/measurements-dark.jpg) · [light-full](pairs/measurements-light-full.jpg) · [light](pairs/measurements-light.jpg) |
| `measurements-monthly` | [dark-full](pairs/measurements-monthly-dark-full.jpg) · [dark](pairs/measurements-monthly-dark.jpg) · [light-full](pairs/measurements-monthly-light-full.jpg) · [light](pairs/measurements-monthly-light.jpg) |
| `nutrition` | [dark-full](pairs/nutrition-dark-full.jpg) · [dark](pairs/nutrition-dark.jpg) · [light-full](pairs/nutrition-light-full.jpg) · [light](pairs/nutrition-light.jpg) |
| `photos-empty` | [dark-full](pairs/photos-empty-dark-full.jpg) · [dark](pairs/photos-empty-dark.jpg) · [light-full](pairs/photos-empty-light-full.jpg) · [light](pairs/photos-empty-light.jpg) |
| `profile` | [dark-full](pairs/profile-dark-full.jpg) · [dark](pairs/profile-dark.jpg) · [light-full](pairs/profile-light-full.jpg) · [light](pairs/profile-light.jpg) |
| `settings` | [dark-full](pairs/settings-dark-full.jpg) · [dark](pairs/settings-dark.jpg) · [light-full](pairs/settings-light-full.jpg) · [light](pairs/settings-light.jpg) |
| `setup-1` | [dark-full](pairs/setup-1-dark-full.jpg) · [dark](pairs/setup-1-dark.jpg) · [light-full](pairs/setup-1-light-full.jpg) · [light](pairs/setup-1-light.jpg) |
| `setup-2` | [dark-full](pairs/setup-2-dark-full.jpg) · [dark](pairs/setup-2-dark.jpg) · [light-full](pairs/setup-2-light-full.jpg) · [light](pairs/setup-2-light.jpg) |
| `setup-3` | [dark-full](pairs/setup-3-dark-full.jpg) · [dark](pairs/setup-3-dark.jpg) · [light-full](pairs/setup-3-light-full.jpg) · [light](pairs/setup-3-light.jpg) |
| `shell-checkin-editor` | [light](pairs/shell-checkin-editor-light.jpg) |
| `shell-checkin-tab` | [light](pairs/shell-checkin-tab-light.jpg) |
| `shell-home` | [dark](pairs/shell-home-dark.jpg) · [light](pairs/shell-home-light.jpg) |
| `shell-login` | [dark](pairs/shell-login-dark.jpg) · [light](pairs/shell-login-light.jpg) |
| `shell-measurements-page` | [dark](pairs/shell-measurements-page-dark.jpg) · [light](pairs/shell-measurements-page-light.jpg) |
| `shell-nutrition-tab` | [light](pairs/shell-nutrition-tab-light.jpg) |
| `shell-photos-page` | [dark](pairs/shell-photos-page-dark.jpg) · [light](pairs/shell-photos-page-light.jpg) |
| `shell-profile-page` | [dark](pairs/shell-profile-page-dark.jpg) · [light](pairs/shell-profile-page-light.jpg) |
| `shell-settings-page` | [dark](pairs/shell-settings-page-dark.jpg) · [light](pairs/shell-settings-page-light.jpg) |
| `shell-training-day` | [light](pairs/shell-training-day-light.jpg) |
| `shell-training-tab` | [light](pairs/shell-training-tab-light.jpg) |
| `shell-weekly-page` | [light](pairs/shell-weekly-page-light.jpg) |
| `shell-you-tab` | [dark](pairs/shell-you-tab-dark.jpg) · [light](pairs/shell-you-tab-light.jpg) |
| `training-day-detail` | [dark-full](pairs/training-day-detail-dark-full.jpg) · [dark](pairs/training-day-detail-dark.jpg) · [light-full](pairs/training-day-detail-light-full.jpg) · [light](pairs/training-day-detail-light.jpg) |
| `training-empty` | [dark-full](pairs/training-empty-dark-full.jpg) · [dark](pairs/training-empty-dark.jpg) · [light-full](pairs/training-empty-light-full.jpg) · [light](pairs/training-empty-light.jpg) |
| `training-error` | [dark-full](pairs/training-error-dark-full.jpg) · [dark](pairs/training-error-dark.jpg) · [light-full](pairs/training-error-light-full.jpg) · [light](pairs/training-error-light.jpg) |
| `training-exercise-sheet` | [dark-full](pairs/training-exercise-sheet-dark-full.jpg) · [dark](pairs/training-exercise-sheet-dark.jpg) · [light-full](pairs/training-exercise-sheet-light-full.jpg) · [light](pairs/training-exercise-sheet-light.jpg) |
| `training-history` | [dark-full](pairs/training-history-dark-full.jpg) · [dark](pairs/training-history-dark.jpg) · [light-full](pairs/training-history-light-full.jpg) · [light](pairs/training-history-light.jpg) |
| `training-loading` | [dark-full](pairs/training-loading-dark-full.jpg) · [dark](pairs/training-loading-dark.jpg) · [light-full](pairs/training-loading-light-full.jpg) · [light](pairs/training-loading-light.jpg) |
| `training-plan` | [dark-full](pairs/training-plan-dark-full.jpg) · [dark](pairs/training-plan-dark.jpg) · [light-full](pairs/training-plan-light-full.jpg) · [light](pairs/training-plan-light.jpg) |
| `training-resume-banner` | [dark-full](pairs/training-resume-banner-dark-full.jpg) · [dark](pairs/training-resume-banner-dark.jpg) · [light-full](pairs/training-resume-banner-light-full.jpg) · [light](pairs/training-resume-banner-light.jpg) |
| `training-workout-summary` | [dark-full](pairs/training-workout-summary-dark-full.jpg) · [dark](pairs/training-workout-summary-dark.jpg) · [light-full](pairs/training-workout-summary-light-full.jpg) · [light](pairs/training-workout-summary-light.jpg) |
| `weekly` | [dark-full](pairs/weekly-dark-full.jpg) · [dark](pairs/weekly-dark.jpg) · [light-full](pairs/weekly-light-full.jpg) · [light](pairs/weekly-light.jpg) |
| `weekly-review` | [dark-full](pairs/weekly-review-dark-full.jpg) · [dark](pairs/weekly-review-dark.jpg) · [light-full](pairs/weekly-review-light-full.jpg) · [light](pairs/weekly-review-light.jpg) |
| `weekly-scale` | [dark-full](pairs/weekly-scale-dark-full.jpg) · [dark](pairs/weekly-scale-dark.jpg) · [light-full](pairs/weekly-scale-light-full.jpg) · [light](pairs/weekly-scale-light.jpg) |
| `weekly-sent` | [dark-full](pairs/weekly-sent-dark-full.jpg) · [dark](pairs/weekly-sent-dark.jpg) · [light-full](pairs/weekly-sent-light-full.jpg) · [light](pairs/weekly-sent-light.jpg) |
| `weekly-step` | [dark-full](pairs/weekly-step-dark-full.jpg) · [dark](pairs/weekly-step-dark.jpg) · [light-full](pairs/weekly-step-light-full.jpg) · [light](pairs/weekly-step-light.jpg) |
| `weekly-step-vs-step2` | [light-full](pairs/weekly-step-vs-step2-light-full.jpg) |
| `you` | [dark-full](pairs/you-dark-full.jpg) · [dark](pairs/you-dark.jpg) · [light-full](pairs/you-light-full.jpg) · [light](pairs/you-light.jpg) |

Overview sheets: [sheet-assessment](sheets/sheet-assessment.jpg) · [sheet-auth](sheets/sheet-auth.jpg) · [sheet-checkin](sheets/sheet-checkin.jpg) · [sheet-dark-1](sheets/sheet-dark-1.jpg) · [sheet-dark-2](sheets/sheet-dark-2.jpg) · [sheet-logger](sheets/sheet-logger.jpg) · [sheet-misc](sheets/sheet-misc.jpg) · [sheet-progress](sheets/sheet-progress.jpg) · [sheet-shell-2](sheets/sheet-shell-2.jpg) · [sheet-shell](sheets/sheet-shell.jpg) · [sheet-states](sheets/sheet-states.jpg) · [sheet-weekly](sheets/sheet-weekly.jpg) · [sheet-you](sheets/sheet-you.jpg)

Ours-only screens: [checkin-recorded-offline-dark-full](ours-only/checkin-recorded-offline-dark-full.jpg) · [checkin-recorded-offline-dark](ours-only/checkin-recorded-offline-dark.jpg) · [checkin-recorded-offline-light-full](ours-only/checkin-recorded-offline-light-full.jpg) · [checkin-recorded-offline-light](ours-only/checkin-recorded-offline-light.jpg) · [home-attention-dark-full](ours-only/home-attention-dark-full.jpg) · [home-attention-dark](ours-only/home-attention-dark.jpg) · [home-attention-light-full](ours-only/home-attention-light-full.jpg) · [home-attention-light](ours-only/home-attention-light.jpg) · [measurements-empty-dark](ours-only/measurements-empty-dark.jpg) · [measurements-empty-light](ours-only/measurements-empty-light.jpg) · [nutrition-empty-dark](ours-only/nutrition-empty-dark.jpg) · [nutrition-empty-light](ours-only/nutrition-empty-light.jpg) · [nutrition-error-dark](ours-only/nutrition-error-dark.jpg) · [nutrition-error-light](ours-only/nutrition-error-light.jpg) · [nutrition-loading-dark-full](ours-only/nutrition-loading-dark-full.jpg) · [nutrition-loading-dark](ours-only/nutrition-loading-dark.jpg) · [nutrition-loading-light-full](ours-only/nutrition-loading-light-full.jpg) · [nutrition-loading-light](ours-only/nutrition-loading-light.jpg) · [photos-unavailable-dark](ours-only/photos-unavailable-dark.jpg) · [photos-unavailable-light](ours-only/photos-unavailable-light.jpg) · [you-exporting-dark-full](ours-only/you-exporting-dark-full.jpg) · [you-exporting-dark](ours-only/you-exporting-dark.jpg) · [you-exporting-light-full](ours-only/you-exporting-light-full.jpg) · [you-exporting-light](ours-only/you-exporting-light.jpg)
