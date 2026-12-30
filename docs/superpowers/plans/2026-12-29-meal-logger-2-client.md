# Meal Logger, Part 2: The Client's Screens. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client logs a planned meal with one tap and anything else in under a minute, also without a signal, and reads the coach's answer.

**Architecture:** Meals are saved through the same durable outbox as runs (`createAsyncOutbox`), with the photo as a file of its own beside it. One hook reads the last 30 days and lays what waits on the phone over them. The food list is kept on the phone in its own store, and searched with the dashboard's search from `shared/nutrition`. Nutrition gets two views, Today and Plan. The rules come from `shared/meal-log.ts`, which the dashboard uses already. The last task shows "Meals logged" to coaches.

**Tech Stack:** Expo and React Native (phone and web from one code), expo-router, TanStack Query with the offline pack, Supabase JS, expo-image-picker, expo-image-manipulator, expo-file-system. Tests: jest with Testing Library, and Playwright for the web export.

**Spec:** `docs/superpowers/specs/2026-12-28-meal-logger-design.md`, section 5 and 8.3. **How it looks:** `mobile/design-reference/figma-make-meals/`, the owner's Figma Make file with a picture of each screen. Read its README first.

## Before you start

- **Part 1 is live since 29 December:** PR #39 is on `main`, migration 24 is on the live database, and the two server functions are deployed. If `shared/meal-log.ts` isn't on `main`, stop and say so.
- Branch `feat/meal-logger-client` from the latest `main`, then merge `docs/meal-logger-2` into it. That brings this plan, the design reference and the runbook's new status.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.** No schema change, no server function.
- **The repository is public.** Made-up people and foods only, and photos drawn for the test.
- **A logged meal is never lost.** It is on the phone before anything is sent, and stays there until the server has it.
- **What can't be read is never shown as "nothing logged", and a number that isn't known is never shown as 0.**
- **The words say what was eaten, never whether it was good.** No red, no warning, no praise for eating less, no streaks. Diet and allergies aren't checked here: the search shows every food to every client.
- **The design file is a picture, not code to copy.** Build with `mobile/src/design` and its tokens. No raw colours (`npm run verify:ui`). Only the v2 design gets this.
- **No new dependency.**
- **Works at 320 px, with large text, in dark mode, with a screen reader and with Reduce Motion.** Touch targets are 44 pt.
- **Every task ends with** `npm run verify` in `mobile/`.

## Where the app differs from the owner's screens on purpose

| In the design file | Build this | Why |
|---|---|---|
| "Snap it" in the middle, in the brand colour | **Ate as planned · Something else · Skipped**, all three alike | A photo is only one way to do it, and no answer is the better one |
| "Off plan" in amber, amber dots on Home | "Different", in grey | The approved design |
| Tomorrow is the last of the seven days | Today is the last | Nobody has eaten tomorrow's meal |
| "Morning", "Now · Midday", "Later", the clock | "Next" on the first meal that isn't logged, today only | Plans have no times |
| "Snap a meal" floating over the page | The card "Anything else" after the meals | It covers the cards |
| Its own camera page with Smart scan and Barcode | The phone's camera or gallery, from "Add a photo" | No recognition in this version |
| "Looks right", "~", "Estimate" | Left out | The client chose the food and the amount themselves |
| "None" is chosen under Cooking oil | Nothing is chosen | We don't know |
| A reply field for the client | Only the coach's like or words | One answer per meal |
| Every calorie bar full is a success | The bars have one calm colour, also above the target | No judging |

## Review Focus

1. **Logged without a signal, with a photo, then the app is closed.** After the next start the meal and its photo are there, say that they wait, and are sent once. Test: Task 2 `offline with a photo, closed, opened again`.
2. **The coach publishes a new plan after breakfast was logged.** Breakfast keeps what was planned then. Changing it to "Ate as planned" uses the numbers of that copy. Test: Task 1 `a newer plan`.
3. **A cheap phone.** Getting 4,500 foods ready for the search must not freeze the page, and the first letters typed must not wait for it. Test: Task 3 `in slices`.
4. **Android closes the app while its camera is open.** The foods chosen so far are still there afterwards. Test: Task 5 `the draft comes back`.
5. **The client corrected the calories in the check-in, then logs dinner.** Their number stays. Test: Task 6 `a number of their own`.

