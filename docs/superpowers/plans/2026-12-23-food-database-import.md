# Food Database Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hand-typed food list with about 3,000–5,000 foods from USDA FoodData Central, the Indian Nutrient Databank and Dawnage standard recipes. Each food gets an English name, its source, English aliases and household portions. The old foods are hidden, never deleted.

**Architecture:**
- Offline scripts in `scripts/food-import/` read the source files and merge them into one candidate list, with checks, aliases and portions.
- They then write review sheets (CSV) and an idempotent SQL import in batches.
- Nothing touches the live database: the owner applies the SQL after a backup, following a runbook.
- The app gets small changes: international examples, an ounce unit, a source label and the attribution line.

**Tech Stack:** TypeScript scripts run with `npx tsx`, tests with `tsx --test`, the existing `scripts/food-list/csv.ts` and `portions.ts`, `client/src/lib/nutrition/food-checks.ts`, one Python script (openpyxl) to convert the INDB workbook once, the local Postgres harness `scripts/db-tests/with-local-pg.sh`, and the Playwright shot harness.

**Spec:** `docs/superpowers/specs/2026-12-23-food-database-rework-design.md` (read it first; its numbered decisions are referred to as D1–D10).

## Before you start

- **Branch `food/import` from main.** Open one draft PR into main titled "Food database: USDA and Indian Nutrient Databank import". Mark it ready only after "Finish". Don't stack PRs, and never merge.
- **First commit:** this plan and the design note, into `docs/superpowers/plans/` and `docs/superpowers/specs/`.
- **Source files.** USDA blocks automated downloads from cloud machines, so the owner downloads these from https://fdc.nal.usda.gov/download-datasets, in a browser:
  - **Foundation Foods (CSV)**
  - **FNDDS (CSV)** (the survey foods)
  - **SR Legacy (CSV)**

  The owner attaches them, or uploads them to `data/usda/raw/`. Unzip them into `data/usda/raw/<folder>/`. The raw files are **gitignored**. Commit `data/usda/MANIFEST.md` with each zip's file name, release date and SHA-256.
- **INDB:** clone https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB- (a public GitHub repository) and use `INDB.xlsx`.
- **If a source file is missing,** do every task that doesn't need it and say so in the PR.

## Global Constraints

- **Never run SQL against the live database, and never use the service role key.** Scripts only write files. Database tests use the local Postgres harness.
- **No schema change.** Use the columns that exist: `name, serving_size, serving_unit, calories (integer), protein, carbs, fats, verified, diet_tag, aliases, category, portions, coach_id, source, hidden`.
- **No new npm dependencies.** Python with openpyxl is allowed, for the one-off INDB conversion only.
- **Values:** per 100 g. `serving_size = 100` and `serving_unit = 'g'`. Calories are a whole number (round half up). Protein, carbs and fats are rounded to 0.1.
- **Source formats:**
  - `usda-fdc:<fdc_id>`
  - `indb:<recipe_code>`
  - `dawnage-recipe:<slug>` (lowercase, hyphens)
- **English only.** No Hindi in names or aliases. Kerala and Indian dish names follow D3 and D4.
- **Copy** is plain and in sentence case. Data files are UTF-8 CSV and RFC 4180, through `scripts/food-list/csv.ts`.
- **Outputs** go to `data/food-import/out/`, which is gitignored. Hand-maintained inputs go in `data/food-import/` and are committed: `selection.json`, `synonyms.csv`, `indb-keep.csv`, `recipes/*.json`.
- **Every task ends with:** `npm run check`, `npx tsx --test scripts/*.test.ts`, and `npm run build` when app code changed.

## Review Focus

1. **A USDA food without a plain "Energy" (kcal) value.** Foundation foods often have only Atwater energy. Calories come from "Energy (Atwater Specific Factors)", then "Energy (Atwater General Factors)". With none, the food is excluded and listed in `out/excluded.csv` with the reason "no energy value", never imported as 0 kcal. Test: Task 1, `energy falls back to Atwater and never reads as 0`.
2. **The same food in two USDA sets** (for example broccoli, raw, in Foundation and SR Legacy). It is imported once: Foundation wins, then FNDDS, then SR Legacy. Test: Task 3, `one row per food, by source priority`.
3. **Running the import twice.** The second run inserts nothing, and hides nothing it already hid. Test: Task 6, the database test `import twice adds nothing`.
4. **A saved plan that uses an old food the import hides.** The plan opens with the same numbers, and the food shows the existing hidden mark. Test: Task 7, shot `a saved plan with a hidden food keeps its values`.
5. **Names with apostrophes, commas, quotes or "%".** For example "Shepherd's pie", or "Milk, reduced fat, fluid, 2% milkfat". They survive CSV round trips and SQL quoting. Test: Task 6, `names with quotes and commas round-trip`.

