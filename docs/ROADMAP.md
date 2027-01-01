# Dawnage roadmap: everything planned, done and pending (updated 1 January 2027: the migrations, the new keys, the redesign and the store release)

This is the entry point. Every report, plan and status review is linked here with its current state.

## Documents

| Date | Document | What it is |
|---|---|---|
| 2026-11-22 | [Release readiness review](../mobile/docs/review/2026-11-22-release-readiness/README.md) | Security and launch blockers (fixed: migrations 01–08) |
| 2026-11-27 | [Status review](../mobile/docs/review/2026-11-27-status-review/README.md) | Tests, build blockers R1–R3, M/L findings |
| 2026-11-27 | [Backend architecture report](../mobile/docs/research/2026-11-27-backend-architecture/reports/Dawnage%20backend%20architecture%202026.md) | Target architecture and the 10-phase backend plan |
| 2026-11-28 | [Free photo storage report](../mobile/docs/research/2026-11-27-backend-architecture/reports/Free%20photo%20storage%20options.md) | How to stay on the Free plan for storage |
| 2026-11-29 | [Pre-UI-rework status](../mobile/docs/review/2026-11-29-pre-ui-rework/README.md) | What is done and live, what is open |
| 2026-11-30 | [Figma design replication report](../mobile/docs/research/2026-11-27-backend-architecture/reports/Figma%20design%20replication%20plan.md) | Feasibility, folder choice, technology, 15 decisions, 15 prototype bugs |
| 2026-12-01 | [Figma redesign roadmap](superpowers/plans/2026-12-01-figma-redesign-roadmap.md) | The redesign in 8 phases, with decision status |
| 2026-12-01 | [Redesign Phase 0–1 plan](superpowers/plans/2026-12-01-figma-redesign-phase-0-1.md) | Task-by-task plan: tokens (offline cache removed: online-first), Sora, kit, switch, gallery, diff tooling |
| 2026-12-31 | [Release preparation](superpowers/plans/2026-12-31-release-preparation.md) | What has to be right in the code before the first store build |

The research notes behind each report are in `mobile/docs/research/2026-11-27-backend-architecture/research_notes/`, including 270 design screenshots.

## Backend plan status

The phases come from the architecture report.

| Phase | Status |
|---|---|
| 0 Safety net | **Done:** the `db:push`/drizzle stack is removed, CI is green, the backup workflow is built, the welcome-email call is removed, and the dashboard refetches on reconnect. **Owner:** add backup secrets (there is still no database backup) |
| 1 Freeze the app contract | **Done:** OTA updates with a fingerprint runtime version, the `X-Client-Info` version header, the `app_release_policy` gate, the role in `app_metadata`, `delete-account` running with `verify_jwt` off, the EAS production env, and the Sentry config. **Deferred:** the `api_v1` schema (the gate and OTA are the escape hatch) and npm workspaces |
| 2 Governable schema | **Partly done:** a permission suite (`scripts/db-tests/permissions.mjs`, also covering `workout_log_sets`) and a throwaway local-Postgres harness for migration tests (`scripts/db-tests/with-local-pg.sh`). Migration 17 (workout details) is live since 3 December ([runbook](review/2026-12-02-migration-17-runbook.md)). **Open:** Supabase CLI v3 migrations and baseline, generated types, a staging branch, and running the suite in CI (it needs the DB secret) |
| 3 Key rotation | **Owner first:** create the publishable and secret keys. Then the apps switch to them, JWT signing rotates and the legacy keys are disabled. The phone app works with both kinds of public key. **When:** early 2027, when the provider [deprecates the old keys](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys) |
| 4 Authorization | **Done:** migrations 12 and 15. Clients can no longer write plans or coaching fields, anon is locked out, and the policies went from 89 to 58. **Open:** staff MFA (each person enrols) and cleaning up old sessions |
| 5 Integrity | **Partly done:** `week_start_date` is now set on new weekly reports, and the dashboard reads both status spellings. **Open (owner decisions):** 19 duplicate plan days, 23 plan pointers that fall back to a global template, 767 old status spellings, 107 weekly reports without a week date, the `workout_logs` unique `(user_id, date)` constraint (after the 18 duplicate days are resolved), `updated_at` triggers, and `plan_assignments` |
| 6 Events | **Done:** migration 16 (the notifications inbox, the dashboard bell, client push, and pg_cron jobs for dispatch, tickets, coach alerts and housekeeping). **Open:** trimming the realtime publication |
| 7 Media | **Done:** storage cut from 0.93 GB to 0.28 GB, the upload limit (migration 09) and the replaced-photo leak fix. **Done in the redesign (Phase 3):** export-my-data (You → Export my data, a JSON file through the share sheet, photo links for 24 hours). **Open (in the redesign):** thumbnails, WebP, batched signing. Was: export-my-data |
| 8 AI | Not started. Coach-approved drafts only, if wanted |
| 9 Contract | **Open (owner):** drop `dedupe_backup_2026_11_22` and the dead tables `progress_photos` and `user_goals` |