---

### Task 1: Read, save, and send later

**Files:**
- Create in `mobile/src/features/meals/`: `persistMeal.ts`, `mealOutbox.ts`, `useMeals.ts`, `day-model.ts`, `mealFixture.ts`, each with its test
- Move: `features/running/run-id.ts` to `lib/uuid.ts` (`newRunId` becomes `newId`), `features/running/useRefreshWhileSeen.ts` to `hooks/`
- Modify: `shared/meal-log.ts`, `mobile/src/hooks/{usePlans,usePackData,useOutboxFlusher}.ts`, `mobile/src/lib/{gym-pack,diagnostics}.ts` (the area `meal`)
- Test: `scripts/meal-log.test.ts` for what is new in `shared/`

**Interfaces:**

```ts
// shared/meal-log.ts
/** The foods of a stored plan as a logged meal may hold them (the test of meal_items_ok), else null. */
export function planFoods(raw: unknown): MealItem[] | null;
export interface DayPlan { target: number | null; meals: { meal_type: LoggedMealType; description: string | null; calories: number | null; protein: number | null; carbs: number | null; fats: number | null; items: MealItem[] | null }[] }
/** The copy that a logged meal keeps. null when this meal isn't in the plan. */
export function plannedCopy(plan: DayPlan, meal: LoggedMealType): PlannedMeal | null;

// persistMeal.ts
export type MealInput = Omit<MealLog, 'created_at' | 'updated_at' | 'photo_removed_at'>;   // the id is made once
export type MealSaid = { meal: MealInput; saidAt: number; seen?: string };
export function persistMeal(said: MealSaid): Promise<MealLog>;
/** null once it is gone; the row when it stays, because the coach has answered it. */
export function takeMealBack(meal: Pick<MealInput, 'user_id' | 'date' | 'meal_type'>): Promise<MealLog | null>;

// mealOutbox.ts, like runOutbox.ts
export function saveMeal(userId: string, meal: MealInput, seen?: string): Promise<OutboxSaveResult<MealLog>>;
export function removeMeal(userId: string, meal: MealInput): Promise<OutboxSaveResult<MealLog | null>>;
export function flushMealOutbox(userId: string): Promise<number>;

// useMeals.ts
export type ShownMeal = MealLog & { delivery: 'synced' | 'queued' | 'blocked' };
export type MealAnswer = { liked: boolean; body: string | null };
export function useMeals(): { state: 'loading' | 'error' | 'ready'; logs: ShownMeal[]; answers: Map<string, MealAnswer>; refresh: () => void };

// day-model.ts, pure
export type DayMeal = { meal: LoggedMealType; plan: DayPlan['meals'][number] | null; log: ShownMeal | null; answer: MealAnswer | null; next: boolean };
/** The plan's meals in their order, or all five without a plan; then one that was logged and has left the plan; Extra last. */
export function mealsOfDay(date: string, plan: DayPlan | null, logs: ShownMeal[], answers: Map<string, MealAnswer>, today: string): DayMeal[];
```

