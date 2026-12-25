# Migration 18 (meal items, food list, weekly reviews): how to apply it

**Status:** applied on 22 December 2026. [Step 5](#5-check-that-it-worked) was run read-only on 23 December 2026 and confirms it.

This is the one place with the steps. Follow them in order: 1 backup, 2 pre-checks, 3 optional dry run, 4 apply, 5 check. Every query is in its own box. Run them **one at a time** in the Supabase SQL editor and compare each result with the one shown.

Never paste a password, a connection string, or a result that contains client details into this repository or a pull request. The repository is public.

## What it changes

- **Meal plans** can store the foods behind each meal. The phone app keeps reading the same text and totals.
- **The food list** gets review fields: verified, diet tag, other names, category, portions, source and hidden. Coaches can add their own private foods. Only admins can change shared foods or mark a food verified.
- **Weekly check-ins** can be marked as reviewed. Clients can't see these marks.
- **Saving a meal plan** becomes one step that either works completely or changes nothing.
- **A spelling fix:** meals saved as "Mid-Morning Snack" become "Mid Morning Snack". The phone app only shows the second spelling, so those snacks were missing on clients' phones.

It removes no existing column and deletes no rows.

## Order with the pull requests

- **Today's dashboard and phone app keep working** after the migration.
- **PR 7** can merge before or after the migration.
- **PR 8 must not merge until the migration is applied and step 5 is all correct.** It needs the new parts of the database, so no version of the dashboard that contains PR 8 may go live before then.
- **Once the redesign has reached `main` and is live, run the rename below once more.** Merging PR 7 is not enough on its own, because it merges into the redesign branch first. Until the new version is live, the dashboard can still save "Mid-Morning Snack". This query changes data, and running it more than once is safe:

<!-- run: rename-again -->
```sql
update public.meal_plans set meal_type = 'Mid Morning Snack' where meal_type = 'Mid-Morning Snack';
```

## 1. Make a backup first

**Do not continue without a backup.** The Supabase organisation is on the Free plan, so the Supabase dashboard has no backup to restore. The nightly "Database backup" workflow on GitHub has shown green ticks since 28 November, but every run skipped the backup because two secrets are missing. As of 22 December 2026, no backup file has ever been stored. **A green tick alone proves nothing.**

**The passphrase matters.** This repository is public, so anyone signed in to GitHub can download the backup file. The passphrase is the only thing protecting your clients' data in it. It must be long and random, never a phrase you made up.

1. **Create the passphrase.** Use your password manager to generate at least 40 random characters. Save it there first: without it, nobody can open the backup.
2. **Find the database address.** In the Supabase dashboard, open the project and click **Connect**. Copy the **Session pooler** address (port 5432) and replace the password placeholder with the database password.
   - If you don't know the password, it can be reset in the project's database settings. Anything else that uses the old password then stops working until you update it.
   - If the password contains symbols such as `@`, `/`, `#` or `%`, they must be URL-encoded in the address.
3. **Add both secrets.** On GitHub, open the repository, then **Settings > Secrets and variables > Actions > New repository secret**. Add:
   - `SUPABASE_DB_URL`: the address from step 2
   - `BACKUP_PASSPHRASE`: the passphrase from step 1
4. **Run it.** Open **Actions > Database backup > Run workflow** and wait for it to finish.
5. **Confirm the file exists.** Open that run. Under **Artifacts** there must be one named `db-backup-…` (followed by a number). If there isn't one, there is no backup: open the run's log, read the warning or error, and stop here.
6. **Download it and keep a copy** somewhere private. GitHub deletes it after 14 days.
7. **Check that it opens.** Unzip the download. In a terminal in that folder, run this with the real file name, and enter the passphrase when asked:

   ```sh
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in FILE.enc | tar tz
   ```

   It must list `roles.sql`, `schema.sql` and `data.sql`. An error means the backup can't be used, so stop. This shows that the file opens; it doesn't test a full restore.

   The command needs a Mac or Linux terminal. On Windows, use Git Bash or WSL.

Two things to know:
- Once the secrets are added, the workflow stores a new encrypted file every night, also downloadable by anyone signed in to GitHub.
- The backup covers the database only, not clients' photos. This migration doesn't touch photos.

## 2. Pre-checks

These only read; they change nothing. In the SQL editor, leave the role as **postgres** and don't impersonate a user.

### 2.1 Is it already applied?

<!-- run: is-applied-before -->
```sql
select to_regprocedure('public.save_meal_plan(uuid,jsonb,jsonb)') is not null as applied;
```

Expected:

```text
applied
false
```

**If it says true:** the migration is already there. Go straight to step 5.

### 2.2 People with a coach who aren't marked as clients

<!-- run: pre-coach-not-client -->
```sql
select count(*) as not_client from public.users where coach_id is not null and role is distinct from 'client';
```

Expected: `0`.

**If it is more than 0:** carry on. It doesn't block the migration. Their coach won't be able to save a meal plan for them with the new builder, but an admin will. Write the number down and mention it afterwards.

### 2.3 Snacks with the old spelling

<!-- run: pre-hyphenated -->
```sql
select count(*) as hyphenated from public.meal_plans where meal_type = 'Mid-Morning Snack';
```

Expected: any number. Carry on; this is how many rows the spelling fix will rename.

### 2.4 Two snacks for the same day

<!-- run: pre-both-spellings -->
```sql
select user_id, day_of_week, calories_target, diet_type, count(*) as snacks
from public.meal_plans
where meal_type in ('Mid-Morning Snack', 'Mid Morning Snack')
group by user_id, day_of_week, calories_target, diet_type
having count(*) > 1;
```

Expected: no rows (only the column names, or "No rows returned"):

```text
user_id | day_of_week | calories_target | diet_type | snacks
```

**If there are rows: stop and ask.** After the rename, the phone app would show only one of the snacks, perhaps not the right one.

### 2.5 Meals with negative numbers

<!-- run: pre-negative-macros -->
```sql
select count(*) as negative_macros from public.meal_plans where least(protein, carbs, fats) < 0;
```

Expected:

```text
negative_macros
0
```

**If it is more than 0:** carry on. It doesn't block the migration, but the new builder will refuse to save those meals until the numbers are corrected. Write the number down and mention it afterwards.

## 3. Optional: a dry run

You can skip this step. The migration has already been tested on a separate local database.

**This connects to the production database.** It adds temporary test users, applies the migration, checks the existing permissions, then undoes all of it. Only do it **after the backup, at a quiet time**, because it briefly takes the same locks as the real run. It needs the database address in a `DATABASE_URL` line in the `.env` file at the top of the repository on your computer. Never commit that file. Use a copy of the repository with the branch `dash/redesign-phase2` checked out (or `dash/redesign` after PR 7 is merged).

```sh
npm install --prefix scripts/db-tests
node scripts/db-tests/permissions.mjs --migration sqlmigrationfiles/2026-12-21_18_meal_items_and_reviews.sql
```

Expected: no line starting with `FAIL`, and a last line where both numbers are the same, ending "permission checks passed; everything rolled back". These checks cover the existing rules, not migration 18's new ones. **If anything fails, stop and send the output.**

Afterwards, run query 2.1 again. It must still say `false`.

## 4. Apply

1. **Stop unless you made a backup today, downloaded it, and saw the three `.sql` files listed in step 1.** If not, go back to step 1.
2. **Pick a quiet time.** The migration briefly locks meal plans, foods, users and weekly check-ins. The app and dashboard may pause for a few seconds.
3. Open `sqlmigrationfiles/2026-12-21_18_meal_items_and_reviews.sql` on the branch `dash/redesign-phase2` (or `dash/redesign` after PR 7 is merged) and copy **the whole file**.
4. In the Supabase SQL editor, open a new query, check that the role is **postgres**, and paste the file. Make sure no text is selected, because the editor may run only the selected part.
5. Click **Run** once and wait.

**The editor may show a warning first.** The exact wording hasn't been checked:

| Warning | Why | What to click |
|---|---|---|
| Destructive operation | The file replaces some access rules, using "drop policy" lines | Confirm and run |
| A new table without row security | The file creates a table and switches its row security on itself | Run as it is. Don't choose an option that changes the SQL |

Expected: "Success. No rows returned", or similar. Then do step 5. For anything else, see "If something goes wrong".

## 5. Check that it worked

These only read. Run them one at a time. **If any result differs, don't merge PR 8, and see "If something goes wrong".**

### 5.1 It is applied

<!-- run: is-applied -->
```sql
select to_regprocedure('public.save_meal_plan(uuid,jsonb,jsonb)') is not null as applied;
```

```text
applied
true
```

### 5.2 The new columns

<!-- run: check-columns -->
```sql
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('meal_plans', 'meal_templates', 'food_items', 'weekly_check_ins', 'users', 'weekly_check_in_reviews')
order by table_name, ordinal_position;
```

This lists every column of six tables. Look for these 13 rows among them; the others were there before. An empty value may show as `NULL`.

```text
table_name | column_name | data_type | is_nullable | column_default
food_items | verified | boolean | NO | false
food_items | diet_tag | text | YES | null
food_items | aliases | ARRAY | NO | '{}'::text[]
food_items | category | text | YES | null
food_items | portions | jsonb | NO | '[]'::jsonb
food_items | coach_id | uuid | YES | null
food_items | source | text | YES | null
food_items | hidden | boolean | NO | false
meal_plans | items | jsonb | YES | null
weekly_check_in_reviews | weekly_check_in_id | uuid | NO | null
weekly_check_in_reviews | client_id | uuid | NO | null
weekly_check_in_reviews | reviewed_by | uuid | NO | auth.uid()
weekly_check_in_reviews | reviewed_at | timestamp with time zone | NO | now()
```

### 5.3 The new access rules

<!-- run: check-new-policies -->
```sql
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public' and tablename in ('food_items', 'weekly_check_in_reviews')
order by tablename, cmd;
```

Exactly these seven rows:

```text
tablename | policyname | cmd
food_items | delete: own (coach), admin | DELETE
food_items | insert: own unverified (coach), admin | INSERT
food_items | read: shared, own, admin | SELECT
food_items | update: own unverified (coach), admin | UPDATE
weekly_check_in_reviews | delete: coach, admin | DELETE
weekly_check_in_reviews | insert: coach, admin, as themselves | INSERT
weekly_check_in_reviews | read: coach, admin | SELECT
```

### 5.4 All access rules on these tables, in full

<!-- run: check-policies -->
```sql
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('meal_plans', 'meal_templates', 'food_items', 'weekly_check_ins', 'users', 'weekly_check_in_reviews')
order by tablename, policyname;
```

Expected: 21 rows. Seven are the rules from 5.3, and the other 14 were there before. No row is named "Signed-in users can read food items". Keep this output in case someone needs to look into a problem.

### 5.5 Row security is on

<!-- run: check-row-security -->
```sql
select relname as table_name, relrowsecurity as row_security_on
from pg_class
where oid in ('public.food_items'::regclass, 'public.weekly_check_in_reviews'::regclass)
order by relname;
```

```text
table_name | row_security_on
food_items | true
weekly_check_in_reviews | true
```

### 5.6 The two new functions

<!-- run: check-functions -->
```sql
select proname as function_name,
       prosecdef as skips_row_security,
       has_function_privilege('authenticated', oid, 'execute') as signed_in_can_run,
       has_function_privilege('anon', oid, 'execute') as signed_out_can_run
from pg_proc
where pronamespace = 'public'::regnamespace and proname in ('save_meal_plan', 'mark_weekly_reviewed')
order by proname;
```

```text
function_name | skips_row_security | signed_in_can_run | signed_out_can_run
mark_weekly_reviewed | false | true | false
save_meal_plan | false | true | false
```

### 5.7 No old spelling left

<!-- run: check-hyphenated -->
```sql
select count(*) as hyphenated_left from public.meal_plans where meal_type = 'Mid-Morning Snack';
```

```text
hyphenated_left
0
```

**If only this one is above 0:** the live dashboard has probably saved the old spelling again. Run the rename from "Order with the pull requests", then this query again.

When everything matches, open one client in today's dashboard and in the phone app, and check that their meal plan still shows. Then change the status line at the top of this file.

## If something goes wrong

### The editor showed a database error

The whole file should work or none of it, so nothing should have changed. Confirm it: query 5.1 must say `false`, and query 5.3 must show only one row, the old rule "Signed-in users can read food items". If they show anything else, send the output. Running the whole file again is safe.
- **"canceling statement due to lock timeout":** the database was busy. Try again at a quieter time.
- **Any other database error:** stop and send the message.

If the message is about the connection or the editor timing out, use the next case instead.

### The browser disconnected, or the editor timed out

You can't tell from the screen whether it was applied. **Don't run it again yet.** Wait a minute, then run query 5.1:
- **true:** it was applied. Do the rest of step 5.
- **false:** it was not applied. The first attempt could still be running, so wait a few minutes and run 5.1 again. If it is still false, go back to step 4.

### It succeeded, but a check in step 5 is wrong

1. **Don't merge or deploy PR 8.**
2. Send the output of the check that differs. Today's dashboard and phone app don't need the new parts, so if they still work there is no rush.
3. If it has to be undone, use the rollback below **first**.
4. Restoring the full backup is the **last resort**. It loses everything clients and coaches saved since the backup, and it needs help to do.

## Rolling back

This removes what migration 18 added. Saved meal plans keep their text and totals, so clients see the same plans. The spelling fix stays. Work done since is first copied into a private area, `rollback_18`: coaches' own foods, food reviews, meal items and check-in reviews.

1. If the dashboard from PR 8 is live, put the previous dashboard version back first.
2. At a quiet time, paste the whole of `sqlmigrationfiles/rollback/2026-12-21_18_meal_items_and_reviews.rollback.sql` into the SQL editor, with the role **postgres** and nothing selected, and run it once.
3. The editor may warn about a **destructive operation**. That is what a rollback is, so confirm. It may also warn about **new tables without row security**, which is more likely here. Those tables are the private copies, and the app can't reach them. Run the SQL as it is.
4. Check that it worked:

<!-- run: rolled-back -->
```sql
select to_regprocedure('public.save_meal_plan(uuid,jsonb,jsonb)') is null as function_gone,
       to_regclass('public.weekly_check_in_reviews') is null as reviews_table_gone,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'food_items') as food_columns,
       (select string_agg(policyname, ', ') from pg_policies where schemaname = 'public' and tablename = 'food_items') as food_rules;
```

```text
function_gone | reviews_table_gone | food_columns | food_rules
true | true | 9 | Signed-in users can read food items
```

5. See how many rows were copied (any numbers are fine):

<!-- run: rolled-back-copy -->
```sql
select 'custom foods' as copied, count(*) as total from rollback_18.custom_foods
union all select 'food reviews', count(*) from rollback_18.food_reviews
union all select 'meal items', count(*) from rollback_18.meal_items
union all select 'check-in reviews', count(*) from rollback_18.weekly_reviews;
```

**To bring that work back later,** apply migration 18 again, then run the RESTORE lines at the top of the rollback file, without the `--` at the start of each line. Keep `rollback_18` until you are sure you don't need it.

## How it was tested

`sh scripts/db-tests/with-local-pg.sh scripts/db-tests/meal-items.mjs` starts a throwaway local Postgres with a copy of the live tables' structure and access rules, but no live data. It applies the migration, tests who can do what, rolls back and restores. It also runs every SQL query in this file and compares the results with the ones shown here. The local version is Postgres 16; the live one is 17.
