# Device footprint audit (storage + long-lived memory)

Date: 2026-12-01 (folder dated 2026-12-02 as requested). Branch `design/foundation`, HEAD `6ab70b6`.
Read-only audit. One Jest check run: `src/lib/asyncOutbox.test.ts -t "keeps revisions increasing"` passes. It confirms that delivered revision marks are kept on purpose.

Owner policy: the app is online-first. Offline storage is only a backup so a just-entered check-in or workout is not lost. Device storage and memory must stay minimal.

The persisted TanStack cache has already been removed. Commit `6ab70b6` reverts `7a15121` and `191383f`. Both were only ever on `design/foundation`, never on `main`. `app/_layout.tsx:34` now uses `new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } })`, so `gcTime` is back to the library default.

## Headline

1. **The largest disk use is photo temp files, and the app never deletes them.** Each picked or captured photo is copied at full resolution into `Caches/ImagePicker`. A second, compressed JPEG is written to `Caches/ImageManipulator`. Neither is deleted after upload, on sign-out or on account deletion. That is up to about 10 MB per angle and about 40 MB per 4-angle session, until the OS purges caches.
2. **The revert dropped `queryClient.clear()` on sign-out.** This is a regression. The previous account's queries now stay in memory for up to 5 minutes after sign-out. Keys are per-user, so another account never sees them.
3. **Sign-out clears only the `sb-*-auth-token` keys.** Drafts, per-user preferences, reminder settings and scheduled reminders, outbox items and revision marks all survive. Account deletion is better (`AsyncStorage.clear()` and `cancelAll()`), but it leaves temp photos, the image cache and in-memory queries.
4. **The outboxes are bounded; their `:revisions` sidecars are not.** Queue items are replaced per target and removed on sync. But `workout-outbox:revisions` and `checkin-outbox:revisions` gain one entry for every target ever delivered and are never pruned (about 19 KB per year each). A cap is proposed below.
5. **Memory: five full-history queries have no limit.** The always-mounted tab-bar hook keeps all of `daily_check_ins` resident. If the project uses Supabase's usual 1000-row API cap (not verified), `order('date', asc)` will drop the *newest* rows after about 2.7 years of daily use. That is a correctness bug, not just a footprint issue.
6. **Sentry sends one message event for every outbox delivery attempt** (`src/lib/telemetry.ts:31`). While offline, these fill the 30-envelope native cache and can push out real crash reports.

## 1. Everything stored on the device

Sizes come from an ad-hoc Node script that ran `JSON.stringify` on realistic rows. A workout is 6 exercises × 4 sets, and notes are about 120 characters.

### 1a. AsyncStorage keys (iOS: `Application Support/<bundle>/RCTAsyncLocalStorage_V1`; Android: SQLite `RKStorage`)

