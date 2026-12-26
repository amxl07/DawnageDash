# Meal Template Amounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep every food in the 27 shared meal templates and change only the amounts, so each day really adds up to its calories with the new food database's values.

**Architecture:** A small import brings in just the foods the templates use. The existing converter (`scripts/convert-meal-templates.ts`) turns the text into those foods. A new, pure fitting step then changes as few amounts as possible to reach the calories. A review sheet goes to the head coach, and only an approved sheet becomes SQL.

**Tech Stack:** TypeScript scripts run with `npx tsx`, `tsx --test`, the app's own nutrition maths in `client/src/lib/nutrition/`, `scripts/food-import/`, `scripts/template-conversion/`, and the local Postgres harness `scripts/db-tests/with-local-pg.sh`.

**Spec:** the owner's decision of 25 December 2026: keep the current items in the old templates, and adjust their quantities to reach each template's calories. Food rules: `docs/superpowers/specs/2026-12-23-food-database-rework-design.md`.

## Before you start

- Branch `meal/template-amounts` from the latest `main`. Add this file to the branch if `main` doesn't have it.
- One draft PR into `main`. Never merge.
- **There are two stops.** Do everything up to a stop, say what you need, and wait.
  - **Stop A**, after Task 2: the owner has the small import applied and exports two tables.
  - **Stop B**, after Task 4: the head coach approves the review sheet.

## Global Constraints

- **Never run SQL on the live database. Never use the service role key.** Scripts write files only.
- **The repository is public.** Exports, review sheets and generated SQL stay in ignored folders. No live ids or client data in code, tests, commits or the PR.
- **No new npm dependency, no schema change.**
- **Same foods, same meals.** Nothing is added, removed or swapped.
- **Never guess a value.** A food without a good USDA match is reported, and its values come from a product label the owner sends.
- **Update the 27 rows in place.** The phone app shows an error if two shared templates have the same calories and diet, and a unique index forbids it.
- **Every task ends with** `npm run check`, `npx tsx --test scripts/*.test.ts`, and `npm run build` when app code changed.

## The rules a fitted day must pass

1. Calories within 2% of the template's.
2. Protein from 3% under to 20% over the target below.
3. Fat from 20% to 30% of the calories; from 18% at 1,200 kcal.
4. No food has less than the same food in the same meal one level lower (same diet).
5. Every amount is a whole number of steps, inside the limits below.

**Protein targets in grams** (proposed; the head coach confirms them at Stop B):

| Diet | 1200 | 1400 | 1600 | 1800 | 2000 | 2200 | 2400 | 2600 | 2800 |
|---|---|---|---|---|---|---|---|---|---|
| Non-Vegetarian | 105 | 115 | 125 | 135 | 145 | 150 | 155 | 160 | 165 |
| Eggetarian | 95 | 105 | 115 | 125 | 135 | 140 | 145 | 150 | 155 |
| Vegetarian | 90 | 95 | 105 | 110 | 120 | 125 | 130 | 135 | 140 |

**Foods, steps and limits.** The last column holds the values of the trial, per unit: kcal / protein / carbs / fat. **Use them only as test data, never in the database.**

