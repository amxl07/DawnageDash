# Meal Logger, Part 1: Database and Coach Dashboard. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coach sees what a client ate beside the plan, a week on one page, with the photos, and can like a meal or answer it.

**Architecture:** One migration adds `meal_logs`, `meal_replies` and the private bucket `meal_photos`. The food search, units and sums move to `shared/nutrition/`, where the phone can use them too. The rules of a logged meal are pure functions in `shared/meal-log.ts`. The client page's Nutrition tab gets the part "Meals logged". A small server function deletes photos after 60 days.

**Tech Stack:** Postgres with row security and Storage (Supabase), a Supabase Edge Function (Deno), React 18, wouter, TanStack Query, date-fns, Tailwind. Tests: `tsx --test`, the Playwright shots, `scripts/db-tests` on a throwaway Postgres.

**Spec:** `docs/superpowers/specs/2026-12-28-meal-logger-design.md`, approved by the owner on 28 December 2026. This plan covers its sections 6, 7 and 8.2. The client's screens are Part 2.

## Before you start

- Branch `feat/meal-logger-coach` from the latest `main`, then merge `docs/meal-logger-design` into it. That brings the spec and this plan.
- **The migration is number 24:** `2026-12-28_24_meal_logs.sql`. 22 is the running plans, 23 the Problems page.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.
- **The migration goes onto the live database before this PR is merged,** because Clients, Today and the admin pages read `recent_meals` from then on. The reviewer applies it and deploys the two server functions. Say this at the top of the PR.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`,** and deploy no function. The two server functions read that key from their own environment, as `delete-account` does.
- **The repository is public.** No client names, ids, emails or live counts.
- **Hidden until Part 2:** `MEALS_LIVE = false` hides "Meals logged". An address with `?day=` shows it.
- **A number that isn't known is empty, never 0.** A day with a meal without numbers says so.
- **On plan** is eaten as planned, or something else within 10% of the meal's calories, both ends included.
- **Words:** "As planned", "Close to plan", "Different", "Skipped", "No numbers". "Different" is grey. No red, no praise for eating less.
- **A photo is seen only by the client, their coach and admins,** through signed addresses. No picture address is kept or logged.
- **`stageOf`, `standingOf` and `calculateAttentionScore` stay as they are.** A logged meal joins the workouts and runs they get. It never starts a program.
- **No new dependency. Tokens only.** 44 px touch targets on phones. Reuse `Section`, `CARD`, `CardError`, `StatusChip`, `AlertDialog`, `ReplyBox`.
- **What can't be read is never shown as "none".** It says so, with Retry.
- **Every task ends with** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the shots of the pages it touched.

## Review Focus

1. **The coach publishes a new plan after breakfast was logged.** Breakfast keeps what was planned then. Tests: Task 1 `the planned copy stays`, Task 4 `a day across two plans`.
2. **A typed food without protein.** The day's protein must not read too low as if it were complete. Test: Task 2 `a macro nobody gave`.
3. **A photo that was deleted after 60 days.** The meal still reads, and says so, without a broken picture. Tests: Task 1 `a deleted photo`, Task 4 `an old week`.
4. **A client types rubbish into the database by hand** (their own key allows writing their own rows). The page must not break. Tests: Task 1 `the shape`, Task 4 `a strange name and a long note`.
5. **A client changes coach.** The new coach sees meals, photos and old replies. The old coach sees none of it, photos included. Test: Task 1 `another coach`.

---

### Task 1: Migration 24 and the two server functions

**Files:**
- Create: `sqlmigrationfiles/2026-12-28_24_meal_logs.sql`, `sqlmigrationfiles/rollback/2026-12-28_24_meal_logs.rollback.sql`, `docs/review/2026-12-28-migration-24-meal-logs-runbook.md`, `scripts/db-tests/meal-logs.mjs`, `supabase/functions/clean-meal-photos/index.ts`
- Modify: `supabase/functions/delete-account/index.ts`, `scripts/db-tests/permissions.mjs`, `scripts/db-tests/local-supabase-stub.sql` (a small `storage.buckets` and `storage.objects`, as live, if the test needs it)

**The tables**, as they must be:

```sql
create table if not exists public.meal_logs (
  id uuid primary key,                       -- made on the phone, so sending it twice can't make two
  user_id uuid not null references public.users (id) on delete cascade,
  date date not null check (isfinite(date)),
  meal_type text not null check (meal_type in ('Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra')),
  status text not null check (status in ('as_planned', 'other', 'skipped')),
  planned jsonb check (public.meal_planned_ok(planned)),   -- the meal as the client saw it; null without a plan and for Extra
  items jsonb check (public.meal_items_ok(items)),         -- what was eaten instead
  calories numeric(6,1) check (calories between 0 and 20000),
  protein numeric(5,1) check (protein between 0 and 2000),
  carbs numeric(5,1) check (carbs between 0 and 2000),
  fats numeric(5,1) check (fats between 0 and 2000),
  photo text check (char_length(photo) <= 200 and split_part(photo, '/', 1) = user_id::text),
  photo_removed_at timestamptz,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date, meal_type),
  check (status <> 'as_planned' or (planned is not null and items is null)),
  check (status <> 'skipped' or (items is null and coalesce(calories, 0) = 0)),
  check (status <> 'other' or items is not null or photo is not null),
  check (meal_type <> 'Extra' or (status = 'other' and planned is null))
);

