# Status before the UI/UX rework (29 November 2026)

Re-checked live on 29 Nov: Supabase advisors, logs, cron runs, storage, CI, the EAS env and the permission suite.
Nothing blocks the UI/UX rework.

## Done and live (main `0d410b4`)

| Area | State |
|---|---|
| CI | Green since `01c3bde`. Shared code resolves on CI and EAS; `.easignore` uploads all of `shared/` |
| Dangerous tooling | `db:push`/drizzle/Express/neon removed |
| Photo storage | 0.93 GB → 0.28 GB; uploads limited to JPEG/WebP ≤ 2 MiB; replaced photos are deleted |
| Photo backup | Full verified copy on the iMac: `~/dawnage-backups/progress_photos-2026-11-28` |
| Store-build contract | OTA updates (fingerprint runtime, channels), `X-Client-Info` version header, `app_release_policy` update gate, EAS production env |
| Identity | Role mirrored to `app_metadata`; both apps route on it; `delete-account` survives key rotation |
| Authorization | 58 consolidated RLS policies; clients can't edit plans or coaching fields; anon only reads the release policy; coach notes in coach-only `coach_notes` |
| Tests | `scripts/db-tests/permissions.mjs`: 188 checks, all pass. App: 1,418 Jest tests. Dashboard builds |
| Notifications | Coach alerts bell (weekly check-in, silent 3+ days, packages ending); client push "plan updated" (next app build); pg_cron + pg_net, no keys |
| App fixes | Timed-out saves retry; queued saves flush from any screen; weekly duplicate shows "already received" |
| Dashboard fixes | "Done"/"done" counts; weekly `week_start_date`; reconnect refetch; claim button |

## Needs the owner (dashboard and console clicks)

1. **GitHub secrets** `SUPABASE_DB_URL` (session pooler) and `BACKUP_PASSPHRASE`. The nightly backup runs but skips itself until these are set: there is still no database backup.
2. **New Supabase API keys** (publishable and secret) by 31 Dec. Then the rotation: switch the apps, rotate JWT signing, disable the legacy keys.
3. **Sentry project and DSN** (`EXPO_PUBLIC_SENTRY_DSN` in EAS).
4. **Supabase dashboard settings:**
   - Leaked-password protection.
   - Postgres minor upgrade (17.6 → current 17.x, security fixes, short downtime).
   - SMTP.
   - `dawnage://reset-password` redirect.
5. **Staff MFA:** each coach and admin enrols TOTP.
6. **Store paperwork:**
   - App Store privacy labels.
   - Play Data safety.
   - Health Connect declaration.
   - Privacy policy update: push notifications, crash reporting (Sentry), photo retention.

## Dev work still open (none blocks the UI rework)

Fold into the rework:
- **Offline viewing:** persist the TanStack Query cache so plans and history show without signal.
- **Photo screens:**
  - 512 px thumbnails, WebP uploads (SDK 57 `manipulate()`), batched signing with a 1 h TTL and path-keyed caching. This cuts CDN egress.
  - The re-sign interval (L4).
- **"Export my data" in More:** an Edge Function returning JSON plus signed photo links (GDPR portability for UK/EU clients).

Before launch:
- **Workout save idempotency:** device-generated ids plus upsert, so retries can't create duplicate workout days (18 exist).
- **Key rotation:** after the owner creates the keys.
- **First preview builds** (iOS and Android) and the device acceptance checklist.

Owner decisions on old data (all are read safely today):
- 19 duplicate plan days.
- 23 workout plan pointers that fall back to a global template.
- 767 capitalised workout statuses (the code accepts both).
- 107 weekly check-ins without a week date (the apps fall back to `created_at`).
- `dedupe_backup_2026_11_22` (drop when no longer needed).
- Dead tables `progress_photos` and `user_goals`.

Known low-risk items:
- Signed-in users can call the policy helper functions; they reveal only the caller's own role and links.
- `register_push_token` can move a known token between accounts, but tokens are not readable through the API.
