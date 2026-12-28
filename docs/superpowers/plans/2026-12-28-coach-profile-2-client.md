# Coach Profile, Part 2: The Client's App. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client sees who coaches them on Home, and opens a profile that shows only what was filled in and looks finished either way.

**Architecture:** One hook reads the profile of the client's own coach and gives the `CoachView` of `shared/coach-profile.ts`. One sheet, mounted once in the signed-in layout, draws its parts. `CoachAvatar` takes the place of the plain letter wherever the coach stands beside a note, and opens the sheet when there is something to open.

**Tech Stack:** Expo, React Native and its web version, TanStack Query, expo-image, `@gorhom/bottom-sheet` through `DesignSheet`. Tests: Jest, Playwright for the web app.

**Spec:** `docs/superpowers/specs/2026-12-28-coach-profile-design.md`, section 4. **Needs Part 1 merged and migration 25 live.**

## Before you start

- Branch `feat/coach-profile-client` from the latest `main`. The plans and the owner's screens are there after Part 1.
- **How it looks:** `mobile/design-reference/figma-make-coach/`, re-created with `mobile/src/design`. Never import from it.
- No migration. One draft PR into `main`. Mark it ready after "Finish". Never merge.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.**
- **The repository is public.** Made-up people only, and pictures drawn for the test.
- **Nothing a client reads says that something is missing.** No frame, dash, "not added yet", stand-in picture or error message about the profile. A read that fails means: the name alone, as today.
- **`coachView` decides what is shown.** No screen asks a second time whether a field is filled in.
- **The words of the profile are kept for reading without a signal. Pictures and their addresses aren't.**
- **One new dependency, `expo-clipboard`,** for the ID of a certificate. Nothing else.
- The rules of `mobile/DESIGN.md` hold: 44 px targets, 4.5 to 1 contrast, large text, Reduce Motion, a screen reader's focus into the sheet and back.
- **Every task ends with** `npm run verify` in `mobile/`, and the web tests it touched.

## Where the app differs from the owner's screens on purpose

| In the screens | In the app | Why |
|---|---|---|
| A drawn face where there is no photo | The name, large, with the title under it | The owner's rule |
| "Your coach will be assigned soon" | Nothing | Nobody filled it in |
| Three different icons in How I coach | The same small mark for every line | Coaches type their own lines |
| Certificates always open, with an ID and a drawn picture | Only with a picture or an ID, and only what is there | The owner's rule |
| The handle can be pulled up to full screen | The sheet is as high as its content, at most 90% of the screen, and scrolls | Like every other sheet of the app |
| "WhatsApp contact isn't available in this preview", "Sample credential details" | Not there | Only for the prototype |

## Review Focus

1. **A profile with one or two things in it.** A small card at the bottom, not a tall empty sheet. Test: Task 3 `very little`.
2. **The photo is slow, gone or can't be loaded.** The name must never be unreadable or missing meanwhile. Test: Task 3 `the photo`.
3. **The client gets another coach.** Neither the old name nor the old photo stays, also not from what the phone kept. Test: Task 1 `another coach`.
4. **An older dashboard or a profile with a field the app doesn't know.** It leaves it out. Test: Task 1 `unknown fields`.
5. **The coach's picture inside another sheet** (the exercise sheet). It doesn't open a sheet over a sheet. Test: Task 2 `inside a sheet`.

---

### Task 1: Reading the profile

**Files:** Create: `mobile/src/hooks/useCoachProfile.ts` and its test, `mobile/src/features/coach/useCoachMedia.ts` and its test · Modify: `mobile/src/lib/gym-pack.ts`, `mobile/src/hooks/usePackData.ts`, `mobile/e2e/web/fake-supabase.ts`

```ts
/** The client's coach and what their profile shows. `view` is null without a coach, and while it isn't known whether there is one. */
export function useCoachProfile(): { view: CoachView | null; small: PhotoUrl | null };
/** Signed for an hour, renewed before that, kept in memory only. A path that isn't this coach's is left out. */
export function useCoachMedia(coachId: string | undefined, paths: (string | null)[]): Record<string, PhotoUrl>;
```

- Key `['coach-profile', userId, coachId]`, read only when `useCoach` says `assigned`, stale after 30 minutes like the coach. It holds the row and the certificates. It goes into the gym-ready pack.
- Numbers may arrive as text, and lists as null: both are read as `coachView` expects them.