**Rules:**
- **`plannedCopy`:** `day.meals` is the number of the plan's meals, `day.calories` its daily target, `day.protein` the sum of its meals when each has a number, else null. A description is cut at 5,000 characters. A number that the table refuses becomes null, so that a strange plan never stops a client from logging.
- **"Ate as planned"** stores the plan's four numbers in the log too, and `items` null. **"Skipped"** stores no foods, no numbers and no photo. **"Something else"** stores `eatenAmounts` of its foods.
- **`persistMeal`** inserts. On `23505` the row of that client, day and meal is changed instead, unless somebody changed it after this was said, by the rule of `persistRun`. The update sends `status`, `items`, the four numbers, `photo` and `note`, and `planned` only when the row has none. When the row has a copy and the status is `as_planned`, the numbers come from that copy.
- **One target per meal:** user, day and meal. Taking a meal back is a job for the same target, so the last thing said counts. A meal that was never sent is taken back the same way, because its answer may only have been lost.
- **Reads:** `['meals', userId, 'logs']`, the last 30 days, and `['meals', userId, 'answers']`, the replies of the same days by `client_id`. Numbers may arrive as text. The pack keeps both, but only the last 7 days, and of a planned copy not its `items`. When it is too big, meals go right after the coach's profile.
- **`usePlans`** reads the foods too: `items: MealItem[] | null` on `Meal`, from the row and from a template.
- A sent meal goes into what was read before it is read again, as `afterRunDelivery` does. It never starts a program.

- [ ] **Step 1: Write the failing tests:** `sent twice`; `a newer plan`; `logged on two devices`; `offline, closed, opened again`; `taken back` before it was sent, after, and when the coach has answered (the row stays and shows again); `refused for good` stays with its failure; `planFoods` against the shapes of `scripts/db-tests/meal-logs.mjs`; `plannedCopy` with a text plan, a plan of foods, a target of 0 and a missing protein; `mealsOfDay` with and without a plan, with a meal that left the plan, and `next` only today; the pack keeps 7 days without the plan's foods; a failed read is `error`, not an empty day.
- [ ] **Step 2: Run** `npx jest src/features/meals src/lib/gym-pack` and `npx tsx --test scripts/meal-log.test.ts`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS, with every running test as before.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): meals are read, and saved with or without a signal"`

### Task 2: The photo

**Files:**
- Create in `mobile/src/features/meals/`: `mealPhoto.ts`, `mealPhotoFiles.ts`, `mealPhotoFiles.web.ts`, `useMealPhotos.ts`, each with its test
- Modify: `mealOutbox.ts`, `mobile/src/features/account/deleteAccount.ts`, `mobile/app.json` (the texts for camera and photos also name meals)

**Interfaces:**

```ts
// mealPhoto.ts
export type ChosenPhoto = { path: string; uri: string };   // path: mealPhotoPath of shared/meal-photos.ts
/** Asks, makes it small and keeps it on the phone. null when the client changed their mind. */
export function chooseMealPhoto(from: 'camera' | 'gallery', owner: string, date: string, meal: LoggedMealType): Promise<ChosenPhoto | null>;
export function sendMealPhoto(photo: ChosenPhoto): Promise<void>;
// mealPhotoFiles.ts: a folder of its own in the app's documents. Web: in memory.
export function keep(uri: string, path: string): Promise<string>; export function find(path: string): Promise<string | null>; export function drop(path: string): Promise<void>;
// useMealPhotos.ts
/** An address to show for each photo: the file on the phone while it waits, else signed for an hour and renewed before that. */
export function useMealPhotos(logs: ShownMeal[]): { of: (log: ShownMeal) => { kind: 'none' | 'loading' | 'there' | 'unavailable' | 'deleted'; url?: string }; retry: () => void };
```

**Rules:**
- **Small:** at most 1,080 px on the longer side, WebP where the device can write it, else JPEG (`thumbnailEncoding`), quality 0.7. Over 1 MiB it is made again at 0.5. Writing it anew also takes out the place where it was taken. There is no limit on the size of the photo that was picked.
- **Kept apart from the caches that `clearPhotoTempFiles` empties.** That runs whenever the progress photos close, and would take a waiting meal photo with it.
- **Sending:** the photo first, then the meal, in one delivery. "Already there" is a success. Once the row is confirmed, the file on the phone goes, and so does a photo that was replaced or removed, if it can be reached; the nightly cleaning takes the rest.
- **A photo never holds a meal back for good.** When it is refused, or no longer on the device, a meal with foods, as planned or skipped goes without it. With only a photo the meal stays, and says: "The photo isn't on this device any more. Take it again, or add what you ate."
- **In the web app a photo waits only while the page is open,** and the card says so: "Keep this page open until the photo is sent."
- **Signing out** keeps waiting photos like every other waiting save. They belong to their account by their path. **Deleting the account** removes them from the phone, where `deleteAccount` clears the rest.
- **Addresses are never stored or logged.** Check them as `checkedAddress` does. After 60 days: "Photo deleted after 60 days".

