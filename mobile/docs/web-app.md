# Dawnage web app (clients in Chrome and Safari)

Until the App Store app is out, clients use the phone app (this `mobile/` project, v2 design) in a browser. It is the same code, exported for the web: on a phone it looks and behaves like the phone app, and it can be added to the Home Screen. Coaches and admins keep using the dashboard (`client/`). A client who signs in there is sent here.

Plan: `docs/superpowers/plans/2026-12-13-web-app.md`.

## Build and run locally

```bash
cd mobile
npm run web:export                 # DAWNAGE_WEB=1 EXPO_PUBLIC_DESIGN=v2 expo export -p web --clear, then the budget check
node e2e/web/serve.mjs dist-web    # http://127.0.0.1:4173, served like Vercel (app routes fall back to index.html)
```

`DAWNAGE_WEB=1` adds the web-only settings (async routes, no `/_sitemap`, single-page output) in `app.config.ts`. Native builds never set it, so their config and their fingerprint (the OTA runtime version) are unchanged.

Smoke test (fictional Supabase, nothing leaves the machine):

```bash
npm run web:export:smoke                         # builds dist-web-smoke against https://preview.invalid
PW_CHROME_CHANNEL=1 npm run test:web -- --project=chromium   # macOS 12: installed Chrome; WebKit needs macOS 14+ or Linux
```

CI (`.github/workflows/mobile.yml`, job `web-smoke`) runs the same test in Chromium and WebKit on Ubuntu.

## What differs on web, and why

