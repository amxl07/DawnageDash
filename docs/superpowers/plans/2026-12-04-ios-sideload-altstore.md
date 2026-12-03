# iOS Sideload via AltStore (no paid Apple account) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dawnage runs on the owner's iPhone, and on a few clients' iPhones, before the Apple Developer Program membership is approved. A free GitHub-hosted Mac builds an .ipa. A GitHub Release hosts it, and an AltStore source lists it. AltStore Classic or SideStore signs it on the phone with a free Apple ID.

**Architecture:**
- **Sideload variant:** `APP_VARIANT=preview` plus `SIDELOAD=1`.
  - It keeps the preview identity, `com.dawnage.app.preview`.
  - It turns off expo-updates.
  - It leaves out the widget extension.
  - It takes its build number from CI.
- **Build:** `mobile/scripts/build-sideload-ipa.sh` runs only on CI, in these steps:
  1. prebuild;
  2. `pod install`;
  3. an unsigned `xcodebuild archive`;
  4. ad-hoc signing with the generated entitlements;
  5. packaging the `.ipa`.
- **Workflow:** `.github/workflows/ios-sideload.yml` runs on `macos-26`.
  - Every run uploads the `.ipa`.
  - An `ios-v*` tag also publishes a GitHub Release and updates the AltStore source on the `gh-pages` branch.
- **Source:** `scripts/make-altstore-source.py` (Python standard library) reads the `.ipa` and writes `altstore/apps.json`.

**Tech Stack:** Expo SDK 57 (React Native 0.86.3), GitHub Actions `macos-26` (Xcode 26.6), AltStore Classic and SideStore, GitHub Releases, `gh-pages`.

**Spec:** the owner's brief of 2026-12-04, "Free iPhone install of the Dawnage app via AltStore Classic / SideStore".

## Phase 0 findings (verified 2026-12-04)