---

### Task 1: The USDA reader

**Files:**
- Create: `scripts/food-import/fdc.ts`, `scripts/food-import.test.ts`, `scripts/fixtures/food-import/fdc/` (a tiny folder per data type, written by hand: 3–6 foods each, with nutrients and portions)
- Modify: `.gitignore` (`data/usda/raw/`, `data/food-import/out/`)
- Create: `data/usda/MANIFEST.md`

**Interfaces (Produces):**

```ts
export type FdcSet = 'foundation' | 'fndds' | 'sr_legacy';
export interface FdcPortion { label: string; grams: number }
export interface FdcFood { fdcId: number; set: FdcSet; description: string; category: string | null;
  kcal: number; protein: number; carbs: number; fat: number; portions: FdcPortion[]; extraNames: string[] }
export function readFdcFolder(dir: string): { foods: FdcFood[]; excluded: { fdcId: number; description: string; reason: string }[] };
```

**Rules:**
- **Which set:** read the folder's `food.csv` and take the set from its `data_type` (`foundation_food`, `survey_fndds_food`, `sr_legacy_food`). Other data types in the file, such as Foundation's sample rows, are skipped.
- **Nutrients:** found by **name and unit in `nutrient.csv`**, never by a hard-coded id:
  - Energy: kcal "Energy", else "Energy (Atwater Specific Factors)", else "Energy (Atwater General Factors)".
  - "Protein", "Total lipid (fat)", and "Carbohydrate, by difference" (else "Carbohydrate, by summation").
  - A missing protein, fat or carbohydrate value excludes the food, with that reason.
- **Category:** from `food_category.csv`, or for FNDDS from the WWEIA category file.
- **Portions** from `food_portion.csv`:
  - The label is `amount + measure unit + modifier`, with "undetermined" units (id 9999) using `portion_description` or `modifier`. Trim it, lowercase the unit words, and drop the leading "1 ".
  - Keep the portions with a gram weight above 0 and at most 6 per food, preferring cup, tbsp, tsp, slice, piece, small, medium and large, in that order.
- **`extraNames`:** FNDDS "additional descriptions", from `food_attribute.csv` (confirm the type name in `food_attribute_type.csv`). Use an empty list when the file or type isn't there.

- [ ] **Step 1: Write the failing tests** in `scripts/food-import.test.ts`, against the fixtures:
  - `reads each data type`
  - `energy falls back to Atwater and never reads as 0`
  - `a food missing protein is excluded with a reason`
  - `portions keep gram weights and preferred units first` (for example "cup, chopped" 91 g before "oz")
  - `FNDDS additional descriptions become extraNames`
- [ ] **Step 2: Run** `npx tsx --test scripts/food-import.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `readFdcFolder`** with `parseCsv`. Read big files line by line, so `food_nutrient.csv` (hundreds of MB for some sets) never has to fit in memory.
- [ ] **Step 4: Run the tests.** Expected: PASS. If the real files are present, also run `npx tsx scripts/food-import/fdc.ts data/usda/raw/<folder>` and put the counts in the PR.
- [ ] **Step 5: Commit.** `git commit -m "feat(food-import): USDA FoodData Central reader"`

### Task 2: INDB dishes, with English names

**Files:**
- Create:
  - `scripts/food-import/indb-to-csv.py`: one-off. Reads `INDB.xlsx` and writes `data/food-import/indb-dishes.csv` with the columns `code,name,kcal,protein,carbs,fat,serving_unit,serving_kcal`. Commit that CSV.
  - `scripts/food-import/indb.ts`
  - `data/food-import/indb-keep.csv` (columns `code,name,description`)
- Test: `scripts/food-import.test.ts`

**Interfaces (Produces):**

```ts
export interface IndbDish { code: string; name: string; description: string; kcal: number; protein: number; carbs: number; fat: number;
  portion: { label: string; grams: number } | null }
