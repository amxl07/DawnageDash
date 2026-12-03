# iPhone test builds without a paid Apple account (AltStore / SideStore)

Until the Apple Developer Program membership is approved, Dawnage reaches iPhones this way:

1. A free GitHub-hosted Mac builds an `.ipa`.
2. A GitHub Release hosts it.
3. **AltStore Classic** or **SideStore** installs it, signing it on the phone with the tester's **free Apple ID**.

Once Apple approves the account, switch to EAS internal distribution and TestFlight, and stop using this route.

Plan and evidence: [docs/superpowers/plans/2026-12-04-ios-sideload-altstore.md](../../docs/superpowers/plans/2026-12-04-ios-sideload-altstore.md).

## How it works

- **`.github/workflows/ios-sideload.yml`** runs on `macos-26` with Xcode 26.6 (Expo SDK 57 needs 26.4+). It runs `mobile/scripts/build-sideload-ipa.sh`. That script runs **only in CI**: the 2015 iMac can't run a new enough Xcode.
- **The sideload variant** is `APP_VARIANT=preview` plus `SIDELOAD=1`, read by `app.config.ts`.
  - It keeps the preview app ID, `com.dawnage.app.preview`, separate from the store app.
  - It turns off over-the-air updates.
  - It leaves out the widget extension.
  - Its build number is the workflow run number.
- **Signing:** the archive is unsigned. Each part is then ad-hoc signed with its generated entitlements, because AltStore reads entitlements from the signature.
- **A tag `ios-v*`** also:
  - publishes the `.ipa` as a GitHub Release (pre-release);
  - runs `scripts/make-altstore-source.py` to update the AltStore source on the `gh-pages` branch (`altstore/apps.json` and `altstore/icon.png`).

## One-time setup (repository owner, needs admin on `amxl07/DawnageDash`)

1. **Repository secrets** (Settings → Secrets and variables → Actions):
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`: the public anon key, never the service-role key
   - `EXPO_PUBLIC_PRIVACY_URL`
   - optionally `EXPO_PUBLIC_SENTRY_DSN`

   Without the Supabase secrets, tag releases fail on purpose. Other runs build an `-unconfigured` `.ipa` that opens on "Missing configuration".
2. **Optional:** turn on GitHub Pages (Settings → Pages → Deploy from a branch → `gh-pages`, `/ (root)`). The source works without Pages through the raw URL below.

## Release a new build

From an up-to-date `main`:

```sh
git tag ios-v1.0.0 && git push origin ios-v1.0.0
```

- The tag name is only a label. The app's version comes from `mobile/app.json` (`version`), and its build number from the run.
- AltStore offers an update whenever the newest listed version or build differs from what's installed.
- The build takes about 30–40 minutes. Watch it under Actions → "iOS sideload build".
- **Pipeline check without releasing:** run the workflow from the Actions tab, or push a branch that changes the pipeline files. Download the `ipa` artifact from the run.

**Source URL to add in AltStore or SideStore:**
- Works now: `https://raw.githubusercontent.com/amxl07/DawnageDash/gh-pages/altstore/apps.json`
- Once Pages is on: `https://amxl07.github.io/DawnageDash/altstore/apps.json`

## Install on an iPhone

### AltStore Classic (iMac with AltServer; macOS 11 or later, so this iMac works)

1. Download AltServer from <https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos> and open it. It runs in the menu bar.
2. Connect the iPhone by USB and trust the computer. In the AltServer menu choose **Install AltStore → your iPhone**, then sign in with an Apple ID. A free one is fine. It doesn't have to be the phone's own, but use the same one every time.
3. On the iPhone:
   - **Settings → General → VPN & Device Management**: trust your Apple ID.
   - **Settings → Privacy & Security → Developer Mode**: turn it on (iOS 16+). The phone restarts.
4. In AltStore, **Sources → +** and paste the source URL.
5. Open **Dawnage** and tap **Free** to install.
6. Every few days, with the iPhone and the Mac on the same Wi-Fi and AltServer running, open AltStore → **My Apps → Refresh All**. Background refresh also does this. Apps that aren't refreshed within **7 days** stop opening, but their data stays.

### SideStore (no computer after the first install)

1. Install **LocalDevVPN** from the App Store, open it, and connect. It has to be on whenever SideStore installs or refreshes.
2. On a computer, install **iloader** (see <https://docs.sidestore.io/docs/installation/prerequisites>). Connect the iPhone by USB, sign in with an Apple ID, and choose **Install SideStore (Stable)**.
3. Trust the Apple ID in VPN & Device Management and turn on Developer Mode, as above.
4. In SideStore, add the source URL and install Dawnage. Refresh within 7 days, using Wi-Fi and LocalDevVPN.

## What works in a sideloaded build

| Feature | Status |
| --- | --- |
| Sign-in, check-ins, workouts, nutrition, photos (camera and library), weekly feedback, assessment | Works |
| Local reminders (scheduled on the phone) | Works |
| Apple Health import | **Doesn't work.** AltStore and SideStore only turn on App Groups and Inter-App Audio for free accounts, so HealthKit is removed when they sign the app. The import shows an error; enter values by hand. |
| Remote push notifications | **Don't work.** Free accounts can't have them (Apple's capability table), and the app ignores the failed registration. |
| Home-screen widgets and Live Activities | **Left out.** AltStore renames the shared app group to `group.….<TEAMID>`, which expo-widgets can't follow without a native patch. |
| Over-the-air updates | Off. Publish a new tag instead. |

## Limits (free Apple ID)

- **7-day expiry** unless refreshed.
- **3 sideloaded apps per device**, and AltStore or SideStore takes one of the slots.
- **10 App IDs per Apple ID per week.** Dawnage uses 1 (no extensions), and AltStore uses its own.
- The installed bundle ID becomes `com.dawnage.app.preview.<TEAMID>`, so its data is separate from a later TestFlight or App Store install.
- Each client needs a computer for the first install (AltServer or iloader) and their own Apple ID.

## Risks

- **iOS updates:** Apple can change developer services or device pairing in any iOS update and break AltStore or SideStore until they catch up. Keep the EAS/TestFlight route ready for when the membership is approved.
- **App group renaming** (see the table above) is why widgets are off. Adding them back means patching expo-widgets to read the `ALTAppGroups` Info.plist key that AltStore writes.
- **The `.ipa` is public.** Release assets in a public repository can be downloaded by anyone. It contains only the public anon key and Supabase URL, which every app build carries anyway; data still needs a signed-in account and Row Level Security.

## Troubleshooting

- **"Missing configuration" on launch:** the build was made without the Supabase secrets (an `-unconfigured` `.ipa`). Add the secrets and tag again.
- **AltStore says the permissions don't match the source:** the source wasn't regenerated from this `.ipa`. Re-run the release, which always builds both together.
- **Refresh fails:** AltServer must be running on the same Wi-Fi (AltStore), or LocalDevVPN must be connected (SideStore).