create table if not exists public.meal_replies (
  meal_log_id uuid primary key references public.meal_logs (id) on delete cascade,
  client_id uuid not null references public.users (id) on delete cascade,
  coach_id uuid default auth.uid() references public.users (id) on delete set null,
  liked boolean not null default false,
  body text check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (liked or body is not null)
);
```

Index `meal_replies (client_id)`.

**The functions:**

- **`meal_planned_ok(planned jsonb)`** and **`meal_items_ok(items jsonb)`**, both `immutable`, empty `search_path`, `execute` for `authenticated` only. True for null. Otherwise false, never an error, unless:
  - `planned` is an object with `description` (null or at most 5,000 characters), `calories`, `protein`, `carbs`, `fats` (each null or a number from 0 to 20,000), `items` (null, or a list that `meal_items_ok` accepts) and `day`: `{"meals": 1 to 5, "calories": null or a number, "protein": null or a number}`, the whole day's plan;
  - `items` is a list of 1 to 40, each either **a food of the list**, in the shape of `MealItem` (`food_id`, `food_name` of 1 to 200 characters, `quantity` above 0 and at most 9,999, `unit`, `unit_base_amount` above 0, `base` with `serving_size` above 0, `serving_unit` and four numbers of 0 or more), or **a typed food**: `{"typed": true, "name": 1 to 80 characters, "calories": 0 to 5,000, "protein", "carbs", "fats": null or 0 to 1,000}`. No item is longer than 3,000 characters as text.
- **A trigger before an insert or update of `meal_logs`:** `updated_at` is now. `planned` keeps its value once it has one. When `photo` changes, and on an insert, `photo_removed_at` is null. Only the server's cleaning can set it.
- **`recent_meals(p_clients uuid[], p_since date) returns table (user_id uuid, date date)`**, `security invoker`, `stable`: each client's last day with a meal since then. For `authenticated` only.
- **`meal_photos_to_remove(p_limit integer) returns table (name text)`**, `security definer`, for `service_role` only: files of the bucket whose meal's `date` is more than 60 days ago, and files older than 2 days that no meal names. Oldest first.
- **`notify_coach_meal()`**, after an insert or update of `meal_logs`: a row in `notifications` for the client's coach when the meal has a photo, a note or status `other`, and its `date` is today or one of the two days before. Kind `meals_logged`, title "{name} logged meals" (the name falls back to "A client"), data `client_id` and `url` = `/clients/{client}/nutrition?day={date}`, dedupe key `meals:{client}:{date}`. So at most one a day for each client.
- **`notify_client_meal_reply()`**, after an insert or update of `meal_replies` that brings words where there were none: for the client, kind `meal_reply`, title "Your coach replied about your {meal}" ("breakfast", "mid-morning snack", "lunch", "evening snack", "dinner"; for Extra "Your coach replied about a meal"), data `url` = `/nutrition`, `day` and `meal_log_id`, key `meal-reply:{log id}`. A like alone sends nothing.
- No trigger function may be called through the API.

**Who may do what** (row security on, everything revoked from `anon`):

| | Read | Insert | Update | Delete |
|---|---|---|---|---|
| `meal_logs` | the client, their coach, admin | the client | the client, only the columns `status, planned, items, calories, protein, carbs, fats, photo, note` | the client, while there is no reply |
| `meal_replies` | the client, their coach, admin | the coach, as themselves, for a meal of that client | the coach, as themselves | the coach |
| files in `meal_photos` | the client, their coach, admin (`progress_photo_can_read(name)`) | the client, into the folder of their own id | nobody | the client, their own |

**The bucket:** private, at most 1 MiB a file, only `image/jpeg` and `image/webp`.

**The server functions:**
- **`clean-meal-photos`** asks `meal_photos_to_remove(500)`, removes those files through the Storage API in groups of 100, sets `photo_removed_at` for their meals, and answers `{ "ok": true }`, never a name or a number. It does only what is due, so it needs no sign-in, whoever calls it.
- **`delete-account`** empties `meal_photos/{id}` as it does `progress_photos/{id}`, with the same errors.

- [ ] **Step 1: Write the failing tests** in `meal-logs.mjs`, each write as the signed-in person, as `running-plans.mjs` does it:
  - `the shape`: a planned meal, a skipped one, one with listed foods, one with a typed food, one with only a photo, and an Extra are accepted. Refused: `as_planned` without a plan, `skipped` with foods, `other` with nothing, Extra as planned, an empty list, 41 foods, a typed food without a name or with 5,001 kcal, an item with quantity 0, `items` as an object, a photo in somebody else's folder, a second lunch on one day.
  - `the planned copy stays`: once set, an update can't change it. From null it can be set.
  - `sent twice`, `who may do what` (each cell of the table, the refused columns, `anon`), `another coach`, `limits`.
  - `taken back`: the client deletes a meal. With a reply it deletes nothing.
  - `alerts`: three meals with photos on one day make one alert; "as planned" and "skipped" make none; a meal of last week makes none; a like makes none; words added to a like make one.
  - `a deleted photo`: `meal_photos_to_remove` names a file of 61 days ago and one that no meal names, and not one of 60 days ago or one uploaded a minute ago. The client can't call it, and can't set `photo_removed_at`.
  - `recent_meals` gives one row per client, and nobody else's clients.
  - `deleting the client, and deleting the coach`; `a second run is harmless`; `the rollback, twice, and what was logged can be put back`; `the runbook: every query of it`.
- [ ] **Step 2: Run it** (`sh scripts/db-tests/with-local-pg.sh scripts/db-tests/meal-logs.mjs`). Expected: FAIL. **Step 3: Write the migration, the rollback and the functions. Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Write the runbook**, like that of migration 22: look first, apply, check, deploy both functions, then one query that schedules the cleaning every night at 03:45 UTC with `cron.schedule` and `net.http_post`, with the project address as a placeholder, and the way back. It must say that a green backup run may have saved nothing.
- [ ] **Step 6: Commit.** `git commit -m "feat(db): logged meals, replies and their photos (migration 24)"`

### Task 2: What both apps share

**Files:**
- Move from `client/src/lib/nutrition/` to `shared/nutrition/`: `types.ts`, `numbers.ts`, `words.ts`, `units.ts`, `compute.ts`, `describe.ts`, `allergens.ts`, `food-checks.ts`, `legacy.ts`, `guards.ts`, `search.ts`, `food-row.ts`
- In their old places: one line each, `export * from '../../../../shared/nutrition/…';`, so nothing else has to change
- Create: `shared/meal-log.ts`, `shared/meal-photos.ts`, `scripts/meal-log.test.ts`, `scripts/meal-photos.test.ts`

**Interfaces:**

```ts
// shared/meal-log.ts, pure
export type LoggedMealType = 'Breakfast' | 'Mid Morning Snack' | 'Lunch' | 'Evening Snack' | 'Dinner' | 'Extra';
export const LOGGED_MEALS: LoggedMealType[];                                   // in the order of the day, Extra last
export interface TypedFood { typed: true; name: string; calories: number; protein: number | null; carbs: number | null; fats: number | null }
export type EatenFood = MealItem | TypedFood;
export interface PlannedMeal { description: string | null; calories: number | null; protein: number | null; carbs: number | null; fats: number | null; items: MealItem[] | null; day: { meals: number; calories: number | null; protein: number | null } }
export interface MealLog { id: string; user_id: string; date: string; meal_type: LoggedMealType; status: 'as_planned' | 'other' | 'skipped'; planned: PlannedMeal | null; items: EatenFood[] | null; calories: number | null; protein: number | null; carbs: number | null; fats: number | null; photo: string | null; photo_removed_at: string | null; note: string | null; created_at: string; updated_at: string }
export interface Amounts { calories: number | null; protein: number | null; carbs: number | null; fats: number | null }
/** Rounded as they are stored. A macro that one food doesn't give is null for the whole meal. */
export function eatenAmounts(foods: EatenFood[]): Amounts;
export type MealStanding = 'as_planned' | 'close' | 'different' | 'skipped' | 'no_numbers' | 'extra' | 'no_plan';
export function standingOfMeal(log: MealLog): MealStanding;
export interface DayFacts { logged: number; onPlan: number; meals: number | null; calories: number; protein: number; target: { calories: number | null; protein: number | null }; withoutCalories: number; withoutProtein: number }
/** `meals` and the targets come from the newest planned copy of that day; null without one. Extra counts in the amounts only. */
export function dayFacts(logs: MealLog[]): DayFacts;