| Key | Written in | Holds | Size per user | Cleaned on sync / sign-out / delete | Unbounded? | Risk |
|---|---|---|---|---|---|---|
| `sb-<ref>-auth-token` | supabase-js (`src/lib/supabase.ts:15`) | Session: access JWT, refresh token, user | about 2–4 KB | n/a / yes (`clearCorruptAuthData`) / yes | No | Refresh token is unencrypted. Android Auto Backup copies it (see 1b). |
| `password-recovery-pending` | `src/contexts/AuthContext.tsx:42` | `'1'` flag | 1 B | n/a / yes (SIGNED_OUT) / yes | No | None |
| `checkin-outbox` | `src/features/checkin/checkInOutbox.ts:7` via `src/lib/asyncOutbox.ts:90` | Unsynced or blocked check-ins | about 0.6 KB per queued day; `[]` when empty | **removed on sync** / no / yes | Bounded: one item per user+date, replaced on re-save. Blocked items stay until the user resolves them. | Items from other accounts stay on the device |
| `checkin-outbox:revisions` | `asyncOutbox.ts:116-123` | `{ "<uid>:<date>": rev }` for every target ever delivered | about 51 B per check-in day, so about 19 KB per year | never / no / yes | **Yes** | Low (KB), but it grows forever and is re-parsed on every save |
| `workout-outbox` | `src/lib/outbox.ts:6` | Unsynced or blocked workouts (title + content JSON) | about 3.3 KB per queued workout | **removed on sync** / no / yes | Bounded per user+date+log | Same as check-ins |
| `workout-outbox:revisions` | `asyncOutbox.ts:116-123` | Same, keyed `<uid>:<date>:log:<logId>` | about 92 B per workout, so about 18 KB per year at 4 per week | never / no / yes | **Yes** | Low |
| `check-in-draft:<uid>:<date>` | `src/hooks/useCheckInDraft.ts:107` | Form + step | about 0.5 KB each | cleared on submit; 3-day TTL swept on Home focus (`findLatestCheckInDraft` reads each key and removes expired ones) / no / yes | No | None |
| `workout-draft:<uid>:<date>[:log:<id>]` | `src/hooks/useWorkoutDraft.ts:132` | Exercises + sets | about 2.5 KB each | cleared on save; 24 h TTL enforced **only on an exact-key read**. `findLatestWorkoutDraft` (line 76) skips expired drafts but does not delete them / no / yes | **Orphans pile up** for abandoned workouts | Low–medium |
| `weekly-feedback-draft:<uid>` | `src/hooks/useWeeklyFeedbackDraft.ts:76` | Weekly answers + report snapshot | about 1–3 KB | cleared on submit; no TTL / no / yes | No (one key) | None |
| `profile-save-recovery:<uid>` | `src/features/profile/profileSaveRecovery.ts:64` | Two-phase journal for a profile save; no TTL by design | about 1 KB | removed on completion / no / yes | No | None |
| `rest-timer:<uid>` | `src/components/logger/useRestTimer.ts:113` | Running rest clock | about 80 B | removed when the timer ends / no / yes | No | None |
| `workout-rest-preference:<uid>` | `src/components/logger/RestDock.tsx:35` | Auto-start + seconds | about 40 B | never / no / yes | No | None |
| `assessment-section:<uid>` | `src/components/questionnaire/QuestionnaireWizard.tsx:71` | Last section id | about 20 B | never / no / yes | No | None |
| `plans-last-seen:<uid>` | `src/hooks/usePlanProvenance.ts:53` | ISO timestamp | about 30 B | never / no / yes | No | None |
| `reminder-settings` | `src/lib/reminders.ts:45` | Daily/weekly schedule. **Device-wide, not per user.** | about 150 B | never / **no** / yes | No | The next account inherits it. Reminders keep firing after sign-out. |
| `theme-preference` | `src/theme/ThemeProvider.tsx:84` | `light`/`dark`/`system` | about 6 B | device preference; keep | No | None |
| `dawnage-design-overrides` | `src/design/variant.ts:32` | v1/v2 per screen; dev/preview only (production bundle id never writes it) | 0–200 B | n/a | No | None |
| `dawnage-query-cache-v1`, `dawnage-query-cache-owner` | *removed code* (`6ab70b6`) | Persisted read cache, up to MBs | 0 on `main` builds | **Left behind** on any dev device that ran `7a15121`..`191383f` | n/a | Dev devices only |

**Steady state per signed-in user:** about 5 KB, plus about 37 KB per year of revision marks. Drafts and queued items are transient. Android's 6 MB AsyncStorage cap is now far away. It was a real risk while the persisted query cache existed, because a full outbox write could fail with SQLITE_FULL.

### 1b. Files, caches and OS stores outside AsyncStorage