| # | Claim | Result | Evidence | Impact |
|---|---|---|---|---|
| 1 | This Mac is macOS 12, Intel, with no full Xcode | VERIFIED | `sw_vers` 12.7.6 (21H1320); `hw.model` iMac16,2; `uname -m` x86_64; `xcode-select -p` /Library/Developer/CommandLineTools; `xcodebuild` "requires Xcode"; Node v22.16.0; 8 GB | All native builds happen in CI |
| 2 | The newest Xcode for macOS 12 is 14.2, and it needs 12.5+ | VERIFIED | xcodereleases.com/data.json: 14.2 `requires` 12.5; 14.3 `requires` 13.0 | Can't build locally |
| 3 | AltServer for macOS needs macOS 11+ | VERIFIED | faq.altstore.io/altstore-classic/how-to-install-altstore-macos: "AltServer for macOS (requires macOS 11 or later)" | AltServer runs on this iMac |
| 4 | Expo SDK 57 needs Xcode 26.4+ | VERIFIED | docs.expo.dev/versions/v57.0.0, table row "57.0.0 … 16.4+ \| 26.4+"; package.json has `expo ~57.0.24`, `react-native 0.86.3` | CI needs Xcode ≥ 26.4 |
| 5 | `macos-26` is GA with Xcode ≥ 26.4, and runners are free here | VERIFIED | runner-images README lists macOS 26 Arm64 as `macos-latest`, `macos-26`. The macos-26-arm64 readme (image 20261123) has Xcode 26.6 (default, `/Applications/Xcode_26.6.app`) and 26.4.1 (`/Applications/Xcode_26.4.1.app`). `gh repo view`: PUBLIC. GitHub billing: "Standard GitHub-hosted runners in public repositories" are free | Free cloud builds |
| 6 | EAS iOS device builds need Apple Developer Program credentials | VERIFIED | docs.expo.dev/app-signing/apple-developer-program-roles-and-permissions: an account "is required when using …" to create signing credentials. `withoutCredentials` exists "for custom builds"; no source says it outputs an unsigned `.ipa` (UNVERIFIED, not relied on) | EAS is a dead end without a paid account |
| 7 | Free Apple ID limits: 7-day expiry, 3 apps, 10 App IDs per week, one App ID per extension | VERIFIED | AltStore "Getting Started": apps "expire after 7 days"; "only have 3 sideloaded apps installed". "App IDs": "only register up to 10 App IDs at a time … each App ID expires after one week", and the count "depends on the number of app extensions". SideStore FAQ: "3 apps (including itself)", "only 10 different apps … in a week" | Two Dawnage-type apps at most; leaving out the extension saves an App ID |
| 8 | Free Personal Team capabilities | VERIFIED | Apple's supported-capabilities-ios table ("Apple Developer" column): App Groups yes, HealthKit yes, Background modes yes; Push notifications no, Associated domains no | Apple allows HealthKit, but see 9 |
| 9 | AltStore renames app groups and bundle IDs | VERIFIED (source) | AltStore `FetchProvisioningProfilesOperation.swift`: bundle ID `parentBundleID + "." + team.identifier`; group `groupIdentifier + "." + team.identifier`. `ResignAppOperation.swift` writes `CFBundleIdentifier` = profile ID, `ALTBundleIdentifier` = original, and `ALTAppGroups` = the profile's groups. AltSign `ALTSigner.mm` signs with `profile.entitlements`. AltSign @790b9cc (pinned) maps only App Groups and Inter-App Audio to App ID features. SideStore: same renaming (`parentID = target + "." + team`, groups `+ "." + team`). SideSign `freeFeatures` = appGroups, interAppAudio | Installed app is `com.dawnage.app.preview.<TEAMID>`. Its entitlements are the profile's: application-identifier, team-identifier, get-task-allow, plus app groups if any. **HealthKit and aps-environment are dropped**, so HealthKit can't work in a sideloaded build |
| 10 | Source format rules | VERIFIED | make-a-source: AltStore "requires that sources list all entitlements and privacy permissions for every app … will refuse to install any app whose permissions do not match". application-identifier and team-identifier aren't listed. updating-apps: the first version (index 0) is the newest. AltStore `VerifyAppOperation.swift`: every local permission must appear in the source; get-task-allow is dropped only when false; privacy keys match `NS?…UsageDescription…`; optional `sha256` is checked | Generator reads permissions from the `.ipa` itself |
| 11 | An unsigned archive carries no entitlements | VERIFIED (source) | AltSign `ALTApplication.mm` gets entitlements from `ldid::Entitlements(path)`, which reads `LC_CODE_SIGNATURE`. No signature means none | Ad-hoc sign with the generated `.entitlements` (checked in CI output) |
| 12 | Prebuilt entitlements | VERIFIED (source) | Main app: `com.apple.developer.healthkit` (`@react-native-healthkit/core` plugin; background delivery off because `background: false`) and `aps-environment` (expo-notifications `withNotificationsIOS`). With widgets: `com.apple.security.application-groups` [`group.com.dawnage.app.preview`] on the app and the extension `com.dawnage.app.preview.widgets` | Sideload variant leaves out widgets, so: HealthKit and aps-environment |
| 13 | Push failure is harmless; local reminders still work | VERIFIED | `app/(app)/_layout.tsx:93` `registerPushToken().catch(() => undefined)` is the only caller. `unregisterPushToken` swallows errors and sign-out has a try. `reminders.ts` uses `scheduleNotificationAsync` (local) | No change needed |
| 14 | expo-widgets and app groups | VERIFIED (source) | `WidgetsStorage.swift` and `TimelineProvider.swift` read the Info.plist key `ExpoWidgetsAppGroupIdentifier`, which is fixed at prebuild. AltStore makes the real group `group.….<TEAMID>`, so `containerURL` returns nil and `UserDefaults(suiteName:)` isn't shared. App calls are contained (`adapter.ios.ts` try/catch; controller `.catch`) | **Sideload ships without widgets.** Making them work would need a native patch that reads `ALTAppGroups` first (follow-up) |
| 15 | expo-updates in a build EAS didn't make | VERIFIED / UNVERIFIED | Defaults `enabled: true`, `checkAutomatically: ON_LOAD` (docs: sdk/updates). Outside EAS Build a channel needs `updates.requestHeaders` (eas-update/getting-started). What the server does with no channel isn't documented (UNVERIFIED). The app never imports expo-updates | **Turn updates off** in the sideload variant |
| 16 | Build-time env | VERIFIED | `app.config.ts` checks Supabase only when `EAS_BUILD === 'true'`. The app reads `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_PRIVACY_URL`, `EXPO_PUBLIC_DESIGN`, `EXPO_PUBLIC_SENTRY_DSN` (optional), and `EXPO_PUBLIC_UI_GALLERY` (must be unset) | The sideload variant enforces the Supabase check too, and CI sets `EXPO_PUBLIC_DESIGN=v2` |

**Also found:**
- `workflow_dispatch` "will only trigger a workflow run if the workflow file exists on the default branch" (GitHub docs, events-that-trigger-workflows). So the branch is first tested with a `push` trigger filtered by path.
- The signed-in GitHub account (`dembok01`) has push but not admin rights. Repository secrets and Pages need the owner (`amxl07`).
- No `gh-pages` branch exists yet. Vercel builds every branch, so `vercel.json` must exclude `gh-pages`.
- SDK 57's `expo prebuild` cleans by default (only `--no-clean` is listed), so the script doesn't pass `--clean`.

No blockers: items 4, 5, 7 and 11 hold.

## Rulings

1. **Identity:** sideload builds use `APP_VARIANT=preview` and `SIDELOAD=1`. `SIDELOAD=1` with any other variant throws. The bundle ID stays `com.dawnage.app.preview`, separate from the store ID.
2. **Updates off:** `updates: { enabled: false }`, with no update URL.
3. **No widgets:** the `expo-widgets` plugin is left out. That means no extension, no app group, and one App ID per install.
4. **HealthKit kept in the binary:** AltStore and SideStore drop it, so Apple Health import shows its error and manual entry works. This costs nothing, and the same binary works if a signer later supports HealthKit.
5. **Build number:** `SIDELOAD_BUILD_NUMBER` (a positive integer, CI `run_number`) sets `ios.buildNumber`.
6. **Configuration:**
   - Sideload builds require a real HTTPS Supabase URL and the anon key, like EAS cloud builds.
   - `SIDELOAD_ALLOW_UNCONFIGURED=1` skips this for non-tag CI checks only. Its `.ipa` is named `-unconfigured` and is never released.
