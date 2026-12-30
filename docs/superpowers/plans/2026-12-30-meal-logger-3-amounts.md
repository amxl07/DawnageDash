# Meal Logger, Part 3: Sensible Amounts and Late Meals. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client who adds a food without thinking about its amount gets a sensible one, and a check-in that was sent before dinner can be brought up to date with one tap.

**Architecture:** One rule in `shared/nutrition/words.ts` is corrected, for coaches too. What only clients need (a household amount to start with, and ready-to-eat food first) goes into the app's `food-choices.ts`, so the dashboard's search keeps its order and its amounts. Two words that the shared search misread are corrected there, for coaches too (Task 2b). The offer for the check-in extends `CheckInOffer` and `useNumbersFromMeals`.

**Tech Stack:** As in Part 2: Expo and React Native, `shared/nutrition`, jest, `npx tsx --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-meal-logger-design.md`. This plan adds to section 5.

## Why

Found on 30 December by trying the app's search on the full food list, right after Part 2 went live:

| Typed | First result | What is wrong |
|---|---|---|
| chai | Tea with milk and sugar (chai), **5 g, 3 kcal** | One cup has 122 kcal. The name ends in "sugar", so the food counts as a spice |
| tea | Bubble tea, ginger tea, kombucha | Tea with milk and plain tea come after them |
| 2 chapati | Whole wheat flour, 100 g, 340 kcal | "2 medium chappatti or rotis", 239 kcal, comes second |
| banana | 100 g | Nobody weighs a banana. The list knows "1 medium" |

## Decided on 30 December, before the first line of code

The plan was checked against the live food list and the live database. Four things didn't fit. The owner decided, and the tasks below say it already:

1. **"Chili with beans" isn't a spice.** Cut before " with ", its name is "Chili". So Task 1's rule only takes foods out of the 5 g group and never puts one in.
2. **A cup of almonds has 843 kcal, one of peanut butter about 1,500.** So a measure with more than 400 kcal isn't what a client starts with, and rich food that has no better amount starts at 30 g.
3. **Nothing keeps `updated_at` of a check-in:** it stays at the time the check-in was first sent. So the app asks for the server's time when it changes one. Without that, somebody who corrects their check-in by hand after dinner would be asked about it.
4. **A meal that is taken back leaves no row, and a note or a photo changes one.** So "Anything else" taken back asks nothing, and the app remembers which calories it asked about: a note or a photo alone never brings the question back.

## Decided on 30 December, while Task 2 was built

5. **"2 glasses" found nothing,** for coaches neither: `singular()` made "glass" of it and then took off another s. That is corrected in the shared search, and the app has no workaround. On the live list 6,226 searches stay the same; only words like "glasses" and "molasses" change.
6. **"1 cup of rice" found only "Cream of rice",** and "2 slices of bread" nothing. In the shared search "of" isn't part of the food when the word before it is a number or a unit. "Cream of wheat" and "Cream of rice" still find themselves. It finds what it finds without the "of", and no more: "glass milk" finds only a milk that is counted in glasses, so "glass of milk" does too.
7. **Peanut butter keeps the rule of Task 2.** On the live list plain "Peanut butter" has no portions, so it starts at 30 g. Only "Peanut butter, lower sodium" has a "single serving" of 45 g, and starts with that.

5 and 6 are the only exceptions to "the dashboard's search keeps its order and its amounts", next to the dishes of Task 1.

## Before you start

- Branch `feat/meal-logger-amounts` from the latest `main`, then merge `docs/meal-logger-3` into it.
- One draft PR into `main`. Mark it ready after "Finish". Never merge.

## Global Constraints

- **Never run SQL on the live database. Never use or ask for `SUPABASE_SERVICE_ROLE_KEY`.** No schema change, no server function, no change to the food list.
- **The repository is public.** Made-up people only. Foods in tests may have the names and values of this plan: they are from USDA.
- **A logged meal and a sent check-in never change by themselves.**
- **The dashboard's search keeps its order and its amounts,** except for the dishes of Task 1 and the two corrections of Task 2b.
- **No trigger and no migration** for the time of a check-in either: the app writes it (Task 3).
- **No new dependency.** The web app's first load stays within its limit.
- Every task ends with `npm run verify` in `mobile/`, and with the script tests when `shared/` was touched.

## Review Focus

1. **Spices, oil, ghee, butter, sugar, honey and seeds still start at 5 g,** also as "Ghee, clarified butter", "Sugar, brown" and "Soy sauce made from soy and wheat (shoyu)". Test: Task 1.
2. **A client's own food keeps the amount it had the last time,** whatever its household portion. Test: Task 2.
3. **"200 g rice" stays 200 g.** An amount that was typed always wins. Test: Task 2.
4. **A client typed 1,500 kcal by hand after logging every meal,** also when they changed a check-in from noon in the evening. They aren't asked to change it. Test: Task 3.
5. **The first screen of results stays fast:** nothing is worked out anew for every food at each letter. Test: the existing ones of `food-choices`.

---

### Task 1: A dish isn't a spice

