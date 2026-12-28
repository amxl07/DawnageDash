# Coach Profile, Part 1: Database and Dashboard. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coach fills in their own profile and sees at once how clients will see it, whatever they leave out. An admin can do the same for any coach, and marks certificates as checked.

**Architecture:** One migration adds `coach_profiles`, `coach_certificates` and the private bucket `coach_media`. `shared/coach-profile.ts` decides which parts a profile has and in which form. The dashboard's preview uses it now, the client's app in Part 2, so both leave out the same things. One form page serves the coach and the admin.

**Tech Stack:** Postgres with row security and Storage (Supabase), React 18, wouter, TanStack Query, Tailwind. Tests: `tsx --test`, the Playwright shots, `scripts/db-tests` on a throwaway Postgres.

**Spec:** `docs/superpowers/specs/2026-12-28-coach-profile-design.md`, approved by the owner on 28 December 2026. This plan covers its sections 4 (the rules), 5 and 6.

## Before you start

- Branch `feat/coach-profile-dashboard` from the latest `main`, then merge `docs/coach-profile-design` into it. That brings the spec, both plans, a draft of the migration and the owner's screens.
- **The migration is number 25.** 24 belongs to the meal logger. Neither needs the other, so it doesn't matter which is merged first.
- **How it looks:** `mobile/design-reference/figma-make-coach/`. Its README says what in it is only a placeholder.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.
- **The migration goes onto the live database before this PR is merged,** because the Coaches page reads the new tables from then on. The reviewer applies it. Say this at the top of the PR.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.**
- **The repository is public.** No real coach's name, number, photo or certificate. Tests use made-up people and pictures drawn for the test.
- **A client never reads that something is missing.** No empty frame, dash, "not added yet" or stand-in picture in anything a client sees, and so in the preview.
- **Every field is optional.** No red stars, and nothing that counts how complete a profile is.
- **Only an admin gives the seal,** through `check_certificate`, for the version they looked at.
- **A coach's phone number is never put into the profile by itself.** One tap takes it over from the account, and only Save stores it.
- **The words on the page:** "My profile", "What your clients see", "Certifications", "Mark as checked", "Checked by Dawnage on 12 Nov 2026", "Credentials checked by Dawnage".
- **Clients can't see profiles before Part 2.** `PROFILE_LIVE = false` adds one line to the page: "Clients can't see profiles yet. What you save now is there when they can."
- **No new dependency. Tokens only.** 44 px touch targets on phones. Reuse `PageHeader`, `CARD`, `CardError`, `CardSkeleton`, `StatusChip`, `AlertDialog`, `useLeaveGuard`.
- **Every task ends with** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the shots of the pages it touched.

## Review Focus

1. **A coach swaps the picture of a certificate after it was checked.** The seal must not stand beside something nobody saw. Test: Task 1 `the picture under the seal`.
2. **Any mix of filled and empty fields.** No heading without something under it, no double gap. Tests: Task 2 `every mix`, Task 4 `the preview in every mix`.
3. **An iPhone photo:** lying on its side, HEIC, 12 megapixels, with the place where it was taken inside. Test: Task 3 `pictures from phones`.
4. **Two people save the same profile.** The second is told, and nothing typed is lost. Tests: Task 1 `an old revision`, Task 3 `somebody else saved`.
5. **Malayalam, Hindi, emoji and very long words.** Nothing is cut in the middle of a letter, and nothing pushes the page sideways. Tests: Task 2 `other scripts`, Task 4 at 320 px.

---

### Task 1: Migration 25

**Files:**
- Move: `docs/superpowers/plans/2026-12-28-coach-profile-migration-25-draft.sql` to `sqlmigrationfiles/2026-12-28_25_coach_profiles.sql`
- Create: `sqlmigrationfiles/rollback/2026-12-28_25_coach_profiles.rollback.sql`, `docs/review/2026-12-28-migration-25-runbook.md`, `scripts/db-tests/coach-profiles.mjs`
- Modify: `scripts/db-tests/permissions.mjs`, `scripts/db-tests/local-supabase-stub.sql` (a small `storage.buckets` and `storage.objects` with row security, as live)

