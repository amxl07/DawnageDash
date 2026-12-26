# Migration 21 (an admin's claim for a coach is written down): how to apply it

**Status:** applied on 26 December 2026. The checks of steps 2 and 3 were run read-only that day: the new rule is there, and there are no older claims to correct. The steps stay here for the way back.

This is the one place with the steps. Follow them in order. Every query is in its own box: run them **one at a time** in the Supabase SQL editor, with the role **postgres** and no text selected, and compare each result with the one shown.

Never paste a password, a connection string or a result with client details into this repository or a pull request. The repository is public.

## What it changes

An admin can open the dashboard as a coach and claim clients for that coach, or take them off the coach's list. The change itself was saved, but the database refused the note of it: who took whom on, and when. From this migration on, that note is saved too.

- **Payouts, retention and start dates** use these notes. Without the day of the claim, an old workout can start a package too early (migration 20). Without the note that a client left, Payouts goes on counting them for their old coach.
- **Only admins get something new.** Coaches still write only their own notes. Who can read them doesn't change, and nobody can edit or delete them in the apps.
- **No client and no note is changed.** It replaces one rule, so there is nothing to back up. Step 4 puts the old rule back.

**Order:** apply it **before** you merge the pull request. Merged first, an admin who claims a client for a coach reads "Not finished yet" each time, although the client is on the list. Nothing breaks, and coaches don't notice anything. It doesn't matter whether migration 20 comes before or after it.

## 1. Look first

This only reads.

<!-- run: rule-before -->
```sql
select policyname as rule, with_check like '%is_admin()%' as admins_can
from pg_policies
where schemaname = 'public' and tablename = 'coach_client_history' and cmd = 'INSERT';
```

Expected: one row, `insert: as yourself` and **false**. If it already says `insert: as yourself, admin` and **true**, the migration is applied and you are done. For anything else, stop and send the result.

## 2. Apply

1. Open [`sqlmigrationfiles/2026-12-26_21_admin_claims_history.sql`](../../sqlmigrationfiles/2026-12-26_21_admin_claims_history.sql) and copy **the whole file** into a new query.
2. Click **Run** once. The editor may warn about a **destructive operation**, because the file takes the old rule away before it adds the new one. Both happen together or not at all, so confirm.
3. Expected: "Success. No rows returned", or similar.
4. Run this. It only reads. Expected: one row, `insert: as yourself, admin` and **true**.

   <!-- run: rule-after -->
   ```sql
   select policyname as rule, with_check like '%is_admin()%' as admins_can
   from pg_policies
   where schemaname = 'public' and tablename = 'coach_client_history' and cmd = 'INSERT';
   ```

- **It stops with an error:** nothing changed. For "canceling statement due to lock timeout", try again a little later. For any other message, stop and send it.

## 3. Older claims

The migration can't fill in what was refused before, because nobody saved the day. This counts how many clients that is about. It only reads, and shows no names.

<!-- run: older -->
```sql
select count(*) filter (where u.coach_id is not null and (latest.coach_id is null or latest.event_type <> 'assigned' or latest.coach_id <> u.coach_id)) as claim_missing,
       count(*) filter (where u.coach_id is not null and (latest.coach_id is null or latest.event_type <> 'assigned' or latest.coach_id <> u.coach_id)
                          and u.package_start_date is null) as of_those_without_a_start_date,
       count(*) filter (where u.coach_id is null and latest.event_type = 'assigned') as removal_missing
from public.users u
left join lateral (
  select h.coach_id, h.event_type from public.coach_client_history h where h.client_id = u.id order by h.created_at desc limit 1
) latest on true
where u.role = 'client';
```

- **`claim_missing`:** clients who have a coach, but no note says since when. Payouts may leave them out, or count them from their start date.
- **`of_those_without_a_start_date`:** for these an old workout could still start the package too early. Their coach can correct it with "Edit package".
- **`removal_missing`:** clients without a coach whom Payouts still counts for their old coach, until the months of their package are over. Check them before you press "Mark as paid".

If a number isn't 0, nothing is urgent. Send the numbers, without names, to decide whether to correct those rows. That is a separate step.

## 4. The way back

Paste the whole of [`sqlmigrationfiles/rollback/2026-12-26_21_admin_claims_history.rollback.sql`](../../sqlmigrationfiles/rollback/2026-12-26_21_admin_claims_history.rollback.sql) into a new query and run it once. The editor may warn about a **destructive operation**, so confirm. Notes that were saved stay. Check it with this:

<!-- run: rule-back -->
```sql
select policyname as rule, with_check like '%is_admin()%' as admins_can
from pg_policies
where schemaname = 'public' and tablename = 'coach_client_history' and cmd = 'INSERT';
```

Expected: one row, `insert: as yourself` and **false**.