| Store | Where | Size | Cleaned? | Risk |
|---|---|---|---|---|
| Picker copies (`PhotoCaptureSheet.tsx:171-179`, `quality: 1`) | `Caches/ImagePicker/` (iOS fast-path copies the original HEIC/JPEG, `MediaHandler.swift:130-142`; Android `ImagePickerUtils.kt:25`) | Full resolution, about 2–10 MB each (up to `MAX_SOURCE_BYTES` 10 MB, checked *after* the copy) | **Never.** Not after upload, discard, sign-out or account deletion. OS cache purge only. | **High** (disk) |
| Compressed upload JPEG (`src/lib/photos.ts:39`) | `Caches/ImageManipulator/` (`ImageManipulatorUtils.swift:118`, `FileUtils.kt:10`) | about 0.2–0.4 MB each | **Never** | Medium |
| expo-image disk cache | iOS SDWebImage `Library/Caches/...`; Android Glide `image_manager_disk_cache` in cacheDir | Only coach avatars use it (`CoachBadge.tsx:88`, `CoachStatusCard.tsx:23`, `memory-disk`). `avatar_url` is null for coaches today. Progress photos and previews use `cachePolicy="none"` (`PrivatePhoto.tsx:21`, `PhotoSlot.tsx:101`). | Not on sign-out or deletion | Low |
| RN HTTP cache | Android OkHttp `cacheDir/http-cache`, 10 MB (`OkHttpClientProvider.kt:61-77`); iOS shared `NSURLCache` (default session config, `RCTHTTPRequestHandler.mm:93`) | ≤10 MB, OS-evictable | OS | Low. No action. |
| expo-updates bundles | `.expo-internal` (app support/files) | Running update + 1 older (+ a downloaded, not-yet-launched one). Each is about Hermes bundle + changed assets (`assets/` is 356 KB). `dist/` is empty, so the bundle size was not measured. | Reaper on launch | Low. No config knob. |
| Sentry envelopes + session | iOS `Caches/io.sentry`; Android `cacheDir/sentry` | ≤ `maxCacheItems` (30) envelopes. Small events (no breadcrumbs); roughly ≤ 0.5 MB. | Rotates oldest | Medium (crash reports evicted by diagnostic noise) |
| Widgets App Group (`group.com.dawnage.app*`) | `UserDefaults(suiteName:)` (`expo-widgets/ios/WidgetsStorage.swift:3`) | Serialised layouts + 1-entry timeline: deep link + palettes (`widgets.ios.ts:15-16`). No user data. | Overwritten | None |
| Live Activity | ActivityKit (OS) | Counts only: exercise index/count and sets (`native-surfaces/model.ts:33`). No names or IDs. | Ended on `setAccount(null)` at sign-out (`hooks.tsx:19`) and on reconcile | None |
| Scheduled notifications | iOS UNUserNotificationCenter; Android SharedPreferences `expo.modules.notifications.SharedPreferencesNotificationsStore` | 2 fixed IDs (`reminders.ts:13-14`) | `cancelAll()` on account deletion only. **Not on sign-out.** | Low (privacy/UX) |
| Push token | Memory only (`src/lib/push.ts:8`). Native installation id is about 36 B. | none | Unregistered on sign-out | None |
| SecureStore | **Not installed.** The session lives in AsyncStorage. | none | none | See Android backup row |
| Android Auto Backup | `allowBackup` defaults to `true` (`@expo/config-plugins` 57.0.9 `AllowBackup.js:26`). `app.json` does not set it. | `RKStorage` (session, outbox, drafts) is copied to the user's Google Drive backup | n/a | Medium (privacy). iOS AsyncStorage is excluded from iCloud backup by default (`RNCAsyncStorage.mm:520-527`). |
| HealthKit / Health Connect | Memory only. Single-day window (`healthkit-reader.ts:29`, `healthconnect-reader.ts:30`). Review UI keeps no state (`health-import.tsx:12`). | none | n/a | None |

## 2. Memory held long-term