**The draft is the decision.** It was tried out with most of the attacks below. Change it where a test or a review shows a fault, and say so in the PR.

| | The coach's own clients | The coach | Admin | Everybody else |
|---|---|---|---|---|
| `coach_profiles`, `coach_certificates` | Read | Read and write their own | Read and write | Nothing |
| `checked_at`, `checked_by` | Read | Read | Only through `check_certificate(p_id, p_checked, p_revision)` | Nothing |
| A file that the profile or a certificate names | Read | Read | Read | Nothing |
| A file that nothing names | Nothing | Read and delete | Read and delete | Nothing |

- [ ] **Step 1: Write the tests** in `coach-profiles.mjs`, each write as the signed-in person, as `running-plans.mjs` does it:
  - `who reads and writes what`: each cell of the table, for a coach, another coach, an admin, a client, another coach's client, a client without a coach, and `anon`. A client can't make a profile for themselves, or make another coach their own.
  - `the shape`: refused are blank text, spaces at the ends, one item or character more than each limit, a list in a list, an achievement with a year as text or with more fields, a number without "+", a reply time that isn't in the list, a day other than the 1st, a photo in somebody else's folder, a photo without its small one.
  - `an old revision` changes no row, for the profile and for a certificate.
  - `the seal`: the coach can't set it by insert, by update or through the function. An admin can't give it for an older revision (error `55000`). Saving the same values again keeps it. A change of each of the five fields takes it away, also when an admin makes the change.
  - `the picture under the seal`: a file in use can't be deleted, renamed or replaced. A name that a certificate uses already can't be uploaded.
  - `alerts`: a new certificate makes one alert for each admin, and a second one on the same day none. A change of a checked one makes one. What an admin adds makes none.
  - `at most 12`, also when two are added at the same moment.
  - `deleting the coach` takes the profile with it; `deleting the admin who checked` keeps the seal; `a second run is harmless`; `the rollback, twice`; `the runbook: every query of it`.
- [ ] **Step 2: Run them** on the draft as it is: `sh scripts/db-tests/with-local-pg.sh scripts/db-tests/coach-profiles.mjs`. Correct the draft where one fails. Expected at the end: PASS, also `permissions.mjs`.
- [ ] **Step 3: Write the rollback and the runbook**, like those of migration 22: look first, apply, check, and the way back. The runbook also says that a green backup run may have saved nothing, that an admin who deletes a coach's account empties `coach_media/{id}` by hand, and gives a query for files that nothing names.
- [ ] **Step 4: Commit.** `git commit -m "feat(db): coach profiles and checked certificates (migration 25)"`

### Task 2: The rules for what is there

**Files:** Create: `shared/coach-profile.ts`, `shared/coach-media.ts`, `scripts/coach-profile.test.ts`, `scripts/coach-media.test.ts`

**Interfaces:**