// shared/meal-photos.ts
export const MEAL_PHOTO_BUCKET = 'meal_photos';
export const MEAL_PHOTO_DAYS = 60;
export function mealPhotoPath(ownerId: string, date: string, meal: LoggedMealType, type: 'jpg' | 'webp', at?: number): string;   // {id}/{date}/lunch_1766912345678.webp
export function isMealPhotoPath(path: string, ownerId: string): boolean;
```

- [ ] **Step 1: Move the files** with `git mv` and add the one-line files. Run `npm run check`, every script test and the build: PASS with no other change. **Commit:** `git commit -m "refactor: the food search, units and sums are shared by both apps"`
- [ ] **Step 2: Write the failing tests:**
  - `eatenAmounts`: 150 g of a food with 130 kcal per 100 g is 195; two foods add up and are rounded once, at the end; `a macro nobody gave`: one typed food without protein makes the meal's protein null and leaves its calories.
  - `standingOfMeal`: planned 500: 450 and 550 are `close`, 449 and 551 `different`; planned without calories: `different`; only a photo: `no_numbers`; Extra, no plan and skipped.
  - `dayFacts`: 3 of 5 with an Extra; one meal without numbers counts in `withoutCalories` and adds 0; two plan copies on one day take the newest; no plan gives `meals: null`; numbers that arrive as text.
  - `mealPhotoPath` and `isMealPhotoPath`: each meal type; another owner, `..`, a wrong date and a wrong ending are refused.
- [ ] **Step 3: Run** `npx tsx --test scripts/meal-log.test.ts scripts/meal-photos.test.ts`. Expected: FAIL. **Step 4: Implement. Step 5: Run again.** Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat: the rules of a logged meal, shared by both apps"`
- [ ] **Step 7: Everyday words in the food search.** The full list is live since 28 December, and clients will search it too. Write failing tests in `scripts/food-search.test.ts` (or the file that tests `searchFoods` today) with a handful of made-up rows named like the real ones, then fix the order in `shared/nutrition/search.ts`:
  - "omelette" finds what "omelet" finds;
  - "fried chicken" gives chicken before "Chicken, meatless, breaded, fried";
  - "yogurt" gives plain yogurt before "Yogurt, soy";
  - "boiled potato" gives "no added fat" before "with added fat";
  - "fries" gives "Potato, french fries" before "Fry sauce".
  Every search test of today stays green. **Commit:** `git commit -m "fix: everyday words find the everyday food first"`