| Item | Where | Behaviour | Risk |
|---|---|---|---|
| Query `gcTime` | `app/_layout.tsx:34` | Default 5 min (restored by `6ab70b6`). Overrides are stricter only (`gcTime: 0` in `usePrivatePhotoUrl.ts:21` and `useWorkoutSession.ts:97`). | Keep |
| `staleTime` | App default 30 s; `dailyCheckIns` 5 min; `coach` 30 min | Affects refetches, not memory | Keep |
| `['dailyCheckIns', uid]` | `src/hooks/useDashboardData.ts:16-20`: `select('*')`, **no limit**, ascending | Observed by the always-mounted `useCheckInTabStatus` (`AppTabs.tsx`), so it is **never GC'd** while signed in. About 225 KB JSON per year. Home also refetches it on every focus (`useHomeData.ts:66-70`). | Medium. **Correctness:** if the project uses the usual 1000-row API cap, ascending order drops today's row after about 1000 days. |
| `['workoutLogs', uid]` | `src/features/training/workout-history.tsx:212-218`: `id,date,title,content`, no limit | About 3 KB per log, so about 620 KB per year at 200 logs. Released 5 min after leaving the screen. | Medium |
| `['weeklyCheckIns', uid]` | `src/features/weekly/useWeeklyFeedbackHistory.ts:14`: `select('*')`, no limit | About 2 KB per row, so about 105 KB per year. Mounted by Home. | Low–medium |
| `['bodyMeasurements', uid]`, `['weeklyProgressPhotos', uid]` | `useMeasurements.ts:24`, `useProgressPhotos.ts:36` | Weekly cadence, small rows; the baseline needs the oldest row | Low |
| Bounded queries | `previousWorkoutData` `.limit(10)`; Home week workouts `.gte/.lte`; session records by date | Fine | None |
| Lists | `workout-history`, `measurements`, `media`, `weekly-feedback`, `CheckInDateHistorySheet` all use FlatList with `windowSize` 5–7. Plain `.map` loops are bounded (4 angles, local outbox records, fixed fields). | Fine | None |
| Images | expo-image `allowDownscaling` defaults to `true`, so thumbnails decode at view size. `PhotoViewer` mounts one `PrivatePhoto` at a time. `photos.ts:44-45` reads the compressed file twice (blob for its size, then arrayBuffer), which is transient. | Fine | None |
| Sign-out | `queryClient.clear()` was removed with `usePersistedCacheReset` in `6ab70b6` | The previous user's data stays in memory for ≤5 min | Low (privacy), regression |

## 3. Ranked changes

Changes marked **Safe now** are mechanical and need no product input. Changes marked **Decision** need the owner.

1. **Delete photo temp files after use.** *Safe now.* This is the biggest disk saving.
   - In `src/lib/photos.ts` `uploadPhoto`, put `new File(uri).delete()` in a `finally` for the manipulator output. It is recreated on every attempt.
   - In `src/components/media/PhotoCaptureSheet.tsx`, delete the picker copy (`slot.pendingUri`) after a successful upload (around line 252, where `pendingUri: null` is set). Also delete it when a pick replaces it and when the editor is discarded or closed. Keep it while an upload is failing, so the user can retry.
   - Delete only paths under `Paths.cache`.
   - `expo-file-system` 57.0.7 is already installed as a dependency of `expo`. Add it to `package.json` with `npx expo install expo-file-system`. No new native code is needed.
2. **Restore `queryClient.clear()` on sign-out.** *Safe now.* In `src/contexts/AuthContext.tsx`, call `useQueryClient()` (the provider is above `AuthProvider` in `app/_layout.tsx`). Call `queryClient.clear()` on the `SIGNED_OUT` event (line 88) and in `signOut`'s `finally` (line 112). This covers sign-out, token-expiry sign-out and account deletion.
3. **Sentry.**
   - *Safe now:* set `maxCacheItems: 10` in `Sentry.init` (`src/lib/telemetry.ts:12`).
   - *Decision (observability):* make the diagnostic sink (`telemetry.ts:31-33`) report only `outcome: 'blocked' | 'error'`, not `acknowledged`/`queued`. Do this together with the cap, or offline retries will push crash reports out of a smaller cache.