```ts
// shared/coach-profile.ts, pure
export const REPLY_HOURS = [1, 4, 12, 24, 48] as const;
export const LIMITS: { title: 60; about: 1000; availability: 60; specialties: [8, 30]; approach: [5, 80]; languages: [8, 30]; achievements: [10, 100]; certificates: 12; certificate: 100; issuer: 100; credentialId: 60 };
export interface Achievement { year: number | null; text: string }
export interface CoachProfile { coach_id: string; title: string | null; photo: string | null; photo_small: string | null; face_x: number | null; face_y: number | null; coaching_since: number | null; clients_coached: number | null; reply_hours: number | null; specialties: string[]; about: string | null; approach: string[]; achievements: Achievement[]; languages: string[]; availability: string | null; whatsapp: string | null; with_dawnage_since: string | null; revision: number }
export interface CoachCertificate { id: string; coach_id: string; name: string; issuer: string | null; year: number | null; credential_id: string | null; picture: string | null; checked_at: string | null; revision: number }

export interface ShownCertificate { id: string; name: string; /** "American Council on Exercise · 2019" */ detail: string | null; checked: string | null; credentialId: string | null; picture: string | null; opens: boolean }
export type ProfilePart =
  | { kind: 'top'; name: string; title: string | null; photo: { path: string; x: number; y: number } | null }
  | { kind: 'checked' }
  | { kind: 'facts'; tiles: { value: string; caption: string; label: string }[] }   // two or three
  | { kind: 'fact'; text: string }                                                  // the only one, as a sentence
  | { kind: 'specialties'; items: string[] }
  | { kind: 'about'; text: string }
  | { kind: 'approach'; lines: string[] }
  | { kind: 'certificates'; items: ShownCertificate[] }
  | { kind: 'achievements'; dated: { year: number; text: string }[]; undated: string[] }
  | { kind: 'practical'; languages: string[]; availability: string | null }
  | { kind: 'whatsapp'; url: string }
  | { kind: 'since'; text: string };
export interface CoachView { /** null without a name: then nothing is shown at all. */ name: string | null; small: string | null; /** false with only a name: there is nothing more to see. */ opens: boolean; parts: ProfilePart[] }
/** The parts in the order of the page, each only when it has something to show. `today` is YYYY-MM-DD. */
export function coachView(name: string | null, profile: CoachProfile | null, certificates: CoachCertificate[], today: string): CoachView;

/** What is typed, as it is stored: null, or no line, when there is nothing to see in it. */
export function tidyText(text: string): string | null;
export function tidyLines(lines: string[]): string[];
/** "+919876543210" from "+91 98765 43210" or "0091…"; null when it isn't a number with its country code. */
export function phoneNumber(text: string): string | null;

// shared/coach-media.ts
export const COACH_MEDIA_BUCKET = 'coach_media';
export function coachMediaPath(coachId: string, kind: 'photo' | 'small' | 'certificate', id: string): string;   // {coach}/photo-{id}.jpg
export function isCoachMediaPath(path: string, coachId: string): boolean;
```

**The rules** beside those in section 4 of the spec:
- **Facts,** in the words of the owner's screens: `6 yrs` "coaching", `140+` "clients", `~4 hrs` "Replies in" (`~1 hr`, `~1 day`, `~2 days`). As the only fact: "6 years of coaching", "140+ clients coached", "Replies in about 4 hours". A coach who started this year: `2026` "coaching since", or "Coaching since 2026". Fewer than 10 clients stand without the "+".
- **Achievements:** those with a year newest first, then those without, in the order they were typed.
- **Certificates:** the newest year first, those without a year last, then by name. `opens` only with a picture or an ID.
- **"checked"** only with at least one certificate and all of them checked.
- **Tidying** takes away spaces at the ends of each line and more than one empty line in a row. A text with nothing but spaces and invisible characters is nothing. The joining characters inside Malayalam and Hindi words and emoji stay. The same item twice in a list, whatever its capitals, counts once.
- `coachView` tidies again. A blank that got into the database some other way still isn't shown.

- [ ] **Step 1: Write the failing tests:**
  - `only a name`: `opens` is false and `parts` is only the top. An empty profile gives the same as none. Without a name `parts` is empty.
  - `every mix`: for all 16,384 combinations of the 14 things that can be filled in, no part is empty, each kind stands at most once, the order is always the same, and what is filled in is there.
  - `one, two and three facts`; `this year`; `a year to come` reads as this year; `9 and 10 clients`.
  - `three of four certificates checked`: no line "checked", three have their date. A certificate with only a name: `detail` null, `opens` false.
  - `other scripts`: "കരുത്ത്", "शक्ति" and a family emoji are stored as typed; a line of U+200B alone is nothing.
  - `phoneNumber`: spaces, dashes and brackets go; "98765 43210" and "+91 12" are null.
  - `isCoachMediaPath`: another coach, `..`, a wrong ending and a wrong kind are refused.
- [ ] **Step 2: Run** `npx tsx --test scripts/coach-profile.test.ts scripts/coach-media.test.ts`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat: what a coach profile shows, one set of rules for both apps"`

### Task 3: My profile, the form

**Files:**
- Create: `client/src/pages/CoachProfilePage.tsx`, `client/src/hooks/useCoachProfile.ts`, `client/src/lib/coach-media.ts`, and in `client/src/components/coach-profile/`: `ProfileForm.tsx`, `ListField.tsx`, `PhotoField.tsx`; `scripts/dash-shots/coach-profile.spec.ts`
- Modify: `client/src/App.tsx`, `client/src/components/shell/AccountMenu.tsx`, `scripts/dash-shots/fake-supabase.ts`, `scripts/dash-shots/fixtures.ts`