export function readIndbDishes(csvPath: string, keepPath: string): IndbDish[];
export function englishDishName(raw: string): string;  // drops the bracketed Hindi; keeps a bracketed Kerala or South Indian name
```

**Rules:**
- **Names:** INDB names look like "Banana chips (Kele ke chips)" and "Beans with coconut (Nariyal aur sem/phali; Beans thoran)".
  - `englishDishName` drops a bracket unless one of its parts contains a word from `KERALA_WORDS`: appam, puttu, avial, aviyal, thoran, olan, erissery, sambar, rasam, idli, dosa, upma, payasam, pachadi, kichadi, stew, ishtu, moru, chammanthi, kootu, poriyal, pongal, vada, idiyappam, parotta.
  - When it keeps one, that part becomes the name and the rest becomes the description. "Beans thoran", with the description "beans with coconut".
- **`indb-keep.csv`** is the list of dishes to import. Draft it from every dish whose name matches `KERALA_WORDS`, plus common Indian dishes coaches use: dals, chapati, paratha, rice dishes, chicken and fish curries, egg dishes, paneer dishes, raita, chutneys, khichdi, poha and upma. Aim for about 150.
  - Every row needs an English `description`, for example "Puttu, steamed rice cake".
  - Leave out sweets the coaches would never prescribe.
  - The client reviews this file.
- **Portion:** grams = `100 × serving_kcal ÷ kcal`, rounded to 5 g. The label comes from `serving_unit`, mapped: "katori" or "bowl" → "bowl", "tea cup" → "cup", "piece" or "no." → "piece", and anything else stays as it is. Use no portion when either kcal is 0.

- [ ] **Step 1: Write the failing tests:**
  - `englishDishName keeps a Kerala name and drops Hindi`, with exact cases:
    - "Banana chips (Kele ke chips)" → "Banana chips"
    - "Rice puttu (Ari puttu)" → "Rice puttu"
    - "Beans with coconut (Nariyal aur sem/phali; Beans thoran)" → "Beans thoran"
    - "Appam" → "Appam"
  - `serving weight comes from serving calories`
  - `only dishes in indb-keep are read`
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement**, then run `indb-to-csv.py` and commit the CSV. **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(food-import): Indian Nutrient Databank dishes with English names"`

### Task 3: Merge, select and check (the candidate list)

**Files:**
- Create:
  - `scripts/food-import/select.ts`
  - `scripts/food-import/build.ts` (CLI: writes `out/candidates.csv`, `out/excluded.csv`, `out/counts.md`)
  - `data/food-import/selection.json`
  - `data/food-import/synonyms.csv`
- Test: `scripts/food-import.test.ts`

**Interfaces:**
- Consumes: `FdcFood` and `IndbDish`; `checkFood` and `guessDietTag` from `client/src/lib/nutrition/food-checks.ts` (relative import).
- Produces:

```ts
export interface Candidate { source: string; name: string; aliases: string[]; category: string | null; diet_tag: DietTag | null;
  calories: number; protein: number; carbs: number; fats: number;
  portions: { label: string; plural?: string; base_amount: number }[];
  flags: string[]; verified: boolean; core: boolean }
export function buildCandidates(input: { fdc: FdcFood[]; indb: IndbDish[]; recipes: Candidate[]; selection: Selection;
  synonyms: string[][]; core: Set<string> }): { candidates: Candidate[]; excluded: { source: string; name: string; reason: string }[] };
export interface Selection { excludeCategories: Record<FdcSet, string[]>; excludeKeywords: string[] }  // the parsed selection.json
```

**Rules:**
- **Brands are excluded:** a description with ®, ™, or an ALL-CAPS word of 3 or more letters (as SR Legacy writes brands: "KELLOGG'S", "McDONALD'S"). Reason: "brand".
- **`selection.json`** lists the categories to exclude for each set, plus keywords to exclude.
  - Defaults: baby foods; infant formula; American Indian/Alaska Native foods; fast foods; restaurant foods; "Meals, Entrees, and Side Dishes" (SR); and game meats (bison, elk, venison, moose, caribou, squirrel).
  - Tune the defaults on the real files so the total lands at **5,000 or fewer**. Report the counts for each set and category in `out/counts.md`.
