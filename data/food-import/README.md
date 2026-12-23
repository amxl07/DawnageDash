# Food import: the hand-kept inputs

The scripts in `scripts/food-import/` read these files and write review sheets and SQL into `out/`, which git ignores.
Plan: `docs/superpowers/plans/2026-12-23-food-database-import.md`.

| File | What it is | Who changes it |
|---|---|---|
| `indb-dishes.csv` | Every dish of the Indian Nutrient Databank, values per 100 g. Written once by `indb-to-csv.py`. | Nobody |
| `indb-keep.csv` | The dishes we import, with our English name and description. | The client reviews it |
| `recipes/*.json` | Our own drafts for Kerala dishes that neither source has as eaten. | The client approves each one |
| `synonyms.csv` | US, UK and Indian English words for the same food. A word ending in `*` is added as another name but never looked for. | Anyone |
| `selection.json` | The USDA groups and words we leave out. | Anyone |
| `core-extra.csv` | The client's top foods, one name per line under `name`. They join the list to review. | **The owner fills it in** |
| `indb-left-out.csv` | Common dishes we don't import, with the reason and what replaces them. For reading only. | |

**Why some common dishes are left out.** The databank works out "per 100 g" from the total weight of the raw recipe. For
deep-fried food that counts all the oil in the pan (masala vada: 826 kcal), for some rice and pancake dishes it counts
the dry weight, and for boiled eggs the water. Those numbers would be wrong in a meal plan. USDA has most of these
foods measured as eaten (vada: 266 kcal). To bring a dish back, add it to `indb-keep.csv`; the build still flags values
that can't be cooked food.

**Recipes.** Each file names the published recipe it follows. Its cups and spoons are turned into grams, and lines marked
"our estimate" have no amount in what we could read of it. The drafts were written from search excerpts, not the pages, so
check the ingredients against the link. **`cookedWeightGrams` is our estimate in every recipe**, and every value per 100 g
depends on it: cook the dish once, weigh it, and put the real weight in. Then set `status` to `approved`. Until then the
food carries the flag `draft_recipe` and is never verified. USDA has no jaggery, kudampuli or dark chickpeas, so brown
sugar and ordinary chickpeas stand in, and the kudampuli is left out.

**Credit.** Indian Nutrient Databank: Vijayakumar et al., 2024 (paper CC BY 4.0),
https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-. The repository has no licence file, so the authors'
written permission is needed before the import goes live. USDA FoodData Central is public domain (CC0).

## Running it

1. `npx tsx scripts/food-import/build.ts` reads every source and writes `out/candidates.csv`, `out/excluded.csv` and `out/counts.md`.
2. The owner runs the two read-only queries in `docs/review/food-import-exports.sql` and saves them as `out/old-foods.csv` and
   `out/food-usage.csv`, with the editor's row limit set to "No limit". A file with fewer rows than it says it has is refused.
3. `npx tsx scripts/food-import/map-old.ts` writes two sheets to review:
   - `out/old-foods-mapping.csv`: each old food and the new one that replaces it. Foods used in plans come first. Correct
     `new_source`, or set `action` to `keep`.
   - `out/core-review.csv`: the foods to check by hand. Write `ok`, `edit` or `drop` in `review`, and correct the other
     cells in place. Keep every row. It never writes over a sheet that has been started.
4. `npx tsx scripts/food-import/make-sql.ts` writes `out/import-001.sql` and so on, `out/hide-old.sql`, `out/check.sql` and
   `out/unhide-old.sql`. `--without-indb` leaves the Indian Nutrient Databank out, for as long as its authors haven't said
   yes. The owner applies them with `docs/review/food-import-runbook.md`. No script here touches a database.

The old list gives many foods the numbers of the food after it, so a big `kcal_diff_pct` often means the old value was wrong.
