# Migration 23 (the dashboard reports its own problems): how to apply it

**Status:** applied to the live database on 28 December 2026, before pull request 32 was merged. Every check gave the expected result, and nothing that was there before changed.

This is the one place with the steps. Follow them in order. Every query is in its own box: run them **one at a time** in the Supabase SQL editor, with the role **postgres** and no text selected, and compare each result with the one shown.

Never paste a password, a connection string or a result with client details into this repository or a pull request. The repository is public.

## What it changes

It adds a place where the dashboard writes down by itself what went wrong: a page that couldn't be shown, a hidden error, or something the database refused. You read it on the new page "Problems" in the admin menu, and the bell tells every admin once for each new problem.

- **Nothing that is there changes:** no client, no plan, no rule and no other job. So there is nothing to back up.
- **Only coaches and admins can add to it, and only through one function.** Only admins read it.
- **It cleans up after itself:** a problem that hasn't happened for 90 days is deleted at night.

**Order:** apply it **before** you merge the pull request. The other way round nothing breaks: the dashboard works as before, reports nothing, and the page "Problems" says that it isn't switched on yet.

## 1. Look first

This only reads.

<!-- run: before -->
```sql
select to_regclass('public.app_problems') is not null as table_is_there,
       to_regprocedure('public.report_problem(text,text,text,text,text,text)') is not null as function_is_there;
```

Expected: one row, **false** and **false**. If both are **true**, the migration is applied: go to the check at the end of step 2. If only one is **true**, stop and send the result.

## 2. Apply

1. Open [`sqlmigrationfiles/2026-12-27_23_app_problems.sql`](../../sqlmigrationfiles/2026-12-27_23_app_problems.sql) and copy **the whole file** into a new query.
2. Click **Run** once. The editor may warn about a **destructive operation**, because the file first takes away its own two rules in case they are there from an earlier run. Confirm.
3. Expected: one row with a number (the nightly clean-up that was planned), or "Success".
4. Run this. It only reads. Expected: one row, five times **true**.

   <!-- run: after -->
   ```sql
   select to_regclass('public.app_problems') is not null as table_is_there,
          coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.app_problems')), false) as rules_are_on,
          to_regprocedure('public.report_problem(text,text,text,text,text,text)') is not null as function_is_there,
          not coalesce(has_function_privilege('anon', to_regprocedure('public.report_problem(text,text,text,text,text,text)'), 'execute'), true) as only_signed_in,
          exists (select 1 from cron.job where jobname = 'app-problems-housekeeping') as clean_up_is_planned;
   ```

- **It stops with an error:** nothing changed. For "canceling statement due to lock timeout", try again a little later. For any other message, stop and send it.

After the merge, open the dashboard as an admin and click **Problems**. It says "No problems" until something goes wrong. Dashboards that were open the whole time start to report after they are loaded again.

## 3. The way back

Paste the whole of [`sqlmigrationfiles/rollback/2026-12-27_23_app_problems.rollback.sql`](../../sqlmigrationfiles/rollback/2026-12-27_23_app_problems.rollback.sql) into a new query and run it once. The editor warns about a **destructive operation**: it deletes the reports and their alerts in the bell, and nothing else. Check it with this:

<!-- run: back -->
```sql
select to_regclass('public.app_problems') is not null as table_is_there,
       to_regprocedure('public.report_problem(text,text,text,text,text,text)') is not null as function_is_there,
       exists (select 1 from cron.job where jobname = 'app-problems-housekeeping') as clean_up_is_planned;
```

Expected: one row, three times **false**.
