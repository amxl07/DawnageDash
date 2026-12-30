# Release preparation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything in the code that has to be right before the first store build of the phone app.

**Architecture:** Two pull requests, one after the other. The first moves the late-meal question to where the client tapped. The second makes a store build use the current design, brings the privacy page up to date, updates the Expo packages and corrects the roadmap.

**Tech Stack:** Expo SDK 57, expo-router, EAS Build, React 18 and Vite (the privacy page), Jest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-meal-logger-design.md` (Task 1); `docs/superpowers/plans/2026-12-03-figma-redesign-phase-7-finish.md` (why there are two designs).

## Global Constraints

- The repository is public: no client names, ids, emails or live numbers.
- Never run SQL on the live database, never deploy a function, never use the service role key, never start an EAS build, and don't merge anything.
- No migration. Nothing changes in `supabase/`.
- The old design (v1) stays in the code. It is deleted only after the owner has checked a build on a real phone.
- The web app's build and its first load stay within the budget of `scripts/web-postbuild.mjs`.

## Review Focus

- A production build that is started without the design setting: it must stop with a clear message, not make an app with the old design.
- The late-meal question after a tap on the last card, on a 320 px phone with large text: all of it can be read and tapped above the tab bar.
- Logging two meals quickly one after the other: the question is never there twice and never under the wrong card.
- A meal that is still waiting for a signal: no question until it has been sent, as now.
- A package update that changes how a screen looks or how the web app starts.

---

## Pull request 1: `feat/late-meal-question`

Skip this if a pull request for it exists already.

### Task 1: The question appears where the client tapped

**Files:** Modify `mobile/src/features/meals/v2/TodayView.tsx` and `CheckInOffer.tsx`. Tests: `TodayView.test.tsx`, `CheckInOffer.test.tsx`, `mobile/e2e/web/meals.spec.ts`.

**Interfaces:** `TodayView` keeps one value for the day it shows, `answeredMeal: LoggedMealType | null`: the meal that was logged or changed last during this visit, by a tap on its card or on the meal's own page. `CheckInOffer` is rendered exactly once: below the card of `answeredMeal`, or at the top when that is null. Its props, its words and when it asks don't change.

- [ ] Tests first:
  - a tap on "Ate as planned" on Dinner: the question is directly after Dinner's card, and not at the top;
  - back from Dinner's own page after saving: the same place;
  - back without saving: it stays where it was;
  - Nutrition opened anew, or another day chosen: at the top;
  - the older question, "Add 1,640 kcal to today's check-in?", follows the same rules;
  - there is never more than one question on the page.
- [ ] The cards above the question don't move when it appears. If part of it is hidden by the tab bar or below the screen, the page scrolls only as far as needed to show all of it, without movement when Reduce Motion is on.
- [ ] A tap in the first moment after it appears does nothing, as with a card that has just changed its height (`SECOND_TAP`).
- [ ] Screen readers hear the question once. The focus stays where it was.
- [ ] Browser tests at 390 and 320 px: log Dinner last after a check-in, and tap Update without scrolling by hand.
- [ ] Everything under "Finish". Pictures at 390 px in light and dark. Mark it ready.

---

## Pull request 2: `chore/release-preparation`

Start from the latest `origin/main`. It doesn't wait for pull request 1.

### Task 2: A store build always has the current design

Today `eas.json` doesn't set `EXPO_PUBLIC_DESIGN`, and without it `src/design/variant.ts` falls back to v1: no meal logger, no running plans, no coach profile.

**Files:** Modify `mobile/eas.json`, `mobile/app.config.ts`. Test: `mobile/src/__tests__/app-config.test.ts`.

- [ ] Tests first:
  - every profile in `eas.json` that isn't `development` ends up with `EXPO_PUBLIC_DESIGN` = `v2`, also through `extends`;
  - an installable production build (`EAS_BUILD=true`, `APP_VARIANT=production`) without `EXPO_PUBLIC_DESIGN=v2` throws `Set EXPO_PUBLIC_DESIGN=v2 for production builds: without it the app opens in the old design.`;
  - preview builds and sideload builds keep working with either design.
- [ ] `eas.json`: `"EXPO_PUBLIC_DESIGN": "v2"` in the `env` of `preview` and `production`.
- [ ] `app.config.ts`: the check, beside the one for the privacy page's address.
- [ ] Commit.

### Task 3: A new kind of public key works in the app

The backend's provider replaces its public key ("anon") by a "publishable" key, which starts with `sb_publishable_` and isn't a token with three parts. The owner puts it in the same setting, `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

