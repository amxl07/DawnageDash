# Migration 25 (coach profiles): how to apply it

**Status:** applied on 29 December 2026.

This is the one place with the steps. Follow them in order. Every query is in its own box: run them **one at a time** in the Supabase SQL editor, with the role **postgres** and no text selected, and compare each result with the one shown.

Never paste a password, a connection string or a result with a coach's details into this repository or a pull request. The repository is public.

## What it changes

It adds two tables, `coach_profiles` (what a coach says about themselves) and `coach_certificates` (their certificates), and a private bucket for pictures, `coach_media`. With them come the rules for who may read and write what, the alerts for admins, and one function, `check_certificate`, with which an admin marks a certificate as checked.

- **Nothing that is there now changes:** no table, no column and no row.
- **Clients don't notice anything.** The app doesn't read any of it before Part 2.
- **The number 24** belongs to the meal logger. Neither needs the other, so it doesn't matter which comes first.

**Order: apply it before you merge the pull request.** From the merge on, the page Coaches reads the new tables, and "My profile" is in every coach's menu. Without the tables nobody can save a profile. Applied first, today's dashboard doesn't notice anything.

## 1. Backup

Nothing that exists changes, so there is nothing to put back, and the rollback file keeps a copy of what was written since. Don't go by a green backup run on GitHub alone: it is also green when it was skipped because its secrets are missing. Open the run and see that it saved a file.

The backup holds the database only. Pictures are not in it.

## 2. Look first

This only reads.

<!-- run: look -->
```sql
select to_regclass('public.coach_profiles') is not null as already_there,
       to_regclass('public.notifications') is not null
         and to_regprocedure('public.is_admin()') is not null
         and to_regprocedure('public.is_coach()') is not null
         and to_regprocedure('public.guard_users_privileged_columns()') is not null
         and to_regclass('storage.objects') is not null as needs_are_met;
```

Expected: **false** and **true**.

- **`already_there` is true:** it is applied. Go on with step 4.
- **`needs_are_met` is false:** migration 03, 14 or 16 is missing. Stop and send the result.

## 3. Apply

1. Open [`sqlmigrationfiles/2026-12-28_25_coach_profiles.sql`](../../sqlmigrationfiles/2026-12-28_25_coach_profiles.sql) and copy **the whole file** into a new query.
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
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname in ('coach_profiles', 'coach_certificates')
order by c.relname;
```

Expected: two rows, `coach_certificates` and `coach_profiles`, each with **true**.

**Who may do what:**

<!-- run: policies -->
```sql
select tablename as table, cmd as does, policyname as rule
from pg_policies
where (schemaname = 'public' and tablename in ('coach_profiles', 'coach_certificates'))
   or (schemaname = 'storage' and tablename = 'objects' and policyname like 'Coach media%')
order by tablename, cmd;
```

Expected: these ten rows. There is no DELETE for `coach_profiles`: a profile is emptied, not deleted. There is no UPDATE for the files: a picture can't be replaced under the same name.

| table | does | rule |
|---|---|---|
| coach_certificates | DELETE | delete: the coach, admin |
| coach_certificates | INSERT | insert: the coach, admin |
| coach_certificates | SELECT | read: the coach, their clients, admin |
| coach_certificates | UPDATE | update: the coach, admin |
| coach_profiles | INSERT | insert: the coach, admin |
| coach_profiles | SELECT | read: the coach, their clients, admin |
| coach_profiles | UPDATE | update: the coach, admin |
| objects | DELETE | Coach media: delete what no profile shows |
| objects | INSERT | Coach media: upload |
| objects | SELECT | Coach media: read |

**The triggers are on, and the apps can't call their functions themselves:**

<!-- run: triggers -->
```sql
select c.relname as table, t.tgname as trigger, t.tgenabled = 'O' as is_on,
       not (has_function_privilege('authenticated', t.tgfoid, 'execute') or has_function_privilege('anon', t.tgfoid, 'execute')) as closed_to_the_apps