| Text in the templates | New name | Unit | Step | Min–max a meal | Trial values |
|---|---|---|---|---|---|
| Wheat Bread | Whole wheat bread | slice | 1 | 1–5 | 81 / 4 / 13.7 / 1.1 |
| Egg Whites | Egg white (raw) | piece | 1 | 2–8 | 17 / 3.6 / 0.24 / 0.06 |
| Whole Eggs | Whole egg (raw) | piece | 1 | 1–4 | 72 / 6.3 / 0.36 / 4.8 |
| Banana | Banana | medium | fixed | 1 | 107 / 1.3 / 27.4 / 0.4 |
| Apple | Apple | medium | fixed | 1 | 95 / 0.5 / 25.1 / 0.3 |
| Rice | White rice (raw) | g | 5 | 30–120 | 3.65 / 0.071 / 0.80 / 0.0066 |
| Wheat Flour | Whole wheat flour (chapati) | g | 10 | 30–120 | 3.40 / 0.132 / 0.72 / 0.025 |
| Oats | Oats (dry) | g | 10 | 30–90 | 3.79 / 0.132 / 0.677 / 0.065 |
| Chicken Breast | Chicken breast (raw) | g | 25 | 100–225 | 1.20 / 0.225 / 0 / 0.026 |
| Low Fat Paneer | Low fat paneer | g | 25 | 50–150 | 1.70 / 0.21 / 0.045 / 0.08 |
| Full Fat Paneer | Full fat paneer | g | 25 | 50–150 | 2.96 / 0.185 / 0.035 / 0.23 |
| Curd | Plain yogurt (curd) | g | 50 | 100–250 | 0.61 / 0.035 / 0.047 / 0.033 |
| Low Fat Milk | Low fat milk | ml | 50 | 150–400 | 0.43 / 0.035 / 0.051 / 0.010 |
| Cheese | Cheese slice | slice | 1 | 1–2 | 62 / 4 / 0.3 / 5 |
| Whey Protein | Whey protein powder | scoop | fixed | 1 | 120 / 24 / 3 / 1.5 |
| Soy Chunks | Soy chunks (dry) | g | 10 | 20–50 | 3.45 / 0.52 / 0.33 / 0.005 |
| Almonds | Almonds | piece | 5 | 5–25 | 6.95 / 0.254 / 0.259 / 0.599 |
| Cashew, Cashew Nuts | Cashews | piece | 5 | 5–20 | 8.6 / 0.28 / 0.47 / 0.68 |
| Peanut Butter | Peanut butter | g | 5 | 5–25 | 5.9 / 0.22 / 0.22 / 0.51 |
| Vegetables | Mixed vegetables (cooked) | g | fixed | 150 | 45 / 2.5 / 9 / 0.4 for 150 g |
| Green Tea | Green tea | cup | fixed | 1 | 2 / 0 / 0 / 0 |
| Tea/Coffee | Tea or coffee (no milk) | cup | fixed | 1 | 2 / 0 / 0 / 0 |

The seed files in the repo are not quite the live templates: the live ones also have "Green Tea (1 cup)" and "Tea/Coffee (1 cup)", and keep the two snacks under `mid_morning_snack` and `evening_snack` instead of in a `snacks` list. Both must work. The foods and their amounts are the same.

The texts vary a little ("Almond", "Almonds"; "Wheat Bread (2 pcs)" means 2 slices; "Banana (100g)" becomes 1 medium banana).

An amount that is under its minimum or not on a step in the old text (oats 65 g, rice 55 g) stays as it is unless it has to change.

**What the old numbers got wrong**, for the review sheet's notes:
- Full fat paneer is counted 100 kcal per 100 g above what its own macros add up to.
- "Low fat" milk has whole milk's numbers.
- Chicken breast has raw calories with cooked protein.
- Vegetables have no amount and count as nothing.

## Review Focus

1. **A food name with a comma.** The converter splits a written meal at commas, so "Rice, white, raw" can never match. The new names have none. Test: Task 1, `no template food has a comma in its name`.
2. **The full food import later.** It must skip these foods, because the source id is there already, and keep their short names. Test: Task 1, the database test `the full import skips the template foods`.
3. **A template that someone edits between the export and the SQL.** It is left out and reported, never written over. Test: Task 5, `a template changed since the export stays as it is`.
4. **A day that can't be fitted.** It is reported with the closest result, and the SQL step refuses to run. Test: Task 3, `a day that cannot be reached says so`.
5. **The coach edits an amount in the sheet.** The totals are worked out again from that amount, and a broken rule is shown, not corrected in silence. Test: Task 4, `an edited amount is used as written`.

---

### Task 1: The small import

**Files:**
- Create: `data/food-import/template-foods.csv`, `scripts/food-import/template-foods.ts`
- Modify: `scripts/food-import/sql.ts` (allow a `label:` source)
- Test: `scripts/template-foods.test.ts`, `scripts/db-tests/food-import.mjs`

**Interfaces:**
- Consumes: `candidatesFromCsv`, `matchOldFoods`, `importSql`, `hideSql`, `unhideSql`, `checkSql`.
- Produces:
  - `template-foods.csv` with the columns `template_text,name,source,unit,unit_grams,diet_tag,note`. One line per food in the table above.
  - `npx tsx scripts/food-import/template-foods.ts` writes `import.sql`, `hide-old.sql`, `unhide-old.sql` and `check.sql` into `data/food-import/out/template-foods/`.