**Files:** Test: `mobile/src/lib/env.test.ts` or the test that covers `env.ts`. Modify `mobile/.env.example`, `mobile/src/lib/env.ts` only if needed.

- [ ] Look for every place that reads the key or sends a request without supabase-js (photo uploads, account deletion, the export). None may take the key apart or need the old form. Say in the pull request what you found.
- [ ] Test: the configuration counts as complete with a made-up `sb_publishable_` key.
- [ ] `.env.example` says that both kinds work, and that the secret key never belongs there.
- [ ] Commit.

### Task 4: The privacy page says what the app does today

**Files:** Modify `client/src/pages/Privacy.tsx`. Test: the page tests that open `/privacy`.

- [ ] Add, in the page's plain style:
  - **What we collect:** "Meals you log: the foods and amounts, notes, and photos if you add them." · "Runs you log: distance, time, effort, notes, and heart rate or pain if you enter them." · "Notifications: if you allow them in the phone app, a code for your device and its time zone, so that we can send them."
  - **Who can see it:** meal photos are private and shown through short-lived links, like progress photos. Notifications travel through Expo and through Apple or Google.
  - **How long we keep it:** "Photos of meals are deleted about 60 days after the meal. The foods and numbers stay."
  - **Deleting your account:** the list also names runs, meals and meal photos.
- [ ] Check each sentence against the code (`meal_logs`, `run_logs`, `push_tokens`, `supabase/functions/`). Leave out what you can't confirm, and say so in the pull request.
- [ ] `UPDATED` is the day of the change. The pull request shows the whole new text, because the owner approves it before the merge.
- [ ] Commit.

### Task 5: Expo packages

- [ ] In `mobile/`: `npx expo install --fix` within SDK 57, then `npx expo-doctor` passes every check. No new major version of anything.
- [ ] `npm audit fix` without `--force`. What stays is listed in the pull request: the package, whether it runs in the app or only while building, and why it stays.
- [ ] The web export stays within its budget. Compare the pictures of Home, Check In, Training, Nutrition and You at 390 px before and after, in light and dark.
- [ ] Commit the packages on their own, so that they can be taken back alone.

### Task 6: The roadmap

**Files:** Modify `docs/ROADMAP.md`, `mobile/README.md`.

- [ ] `docs/ROADMAP.md`:
  - the table of applied migrations gets 22 and 23 (28 December 2026), 24 and 25 (29 December 2026), with their runbooks;
  - the date for the new keys is "early 2027", as the provider's documentation says now;
  - the redesign counts as done, apart from deleting v1 after the owner's check on a phone;
  - "Store release" names what is in this plan and links to it.
- [ ] `mobile/README.md` says which design a build has, and that production always has v2.
- [ ] Commit.

---

### Finish (for each pull request)

- [ ] In `mobile/`: `npm run verify`, the web export, and every Playwright test. In the root: `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the dashboard's page tests that the change touches. Fix a test that fails even once.
- [ ] Open the pull request as a draft early. Mark it ready when GitHub's checks are green. Don't merge.

## Not in this plan

- The build itself, the store pages and the tests on real phones. The owner does these.
- Deleting v1.
- The server functions' own key. It follows once the owner has made the new keys.
