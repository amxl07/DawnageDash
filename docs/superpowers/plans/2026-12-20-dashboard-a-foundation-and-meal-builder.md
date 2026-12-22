# Dashboard Plan A: Foundation and Meal Plan Builder — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the coach dashboard the Dawnage v2 look and shell, put client pages in the URL, and replace the free-text meal editor with an item-by-item meal plan builder backed by a clean food list and an atomic save.

**Architecture:**
- Re-theme the existing React/Vite/shadcn app through its CSS variables and about 12 base components.
- Add one app shell with a capsule sidebar.
- Wrap the existing client pages in a `/clients/:id/:tab` route that sets `viewedUserId`.
- Meal plans become structured items:
  - A pure nutrition module does all the maths and is fully unit-tested.
  - One additive database migration adds the `items` column, food list fields, weekly reviews and a `save_meal_plan` function.
  - The phone app keeps reading `description` and the totals, which are generated from the items.

**Tech Stack:** React 18, Vite, Tailwind 3, shadcn/ui (Radix), wouter, TanStack Query 5, supabase-js 2, recharts, next-themes 0.4 (already a dependency), cmdk (already), tsx `--test` for unit tests, Playwright for screenshots, a throwaway local Postgres for SQL tests (`scripts/db-tests/with-local-pg.sh`).

