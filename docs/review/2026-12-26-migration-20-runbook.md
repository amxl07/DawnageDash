# Migration 20 (a first workout starts the program): how to apply it

**Status:** applied on 26 December 2026. Two checks of [step 5](#5-check) were run read-only that day, the first and the last: the rule is there, it is on, the apps can't call it, and nobody who trained with their coach is without a start date. The steps stay here for the way back.

This is the one place with the steps. Follow them in order. Every query is in its own box: run them **one at a time** in the Supabase SQL editor, with the role **postgres** and no text selected, and compare each result with the one shown.

Never paste a password, a connection string or a result with client details into this repository or a pull request. The repository is public.

## What it changes

Until now only a client's first daily check-in set their start date. From this migration on, their first saved workout does it too, whichever is saved first. It counts for clients with a coach and a package who have no start date yet.

- **The start date** is the workout's own date. An old workout can't start the program earlier than the day before the coach took the client on, and a workout dated ahead can't start it later than tomorrow.
- **One exception:** when an admin claimed the client for a coach before migration 21, the day of the claim wasn't saved. Then an old workout counts from its own date. A coach can correct the date with "Edit package".
- **A start date that is there** is never changed.
- **The migration changes no client by itself.** Those who trained before it get their date in step 3.

**Order with the pull request and the phone app:** the code can be merged before or after the migration. Today's dashboard and phone app keep working, and the dates are set for workouts from today's phone app too. Apply the migration before a new version of the phone app goes out, because its new texts already say that a first workout starts the program.

**Take steps 3 and 4 in one sitting.** Once the migration is on, the next workout of a client without a start date starts them on that day. Someone who has trained for weeks would then get "Day 1" today, and a later run of step 3 wouldn't find them any more.

## 1. Make a backup

Only one column can change, so a copy of that column is enough here. It isn't a backup of the whole database.

1. Set the editor's row limit to **No limit** first. Otherwise the export can be cut short.
2. Run this. It only reads.

   <!-- run: backup -->
   ```sql
   select id, package_start_date, count(*) over () as all_rows
   from public.users
   order by id;
   ```

3. Choose **Export > Download CSV** and keep the file somewhere private. It must have as many lines as `all_rows` says, plus the line with the column names.

## 2. Look first

This only reads. It counts the clients this is about: they have a coach and a package, they have trained with that coach, and they have no start date. Any number is fine.

<!-- run: look -->
```sql
select count(*) as trained_without_a_start_date
from public.users u
where u.role = 'client' and u.coach_id is not null and u.package_duration > 0 and u.package_start_date is null
  and exists (
    select 1 from public.workout_logs l
    where l.user_id = u.id and l.date >= coalesce((
      select (max(h.created_at) at time zone 'UTC')::date - 1 from public.coach_client_history h
      where h.client_id = u.id and h.coach_id = u.coach_id and h.event_type = 'assigned'), l.date));
```

## 3. Fill in those who trained before

[`start-dates.sql`](start-dates.sql) gives them the day of their first workout with their coach. Take it one part at a time.

1. **Part 1** only reads. Write down `clients`.
   - **`clients` is 0:** there is nobody to fill in. Go on with point 4.
   - **`over_with_a_coach` isn't 0:** the package of that many clients would be over at once. Stop and think first, for example because it was extended without a new start date. Their coach can set the right start date with "Edit package" in the dashboard. Then run part 1 again. Don't go on with step 4 before this is settled.
2. **Part 2** sets the dates. It must end with `rows_changed` equal to `clients` of part 1.
3. Run this, the query of step 2, again. Expected: **0**.

   <!-- run: look-again -->
   ```sql
   select count(*) as trained_without_a_start_date
   from public.users u
   where u.role = 'client' and u.coach_id is not null and u.package_duration > 0 and u.package_start_date is null
     and exists (
       select 1 from public.workout_logs l
       where l.user_id = u.id and l.date >= coalesce((
         select (max(h.created_at) at time zone 'UTC')::date - 1 from public.coach_client_history h
         where h.client_id = u.id and h.coach_id = u.coach_id and h.event_type = 'assigned'), l.date));
   ```

4. Run this and write both values down for step 5. It only reads.

   <!-- run: dates-before -->
   ```sql
   select count(*) as with_a_start_date,
          md5(coalesce(string_agg(id::text || ' ' || package_start_date::text, ',' order by id), '')) as fingerprint
   from public.users
   where package_start_date is not null;
   ```

Part 2 also gives a date to people without a coach who have a package. If that package is over, they move to "Completed clients". `start-dates.sql` has its own way back, in part 3.

## 4. Apply

1. Do this right after step 3. Saving a workout may wait for a moment, and the phone app tries again by itself.
2. Open [`sqlmigrationfiles/2026-12-26_20_first_workout_starts_program.sql`](../../sqlmigrationfiles/2026-12-26_20_first_workout_starts_program.sql) and copy **the whole file** into a new query.
3. Click **Run** once. The editor may warn about a **destructive operation**, because the file has a "drop trigger if exists" line. That line only makes a second run harmless, so confirm.
4. Expected: "Success. No rows returned", or similar.

- **It stops with an error:** nothing changed. For "canceling statement due to lock timeout", try again at a quieter time. For any other message, stop and send it.
- **You aren't sure whether it ran:** do the first query of step 5. Running the file a second time is harmless.

## 5. Check

These only read.

**It is there, switched on, and the apps can't call it themselves:**

<!-- run: is-on -->
```sql
select t.tgname as trigger,
       t.tgenabled = 'O' as is_on,
       not (has_function_privilege('authenticated', t.tgfoid, 'execute') or has_function_privilege('anon', t.tgfoid, 'execute')) as closed_to_the_apps
from pg_trigger t
where t.tgrelid = 'public.workout_logs'::regclass and t.tgname = 'workout_logs_start_program';
```

Expected: one row, `workout_logs_start_program`, with **true** and **true**. No row means that the migration isn't applied.

**No start date changed.** Both values must be the same as at the end of step 3:

<!-- run: dates-after -->
```sql
select count(*) as with_a_start_date,
       md5(coalesce(string_agg(id::text || ' ' || package_start_date::text, ',' order by id), '')) as fingerprint
from public.users
where package_start_date is not null;
```

If they differ, a client may have sent a first check-in or workout in the meantime, or a coach may have changed a package. Run the query of step 1 again and compare it with your file. A line that had no date and has one now is normal. If a date changed or disappeared and no coach did that, stop and send the difference, without names or ids.

**Nobody trained in between.** Expected: **0**. If it isn't, run part 2 of `start-dates.sql` once more, now, and then this again.

<!-- run: look-after -->
```sql
select count(*) as trained_without_a_start_date
from public.users u
where u.role = 'client' and u.coach_id is not null and u.package_duration > 0 and u.package_start_date is null
  and exists (
    select 1 from public.workout_logs l
    where l.user_id = u.id and l.date >= coalesce((
      select (max(h.created_at) at time zone 'UTC')::date - 1 from public.coach_client_history h
      where h.client_id = u.id and h.coach_id = u.coach_id and h.event_type = 'assigned'), l.date));
```

## 6. The way back

Paste the whole of [`sqlmigrationfiles/rollback/2026-12-26_20_first_workout_starts_program.rollback.sql`](../../sqlmigrationfiles/rollback/2026-12-26_20_first_workout_starts_program.rollback.sql) into a new query and run it once. The editor may warn about a **destructive operation**. That is what a rollback is, so confirm.

From then on only a first check-in sets a start date again. Dates that were set stay, and are right. The apps keep working. Check it with this:

<!-- run: is-off -->
```sql
select to_regprocedure('public.start_program_on_first_workout()') is null
   and not exists (select 1 from pg_trigger where tgname = 'workout_logs_start_program') as removed;
```

Expected: **true**.