- [ ] **Step 1: Write the failing tests:** `offline with a photo, closed, opened again` (one upload, one row, the file gone); `the answer to the upload was lost`; `the progress photos are closed meanwhile`; `refused` with foods and without; the file is gone; a photo over 1 MiB; a changed photo removes the old one after the row is saved, never before; no permission leads to Settings; another account's waiting photo isn't shown; deleting the account leaves no photo behind.
- [ ] **Step 2: Run** `npx jest src/features/meals`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): a photo with a meal, kept until it is sent"`

### Task 3: The food list on the phone

**Files:**
- Create in `mobile/src/features/meals/`: `food-store.ts`, `food-store.web.ts`, `useFoodList.ts`, `food-choices.ts`, each with its test
- Modify: `shared/nutrition/search.ts` (`prepareFoods`), `scripts/food-search.test.ts`

**Interfaces:**

```ts
// shared/nutrition/search.ts
/** Gets foods ready for the search, so that the first search doesn't do all of it at once. */
export function prepareFoods(foods: Food[], from: number, count: number): void;
// useFoodList.ts
export function useFoodList(wanted: boolean): { state: 'loading' | 'ready' | 'missing'; foods: Food[]; retry: () => void };
// food-choices.ts, pure
export type Choice = { kind: 'food'; food: Food } | { kind: 'item'; item: MealItem } | { kind: 'typed'; food: TypedFood };
/** Before anything is typed: the foods of the planned meal, then what they ate lately, each once, at most 12. */
export function firstChoices(plan: DayPlan['meals'][number] | null, logs: ShownMeal[]): Choice[];
export function searchChoices(text: string, foods: Food[], own: Choice[]): Choice[];
```

**Rules:**
- **Only verified, shared foods that aren't hidden** (`verified`, `coach_id` null, `hidden` not true), a page of 1,000 at a time, and only the columns the search and the sums need. `foodFromRow` reads them.
- **Kept outside the gym-ready pack,** which it would burst: about 1.3 MB. On the phone one file in the cache folder, in the browser Cache Storage under the name `food-list`: `public/sw.js` deletes every cache that starts with `dawnage-` when a new version is out. It holds nothing about a person, so signing out leaves it.
- **Fetched when Nutrition is first opened with a connection,** and again when it is older than 7 days. A half-read list is never kept. An old list stays in use when a new one can't be read.
- **Made ready in slices of 50 foods,** giving way in between, once "Something else" is open or Nutrition has settled. A search waits 150 ms after the last letter, and searches what is ready until all of it is.
- **The search shows every diet** (`showAll`), 20 results, and the client's own foods first when they match.
- **Without a list:** "The food list isn't on this phone yet. Connect once to get it." The plan's foods, earlier foods and typing one in still work.

- [ ] **Step 1: Write the failing tests:** five pages; the third page fails and nothing is kept; 8 days old with and without a connection; a broken file is thrown away and read again; the browser's store survives a new version of the service worker; `in slices` (no slice above 50, and a search in the middle finds what is ready); `firstChoices` with a plan of foods, a text plan, a food eaten five times, a typed food; "chapati", "omelette" and "200 g rice" through `searchChoices`; a vegetarian finds chicken.
- [ ] **Step 2: Run** `npx jest src/features/meals` and `npx tsx --test scripts/food-search.test.ts`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): the food list and its search work without a signal"`

