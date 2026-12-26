# New amounts for the shared meal templates: how to apply them

**Status:** applied on 26 December 2026, with the owner's go-ahead. All 27 templates were converted, and both checks of step 4 are right. Still to do: the look at the dashboard and the phone (step 4, points 3 and 4). The steps stay here for the way back and for a next sheet.

The 27 shared meal templates keep their foods and their meals. Only the amounts change, so that each day really adds up to its calories. The foods also become foods from the food list, so the new builder can work with them.

**Clients see it at once.** A client who follows a shared template and has no plan of their own reads the template itself, so the phone app shows the new amounts the next time it loads. A client with a plan of their own keeps that plan exactly as it is.

Never commit the exports, the sheet or the SQL, and never paste client details into this repository. It is public.

## Before you start

All of these have to be true. If one isn't, stop.

- **The head coach has approved the sheet** (`amounts.csv`), and every day that breaks a rule has an "ok" in the note of its DAY TOTAL.
- **The small food import is applied** (done on 25 December 2026, and its `check.sql` says ok on every line).
- **Migration 18 is applied** (confirmed on 23 December 2026).
- **You have the two files made from that sheet:** `amounts.sql` and `amounts.rollback.sql`. They are made like this, from the same exports as the sheet:

  ```sh
  npx tsx scripts/fit-meal-templates.ts sql data/food-import/out/meal_templates.csv data/food-import/out/food_items.csv data/meal-templates/answers.md data/food-import/out/amounts.csv data/food-import/out/amounts.sql
  ```

## 1. Make a backup

1. In the Supabase table editor, open `meal_templates` and export it as CSV. Open the file and check that it has the 27 shared templates. Keep it somewhere private.
2. Keep a copy of `amounts.rollback.sql` in the same place. It is the way back.

## 2. Write down two numbers

In the Supabase SQL editor, check that the role is **postgres**, and run this. It only reads.

<!-- run: count -->
```sql
select (select count(*) from public.meal_templates where coach_id is null) as shared_templates,
       (select count(*) from public.meal_plans) as client_meals;
```

`shared_templates` must be **27**. If it isn't, stop. Write `client_meals` down for step 4.

## 3. Change the amounts

1. Open `amounts.sql`, copy **the whole file**, paste it into a new query and click **Run** once. Make sure no text is selected.
2. The result lists the 27 templates. Each must say **converted**.

- **It stops with an error:** nothing changed. Send the message, and don't go on.
- **The editor says that the query is too large:** nothing changed. Stop and say so; it can be split into smaller files.
- **You aren't sure whether it ran:** run it again. Then each line says "left alone: already converted", and nothing changes.
- **A line says "left alone: it was changed since the export":** someone edited that template after the export. It still has its text, and the others have their new amounts. That is safe, so carry on with step 4. How it gets its amounts too is under "A template that was left alone".
- **A line says "left alone: changed in the food list since the export":** the same, for the foods it names.

## 4. Check that it worked

1. Run the query of step 2 again. `shared_templates` must still be **27**. `client_meals` is normally the same as before: this SQL never touches it. If a coach published a plan in the meantime, it can be a little different, and that is fine.
2. Run this. It only reads, and works out every day again from the foods in the templates.

   <!-- run: check -->
   ```sql
   with foods as (
     select t.id, meal.key,
            (item->>'quantity')::numeric * (item->>'unit_base_amount')::numeric * (item->'base'->>'calories')::numeric
              / nullif((item->'base'->>'serving_size')::numeric, 0) as kcal
     from public.meal_templates t
     cross join unnest(array['breakfast', 'mid_morning_snack', 'lunch', 'evening_snack', 'dinner']) as meal (key)
     cross join jsonb_array_elements(coalesce(t.content::jsonb -> meal.key -> 'items', '[]'::jsonb)) as item
     where t.coach_id is null
   ), days as (
     select t.diet_type, t.calories_target, count(distinct f.key) as meals_with_foods, coalesce(round(sum(f.kcal)), 0) as kcal
     from public.meal_templates t
     left join foods f on f.id = t.id
     where t.coach_id is null
     group by t.id, t.diet_type, t.calories_target
   )
   select diet_type, calories_target, meals_with_foods, kcal,
          case when meals_with_foods = 5 and abs(kcal - calories_target) <= calories_target * 0.02 then 'ok' else 'LOOK' end as result
   from days
   order by diet_type, calories_target;
   ```

   Expected: 27 lines, each with 5 meals and **ok**. "LOOK" is also right in two cases, and then nothing has to be undone:
   - a template that step 3 left alone. It shows 0 meals and 0 kcal, because it is still text.
   - a day whose calories the head coach changed and marked "ok" in the sheet.

   For any other "LOOK", go to "If something goes wrong".
3. In the dashboard, reload the page and open **Vegetarian 1200**, **Non-Vegetarian 2000** and **Eggetarian 2800**. Their foods and amounts must be those of the sheet.
4. On the phone app, look at the same three with a test client who has no plan of their own. Each of the five meals must show its foods with the new amounts.

## A template that was left alone

It can stay as it is: the phone app still shows its text. To give it its new amounts too, all 27 need a new sheet, because each level is compared with the one below it:

1. Run `amounts.rollback.sql` the same way as in step 3. It puts the old text of the others back.
2. Export `meal_templates` and `food_items` again, and make a new sheet and new SQL from them. Give the new SQL another name than `amounts.sql`.
3. When the head coach has approved the new sheet, start again at step 1 with the new files.

## If something goes wrong

Run `amounts.rollback.sql` the same way. It puts the old text back in every template that nobody has edited since step 3, and each line says **put back**. No client's own plan is touched.

If a line says "left alone: it was changed since the export", someone saved that template after step 3. Its old text is in the backup of step 1.