- **One row per food:** keep one row for each normalised description (lowercase, punctuation stripped, words sorted). Priority: Foundation, then FNDDS, then SR Legacy. The others are excluded with the reason "same as <source>".
- **Name:** the USDA description, or the INDB English name, or the recipe name.
- **Aliases:**
  - USDA `extraNames`.
  - For every `synonyms.csv` group that matches a whole word in the name or an alias, the group's other words.
  - The INDB description.
  - Deduplicated, case-insensitive, without the name itself.
- **`synonyms.csv`:** one group per line, about 80 groups, **English words only** (US, UK and other Commonwealth English). Include at least:
  - eggplant, brinjal, aubergine
  - okra, lady's finger, ladies finger
  - cilantro, coriander leaves
  - zucchini, courgette
  - bell pepper, capsicum
  - yogurt, curd
  - shrimp, prawns
  - scallion, green onion, spring onion
  - ground beef, minced beef, mince
  - garbanzo beans, chickpeas
  - cookie, biscuit
  - french fries, chips
  - potato chips, crisps
  - cornstarch, cornflour
  - powdered sugar, icing sugar
  - whole wheat, wholemeal
  - all-purpose flour, plain flour
  - tapioca, cassava, yuca
  - jaggery, panela
  - semolina, cream of wheat
  - flattened rice, rice flakes, beaten rice
  - clarified butter, ghee
  - paneer, Indian cottage cheese

  Words from Indian languages are not aliases. Ghee and paneer are the exception: they're standard English and appear on US and UK packaging.
- **Diet tag:** `guessDietTag(name)`. For INDB and recipes, also check the description.
- **Flags:**
  - `checkFood` flags.
  - `needs_raw_or_cooked`: a staple (grains, rice, pasta, oats, legumes, meat, poultry, fish, eggs, potato, sweet potato, cassava) whose name has none of raw, cooked, boiled, baked, roasted, fried, grilled, steamed, dry, dried, canned or uncooked.
- **Verified:** true when the source is USDA or INDB and there are no flags. Recipes are always false (D6).
- **Core:** true when the source is in `core` (Task 5 makes that set).
- **Portions:** each `{ label, grams }` becomes `{ label, base_amount: grams }`. Leave the plural out; the builder pluralises.

- [ ] **Step 1: Write the failing tests:**
  - `brands are excluded`
  - `one row per food, by source priority`
  - `synonyms add the other English names, never Hindi`
  - `needs_raw_or_cooked flags "Rice, white" but not "Rice, white, cooked"`
  - `verified only without flags`
  - `selection excludes baby foods and game meats`
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement**, and `build.ts` with its counts report. **Step 4: Run them.** Expected: PASS. Then run the build on the real files and put `out/counts.md` in the PR.
- [ ] **Step 5: Commit.** `git commit -m "feat(food-import): merge, select and check the candidate list"`

### Task 4: Dawnage standard recipes for missing Kerala dishes

**Files:**
- Create: `scripts/food-import/recipe.ts`, `data/food-import/recipes/<slug>.json`
- Test: `scripts/food-import.test.ts`

**Interfaces (Produces):**

```ts
export interface Recipe { slug: string; name: string; description: string; status: 'draft' | 'approved'; reference: string;
  cookedWeightGrams: number; ingredients: { source: string; grams: number }[]; portion?: { label: string; grams: number } }
export function recipeCandidate(r: Recipe, bySource: Map<string, Candidate>): Candidate;
```

**Rules:**
- **Values:** the per-100 g values are the sum of each ingredient's values × grams ÷ 100, scaled to `cookedWeightGrams`. So water lost or gained in cooking changes the per-100 g figure.
- **Ingredients:** every ingredient source must exist in the candidate list. A missing one is an error that names the recipe and the source.
- **Status:** `verified` is false, and `flags` includes `draft_recipe` until `status` is "approved".
- **Starter set:** draft these from standard home recipes. Write each recipe's `reference` (a cookbook or site name and its link) and use plain gram amounts:
  - Idiyappam (string hoppers)
  - Kadala curry (black chickpea curry)
  - Olan (ash gourd and cowpea in coconut milk)
  - Erissery (pumpkin and lentils with coconut)
  - Kerala parotta (layered flatbread)
  - Unniyappam (sweet rice and banana fritters)
  - Kerala fish curry (meen curry)
  - Kerala egg roast
  - Kerala beef fry
  - Boiled tapioca. Don't write a recipe for this one: USDA "Cassava, cooked" gets the alias "tapioca" from `synonyms.csv`.