### Task 3: A logged meal keeps a client current

**Files:**
- Modify: `client/src/lib/recent-training.ts`, `client/src/components/client/ClientHeader.tsx`, `scripts/dash-shots/fake-supabase.ts`, `scripts/dash-shots/fixtures.ts`
- Test: `scripts/dash-shots/roster.spec.ts`, `scripts/dash-shots/admin-clients.spec.ts`

- `readRecentTraining` also calls `recent_meals`. All three lists or none, as now.
- `useClientActivity` reads the client's newest meal since `trainingSince()`, one row.
- Meals aren't in the realtime list: a client logs several a day, and each would have the whole roster read again. The next visit and the return to the window read them.

- [ ] **Step 1: Write the failing tests:** a client whose package is over and who only logged a meal yesterday is current in Clients, Today, their own page and the admin's Clients; the same with a meal 15 days ago isn't; when `recent_meals` fails, the pages say so.
- [ ] **Step 2: Run** `npm run dash:build:shots && npx playwright test -c playwright.dash.config.ts roster admin-clients`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): a logged meal keeps a client current"`

### Task 4: "Meals logged"

**Files:**
- Create: `client/src/lib/meals.ts` (`MEALS_LIVE`, `mealsPath(clientId, day)`, the words of a standing and of a week's dates), `client/src/hooks/useMealLogs.ts`, and in `client/src/components/meals/`: `MealsLogged.tsx`, `MealDay.tsx`, `LoggedMeal.tsx`, `MealPhoto.tsx`; `scripts/meals-view.test.ts`, `scripts/dash-shots/meals.spec.ts`
- Modify: `client/src/pages/client/NutritionTab.tsx`, `scripts/dash-shots/fake-supabase.ts`, `scripts/dash-shots/fixtures.ts`

**Interfaces:**

```ts
export function useMealLogs(clientId: string, from: string, to: string): { logs: MealLog[] | undefined; replies: Map<string, MealReply> | undefined; failed: boolean; retry: () => void };
export interface MealReply { meal_log_id: string; client_id: string; coach_id: string | null; liked: boolean; body: string | null; updated_at: string }
/** One request signs all photos of the week. Signed again before they run out, while the page is visible. */
export function useMealPhotoUrls(clientId: string, paths: string[]): { urls: Map<string, string>; failed: boolean; retry: () => void };
```

**What it shows,** first in the Nutrition tab:
- **A week,** Monday to Sunday, this week first. "Earlier" and "Later" change it; there is nothing after this week. `?day=` opens that day in its week and puts the focus on it.
- **A row per day** that has a meal: "Mon 28 Dec", "4 of 5 on plan", "1,640 of 1,800 kcal", "92 of 120 g protein", and up to six small photos. A day with meals without numbers says "1 meal without numbers" beside its calories. Without a plan there is no "of". A day without a meal is one quiet line, "Nothing logged". Days to come aren't shown.
- **A day opened:** the meals in their order. Each has its standing, what was planned, what was eaten (food and amount from `amountLabel`, calories), calories and protein against the plan, the note, and when it was logged. A typed food has the words "Typed in by {name}".
- **A photo** opens large in a dialog with the meal and the day as its name. Photos are square crops in the row and whole in the dialog. After 60 days: "Photo deleted after 60 days". One that can't be loaded: "Photo unavailable", with Retry.
- **No meal in the week:** "No meals logged this week". Never logged one: "{name} hasn't logged a meal yet."
- An admin sees the same, without answering.

- [ ] **Step 1: Write the failing tests.** Unit: the words of each standing, the week's dates across a year. Shots at 1440 and 390: the week; a day opened; `a day across two plans`; a client without a plan; `an old week` with deleted photos; `a strange name and a long note` (a name with quotes and markup, 500 characters without a space); a failed read with Retry; a photo that fails while the others stand; the photo dialog with the keyboard; `?day=`; hidden without it; nothing scrolls sideways at 320.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): what a client ate, beside their plan"`

### Task 5: Like, reply and alerts

**Files:**
- Modify: `client/src/components/running/ReplyBox.tsx` and `RunRow.tsx` (the box gets `save` and `remove` from its parent), `client/src/hooks/useMealLogs.ts`, `client/src/components/meals/LoggedMeal.tsx`, `client/src/lib/today-text.ts`, `client/src/components/today/RecentActivity.tsx`
- Test: `scripts/today-text.test.ts`, `scripts/dash-shots/meals.spec.ts`, `scripts/dash-shots/running.spec.ts` (unchanged and green)

**Interfaces:**

```ts
/** Each throws when it isn't saved. The like and the words share one row: taking one away keeps the other, and the row goes with the last. */
export function useAnswerMeal(clientId: string): { like: (logId: string, liked: boolean) => Promise<void>; save: (logId: string, body: string) => Promise<void>; remove: (logId: string) => Promise<void> };
```

- **Like** is a button with `aria-pressed` and the name "Like {name}'s lunch". It changes at once, and goes back with a message when it can't be saved.
- **The alert** `meals_logged` opens the day. Its icon is `Utensils`. An address that doesn't start with `/clients/` is not followed.

- [ ] **Step 1: Write the failing tests:** like, then reply, then delete the reply: the like stays; unlike without words deletes the row; a reply that can't be saved keeps its words; the alert's address, and a strange one; an admin has neither.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS, and every running test as before.
- [ ] **Step 5: Commit.** `git commit -m "feat(dash): like and answer a meal, and hear of it"`

### Finish

- [ ] All of: `npm run check`, `npm run dash:colors`, every script test, `npm run build`, all `scripts/db-tests`, the full `npm run dash:shots`, and in `mobile/` `npm run verify`. Fix a test that fails even once.
- [ ] The dashboard's design document gets a paragraph about "Meals logged".
- [ ] PR description: the migration first and why, the two functions to deploy, what a coach can do, pictures at 1440 and 390 (made-up people, and photos made for the test), what is hidden until Part 2.
- [ ] Mark the PR ready. Wait until GitHub's checks are green. Don't merge.

## Not in this plan

- The client's screens, the photo upload, the daily check-in, Home, the export: Part 2, which also sets `MEALS_LIVE`.
- Changes to the food list itself. The full list is live since 28 December.
- A dot for unanswered meals, meals on the Overview and on Today, a chat, meals in the realtime list.