**Rules:**
- **Values** come from `out/candidates.csv` by `source`. The name, unit and unit weight come from this CSV. The USDA name goes into the aliases.
- **`unit_grams`** is USDA's own portion weight for that food (slice, large egg, egg white, medium fruit, one nut). Write in `note` which portion it is.
- **Raw or dry** foods for rice, flour, oats, chicken, eggs and soy, because the old amounts are raw or dry.
- **No good USDA match:** leave `source` empty. The script then lists the food, writes no SQL, and ends with an error. Low fat paneer, soy chunks and whey are the likely ones.
- **From a label:** `label:<brand>-<product>` in lowercase with hyphens, and the per-100 g values in extra columns `kcal,protein,carbs,fat`. `SOURCE` and `OURS` in `sql.ts` accept it. It is verified only if `checkFood` finds nothing.
- **Old foods:** hide only those that one of these foods replaces.

- [ ] **Step 1: Write the failing tests:** `no template food has a comma in its name`; `every food text in the seed templates has a line` (use `templateFoodNames` on `sqlmigrationfiles/insert_meal_templates*.sql`, and add the two drinks); `a food without a source stops the SQL and is named`; `a label source is accepted, and any other word is not`. Database test: `the full import skips the template foods`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**, and choose the USDA foods. Put the chosen description of each in the PR as a table.
- [ ] **Step 4: Run them**, and `sh scripts/db-tests/with-local-pg.sh scripts/db-tests/food-import.mjs`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(food-import): the foods the meal templates use"`

### Task 2: Prove the conversion with these foods

**Files:**
- Test: `scripts/convert-meal-templates.test.ts`

- [ ] **Step 1: Write two tests.** `the drinks of the live templates convert`: a breakfast with "Green Tea (1 cup)" and one with "Tea/Coffee (1 cup)", in the live shape. `all 27 seed templates convert with the template foods`: run `convertTemplates` on the seed templates and Task 1's foods, with the answers the table above gives ("Vegetables" → "Mixed vegetables (cooked) 150 g", "Cheese" → "Cheese slice 1 slice" and so on). Expected: no open question, and no meal left as text.
- [ ] **Step 2: Run them.** Fix the names, aliases or units in `template-foods.csv` until they pass. Don't loosen the converter's matching.
- [ ] **Step 3: Save those answers** as `data/meal-templates/answers.md`, in the review file's own format, so the owner doesn't have to type them.
- [ ] **Step 4: Commit.** `git commit -m "test(templates): the shared templates convert with the new foods"`

**STOP A.** Tell the owner:
1. Which foods had no good USDA match, and that you need a photo of the label for each.
2. That the files in `out/template-foods/` are ready: `import.sql`, then `hide-old.sql`, then `check.sql`, after a backup of `food_items`.
3. That afterwards you need fresh exports of `meal_templates` and `food_items` as CSV, in `data/food-import/out/`, not opened in a spreadsheet.

Task 3 needs none of this, so do it while you wait.

### Task 3: The fitting step

**Files:**
- Create: `scripts/template-conversion/fit.ts`, `data/meal-templates/fit-rules.json` (the steps, limits and protein targets above, foods by `source`)
- Test: `scripts/fit-templates.test.ts`

**Interfaces:**

```ts
export interface AmountRule { step: number; min: number; max: number; fixed?: boolean }
export interface FitTarget { calories: number; protein: number; minFatShare: number }   // 0.18 at 1200, else 0.20
export interface AmountChange { key: MealKey; food: string; unit: string; from: number; to: number }
export type FitResult =
  | { ok: true; meals: Meal[]; changes: AmountChange[]; totals: Nutrients }
  | { ok: false; closest: Meal[]; totals: Nutrients; broken: string[] };
/** `atLeast`: the amounts of the level below, by `${mealKey}|${food_id}`. */
export function fitDay(meals: Meal[], target: FitTarget, rules: Map<string, AmountRule>, atLeast: Map<string, number>): FitResult;
/** One diet, lowest calories first; each result is the next level's `atLeast`. */
export function fitDiet(days: { calories: number; meals: Meal[] }[], protein: Map<number, number>, rules: Map<string, AmountRule>): FitResult[];
```