**Files:** `shared/nutrition/words.ts`, `scripts/food-search.test.ts`

**Rule:** `byTheGram` looks only at what the food *is*: the first part of its name, before " with ", " made with ", " made from ", " in " and before a "/". `SPARE_NAMES` is looked for in that part too. **It only takes foods out of the 5 g group:** what wasn't by the gram before isn't now, or "Chili with beans" would be a spice.

- [ ] **Step 1: Write the failing test.** Not by the gram: "Tea with milk and sugar (chai)", "Hot chocolate / cocoa, made with whole or reduced fat (2%) milk", "Funnel cake with sugar", "Sopaipilla with syrup or honey", "Cucumber salad made with cucumber and vinegar", "Stir fried beef and vegetables in soy sauce", "Gravy, made with soy sauce", `Chicken "wings" with other sauces or seasoning, from precooked`, and as before "Chili with beans" and "Chili with meat". Still by the gram: "Ghee, clarified butter", "Butter, Clarified butter (ghee)", "Butter, without salt", "Sugar, brown", "Oil, sunflower, high oleic (70% and over)", "Soy sauce made from soy and wheat (shoyu)", "Pumpkin seeds, unsalted", "Seeds, sesame butter, tahini, from raw and stone ground kernels", "Garam masala", "Lemon juice".
- [ ] **Step 2: Run** `npx tsx --test scripts/food-search.test.ts`. Expected: FAIL. **Step 3: Implement. Step 4: Run every script test.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "fix: chai starts as a drink, not as five grams of sugar"`

### Task 2: What a client is offered

**Files:** `mobile/src/features/meals/food-choices.ts` and its test, `mobile/src/features/meals/foodFixture.ts`

**Interfaces:**

```ts
/** What a client starts with when they typed no amount: one household portion, else what the dashboard starts with, or 30 g of rich food. */
export function clientAmount(food: Food): { unit: UnitOption; quantity: number };
```

**Rules:**
- **`clientAmount`:** a food by the gram stays at 5 g. Else 1 of the first portion that weighs between 20 and 300 g, without ounces, fluid ounces and the food's own g or ml. Else as now. **When that portion is a measure (a cup, a tablespoon) with more than 400 kcal, the food keeps today's amount** and no other portion is tried. The first word of the label decides what is a measure: "cup whole kernels" is a cup too. **A food that keeps today's 100 g and has more than 400 kcal in it starts at 30 g.** So: chai 1 cup (240 g, its "small" is 360), coffee 1 cup, banana 1 medium, idli 1 item, rice 1 cup, bread 1 slice, papaya 1 cup (its "fruit" is 330 g), roti 1 medium; almonds 30 g, because one almond weighs 1.2 g and a cup has far more than 400 kcal; "Peanut butter" 30 g, because it has no portions; "Peanut butter, lower sodium" 1 single serving (45 g).
- It counts wherever a client sees or adds a food of the list without a typed amount. A typed amount that can't be used keeps its note and starts from `clientAmount` too. A unit that was typed without a number is one of it, as before ("tbsp honey"), unless the word is the food's own name ("almonds").
- **Order, only between foods that `searchFoods` found, and otherwise in its order:**
  1. With a typed amount: foods for which it can be used come before those with a note.
  2. Flour comes last, unless the text has "flour", "atta", "maida", "besan" or "sooji".
  3. For "tea", with or without an amount: "Tea with milk and sugar (chai)" and "Tea or coffee (no milk)" come first. One small table for such words, with a comment that says why each is there. It has only this word for now.
- The client's own foods still come before all of these.

- [ ] **Step 1: Write the failing tests:** each amount above, "Nuts, almonds, blanched" with its "cup whole kernels", and a measure of exactly 400 kcal; "2 chapati" and "chapati" start with "Bread, chappatti or roti", with 2 medium and 1 medium; "atta" and "wheat flour" still find flour first; "tea" and "1 cup tea" have both teas first; "chai" is 1 cup and 122 kcal; "200 g rice" is 200 g; "2 glasses idli" keeps its note and starts from 1 item; an own food keeps its amount and its place; 20 results at most.
- [ ] **Step 2: Run** `npx jest src/features/meals`. Expected: FAIL. **Step 3: Implement. Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): foods start with a cup, a slice or a piece, and ready food comes first"`

### Task 2b: Two words the shared search misread

**Files:** `shared/nutrition/words.ts`, `shared/nutrition/search.ts`, `scripts/food-search.test.ts`; `mobile/src/features/meals/food-choices.ts` and its test

**Rules:**
- **`singular()` leaves a double s alone:** its last replace is `.replace(/([^s])s$/, '$1')`. So "glasses" is "glass" and "molasses" is "molass", in a search and in a name.
- **"of" is left out when the word before it is a number or a unit:** g, ml and the larger ones, cup, glass, bowl, plate, slice, piece and the other measures, and a food's own portion ("2 cloves of garlic"); in the singular and the plural, and without a number too. Any other "of" is part of the food.
- The app has no workaround for either.

