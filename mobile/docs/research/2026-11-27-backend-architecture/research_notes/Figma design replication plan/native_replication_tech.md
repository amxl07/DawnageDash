# Replicating the Figma Make web prototype pixel-for-pixel as a native Expo SDK 57 / RN 0.86 app (research as of 2026-11-30)

Scope note: the prototype is `/Users/manojthomas/Documents/DAWNAGE/DawnageAPP` (its package.json is named `"figma-make-app"`, so it is Figma Make output). It uses React 19, Vite 8 and Tailwind v4, with `src/index.css` (321 lines of long one-line rules) and `src/App.tsx` (864 lines). The native target is `/Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile`.

Versions I verified on disk with `node_modules/*/package.json` on 2026-11-30:
- expo 57.0.24
- react-native 0.86.3
- react 19.2.3
- react-native-reanimated 4.5.1 with react-native-worklets 0.10.1
- react-native-gesture-handler 2.32.0
- expo-router 57.0.22
- @gorhom/bottom-sheet 5.2.14
- react-native-safe-area-context 5.7.0
- react-native-svg 15.15.4
- react-native-web 0.21.2
- expo-linear-gradient 57.0.2 (already installed)
- @expo/dom-webview 57.0.1 (transitive)
- react-native-webview 13.16.1
- react-native-nitro-modules 0.37.1
- lucide-react-native ^1.34.0
- @expo-google-fonts/inter ^0.4.2
- expo-glass-effect, expo-symbols and @expo/ui are also installed.
- Not installed: NativeWind, Uniwind, Tamagui, Unistyles, expo-blur, Skia and @expo-google-fonts/sora.

Ecosystem state on npm, checked 2026-11-30:
- expo `latest` is **58.1.0**. SDK 57.0.0 was published 2026-06-30, and the `sdk-57` tag is at 57.0.34, so the project is 10 patches behind.
- react-native `latest` is **0.88.1**. 0.86.0 shipped 2026-06-09, 0.87.0 on 2026-08-11 and 0.88.0 on 2026-10-15.
- react-native-reanimated `latest` is **4.8.0**.

Source: `npm view <pkg> dist-tags/time`, run locally on 2026-11-30.

## 1. Per-feature native equivalents and fidelity (box-shadow, grid, absolute, animation, gradient, filter, outline, :active, pseudo-elements, letter-spacing, safe area, dvh, Sora/tabular-nums, SVG icons, themes, sheets)

### Takeaway
On RN 0.86 with the New Architecture, most of the design maps to native style props with **exact or near-exact** fidelity:
- Multi-layer and **inset** `boxShadow` strings can be pasted almost verbatim from CSS.
- Transforms, `inset`, `gap`, `display:'contents'`, `outline*`, percentage translate and `fontVariant` all exist.

The real losses are narrow:
- **Inset shadows on Android 7–9.** They need API 29. RN's minSdk is 24.
- **`filter` on iOS.** Only `brightness` and `opacity` are documented, so `saturate()` and `blur()` cannot be reproduced.
- **CSS grid.** It does not exist. It needs a structural rewrite to flex rows, which is exact once rewritten.
- **Font rasterisation.** Text, kerning and anti-aliasing come from CoreText/Minikin, not Chrome/WebKit.

### Cited Findings

**What the prototype actually uses** (grep of `DawnageAPP/src/index.css` and `App.tsx` on 2026-11-30, run locally)
- **Grid.** `grid-template-columns` values:
  - `1fr 1fr` ×10
  - `repeat(3,1fr)` ×5
  - `44px 1fr 44px` ×4
  - `repeat(7,1fr)` ×3
  - `repeat(5,1fr)` ×2
  - `repeat(4,1fr)` ×2
  - `76px 1fr` ×2
  - `1fr auto 18px` ×2
  - one each of `repeat(10,1fr)`, `auto repeat(4,1fr)`, `72px 1fr` and `64px 1fr 64px`
  - Placement: `grid-column:1/-1` ×2, `grid-column:1|2` ×4, `grid-row:1/3` ×1.
  - There is no `grid-template-areas`, `minmax()` or `auto-fill`.
- **Keyframes.**
  - Names: `sheet-up`, `question-in`, `complete-pop`, `rest-pulse` and `skeleton-shine`.
  - Animation uses: `sheet-up .24s ease both` ×8, `question-in .28s ease both` ×2, `complete-pop .45s ease both`, and `rest-pulse 1.2s ease infinite` and `skeleton-shine 1.3s ease infinite` (one each).
- **Transitions.**
  - `all .2s` ×4
  - `width .25s` ×3
  - `transform .2s` ×3
  - `transform .15s` ×2
  - one each of `width .3s ease`, `transform .22s ease` and `transform .16s, background .16s, color .16s`
- **Filters.** Exactly two: `filter:saturate(.75) brightness(.9)` and `filter:blur(4px)`. The blur is on a `:after` fade strip.
- **Gradients.** Four:
  - `linear-gradient(var(--canvas),transparent)` (fade)
  - `linear-gradient(transparent,rgba(0,0,0,.78))` (scrim)
  - `linear-gradient(90deg,var(--brand) 74%,rgba(255,255,255,.3) 74%)` (hard-stop bar)
  - a skeleton shine using `color-mix()`
- **color-mix().** `color-mix(in srgb, …)` appears 13 times. RN has no equivalent, so these values must be precomputed into tokens.
- **Outline.** `outline:0` ×7. These only suppress browser focus rings and have no native equivalent to port. There is also one `outline:2px solid var(--brand)` plus `outline-offset:-2px`.
- **Pseudo-elements.** At least 6 `:before`/`:after` rules, not the 1+1 in the brief:
  - concentric `.rings:before/:after`
  - a `content:"↔"` handle
  - the blurred fade strip
  - the skeleton shine
  - a 54px circle
- **Letter-spacing.** Ranges from `-1.2px` to `+.8px`.
- **Transforms.**
  - `scale(.98)` for `:active`
  - `rotate(90|180deg)`
  - `translateX(px|100%)`, `translateY`
  - `translate(-50%,-50%)`
  - `text-transform:uppercase` ×4 (this is a text property, not a transform)
- **Safe area.** `env(safe-area-inset-bottom)` ×14 and `env(safe-area-inset-top)` ×8.
- **Viewport.** `100dvh` ×1.
- **Font.** Sora is loaded from Google Fonts at weights 400/500/600/700. `:root{font-variant-numeric:tabular-nums}` is set globally. Weight counts: 500 ×43, 600 ×39, 700 ×10, 400 ×10.
- **Theming.** `.dark` ×8, `prefers-color-scheme` ×1 and `prefers-reduced-motion` ×1.
- **Icons.** `Icon` is a 24×24 viewBox `<svg>` with `stroke="currentColor" strokeWidth=2` and round caps/joins (Lucide/Feather convention).
- Source: [local grep, DawnageAPP/src/index.css](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/index.css)