4. **Clear local account data on sign-out.**
   - *Safe now:* remove the per-user preference keys `rest-timer:`, `workout-rest-preference:`, `plans-last-seen:` and `assessment-section:` + uid. Also call `cancelAll()` and remove `reminder-settings`. Put this in one helper in `src/features/account/`, called from `AuthContext.signOut` before `clearCorruptAuthData`. Every per-user key contains the uid, so `getAllKeys().filter(k => k.includes(uid))` finds them all; exclude the draft and journal prefixes until item 4b is decided.
   - *Decision:* drafts (`check-in-draft:`, `workout-draft:`, `weekly-feedback-draft:`), `profile-save-recovery:`, and this user's outbox items plus revision marks are just-entered data. **Recommendation:** flush both outboxes first (`flushCheckInOutbox`, `flushOutbox`). If anything remains, or drafts exist, confirm with "N unsent records on this device will be deleted", then delete. Deleting outbox items needs a small `purge(userId)` method in `src/lib/asyncOutbox.ts`, because the outbox keys are shared, not per user. Until then the current behaviour is safe for data: items wait for the same user to sign in again.
5. **Make account deletion complete.** *Safe now.* In `src/features/account/deleteAccount.ts`, after `AsyncStorage.clear()`, also delete `new Directory(Paths.cache, 'ImagePicker')` and `'ImageManipulator'` and call `Image.clearDiskCache()` from expo-image. The query cache is handled by item 2.
6. **Limit the full-history fetches.** *Decision:* how much history should the phone show? Proposal:
   - `useDailyCheckIns` (`useDashboardData.ts:16-20`) → `.order('date', { ascending: false }).limit(400)` and then reverse, which keeps the ascending contract. Even better, add a recent-window query (`.gte('date', today − 35 d)`) for the tab bar, Home, weekly autofill and the editor. Load the full history only in `CheckInDateHistorySheet` and measurements. Note that measurements' "since first recorded weight" (`measurements.tsx:132-139`) needs the oldest row; fetch it separately with `.order(asc).limit(1)`.
   - Workout history (`workout-history.tsx:212`) → `useInfiniteQuery` with `.range(from, from + 29)`.
   - `useWeeklyFeedbackHistory` → `.limit(12)` for Home and the editor, and select only the columns they read.
   - Leave measurements and photos alone: weekly cadence and small rows.
   - Ask the owner to confirm the project's API "Max rows" setting in the Supabase dashboard. It could not be checked from code.
7. **Sweep expired workout drafts.** *Safe now.* In `src/hooks/useWorkoutDraft.ts:76`, replace `continue` with `{ await AsyncStorage.removeItem(storageKey); continue; }`. This mirrors `readWorkoutDraft:53-55` and `findLatestCheckInDraft`. Expired drafts are already invisible to the user.
8. **Stop Android Auto Backup.** *Safe now; needs a native build, not OTA.* Add `"allowBackup": false` under `android` in `app.json`. For an online-first app, a restore brings back nothing useful (a stale refresh token, queued health data).
9. **Cap the outbox revision marks.** *Safe with a unit test; low urgency.* In `src/lib/asyncOutbox.ts` `recordDeliveredRevision` (line 116), move the delivered id to the end of the object and keep the last 200 entries: `const { [item.id]: _, ...rest } = marks; JSON.stringify(Object.fromEntries(Object.entries({ ...rest, [item.id]: revision }).slice(-200)))`. Receipts and active deliveries live in memory only, so a target pruned after 200 later deliveries cannot collide. Do not change the existing test "keeps revisions increasing after a successful removal" (`asyncOutbox.test.ts:405`). Add one test asserting the 201st delivery drops the oldest mark.
10. **Avatars: `cachePolicy="memory"`.** *Safe now; tiny effect.* Change `CoachBadge.tsx:88` and `CoachStatusCard.tsx:23` so nothing reaches disk. Each launch then re-downloads one small avatar, and the image-cache part of item 5 becomes unnecessary.
11. **Leftover persisted-cache keys.** *Optional; dev devices only.* `AsyncStorage.multiRemove(['dawnage-query-cache-v1', 'dawnage-query-cache-owner'])` once at startup, or simply reinstall the dev build. Those builds never shipped from `main`.