| Area | Web behaviour | Where |
|---|---|---|
| Shell | The v2 logo header and floating tab bar, as on the phone | `src/components/navigation/AppTabs.web.tsx` |
| Gym-ready pack | One localStorage key `dawnage-gym-pack`: same allowlist, 256 KB cap and 14 days; removed on sign-out | `src/lib/gym-pack-store.web.ts` |
| Drafts and outbox | AsyncStorage, which is localStorage on web (unchanged) | |
| Confirmations | In-app dialog. React Native Web's `Alert.alert` does nothing, so it is replaced at start-up | `src/components/WebDialog.web.tsx` |
| Text fields | 16 px text on iOS web, so Safari doesn't zoom on focus. Field sizes are unchanged; zoom is never disabled | `src/design/fieldFont.ts` |
| Health import | Hidden (browsers can't read Apple Health or Health Connect) | `src/features/health/v2/HealthImportV2.web.tsx` |
| Reminders | Settings shows "Reminders come in a later update"; nothing is scheduled | `src/lib/reminders.web.ts` |
| Push, widgets, OTA | None on web; push-token listeners never register | `src/lib/push.web.ts` |
| Haptics | No-op | `src/lib/haptics.web.ts` |
| Export my data | Share sheet (Web Share API) where the browser can share files, otherwise a download | `src/features/account/shareExport.web.ts` |
| Photos | Browser picker or camera. The grid thumbnail is JPEG where the browser can't encode WebP (stored at the same `.thumb.webp` path as `image/jpeg`) | `src/lib/thumbnail-format.web.ts` |
| A photo with a meal | Waits only while the page is open: a browser has no safe place for it. After that a meal with foods, as planned or skipped goes without it, and one with only a photo stays and asks for a new one. With two open pages the photo is only on the page where it was taken, so the other page may send the meal without it. It is made small by drawing it at once in its small size: a canvas for a whole photo of 24 MP may stay empty on an iPhone | `src/features/meals/mealPhotoFiles.web.ts`, `smallPhoto.web.ts` |
| Food list | Kept in Cache Storage under the name `food-list`, which a new version of the service worker leaves alone; read again after 7 days. It holds nothing about a person, so signing out leaves it. A window without Cache Storage has it only while the page is open | `src/features/meals/food-store.web.ts` |
| Email links | Verify-email and reset-password links open the web app and complete there | `src/lib/auth-redirect.ts` |
| Install | iPhone Safari: a dismissible card. Android Chrome: its install prompt. Nothing once installed | `src/features/install/` |
| Offline | Same outbox and offline strip. A service worker keeps the app shell, so the installed app opens with no signal after one online visit | `public/sw.js` |
| Errors | Sentry (browser handlers, same sanitising), loaded only if `EXPO_PUBLIC_SENTRY_DSN` is set | `src/lib/telemetry.web.ts` |

## Hosting on Vercel (a second project)

The dashboard's Vercel project builds the repo root and stays as it is. The web app is a separate project rooted at `mobile/`; its settings are in `mobile/vercel.json` (build, SPA rewrites, cache headers).

1. Vercel → **Add New… → Project** → import the same GitHub repo.
2. **Root Directory:** `mobile`. Keep **Include files outside the root directory** on: the build reads `../shared`.
3. **Framework Preset:** Other. Leave Build, Output and Install as they are (taken from `mobile/vercel.json`).
4. **Environment Variables** (Production and Preview):
   - `EXPO_PUBLIC_SUPABASE_URL`: the same project URL the phone app uses
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`: the same public anon key
   - `EXPO_PUBLIC_PRIVACY_URL`: the privacy page URL
   - `EXPO_PUBLIC_SENTRY_DSN`: optional
5. **Settings → General → Node.js Version:** 22.x.
6. Deploy. Pull requests then get preview URLs. A deploy is skipped when nothing in `mobile/` or `shared/` changed since the last successful one.

### Domain and DNS

1. In the new project: **Settings → Domains → Add** `app.<your-domain>`.
2. At your DNS provider, add the record Vercel shows. Usually this is:
   - Type `CNAME`, name `app`, value `cname.vercel-dns.com` (or the project-specific target Vercel displays), TTL default.
   If the domain's nameservers are already Vercel's, it is added automatically.
3. Wait for Vercel to show the domain as valid (HTTPS is issued automatically).

### Supabase: redirect allow-list

Supabase dashboard → **Authentication → URL Configuration → Redirect URLs**. Add:

- `https://app.<your-domain>/**`
- `https://<web-project-name>-*-<vercel-team-slug>.vercel.app/**` (previews; replace both placeholders with the names Vercel shows in a preview URL)
- `http://localhost:8081/**` (optional: `expo start --web` during development)

Leave **Site URL** as it is (the dashboard). Sign-ups and resets started in the web app send their own `redirect_to`, so their links open the web app. Links from the phone app behave as before.

### Old dashboard: send clients here

In the dashboard's Vercel project, add `VITE_CLIENT_APP_URL` = `https://app.<your-domain>` and redeploy. From then on, a client who signs in to the dashboard sees a full page with a button to the web app (and Sign out). Coaches and admins, including "viewing as" a client, see no change. Without the variable, nothing changes.

## Size and first load

The first load is the JavaScript `index.html` loads before the first screen; `scripts/web-postbuild.mjs` prints it and fails the build over budget.

| First-load JS | Raw | Gzip | Files |
|---|---|---|---|
| Before (main f73122c) | 7.0 MB | 1.44 MB | 1 |
| After W1 | 3.15 MB | 743 KB | 3 at start, 29 in all (one per route) |

Budget: 3.4 MB raw / 800 KB gzip. Most of what's left is the stack every screen needs (react-dom, React Native Web, expo-router, Reanimated, gesture handler). The rest loads per route.

What changed: async routes on web; icons and date functions imported one module each (Metro doesn't tree-shake); Sentry loaded only when a DSN is set; dev galleries out of production; no `expo-notifications` or `expo-file-system` on web; and no Inter on web. v1 text uses the system font on web, as it does on iOS, which saved 1 MB of fonts. The design font (Sora) is preloaded alongside the JS.

**Emulated first load** (`FIRST_LOAD=1 PW_CHROME_CHANNEL=1 npm run test:web -- --project=chromium first-load`; Lighthouse's slow 4G of 1.6 Mbit/s with 150 ms RTT, 4× slower CPU, empty cache, on a 2015 iMac): the sign-in screen is usable after **about 7–8 s**, with 1.0 MB transferred. Before the font change it was 12.3 s and 2.0 MB. Vercel sends Brotli, which is smaller than the test server's gzip, and repeat visits come from the service worker. Confirm on a real mid-range Android over mobile data (device checklist).

## Client install guide

**iPhone (Safari)**
1. Open **app.<your-domain>** in Safari.
2. Tap **Share** (the square with an arrow), then **Add to Home Screen**, then **Add**.
3. Open **Dawnage** from your Home Screen and sign in there. The Home Screen app keeps its own sign-in, separate from Safari.

**Android (Chrome)**
1. Open **app.<your-domain>** in Chrome.
2. Tap **Install** on the Dawnage card (or Chrome's menu ⋮ → **Install app** / **Add to Home screen**).
3. Open **Dawnage** from your home screen. You stay signed in.

You can also just use it in the browser. Check-ins and workouts work the same way.

## Device checklist

Run on a real iPhone (Safari and the Home Screen app) and a mid-range Android (Chrome), on the preview URL.

- [ ] Sign-in fields: tapping them doesn't zoom the page (iPhone). Pinch zoom still works.
- [ ] iPhone Safari shows the Add to Home Screen card; Dismiss hides it for good; the Home Screen app never shows it.
- [ ] Android Chrome shows the Install card; Install opens Chrome's prompt; installed app shows nothing.
- [ ] Home Screen app: the header clears the notch and the tab bar sits above the home indicator; no white bars; dark mode follows Settings → Appearance.
- [ ] Tabs: Home, Check In, Training, Nutrition, You; the check-in dot shows when due.
- [ ] Daily check-in: complete and submit; the receipt appears; it shows in History.
- [ ] Logger: edit a set (sheet), complete a set, rest dock with effort chips, finish and save.
- [ ] Leave a workout part-way: the "Leave this workout?" dialog offers all three choices.
- [ ] Weekly check-in, measurements and photos: add a photo with the camera and from the library; the thumbnail appears in the grid (iPhone and Android).
- [ ] Export my data: the share sheet (or a download) gives a `dawnage-my-data-<date>.json` file.
- [ ] Settings: "Reminders come in a later update", with no switches.
- [ ] Offline: turn on Airplane mode in the Home Screen app, reopen it, open today's workout and check-in, save one; the offline strip shows; turn signal back on, and the save sends.
- [ ] Password reset from the web sign-in: the email link opens the web app's "Set a new password", and the new password works.
- [ ] Sign-up from the web: the verify link opens the web app signed in.
- [ ] Sign out: the confirmation appears, and you return to sign-in.
- [ ] First load on Android over mobile data: sign-in appears within a few seconds.
- [ ] Old dashboard (after `VITE_CLIENT_APP_URL`): a client sees the "new home" page; a coach does not.