- **The client approves every recipe** before it can be verified.

- [ ] **Step 1: Write the failing tests:**
  - `a recipe's values follow its cooked weight`: 100 g of rice and 300 g of water, cooked to 300 g, gives a third of rice's per-100 g calories.
  - `a missing ingredient names the recipe`
  - `draft recipes are never verified`
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement** and write the drafts. **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(food-import): standard recipes for missing Kerala dishes"`

### Task 5: Match the old foods, and the core list

**Files:**
- Create:
  - `scripts/food-import/map-old.ts` (CLI)
  - `docs/review/food-import-exports.sql`: two **read-only** queries the owner runs in the SQL editor and saves as CSV:
    - `data/food-import/out/old-foods.csv`: every `food_items` row with `source is null`, all columns.
    - `data/food-import/out/food-usage.csv`: the food id and the number of saved plans and templates that refer to it.
  - `data/food-import/core-extra.csv`: the client's top foods (`name` column; the owner fills it in).
- Test: `scripts/food-import.test.ts`

**Interfaces (Produces):**

```ts
export interface OldFoodMatch { oldId: string; oldName: string; oldKcal: number; usedIn: number;
  match: { source: string; name: string; kcal: number } | null; kcalDiffPct: number | null; action: 'hide' | 'keep' }
export function matchOldFoods(old: FoodRow[], usage: Map<string, number>, candidates: Candidate[]): OldFoodMatch[];
export function coreSources(matches: OldFoodMatch[], topNames: string[], candidates: Candidate[]): Set<string>;
```

**Rules:**
- **Matching:** the best candidate is the one with the highest overlap of normalised words, counting the candidate's name and aliases.
  - It must share all the old name's words except "raw" and "cooked", and agree on raw or cooked when the old name says which.
  - With no such candidate, the match is null.
  - A tie goes to the verified candidate, then the shorter name.
- **Action:** "hide" when there's a match, otherwise "keep". Branded old foods never match, because brands aren't candidates.
- **Core list** (D8):
  - the matches for old foods with `usedIn > 0`;
  - the best match for each name in `core-extra.csv`;
  - every INDB dish and recipe.
- **Outputs:**
  - `out/old-foods-mapping.csv`, with the columns `old_id, old_name, old_kcal, used_in, new_source, new_name, new_kcal, kcal_diff_pct, action`. The owner or client may change `action` or `new_source`.
  - `out/core-review.csv`: the core candidates, with the columns `source, name, aliases, category, diet_tag, calories, protein, carbs, fats, portions, flags, review`. Portions use `portions.ts` text. `review` starts empty and is filled with `ok`, `edit` or `drop`; an edited name, aliases or portions is written in place.

- [ ] **Step 1: Write the failing tests:**
  - `"Rice (cooked)" matches "Rice, white, long-grain, cooked" not the raw one`
  - `a branded old food is kept`
  - `the core list includes foods used in plans and the client's top names`
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(food-import): match old foods and build the core review list"`

### Task 6: The SQL import and its database test

**Files:**
- Create:
  - `scripts/food-import/make-sql.ts` (CLI)
  - `scripts/food-import/sql.ts`
  - `scripts/db-tests/food-import.mjs`
  - `docs/review/food-import-runbook.md`
- Test: `scripts/food-import.test.ts`, plus the database test.

**Interfaces (Produces):**

```ts
export function importSql(rows: Candidate[], batchSize?: number): string[];  // default 1000 rows per file
export function hideSql(matches: OldFoodMatch[]): string;
export function checkSql(expected: { inserted: number; hidden: number }): string;
```

**Rules:**
- **Inputs:** `make-sql.ts` reads `out/candidates.csv`, plus the reviewed `out/core-review.csv`, which wins for its rows. A `drop` removes the row; an `edit` takes the sheet's values; a reviewed `ok` or `edit` row becomes `verified = true`. It also reads the reviewed `out/old-foods-mapping.csv`.
- **Import files:** it writes `out/import-001.sql`, `out/import-002.sql` and so on.
  - Each file is `begin; set local lock_timeout = '5s'; … commit;`.
  - Each row is `insert into public.food_items (...) select ... where not exists (select 1 from public.food_items where source = '<source>')`.
  - Text goes through one quoting function (single quotes doubled).
  - `aliases` is written as `array[...]::text[]` and `portions` as `'<json>'::jsonb`.