**Method** (tried on all 27 with the trial values: every day fits with 0 to 3 changes, in under a second):
1. Raise any amount that is under `atLeast` to it. That counts as a change.
2. Try 0 changes, then every single food, every pair, and so on up to 6. For each chosen food try every step from its lowest allowed amount to its maximum, except today's amount.
3. Stop at the first number of changes that has a day passing all rules. Among those days take the one with the smallest sum of `|new − old| ÷ old`. Break a tie by the calories closest to the target, then by meal and food order, so the result is always the same.
4. Use `dayNutrients` for the totals, so they are the numbers the app shows.

- [ ] **Step 1: Write the failing tests**, with the trial values:
  - `the trial days all pass`: all 27 seed days with vegetables at 150 g and a medium banana. Every result is `ok`, has at most 3 changes, and passes the five rules.
  - `Non-Vegetarian 1800 cuts the breakfast bread from 4 slices to 2`: that is its only change, and the day is 1,804 kcal, give or take 5 for rounding.
  - `Non-Vegetarian 2400 needs no change`.
  - `a higher level never has less`: for each diet, each food in each meal.
  - `nothing is added, removed or moved`: the same foods in the same order.
  - `a day that cannot be reached says so`: one apple against 2,000 kcal gives `ok: false` and names the broken rules.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(templates): fit the amounts to the calories with the fewest changes"`

### Task 4: The review sheet

**Files:**
- Create: `scripts/template-conversion/amounts-sheet.ts`, `scripts/fit-meal-templates.ts` (the command)
- Test: `scripts/amounts-sheet.test.ts`

**Interfaces:**
- `npx tsx scripts/fit-meal-templates.ts review <meal_templates.csv> <food_items.csv> <answers.md> <amounts.csv>`
- `amounts.csv`, one line per food: `template, meal, food, old_amount, new_amount, unit, kcal, changed, coach_amount, note`. After each template, one line `DAY TOTAL` with the old text's calories, the real calories before, and the calories, protein, carbs and fat after.
- `readAmounts(csv)` reads it back. A number in `coach_amount` replaces `new_amount`.

**Rules:**
- Run again on a filled-in sheet, it keeps the coach's numbers, works the totals out again, and marks a day that breaks a rule in `note`. It doesn't change the coach's number.
- The sheet carries a check code, as the converter's review file does, so SQL is only made from the totals that were seen.
- Amounts read as the phone will show them: "2 slices", "55 g".

- [ ] **Step 1: Write the failing tests:** `every food of every template is there once`; `an edited amount is used as written`; `a day that breaks a rule is marked`; `a sheet with a missing line is refused`; `a changed export makes the sheet out of date`.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement. Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(templates): amounts sheet for the head coach"`
- [ ] **Step 6, after Stop A:** make the sheet from the fresh exports, and hand it to the owner.

**STOP B.** Ask the owner to have the head coach confirm:
1. The amounts, or their own numbers in `coach_amount`.
2. The protein targets.
3. That rice, flour, oats and chicken are weighed raw or dry, and that 150 g of vegetables a meal is right.

### Task 5: The SQL and its way back

**Files:**
- Modify: `scripts/fit-meal-templates.ts` (a `sql` step), and `scripts/template-conversion/sql.ts` only if it can't take the fitted content as it is
- Create: `docs/review/meal-template-amounts-runbook.md`
- Test: `scripts/db-tests/convert-templates.mjs`

**Rules:**
- It refuses: a sheet whose check code doesn't match, a day that breaks a rule and has no `ok` in `note`, or fewer than 27 templates.
- It reuses `conversionSql` and `rollbackSql`: rows are updated in place, only while they are as exported, in one transaction.
- **Runbook:** back up `meal_templates`; run the file; then check, read only: 27 shared templates, each with foods in all five meals; totals within 2%; the number of clients' `meal_plans` rows unchanged. Then look at Vegetarian 1200, Non-Vegetarian 2000 and Eggetarian 2800 on the phone app.

- [ ] **Step 1: Write the failing database tests:** `27 templates get their new amounts`; `a template changed since the export stays as it is`; `a coach's own template is never touched`; `the way back restores the old text`; `running it twice changes nothing more`.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement**, and write the runbook. **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(templates): SQL for the approved amounts, with a way back"`

### Finish

- [ ] Run everything, including both database tests and `npm run dash:shots`.
- [ ] PR description: the chosen USDA foods, how many amounts change in each template, and what the owner still has to run. No live data.
- [ ] Mark the PR ready. Don't merge and don't run any SQL.

## Not in this plan

- New templates, Kerala dishes, or more variety. They can follow later.
- The full food import.
