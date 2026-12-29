# Migration 24 (logged meals): how to apply it

**Status:** applied on 29 December 2026, with both server functions deployed and the nightly cleaning scheduled. Every check of step 4 was as shown.

This is the one place with the steps. Follow them in order. Every query is in its own box: run them **one at a time** in the Supabase SQL editor, with the role **postgres** and no text selected, and compare each result with the one shown.

Never paste a password, a connection string or a result with client details into this repository or a pull request. The repository is public.

## What it changes

It adds two tables, `meal_logs` (what a client ate, meal by meal) and `meal_replies` (the coach's like and words), and a private bucket for photos, `meal_photos`. With them come the rules for who may read and write what, the alerts, and two functions: `recent_meals`, which the dashboard asks who logged a meal lately, and `meal_photos_to_remove`, which only the server can ask.

- **Nothing that is there now changes:** no table, no column and no row.
- **Clients don't notice anything.** The app doesn't log meals before Part 2, and the dashboard doesn't show "Meals logged" before then either.
- **The numbers 22, 23 and 25** are applied already. This one doesn't need 23 or 25.

**Order: apply it before you merge the pull request.** From the merge on, the coach's Clients page and Today and the admin's pages also ask `recent_meals`. Without it they can't load. A client's own page asks `meal_logs`, and can't say how the client stands without it. Applied first, today's dashboard doesn't notice anything.

After it come two **server functions** (step 5) and the **nightly cleaning** (step 6). They can follow a little later, but before Part 2: until then nobody can log a meal, so there are no photos.

## 1. Backup

Nothing that exists changes, so there is nothing to put back, and the rollback file keeps a copy of what was written since. **A green backup run on GitHub may have saved nothing:** it is also green when it was skipped because its secrets are missing. Open the run and see that it saved a file.

The backup holds the database only. Photos are not in it.

## 2. Look first

This only reads.

<!-- run: look -->
```sql
select to_regclass('public.meal_logs') is not null as already_there,
       to_regclass('public.notifications') is not null
         and to_regprocedure('public.is_admin()') is not null
         and to_regprocedure('public.is_coach_of(uuid)') is not null
         and to_regprocedure('public.progress_photo_can_read(text)') is not null
         and to_regclass('storage.objects') is not null
         and to_regclass('cron.job') is not null as needs_are_met;
```

Expected: **false** and **true**.

- **`already_there` is true:** it is applied. Go on with step 4.
- **`needs_are_met` is false:** migration 03, 07 or 16 is missing. Stop and send the result.

## 3. Apply

1. Open [`sqlmigrationfiles/2026-12-28_24_meal_logs.sql`](../../sqlmigrationfiles/2026-12-28_24_meal_logs.sql) and copy **the whole file** into a new query.
2. Click **Run** once. The editor may warn about a **destructive operation**, because the file has "drop policy if exists" lines. They only make a second run harmless, so confirm.
3. Expected: "Success. No rows returned", or similar.

- **It stops with an error:** nothing changed. For "canceling statement due to lock timeout", try again at a quieter time. For any other message, stop and send it.
- **You aren't sure whether it ran:** do step 4. Running the file a second time is harmless.

## 4. Check

These only read.

**The two tables, each with row security on:**

<!-- run: tables -->
```sql
select c.relname as table, c.relrowsecurity as row_security
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname in ('meal_logs', 'meal_replies')
order by c.relname;
```

Expected: two rows, `meal_logs` and `meal_replies`, each with **true**.

**Who may do what:**

<!-- run: policies -->
```sql
select tablename as table, cmd as does, policyname as rule
from pg_policies
where (schemaname = 'public' and tablename in ('meal_logs', 'meal_replies')) or (schemaname = 'storage' and policyname like 'Meal photos%')
order by tablename, cmd;
```

Expected: these eleven rows. There is no UPDATE for the photos (`objects`): nobody can put another picture under a name.

| table | does | rule |
|---|---|---|
| meal_logs | DELETE | delete: owner, without a reply |
| meal_logs | INSERT | insert: owner |
| meal_logs | SELECT | read: owner, coach, admin |
| meal_logs | UPDATE | update: owner |
| meal_replies | DELETE | delete: coach |
| meal_replies | INSERT | insert: coach, as themselves |
| meal_replies | SELECT | read: owner, coach, admin |
| meal_replies | UPDATE | update: coach, as themselves |
| objects | DELETE | Meal photos: owner deletes own files |
| objects | INSERT | Meal photos: owner uploads to own folder |
| objects | SELECT | Meal photos: owner, coach, admin read |

**The triggers are on, and the apps can't call their functions themselves:**

<!-- run: triggers -->
```sql
select c.relname as table, t.tgname as trigger, t.tgenabled = 'O' as is_on,
       not (has_function_privilege('authenticated', t.tgfoid, 'execute') or has_function_privilege('anon', t.tgfoid, 'execute')) as closed_to_the_apps
from pg_trigger t join pg_class c on c.oid = t.tgrelid
where c.relnamespace = 'public'::regnamespace and c.relname in ('meal_logs', 'meal_replies') and not t.tgisinternal
order by c.relname, t.tgname;
```

Expected: these four rows, each with **true** and **true**.

| table | trigger |
|---|---|
| meal_logs | meal_logs_guard |
| meal_logs | notify_coach_meal |
| meal_replies | meal_replies_touch |
| meal_replies | notify_client_meal_reply |

**Who is shut out, and the bucket:**

<!-- run: the-rest -->
```sql
select not has_table_privilege('anon', 'public.meal_logs', 'select, insert, update, delete')
         and not has_table_privilege('anon', 'public.meal_replies', 'select, insert, update, delete')
         and not has_function_privilege('anon', 'public.recent_meals(uuid[], date)', 'execute') as closed_to_strangers,
       has_function_privilege('service_role', 'public.meal_photos_to_remove(integer)', 'execute')
         and has_function_privilege('service_role', 'public.meal_items_ok(jsonb)', 'execute')
         and has_function_privilege('service_role', 'public.meal_planned_ok(jsonb)', 'execute')
         and has_column_privilege('service_role', 'public.meal_logs', 'photo_removed_at', 'update')
         and not has_function_privilege('authenticated', 'public.meal_photos_to_remove(integer)', 'execute')
         and not has_function_privilege('anon', 'public.meal_photos_to_remove(integer)', 'execute') as cleaning_only_by_the_server,
       (select r.rolbypassrls and has_table_privilege(r.oid, 'storage.objects', 'select') from pg_proc p join pg_roles r on r.oid = p.proowner
        where p.oid = 'public.meal_photos_to_remove(integer)'::regprocedure) as cleaning_sees_the_files,
       (select not b.public from storage.buckets b where b.id = 'meal_photos') as bucket_is_private,
       (select b.file_size_limit is not distinct from 1048576 and b.allowed_mime_types is not distinct from array['image/jpeg', 'image/webp'] from storage.buckets b where b.id = 'meal_photos') as bucket_limits,
       (select c.relrowsecurity from pg_class c where c.oid = 'storage.objects'::regclass) as files_have_row_security;
```

Expected: **true** six times.

If every result is as shown, the pull request can be merged. Change the status at the top of this file then. If one differs, stop and send it.

## 5. Deploy the two server functions

**After** step 4, because both use the new bucket. From the main folder of the repository, on the pull request's branch, signed in to the Supabase CLI:

```bash
supabase functions deploy clean-meal-photos --no-verify-jwt --project-ref YOUR-PROJECT
```

```bash
supabase functions deploy delete-account --no-verify-jwt --project-ref YOUR-PROJECT
```

- **`clean-meal-photos`** is new. It deletes the photos that are due, and needs no sign-in: it does nothing but what is due, whoever calls it, and says nothing about it.
- **`delete-account`** is there already. The new version also empties the client's folder in `meal_photos`. It checks who is asking by itself, as before.

Both read their key from their own environment on Supabase. There is no key to enter anywhere.

**Try it once:**

```bash
curl -X POST https://YOUR-PROJECT.supabase.co/functions/v1/clean-meal-photos
```

Expected: `{"ok":true}`. If it says `{"ok":false}`, look at the function's logs in the Supabase dashboard, and don't go on.

## 6. Schedule the cleaning

Every night at 03:45 UTC. Put the project's own address in place of `YOUR-PROJECT` first. Running it again only replaces the old schedule.

<!-- run: schedule -->
```sql
select cron.schedule('clean-meal-photos', '45 3 * * *', $job$
  select net.http_post(url := 'https://YOUR-PROJECT.supabase.co/functions/v1/clean-meal-photos', body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 60000);
$job$);
```

Check it:

<!-- run: is-scheduled -->
```sql
select schedule, command like '%.supabase.co/functions/v1/clean-meal-photos%' and command not like '%YOUR-PROJECT%' as asks_this_project
from cron.job where jobname = 'clean-meal-photos';
```

Expected: one row, `45 3 * * *` and **true**. **False** means that the placeholder is still in it: run the first query again with the project's address.

**Is it still working?** Ask this now and then once Part 2 has been out for two months. It counts photos that should have been deleted at least two nights ago:

<!-- run: last-nights -->
```sql
select count(*)::int as photos_that_should_be_gone
from storage.objects o
where o.bucket_id = 'meal_photos'
  and (select max(l.date) from public.meal_logs l where l.photo = o.name) < (now() at time zone 'UTC')::date - 62;
```

Expected: **0**. More than that means that the cleaning doesn't run, or fails. Look at the function's logs.

## 7. The way back

1. Roll the dashboard back first, to a version from before this pull request. Otherwise the coach's and the admin's pages can't load.
2. Paste the whole of [`sqlmigrationfiles/rollback/2026-12-28_24_meal_logs.rollback.sql`](../../sqlmigrationfiles/rollback/2026-12-28_24_meal_logs.rollback.sql) into a new query and run it once. The editor may warn about a **destructive operation**. That is what a rollback is, so confirm. It also stops the nightly cleaning.
3. Check it with this:

   <!-- run: is-off -->
   ```sql
   select to_regclass('public.meal_logs') is null and to_regclass('public.meal_replies') is null
      and to_regprocedure('public.recent_meals(uuid[], date)') is null and to_regprocedure('public.meal_photos_to_remove(integer)') is null
      and to_regprocedure('public.meal_items_ok(jsonb)') is null and to_regprocedure('public.meal_planned_ok(jsonb)') is null
      and not exists (select 1 from pg_policies where schemaname = 'storage' and policyname like 'Meal photos%')
      and not exists (select 1 from cron.job where jobname = 'clean-meal-photos') as removed;
   ```

   Expected: **true**.
4. The two server functions can stay. `clean-meal-photos` can be deleted under Edge Functions in the Supabase dashboard. `delete-account` works without the tables, as long as the bucket is there.

**The photos stay in the bucket, and nothing deletes them after 60 days any more.** Nobody can open them. If migration 24 isn't applied again soon, empty the bucket `meal_photos` under Storage in the Supabase dashboard.

If anybody had logged a meal, the meals and replies are now in a private schema, `rollback_24`. The top of the rollback file says how to put them back and how to remove that copy.