### Task 4: Nutrition, Today

**Files:**
- Create in `mobile/src/features/meals/v2/`: `TodayView.tsx`, `DayStrip.tsx`, `DaySummary.tsx`, `MealCard.tsx`, `meal-words.ts`, each with its test
- Modify: `mobile/src/features/nutrition/v2/{NutritionScreenV2,NutritionView}.tsx`, `mobile/app/(app)/(tabs)/nutrition.tsx`, `mobile/src/design/Icon.tsx` (camera and heart, from the owner's file)

**What it shows** (pictures `m1`, `m2`, `m9`):
- **Today · Plan** at the top. Today opens first. Plan is the page of now, unchanged. `?view=plan` and `?day=` are understood; a day that isn't one of the seven opens today.
- **Seven days,** today last, with a dot under a day whose meals are all logged. At midnight the strip moves on, and a day that was chosen stays chosen.
- **The day in numbers:** the ring "3 of 5 on plan", "1,240 of 1,626 kcal", "62 of 97 g protein", from `dayFacts`, so that client and coach read the same. A day without a logged meal takes the targets of the plan. "1 meal without numbers" when there is one. "Your coach sees your meals." Without a plan: the sums alone, no ring and no "of".
- **A card per meal** with its name, the plan's calories and first line; a tap shows the whole text. The next one stands out, and says "Next". **Ate as planned** and **Skipped** save at once; **Something else** opens the editor. Another meal shows the three buttons after a tap. Without a plan each card has one button, **Log meal**.
- **A logged card:** the photo, "As planned", "Close to plan", "Different", "Skipped" or "No numbers", the foods in one line, the calories, and "Riya liked this" or the first line of the reply. A tap opens the meal.
- **"Anything else"** is the last card, with "Something outside the plan?", or the foods once it is logged.
- **Waiting:** "Saved on this phone. It will be sent when you're online." **Refused:** "This meal couldn't be sent", with "Try again".
- Loading is a skeleton. When the meals can't be read: "Your logged meals couldn't be loaded", with "Try again", and logging still works.

- [ ] **Step 1: Write the failing tests:** the plan page is as before; each state of a card in words for a screen reader; one tap on "Ate as planned" saves once, also when tapped twice; the numbers of the summary are those of `dayFacts`; without a plan; before the plan is read nothing says "no plan"; midnight; a failed read; 320 px with large text.
- [ ] **Step 2: Run** `npx jest src/features/meals src/features/nutrition`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): today's meals in Nutrition"`

### Task 5: Something else, and a logged meal

**Files:**
- Create: `mobile/app/(app)/meal.tsx`, and in `mobile/src/features/meals/v2/`: `MealScreen.tsx`, `MealEditor.tsx`, `FoodRow.tsx`, `AddFoodSheet.tsx`, `TypedFoodSheet.tsx`, `CookingOil.tsx`; and `mobile/src/features/meals/{meal-form,mealDraft}.ts`
- Modify: `mobile/app/(app)/_layout.tsx` (a v2 subpage), `shared/meal-log.ts` (`cookingOil`)
- Test: beside each file

**Interfaces:**

```ts
// shared/meal-log.ts. An amount of plain oil: 884 kcal and 100 g fat in 100 g; 1 tsp is 4.5 g, 1 tbsp 13.6 g. food_id "cooking-oil".
export function cookingOil(unit: 'tsp' | 'tbsp', quantity: number): MealItem;
// meal-form.ts, pure
export type MealForm = { foods: EatenFood[]; oil: MealItem | null; noOil: boolean; photo: ChosenPhoto | { path: string } | null; note: string };
export function startForm(plan: DayPlan['meals'][number] | null, log: ShownMeal | null): MealForm;
export function readMealForm(form: MealForm): { ok: true; items: EatenFood[] | null; amounts: Amounts } | { ok: false; problem: string };
```

