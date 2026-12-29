# Food import: how to apply it

**Status:** the full import is live since 28 December 2026, without the Indian Nutrient Databank and the draft recipes. It was checked afterwards: no old food's name or values changed, and no saved plan. The steps below are for the next import. **The review left out some foods and renamed others, and these scripts don't know that.** Those corrections have to be made again before the list is built another time; the owner has them.

**A small import is applied**, since 25 December 2026: only the foods that the [shared meal templates](meal-template-amounts-runbook.md) use, from `scripts/food-import/template-foods.ts`. It also hid the old foods they replace. A read-only check on 26 December 2026 found all of it in place. The full import can still follow: it skips the foods that are there already, and they keep their short names.

The full import adds about 5,000 foods to the food list and hides the old hand-typed foods that a new one replaces. It deletes nothing and changes no saved plan: a plan keeps its own copy of every food's name and numbers.

Never commit anything from `data/food-import/out/`, and never paste a password or client details into this repository. It is public.

## Before you start

All of these have to be true. If one isn't, stop.

- **The pull request "Food database: USDA and Indian Nutrient Databank import" is merged and live.** It has the credit line that the data needs.
- **You know which way to go with the Indian Nutrient Databank.** Its files carry no licence, so its foods need the authors' yes in writing. Without it, leave them out in step 1.
- **Migration 18 is applied** (confirmed on 23 December 2026).
- **You have an hour or two for the review** in step 1. It is what decides which numbers go into plans.

## 1. Export the old foods and make the files

1. In the Supabase SQL editor, run the two queries in [food-import-exports.sql](food-import-exports.sql), one at a time. They only read. Set the editor's row limit to **No limit** first: a short export would leave foods out, so the scripts refuse one. Save the results as `data/food-import/out/old-foods.csv` and `data/food-import/out/food-usage.csv`. Don't use exports made before the small import: they don't know what it hid.
2. On a computer with this repository and the USDA files in `data/usda/raw/`:

   ```sh
   npx tsx scripts/food-import/build.ts
   npx tsx scripts/food-import/map-old.ts
   ```

   This writes the two sheets to review.

3. Review `out/core-review.csv` (write `ok`, `edit` or `drop` in the `review` column) and `out/old-foods-mapping.csv` (which new food replaces each old one). Keep every row and column. In Excel or Google Sheets, save them as **CSV UTF-8** with commas.
4. Make the SQL:

   ```sh
   npx tsx scripts/food-import/make-sql.ts
   ```

   **Without the yes of the Indian Nutrient Databank's authors**, add `--without-indb`. Its dishes are then left out, and an old food that only one of them would replace stays in the search.

   It prints what it wrote and anything that needs a look. An error names the food to correct. Nothing is written until that is fixed.

   If you build again after the review, run `map-old.ts` again before `make-sql.ts`. It never writes over a sheet that you have started.

## 2. Make a backup

**Do not continue without a backup that you downloaded and opened today.** Follow [step 1 of the migration 18 runbook](2026-12-21-migration-18-runbook.md#1-make-a-backup-first). Supabase's Free plan keeps no backup.

This import touches one table, `food_items`. As an extra, export that table as CSV from the Supabase table editor too.

## 3. Add the new foods

1. Pick a quiet time. In the Supabase SQL editor, check that the role is **postgres**.
2. Open `out/import-001.sql`, copy **the whole file**, paste it into a new query and click **Run** once. Make sure no text is selected.
3. Expected: "Success. No rows returned", or similar.
4. Do the same with `import-002.sql` and the rest, in order.

- **It stops with an error:** that file changed nothing. Send the message, and don't go on.
- **You aren't sure whether a file ran:** run it again. A food that is already there is skipped.
- **The editor says that the query is too large:** make smaller files with `npx tsx scripts/food-import/make-sql.ts --batch 300`, and start again at `import-001.sql`. That is safe for the same reason.

Coaches see the new foods as soon as they reload the page. Until step 4, old and new foods are both in the search.

**Try one real plan before step 4.** Open a client's older plan, written as text, in the builder and look at what **Convert to items** suggests. Close it without saving. If a suggestion is a wrong food, stop and send its name. Nothing is hidden yet, and step 3 can still be undone.

## 4. Hide the old foods

**Keep a copy of `out/unhide-old.sql` somewhere safe first.** It is the way back.

Run `out/hide-old.sql` the same way. Old foods without a new one, such as "5 star", stay. So does every food a coach added.

## 5. Check that it worked

1. Run `out/check.sql`. It only reads. The three lines with an expected number must say **ok**. If one says **DIFFERENT**, stop and send the result.
2. Open the meal plan builder, reload the page, and search these ten. Each has to appear near the top, with its source under the name:

   | Search | Expect |
   |---|---|
   | rice cooked | Rice, cooked |
   | chicken breast | Chicken, breast, boneless, skinless, raw |
   | whole egg | Whole egg (raw), from the small import |
   | paneer | Cheese, paneer |
   | brinjal | Eggplant, raw |
   | yogurt | Yogurt |
   | avial | Avial |
   | kadala curry | Kadala curry |
   | puttu | Puttu |
   | shepherd's pie | Shepherd's pie |

   Names that you changed in the review sheet show your version.
3. Open a client's saved plan that uses an old food. It must show the same numbers as before, and the food is marked "no longer in the search".

## If something goes wrong

**To bring the old foods back**, run `out/unhide-old.sql`. It shows again exactly what `hide-old.sql` hid. This is always safe. If you made the files more than once, the newest one brings back everything the earlier ones hid.

**To take the new foods out as well**, first check that no plan or template uses them. The small import's USDA foods are among them, and the shared templates use those, so it won't say 0 while the templates are as they are now. It only reads:

<!-- run: new-foods-in-plans -->
```sql
select count(*) as in_use
from public.food_items f
where (f.source like 'usda-fdc:%' or f.source like 'indb:%' or f.source like 'dawnage-recipe:%')
  and (exists (select 1 from public.meal_plans p where position(f.id::text in p.items::text) > 0)
    or exists (select 1 from public.meal_templates t where position(f.id::text in t.content) > 0));
```

- **It says 0:** you can delete them.

  <!-- run: delete-new-foods -->
  ```sql
  delete from public.food_items
  where source like 'usda-fdc:%' or source like 'indb:%' or source like 'dawnage-recipe:%';
  ```

- **It says more than 0:** don't delete. Hide them instead, so those plans keep their link to the food:

  <!-- run: hide-new-foods -->
  ```sql
  update public.food_items set hidden = true
  where source like 'usda-fdc:%' or source like 'indb:%' or source like 'dawnage-recipe:%';
  ```

  Then run `out/unhide-old.sql`. The query above also hides the small import's USDA foods, so run `out/template-foods/unhide-old.sql` too: it shows the old foods again that the small import hid. Coaches who have the builder open need to reload the page.

## Changing a food later

The import never updates a food that is already there, so running it again brings in no corrections. An admin changes a food's row directly.