**Leave as is:**
- default `gcTime` (already restored, do not add overrides);
- expo-updates (no cap knob; see 4);
- widgets and Live Activity (bounded, no user data);
- notifications storage (2 fixed IDs);
- health import (memory only);
- list virtualisation (already done);
- RN HTTP cache (OS-managed, ≤10 MB);
- SecureStore (moving the session there is a security choice, not a footprint one: values over 2 KB need chunking).

## 4. Outbox verdict

Keep it. Each queue is **bounded per target**:
- `enqueue` and `save` filter out the same target before appending (`asyncOutbox.ts:294`, `311`).
- Synced items are removed (`asyncOutbox.ts:227`).

It grows only with distinct dates that have not synced, and blocked items are kept until the user resolves them, which is intended. Capping the items would drop just-entered data, so no cap is proposed. Only the `:revisions` sidecar grows without bound; item 9 caps it.

## 5. Library defaults (read from installed `node_modules`, 2026-12-01)

| Library (installed) | Default | Source |
|---|---|---|
| @tanstack/query-core 5.102.8 | `gcTime` 300 000 ms on the client (`isServer ? Infinity : 3e5`); `gcTime` only ever grows (`Math.max`) | `build/modern/removable.js:17` |
| @tanstack/query-core 5.102.8 | `staleTime` 0 | `build/modern/query.js:107` |
| @react-native-async-storage/async-storage 2.2.0 | Android DB cap 6 MB (`AsyncStorage_db_size_in_MB`) | `android/config.gradle:85-95` |
| @react-native-async-storage/async-storage 2.2.0 | iOS: Application Support, excluded from iCloud backup; values > 1024 B stored as separate files | `ios/RNCAsyncStorage.mm:21,138,520-527` |
| expo-image 57.0.5 | `cachePolicy` default `'disk'`; `allowDownscaling` default `true` | `src/Image.types.ts:252,419` |
| expo-image 57.0.5 | iOS SDWebImage ~5.21 `maxDiskSize` 0 (unlimited), configurable via `Image.configureCache` (iOS only); Android Glide 5.0.5 `InternalCacheDiskCacheFactory` (Glide default 250 MB, from the Glide library, not in node_modules) | `Image.types.ts:865-880`, `ExpoImageAppGlideModule.kt:19`, `android/build.gradle:40` |
| expo-image 57.0.5 | `'none'` maps to skip-memory + `DiskCacheStrategy.NONE` (Android) and `SDImageCacheType.none` (iOS) | `ExpoImageViewWrapper.kt:440-445`, `ImageCachePolicy.swift:14` |
| expo-updates 57.0.29 | Production reaper `ReaperSelectionPolicyFilterAware` keeps the launched update + 1 next-newest. Not configurable from app config. Dev client keeps 10. | `SelectionPolicyFactory.swift:16`, `ReaperSelectionPolicyFilterAware.swift`, `ReaperSelectionPolicyDevelopmentClient.kt:8` |
| @sentry/react-native 7.11.0 (cocoa 8.58.0, android 8.31.0) | `maxCacheItems` default 30, passed to both native SDKs | `dist/js/options.d.ts:100-105`, `RNSentryModuleImpl.java:266`, `SentrySDKWrapper.m:38` |
| expo-image-picker 57.0.19 | `quality >= 1` and no editing: iOS copies the original file into `Caches/ImagePicker` | `ios/MediaHandler.swift:128-142` |
| expo-image-manipulator 57.0.19 | Output goes to `cacheDirectory/ImageManipulator` | `ImageManipulatorUtils.swift:114-122`, `FileUtils.kt:10` |
| @supabase/auth-js 2.112.4 | `flowType` `'implicit'` (no code-verifier key); `-user` key only with `userStorage` | `GoTrueClient.js:24,4073-4092` |
| @expo/config-plugins 57.0.9 | Android `allowBackup` defaults to `true` | `build/android/AllowBackup.js:26` |
| react-native 0.86.3 | Android OkHttp disk cache 10 MB at `cacheDir/http-cache` | `OkHttpClientProvider.kt:61-77` |