**The editor** (pictures `m5` to `m7`), `/meal?day=…&meal=…`:
- **It starts** with the foods that were logged, else with the plan's foods when the plan has them, so only the amounts change. A plan written as text shows its text above an empty list.
- **Add a photo:** camera or gallery, optional, shown above the foods, with "Change" and "Remove".
- **A food:** its name, − and + with the amount, its calories. A tap on the amount opens the number and the units (`itemUnitOptions`, `convertQuantity`, `stepQuantity`, `parseQuantity`). Removing one offers "Undo".
- **Add food** opens a sheet with the search, the first choices below it, and "Not on the list? Type it in": a name (80 characters) and calories (0 to 5,000), and protein, carbs and fat if they know them (0 to 1,000). "1,5" and "1.5" both work.
- **Cooking oil:** None, 1 tsp, 1 tbsp, More. Nothing is chosen. More starts at 2 tbsp and has − and +. It is one of the meal's foods, and is changed only here.
- **"This meal":** the sum, the planned one below it, and "Close to plan" or "Different". A note for the coach, 500 characters.
- **Save** needs a food or a photo. With only a photo it says before saving: "Your coach sees the photo. This meal won't have numbers." At most 40 foods. A sum the table refuses says "That's more than 20,000 kcal. Check the amounts."
- **A draft** of the meal being edited is kept on the phone and comes back when the same meal is opened. It goes when the meal is saved or discarded. Leaving with changes asks "Discard this meal?".

**A logged meal** (picture `m8`), the same address once it is logged:
- The photo, "Logged 1:20 pm", the standing, planned beside eaten from the log's own copy, the note.
- **The coach** with `CoachAvatar`: their words, or "Riya liked this", or "Your coach will see this meal."
- **Change** opens the editor, or offers the three answers for a planned meal. **Add a note** works for every meal and **Add a photo** for every meal but a skipped one, also for "Ate as planned". **Take back** asks once, and isn't there when the coach has answered.

- [ ] **Step 1: Write the failing tests:** `startForm` for each start; one food of 40 g of a cup-measured food; "1,5"; a typed food without macros makes the meal's protein unknown, not 0; oil in the sum, and None adds nothing; only a photo; the 41st food; too many calories; `the draft comes back`, and not for another meal; leaving with and without changes; changing a meal the coach has answered keeps the answer; taking back, and when the coach answered meanwhile: "Your coach has answered this meal, so it stays. You can still change it."; an address with a strange day or meal leads back to Nutrition.
- [ ] **Step 2: Run** `npx jest src/features/meals`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): log anything else, and look at a logged meal"`

### Task 6: Home, the check-in, notifications and the export

**Files:**
- Modify: `mobile/src/features/home/v2/{HomeScreenV2,HomeView}.tsx`, `mobile/src/features/checkin/v2/{CheckInFlowV2,NumbersCard}.tsx`, `mobile/src/hooks/useNotificationRouting.ts`, `mobile/src/features/account/exportMyData.ts`
- Create: `mobile/src/features/meals/checkin-numbers.ts` and its test

**Interfaces:**

```ts
/** What the day's logged meals say for the check-in. `complete`: every planned meal is logged and each has its calories. A macro that one meal doesn't give is null. */
export function checkInNumbers(day: DayMeal[]): { complete: boolean; meals: number; calories: number | null; protein: number | null; carbs: number | null; fats: number | null };
```