**Migrations applied to production:**
- `sqlmigrationfiles/2026-11-22_01..08` (with rollbacks)
- `sqlmigrationfiles/2026-11-29_09..16` (with rollbacks)
- 17 to 25 (with rollbacks):

| Migration | What it does | Applied |
|---|---|---|
| `2026-12-02_17_workout_details` | Sets, volume and best sets of each workout | 3 December 2026 ([runbook](review/2026-12-02-migration-17-runbook.md)) |
| `2026-12-21_18_meal_items_and_reviews` | Meal plans as foods, the food list, weekly reviews | 22 December 2026 ([runbook](review/2026-12-21-migration-18-runbook.md)) |
| `2026-12-22_19_one_shared_meal_template` | One shared template for each calories and diet | Seen live on 26 December 2026 |
| `2026-12-26_20_first_workout_starts_program` | A first workout starts the program | 26 December 2026 ([runbook](review/2026-12-26-migration-20-runbook.md)) |
| `2026-12-26_21_admin_claims_history` | The day of an admin's claim for a coach is saved | 26 December 2026 ([runbook](review/2026-12-26-migration-21-runbook.md)) |
| `2026-12-27_22_running_plans` | Running plans, logged runs and the coach's replies | 28 December 2026 ([runbook](review/2026-12-27-migration-22-running-plans-runbook.md)) |
| `2026-12-27_23_app_problems` | The dashboard reports its own problems to the admins | 28 December 2026 ([runbook](review/2026-12-27-migration-23-runbook.md)) |
| `2026-12-28_24_meal_logs` | Logged meals, their photos and the coach's replies | 29 December 2026 ([runbook](review/2026-12-28-migration-24-meal-logs-runbook.md)) |
| `2026-12-28_25_coach_profiles` | Coach profiles and their certificates | 29 December 2026 ([runbook](review/2026-12-28-migration-25-runbook.md)) |

## Owner actions (dashboard and console only)

1. GitHub secrets `SUPABASE_DB_URL` (session pooler) and `BACKUP_PASSPHRASE`.
2. Supabase API keys (publishable and secret), in early 2027.
3. A Sentry project and `EXPO_PUBLIC_SENTRY_DSN`.
4. In Supabase:
   - Leaked-password protection.
   - The Postgres minor upgrade (17.6 is several versions behind).
   - SMTP.
   - The `dawnage://reset-password` redirect.
5. Staff MFA enrolment.
6. Store privacy labels, Play Data safety and the Health Connect declaration. Approve the privacy page's new text (see [Store release](#store-release)).
7. ~~Answer the 15 redesign decisions~~. Done 2026-12-01 (see the redesign roadmap).
8. Upgrade to Supabase Pro on launch day with paying clients.

## Redesign (done, apart from deleting the old design)

- See the [Figma redesign roadmap](superpowers/plans/2026-12-01-figma-redesign-roadmap.md). All 15 owner decisions were made on 2026-12-01.
- Every screen of the phone app is built in the new design (v2).
- **Left:** deleting the old design (v1), [Part B of Phase 7](superpowers/plans/2026-12-03-figma-redesign-phase-7-finish.md). It waits until the owner has checked a build on a real phone.

## Store release

What the code needs before the first store build is in the [release preparation plan](superpowers/plans/2026-12-31-release-preparation.md):

1. The late-meal question appears where the client tapped (pull request 42, merged on 31 December 2026).
2. A store build always has the new design.
3. The phone app works with the provider's new kind of public key.
4. The privacy page says what the app does today. The owner approves the text.
5. Expo's packages are up to date within SDK 57.

Then, by the owner: the build itself, the store pages and the tests on real phones. The server functions' own key follows once the new keys are there.