**Interfaces:**

```ts
// useCoachProfile.ts
export const PROFILE_LIVE = false;
export function useCoachProfile(coachId: string): { profile: CoachProfile | null | undefined; certificates: CoachCertificate[] | undefined; name: string | null; accountPhone: string | null; failed: boolean; retry: () => void };
/** "conflict": somebody else saved it since it was read, and nothing was changed. */
export function useSaveProfile(coachId: string): (draft: ProfileDraft, photo: NewPhoto | 'same' | 'none') => Promise<'saved' | 'conflict'>;
// lib/coach-media.ts
/** A JPEG of at most 1,600 px and 1 MB, upright, with nothing in it but the picture. Throws PictureError with words for the person. */
export function readPicture(file: File): Promise<Blob>;
/** 256 px square around the face. `size` is the part of the shorter side it shows, from 0.2 to 1. */
export function smallPicture(photo: Blob, face: { x: number; y: number }, size: number): Promise<Blob>;
export function useCoachMedia(paths: string[]): Map<string, string>;   // signed addresses, in one request, never stored
```

- **Addresses:** `/coach/profile` for the coach, with "My profile" in the menu under their name. `/admin/coaches/:id/profile` for an admin. An admin who is viewing as a coach and opens the first is sent to the second. Anybody else goes where the Problems page sends them. An id that isn't a coach's: "This coach wasn't found", with a link to Coaches.
- **The form,** in cards: Photo and title · About · Quick facts · Specialties and How I coach · Certifications (Task 5) · Achievements · Languages, availability and WhatsApp. Lists have one input per line, "Add" while there is room, and a remove button that names its line. Enter in the last line adds one. The limit is said only when it is near or passed.
- **Photo:** choose or drop one file. Then tap the face; with the keyboard, arrow keys move the mark. A slider, "Small picture", from closer to wider. Both pictures are shown as clients see them: 4:5 with the face in view, and round. "Remove photo" takes both away.
- **Both cuts use the face point:** the large one with `object-position: {x}% {y}%`. The small one is a file of its own, so the app loads a few KB on Home.
- **WhatsApp:** "Use the number of my account" fills the field. An admin reads "Use the number of {name}'s account".
- **Save** uploads new pictures first, then writes the row (an insert when there was none, otherwise an update of the revision that was read), then deletes pictures nothing names any more. If the row can't be written, the new pictures are deleted. If the answer is lost, the row is read again before anything is called failed.
- **Conflict:** "{name or an admin} changed this profile meanwhile. Nothing was overwritten." What was typed stays in the form. "Load the newer one" asks first.
- **Leaving with changes** asks: "Leave without saving?"

- [ ] **Step 1: Write the failing tests** at 1440 and 390: fill in everything, save, reload; save only a title; empty a full profile; blank lines and spaces aren't stored; each limit; an insert that finds a row already there; `somebody else saved`; a lost answer; a failed upload keeps the form and the old photo; leaving with and without changes; the account's number is stored only after Save; the form by keyboard alone; a failed read shows Retry and never an empty form.
  `pictures from phones`: a JPEG with orientation 6 is upright; the stored file has no EXIF; a PNG with transparency gets white; 6,000 × 4,000 px becomes at most 1,600 px and 1 MB; a file the browser can't read says "This picture can't be opened here. Choose a JPG or PNG."
- [ ] **Step 2: Run** `npm run dash:build:shots && npx playwright test -c playwright.dash.config.ts coach-profile`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): a coach fills in their profile"`

### Task 4: What your clients see

**Files:** Create: `client/src/components/coach-profile/ProfilePreview.tsx` · Modify: `client/src/pages/CoachProfilePage.tsx` · Test: `scripts/dash-shots/coach-profile.spec.ts`

- It draws `coachView` of what is typed, saved or not, in a phone 390 px wide, after `mobile/design-reference/figma-make-coach/`. Beside the form from 1280 px on, where it stays in sight. Below that, behind the button "What your clients see".
- **Two pictures:** the line on Home, and the profile. With only a name the first is plain text, and in place of the second stands, outside the phone: "With only your name there is nothing more to open." This is the page speaking to the coach.
- Nothing in the phone can be pressed but the certificates and "Read more". It follows the dashboard's light and dark.

