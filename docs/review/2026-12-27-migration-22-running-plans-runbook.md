# Migration 22 (running plans): how to apply it

**Status:** applied to the live database on 28 December 2026, before pull request 33 was merged. Every check of step 4 gave the expected result, and nothing that was there before changed.

This is the one place with the steps. Follow them in order. Every query is in its own box: run them **one at a time** in the Supabase SQL editor, with the role **postgres** and no text selected, and compare each result with the one shown.

Never paste a password, a connection string or a result with client details into this repository or a pull request. The repository is public.

## What it changes

It adds three tables: `running_plans` (a client's running plan), `run_logs` (each run a client logged) and `run_replies` (the coach's reply to a run). With them come the rules for who may read and write what, the alerts, and one function, `start_running_plan`, with which the dashboard publishes a plan.

- **Nothing that is there now changes:** no table, no column and no row.
- **The phone app** doesn't know about it yet, and goes on as before.
- **From the first plan on,** a client gets the alert "Your coach updated your plan", as for their other plans. They can't open a running plan until Part 2 is out.

**Order: apply it before you merge the pull request.** From the merge on, the coach's Clients page and Today and the admin's pages also read `run_logs`. Without the table they can't load. Applied first, today's dashboard doesn't notice anything.

## 1. Backup

Nothing that exists changes, so there is nothing to put back, and the rollback file keeps a copy of what was written since. Don't go by a green backup run on GitHub alone: it is also green when it was skipped because its secrets are missing. Open the run and see that it saved a file.

## 2. Look first

This only reads.

<!-- run: look -->
```sql
select to_regclass('public.running_plans') is not null as already_there,
       to_regclass('public.notifications') is not null
         and to_regprocedure('public.notify_client_plan_updated()') is not null
         and to_regprocedure('public.start_program_on_first_workout()') is not null
         and exists (select 1 from pg_publication where pubname = 'supabase_realtime') as needs_are_met;
```

Expected: **false** and **true**.

- **`already_there` is true:** it is applied. Go on with step 4.
- **`needs_are_met` is false:** migration 16 or 20 is missing. Stop and send the result.

## 3. Apply

1. Open [`sqlmigrationfiles/2026-12-27_22_running_plans.sql`](../../sqlmigrationfiles/2026-12-27_22_running_plans.sql) and copy **the whole file** into a new query.
2. Click **Run** once. The editor may warn about a **destructive operation**, because the file has "drop policy if exists" lines. They only make a second run harmless, so confirm.
3. Expected: "Success. No rows returned", or similar.

- **It stops with an error:** nothing changed. For "canceling statement due to lock timeout", try again at a quieter time. For any other message, stop and send it.
- **You aren't sure whether it ran:** do step 4. Running the file a second time is harmless.

## 4. Check

These only read.

**The three tables, each with row security on:**

<!-- run: tables -->
```sql
select c.relname as table, c.relrowsecurity as row_security
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname in ('running_plans', 'run_logs', 'run_replies')
order by c.relname;
```

Expected: three rows, `run_logs`, `run_replies` and `running_plans`, each with **true**.

**Who may do what:**

<!-- run: policies -->
```sql
select tablename as table, cmd as does, policyname as rule
from pg_policies
where schemaname = 'public' and tablename in ('running_plans', 'run_logs', 'run_replies')
order by tablename, cmd;
```

Expected: these ten rows. There is no DELETE for `running_plans` and `run_logs`: nobody can delete a plan or a logged run.

| table | does | rule |
|---|---|---|
| run_logs | INSERT | insert: owner, for their own plan |
| run_logs | SELECT | read: owner, coach, admin |
| run_logs | UPDATE | update: owner |
| run_replies | DELETE | delete: coach |
| run_replies | INSERT | insert: coach, as themselves |
| run_replies | SELECT | read: owner, coach, admin |
| run_replies | UPDATE | update: coach, as themselves |
| running_plans | INSERT | insert: coach, admin, as themselves |
| running_plans | SELECT | read: owner, coach, admin |
| running_plans | UPDATE | update: coach, admin |

**The triggers are on, and the apps can't call their functions themselves:**

<!-- run: triggers -->
```sql
select c.relname as table, t.tgname as trigger, t.tgenabled = 'O' as is_on,
       not (has_function_privilege('authenticated', t.tgfoid, 'execute') or has_function_privilege('anon', t.tgfoid, 'execute')) as closed_to_the_apps
from pg_trigger t join pg_class c on c.oid = t.tgrelid
where c.relnamespace = 'public'::regnamespace and c.relname in ('running_plans', 'run_logs', 'run_replies') and not t.tgisinternal
order by c.relname, t.tgname;
```

Expected: these seven rows, each with **true** and **true**.

| table | trigger |
|---|---|
| run_logs | notify_coach_run |
| run_logs | run_logs_start_program |
| run_logs | run_logs_touch |
| run_replies | notify_client_run_reply |
| run_replies | run_replies_touch |
| running_plans | notify_client_plan_updated |
| running_plans | running_plans_guard |

**Realtime, and who is shut out:**

<!-- run: the-rest -->
```sql
select exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'run_logs') as published,
       has_function_privilege('authenticated', 'public.start_running_plan(uuid, date, jsonb, uuid)', 'execute') as signed_in_can_publish,
       not has_function_privilege('anon', 'public.start_running_plan(uuid, date, jsonb, uuid)', 'execute')
         and not has_table_privilege('anon', 'public.running_plans', 'select, insert, update, delete')
         and not has_table_privilege('anon', 'public.run_logs', 'select, insert, update, delete')
         and not has_table_privilege('anon', 'public.run_replies', 'select, insert, update, delete') as closed_to_strangers;
```

Expected: **true**, **true** and **true**.

If every result is as shown, the pull request can be merged. Change the status at the top of this file then. If one differs, stop and send it.

## 5. The way back

1. Roll the dashboard back first, to a version from before this pull request. Otherwise the coach's and the admin's pages can't load.
2. Paste the whole of [`sqlmigrationfiles/rollback/2026-12-27_22_running_plans.rollback.sql`](../../sqlmigrationfiles/rollback/2026-12-27_22_running_plans.rollback.sql) into a new query and run it once. The editor may warn about a **destructive operation**. That is what a rollback is, so confirm.
3. Check it with this:

   <!-- run: is-off -->
   ```sql
   select to_regclass('public.running_plans') is null and to_regclass('public.run_logs') is null and to_regclass('public.run_replies') is null
      and to_regprocedure('public.start_running_plan(uuid, date, jsonb, uuid)') is null and to_regprocedure('public.running_weeks_ok(jsonb)') is null
      and to_regprocedure('public.running_run_ok(jsonb)') is null as removed;
   ```

   Expected: **true**.

If anybody had made a plan, the plans, logged runs and replies are now in a private schema, `rollback_22`. The top of the rollback file says how to put them back and how to remove that copy.