**box-shadow (×126, 96 inset)**
- **Docs (RN 0.88, last updated 2026-10-27).** "`boxShadow` is only available on the New Architecture. Outset shadows are only supported on Android 9+. Inset shadows are only supported on Android 10+." The docs add that shadows "can be composed together so that a single `boxShadow` can be comprised of multiple different shadows". The type is "array of BoxShadowValue objects | string". — [RN docs: View Style Props (0.88, updated 2026-10-27)](https://reactnative.dev/docs/view-style-props)
- **Installed 0.86.3 typings.** `boxShadow?: ReadonlyArray<BoxShadowValue> | string`, where `BoxShadowValue = {offsetX, offsetY, color?, blurRadius?, spreadDistance?, inset?}`. — [local node_modules/react-native/Libraries/StyleSheet/StyleSheetTypes.d.ts (0.86.3)](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native/Libraries/StyleSheet/StyleSheetTypes.d.ts)
- **Comma-separated strings.** The string parser splits on `COMMA_SPLIT_REGEX = /,(?![^()]*\))/`, so commas inside `rgba()` are safe. It accepts the `inset` keyword (lines 104–146). So `'inset 0 2px 6px rgba(0,0,0,.07), inset 0 -1px 0 rgba(255,255,255,.55)'` parses directly. — [local processBoxShadow.js (0.86.3)](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native/Libraries/StyleSheet/processBoxShadow.js)
- **Android API gates in source.** `MIN_INSET_BOX_SHADOW_SDK_VERSION = 29` (`InsetBoxShadowDrawable.kt`) and `MIN_OUTSET_BOX_SHADOW_SDK_VERSION = 28` (`OutsetBoxShadowDrawable.kt`). `BackgroundStyleApplicator.kt` simply skips drawing below those levels. RN's default `minSdk = "24"` (`gradle/libs.versions.toml`). — [local ReactAndroid sources (0.86.3)](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/uimanager/drawable/InsetBoxShadowDrawable.kt)
- **0.76 release post (2024-10-23, older than 2025, possibly stale on details).** It lists these deviations:
  - "The default shadow color is black, not the parent's color." CSS defaults to `currentColor`.
  - The old `shadow*` props "Cannot be inset" and "Does not have spread".
  - [RN 0.76 release blog (2024-10-23)](https://reactnative.dev/blog/2024/10/23/release-0.76-new-architecture)
- **Current app.** `src/theme/tokens.ts` still uses iOS `shadow*`, Android `elevation`, and `boxShadow` only on web (lines 112–127). The new prop is not used natively yet. — [local src/theme/tokens.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/src/theme/tokens.ts)
- **Fallback libraries (only if needed).**
  - `react-native-inner-shadow` 2.4.0 was last published 2025-09-17.
  - `@shopify/react-native-skia` latest is 2.14.0 (2026-10-01).
  - Source: npm registry, checked locally 2026-11-30.

**filter (×2)**
- **RN 0.88 docs.** "`filter` is only available on the New Architecture."
  - Cross-platform functions are `brightness` and `opacity`. For iOS: "Due to issues with performance and spec compliance, these are the only two filter functions available on iOS".
  - `blur`, `contrast`, `dropShadow`, `grayscale`, `hueRotate`, `invert`, `sepia` and `saturate` are Android-only.
  - "`blur` and `dropShadow` are only supported on Android 12+."
  - [RN docs: View Style Props (2026-10-27)](https://reactnative.dev/docs/view-style-props)
- **0.76 post.** "iOS `filter` will not apply to shadows, outlines, or any other graphical elements outside the bounds of the element" and "`filter` implies `overflow: hidden`". — [RN 0.76 blog (2024-10-23, possibly stale)](https://reactnative.dev/blog/2024/10/23/release-0.76-new-architecture)
- **Conflicting third-party claim.** Uniwind's docs say iOS SwiftUI-based filters (`blur`, `drop-shadow`, `grayscale`, `saturate`, `contrast`, `hue-rotate`) exist from RN 0.83+. They require opting into a non-stable React Native release level: "`.Experimental` for 0.83–0.86, `.Canary` for 0.87+", which "also enables other flags". — [Uniwind docs: FAQ/troubleshooting (undated)](https://docs.uniwind.dev/faq)
  - This contradicts the official RN docs, which still list iOS as brightness/opacity only. Treat iOS blur/saturate as **not production-available**.

**Gradients (×4)**
- **RN 0.86.3 typings** expose `experimental_backgroundImage` (linear **and radial** gradients, string or object). They also expose `experimental_backgroundSize`, `experimental_backgroundPosition` and `experimental_backgroundRepeat`. — [local StyleSheetTypes.d.ts (0.86.3)](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native/Libraries/StyleSheet/StyleSheetTypes.d.ts)
- **RN 0.87 / 0.88 docs** document plain `backgroundImage` with no `experimental_` prefix: "provides the ability to draw a `linear-gradient()` and `radial-gradient()` using a web-like syntax". So the prefix was dropped after 0.86. — [RN docs 0.87 View Style Props](https://reactnative.dev/docs/0.87/view-style-props); [RN docs 0.88 (2026-10-27)](https://reactnative.dev/docs/view-style-props)
  - Uniwind independently states: "Inline `backgroundImage` without the `experimental_` prefix requires React Native 0.87+". — [Uniwind FAQ](https://docs.uniwind.dev/faq)
- **react-native-web 0.21.2** (installed) has no handling for `experimental_backgroundImage`. A grep of `dist/` found no match. However, it does pass `boxShadow` strings through to CSS, including `inset` (`preprocess.js` lines 58–67, 167–172). — [local node_modules/react-native-web/dist/exports/StyleSheet/preprocess.js](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native-web/dist/exports/StyleSheet/preprocess.js)

**outline (×9)**
- `outlineColor`, `outlineOffset`, `outlineStyle` (`solid`/`dotted`/`dashed`) and `outlineWidth` are each "only available on the New Architecture". `outlineWidth` is "drawn around an element, outside the border. Does not affect layout". — [RN docs: View Style Props (2026-10-27)](https://reactnative.dev/docs/view-style-props)
- The 0.86.3 typings confirm all four props exist. — [local StyleSheetTypes.d.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native/Libraries/StyleSheet/StyleSheetTypes.d.ts)

**display: contents, gap, inset, position, aspect ratio, box sizing (0.86.3 typings)**
- `display?: 'none' | 'flex' | 'contents'` (no `grid`)
- `gap`, `rowGap`, `columnGap` (`number | string`)
- `position?: 'absolute' | 'relative' | 'static'`
- `inset`, `insetBlock*`, `insetInline*`
- `aspectRatio`, `boxSizing`
- `transform.translateX/Y: AnimatableNumericValue | \`${number}%\`` (percentage translate)
- `textTransform` (including `'uppercase'`), `userSelect`
- Source: [local StyleSheetTypes.d.ts (0.86.3)](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native/Libraries/StyleSheet/StyleSheetTypes.d.ts)
- The RN 0.88 View Style Props page does not mention `display: contents`. It is only visible in the typings. — [RN docs (2026-10-27)](https://reactnative.dev/docs/view-style-props)

**CSS grid**
- No official RN release ships `display:'grid'`.
  - Yoga has an open, numbered "CSS Grid" PR series dating from Feb 2026, and an auto-placement PR opened July 2026.
  - RN PR #55876 (grid types, `Display::Grid` enum, C API setters/getters) was reported merged in March 2026. I only reached it through a mirror domain, so treat that as unverified.
  - A DEV.to author patched grid into RN 0.83-rc on an Expo SDK 55 canary.
  - Sources: [Yoga PRs](https://github.com/react/yoga/pulls); [DEV: "I patched CSS Grid into React Native" (2026)](https://dev.to/og_dev/i-patched-css-grid-into-react-native-heres-what-broke-and-what-finally-worked-5hce); [RFC 0540 layout conformance vision](https://github.com/react-native-community/discussions-and-proposals/pull/540)
- The installed 0.86.3 types confirm no `grid` display value. — [local StyleSheetTypes.d.ts](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native/Libraries/StyleSheet/StyleSheetTypes.d.ts)

**Text: tabular-nums, letter-spacing, weights**
- `fontVariant` accepts `'small-caps'`, `'oldstyle-nums'`, `'lining-nums'`, `'tabular-nums'` and `'proportional-nums'`, as an array or a space-separated string. The docs give no platform note.
- `letterSpacing` is a number with no platform note.
- `fontWeight`: "Not all fonts have a variant for each of the numeric values, in that case the closest one is chosen."
- Android `includeFontPadding` defaults to `true`. The docs say "With some fonts, this padding can make text look slightly misaligned when centered vertically."
- Source: [RN docs: Text Style Props (0.88, updated 2026-11-23)](https://reactnative.dev/docs/text-style-props)
- "React Native doesn't support dynamic font weights, so each weight needs its own font file. Variable fonts are the exception." — [Uniwind FAQ](https://docs.uniwind.dev/faq)
- `@expo-google-fonts/sora` exists: latest 0.4.2, published 2025-09-09. — npm registry, checked 2026-11-30.

**Animations** (detail in §3)
- Reanimated 4 CSS animations cover these cases:
  - `animationName` keyframes with `from`/`to`/percentages
  - arrays of animations
  - timing functions `ease` (default), `linear`, `ease-in/out`, `step-start/end`, `cubicBezier()`, `steps()` and `linear()`, with per-keyframe timing
  - Android, iOS and Web
- Sources: [Reanimated docs: animationName (4.x)](https://docs.swmansion.com/react-native-reanimated/docs/css-animations/animation-name/); [animationTimingFunction (4.x)](https://docs.swmansion.com/react-native-reanimated/docs/css-animations/animation-timing-function/)

**Safe area / Android edge-to-edge**
- `react-native-safe-area-context` 5.7.0 is already installed (local).
- Expo SDK 57 highlights include "edge-to-edge fixes on Android". — [Expo SDK 57 changelog (2026-06-30)](https://expo.dev/changelog/sdk-57)

### Inferences

**Fidelity table**

Grades: **exact** means the same geometry and colour, with only rasteriser-level AA differences. **near** means visually indistinguishable at 1×, but a pixel diff will show differences. **approx** means a deliberately different technique with a similar look. **impossible** means it cannot be done with stable APIs.

| Web technique (count) | Native equivalent on RN 0.86 / SDK 57 | Fidelity | iOS vs Android |
|---|---|---|---|
| Outer `box-shadow`, multi-layer (~30) | `boxShadow: '<same CSS string>'` (string parser splits commas, supports spread) | near (blur rasterisation differs) | iOS all versions. Android 9+ (API 28); nothing is drawn on API 24–27. |
| **Inset** neumorphic `box-shadow` (96) | `boxShadow: 'inset 0 2px 6px rgba(0,0,0,.07), inset 0 -1px 0 rgba(255,255,255,.55)'` | near on iOS and Android 10+ | **Android 7–9 (API 24–28): silently not drawn.** Either set app `minSdkVersion` 29 via `expo-build-properties`, or accept flat wells there (fallback: a 1px top border plus a slightly darker `backgroundColor`, i.e. approx). |
| `display:grid` / `grid-template-columns` (107/48) | Flex rows. `repeat(N,1fr)` becomes `flexDirection:'row'`, `gap`, children `flex:1, flexBasis:0`. Fixed tracks (`44px 1fr 44px`, `76px 1fr`, `1fr auto 18px`, `auto repeat(4,1fr)`) become fixed `width` plus `flex:1` plus intrinsic. Multi-row grids become chunked rows (each row a flex row with the same `gap`), not `flexWrap` with `%` widths. `grid-column:1/-1` becomes a full-width sibling row. `grid-row:1/3` becomes a nested column. | exact (after restructuring) | Same on both (Yoga). Avoid `flexWrap` plus `width:'50%'` plus `gap`: gap is added on top of percentages, causing overflow or rounding drift. Chunked rows with `flex:1` reproduce `fr` maths exactly. |
| `position:absolute` (45), `inset:*` | `position:'absolute'` plus `inset`/`top`/`left`… (typed in 0.86) | exact | Same. Use `zIndex` for stacking, since there are no CSS stacking-context rules beyond `isolation`. |
| `transform` (50): scale/rotate/translate px and %, `translate(-50%,-50%)` | `transform:[{translateX:'-50%'},{translateY:'-50%'}]`, `scale`, `rotate:'90deg'` | exact | Same |
| `@keyframes` ×5 / `animation` ×14 | Reanimated 4 `animationName` keyframes (same `%` keys), `animationDuration:'240ms'`, `animationTimingFunction:'ease'`, `animationFillMode:'both'`, `animationIterationCount:'infinite'` | near-exact (same curves; frame timing on UI thread) | Same API; Android/iOS/Web supported |
| `transition` ×18 | Reanimated CSS transitions: `transitionProperty:'transform'` / `'width'` / `['backgroundColor','color']`, `transitionDuration:200` | near-exact | Same. `transitionProperty:'all'` is documented as a perf risk, so list properties explicitly. |
| `linear-gradient` ×4 | `expo-linear-gradient` (installed; also renders on web) **or** `experimental_backgroundImage:'linear-gradient(...)'` (native only in 0.86; renamed `backgroundImage` in 0.87+). The 74%-hard-stop bar is two flex children (exact). | exact (scrim/fade/bar); near (shine) | Same. Use `rgba(sameColor,0)` instead of `transparent` to avoid grey fringes (see Gaps). |
| `filter: saturate(.75) brightness(.9)` | Android: `filter:'saturate(.75) brightness(.9)'` (exact). iOS: only `brightness` is supported, so pre-desaturate the asset or overlay a grey layer. | Android exact / **iOS approx** | iOS `saturate` is unsupported on the stable release level |
| `filter: blur(4px)` on fade strip | Drop the blur and widen or soften the gradient (it is already a gradient fade) | approx (visually near) | Android 12+ could do `blur`. iOS: impossible on stable. `expo-blur` is a *backdrop* blur, which is the wrong semantics. |
| `outline:2px solid` + `outline-offset:-2px` | `boxShadow:'inset 0 0 0 2px <brand>'` (spread inset ring, exact), or an absolute overlay View with `borderWidth:2`. `outline*` props exist, but a negative `outlineOffset` is unverified. | exact | Inset ring needs Android 10+; the overlay border works everywhere |
| `outline:0` ×7 | Delete: there are no browser focus rings natively | n/a | — |
| `:active` → `scale(.98)` ×5 | `Pressable` `style={({pressed}) => …}` plus a Reanimated CSS `transitionProperty:'transform'`, or a GestureDetector Tap with a shared value | exact | Disable the Android ripple; add `expo-haptics` if desired (not in the web design) |
| `::before`/`::after` (≥6 rules) | Extra absolutely positioned child `View`/`Text`/`Svg` | exact | `content:"↔"` must become an SVG/icon: Sora's glyph coverage for "↔" is unverified, and fallback fonts differ per OS. |
| `letter-spacing` ×45 (px) | `letterSpacing: -0.6` etc. (same numbers, in dp) | near | Rendering differs per text engine (see §7) |
| `env(safe-area-inset-top/bottom)` ×22 | `useSafeAreaInsets()` / `SafeAreaView edges` from react-native-safe-area-context (installed) | exact | Android edge-to-edge: the insets include the gesture nav bar |
| `100dvh` | Root `flex:1` (or `useWindowDimensions().height`) | exact | — |
| Sora 400–700 + `font-variant-numeric: tabular-nums` | `@expo-google-fonts/sora` (not installed). Map weight to family (`Sora_600SemiBold`); `fontVariant:['tabular-nums']` on numeric Text | near (glyph shapes identical; hinting/AA differ) | Tabular works only if the font has a `tnum` feature (unverified for Sora) |
| Custom SVG `Icon` (24 viewBox, stroke 2, round caps) | react-native-svg (installed): copy the `<path d>` strings verbatim into `<Path>`; pass `stroke={color}`. If paths are Lucide's, use `lucide-react-native` (installed). | exact | Same |
| CSS variables plus `.dark` / `prefers-color-scheme` | Existing `src/theme` ThemeProvider/tokens with `useColorScheme()`; precompute 13 `color-mix()` values per theme | exact | — |
| `prefers-reduced-motion` | Reanimated reduced-motion support / `AccessibilityInfo` | exact | — |
| Bottom sheets / rest dock (`sheet-up .24s ease`) | For pixel/timing parity: a custom absolute overlay plus Reanimated keyframe (`translateY` from 100% to 0, 240 ms ease). For native feel: @gorhom/bottom-sheet (installed), but its spring/gesture motion will not match the CSS keyframe exactly. | exact (custom) / near (gorhom) | `Modal` vs in-tree overlay changes the Android status/nav-bar handling |
| `display:contents` | `display:'contents'` (typed in 0.86) | exact | — |

**Implications**
- **Copy shadows verbatim.** Because `boxShadow` accepts the CSS string, all 126 shadows can be copied as strings into tokens (`--inset` becomes `tokens.shadow.inset`). This is the single biggest fidelity win, and the current `tokens.ts` (legacy `shadow*`/`elevation`) should be replaced, not extended.
- **Decide the Android floor.** The main product decision is `minSdkVersion` 29 (Android 10). Below it, 96 inset shadows disappear silently.
- **Shadow performance is unmeasured.** No source quantified the cost of 126 shadows. Two inferences: shadows on list rows that re-render or animate should be checked on a low-end Android device, and **shadows on elements that animate `transform` every frame should be avoided** (or the shadow put on a static parent).

### Gaps
- **Shadow performance.** I found no official benchmark or caveat for `boxShadow` on iOS or Android. The 0.76 post and the 0.88 docs have no performance notes, and the iOS implementation path (CALayer vs drawn) is not documented in the sources read.
- **Blur interpretation.** CSS blur radius vs RN `blurRadius` mapping to Gaussian sigma: is it identical on both platforms? Not documented. Pixel diffs will reveal it.
- **Negative `outlineOffset`.** Its support is not documented.
- **Gradient interpolation.** CSS interpolates gradients in premultiplied alpha. Whether RN's `backgroundImage`/expo-linear-gradient does the same for `transparent` stops was not found. Mitigation regardless: use `rgba(<same rgb>,0)`.
- **Sora `tnum`.** Whether Sora's TTF includes the `tnum` OpenType feature was not checked. Inspect with fontTools before relying on `fontVariant`.
- **`fontVariant` on Android.** Platform support is not stated in the 0.88 docs.

## 2. Styling engines on SDK 57 in late 2026 — can the prototype's classes be reused verbatim?

### Takeaway
No engine makes the prototype reusable verbatim. The prototype is **not** Tailwind-utility-driven: 469 `className=` attributes use semantic custom classes such as `primary`, `content`, `sheet-layer`, `grabber` and `eyebrow`, defined in `index.css` with CSS grid, descendant selectors, pseudo-elements and `color-mix()`. RN Tailwind engines do not implement those.

**Recommendation:** use plain `StyleSheet` plus the existing `src/theme` tokens, and translate `index.css` class by class.

If Tailwind is wanted later:
- **Uniwind** (1.14.0, Tailwind v4, MIT) is the most mature Tailwind-v4 option today.
- NativeWind v5 is still RC (rc.2 published 2026-11-30, with stable targeted for "end of this month").

### Cited Findings
- **Prototype class usage** (counted from `App.tsx`): 469 `className=` attributes. The most frequent values are `primary` ×36, `content` ×24, `sheet-layer` ×12, `grabber` ×12, `eyebrow` ×10 and `list-icon` ×9. There are only 10 `style={…}` attributes. `index.css` contains 2 `@import` and 1 `@layer`, and no `@apply` or `@theme`. — [local DawnageAPP/src/App.tsx](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAPP/src/App.tsx)

**NativeWind**
- **npm dist-tags (2026-11-30):** `latest: 4.2.7`, `rc: 5.0.0-rc.2` (published 2026-11-30T04:47Z). The companion `react-native-css` latest is 3.0.7, with rc 4.0.0-rc.1. — npm registry, checked locally.
- **Maintainer release plan (discussion #1818, posted 2026-06-17).**
  - 2026-09-13: "5.0.0-rc.0 published with react-native-css 3.1.0-rc.0, targeting Expo SDK 57".
  - 2026-10-22: a ~33% performance regression from the SDK 57 upgrade was fixed, and an "opacity-modifier bug on CSS-variable colors" was flagged as a likely stable blocker.
  - Known limitation: "Android animation cancellation", tracked upstream in Reanimated #10507.
  - 2026-11-21: "Target date is end of this month", with rc.2 then stable.
  - "Until 5.0 is promoted, `latest` stays on v4."
  - Source: [NativeWind discussion #1818 (2026-06-17 → 2026-11-21)](https://github.com/nativewind/nativewind/discussions/1818)
- v5 is built on Tailwind CSS v4.1+ and requires RN 0.81+ and Reanimated v4+. The v5 docs label it pre-release. — [NativeWind v5 migration guide (updated 2026-09-14)](https://www.nativewind.dev/v5/guides/migrate-from-v4); [NativeWind v5 docs](https://www.nativewind.dev/v5/guides/other-bundlers)

**Uniwind**
- **npm:** `latest: 1.14.0`, published 2026-11-17. — npm registry, checked locally.
- It is MIT-licensed, comes from the creators of Unistyles, and advertises "Pseudo-classes such as focus, active, and disabled", dark mode/themes, media queries and custom CSS properties. — [GitHub uni-stack/uniwind](https://github.com/uni-stack/uniwind)
- **Docs claims:**
  - "Full Tailwind v4 support"
  - Expo, iOS, Android, tvOS and Web
  - "2x faster than NativeWind" (vendor claim)
  - Source: [Uniwind docs index](https://docs.uniwind.dev/)
- **Documented features and limits:**
  - **Theming:** CSS variables in `@theme` / `@variant` (light/dark).
  - **Selectors:** `active:`; `data-[prop=value]` (equality only).
  - **Gradients:** `bg-linear-to-*`, angles, multi-stop.
  - **Filters:** `blur-*`/`brightness-*`… compile to RN `filter`. `blur`/`drop-shadow` need Android 12+, and on older devices "a filter chain is dropped entirely".
  - **Ignored on native:** `backdrop-blur-*`.
  - **Class handling:** no className dedupe (use tailwind-merge); inline styles always override className.
  - **Fonts:** each font weight needs its own file.
  - **Pro tier:** injects safe-area insets from C++ and keeps gradients across Shadow Tree updates. Price is not stated.
  - Source: [Uniwind FAQ](https://docs.uniwind.dev/faq)
- **Conflict on platforms:** gluestack-ui described Uniwind support as Expo-only for its integration. — [gluestack-ui v4.1 alpha (2026-02-10)](https://gluestack.io/blogs/gluestack-ui-v4-1-alpha-release); [gluestack-ui v5 alpha (2026-03-11)](https://v5.gluestack.io/blogs/gluestack-ui-v5-alpha-release). gluestack-ui v5 went stable 2026-06-25, supporting NativeWind v5 or Uniwind. — [gluestack blog (2026-06-25)](https://gluestack.io/blogs/gluestack-ui-v5-stable-release)

**Unistyles**
- npm `latest: 3.9.0`, published 2026-11-25. — npm registry, checked locally.
- Unistyles 3 updates styles from C++ without re-renders. It needs RN 0.78+, the New Architecture and `react-native-nitro-modules`, which is already installed at 0.37.1 in mobile/. — [Expo blog: Unistyles 3.0 (2025-07-08)](https://expo.dev/blog/unistyles-3-0-beyond-react-native-stylesheet); [React Native Relay comparison (2026)](https://reactnativerelay.com/article/react-native-styling-2026-nativewind-unistyles-tamagui-compared)

**Tamagui**
- npm `latest: 3.3.3` (checked 2026-11-30). — npm registry.
- The Tamagui blog lists "Tamagui 2" (2025-12-29) and "Tamagui 3" (2026-07-10). Tamagui 3 is described as a new native runtime, an improved compiler, React Strict DOM support and Tailwind syntax. I saw this only on the index listing. — [Tamagui blog](https://tamagui.dev/blog)

### Inferences
- **Engines buy nothing for this prototype.** A Tailwind engine helps only where markup carries utility classes. Here the styling lives in ~320 lines of hand-written CSS, built from:
  - grid
  - descendant selectors (`.quick-actions button:active`)
  - pseudo-elements
  - `color-mix`
  - `env()`

  NativeWind and Uniwind compile *utilities*. Neither supports CSS grid, and neither turns `::after` into a child view, so `index.css` would need rewriting either way. The rewrite target (StyleSheet objects vs utility strings) is a wash for fidelity. StyleSheet adds no dependency and reuses `src/theme`.
- **Avoid NativeWind v5 for now.** As of today it is an RC published hours ago, with known blockers: the CSS-variable opacity bug and Android animation cancellation. That is unnecessary risk for a pixel-match project.
- **If utility classes are wanted later:**
  - Uniwind 1.14 is the safer Tailwind-v4 choice.
  - Unistyles 3 is the natural choice if the team wants a theme-aware StyleSheet API (nitro is already installed).
  - Tamagui is a whole design-system/compiler commitment, which is overkill here.

### Gaps
- Uniwind Pro pricing and a full list of supported/unsupported utilities (e.g. `shadow-*`/`inset-shadow-*` mapping to `boxShadow`, `grid-*`) were not retrieved. The docs page `docs.uniwind.dev/class-names` was not read.
- Tamagui 3 details come only from a blog index listing.
- I found no 2026 benchmark comparing the engines from a neutral source.

## 3. Animations — Reanimated 4 CSS API, react-native-ease, press states

### Takeaway
Reanimated 4's CSS animations/transitions API ports the 5 keyframes and 18 transitions nearly 1:1:
- same keyframe percentages
- same `ease` default
- `cubicBezier`/`steps`/`linear()` available
- Android, iOS and Web supported

Reanimated 4.5.1 is installed and is the SDK 57 line. 4.7.x is the newest that supports RN 0.86. Use `Pressable` (or a Gesture Handler 2.32 Tap) plus a transform transition for the `:active` scale. react-native-ease is an optional lighter alternative, but it cannot animate layout (`width`), which the design transitions.

### Cited Findings
- **Keyframes.** Keys can be `'0%'…'100%'`, `from`/`to`, or 0–1 numbers. Multiple animations go in arrays paired with `animationDuration` arrays, and durations are strings like `'300ms'`. If the first keyframe is omitted, the current style is used. `react-native-svg` components can be animated. Android/iOS/Web are supported. — [Reanimated: animationName (4.x)](https://docs.swmansion.com/react-native-reanimated/docs/css-animations/animation-name/)
- **Timing functions.** Supported: `linear`, `ease` (default), `ease-in`, `ease-out`, `ease-in-out`, `step-start`, `step-end`, `cubicBezier(x1,y1,x2,y2)` (imported, not the string `cubic-bezier()`), `linear(...)` and `steps(n, modifier)`. Timing can be set per keyframe. A timing on the last keyframe is ignored. — [Reanimated: animationTimingFunction (4.x)](https://docs.swmansion.com/react-native-reanimated/docs/css-animations/animation-timing-function/)
- **Transitions.**
  - `transitionProperty` takes a single property, an array, `'all'` or `'none'`. It needs `transitionDuration`.
  - `'all'` "can lead to performance issues".
  - Discrete props (`flexDirection`, `justifyContent`, `alignItems`) cannot animate; use Layout Animations.
  - Examples transition `width`, `backgroundColor`, `borderWidth` and `borderColor`.
  - [Reanimated: transitionProperty (4.x)](https://docs.swmansion.com/react-native-reanimated/docs/css-transitions/transition-property/)
- **Compatibility.**
  - Reanimated 4.5.x supports RN 0.83–0.86 with worklets 0.10/0.11.
  - 4.7.x supports RN 0.86–0.88.
  - 4.8/4.9 need RN 0.87+.
  - "Reanimated 4 works only with the React Native New Architecture."
  - [Reanimated compatibility table](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/)
- **SDK 57 bump.** SDK 57 moved Reanimated 4.3 → 4.5, worklets 0.8 → 0.10 and gesture-handler 2.31 → 2.32. A Hermes V1 memory regression in apps importing Reanimated/worklets was fixed in `expo@57.0.9` (RN 0.86.2). — [Expo SDK 57 changelog (2026-06-30)](https://expo.dev/changelog/sdk-57)
- **react-native-ease.**
  - npm latest 0.10.0, published 2026-11-13 (npm registry).
  - It has a single `EaseView` component, with an `animate` prop driven by Core Animation (iOS) / Animator (Android).
  - Timing or spring; default 300 ms easeInOut. Loop needs `initialAnimate`, and springs cannot loop.
  - "does not handle layout (width/height) animations, shared element transitions, or gesture-driven worklets".
  - Requires RN 0.76+ with Fabric.
  - [react-native-ease docs](https://appandflow.github.io/react-native-ease/); [README 0.7.3 on jsDelivr](https://cdn.jsdelivr.net/npm/react-native-ease@0.7.3/README.md)

### Inferences
- **Mapping the 5 keyframes.**
  - `sheet-up`, `question-in` and `complete-pop` are transform/opacity keyframes. They port verbatim as `animationName: { from: {transform:[{translateY:'100%'}]}, to: {...} }`, plus `animationDuration:'240ms'`, `animationTimingFunction:'ease'` and `animationFillMode:'both'`.
  - `rest-pulse` and `skeleton-shine` use `animationIterationCount:'infinite'`.
  - `skeleton-shine` animates a `translateX` on a gradient child. That child replaces the `::after`.
- **Mapping the transitions.**
  - `transition: width .25s` (progress bars) works as a Reanimated CSS transition on `width`. It is a layout animation on the UI thread; prefer `transform: scaleX` with `transformOrigin` if bars stutter.
  - Replace the 4× `transition: all .2s` with explicit property lists.
- **Reduced motion.** The prototype's `prefers-reduced-motion` reset (`animation:none!important`) should map to a single reduced-motion check in the theme.
- **Press states.** `:active` maps to `Pressable` pressed state plus `transitionProperty:'transform'` with 150–200 ms, matching the web numbers.
- **Upgrades are not needed.** No Reanimated upgrade is needed for this. Moving to SDK 58 (RN 0.88) would allow 4.7–4.9 but is unrelated to fidelity.

### Gaps
- The full list of animatable properties in the Reanimated CSS API is not documented on the pages read. In particular, whether `boxShadow` and `filter` are interpolatable is not covered, so an animated shadow is unverified.
- The pages read did not cover `animationFillMode`/`animationDirection`/`animationPlayState` semantics. They are assumed to mirror CSS but are unverified here.

## 4. Rendering the web code itself — Expo DOM components, react-native-web, Capacitor-style wrapping

### Takeaway
Expo DOM components (`'use dom'`) would render the prototype's React/CSS with **web-exact** pixels, because WebKit/Chromium draw it. Expo's own docs, however, say they are for auxiliary content, not primary UI:
- props cross an async serialised bridge
- there are no native children
- layout routes must stay native
- JS parse is slower than Hermes bytecode

**Recommendation:** do not use them for the main screens of an app built around HealthKit/Health Connect, widgets, notifications and native sheets. At most, consider them for a static screen.

react-native-web (already installed) is useful in reverse, as a quick layout-diff harness (§6). A Capacitor-style shell would discard the existing native app and invites App Store 4.2 "repackaged website" scrutiny.

### Cited Findings
- **How DOM components work (docs modified 2026-11-17).**
  - `'use dom'` turns a web component into a proxy rendered in a WebView. SDK 56+ uses `@expo/dom-webview` by default (opt out with `dom={{ useExpoDOMWebView: false }}`).
  - It works on iOS, Android and Expo Go, with Fast Refresh.
  - **Props:** only serialisable values, over an async bridge that re-renders the whole tree.
  - **Native actions:** function props must be top-level, async and serialisable.
  - **Children:** "You cannot place native views inside DOM components, and they cannot take children".
  - **Routing:** `Link`/`useRouter` work, but synchronous routing hooks must be passed in as props, and layout routes must stay native.
  - **Engine:** SPA only, and no global state shared across JS engines.
  - **Performance:** "Standard JavaScript parses and starts more slowly than Hermes bytecode."
  - **When to use:** web-native content (rich text/Markdown/WebGL), auxiliary routes, and incremental migration.
  - **When not to use:** "Primary native UI", "Performance-sensitive screens".
  - Source: [Expo docs: Using React DOM in Expo native apps (modified 2026-11-17)](https://docs.expo.dev/guides/dom-components/)
  - The page does not cover safe area, keyboard handling or initial-load behaviour. — same source.
- **Installed.** `@expo/dom-webview` 57.0.1 is installed transitively, and `react-native-webview` 13.16.1 directly. — local node_modules.
- **Apple App Review Guidelines.**
  - **4.2:** "Your app should include features, content, and UI that elevate it beyond a repackaged website. If your app is not particularly useful, unique, or 'app-like,' it doesn't belong on the App Store."
  - **4.2.2:** apps shouldn't primarily be "web clippings, content aggregators, or a collection of links".
  - **2.5.2:** apps may not "download, install, or execute code which introduces or changes features or functionality".
  - **2.5.6:** web browsing must use WebKit.
  - [Apple App Review Guidelines (no date shown on page; fetched 2026-11-30)](https://developer.apple.com/app-store/review/guidelines/)
- **react-native-web passes shadows through.** react-native-web 0.21.2 passes `boxShadow` strings, including `inset`, straight to CSS `box-shadow`. — [local preprocess.js](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native-web/dist/exports/StyleSheet/preprocess.js)
- **Existing web tooling.** mobile/ already has `"web": "expo start --web"` and `"export": "expo export --platform all"`. — [local mobile/package.json](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/package.json)

### Inferences
- **Trade-offs of a DOM-heavy UI**, inferred from the documented constraints:
  - Every native capability (HealthKit reads, notifications, haptics, widget refresh) becomes an async function prop.
  - Bottom sheets and the rest dock cannot host native children.
  - `expo-router` layouts stay native, so the app becomes native chrome around WebView islands. Each island has its own JS engine, so there is no shared React Query cache.
  - Scroll physics, text selection, the keyboard and accessibility come from WKWebView/Android WebView, not native controls. This "feels like a website", which is exactly the 4.2 risk.
- **Safe area in DOM components.** `env(safe-area-inset-*)` inside a DOM component depends on the WebView's viewport-fit/content-inset configuration, which the docs don't cover. The safer pattern is to pass insets from `useSafeAreaInsets()` as props.
- **Where a DOM component is acceptable.** A single static, text-heavy screen, such as a privacy/help page, could use the prototype's CSS. It is not worth the second rendering stack for this app.
- **Capacitor-style wrapping.** It would replace expo-router, the Expo modules (expo-widgets, HealthKit via Nitro, @expo/ui) and EAS Update. That is a rewrite in the wrong direction for an app already shipping natively.

### Gaps
- **Capacitor.** I did not research its 2026 status or App Review outcomes for Capacitor/WebView apps. The conclusion above rests on Apple's guideline text plus the app's existing native dependencies, not on Capacitor docs.
- **DOM performance numbers.** I found no measured startup/memory numbers for DOM components on SDK 56/57 with `@expo/dom-webview`.
- **Keyboard and safe area.** I found no official guidance on keyboard avoidance or safe-area handling inside DOM components.

## 5. Figma / Figma Make → React Native conversion tools

### Takeaway
Figma Make outputs **web React** (this prototype is literally `figma-make-app` with Vite plus Tailwind v4), and there is no official Make → React Native export.

The design-to-RN tools all start from Figma *design frames*, not Make's code:
- Builder.io Visual Copilot
- Locofy
- the kat-tax "Figma → React Native" plugin
- Code Connect plus the Figma MCP server

None is reliable enough to produce production screens that pixel-match hand-written CSS. The most effective "tool" in late 2026 is AI-assisted translation of `index.css` and `App.tsx` into RN, guided by a fixed mapping table (§1) and verified with screenshot diffs (§6).

### Cited Findings
- **Make outputs React, not RN.** Figma describes Make's code editor as working with React components/props/JSX, and says you can "export or publish your app directly". — [Figma: AI React generator](https://www.figma.com/solutions/ai-react-generator/); [Figma developer docs: Working with React in Make](https://developers.figma.com/docs/code/working-with-react)
- **Community questions are unanswered.** A forum question asks whether Make AI-generated code can be converted to React Native; it was closed without replies. Others asked about exporting Make code to Vue and running it locally. — [Figma forum #42467](https://forum.figma.com/ask-the-community-7/can-i-convert-figma-make-ai-generated-code-to-react-native-42467); [Figma forum #46223](https://forum.figma.com/ask-the-community-7/export-figma-make-files-to-vue-js-46223); [Figma forum #43659](https://forum.figma.com/suggest-a-feature-11/need-a-way-to-export-figma-make-and-make-it-run-locally-43659)
- **Code Connect.**
  - It supports React and React Native components and feeds the Figma MCP server so AI agents see real code.
  - It requires Organization/Enterprise plans and a full Design or Dev Mode seat.
  - A README mirror says framework-specific parsers "will no longer receive updates", with template files the maintained path. That mirror is unverified.
  - [Figma Code Connect docs](https://developers.figma.com/docs/code-connect); [Code Connect React guide](https://developers.figma.com/docs/code-connect/react); [Figma blog: Design context everywhere you build](https://www.figma.com/blog/design-context-everywhere-you-build/); [@figma/code-connect README 1.4.8](https://cdn.jsdelivr.net/npm/@figma/code-connect@1.4.8/README.md)
- **Third-party converters.** Builder.io Visual Copilot and Locofy are AI converters that emit React Native from Figma frames. The open-source kat-tax plugin emits RN (optionally RN-Web) styled with Unistyles. All sources advise reviewing and adjusting output. — [Builder.io: Convert Figma to React Native](https://www.builder.io/blog/convert-figma-to-react-native); [kat-tax/figma-to-react-native](https://www.Github.com/kat-tax/figma-to-react-native); [LogRocket: Exporting Figma designs to React Native](https://blog.logrocket.com/exporting-figma-designs-react-native)

### Inferences
- **Converters don't fit this project.** The design's source of truth is code, not a structured Figma file with auto-layout, so frame-based converters would first need Make's output pushed back into Figma frames. That adds a lossy hop.
- **Their output is a poor fit anyway.** Converter output typically hard-codes absolute sizes and ignores the theme tokens, dark mode, safe areas and the app's existing components (`src/theme`, gorhom sheets, expo-router). It would be rewritten anyway.
- **What works better.** An LLM agent reading `index.css`, one class at a time, with the §1 mapping rules as a checklist, produces token-based StyleSheet code that is reviewable. Pair it with §6 diffs so the agent has an objective "done" signal per screen.
- **Code Connect / Figma MCP** is useful only if a proper Figma design system exists. The figma-generate-library and figma-code-connect skills exist in this environment. For a code-first Make prototype, it is optional.

### Gaps
- I found no independent 2025–2026 evaluation of Visual Copilot, Locofy or Anima RN output quality, or of their pixel accuracy. Anima's RN support was not verified.
- Figma Make's current export formats (zip, GitHub sync) were not confirmed from an official 2026 changelog. Forum threads are undated in the results.

## 6. Pixel-match verification workflow (given a 2015 iMac on macOS 12, no local Xcode/Simulator, unreliable Docker, EAS cloud builds)

### Takeaway
Use a three-tier loop:
1. **Fast local layout diffs.** Run the prototype (Vite) and the RN app's **Expo web** build side by side in a headless browser at the same viewport. Diff with odiff or pixelmatch.
2. **Native truth.** Use **EAS development builds on a physical iPhone and Android phone** for the shadow/filter/font differences that web cannot show.
3. **Repeatable native screenshots without local Xcode.** Use **EAS Workflows' `maestro` job (alpha)**, which runs flows on an iOS Simulator / Android Emulator build in the cloud and uploads screenshots as artifacts. Then diff locally.

A local Android emulator is borderline on this machine. Android Studio's minimum is macOS 12, but Google is phasing out Intel Macs and recommends 16 GB+ for Studio plus the emulator.

### Cited Findings
- **Maestro screenshots.**
  - `takeScreenshot: Name` saves a PNG baseline.
  - `assertScreenshot: Name.png` compares against it, with `cropOn` (element-level crops) and `thresholdPercentage` (default 95%).
  - It produces a diff image on failure.
  - [Maestro docs: takeScreenshot](https://docs.maestro.dev/api-reference/commands/takescreenshot); [assertScreenshot](https://docs.maestro.dev/reference/commands-available/assertscreenshot); [Maestro blog: Introducing Visual Testing](https://maestro.dev/blog/visual-testing)
- **EAS Workflows `maestro` job (alpha).**
  - `type: maestro`: "Run Maestro tests on an Android Emulator or iOS Simulator build". Status: "Maestro tests are in alpha."
  - Inputs: `build_id`, `flow_path`, `retries`, `record_screen`, `device_identifier`.
  - Android needs a `linux-*-nested-virtualization` worker.
  - "Screenshots and recordings from Maestro commands are saved" in the "Maestro Test Results" artifact.
  - The separate Maestro Cloud job needs a paid Maestro Cloud plan.
  - [Expo docs: EAS Workflows pre-packaged jobs (modified 2026-11-18)](https://docs.expo.dev/eas/workflows/pre-packaged-jobs/)
- **Diff tools.** `odiff-bin` latest 4.5.0 (2026-07-23); `pixelmatch` latest 8.0.0 (2026-10-06). — npm registry, checked locally 2026-11-30.
- **Android Studio on this machine.**
  - The minimum is macOS 12, with 8 GB RAM (16 GB for Studio plus the emulator, 32 GB recommended). — [Android Studio install page (search snippet; English page did not render requirements in fetch)](https://developer.android.com/studio/install?authuser=0)
  - The localised (Hebrew) version says Google is phasing out Intel Mac support and lists a 6th-gen Intel Core baseline. This was not visible on the English page, so treat it as provisional. — [developer.android.com/studio/install?hl=he](https://developer.android.com/studio/install?hl=he)
  - The current release is "Android Studio Rabbit 2 | 2026.2.2 Patch 3", with separate Intel and Apple-chip DMGs. — [Android Studio download page](https://developer.android.com/studio/install)
- **Web export already wired.** mobile/ has `expo export --platform all`, and react-native-web 0.21.2 passes `boxShadow`, including inset, through to CSS. — [local package.json](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/package.json); [local preprocess.js](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native-web/dist/exports/StyleSheet/preprocess.js)
- **Project memory.** The owner's machine cannot compile natively, and builds are EAS-only. — [project memory: DawnageMobile / release-readiness notes](file:///Users/manojthomas/.claude/projects/-Users-manojthomas-Documents-DAWNAGE-DawnageAIDash/memory/MEMORY.md)

### Inferences

**Recommended loop**

1. **Reference capture.**
   - Run the prototype with `vite` and capture every screen/state in light and dark at 390×844 @3x (iPhone 15/16 logical size) and a 412×915 Android size.
   - Use headless Chrome/Playwright, or the Claude-in-Chrome tooling available in this environment.
   - Name files `<screen>-<theme>-<state>.png`.
2. **Web-of-native capture.**
   - Run `expo start --web` (or `expo export -p web` served statically) and capture the same screens at the same viewport with deterministic data (a mock Supabase/session).
   - This compares Chrome vs Chrome, so font rasterisation and shadow blur are identical. Remaining diffs are **layout/spacing/token** errors, exactly what the grid→flex rewrite gets wrong.
   - Caveats:
     - `experimental_backgroundImage` won't render on web (react-native-web 0.21 doesn't map it). Prefer expo-linear-gradient for the 4 gradients during this phase.
     - Native-only APIs (HealthKit, widgets) must be mocked on web.
3. **Diff.**
   - Run `odiff --threshold=0.1 --antialiasing` (or pixelmatch with `includeAA:false`) per pair.
   - Gate on the percentage of differing pixels per region, not zero diff.
   - Mask dynamic regions: clock, dates, avatars.
4. **Native capture.**
   - An EAS Workflow builds simulator/emulator variants (`ios.simulator: true` profile, Android APK), then runs a `maestro` job.
   - Flows navigate to each screen and call `takeScreenshot` with a fixed status bar/clock where possible.
   - Download the "Maestro Test Results" artifact and diff against the prototype capture at matching device pixel size.
   - Expect systematic text/shadow deltas, and use them to tune tokens.
   - Add `assertScreenshot` baselines once a screen is accepted, for regression.
5. **Physical devices.**
   - Use the EAS dev build plus Metro from the iMac for interactive tuning on a real iPhone and Android phone.
   - Device screenshots go into the same diff script, after cropping status bars, because device sizes vary.
   - Real devices are the final judge for shadows, blur and fonts.

**Local Android emulator.** Try it only if the iMac has 16 GB+ RAM and a 6th-gen-or-newer CPU:
- Late-2015 27-inch iMacs are Skylake (6th gen).
- 21.5-inch models are Broadwell (5th gen).

Otherwise rely on the EAS `maestro` emulator job.

### Gaps
- Exact Xcode/macOS requirements for current Xcode were not re-verified here. "Cannot run current Xcode on macOS 12" is taken from the brief and project memory.
- **Maestro job costs.** EAS Workflows Maestro job pricing/minutes on the owner's plan were not checked. The job is alpha.
- **Maestro baseline sizes.** Whether `assertScreenshot` baselines can be generated from a different source (the web prototype) and still match device pixel ratios was not documented. It likely needs resizing/cropping in the diff script.
- **Android Studio on Intel.** I couldn't confirm the English-language Android Studio Intel-Mac phase-out statement or its exact CPU baseline.

## 7. Known gaps where native cannot match web exactly, and the usual mitigations

### Takeaway
After a careful port, the residual differences are concentrated in five areas:
- **text rasterisation and metrics:** CoreText (iOS) and Minikin/Skia (Android) vs Chrome/WebKit hinting, kerning, line-box model and font padding
- **shadow blur rasterisation**
- **inset shadows on Android < 10**
- **`filter` on iOS:** only brightness/opacity
- **per-weight font files**

All of these are mitigated by:
- token tuning against device screenshots
- removing Android font padding
- pinning font files
- raising minSdk or accepting graceful degradation
- substituting gradients for blur

The goal should be **perceptual match at 1× on device, with a pixel-diff threshold**, not zero-pixel diff.

### Cited Findings
- **Android font padding.** `includeFontPadding` defaults to `true` on Android and "can make text look slightly misaligned when centered vertically". Recommended: `false` plus `textAlignVertical:'center'`. — [RN Text Style Props (2026-11-23)](https://reactnative.dev/docs/text-style-props)
- **Font weights.** "Not all fonts have a variant for each of the numeric values, in that case the closest one is chosen." — [RN Text Style Props](https://reactnative.dev/docs/text-style-props). Each weight needs its own font file, except variable fonts. — [Uniwind FAQ](https://docs.uniwind.dev/faq)
- **Shadow colour default.** The RN default shadow colour is black, not the parent's colour. — [RN 0.76 blog (2024-10-23, possibly stale)](https://reactnative.dev/blog/2024/10/23/release-0.76-new-architecture)
- **Android shadow levels.** Inset shadows need Android 10+, outset Android 9+. `blur`/`dropShadow` filters need Android 12+. iOS filter supports only brightness/opacity. — [RN View Style Props (2026-10-27)](https://reactnative.dev/docs/view-style-props)
- **Filter clips.** `filter` implies `overflow: hidden` and clips children outside bounds. — [RN 0.76 blog](https://reactnative.dev/blog/2024/10/23/release-0.76-new-architecture)
- **Backdrop blur.** `backdrop-blur-*` is ignored on native in Uniwind, i.e. there is no CSS backdrop-filter equivalent via style props. — [Uniwind FAQ](https://docs.uniwind.dev/faq)
- **Rendering varies by device.** Rendering varies across devices and environments, so visual tests need thresholds. — [Maestro blog: Visual Testing](https://maestro.dev/blog/visual-testing); [Vitest visual regression guide](https://vitest.dev/guide/browser/visual-regression-testing)

### Inferences
These mitigations are standard practice, but no single 2026 source documents them all.

- **Fonts.**
  - Ship Sora as static TTFs per weight (400/500/600/700) via `@expo-google-fonts/sora` or `expo-font` with `useFonts`, and map `fontWeight` to `fontFamily` in one `Text` wrapper.
  - Set `includeFontPadding:false` on Android.
  - Set explicit `lineHeight` on every text style, because CSS `line-height` centres half-leading while native line-box models differ.
  - Port `letter-spacing` px values 1:1, then tune ±0.1 on device only if diffs show drift.
  - Expect sub-pixel kerning/AA differences that no style prop removes.
- **Shadows.**
  - Copy CSS strings verbatim.
  - Accept blur-edge differences.
  - Avoid stacking more than 2–3 layers on scrolling list rows.
  - Decide Android minSdk 29, or a flat fallback, for inset wells.
- **Filters.** Replace `saturate(.75) brightness(.9)` on iOS with a pre-processed image or a semi-opaque overlay. Replace `blur(4px)` on the fade strip with a softer, longer gradient.
- **color-mix.** Precompute in sRGB, exactly as CSS `in srgb` does, into theme tokens for light and dark.
- **Glyphs.** Swap glyph-based pseudo-content (`"↔"`) for SVG.
- **Interaction feel.** Native scroll bounce/overscroll, keyboard and sheet physics will intentionally differ from the browser. These are behaviour, not pixels, and native behaviour is usually what users expect.

### Gaps
- I found no authoritative 2025–2026 write-up quantifying text-metric differences between Chrome and iOS/Android for the same font, e.g. line-height or baseline offsets. Treat expected deltas as empirical, measured in the §6 loop.
- I found no source on whether RN `letterSpacing` on Android is applied identically to iOS (dp vs em conversion).

## 8. Whole-app approach comparison and recommended stack + workflow

### Takeaway
**Recommended approach: native RN, hand-translated from `index.css`, using plain StyleSheet and the existing `src/theme` tokens.**
- RN 0.86 `boxShadow` strings carry all 126 shadows, including inset multi-layer ones.
- Flex rows with `flex:1` and `gap` replace grid.
- Reanimated 4 CSS animations/transitions replace the 5 keyframes and 18 transitions.
- Pressable replaces `:active`.
- react-native-svg replaces the Icon component.
- expo-linear-gradient replaces the 4 gradients.
- Use `@expo-google-fonts/sora`, and react-native-safe-area-context for `env()`.

Only one new dependency is needed, the Sora font package; everything else is already installed. Verify with web-export diffs locally plus EAS Maestro screenshots and physical devices.

Do not adopt:
- NativeWind v5 (RC)
- DOM components for primary UI
- Figma-to-RN converters

### Cited Findings
- Already installed in mobile/: react-native-reanimated 4.5.1, react-native-gesture-handler 2.32.0, react-native-svg 15.15.4, expo-linear-gradient 57.0.2, react-native-safe-area-context 5.7.0, @gorhom/bottom-sheet 5.2.14, lucide-react-native, expo-font, react-native-web 0.21.2 and react-native-nitro-modules 0.37.1. — [local mobile/package.json](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/package.json)
- RN 0.86 supports `boxShadow` (inset plus multiple), `outline*`, `experimental_backgroundImage`, `filter` (limited), `display:'contents'`, `gap` and percentage translate. — [local RN 0.86.3 typings](file:///Users/manojthomas/Documents/DAWNAGE/DawnageAIDash/mobile/node_modules/react-native/Libraries/StyleSheet/StyleSheetTypes.d.ts); [RN docs (2026-10-27)](https://reactnative.dev/docs/view-style-props)
- NativeWind v5 is RC only (rc.2 on 2026-11-30), with known blockers. — [NativeWind #1818](https://github.com/nativewind/nativewind/discussions/1818)
- DOM components are explicitly not for primary UI. — [Expo DOM components docs (2026-11-17)](https://docs.expo.dev/guides/dom-components/)
- Expo SDK 58 is now `latest` on npm (58.1.0) with RN 0.88. SDK 58 is where `backgroundImage` drops the `experimental_` prefix (RN 0.87+). — npm registry, checked 2026-11-30; [Expo SDK 58 beta changelog](https://expo.dev/changelog/sdk-58-beta); [RN 0.87 docs](https://reactnative.dev/docs/0.87/view-style-props)

### Inferences

**Approach comparison**

| Approach | Pixel fidelity | Native feel / modules | Risk | Verdict |
|---|---|---|---|---|
| A. Native RN plus StyleSheet/tokens, hand-translated (AI-assisted) | High. Exact layout; near shadows/fonts; iOS filter and Android <10 inset are the only real losses. | Full | Low (no new deps beyond Sora) | **Recommended** |
| B. Native RN plus Uniwind (Tailwind v4) | Same as A (same RN primitives underneath) | Full | Medium (new engine; prototype isn't utility-based, so little reuse) | Optional later |
| C. Native RN plus NativeWind v5 | Same as A | Full | Higher (RC; CSS-var opacity bug; Android animation-cancel issue) | Not now |
| D. Tamagui 3 / Unistyles 3 | Same as A | Full | Medium (design-system/compiler commitment) | Unnecessary |
| E. Expo DOM components for screens | Web-exact | Poor: async bridge, no native children, separate JS engines, WebView feel | High (4.2 review risk if pervasive; health/widgets integration friction) | Only for static content pages |
| F. Capacitor-style web shell | Web-exact | Loses the existing Expo native stack | Very high (rewrite) | Reject |
| G. Figma → RN converters | Medium/low; needs rework | n/a | Medium | Reject for production; maybe for scaffolding |

**Concrete workflow**
1. Extract tokens from `:root`/`.dark` CSS variables into `src/theme/tokens.ts`:
   - colours
   - precomputed `color-mix` values
   - radii
   - spacing
   - the shadow strings `--inset`, `--raised`, etc., verbatim as RN `boxShadow` strings
2. Add `@expo-google-fonts/sora`, plus a `Text` wrapper mapping weight to family, with `fontVariant:['tabular-nums']`, `includeFontPadding:false` and explicit `lineHeight`.
3. Write a small set of primitives:
   - `Grid` (columns spec → flex rows with `gap`, supporting `fr`, px and `auto`)
   - `PressableScale` (`:active` scale .98 via a Reanimated transition)
   - `Icon` (react-native-svg, paths copied from the prototype)
   - `Sheet` (custom keyframe `sheet-up` 240 ms ease to match the web, or gorhom if native gestures matter more)

   These cover 80% of `index.css`.
4. Port screen by screen. After each, run the web-export diff (Chrome vs Chrome) until layout diffs are under the threshold. Then run the EAS Maestro screenshot job and a physical-device check for shadows and fonts.
5. Product decisions to surface:
   - Android `minSdkVersion` 29 (keeps the 96 inset shadows) vs a flat fallback on Android 7–9.
   - The iOS substitutes for the 2 filters.
   - Whether the sheet should match web timing or native gesture physics.
6. Optional: SDK 58 / RN 0.88 upgrade, for unprefixed `backgroundImage` and newer Reanimated. Not required for fidelity.

### Gaps
- No measured performance data for ~126 `boxShadow`s on low-end Android was found. Profile on device early, with a list screen of shadowed rows.
- The share of the app's Android users on API 24–28 is unknown. It is needed to decide minSdk 29.