- [ ] **Step 1: Write the failing tests.** Each finds what it finds without the "of", and not nothing: "1 cup of rice", "1 glass of milk", "glass of milk" (a milk that is counted in glasses), "2 slices of bread", "1 bowl of dal", "200 g of rice", "2 cloves of garlic". "Cream of wheat", "cream of rice" and "1 cup cream of rice" find themselves first. "2 glasses milk" finds what "2 glass milk" finds, and "molasses" finds itself. In the app: "2 glasses idli" keeps its note and starts from 1 item; "1 cup of tea" has both teas first.
- [ ] **Step 2: Run** `npx tsx --test scripts/food-search.test.ts` and `npx jest src/features/meals`. Expected: FAIL. **Step 3: Implement. Step 4: Run every script test and the app's.** Expected: PASS. Compare the searches of a whole food list before and after: only those with one of these words may change.
- [ ] **Step 5: Commit.** `git commit -m "fix: \"2 glasses\" and \"a cup of\" find the food"`

### Task 3: A meal logged after the check-in

**Files:** `mobile/src/features/meals/v2/CheckInOffer.tsx`, `mobile/src/features/checkin/v2/useNumbersFromMeals.ts`, `mobile/src/features/checkin/v2/CheckInFlowV2.tsx`, `mobile/src/features/checkin/persistence.ts`, and their tests; `mobile/e2e/web/meals.spec.ts` and its fake server

**Rules:**
- **When it asks:** the day is `complete`, its check-in was sent *with* calories, they differ from the meals by 50 kcal or more, and at least one meal of that day was logged or changed after the check-in was last sent (`updated_at` of both, the server's). So nobody is asked about a number they typed knowing all their meals.
- **The time of a check-in:** nothing on the server keeps `updated_at`. When `persistence.ts` changes a check-in that is there, it sends `updated_at: 'now'`, which the database reads as its own time. When it adds one it sends nothing: the column's default is that time. The browser tests' fake server does both.
- **The words:** "Your meals now add up to 1,640 kcal. Today's check-in says 1,240." with "Not now" and "Update". It says neither number is wrong.
- **Update** opens the check-in to edit, with calories and the macros the meals know in place of the old ones, each marked "From your meals". A macro that the meals don't know keeps its old value. The client still sends it; leaving changes nothing.
- **Once:** "Not now" or "Update" is remembered with the calories that were asked about. That day is asked about again only when its meals add up to a different number, so never for a note or a photo alone. The offer for a check-in without calories stays as it is. Never both.
- A check-in or a meal that still waits on the phone: no question yet.
- **Known and accepted:** "Anything else" taken back after the check-in leaves no row that is newer, so nothing is asked. A note or a photo that is added later counts as a change of the meal, so it can bring the question once.

- [ ] **Step 1: Write the failing tests:** dinner logged after the check-in; all meals logged before it, and another number typed; a difference of 49 and of 50; less than before, because a planned meal was taken back and logged again with less; "Not now" and then one more meal, and "Not now" and then only a note or a photo; a check-in from noon that was changed by hand after dinner; that a change stamps the server's time and a new check-in doesn't; a waiting check-in; a waiting meal; Update fills the numbers and marks them, keeps an unknown macro, and leaving sends nothing. In the browser, at 390: check in with three meals, log dinner, update, send.
- [ ] **Step 2: Run** `npx jest src/features/meals src/features/checkin`. Expected: FAIL. **Step 3: Implement. Step 4: Run again,** and the browser test. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(app): bring a check-in up to date when a meal was logged after it"`

### Task 4: The tap that could still replace a detailed meal

**Files:** `mobile/src/features/meals/v2/LoggedMeal.tsx` and `MealScreen.test.tsx`

Part 2's description lists it under "found and left": when the server refuses a tap, then refuses taking it back, and the meals can't be read either, changing that tap can replace a detailed meal. In `say`, a tap that waits (`log.firstTap`) isn't a meal the client has seen, as `takeBack` already has it.

- [ ] **Step 1: Write the failing test** for that order of events. **Step 2: Run it.** Expected: FAIL. **Step 3: Implement. Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "fix(app): a tap that waits never counts as a meal that was seen"`

### Finish

- [ ] In `mobile/`: `npm run verify`, the web export and every Playwright test. In the root: `npm run check`, `npx tsx --test scripts/*.test.ts`, `npm run build`, and the dashboard's page tests that search for foods. Fix a test that fails even once.
- [ ] The design document gets three lines: the amounts a client starts with, the order, and the second offer.
- [ ] PR description: a table with "chai", "tea", "2 chapati", "banana", "rice" and "bread" before and after; pictures of the search and of the new offer at 390 in light and dark; what changes for coaches (only the dishes of Task 1 and the two corrections of Task 2b).
- [ ] Mark the PR ready. Wait until GitHub's checks are green. Don't merge.

## Not in this plan

- New foods, such as poha, parotta, egg curry and coconut chutney. They need values the owner approves.
- The dashboard's order and amounts, apart from Tasks 1 and 2b.
- The phone app's release. It comes after this.