**Rules:**
- **Home** (picture `m11`): a Meals card for clients with a meal plan: "3 of 5 meals logged · 2 on plan", a dot per meal (on plan filled, others grey, open ones empty), and the next meal with "Log", which opens Nutrition at that meal. When all are logged, only the line stays. While something is read, or when that failed, there is no card. A meal that was refused shows Home's "A saved record needs attention".
- **The check-in,** when "Your numbers" opens for a day that has none yet: with `complete`, calories and macros are filled in and say "From your meals". Otherwise a button offers what there is, "Use 1,240 kcal from 3 meals". **Only empty fields are filled,** in whole numbers. The client can change them, and then "From your meals" goes. "All same as last time" leaves them.
- **Sent already, without calories:** Nutrition offers once for that day "Add 1,640 kcal to today's check-in?". A tap opens the check-in to edit with the number in it. Nothing is changed by itself.
- **A tap on a notification** with `url` `/nutrition` opens that `day`. The web app has no notifications; the reply is on the card.
- **"Export my data"** has `meal_logs` and `meal_replies` (`client_id`, `meal_log_id`), and links to the photos that are still there.

- [ ] **Step 1: Write the failing tests:** the card with a plan, without one, all logged, while reading; the numbers when complete, when one meal has none, with a skipped meal (counts as logged, adds nothing), with Extra; a text plan without macros fills only the calories; `a number of their own` stays; a draft and a sent check-in aren't touched; the notification with a day, without one, with a strange one; the export asks for both tables page by page and leaves out deleted photos.
- [ ] **Step 2: Run** `npx jest src/features/home src/features/checkin src/hooks src/features/account src/features/meals`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): meals on Home, in the check-in and in the export"`

### Task 7: The whole way in a browser, and showing it to coaches

**Files:**
- Modify: `mobile/e2e/web/fake-supabase.ts`, `client/src/lib/meals.ts`, `client/src/pages/client/NutritionTab.tsx`, `client/src/components/meals/MealsLogged.tsx`, `scripts/meals-view.test.ts`, `scripts/dash-shots/{meals,shots}.spec.ts`, `docs/superpowers/specs/{2026-12-28-meal-logger-design,2026-12-19-coach-dashboard-redesign-design}.md`, `mobile/DESIGN.md`
- Create: `mobile/e2e/web/meals.spec.ts`

- [ ] **Step 1: Write the browser tests** at 390 and 320 px. The fake refuses what the table refuses (`meal_items_ok`, `meal_planned_ok`, the checks between columns). A client with a plan logs breakfast as planned, lunch with two foods, oil and a photo, and dinner as skipped, and sees the day's numbers; without a connection a meal waits and is sent once when it is back; the reply of the coach; without a plan; the check-in takes the numbers; nothing scrolls sideways, with each sheet open too.
- [ ] **Step 2: Run** `npm run web:export:smoke && npx playwright test` in `mobile/`. Expected: PASS.
- [ ] **Step 3: Turn it on:** `MEALS_LIVE` goes, and with it the question for `?day=` in `NutritionTab.tsx`. The dashboard's tests that expect "Meals logged" to be hidden now expect it on every client's Nutrition tab. Where a client has never logged a meal it says below: "Clients log meals in the web app. The phone app has it from its next version on."
- [ ] **Step 4: One real pass between both sides:** a script test that puts what the editor makes (a listed food, a typed one, oil, only a photo, as planned from a text plan) through `dayWords`, `foodsEaten` and `standingChip` of the dashboard.
- [ ] **Step 5: Commit.** `git commit -m "feat: clients can log their meals, and coaches see them"`

### Finish

- [ ] In `mobile/`: `npm run verify`, the web export and every Playwright test. In the root: `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the full `npm run dash:shots`. Fix a test that fails even once.
- [ ] PR description: what a client can do, and pictures at 390 in light and dark next to the design's: Today with a plan and without, Something else, Add food, a logged meal with a reply, Home, the check-in. Say that no migration is needed, that the web app has it once merged, that the phone app needs a new full build (new texts for camera and photos), how big the food list is that a phone loads, and what wasn't tried on a real phone.
- [ ] Mark the PR ready. Wait until GitHub's checks are green. Don't merge.

## Not in this plan

- Recognising food in a photo, barcodes, copying a day, meal reminders, water, recipes, a chat under a meal.
- Logging for a day more than six days back.
- The old design (v1).
- The phone app's release. It comes after this, once for all new features.
