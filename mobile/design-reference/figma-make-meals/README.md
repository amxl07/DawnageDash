# Figma Make prototype, meal logger: read-only reference copy

**Copied on:** 2026-12-29, from the owner's Figma Make file. React and CSS for the web, with made-up people, foods and numbers. Only the part about meals is here. The colours, the logo and everything around it are in `../figma-make/`.

- `src/meals.tsx`: `MealSummary` (the day in numbers), `MealCard`, `Nutrition` (Today and Plan), `NutritionPlan`, `MealSearch`, `MealTotals`, `MealLogged`, `MealFlow` (camera, search, review), `HomeMeals`. It doesn't run by itself.
- `src/meals.css`: the classes and movements that start with `meal-`.

**Screens** (390 px wide, light). The food photos are painted over:

| Picture | Shows |
|---|---|
| `m1-today`, `m2-today-lower` | Nutrition, Today: seven days, the day in numbers, a card for each meal, the next one with its three buttons |
| `m9-after` | The same after lunch was logged |
| `m5-search` | Searching for a food |
| `m7-review` | The meal with its amounts, cooking oil, and "This meal" against the plan |
| `m6-add` | Adding another food |
| `m8-logged` | A logged meal |
| `m10-plan` | Nutrition, Plan. The app has this page already, and keeps its own |
| `m11-home-meals` | Home with the Meals card |

**Only in the prototype:** Smart scan, "Looks right", "~" and "Estimate", the barcode button, the camera screen, "Snap a meal", the clock and the times of the day, the reply field, "Session only".

**Rules:**
- **Do not edit, and never import it.** The screens are re-created by hand with `mobile/src/design`.
- **Where the app differs on purpose:** the table in `docs/superpowers/plans/2026-12-29-meal-logger-2-client.md`.