- [ ] **Step 1: Write the failing tests:** `the preview in every mix` for eight chosen mixes: everything, about half, only a photo, only a title, one fact, one certificate, only WhatsApp, only a name. In each: the headings that are there, each with something under it; the same gap between all parts; no dash and no "add". It changes while typing. At 320 px nothing scrolls sideways, also with a word of 60 letters. The name on a white photo keeps a contrast of 4.5 to 1.
- [ ] **Step 2: Run it.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): the profile as clients will see it, while it is typed"`

### Task 5: Certificates and their check

**Files:** Create: `client/src/components/coach-profile/Certificates.tsx`, `CertificateDialog.tsx` · Modify: `client/src/hooks/useCoachProfile.ts` · Test: `scripts/dash-shots/coach-profile.spec.ts`

**Interfaces:**

```ts
export function useCertificates(coachId: string): {
  save: (certificate: CertificateDraft, picture: Blob | 'same' | 'none') => Promise<'saved' | 'conflict'>;   // a new one, or the revision that was read
  remove: (certificate: CoachCertificate) => Promise<void>;
  check: (certificate: CoachCertificate, checked: boolean) => Promise<'saved' | 'conflict'>;                 // admins
};
```

- **Each certificate is saved by itself,** in a dialog: name, issuer, year, ID, picture. Only the name is needed, because a certificate without one can't be shown.
- **The coach reads** beside each: "Checked on 12 Nov 2026", or "Not checked yet. Clients see it without the seal." Changing a checked one says before saving: "Changing it takes the seal away until an admin has looked again."
- **An admin** sees the picture and the ID large, with "Mark as checked", and later "Take the check away". When the certificate changed meanwhile: "This certificate changed. Look at it again." The new version is loaded, and nothing was marked.
- **A picture that can't be loaded** says so here, to coach and admin. "Mark as checked" then needs a second press: "The picture didn't load. Mark it anyway?"
- **Removing** asks first. The 13th can't be added: "12 is the most."

- [ ] **Step 1: Write the failing tests:** add, change and remove; a certificate with only a name; an admin checks one; `the coach changed it while the admin was looking`; a coach has no "Mark as checked"; the alert in the bell leads to the page; the picture is read by a screen reader as "{name}, certificate"; focus goes back to the certificate after the dialog.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): certificates, and the check by an admin"`

### Task 6: Coaches

**Files:** Modify: `client/src/pages/AdminCoachesPage.tsx`, `client/src/lib/admin-coaches.ts` · Test: `scripts/admin-coaches.test.ts` (or where its tests are), `scripts/dash-shots/admin-coaches.spec.ts` (likewise)

```ts
/** "No profile yet", "Photo · 3 certificates", "No photo · about · 1 certificate". For admins only. */
export function profileWords(view: CoachView): string;
```

- One line under each coach's email, a chip "1 to check" when a certificate waits, and the button "Profile". The numbers of the page don't wait for this read. If it fails, the line is "–".

- [ ] **Step 1: Write the failing tests:** the words of a full, a small and no profile; the chip; a failed read leaves the rest of the page as it is; the row at 390 px. **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): which coach has a profile, and what waits for a check"`

### Finish

- [ ] All of: `npm run check`, `npm run dash:colors`, every script test, `npm run build`, all `scripts/db-tests`, the full `npm run dash:shots`, and in `mobile/` `npm run verify`. Fix a test that fails even once.
- [ ] The dashboard's design document gets a paragraph about "My profile".
- [ ] PR description: the migration first and why, what a coach and an admin can do, pictures at 1440 and 390 of a full, a half and an almost empty profile, that clients can't see any of it before Part 2, and each change to the draft of the migration.
- [ ] Mark the PR ready. Wait until GitHub's checks are green. Don't merge.

## Not in this plan

- What clients see in the app: Part 2.
- Drafts, an approval before a profile goes live, a history of changes, sorting by hand, a public page, reminding coaches of an empty profile.
- Deleting forgotten files by itself. A file is uploaded only when somebody presses Save, and the runbook has a query for leftovers.
