# Food database rework — design

Approved by the owner on 23 December 2026.

## Why

Coaches build every meal plan from the shared food list. Today it has 601 foods typed in by hand from `data/food_data_raw.txt`:
- No food records where its values came from.
- None is verified.
- None has household portions.
- Only 4 say whether they are raw or cooked.

The client wants values from authoritative open databases, starting with USDA.

## Who it is for

International English speakers. Most clients are Malayalis living abroad (US, UK, Gulf, Australia), who know US and UK food names.
- No Hindi names or aliases.
- Kerala and Indian dishes keep their common names (appam, puttu, avial), each with a short English description.

## Goals

- A list of about 3,000–5,000 foods with English names. Every food has a recorded source, values per 100 g, raw or cooked where it matters, English aliases (US and UK) and household portions.
- Kerala and Indian dishes that clients actually eat.
- Saved plans and templates keep working unchanged.
- The data sources are credited in the app.

**Non-goals:**
- Live search of branded or packaged products. That is phase 2, with its own plan.
- No database schema change. Migration 18 already added source, verified, aliases, category, portions, diet_tag and hidden.
- No change to either phone app. Neither reads the food list.
- No micronutrients. The builder uses calories, protein, carbs and fat.

**Anti-goals:**
- Search buried under hundreds of thousands of US branded products.
- A saved plan whose numbers change.
- Raw and cooked weights mixed up. Raw rice has about three times the calories of cooked rice per 100 g.

## Approaches considered

1. **USDA only.** It has the cleanest licence and English names, but almost no Kerala or Indian dishes, which is what the core audience eats.
2. **Indian data first** (IFCT and the Indian Nutrient Databank), with Hindi aliases. Rejected: the audience is international.
3. **USDA as the backbone, Indian Nutrient Databank dishes for Kerala and Indian food, and standard recipes for the dishes neither has.** Chosen.

## Sources and licences

| Source | What we take | Licence |
|---|---|---|
| USDA FoodData Central: Foundation Foods | Lab-measured basic foods (preferred when a food appears in more than one USDA set) | Public domain (CC0). Credit FoodData Central. |
| USDA FoodData Central: FNDDS 2021-2023 | Foods and drinks as eaten, including cooked and mixed dishes, additional descriptions (aliases) and portion weights | Public domain (CC0) |
| USDA FoodData Central: SR Legacy | Raw ingredients not in the two above (spices, flours, oils, nuts, raw produce) | Public domain (CC0) |
| Indian Nutrient Databank (INDB, Vijayakumar et al. 2024) | A selected set of about 150 Kerala, South Indian and common Indian dishes, per 100 g, with serving weights | Paper CC BY 4.0. The repository has no licence file, so **written confirmation from the authors is needed before launch.** |
| Dawnage standard recipes | Kerala dishes missing from both, calculated from USDA ingredients | Ours |

The app shows: "Food data: USDA FoodData Central; Indian Nutrient Databank (Vijayakumar et al., 2024)."

## Decisions

1. **Values:** per 100 g edible portion (`serving_size 100`, `serving_unit 'g'`). Calories are rounded to a whole number, and the macros to 0.1 g.
2. **Source:** recorded in `food_items.source` as `usda-fdc:<fdc_id>`, `indb:<recipe_code>` or `dawnage-recipe:<slug>`. The old foods keep `source` null.
3. **Names** are plain English, with "(raw)", "(cooked)" or "(dry)" on every staple whose calories change with cooking (grains, rice, pasta, oats, legumes, meat, fish, eggs, potatoes and other starchy vegetables).
   - USDA descriptions are kept as they are for most foods.
   - Foods in the reviewed core list (below) get short names, and the USDA description goes into aliases.
4. **Aliases** are English only:
   - US and UK words from one shared table (eggplant · brinjal · aubergine and so on).
   - USDA's additional descriptions.
   - The USDA description of a renamed food.
   - Hindi words are removed from dish names, and no Hindi aliases are added.
5. **Portions** come from USDA's portion weights and INDB's serving weights, as household measures: cup, tbsp, tsp, slice, piece, small/medium/large, and bowl (in place of katori). Ounces become a unit every gram-measured food offers, so they are not stored per food.
6. **Verified** marks a food from USDA or INDB that passes the existing `checkFood` checks, plus every food a person approved in the review sheet. Recipes and anything with a flag stay unverified until approved. The admin's approval of the import file is the check that the column requires.
7. **Old foods are hidden, never deleted.** Saved plans and templates refer to foods by id and keep their own copy of the values.
   - An old food that a new one replaces is hidden.
   - An old food with no replacement (branded items such as "5 star") stays visible, unless the client marks it to hide.
8. **The reviewed core list.** About 300–500 foods get a human review of names, portions and values:
   - the client's top 30–50 foods;
   - the replacements for the old foods used in saved plans;
   - every Kerala and Indian dish.

   The rest of the import is official values that pass the checks, with no review row by row.
9. **The import is data only:** SQL inserts and updates, generated by scripts, reviewed, and applied by the owner after a backup. Running it twice adds nothing.
10. **App copy goes international:**
    - The search hint becomes "try “2 slices bread” or “chicken breast 150 g”".
    - The custom unit example becomes "cup".
    - The builder still understands katori and roti in old written plans.

## Phase 2 (later, its own plan)

When a food isn't in the list, the coach can search USDA Branded Foods and Open Food Facts live through a Supabase Edge Function, which keeps the USDA API key on the server. The food they pick is saved as their own custom food, with its source.

Open Food Facts is under ODbL, so the app credits it: "Contains data from Open Food Facts, ODbL".

## Left to the builder

- The exact category include and exclude defaults, tuned on the real files to land at 5,000 foods or fewer.
- The rules for tidying INDB names.
- The format of the drafted Kerala recipes.
- Small wording.
