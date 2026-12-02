# Figma Redesign Phase 6: Auth and Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sign-in, account creation, verification, password recovery and the three-step setup in the new design, over v1's logic, plus the restyled country and timezone pickers.

**Architecture:** Same pattern as Phases 4c–5c. `login.tsx`'s logic moves into `useAccountEntry` and `reset-password.tsx`'s into `useResetPassword`, with no visual change. Setup already has `useSetupController`. The v2 views render from those hooks behind `useDesign('auth' | 'setup')`. `DesignSheet` gains a `list` mode, so the two pickers can host a virtualised list.

**Tech Stack:** Expo SDK 57, expo-router, `@gorhom/bottom-sheet` (`BottomSheetFlatList`), the `@/design` kit.

**Spec:** [Roadmap](2026-12-01-figma-redesign-roadmap.md) Phase 6; design inventory §1.1 AuthScreen and §1.2 SetupFlow (`mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma design replication plan/design_inventory.md`, lines 92–217).

## Rulings

### Auth

1. **Header and copy.** The logo, then an eyebrow, a headline and one line per mode, from the inventory table:
   - sign in;
   - create;
   - verify;
   - forgot;
   - reset sent;
   - choose a new password (the `reset-password` route).
2. **Sign in:**
   - Email ("name@example.com") and Password, with one eye toggle for password visibility.
   - "Forgot password?", "Sign in", and "New to Dawnage? **Create an account**".
   - v1's checks and messages: "Enter a valid email address.", "Enter your password.", and `friendlyAuthError`.
   - Return moves to the next field.
3. **Create:**
   - Full name, Email, Password (hint "At least 6 characters"), and Confirm password ("Passwords do not match.", checked before v1's `submitAccountEntry`).
   - **No phone field and no country-code sheet:** v1's sign-up doesn't store a phone number, and Profile has it.
   - "Create my account", then "Already have an account? **Sign in**".
4. **Verify:**
   - "We sent a verification link to **{email}**", then "WHAT HAPPENS NEXT" with three numbered rows.
   - "Resend verification email", with v1's cooldown ("Resend in {n}s") and v1's messages.
   - "Use a different email", with v1's note that it starts a new account request.
   - "Back to sign in".
   - The prototype's "I’ve verified" demo shortcut is not built: the verification link signs the user in, and the auth layout redirects.
5. **Forgot and reset sent:**
   - Forgot: Email, then "Send reset link" and "Back to sign in".
   - Reset sent: the 72 px ink check disc, "Reset instructions are on their way to **{email}**.", v1's "Open the link on this device…" guidance, and "Back to sign in". No "Open reset link" demo button.
6. **Choose a new password:**
   - v1's link handling and its messages for expired or broken links.
   - New password and Confirm password, then "Update password".
   - On success, v1 signs the user out and the screen goes to sign-in with the notice "Your password has been updated." (`?updated=1`).

### Setup

7. **Frame:**
   - The logo, then "SETUP" with "Step n of 3" and a 5 px bar.
   - Title and subtitle from v1 (they already match the design).
   - A footer with "Back" (72 px) and the primary button; v1's save errors show above it.
8. **Step 1:**
   - Four goal cards (46 px icon disc; an ink check when selected), with v1's labels and details.
   - "Choose a focus to continue." shows under Continue while nothing is chosen.
9. **Step 2:**
   - Three numbered rows on a raised card, with v1's copy, plus the footnote "No perfect days required. Just a clearer picture of you."
   - "Try a practice check-in" keeps v1's guide sheet. It is restyled in Phase 7.
10. **Step 3:**
    - Two start choices, with v1's copy.
    - A timezone row ("Your timezone" / zone / "Change") that opens the v2 timezone picker.
    - The primary button reads "Start my first check-in", "Go to my Home" or "Choose how to begin" (disabled), as in v1, and routes through `setupDestination`.

### Pickers

11. `CountryPickerV2` and `TimezonePickerV2` are `DesignSheet list` sheets:
    - a search field: 50 px, radius 18, sunken, search icon; "Search country" / "Search timezone";
    - a `BottomSheetFlatList` of rows: min-height 52, hairline dividers; the name, the code for countries, and a check on the selected row;
    - choosing a row selects it and closes the sheet.
    
    Profile v2 and Setup v2 switch to them.

## Global Constraints

- Nothing outside `mobile/` and `docs/` changes. `shared/` is untouched.
- No DB change.
- `verify:ui`: no `components/ui` and no hex in `/v2/` or `src/design`.
- The v1 screens and their tests are unchanged.

## Review Focus

- A second tap during a sign-in, sign-up or reset request does nothing (v1's in-flight guard).
- Switching modes mid-request ignores the late result (v1's request generation).
- The resend button stays disabled through the cooldown.
- Setup's Continue stays disabled until a goal is chosen, and on step 3 until a start choice is made.
- The pickers' search matches spaces in zone names ("New York" finds `America/New_York`).

---

### Task 1: Design kit additions and pickers

**Files:** `src/design/Sheet.tsx` (`list` prop), `src/design/BrandLogo.tsx` (the header's logo, shared), `src/features/shell/v2/AppHeader.tsx`, `src/features/pickers/v2/{CountryPickerV2,TimezonePickerV2}.tsx`, `src/features/profile/v2/ProfileV2.tsx`, plus tests.

- [ ] `DesignSheet list`: a fixed 85 % height and no outer scroll view.
- [ ] Pickers per Ruling 11; Profile v2 uses them.
- [ ] Tests:
  - searching filters by name and code (country) and by spaced names (timezone);
  - choosing a row calls `onSelect` and closes the sheet.
- [ ] Commit.

### Task 2: Auth

**Files:** `src/features/auth/useAccountEntry.ts`, `src/features/auth/useResetPassword.ts`, `src/features/auth/v2/{AuthViews,AuthV2,ResetPasswordV2}.tsx`, `app/(auth)/login.tsx`, `app/(auth)/reset-password.tsx`, plus tests.

- [ ] `useAccountEntry()` returns v1's state and its `switchMode`, `signIn`, `signUp`, `forgot` and `resend` handlers. v1 renders from it, with tests unchanged.
- [ ] `useResetPassword()` does the same for the reset screen.
- [ ] Views per Rulings 1–6; route switches; gallery `auth-signin`, `auth-create`, `auth-verify`, `auth-forgot-sent`.
- [ ] Tests:
  - invalid email shows "Enter a valid email address.";
  - create with mismatched passwords shows "Passwords do not match." and doesn't call `signUp`;
  - verify shows the email and the cooldown label;
  - the eye toggle reveals both password fields;
  - `?updated=1` shows the notice.
- [ ] Commit.

### Task 3: Setup

**Files:** `src/features/onboarding/v2/{SetupViews,SetupV2}.tsx`, `app/(app)/onboarding.tsx`, plus tests.

- [ ] Views per Rulings 7–10 over `useSetupController`; route switch; gallery `setup-1`, `setup-2`, `setup-3`.
- [ ] Tests:
  - Continue is disabled with the hint until a goal is chosen;
  - step 3's primary label follows the choice;
  - the final Continue routes to `setupDestination`;
  - the timezone row opens the picker.
- [ ] Commit.

### Task 4: Docs and full verification

- [ ] DESIGN.md "Built in Phase 6"; roadmap Phase 6 row built.
- [ ] Full verify (both typechecks, lint, `verify:ui`, `jest`).
- [ ] Commit `docs: Phase 6 auth and setup`.