- [ ] **Step 1: Write the failing tests:** no coach; a coach without a profile; a full one; a failed read gives the name alone; `unknown fields`; `another coach`: the new key has nothing of the old; the pack keeps the words and no address of a picture; without a signal the words are there. **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): the profile of the client's own coach is read, and kept for offline"`

### Task 2: The coach on Home and beside notes

**Files:** Create: `mobile/src/features/coach/CoachProvider.tsx`, `CoachAvatar.tsx`, `CoachLine.tsx` and tests · Modify: `mobile/app/(app)/_layout.tsx`, `mobile/src/features/home/v2/{HomeView,HomeScreenV2}.tsx`, `mobile/src/features/nutrition/v2/NutritionView.tsx`, `mobile/src/features/training/v2/{PlanView,TrainingDayView,ExerciseSheet}.tsx`, `mobile/src/features/running/v2/parts.tsx`

```ts
/** null when there is nothing more to see than the name. */
export function useOpenCoach(): (() => void) | null;
/** The coach's small photo, else their first letter as today. A button "Open {name}'s profile" when it opens something. */
export function CoachAvatar(props: { size: 'small' | 'large'; opens?: boolean }): ReactNode;
```

- **The line on Home** stands under the day pill: small photo, "Your coach **Riya Menon**", and an arrow only when it opens. Without a coach it isn't there, and nothing keeps its place while it is read.
- The plan update card on Home shows the photo in its circle.
- The photo appears over the letter once it is loaded. If it fails, the letter stays.

- [ ] **Step 1: Write the failing tests:** Home with no coach, a name only (text, no button), a profile (one button of at least 44 px); each place shows the photo and opens the profile; `inside a sheet`; a failed photo leaves the letter; a name of 60 letters at 320 px. **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): the coach's face and name on Home and beside their notes"`

### Task 3: The profile

**Files:** Create: `mobile/src/features/coach/CoachSheet.tsx`, `CoachProfileView.tsx` and tests · Modify: `mobile/src/design/Sheet.tsx` (an option that shows the title as small as a kicker), `mobile/src/design/Icon.tsx` (seal, chat and copy, from the owner's file)

- One component for each kind of part, in the order they come. One gap between all parts, set once by the list and never by a part.
- **The photo:** 4:5, cut with `contentPosition` at the point of the face, name and title on a dark fade. While it loads, name and title stand on the quiet surface in the same place. If it can't be loaded, or without a signal, the top without a photo takes its place.
- **About:** "Read more" only when the text is longer than five lines at the client's text size.
- **WhatsApp** opens the address of the part. If it can't be opened, the number is shown to copy.
- The parts arrive one after the other the first time only, and at once with Reduce Motion.

- [ ] **Step 1: Write the failing tests:** the eight mixes of Part 1's preview, each with the same headings; `very little`: with a title alone the sheet is under half the screen; `the photo`: loading, failed, offline; one, two and three facts; achievements with, without and with some years; large text; light and dark; the reader's focus goes to the title and back to what opened it. **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): the coach's profile, with what is there"`

### Task 4: One certificate, and switching it on

**Files:** Create: `mobile/src/features/coach/CertificateSheet.tsx` and its test, `mobile/e2e/web/coach.spec.ts` · Modify: `client/src/hooks/useCoachProfile.ts` (`PROFILE_LIVE = true`), `client/src/pages/CoachProfilePage.tsx`, `scripts/dash-shots/coach-profile.spec.ts`, `mobile/DESIGN.md`

- It opens over the profile, and closing it leads back to the same place. The picture stands whole, never cut, and can be opened large. A picture that can't be loaded is left out here too.
- **The ID** has a button "Copy ID", which then says "Copied".
- **The dashboard's line** becomes: "Clients see it in the web app. The phone app shows it from its next version on."

- [ ] **Step 1: Write the failing tests:** each mix of picture, issuer, year, ID and check; copy. In the web app at 390 and 320 px: from Home to the profile, a certificate and back; a coach with only a name; a client without a coach; the profile without a connection. **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat: clients can see their coach's profile"`

### Finish

- [ ] `npm run verify` and `npm run test:web` in `mobile/`; in the root `npm run check`, every script test, `npm run build`, `npm run dash:shots`. Fix a test that fails even once.
- [ ] PR description: what a client sees, pictures beside the owner's design (light and dark; full, half, almost empty, only a name), that the web app has it once merged and the phone app needs a new version, and what wasn't tried.
- [ ] Mark the PR ready. Wait until GitHub's checks are green. Don't merge.
