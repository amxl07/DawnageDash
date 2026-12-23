# Food import: the hand-kept inputs

The scripts in `scripts/food-import/` read these files and write review sheets and SQL into `out/`, which git ignores.
Plan: `docs/superpowers/plans/2026-12-23-food-database-import.md`.

| File | What it is | Who changes it |
|---|---|---|
| `indb-dishes.csv` | Every dish of the Indian Nutrient Databank, values per 100 g. Written once by `indb-to-csv.py`. | Nobody |
| `indb-keep.csv` | The dishes we import, with our English name and description. | The client reviews it |
| `indb-left-out.csv` | Common dishes we don't import, with the reason and what replaces them. For reading only. | |

**Why some common dishes are left out.** The databank works out "per 100 g" from the total weight of the raw recipe. For
deep-fried food that counts all the oil in the pan (masala vada: 826 kcal), for some rice and pancake dishes it counts
the dry weight, and for boiled eggs the water. Those numbers would be wrong in a meal plan. USDA has most of these
foods measured as eaten (vada: 266 kcal). To bring a dish back, add it to `indb-keep.csv`; the build still flags values
that can't be cooked food.

**Credit.** Indian Nutrient Databank: Vijayakumar et al., 2024 (paper CC BY 4.0),
https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-. The repository has no licence file, so the authors'
written permission is needed before the import goes live. USDA FoodData Central is public domain (CC0).