from pg_trigger t join pg_class c on c.oid = t.tgrelid
where c.relnamespace = 'public'::regnamespace and c.relname in ('coach_profiles', 'coach_certificates') and not t.tgisinternal
order by c.relname, t.tgname;
```

Expected: these three rows, each with **true** and **true**.

| table | trigger |
|---|---|
| coach_certificates | coach_certificate_guard |
| coach_certificates | notify_admins_certificate |
| coach_profiles | coach_profile_touch |

**The seal, strangers and the bucket:**

<!-- run: the-rest -->
```sql
select not has_column_privilege('authenticated', 'public.coach_certificates', 'checked_at', 'insert, update')
         and not has_column_privilege('authenticated', 'public.coach_certificates', 'checked_by', 'insert, update')
         and not has_column_privilege('authenticated', 'public.coach_certificates', 'revision', 'insert, update')
         and has_function_privilege('authenticated', 'public.check_certificate(uuid, boolean, integer)', 'execute') as seal_only_by_function,
       not has_function_privilege('anon', 'public.check_certificate(uuid, boolean, integer)', 'execute')
         and not has_function_privilege('anon', 'public.coach_media_in_use(text)', 'execute')
         and not has_table_privilege('anon', 'public.coach_profiles', 'select, insert, update, delete')
         and not has_table_privilege('anon', 'public.coach_certificates', 'select, insert, update, delete') as closed_to_strangers,
       exists (select 1 from storage.buckets where id = 'coach_media' and not public) as bucket_is_private,
       exists (select 1 from storage.buckets where id = 'coach_media' and file_size_limit = 1048576 and allowed_mime_types = array['image/jpeg']) as bucket_limits,
       (select relrowsecurity from pg_class where oid = 'storage.objects'::regclass) as files_have_row_security;
```

Expected: five times **true**.

If every result is as shown, the pull request can be merged. Change the status at the top of this file then. If one differs, stop and send it.

## 5. Later: pictures

**When an admin deletes a coach's account,** the profile and the certificates go with it, but the pictures stay. Open Storage, `coach_media`, find the folder with the coach's id and delete it by hand.

**Pictures that nothing names.** The dashboard deletes a picture when it is replaced or removed. If the connection drops at that moment, the file stays. Nobody but the coach and admins can open it. This lists them, and only reads:

<!-- run: leftovers -->
```sql
select o.name as file, o.created_at as uploaded
from storage.objects o
where o.bucket_id = 'coach_media' and o.created_at < now() - interval '1 day' and not public.coach_media_in_use(o.name)
order by o.created_at;
```

Delete what it lists under Storage, not with SQL. It leaves out the last day, because somebody may be saving right now.

## 6. The way back

1. Roll the dashboard back first, to a version from before this pull request. Otherwise "My profile" stays in the menu and can't save.
2. Paste the whole of [`sqlmigrationfiles/rollback/2026-12-28_25_coach_profiles.rollback.sql`](../../sqlmigrationfiles/rollback/2026-12-28_25_coach_profiles.rollback.sql) into a new query and run it once. The editor may warn about a **destructive operation**. That is what a rollback is, so confirm.
3. Check it with this:

   <!-- run: is-off -->
   ```sql
   select to_regclass('public.coach_profiles') is null and to_regclass('public.coach_certificates') is null
      and to_regprocedure('public.check_certificate(uuid, boolean, integer)') is null and to_regprocedure('public.coach_media_in_use(text)') is null
      and to_regprocedure('public.my_coach_id()') is null and to_regprocedure('public.may_edit_coach(uuid)') is null
      and not exists (select 1 from pg_policies where schemaname = 'storage' and policyname like 'Coach media%') as removed;
   ```

   Expected: **true**.

If anybody had filled in a profile, the profiles and certificates are now in a private schema, `rollback_25`. The top of the rollback file says how to put them back and how to remove that copy. The bucket and its pictures stay, and nobody can open them.