**Spec:** `docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md` (approved 2026-12-20). The visual reference is the design canvas "Dawnage coach dashboard redesign" (https://claude.ai/artifact/AWtLwUFr8BVMo1ZL1BmavP): Today, Clients, Client page · Overview, and Client page · Nutrition · Meal plan builder.

## Global Constraints

- Work in `client/`, `shared/` only where a task says so, `scripts/`, `sqlmigrationfiles/`, `docs/`, plus root `tailwind.config.ts`, `client/index.html`, `package.json` (scripts and the one new dev dependency named in Task 1). Never touch `mobile/`.
- Supabase anon key only. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.
- **Never run a migration against the live database.** SQL is tested only on the throwaway local Postgres. The owner applies migration 18 after a backup (Task 7 ends at that gate).
- Data hooks, queries, mutations, row security and `data-testid`s stay unchanged unless a task says otherwise.
- No new runtime dependencies. The one new dev dependency is `@playwright/test@1.66.0` (Task 1).
- Colours come only from theme tokens (Task 2). No raw Tailwind palette classes (`bg-red-500`, `text-gray-600`…) and no hex values in `client/src/**/*.tsx`, except the files still listed in `scripts/dash-colors-allowlist.json`. A task never adds a file to that list.
- Fonts:
  - Sora (500/600) for page titles, section titles, numbers and buttons.
  - Inter (400/500/600) for body, tables and forms.
  - Poppins is removed.
  - Nothing a coach must read is smaller than 12px.
- Meal types are exactly `'Breakfast' | 'Mid Morning Snack' | 'Lunch' | 'Evening Snack' | 'Dinner'` (no hyphen), and the day is `'Daily'`.
- Copy is sentence case, plain, with no exclamation marks. Coach-facing pages name the client ("Asha's check-ins"), never "your fitness journey".
- Every task ends with these passing:
  - `npm run check`
  - `npm run build`
  - `npm run dash:colors`
  - `npx tsx --test scripts/*.test.ts`
  - plus, for UI tasks, `npm run dash:shots`, with the before and after screenshots of the touched pages attached to the PR.

## Review Focus

1. **A plan saved before this change (text only, no `items`) is opened in the new builder.** It must show each meal's saved text and numbers exactly ("Written meal") and must not recalculate them. Test: Task 9, `fromRows keeps legacy meals untouched`.
2. **A food's values change after a plan was published.** The plan's numbers must not change until the coach clicks "Refresh numbers". Test: Task 8, `itemNutrients uses the item snapshot, not the current food`.
3. **The publish fails halfway** (network drops or a policy refuses). The client's previous plan must still be there. Test: Task 7, `save_meal_plan is all-or-nothing`.
4. **A coach changes the unit back and forth** (g → katori → g). The amount of food must stay within one rounding step, never jump. Test: Task 8, `convertQuantity round trip stays within a step`.
5. **A client who has allergies written as a sentence** ("Allergic to peanuts and prawns"). Both foods get the warning, and "no" or "none" never warns. Test: Task 8, `allergyWarning reads sentences and ignores none`.

---

## File structure

| Path | Responsibility |
|---|---|
| `scripts/dash-shots/{fake-supabase.ts,fixtures.ts,shots.spec.ts,serve.mjs}`, `playwright.dash.config.ts` | Screenshot harness with fake data (Task 1) |
| `scripts/check-dash-colors.mjs`, `scripts/dash-colors-allowlist.json` | Colour guard (Task 2) |
| `client/src/index.css`, `tailwind.config.ts`, `client/index.html` | Tokens, fonts, appearance (Task 2) |
| `client/src/components/ui/*.tsx` (12 files) | Restyled base components (Task 3) |
| `client/src/components/dash/{StatusChip,PageHeader,StatTile,SegmentedTabs}.tsx` | Small shared pieces (Task 3) |
| `client/src/components/shell/{AppShell,AppSidebar2,TopBar,AccountMenu,ClientSearch}.tsx` | One shell for coach and admin (Task 4) |
| `client/src/pages/client/{ClientWorkspace,ClientTabs}.tsx`, `client/src/components/client/ClientHeader.tsx`, `client/src/lib/client-routes.ts` | Client pages in the URL (Task 5) |
| `client/src/lib/nutrition/food-checks.ts`, `scripts/food-list/{check-foods.ts,make-review-sql.ts}`, `scripts/food-list.test.ts` | Food checks and review tooling (Task 6) |
| `sqlmigrationfiles/2026-12-20_18_meal_items_and_reviews.sql` (+ `rollback/…`), `scripts/db-tests/meal-items.mjs`, `scripts/db-tests/local-supabase-stub.sql` | Migration 18 and its SQL tests (Task 7) |
| `client/src/lib/nutrition/{types,units,compute,targets,scale,describe,search,guards,legacy,plan-io}.ts`, `scripts/nutrition.test.ts`, `scripts/fixtures/meal-plan-asha.ts` | Pure nutrition module (Tasks 8–9) |
| `client/src/hooks/{useFoods,useClientMealPlan,useMealDraft}.ts`, `client/src/lib/meal-plan-save.ts` | Data access for the builder (Task 10) |
| `client/src/components/meal-builder/*.tsx` | The builder UI (Task 11) |
| `client/src/components/MealTemplateTable.tsx`, `client/src/hooks/useTemplates.ts`, `scripts/convert-meal-templates.ts` | Templates on the builder (Task 12) |

---

### Task 1: Screenshot harness with sample data

**Files:**
- Create: `scripts/dash-shots/fake-supabase.ts`
- Create: `scripts/dash-shots/fixtures.ts`
- Create: `scripts/dash-shots/shots.spec.ts`
- Create: `scripts/dash-shots/serve.mjs`
- Create: `playwright.dash.config.ts`
- Modify: `package.json`: dev dependency `@playwright/test@1.66.0`, plus scripts `dash:build:shots`, `dash:shots`.
- Modify: `.gitignore`: add `dist-dash-shots/`, `test-results/dash-shots/`.

**Interfaces:**
- Produces: `npm run dash:shots [-- --grep <route>]` writes `test-results/dash-shots/<name>-<viewport>-<theme>.png` for every route in `ROUTES`. Later tasks add routes to `ROUTES`.
- Produces: `fixtures.ts` exports `COACH_ID`, `ADMIN_ID`, `clientId(i: number)`, `TABLES: Record<string, Row[]>`, and `authUser(role: 'coach' | 'admin')`.

- [ ] **Step 1: Write the fixtures.** Model them on the design canvas.
  - **Coach:** Riya Menon, with 8 clients: Vikram Shah, Karan Malhotra, Rahul Iyer, Sana Qureshi, Asha Rao, Neha Kapoor, Priya Nair and Arjun Mehta.
  - **Each client** has the package, start date, check-in gaps, weekly check-ins (with real column names from `sqlmigrationfiles/create_weekly_check_ins.sql`), measurements, photos and `coach_notes`.
  - **Asha** has the 5 `meal_plans` rows of 1,564 kcal (text only, as today) and `active_meal_plan` `{"calories":1600,"dietType":"Eggetarian"}`.
  - **`food_items`:** the 26 template foods plus 20 common Indian foods, each consistent with 4P+4C+9F.
  - **`meal_templates`:** Vegetarian, Eggetarian and Non-Vegetarian × 1200–2200.
  - **Fixed date:** today = 2026-12-19, timezone Asia/Kolkata.
- [ ] **Step 2: Write `fake-supabase.ts`.** It's a Playwright `route` handler for `https://preview.invalid/**`.
  - **Reads:** answers PostgREST `GET` with `eq`, `neq`, `gte`, `lte`, `gt`, `lt`, `in`, `is`, `ilike`, `order` and `limit`, and honours `Accept: application/vnd.pgrst.object+json`.
  - **Writes:** echoes `POST`, `PATCH` and `DELETE`, and answers `rpc/*` with `[]`.
  - **Auth:** `auth/v1/*` returns the session for the role.
  - **Realtime:** `realtime/*` is aborted.
  - Copy the approach of `mobile/scripts/design-diff/fake-supabase.ts`.
- [ ] **Step 3: Write `shots.spec.ts`.**
  - **Routes:** `ROUTES` is a list of `{ name, path, role, viewedUserId?, waitFor }`. Start with today's routes: `/coach/clients`, `/coach/templates`, `/`, `/check-ins`, `/plans`, `/weekly-feedback` and `/workout-logs` (the last five as the coach viewing Asha), plus `/admin/dashboard`, `/admin/coaches` and `/admin/business`.
  - **Viewports:** 1440×900, 1280×800, 1024×768 and 390×844.
  - **Themes:** `light` and `dark` (until Task 2, dark only).
  - **Session:** set the session in `localStorage` key `sb-preview-auth-token`, and `dawnage_viewed_user_id` in `sessionStorage` when given.
  - **Capture:** a full-page screenshot.
- [ ] **Step 4: Add the scripts.**
  - `dash:build:shots`: `VITE_SUPABASE_URL=https://preview.invalid VITE_SUPABASE_ANON_KEY=fake vite build --outDir dist-dash-shots --emptyOutDir`.
  - `dash:shots`: `npm run dash:build:shots && playwright test -c playwright.dash.config.ts`.
  - The config starts `node scripts/dash-shots/serve.mjs dist-dash-shots 4321`, an SPA server that falls back to `index.html`.
- [ ] **Step 5: Run `npm run dash:shots`.**
  - Expected: 60 PNGs (15 routes × 4 viewports, dark), no page errors (the spec fails on `pageerror`).
  - Spot-check that `07-plans-meal`-style shots show Asha's 1,564 kcal plan.
- [ ] **Step 6: Commit.** `git add scripts/dash-shots playwright.dash.config.ts package.json package-lock.json .gitignore && git commit -m "test(dashboard): screenshot harness with sample data"`

---

### Task 2: Theme tokens, fonts, appearance and the colour guard

**Files:**
- Modify: `client/src/index.css` (`:root`, `.dark`), `tailwind.config.ts`, `client/index.html`, `client/src/App.tsx` (ThemeProvider)
- Create: `client/src/components/shell/ThemeProvider.tsx`, `scripts/check-dash-colors.mjs`, `scripts/dash-colors-allowlist.json`
- Modify: `package.json` script `dash:colors`

**Interfaces:**
- Produces: Tailwind colour names. These are the only colours later tasks may use:
  - `background`, `foreground`, `card`, `popover`, `border`, `input`, `ring`, `primary`, `secondary`, `muted`, `accent`, `destructive`
  - `sunken`, `raised`, `brand`, `brand-ink`, `brand-soft`
  - `success`, `success-soft`, `warning`, `warning-soft`, `danger`, `danger-soft`
  - `capsule`, `capsule-hover`, `chart-1..5`
- Produces: shadows `shadow-raised`, `shadow-sunken`, `shadow-float`, `shadow-brand`; radii `rounded-sm` (14px), `rounded-md` (16px), `rounded-lg` (24px), `rounded-xl` (28px), `rounded-full`; fonts `font-sans` (Inter), `font-display` (Sora).
- Produces: `useAppearance(): { appearance: 'light' | 'dark' | 'system'; setAppearance(v): void }`, stored by next-themes under the key `dawnage-dash-theme`.

- [ ] **Step 1: Write the colour guard first.**
  - `scripts/check-dash-colors.mjs` scans `client/src/**/*.tsx`. It fails on any match of `/\b(bg|text|border|from|to|via|ring|fill|stroke)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|white|black)(-\d{2,3})?\b/` or `/#[0-9a-fA-F]{3,8}\b/` in a file not listed in `scripts/dash-colors-allowlist.json`.
  - It prints `file:line match`.
  - Generate the allowlist with today's offenders (34 files). Add `npm run dash:colors`.
  - Run it: PASS (everything allowed).
- [ ] **Step 2: Set the tokens in `client/src/index.css`.**

  | Variable | Light (HSL) | Dark (HSL) |
  |---|---|---|
  | `--background` | `0 0% 91%` | `0 0% 8%` |
  | `--foreground`, `--card-foreground`, `--popover-foreground` | `0 0% 4%` | `0 0% 96%` |
  | `--card`, `--popover`, `--raised`, `--card-border`, `--popover-border` | `0 0% 100%` | `0 0% 14%` |
  | `--sunken`, `--muted` | `0 0% 88%` | `0 0% 4%` |
  | `--muted-foreground` | `0 0% 36%` | `0 0% 65%` |
  | `--border` | `0 0% 83%` | `0 0% 20%` |
  | `--input` | `0 0% 48%` | `0 0% 42%` |
  | `--ring` | `2 64% 46%` | `14 81% 68%` |
  | `--primary` | `12 63% 45%` | `12 63% 45%` |
  | `--primary-foreground` | `0 0% 100%` | `0 0% 100%` |
  | `--secondary` | `0 0% 94%` | `0 0% 17%` |
  | `--secondary-foreground` | `0 0% 4%` | `0 0% 96%` |
  | `--accent`, `--brand-soft` | `16 65% 90%` | `13 40% 16%` |
  | `--accent-foreground`, `--brand-ink` | `15 68% 38%` | `14 81% 68%` |
  | `--brand` | `13 68% 56%` | `13 68% 56%` |
  | `--destructive`, `--danger` | `3 71% 41%` | `5 100% 72%` |
  | `--danger-soft` | `5 76% 94%` | `5 43% 16%` |
  | `--success` / `--success-soft` | `148 60% 26%` / `142 37% 90%` | `146 49% 53%` / `139 35% 14%` |
  | `--warning` / `--warning-soft` | `40 100% 29%` / `41 68% 89%` | `43 72% 59%` / `43 55% 13%` |
  | `--capsule` / `--capsule-hover` | `0 0% 31%` / `0 0% 37%` | `0 0% 18%` / `0 0% 23%` |
  | `--sidebar`, `--sidebar-primary` | = capsule | = capsule |
  | `--sidebar-foreground` | `0 0% 100%` | `0 0% 100%` |
  | `--chart-1..5` | ink, brand, success, warning, `210 100% 45%` | dark equivalents |

  Shadows, in light / dark:
  - `--shadow-raised`: `0 10px 28px rgba(0,0,0,.07), 0 1px 2px rgba(0,0,0,.04)` / `0 12px 30px rgba(0,0,0,.32), 0 1px 2px rgba(0,0,0,.4)`.
  - `--shadow-sunken`: `inset 0 2px 6px rgba(0,0,0,.07), inset 0 -1px 0 rgba(255,255,255,.55)` / `inset 0 3px 8px rgba(0,0,0,.55), inset 0 -1px 0 rgba(255,255,255,.05)`.
  - `--shadow-float`: `0 14px 34px rgba(0,0,0,.22)`.
  - `--shadow-brand`: `0 6px 16px rgba(220,100,68,.27)`.
  - Respect `prefers-reduced-motion` with one global rule that sets transition durations to 0.
- [ ] **Step 3: Update `tailwind.config.ts`.**
  - Map the new colour names in Produces to `hsl(var(--x) / <alpha-value>)`.
  - Add the `boxShadow` entries and set the `borderRadius` values in Produces.
  - Set `fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], display: ['Sora', 'Inter', 'sans-serif'] }` and remove `poppins`.
  - Replace the 6 files' `font-poppins` with `font-display`.
- [ ] **Step 4: Update `client/index.html`.**
  - Remove `class="dark"`.
  - The font link loads `Inter:wght@400;500;600` and `Sora:wght@400;500;600;700`.
  - The title becomes `Dawnage · Coach`.
- [ ] **Step 5: Add `ThemeProvider.tsx`.** Wrap next-themes `ThemeProvider` with `attribute="class"`, `defaultTheme="light"`, `enableSystem`, `storageKey="dawnage-dash-theme"`, and export `useAppearance`. Wrap `AppContent` in `App.tsx`.
- [ ] **Step 6: Add `light` to the harness themes and run `npm run dash:shots`.** Expected: light shots exist, and every page is readable (no white-on-white). Note any page that breaks; Task 3 fixes the base components.
- [ ] **Step 7: Run all checks, then commit.** `git commit -m "feat(dashboard): Dawnage v2 tokens, fonts and appearance"`

---

### Task 3: Base components and shared pieces

**Files:**
- Modify (restyle only, same props and exports): `client/src/components/ui/{button,card,input,textarea,select,table,tabs,badge,dialog,sheet,dropdown-menu,popover,tooltip,toast,skeleton,progress}.tsx`
- Create: `client/src/components/dash/StatusChip.tsx`, `PageHeader.tsx`, `StatTile.tsx`, `SegmentedTabs.tsx`

**Interfaces:**
- Produces: `<StatusChip tone="danger" | "warning" | "success" | "brand" | "neutral" label: string dot?: boolean icon?: ReactNode />`. It's a soft background, a dot and a word, 24–26px tall, 12px/600.
- Produces: `<PageHeader title: string eyebrow?: string subtitle?: string actions?: ReactNode />`, with the title in Sora 28/34.
- Produces: `<StatTile label: string value: ReactNode caption?: string tone?: StatusChip['tone'] href?: string />`, a raised 24px-radius card with the value in Sora 36/42.
- Produces: `<SegmentedTabs items: { id: string; label: string; count?: number }[] value: string onChange(id): void ariaLabel: string />`. It's a sunken track with a raised white thumb and `role="tablist"`.

- [ ] **Step 1: Restyle the base components.**
  - **Button:**
    - `default` = `bg-primary text-primary-foreground shadow-brand rounded-full h-11 px-5 font-display font-semibold`.
    - `secondary` = `bg-secondary`.
    - `outline` = raised white with `shadow-raised`.
    - `ghost` = transparent.
    - `destructive` = `bg-danger`.
    - `sm` = h-9, `icon` = 44×44.
  - **Card:** `bg-card rounded-lg shadow-raised border-0`.
  - **Input, Textarea and Select trigger:** `bg-sunken shadow-sunken border border-input/60 rounded-md h-11`, with focus `ring-2 ring-ring`.
  - **Table:** header cells Sora 12px uppercase muted with letter-spacing .4px, rows 56px with hairline `border-b border-border/60`, row hover `bg-secondary/50`.
  - **Tabs list:** `SegmentedTabs` styling.
  - **Dialog and Sheet:** `rounded-xl`.
  - **Popover and Dropdown:** `rounded-md shadow-float`.
- [ ] **Step 2: Write the four shared pieces** with the props above. Status chip colours come from the `*-soft` background and the matching ink token.
- [ ] **Step 3: Run `npm run dash:shots`.** Compare light against dark, and before against after. Expected: no clipped text, and focus rings visible on Tab.
- [ ] **Step 4: Run all checks and commit.** `git commit -m "feat(dashboard): restyle base components, add status chip, stat tile, segmented tabs"`

---

### Task 4: One app shell for coach and admin

**Files:**
- Create: `client/src/components/shell/AppShell.tsx`, `AppSidebar2.tsx`, `TopBar.tsx`, `AccountMenu.tsx`, `ClientSearch.tsx`
- Modify: `client/src/App.tsx` (the three layout branches become one `AppShell` for coach and admin; clients keep today's `AppSidebar` layout until they're redirected), `client/src/hooks/use-mobile.tsx` (`MOBILE_BREAKPOINT = 1024`), `client/src/components/NotificationBell.tsx` (restyle only)

**Interfaces:**
- Consumes: `useAppearance` (Task 2), `StatusChip` (Task 3).
- Produces: `<AppShell role="coach" | "admin">{children}</AppShell>`, with:
  - **Coach menu:** Today `/coach/today`, Clients `/coach/clients`, Templates `/coach/templates`, Food list `/foods`.
  - **Admin menu:** Overview `/admin/dashboard`, Coaches, Clients, Business, Payouts, Templates `/admin/templates`, Food list `/foods`.
  - Until Plan B ships `/coach/today`, the Today item links to `/coach/clients`.

- [ ] **Step 1: Build the sidebar.** Use shadcn `<Sidebar variant="floating" collapsible="icon">` with `--sidebar-width: 15rem` and `--sidebar-width-icon: 5.25rem`.
  - **Panel:** `bg-capsule rounded-xl shadow-float`, with the white wordmark (`@assets/logo.png`) at 148px.
  - **Active item:** a white pill with ink text, Sora 600 and a `text-brand` icon. Other items are white text with `hover:bg-capsule-hover`.
  - **Footer:** the user card (initials avatar on `bg-brand`, name, "Coach · N clients").
  - **Layout:** collapsed to the icon rail from 1024px to 1279px, labels under icons, expanded from 1280px, and a drawer below 1024px.
- [ ] **Step 2: Build the top bar.** It sits inside the canvas, with no border or black bar:
  - Left: the date eyebrow (Sora 13px uppercase muted, e.g. "SATURDAY, 19 DECEMBER").
  - Right:
    - **`ClientSearch`:** a sunken pill showing ⌘K. It opens a cmdk dialog over the coach's clients (name, email) that navigates to `/clients/:id/overview`.
    - **`NotificationBell`:** raised 44px circle with a coral dot.
    - **`AccountMenu`:** name, role, an Appearance radio (Light / Dark / Match device) and Sign out.
- [ ] **Step 3: Add the admin viewing strip.** When an admin is viewing a coach, a `bg-brand-soft text-brand-ink` strip at the top of the content reads "Viewing as {name}" with a "Back to admin" button. This replaces the amber box in `CoachSidebar`.
- [ ] **Step 4: Wire it into `App.tsx`.** Delete the `CoachSidebar` and `AdminSidebar` imports from `App.tsx`; keep their files until Plan C's cleanup card.
- [ ] **Step 5: Add `/coach/clients` and `/admin/dashboard` to the shots at all viewports and run `npm run dash:shots`.**
  - Expected: rail at 1024, full at 1440, drawer at 390, and the active item matches the route.
- [ ] **Step 6: Run all checks and commit.** `git commit -m "feat(dashboard): capsule sidebar shell, top bar, client search, appearance menu"`

---

### Task 5: Client pages in the URL

**Files:**
- Create: `client/src/lib/client-routes.ts`, `client/src/pages/client/ClientWorkspace.tsx`, `client/src/pages/client/ClientTabs.tsx`, `client/src/components/client/ClientHeader.tsx`, `scripts/client-routes.test.ts`
- Modify:
  - `client/src/App.tsx`: the route `/clients/:id/:tab?`, plus redirects.
  - `client/src/pages/Plans.tsx`: add prop `section?: 'training' | 'nutrition'`. When it's set, render only that section without the outer Tabs. Without it, the page is unchanged.
  - `client/src/pages/CoachClientsPage.tsx` and `client/src/pages/AdminClientsPage.tsx`: "Open full dashboard" navigates to `/clients/:id/overview`.

**Interfaces:**
- Produces: `CLIENT_TABS = ['overview', 'check-ins', 'progress', 'training', 'nutrition', 'feedback', 'profile'] as const`, `type ClientTab`, `clientPath(id: string, tab: ClientTab = 'overview'): string`, and `legacyRouteToTab(path: string): ClientTab | null`, which maps `/`→overview, `/check-ins`→check-ins, `/measurements` and `/media`→progress, `/plans` and `/workout-logs`→training, `/weekly-feedback`→feedback, `/profile`→profile.
- Produces: `<ClientHeader clientId: string />` for the header card in spec §9. It shows:
  - Avatar, name, package chip, "Week N of M" (from `package_start_date` and `package_duration`) and goal.
  - The status chip: from `calculateAttentionScore`, high = Needs attention, medium = Watch, low = On track.
  - The facts row: age and height (assessment `q2`, `q3`), weight with the 30-day change, diet type from `active_meal_plan.dietType` or "Not set", allergies (`q64`) or "None listed", and activity (`q69`).
  - "Message on WhatsApp" (`https://wa.me/` + digits of `phone_number`, hidden when there's no number) and "Edit package", which opens the existing `PackageSelectDialog`.
  - The private note (`coach_notes`) with Edit.

- [ ] **Step 1: Write the failing tests** in `scripts/client-routes.test.ts`:

```ts
test('clientPath builds tab urls', () => {
  assert.equal(clientPath('abc'), '/clients/abc/overview');
  assert.equal(clientPath('abc', 'nutrition'), '/clients/abc/nutrition');
});
test('legacyRouteToTab maps old client routes', () => {
  assert.equal(legacyRouteToTab('/plans'), 'training');
  assert.equal(legacyRouteToTab('/media'), 'progress');
  assert.equal(legacyRouteToTab('/weekly-feedback'), 'feedback');
  assert.equal(legacyRouteToTab('/coach/clients'), null);
});
```

- [ ] **Step 2: Run them.** `npx tsx --test scripts/client-routes.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `client-routes.ts`.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Implement `ClientWorkspace`.**
  - On `:id` change it calls `setViewedUserId(id)`, and renders children only once `viewedUserId === id`.
  - An unknown tab redirects to overview.
  - The header and a `SegmentedTabs` of the 7 tabs use links.
  - Tab bodies until Plans B and C replace them:
    - overview → `Dashboard`
    - check-ins → `CheckIns`
    - progress → `Measurements`, then `Media`, stacked
    - training → `<Plans section="training" />`, then `WorkoutLogs`
    - nutrition → `<Plans section="nutrition" />` (Task 11 replaces it)
    - feedback → `WeeklyFeedback`
    - profile → `Profile`
- [ ] **Step 6: Add the redirects.** When the role is coach or admin and `viewedUserId` is set, a legacy client route redirects to `clientPath(viewedUserId, legacyRouteToTab(path))`. The sidebar's Clients item calls `setViewedUserId(null)`.
- [ ] **Step 7: Add the shots and run them.** Add `/clients/<asha>/overview`, `/clients/<asha>/nutrition` and `/clients/<asha>/check-ins` to the shots and run `npm run dash:shots`. Expected: the header shows "Asha Rao · Elite · Week 9 of 26", tabs switch, and refresh keeps the client.
- [ ] **Step 8: Run all checks and commit.** `git commit -m "feat(dashboard): client page at /clients/:id/:tab with header and tabs"`

---

### Task 6: Food list review tooling

**Files:**
- Create: `client/src/lib/nutrition/food-checks.ts` (pure, relative imports; the Food list page in Plan C reuses it), `scripts/food-list/check-foods.ts`, `scripts/food-list/make-review-sql.ts`, `scripts/food-list.test.ts`
- Owner provides: `data/food_items_live.csv`. Ask the owner to run `select * from public.food_items order by name;` in the Supabase SQL editor and download the result as CSV. It's read-only.

**Interfaces:**
- Produces, in `food-checks.ts`: `checkFood(row: FoodRow): FoodFlag[]`, where `FoodFlag = 'calorie_mismatch' | 'impossible_macros' | 'missing_values' | 'duplicate_name'`:
  - `calorie_mismatch`: |4P+4C+9F − kcal| > 25% of kcal when kcal > 20, or 4P+4C+9F > 40 when kcal ≤ 20.
  - `impossible_macros`: P+C+F > 100 for a 100 g/ml base.
  - `duplicate_name`: the same lowercased trimmed name appears more than once.
- Produces: `guessDietTag(name: string): DietTag | null`. Chicken, mutton, fish, prawn, beef, pork, keema, tuna or salmon gives `non_veg`. Egg gives `egg`. Otherwise `null`, to be reviewed.
- Produces: `npx tsx scripts/food-list/check-foods.ts data/food_items_live.csv` writes `data/food-review.csv`. The columns are: `id, name, serving_size, serving_unit, calories, protein, carbs, fats, flags, suggested_diet_tag, keep (yes/no/merge into id), verified (yes/no), diet_tag, aliases (semicolon list), portions (label=base_amount;…), source, notes`. It's sorted so that template foods come first, then flagged foods, then the rest.
- Produces: `npx tsx scripts/food-list/make-review-sql.ts data/food-review.csv` writes `sqlmigrationfiles/2026-12-xx_19_food_list_review.sql`. The file contains `update` statements for the reviewed columns, `hidden = true` for `keep = no`, and merges that repoint nothing (plans snapshot their foods), so merged rows are just hidden. It never deletes.

- [ ] **Step 1: Write the failing tests:**

```ts
test('flags calorie mismatch and impossible macros', () => {
  assert.deepEqual(checkFood({ name: 'Besan', serving_size: 100, serving_unit: 'g', calories: 532, protein: 532, carbs: 58, fats: 7 }),
    ['calorie_mismatch', 'impossible_macros']);
  assert.deepEqual(checkFood({ name: 'Low Fat Paneer', serving_size: 100, serving_unit: 'g', calories: 170, protein: 21, carbs: 4.5, fats: 8 }), []);
});
test('guesses diet tags', () => {
  assert.equal(guessDietTag('Chicken Breast (Raw)'), 'non_veg');
  assert.equal(guessDietTag('Egg Whites'), 'egg');
  assert.equal(guessDietTag('Low Fat Paneer'), null);
});
```

- [ ] **Step 2: Run the tests and check they FAIL. Implement, then run them again and check they PASS.**
- [ ] **Step 3: Run `check-foods.ts` on the owner's export.**
  - Send the owner a summary (counts per flag) and `data/food-review.csv`.
  - The owner's coach or nutritionist fills in `keep`, `verified`, `diet_tag`, `aliases` and `portions` for the template foods plus the ~150 most-prescribed foods.
  - Every portion needs its gram weight. Useful starters:
    - katori 150 g for dal and sabzi, 100 g for curd.
    - roti 30 g atta.
    - glass 200 ml.
    - scoop 30 g.
    - egg 50 g, egg white 33 g.
    - slice 30 g.
  - Values come from the ICMR-NIN IFCT 2017 tables, USDA FoodData Central or the product label. INDB can be used only after its reuse terms are confirmed in writing.
- [ ] **Step 4: Commit the tooling.** The review SQL is generated and committed later, once the sheet comes back, and applied by the owner after migration 18. `git commit -m "chore(food-list): review checklist and SQL generator"`

---

### Task 7: Migration 18: meal items, food list fields, weekly reviews, `save_meal_plan`

**Files:**
- Create: `sqlmigrationfiles/2026-12-20_18_meal_items_and_reviews.sql`, `sqlmigrationfiles/rollback/2026-12-20_18_meal_items_and_reviews.rollback.sql`, `scripts/db-tests/meal-items.mjs`
- Modify: `scripts/db-tests/local-supabase-stub.sql`. Add `meal_plans`, `meal_templates`, `food_items` and `weekly_check_ins` exactly as live, with their current policies, and the `users.active_meal_plan` column and coach update policy.
  - Ask the owner to run the read-only SQL below in the SQL editor, and paste the result into the stub with "read 2026-12-xx" in the comment.

```sql
select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns
 where table_schema='public' and table_name in ('meal_plans','meal_templates','food_items','weekly_check_ins','users') order by table_name, ordinal_position;
select tablename, policyname, cmd, roles, qual, with_check from pg_policies
 where schemaname='public' and tablename in ('meal_plans','meal_templates','food_items','weekly_check_ins','users');
```

**Interfaces:**
- Produces, in SQL:
  1. `alter table public.meal_plans add column if not exists items jsonb;`
  2. New `food_items` columns:
     - `verified boolean not null default false`
     - `diet_tag text check (diet_tag in ('veg','egg','non_veg','vegan'))`
     - `aliases text[] not null default '{}'`
     - `category text`
     - `portions jsonb not null default '[]'`
     - `coach_id uuid references public.users(id) on delete cascade`
     - `source text`
     - `hidden boolean not null default false`
  3. `food_items` policies: replace "Signed-in users can read food items" with:
     - **Read:** `coach_id is null or coach_id = auth.uid() or public.is_admin()`.
     - **Insert, update, delete:** `coach_id = auth.uid() or public.is_admin()`.
     - **Check:** a non-admin can only write rows with `coach_id = auth.uid()` and `verified = false`.
  4. `public.weekly_check_in_reviews` (`weekly_check_in_id uuid primary key references public.weekly_check_ins(id) on delete cascade`, `client_id uuid not null references public.users(id) on delete cascade`, `reviewed_by uuid not null default auth.uid()`, `reviewed_at timestamptz not null default now()`), with RLS:
     - **Select, insert and delete:** `public.is_coach_of(client_id) or public.is_admin()`.
     - **Insert check:** also requires the check-in to belong to `client_id`.
     - Clients can't read it.
  5. `public.mark_weekly_reviewed(p_client uuid, p_up_to timestamptz) returns integer`, security invoker. It inserts a review for each of the client's check-ins with `created_at <= p_up_to` that has none, and returns the count.
  6. `public.save_meal_plan(p_client uuid, p_pointer jsonb, p_meals jsonb) returns setof public.meal_plans`, security invoker, `set search_path = ''`:
     - It raises `42501` unless `public.is_coach_of(p_client) or public.is_admin()`.
     - It raises `22023` unless `p_meals` has exactly the 5 meal types once each, and `p_pointer` has integer `calories` > 0 and `dietType` in ('Vegetarian','Eggetarian','Non-Vegetarian').
     - In one statement block it deletes all of the client's `meal_plans` rows, then inserts 5 rows:
       - `day_of_week 'Daily'`
       - `calories_target` and `diet_type` from the pointer
       - `meal_type`, `description`, `calories`, `protein`, `carbs`, `fats` and `items` from each element
     - It sets `users.active_meal_plan = p_pointer::text` and returns the new rows.
  7. `update public.meal_plans set meal_type = 'Mid Morning Snack' where meal_type = 'Mid-Morning Snack';`
  8. `grant execute` on both functions to `authenticated`.
- Produces, as the TS-side shape: `SaveMealRow = { meal_type: MealType; description: string; calories: number; protein: number; carbs: number; fats: number; items: MealItem[] | null }`.

- [ ] **Step 1: Write the failing SQL tests** in `scripts/db-tests/meal-items.mjs`, in the style of `workout-details.mjs`. Each test runs in a rolled-back transaction, acting as a coach via `set local role authenticated; set local request.jwt.claims = '{"sub":"<id>"}'`. The test names:
  - `save_meal_plan replaces rows and pointer for own client` (5 rows, all `'Daily'`, pointer updated, old Monday–Sunday rows gone)
  - `save_meal_plan refuses another coach's client` (42501)
  - `save_meal_plan refuses 4 meals or a bad diet type` (22023)
  - `save_meal_plan is all-or-nothing`. Make the 5th row violate a constraint (a `calories` value too large for the column); the old rows are still there afterwards.
  - `coach can add own custom food but not verify it, and cannot edit shared foods`
  - `clients cannot read weekly reviews; coaches can mark their client's check-ins reviewed up to a time` (returns 2 for 2 older unreviewed check-ins)
  - `meal type spelling is fixed` and `rollback file restores the previous state`
- [ ] **Step 2: Run them.** `sh scripts/db-tests/with-local-pg.sh scripts/db-tests/meal-items.mjs`. Expected: FAIL (function does not exist).
- [ ] **Step 3: Write the migration and the rollback.** The rollback drops the two functions and the reviews table, restores the original food read policy and drops the new columns. It leaves the meal type fix in place and says so in a comment.
- [ ] **Step 4: Run the tests.** Expected: all PASS, and `workout-details.mjs` still passes.
- [ ] **Step 5: Commit.** `git commit -m "feat(db): migration 18 — meal items, food list fields, weekly reviews, save_meal_plan"`
- [ ] **Step 6: GATE (owner).** Stop. Ask the owner to take a backup, apply migration 18 in the SQL editor, then run the stub query from this task again and confirm the new columns and functions are there. Tasks 10–12 need it live; Tasks 8–9 don't.

---

### Task 8: Nutrition module (pure, fully tested)

**Files:**
- Create: `client/src/lib/nutrition/types.ts`, `units.ts`, `compute.ts`, `targets.ts`, `scale.ts`, `describe.ts`, `search.ts`, `guards.ts`, `legacy.ts`, `scripts/fixtures/meal-plan-asha.ts`, `scripts/nutrition.test.ts`
- These files use **relative imports only** (no `@/`), so `tsx --test` runs them.

**Interfaces (Produces, exact):**

```ts
// types.ts
export type DietTag = 'veg' | 'egg' | 'non_veg' | 'vegan';
export type ClientDiet = 'Vegetarian' | 'Eggetarian' | 'Non-Vegetarian';
export type MealKey = 'breakfast' | 'mid_morning_snack' | 'lunch' | 'evening_snack' | 'dinner';
export const MEAL_TYPES: Record<MealKey, 'Breakfast' | 'Mid Morning Snack' | 'Lunch' | 'Evening Snack' | 'Dinner'>;
export const MEAL_KEYS: MealKey[]; // the order above
export interface Nutrients { calories: number; protein: number; carbs: number; fats: number }
export interface FoodPortion { label: string; plural?: string; base_amount: number; grams?: number; step?: number }
export interface Food { id: string; name: string; serving_size: number; serving_unit: string; calories: number; protein: number; carbs: number; fats: number;
  verified: boolean; diet_tag: DietTag | null; aliases: string[]; portions: FoodPortion[]; coach_id: string | null; hidden?: boolean }
export interface MealItem { food_id: string; food_name: string; quantity: number; unit: string; unit_plural?: string; unit_base_amount: number;
  unit_grams?: number; locked?: boolean; base: { serving_size: number; serving_unit: string } & Nutrients }
export interface LegacyMeal { description: string; calories: number; protein: number; carbs: number; fats: number }
export interface Meal { key: MealKey; title: string; items: MealItem[]; legacy?: LegacyMeal }
export interface Targets { calories: number; protein: number | null; carbs: number | null; fats: number | null }
export interface MealPlanDraft { dietType: ClientDiet; targets: Targets; meals: Meal[] }
```

- `units.ts`:
  - `isMassUnit(unit: string): boolean`, true for `g` and `ml`.
  - `unitOptions(food: Food): UnitOption[]`, where `UnitOption = { id: string; label: string; plural: string; base_amount: number; grams?: number; step: number | 'mass' }`. The base unit comes first (for 'g'/'ml' the step is `'mass'`; for count bases such as 'pcs' it's 0.5), then each portion with step `portion.step ?? 0.5`.
  - `stepFor(step: number | 'mass', quantity: number, direction: 1 | -1): number`. For mass: 5 when q < 50 (or direction < 0 and q ≤ 50), 10 when q < 200 (or direction < 0 and q ≤ 200), otherwise 25.
  - `roundToStep(q: number, step: number): number` = `max(step, round(q/step)*step)`.
  - `convertQuantity(item: MealItem, to: UnitOption): MealItem` keeps `quantity × unit_base_amount` and rounds to the new unit's step (mass: 5).
  - `itemFromFood(food: Food, unit: UnitOption, quantity: number): MealItem` snapshots the food's base values into `item.base`.
- `compute.ts`:
  - `itemNutrients(item: MealItem): Nutrients` = `base × (quantity × unit_base_amount) / base.serving_size`.
  - `mealNutrients(meal: Meal): Nutrients` returns the `legacy` numbers when present.
  - `dayNutrients(meals: Meal[]): Nutrients` sums unrounded values.
  - `roundNutrients(n: Nutrients): Nutrients` rounds kcal to the integer and the rest to 0.1.
  - `foodChanged(item: MealItem, food: Food): boolean` is true when any base value differs.
- `targets.ts`: `targetBand(planned: number, target: number): { status: 'on' | 'near' | 'off'; difference: number }`. ≤5% is on, ≤10% near, otherwise off; `difference = planned − target`.
- `scale.ts`: `scalePlan(meals: Meal[], targetCalories: number): { meals: Meal[]; changes: ScaleChange[] }`, with `ScaleChange = { key: MealKey; index: number; food_name: string; unit: string; from: number; to: number }`.
  - Pass 1: unlocked items become `roundToStep(q × target/planned, step || 5)`.
  - Pass 2: if |gap| > 10 kcal and the unlocked mass items have kcal > 0, multiply those by `1 + gap/massKcal`, rounded to 5.
  - Locked items and legacy meals never change.
  - `scaleMeal(meal: Meal, targetCalories: number): { meal: Meal; changes: ScaleChange[] }` applies the same two passes to one meal.
  - `replaceFood(item: MealItem, food: Food, unit: UnitOption): MealItem` sets the quantity that keeps the item's calories closest, rounded to the unit's step (mass: 5).
- `describe.ts`:
  - `itemLine(item: MealItem): string` gives `"{food_name} — {qty} {unit or plural}"`, plus `" ({grams} g)"` when the unit isn't a mass unit and grams are known (`ml` for milk-like bases whose `serving_unit` is `ml`). The quantity format drops trailing zeros (`1.5`, `2`).
  - `mealDescription(meal: Meal): string` returns the title, then each item line, joined by `\n`.
  - `defaultMealTitle(items: MealItem[]): string` uses the first two food names joined with " and ", without the brackets.
- `search.ts`:
  - `parseFoodQuery(text: string): { quantity: number | null; unitWord: string | null; words: string[] }`.
  - `searchFoods(foods: Food[], text: string, diet: ClientDiet, opts?: { showAll?: boolean; limit?: number }): FoodMatch[]`, where `FoodMatch = { food: Food; unit: UnitOption; quantity: number; dietWarning: string | null }`.
  - Ranking: verified first, then diet-compatible, then exact name, then name prefix, then word match, then alias match. Ties go to the coach's most used foods (an optional `usage: Record<string, number>` in `opts`), then the shorter name, then alphabetical order. Hidden foods never show. Diet-incompatible foods are dropped unless `showAll`. The limit defaults to 6.
  - A word that equals a portion label or plural of a candidate food is the unit word. If taking it out leaves no food words, it's used for the food too ("2 roti" finds the roti food with the roti unit).
  - Quantity: a number ≥ 20 with no unit word picks the mass unit. No number gives 1 for count units and 100 for mass units.
- `guards.ts`:
  - `dietWarning(food: Pick<Food,'diet_tag'>, diet: ClientDiet): string | null` gives 'Not vegetarian' or 'Not eggetarian'.
  - `allergyWarning(food: Pick<Food,'name'|'aliases'>, allergyAnswer: string | null): string | null` gives `'Check allergy: <word>'`. It takes answer words of 4+ letters, ignores `none`, `nil`, `known`, `allergic`, `allergy`, `allergies`, `and`, `any` and `not`, and tolerates a trailing "s".
- `legacy.ts`:
  - `splitLegacyDescription(text: string): { text: string; name: string; quantity: number | null; unit: string | null }[]` splits on commas and newlines. "Name (qty unit)" is parsed; anything else keeps the quantity null.
  - `suggestFood(part, foods: Food[]): Food | null` matches the exact name or alias, case-insensitive, tolerating a trailing "s". **Never a partial match.**

- [ ] **Step 1: Write the fixture** `scripts/fixtures/meal-plan-asha.ts`. It holds the canvas plan:
  - The foods, per 100 g or ml, with these portions:
    - egg (plural "eggs") 50 g, step 1
    - slice (plural "slices") 30 g, step 1
    - glass 200 ml
    - medium banana 118 g
    - almond 1.2 g, step 1
    - katori dal 150 g
    - katori curd 100 g
    - katori vegetables 100 g
    - scoop 30 g
    - medium apple 150 g
    - roti 30 g atta
    - egg white (plural "egg whites") 33 g, step 1
  - The meals:
    - Breakfast: egg 2, bread 2 slices, milk 200 ml.
    - Mid-morning snack: banana 1, almonds 10.
    - Lunch: rice raw 60 g, dal 1 katori, curd 1 katori, vegetables 1 katori.
    - Evening snack: whey 1 scoop, apple 1.
    - Dinner: 2 roti, 4 egg whites, vegetables 1 katori.
  - Food values, as [kcal, P, C, F] per 100:
    - whole egg [144, 12.6, 0.8, 9.6]
    - wheat bread [233.3, 10, 47, 3.33]
    - low fat milk [60, 3.3, 4.8, 3.1]
    - banana [89, 1.1, 22.8, 0.3]
    - almonds [583, 20.8, 21.7, 50]
    - rice raw [355, 9, 78, 0]
    - masoor dal cooked [158, 8.56, 25.45, 2.8]
    - curd [59, 3.8, 4.3, 3]
    - mixed vegetables [30, 1.5, 5, 0.2]
    - whey [400, 76.7, 8.7, 6]
    - apple [53.3, 0.27, 14.3, 0.2]
    - wheat flour [350, 9, 77, 0.8]
    - egg white [51.5, 10.9, 0.6, 0.3]
    - low fat paneer [170, 21, 4.5, 8]
    - full fat paneer [375, 14, 3, 23]
    - tofu [153, 16.6, 7.2, 6.4]
    - chicken breast raw (non_veg) [120, 22.5, 0, 2.6]
    - peanut butter (aliases: peanut) [640, 26, 19, 51]
  - The fixture exports:
    - `foods`, keyed `egg, bread, milk, banana, almonds, rice, dal, curd, vegetables, whey, apple, roti, eggWhite, lowFatPaneer, fullFatPaneer, tofu, chicken, peanutButter`. Names as in the assertions: 'Whole egg', 'Low fat milk', 'Almonds', 'Rice, raw', 'Curd (dahi)', 'Roti (wheat flour)', 'Whey protein', 'Low fat paneer'…
    - `allFoods` (an array).
    - `ashaMeals(): Meal[]` (titles: 'Eggs on toast with milk', 'Banana and almonds', 'Dal, rice and curd', 'Whey and an apple', 'Roti, egg whites and vegetables').
  - The test file defines `top(m: FoodMatch[]) => [m[0].food.name, m[0].unit.id, m[0].quantity]`. A unit's `id` is the base `serving_unit` for the base unit, and the portion `label` for portions.
- [ ] **Step 2: Write the failing tests** in `scripts/nutrition.test.ts`. These names and assertions:

```ts
test('day totals match the canvas plan', () => {
  assert.deepEqual(roundNutrients(dayNutrients(ashaMeals())), { calories: 1626, protein: 97.2, carbs: 238.4, fats: 34.7 });
  assert.equal(roundNutrients(mealNutrients(ashaMeals()[0])).calories, 404);
});
test('itemNutrients uses the item snapshot, not the current food', () => {
  const item = ashaMeals()[2].items[0];               // rice 60 g
  const changed = { ...foods.rice, calories: 999 };
  assert.equal(Math.round(itemNutrients(item).calories), 213);
  assert.equal(foodChanged(item, changed), true);
});
test('stepFor follows the gram steps', () => {
  assert.equal(stepFor('mass', 40, 1), 5); assert.equal(stepFor('mass', 50, -1), 5);
  assert.equal(stepFor('mass', 60, 1), 10); assert.equal(stepFor('mass', 200, 1), 25); assert.equal(stepFor(0.5, 2, 1), 0.5);
});
test('convertQuantity round trip stays within a step', () => {
  const milk = ashaMeals()[0].items[2];               // 200 ml
  const glass = unitOptions(foods.milk).find(u => u.id === 'glass')!;
  const ml = unitOptions(foods.milk)[0];
  assert.equal(convertQuantity(milk, glass).quantity, 1);
  assert.equal(convertQuantity(convertQuantity(milk, glass), ml).quantity, 200);
});
test('scalePlan reaches the target with sensible rounding', () => {
  const { meals, changes } = scalePlan(ashaMeals(), 1750);
  assert.equal(Math.round(dayNutrients(meals).calories), 1746);
  assert.deepEqual(changes.map(c => [c.food_name, c.from, c.to]),
    [['Low fat milk', 200, 270], ['Almonds', 10, 11], ['Rice, raw', 60, 80]]);
});
test('scalePlan leaves locked items and legacy meals alone', () => { /* lock rice: rice stays 60; a legacy meal's numbers unchanged */ });
test('replaceFood keeps calories close', () => {
  const paneer = itemFromFood(foods.lowFatPaneer, unitOptions(foods.lowFatPaneer)[0], 100);   // 170 kcal
  assert.equal(replaceFood(paneer, foods.tofu, unitOptions(foods.tofu)[0]).quantity, 110);   // 168 kcal
});
test('targetBand bands', () => {
  assert.deepEqual(targetBand(1626, 1750), { status: 'near', difference: -124 });
  assert.equal(targetBand(97.2, 110).status, 'off'); assert.equal(targetBand(1796, 1750).status, 'on');
});
test('item lines for the phone app', () => {
  const [b, , , , d] = ashaMeals();
  assert.equal(itemLine(b.items[0]), 'Whole egg — 2 eggs (100 g)');
  assert.equal(itemLine(b.items[2]), 'Low fat milk — 200 ml');
  assert.equal(itemLine(d.items[0]), 'Roti (wheat flour) — 2 roti (60 g)');
  assert.equal(mealDescription(b).split('\n')[0], 'Eggs on toast with milk');
});
test('search understands quantities and units', () => {
  assert.deepEqual(top(searchFoods(allFoods, '2 roti', 'Eggetarian')), ['Roti (wheat flour)', 'roti', 2]);
  assert.deepEqual(top(searchFoods(allFoods, 'paneer 100', 'Eggetarian')), ['Low fat paneer', 'g', 100]);
  assert.deepEqual(top(searchFoods(allFoods, '1.5 scoop whey', 'Eggetarian')), ['Whey protein', 'scoop', 1.5]);
  assert.equal(searchFoods(allFoods, 'chicken', 'Vegetarian').length, 0);
  assert.equal(searchFoods(allFoods, 'chicken', 'Vegetarian', { showAll: true })[0].dietWarning, 'Not vegetarian');
  assert.equal(top(searchFoods(allFoods, 'dahi', 'Vegetarian'))[0], 'Curd (dahi)');
});
test('allergyWarning reads sentences and ignores none', () => {
  assert.equal(allergyWarning(foods.peanutButter, 'Allergic to peanuts and prawns'), 'Check allergy: peanuts');
  assert.equal(allergyWarning(foods.peanutButter, 'None'), null);
  assert.equal(allergyWarning(foods.peanutButter, null), null);
});
test('legacy text splits and only exact matches are suggested', () => {
  const parts = splitLegacyDescription('Banana (100 g), Almond (10 pcs), Vegetables');
  assert.deepEqual(parts.map(p => [p.name, p.quantity, p.unit]), [['Banana', 100, 'g'], ['Almond', 10, 'pcs'], ['Vegetables', null, null]]);
  assert.equal(suggestFood(parts[1], allFoods)?.name, 'Almonds');
  assert.equal(suggestFood({ ...parts[1], name: 'Almond Butter Toast' }, allFoods), null);
});
```

- [ ] **Step 3: Run the tests.** `npx tsx --test scripts/nutrition.test.ts`. Expected: FAIL (modules not found).
- [ ] **Step 4: Implement the nine modules** to the signatures above.
- [ ] **Step 5: Run the tests.** Expected: all PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(nutrition): pure meal plan maths — units, totals, scaling, search, guards, legacy parsing"`

---

### Task 9: Plan reading and writing (rows ⇄ draft)

**Files:**
- Create: `client/src/lib/nutrition/plan-io.ts`
- Modify: `scripts/nutrition.test.ts`

**Interfaces:**
- Consumes: Task 8 types; `SaveMealRow` (Task 7).
- Produces:
  - `parsePointer(raw: string | null): { calories: number; dietType: ClientDiet; protein: number | null; carbs: number | null; fats: number | null } | null`.
  - `fromRows(rows: MealPlanRow[], pointer): MealPlanDraft | null`:
    - It uses the `'Daily'` rows, otherwise `'Monday'`.
    - `'Mid-Morning Snack'` normalises to `'Mid Morning Snack'`.
    - A row with `items` becomes item meals, and its title is the first line of `description`.
    - A row without `items` becomes `legacy` with its text and numbers untouched.
    - A missing meal becomes an empty meal.
  - `toSaveMeals(draft: MealPlanDraft): SaveMealRow[]`. The description is `mealDescription`; the numbers are `roundNutrients(mealNutrients)`. A legacy meal is saved as is.
  - `toPointer(draft): string`.
  - `fromTemplateContent(content: string): MealPlanDraft`, which reads v1 (`{breakfast:{name,calories…}}` → legacy meals) and v2 (`version: 2`, `targets`, per-meal `title`, `items`).
  - `toTemplateContent(draft): string`. It writes v2 and keeps per-meal `name` (= description) and the macros for older readers.

- [ ] **Step 1: Write the failing tests:**
  - `fromRows keeps legacy meals untouched`: Asha's 5 text rows give 5 legacy meals, and `dayNutrients` = 1564 kcal.
  - `fromRows reads the hyphen spelling`.
  - `toSaveMeals then fromRows round-trips item plans` (the same items, quantities and titles).
  - `template v1 and v2 both read`.
  - `toTemplateContent keeps name and macros for older readers`.
- [ ] **Step 2: Run them and check they FAIL. Implement. Run them again and check they PASS.**
- [ ] **Step 3: Commit.** `git commit -m "feat(nutrition): read and write meal plans and templates, legacy-safe"`

---

### Task 10: Data access for the builder

**Files:**
- Create: `client/src/hooks/useFoods.ts`, `client/src/hooks/useClientMealPlan.ts`, `client/src/hooks/useMealDraft.ts`, `client/src/lib/meal-plan-save.ts`, `scripts/meal-draft.test.ts`

**Interfaces:**
- Consumes: Task 7 (live), Task 9.
- Produces:
  - `useFoods(): { foods: Food[]; isLoading; error }`. It loads `food_items` (with `hidden = false`) once, with `staleTime` 24 h and query key `['foods']`. `addCustomFood(input)` inserts with `coach_id` = the user and `verified = false`, then invalidates the list.
  - `useClientMealPlan(clientId): { draft: MealPlanDraft | null; profile: { allergies; usualMeals; eatingChallenges; goal; weightKg; nutritionAvg7d }; publishedAt: string | null; publishedBy: string | null; isLoading }`. It reads `meal_plans` for the client (all rows, any pointer), `users.active_meal_plan`, the assessment answers `q64`, `v2_usual_meals`, `v2_eating_challenges` and `q14`, the latest weight and the 7-day nutrition score average. `publishedAt` is the latest `meal_plans.updated_at`.
  - `publishMealPlan(clientId: string, draft: MealPlanDraft): Promise<MealPlanRow[]>`, in `meal-plan-save.ts`. It calls `supabase.rpc('save_meal_plan', { p_client, p_pointer: JSON.parse(toPointer(draft)), p_meals: toSaveMeals(draft) })`, then invalidates `['mealPlans']`, `['userProfile']` and `['client-meal-plan', clientId]`.
  - `useMealDraft(clientId: string, published: MealPlanDraft | null): { draft; setDraft; dirty: boolean; discard(): void }`. It autosaves to `localStorage` key `dawnage-meal-draft:<clientId>` (try/catch), restores it on load when it differs from the published plan, and clears it after publish.
- `meal-draft.test.ts` tests a pure helper `draftsEqual(a, b): boolean` (it ignores item key order and treats 1 and 1.0 as equal).

- [ ] **Step 1: Write the failing `draftsEqual` tests. Run them and check they FAIL. Implement. Run them again and check they PASS.**
- [ ] **Step 2: Implement the hooks and `publishMealPlan`.** Add the `rpc/save_meal_plan` echo to the shot harness.
- [ ] **Step 3: Run all checks and commit.** `git commit -m "feat(meal-plan): data hooks, local draft and atomic publish"`

---

### Task 11: The meal plan builder UI (client Nutrition tab)

**Files:**
- Create in `client/src/components/meal-builder/`: `MealPlanBuilder.tsx`, `BuilderHeader.tsx`, `MealCard.tsx`, `ItemRow.tsx`, `AddFoodField.tsx`, `TargetsPanel.tsx`, `ScalePreview.tsx`, `ClientContextPanel.tsx`, `StartPlanChooser.tsx`, `LegacyMealConvert.tsx`, `CustomFoodDialog.tsx`, `TargetsDialog.tsx`
- Create: `client/src/pages/client/NutritionTab.tsx`. It holds the builder, then the existing `SupplementsPlan`, then `TrainingNote noteType="nutrition"`, as three sections on one page.
- Modify: `ClientWorkspace.tsx`. The nutrition tab renders `NutritionTab`.

**Interfaces:**
- Consumes: Tasks 8–10, `StatusChip`, `SegmentedTabs`, base components.
- Produces: `<MealPlanBuilder mode="client" | "template" clientId?: string templateId?: string />`. Template mode hides the client context and the publish button, and shows "Save template" instead (Task 12).

What it must do (spec §10, and the canvas artboard "Client page · Nutrition · Meal plan builder" is the visual reference):
- [ ] **Step 1: Build the layout.**
  - **Builder header:** title "Meal plan", the line "{goal} · daily · 5 meals", and the status chip:
    - "Published {d MMM} by {name}" (neutral).
    - "Unpublished changes · kept on this device" (warning).
    - "Published just now · {first name} will see it in the app" (success).
  - **Header actions:** Save as template, Copy to clients, **Publish to {first name}** (primary).
  - **Columns:** left, the five `MealCard`s (`flex: 999 1 620px`); right, `TargetsPanel` and `ClientContextPanel` (`flex: 1 1 320px`).
- [ ] **Step 2: Build `MealCard`.**
  - **Header:** meal type overline (Sora 12px uppercase), editable title (`defaultMealTitle` until edited), "{n}% of day", "P · C · F" and kcal in Sora 20.
  - **Body:** the item rows, then `AddFoodField`, then the results list in the flow, which pushes content down and doesn't overlay it.
- [ ] **Step 3: Build `ItemRow`.**
  - **Left:** name, the verified tick (`text-success`), the diet or allergy chip, and the "P x · C y · F z" line.
  - **Controls:** a stepper (− / input / +), the unit `Select` from `unitOptions`, "= N g", kcal, a lock toggle (`aria-pressed`) and remove.
  - **Keyboard:** Tab order is quantity → unit → next row. ↑ and ↓ in the quantity step it. Enter in the last row focuses "Add food".
  - **"Refresh numbers":** a quiet link when `foodChanged`. It replaces the item's `base` with the current food.
  - **Marks:** unverified or custom foods show a small "unverified" mark instead of the tick.
  - **Row ⋯ menu:**
    - Replace food: search, then `replaceFood`, showing the protein difference before confirming.
    - Duplicate to another meal.
    - Lock quantity. This is the same as the lock toggle.
    - Remove.
  - **Meal ⋯ menu:** "Scale this meal to … kcal" (`scaleMeal`, with the same preview and undo as the day).
  - **A meal with no items** shows "No foods yet" and still publishes.
- [ ] **Step 4: Build `AddFoodField`.**
  - The placeholder reads: Add food — try "2 roti" or "paneer 100 g".
  - **Results:** `searchFoods` with a 150 ms debounce. Each shows name, "verified", diet warning, and "{qty} {unit} · {kcal} kcal · P {g} g". The first result is highlighted with "Enter to add".
  - **Keyboard:** Enter adds the first result, Escape closes, ↑ and ↓ move.
  - **Bottom of the list:** "Show all foods" when diet filtering hid any, and "Add "{text}" as a custom food", which opens `CustomFoodDialog` (name; per 100 g or per piece; kcal, P, C, F; diet tag; an optional unit label and grams).
  - **Empty field, focused:** the coach's 8 most used foods for that meal key, counted from items across their clients' plans.
  - **After adding:** the new row's quantity input is focused and selected.
- [ ] **Step 5: Build `TargetsPanel`.**
  - **Calories and protein:** bars. The fill is `min(planned/target, 1.15) / 1.15`, with a target marker at 87%. Colour: on = success, near = warning, off = danger.
  - **Notes:** "{n} kcal under", "{n} g over", "On target (+46 kcal)".
  - **Carbs and fat:** tiles showing "No target set" when the target is null.
  - **Edit** opens `TargetsDialog`: calories in steps of 50, protein in g with "Suggest" = `round5(1.8 × weightKg)`, and optional carbs and fat.
  - **"Scale to target"** opens `ScalePreview`, which shows the summary "{old} → {new} kcal (+n%). Protein a → b g.", the changes list, the protein warning when the new protein is below 95% of its target, and Apply / Cancel. Apply shows an Undo bar for 10 s.
- [ ] **Step 6: Build `ClientContextPanel`.** It shows:
  - Goal and weight with the 30-day change.
  - Diet and allergies.
  - "What {she/they} usually eats". Use the client's first name rather than a pronoun: "What Asha usually eats".
  - "What makes eating to plan hard".
  - The 7-day nutrition score.
  - "From {name}'s assessment and daily check-ins."
- [ ] **Step 7: Build `StartPlanChooser`.** It shows when there's no plan:
  - **From a template:** filtered by diet type and sorted by |calories − target|, with totals.
  - **Copy from another client.**
  - **Start blank.**
- [ ] **Step 8: Build `LegacyMealConvert`.** On a legacy meal card, a "Written meal" label and a "Convert to items" button. It opens a dialog listing `splitLegacyDescription` parts with `suggestFood` matches. Each part can be confirmed, changed by search, or skipped. It shows old and new totals before applying.
- [ ] **Step 9: Guard leaving and publishing.**
  - Leaving with `dirty` asks "Publish now, keep for later, or discard?".
  - Publish calls `publishMealPlan`. On error: "Couldn't publish. Your changes are kept on this device." with Retry.
- [ ] **Step 10: Add the shots and run them.** Add `/clients/<asha>/nutrition` (legacy plan) and a fixture client with an item plan to the shots. Run `npm run dash:shots`.
  - Expected: the legacy plan shows 1,564 kcal unchanged.
  - Expected: the item plan's numbers match the canvas (1,626 kcal, "124 kcal under", "13 g under").
  - Expected: at 1440 the item rows fit on one line.
- [ ] **Step 11: Remove the old editor.** Delete the meal section of `Plans.tsx` and its use of `EditableMealPlan`, and delete `EditableMealPlan.tsx` (`MealPlan.tsx` stays for the client view until Plan C's cleanup).
- [ ] **Step 12: Run all checks and commit.** `git commit -m "feat(meal-plan): item-by-item builder with targets, scaling, guards, drafts and atomic publish"`

---

### Task 12: Templates → Meals on the builder, and assign-to-clients

**Files:**
- Modify: `client/src/pages/TemplateBuilderPage.tsx` (Meals tab), `client/src/components/MealTemplateTable.tsx` (replaced by the builder in template mode), `client/src/hooks/useTemplates.ts` (`useSaveMealTemplate` writes v2 content; `useAssignMealToClients` uses `publishMealPlan` per client), `client/src/components/CopyPlanToClientDialog.tsx` (the meal copy uses `publishMealPlan`)
- Create: `scripts/convert-meal-templates.ts` and `scripts/convert-meal-templates.test.ts`

**Interfaces:**
- Consumes: Tasks 8–11.
- Produces: `npx tsx scripts/convert-meal-templates.ts data/meal_templates_live.csv data/food_items_live.csv` writes `data/template-conversion-review.md`. It lists each template: per meal, the parts → matched food and quantity, the unmatched parts, and old against new totals. It also writes `sqlmigrationfiles/2026-12-xx_20_convert_meal_templates.sql`, which the owner applies after approving the review. The owner exports `meal_templates` with a read-only select, the same way as the food list.

- [ ] **Step 1: Write the failing test.** `converts "Almond (10 pcs)" to Almonds 10, never Almond Butter; leaves "Vegetables" unmatched without a quantity`.
- [ ] **Step 2: Implement it. Run the test and check it PASSES.**
- [ ] **Step 3: Rebuild the Meals tab.**
  - The library is a list with filters (diet type, calorie range, Mine / Global) and search. Each card shows its totals and P/C/F.
  - Opening a template shows `<MealPlanBuilder mode="template" templateId>`.
  - "Assign to clients" shows a confirmation listing the clients whose current plan will be replaced, then publishes per client. It reports per client, and a failure for one never stops the others.
- [ ] **Step 4: Fix the hyphen bug.** `useAssignMealToClients` no longer writes `'Mid-Morning Snack'`; `MEAL_TYPES` is the only source.
- [ ] **Step 5: Run the shots for `/coach/templates` and all checks, then commit.** `git commit -m "feat(templates): meal templates on the builder; assign and copy publish atomically"`

---

## Self-review notes (done while writing)

- **Spec coverage:**
  - §5 look → Tasks 2–3.
  - §6 shell and routes → Tasks 4–5.
  - §9 client header → Task 5.
  - §10 builder → Tasks 8–11.
  - §11 food list tooling → Task 6. The Food list *page* is Plan C card C12.
  - §12 data → Task 7.
  - §2.4 bugs 1–3 → Tasks 11–12. Bug 4 → Task 9 (`fromRows` reads the client's own rows, so the coach and client see the same plan).
  - §7–8 Today and Clients → Plan B. Restyles and admin → Plan C.
- **Names used across tasks:** `MealPlanDraft`, `MealItem`, `SaveMealRow`, `publishMealPlan`, `clientPath`, `useAppearance` and `StatusChip` are each defined once (Tasks 2, 3, 5, 7, 8, 10).
