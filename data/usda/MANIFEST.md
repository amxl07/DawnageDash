# USDA FoodData Central source files

Downloaded by the owner on 23 December 2026 from https://fdc.nal.usda.gov/download-datasets (USDA blocks automated
downloads from cloud machines). Public domain (CC0). The files themselves are not in git: unzip each one into
`data/usda/raw/`, which git ignores, then run the scripts in `scripts/food-import/`.

| Set | File | Release | Bytes | SHA-256 |
|---|---|---|---|---|
| Foundation Foods | `FoodData_Central_foundation_food_csv_2026-10-29.zip` | 29 October 2026 | 4,209,875 | `c3158a5d1b758f56ef20ec76d93603d2bf872e739d51f5f3079e3ef46181351a` |
| FNDDS 2021-2023 (survey foods) | `FoodData_Central_survey_food_csv_2024-10-31.zip` | 31 October 2024 | 3,325,692 | `5ccc25ec2777a8982fbb61378a42f415316173eb11e48c9a8ba4cb19f5a4f29c` |
| SR Legacy | `FoodData_Central_sr_legacy_food_csv_2018-04.zip` | April 2018 | 6,074,592 | `b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0` |

What the reader finds in them (`npx tsx scripts/food-import/fdc.ts data/usda/raw/<folder>`):

| Set | Foods | Read | Left out |
|---|---|---|---|
| Foundation Foods | 498 | 429 | 68 with no energy value, 1 with no protein value |
| FNDDS | 5,432 | 5,431 | 1 with no energy value |
| SR Legacy | 7,793 | 7,793 | none |