- **`out/hide-old.sql`:** `update public.food_items set hidden = true where id in (...) and source is null and hidden = false`.
- **`out/check.sql`:** counts by source prefix, verified and hidden, alongside the expected numbers.
- **Database test:** start the local Postgres with migrations up to 18, insert a few old foods, then:
  1. Apply the import files and the hide file.
  2. Apply them **again**.
  3. Assert: no duplicate sources, the inserted and hidden counts are as expected, and old rows are hidden, not deleted.
- **Runbook:** the steps are:
  1. Back up the tables touched (as done for migration 18).
  2. Apply the import files in order.
  3. Apply `hide-old.sql`.
  4. Run `check.sql` and compare with the expected numbers.
  5. Open the builder and search 10 named foods.

  Rollback: `delete from public.food_items where source like 'usda-fdc:%' or source like 'indb:%' or source like 'dawnage-recipe:%'` (only safe before any plan uses the new foods; afterwards, hide instead), then unhide the hidden ids from `hide-old.sql`.

- [ ] **Step 1: Write the failing tests:**
  - `names with quotes and commas round-trip`: "Shepherd's pie", "Milk, reduced fat, fluid, 2% milkfat", and a name with a double quote.
  - `batches of 1000`
  - `hide only touches old visible rows`
  - The database test `import twice adds nothing`.
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement**, and write the runbook. **Step 4: Run them** (`sh scripts/db-tests/with-local-pg.sh scripts/db-tests/food-import.mjs`). Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(food-import): idempotent SQL import, hide old foods, runbook"`

### Task 7: App changes: international examples, ounces, source and credit

**Files:**
- Modify:
  - `client/src/components/meal-builder/AddFoodField.tsx`: the placeholder becomes `Add food — try “2 slices bread” or “chicken breast 150 g”`.
  - `client/src/components/meal-builder/CustomFoodDialog.tsx` and `client/src/lib/nutrition/custom-food.ts`: the example unit "katori" → "cup" (placeholder and error text).
  - `client/src/lib/nutrition/units.ts`: `unitOptions` adds `{ id: 'oz', label: 'oz', plural: 'oz', base_amount: 28.35, grams: 28.35, step: 0.5 }` for foods whose `serving_unit` is `g`.
  - `client/src/components/meal-builder/FoodResults.tsx`: a small muted source label after the name. "USDA" for `usda-fdc:`, "INDB" for `indb:`, "Dawnage recipe" for `dawnage-recipe:`, nothing for older foods. Its accessible name is "Source: …".
  - The builder's food search panel footer: "Food data: USDA FoodData Central; Indian Nutrient Databank (Vijayakumar et al., 2024)."
  - `client/src/lib/nutrition/types.ts` and `food-row.ts`: `Food.source?: string | null`, read from the row.
- Keep: `convert.ts` `MEASURES` and the `legacy.ts` units still understand katori, so old written plans convert as before.
- Test: unit tests, plus shots in `scripts/dash-shots/`. Add `source` to a few fixture foods, and one hidden fixture food used by a saved plan.

- [ ] **Step 1: Write the failing tests.**
  - Unit: `oz is offered for gram foods and converts 1 oz to 28.35 g`; `foodFromRow reads source`.
  - Shots:
    - `the search shows the source label and the credit line`
    - `a saved plan with a hidden food keeps its values`
    - `the custom food dialog suggests cup`
- [ ] **Step 2: Run them.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run** the unit tests and `npm run dash:shots`. Expected: PASS, and the screenshots that change are only the ones these changes explain.
- [ ] **Step 5: Commit.** `git commit -m "feat(meal-builder): international examples, ounces, food source and data credit"`

### Finish

- [ ] **Run everything:** `npm run check`, `npm run dash:colors`, `npx tsx --test scripts/*.test.ts`, `npm run build`, the food-import database test and `npm run dash:shots`.
- [ ] **If the source files are present,** run the full pipeline. Attach `out/counts.md` and the first 30 rows of `out/core-review.csv` to the PR. **Don't** attach the old-food exports.
- [ ] **PR description:**
  - What coaches will see.
  - The counts.
  - What the owner and client must review (`indb-keep.csv`, the recipes, `core-review.csv`, `old-foods-mapping.csv`).
  - A reminder that the INDB authors' written permission is needed before the import goes live.
- [ ] **Mark the PR ready.** Don't merge, and don't apply any SQL.