## 6. Not verified

- The Supabase project's API "Max rows" setting (dashboard only).
- The real OTA bundle size (`dist/` is empty).
- Live device byte counts. All sizes are serialised estimates.

## Owner decisions and what shipped (2026-12-01)

- **History limits: now.**
  - Daily check-ins: the tab bar, Home, the weekly report and the Check In page load the last 35 days (`useRecentCheckIns`). Full history (`useDailyCheckIns`) loads only in the history sheet, the editor and Progress, and is fetched newest first so a server row cap can't drop today.
  - Workout history: 30 at a time as the list scrolls (`useInfiniteQuery`); the total comes from a server count.
  - Weekly check-ins: unchanged. The week number counts every past weekly check-in, and the rows are about 2 KB each.
  - Measured on 2026-12-01: the busiest client has 113 daily check-ins, 67 workouts and 11 weekly check-ins. Every client with check-ins has a `package_start_date`, so Home's programme day never needs the oldest check-in.
- **Unsent entries at sign-out: kept for that account** (current behaviour). Sign-out removes settings, reminders, photo temp files and in-memory data only.
- **Shipped as safe-now:** items 1, 2, 3 (cap and problems-only reporting), 4a, 5 (via the sign-out cleanup, which also runs after account deletion), 7, 8 and 10. Skipped: 9 (revision cap: it guards against replayed saves and grows about 19 KB a year) and 11 (no phone ever ran the cache build).

## Owner decision update (2026-12-01): the gym-ready pack

This replaces "online-first, nothing read-only offline". The app stays online-first with no offline mode, but training and the check-in must never be blocked by poor gym signal, and device space must stay minimal.

This is what was decided on 1 December. The pack holds more since then, and drops other things first: `DESIGN.md`, "Records, Offline and Sync", says what it is now.

**What is added to the phone:** one file, `Caches/dawnage-gym-pack.json` (`src/lib/gym-pack.ts`).
- **Allowlist** (`isPackQuery`): `userProfile` (trimmed to 11 basic fields: no email, phone or questionnaire answers), `coach` (no photo link), `onboardingStep`, `workoutPlanDays` (both plan reads), `mealPlan`, `workoutLogs/pack-days` (ids, dates and plan day numbers for this and last week), `workoutLogs/last-sets` (one set per plan exercise) and `dailyCheckIns/latest` (one row).
- **Never in it:** workout history, check-in history, charts, photos or signed photo links, measurements, weekly reports, drafts and the outbox.
- **Limits:** replaced on each write (at most once a second); hard cap 256 KB, over which it drops the meal plan, then the exercise notes, and records an `offline_pack` diagnostic (and writes nothing if still over); `maxAge` 14 days; a buster tied to the app version; only the signed-in account's queries; deleted on sign-out, account deletion and whenever nobody is signed in.
- **Where it counts:** iOS doesn't count Caches in Documents & Data; Android shows it as Cache. If the OS purges it, one online open rebuilds it.

**Measured size** (`src/lib/gym-pack.test.ts`, 2026-12-01): a heavy fixture, a six-day plan of eight exercises each with long notes and alternatives (stored twice, once per plan read), 40 meal rows, profile, coach, this week's workouts, last sets and the last check-in, is **78.9 KB**, 31% of the cap. A typical client (3–4 day plan, 5 meals) is well under that.

**Other changes in this update:**
- An offline cold start keeps the session stored on the phone (`readStoredSession`) instead of showing sign-in; auto-refresh renews it on reconnect, or signs out if the server refuses it.
- TanStack learns the connection from NetInfo. Queries never pause (they fail fast offline into a calm state), but restored pack data isn't refetched on mount while offline. Saves never pause either; the outbox handles offline.
- A workout started offline is marked `unverifiedDate`; on sync, a same-day row it didn't create returns 409 and the save stays blocked until the client chooses (`persistWorkoutLog(..., { expectNew })`).

