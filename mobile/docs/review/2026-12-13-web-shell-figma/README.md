# Figma prototype vs the real web routes, now with the header and tab bar

**Date:** 13 December 2026 · **Branch:** `web/phone`
**Follows:** `docs/review/2026-12-03-figma-comparison` (branch `review/figma-comparison`). That review couldn't compare the logo header or the floating tab bar, because on web the real routes used the old v1 tabs (`AppTabs.web.tsx`). On this branch, web renders the v2 shell, so they are compared here.

## Verdict

The logo header and the floating tab bar on the real web routes match the prototype.

- **Header:** 1–2.5% pixel mismatch on every tab root in both themes. The logo, its size and its position are the same.
- **Tab bar:** the dark capsule, the white active disc with the coral icon and label, the four inactive icons and the check-in dot all match. The capsule sits about 4–5 CSS px higher than in the prototype. With no safe-area inset (a browser tab), the shared metric uses a 16 px bottom gap (`tabBarMetrics` in `src/features/shell/v2/DesignTabs.tsx`). That is the same rule the phone app uses on devices without a home indicator, so it is left as is. In the Home Screen app on an iPhone, the gap follows the home indicator inset as on the phone.
- The tab-bar strip scores (5–45%) mostly measure the content scrolling behind the capsule. On Home the prototype has the orange coach card there and the fixtures have the training card. Look at the pairs rather than the numbers.
- Screen content differences are those already listed in the 3 December review (fixture data, Weigh-in vs Progress, and so on). Nothing new.

## Method

1. Web export of this branch (`npm run web:export:smoke`) served like Vercel. Every Supabase request was answered by the fictional fixtures in `e2e/web/fake-supabase.ts`, so nothing reached a real backend.
2. Chrome at 390 × 844 CSS px at 2× (780 × 1688), reduced motion, light and dark, clock fixed to the fixtures' day (`e2e/web/figma-capture.spec.ts`).
3. Paired with the prototype captures (Figma left, ours right) and scored with pixelmatch (threshold 0.1, anti-aliasing ignored) on the header strip (top 104 CSS px), the tab-bar strip (bottom 120 CSS px) and the whole screen (`scripts/design-diff/pair-web.mjs`).

Re-run:

```bash
cd mobile && npm run web:export:smoke
FIGMA_CAPTURE=/tmp/figma-web PW_CHROME_CHANNEL=1 npx playwright test --project=chromium figma-capture
cd .. && node scripts/design-diff/pair-web.mjs /tmp/figma-web /tmp/figma-pairs
```

## Scores

Pixel mismatch; lower is closer. Whole-screen numbers include data differences.

| Screen | Figma frame | Theme | Header | Tab bar | Whole screen |
|---|---|---|---|---|---|
| auth-signin | auth-signin | light | 2.5% | — | 3.2% |
| home | home | light | 1.7% | 43.6% | 22.2% |
| checkin | checkin-history | light | 1.1% | 10.6% | 13.6% |
| training-plan | training-plan | light | 2.1% | 8.7% | 11.0% |
| nutrition | nutrition | light | 1.3% | 9.7% | 9.1% |
| you | you | light | 2.1% | 14.0% | 10.2% |
| auth-signin | auth-signin | dark | 2.5% | — | 3.2% |
| home | home | dark | 1.8% | 45.1% | 21.5% |
| checkin | checkin-history | dark | 1.1% | 7.8% | 10.9% |
| training-plan | training-plan | dark | 2.1% | 7.3% | 7.1% |
| nutrition | nutrition | dark | 1.3% | 7.5% | 4.5% |
| you | you | dark | 2.1% | 5.5% | 4.3% |

The pairs are in `pairs/` (`<screen>-<light|dark>.jpg`, Figma left).

## Still for a device

A browser tab can't show the Home Screen app's status bar, notch padding or home-indicator gap. They are on the device checklist in `docs/web-app.md`.