7. **Hosting:**
   - The `.ipa` is published in GitHub Releases.
   - The source and icon go in `gh-pages:/altstore/`.
   - The source URL that works without admin is `https://raw.githubusercontent.com/amxl07/DawnageDash/gh-pages/altstore/apps.json`.
   - Once the owner enables Pages from `gh-pages` /, the source is also at `https://amxl07.github.io/DawnageDash/altstore/apps.json`.

## Tasks

### Task 1: Sideload variant (`mobile/app.config.ts`)
- [ ] Tests in `mobile/src/__tests__/app-config.test.ts`:
  - sideload switches updates off and has no URL;
  - sideload has no `expo-widgets` plugin;
  - `SIDELOAD_BUILD_NUMBER` sets `ios.buildNumber`, and a bad value throws;
  - sideload needs the preview variant;
  - sideload enforces the Supabase check, and `SIDELOAD_ALLOW_UNCONFIGURED=1` skips it.
- [ ] Watch them fail, implement, and watch them pass. Non-sideload behaviour is unchanged (existing tests).

### Task 2: Source generator (`scripts/make-altstore-source.py`)
- [ ] Test `scripts/test_make_altstore_source.py` (`unittest`), using a synthetic `.ipa`: a thin arm64 Mach-O with an `LC_CODE_SIGNATURE` SuperBlob that holds an entitlements blob, plus an extension. It checks:
  - entitlements are merged (app + extension) with application-identifier and team-identifier removed;
  - privacy keys come from every Info.plist;
  - `size` and `sha256` are correct;
  - the newest version goes first;
  - a repeated version+build replaces its entry instead of being duplicated;
  - bundle ID and version come from Info.plist.
- [ ] Implement it with the standard library only: `zipfile`, `plistlib`, `struct`, `hashlib`, `json`, `argparse`.

### Task 3: Build script (`mobile/scripts/build-sideload-ipa.sh`)
- [ ] Refuse to run unless `CI=true` and macOS.
- [ ] Check the env.
- [ ] Run `npm ci`, prebuild (`--no-install`), and `pod install`.
- [ ] Archive with `CODE_SIGNING_ALLOWED=NO`.
- [ ] Ad-hoc sign Frameworks, then `.appex`, then the `.app`, with entitlements from `-showBuildSettings`.
- [ ] Package `Dawnage-<version>-<build>[-unconfigured].ipa`.
- [ ] Print the bundle IDs, versions and entitlements.
- [ ] Check `main.jsbundle` is present and contains the Supabase host.
- [ ] On failure, print the `error:` lines from the log.

### Task 4: Workflow (`.github/workflows/ios-sideload.yml`) and `vercel.json`
- [ ] Triggers:
  - `workflow_dispatch`;
  - push of tags `ios-v*`;
  - push of branches when the sideload files change.
- [ ] Build job on `macos-26`:
  - `sudo xcode-select -s /Applications/Xcode_26.6.app`, after checking that path exists;
  - Node 22.16.0 with npm cache on `mobile/package-lock.json`;
  - secrets passed through `env:`;
  - upload the `.ipa`, the logs and the entitlements as artifacts.
- [ ] Release job:
  - runs on a tag only, with `contents: write` on this job only;
  - refuses an unconfigured `.ipa`;
  - runs `gh release create`;
  - updates `gh-pages:/altstore/` (generator, icon, `.nojekyll`) and pushes.
- [ ] Add `"git": {"deploymentEnabled": {"gh-pages": false}}` to `vercel.json`.

### Task 5: Docs
- [ ] `mobile/docs/ios-sideload.md` covers releasing, installing (AltStore and SideStore), refreshing, limits, risks, and the owner's one-time setup.
- [ ] Fix the iOS blocker section in `DawnageMobile/plans/00-MASTER-PLAN.md` and the note in `mobile/README.md`.

### Task 6: Verify
- [ ] Run `npm run typecheck`, `npm run lint`, and scoped Jest.
- [ ] Run shellcheck, actionlint and the Python test.
- [ ] Push the branch, let the path-filtered push run the workflow, and watch it (at most 3 fix attempts).
- [ ] Download the artifact and inspect it on this Mac: `unzip -l`, `plutil -p`, `codesign -d --entitlements :-`, `main.jsbundle`, and the Supabase host (never print the key).
- [ ] Validate the generated `apps.json` locally against the CI `.ipa`.

## Owner actions (need admin on amxl07/DawnageDash)
1. Add the repository secrets `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` and `EXPO_PUBLIC_PRIVACY_URL`.
2. Optionally enable Pages: Settings → Pages → Deploy from branch `gh-pages` / (root).
3. After merging, push a tag to release: `git tag ios-v1.0.0 && git push origin ios-v1.0.0`.
