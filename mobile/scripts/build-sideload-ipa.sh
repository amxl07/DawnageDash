#!/usr/bin/env bash
# Build a Dawnage .ipa for AltStore Classic / SideStore, which re-sign it on the iPhone with a free Apple ID.
# CI ONLY (.github/workflows/ios-sideload.yml on GitHub's macos-26 runner). Expo SDK 57 needs Xcode 26.4+,
# which the owner's 2015 iMac (macOS 12, Xcode 14.2 at most) cannot run: never build natively there.
#
# Steps: npm ci -> expo prebuild (iOS) -> pod install -> unsigned xcodebuild archive -> ad-hoc sign each
# framework, extension and the app (AltStore reads entitlements from the signature) -> Payload/ -> .ipa.
# See mobile/docs/ios-sideload.md.
#
# Env: SIDELOAD_BUILD_NUMBER (required, positive integer), EXPO_PUBLIC_SUPABASE_URL and
# EXPO_PUBLIC_SUPABASE_ANON_KEY (required unless SIDELOAD_ALLOW_UNCONFIGURED=1), EXPO_PUBLIC_PRIVACY_URL,
# EXPO_PUBLIC_DESIGN, EXPO_PUBLIC_SENTRY_DSN (optional), SIDELOAD_OUT (default mobile/build-sideload).
set -euo pipefail

fail() { echo "::error::$*" >&2; exit 1; }

[ "${CI:-}" = "true" ] || fail "build-sideload-ipa.sh runs only in CI (CI=true). Never build iOS natively on the iMac."
[ "$(uname -s)" = "Darwin" ] || fail "macOS is required."
command -v xcodebuild >/dev/null || fail "xcodebuild not found."

cd "$(dirname "$0")/.."
export APP_VARIANT=preview SIDELOAD=1
[[ "${SIDELOAD_BUILD_NUMBER:-}" =~ ^[1-9][0-9]*$ ]] || fail "SIDELOAD_BUILD_NUMBER must be a positive integer."
[ -z "${EXPO_PUBLIC_UI_GALLERY:-}" ] || fail "EXPO_PUBLIC_UI_GALLERY must be unset for an installable build."

unconfigured=0
if [ -z "${EXPO_PUBLIC_SUPABASE_URL:-}" ] || [ -z "${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}" ]; then
  [ "${SIDELOAD_ALLOW_UNCONFIGURED:-}" = "1" ] \
    || fail "EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are required (repository secrets)."
  unconfigured=1
  echo "::warning::Supabase URL or anon key missing: building an UNCONFIGURED .ipa for a pipeline check. It opens on 'Missing configuration' and is never released."
fi

OUT="${SIDELOAD_OUT:-$PWD/build-sideload}"
rm -rf "$OUT"
mkdir -p "$OUT"
LOG="$OUT/xcodebuild.log"
echo "== $(xcodebuild -version | tr '\n' ' ')"

echo "== npm ci"
npm ci --no-audit --no-fund

echo "== expo prebuild (SDK 57 recreates ios/ by default)"
npx expo prebuild --platform ios --no-install

echo "== pod install"
(cd ios && pod install)

shopt -s nullglob
workspaces=(ios/*.xcworkspace)
[ "${#workspaces[@]}" -eq 1 ] || fail "Expected one ios/*.xcworkspace, found ${#workspaces[@]}."
WORKSPACE="${workspaces[0]}"
SCHEME="$(basename "$WORKSPACE" .xcworkspace)"
ARCHIVE="$OUT/$SCHEME.xcarchive"

echo "== xcodebuild archive ($SCHEME, Release, unsigned); log: $LOG"
if ! xcodebuild archive -workspace "$WORKSPACE" -scheme "$SCHEME" -configuration Release \
    -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" > "$LOG" 2>&1; then
  echo "---- xcodebuild error: lines ----"
  grep -E "error:|\*\* ARCHIVE FAILED \*\*" "$LOG" | sort -u | head -80 || true
  echo "---- last 40 log lines ----"
  tail -40 "$LOG"
  fail "xcodebuild archive failed (full log in the xcodebuild-log artifact)."
fi

apps=("$ARCHIVE"/Products/Applications/*.app)
[ "${#apps[@]}" -eq 1 ] || fail "Expected one .app in the archive, found ${#apps[@]}."
APP="${apps[0]}"
[ -f "$APP/main.jsbundle" ] || fail "main.jsbundle is missing from $APP."

# Product name (Foo.app / Bar.appex) -> its generated .entitlements file, from the build settings.
xcodebuild -workspace "$WORKSPACE" -scheme "$SCHEME" -configuration Release -sdk iphoneos \
  -showBuildSettings -json > "$OUT/build-settings.json" 2>/dev/null
entitlements_for() {
  python3 - "$OUT/build-settings.json" "$1" <<'PY'
import json, os, sys
settings, product = sys.argv[1], sys.argv[2]
for target in json.load(open(settings)):
    s = target.get('buildSettings', {})
    if s.get('FULL_PRODUCT_NAME') == product and s.get('CODE_SIGN_ENTITLEMENTS'):
        path = s['CODE_SIGN_ENTITLEMENTS']
        print(path if os.path.isabs(path) else os.path.join(s.get('SRCROOT', ''), path))
        break
PY
}
sign() { codesign --force --sign - --timestamp=none --generate-entitlement-der "$@"; }
sign_bundle() { # bundle, required(1|0)
  local bundle="$1" entitlements
  entitlements="$(entitlements_for "$(basename "$bundle")")"
  if [ -n "$entitlements" ] && [ -f "$entitlements" ]; then
    plutil -lint "$entitlements" >/dev/null || fail "$entitlements is not a valid plist."
    # shellcheck disable=SC2016 # a literal "$(" means an unexpanded build-setting variable
    if grep -qF '$(' "$entitlements"; then fail "$entitlements still contains an unexpanded \$(...) variable."; fi
    echo "   signing $(basename "$bundle") with $(basename "$entitlements")"
    sign --entitlements "$entitlements" "$bundle"
  else
    [ "$2" = 0 ] || fail "No entitlements file found for $(basename "$bundle")."
    echo "   signing $(basename "$bundle") (no entitlements)"
    sign "$bundle"
  fi
}

echo "== ad-hoc signing (frameworks, then extensions, then the app)"
for item in "$APP"/Frameworks/*.framework "$APP"/Frameworks/*.dylib; do sign "$item"; done
for extension in "$APP"/PlugIns/*.appex; do
  for item in "$extension"/Frameworks/*.framework "$extension"/Frameworks/*.dylib; do sign "$item"; done
  sign_bundle "$extension" 0
done
sign_bundle "$APP" 1
codesign --verify --deep --strict "$APP" || fail "Signature verification failed."

plist() { /usr/libexec/PlistBuddy -c "Print :$2" "$1/Info.plist"; }
VERSION="$(plist "$APP" CFBundleShortVersionString)"
BUILD="$(plist "$APP" CFBundleVersion)"
[ "$BUILD" = "$SIDELOAD_BUILD_NUMBER" ] || fail "CFBundleVersion is $BUILD, expected $SIDELOAD_BUILD_NUMBER."
[ "$(plist "$APP" CFBundleIdentifier)" = "com.dawnage.app.preview" ] || fail "Unexpected bundle identifier."

if [ "$unconfigured" = 0 ]; then
  # The bundle must carry the backend host. Only the host is printed, never the key.
  host="$(python3 -c 'import os, urllib.parse; print(urllib.parse.urlparse(os.environ["EXPO_PUBLIC_SUPABASE_URL"]).hostname or "")')"
  [ -n "$host" ] || fail "EXPO_PUBLIC_SUPABASE_URL has no host."
  grep -q -F "$host" "$APP/main.jsbundle" || fail "The Supabase host is not in main.jsbundle."
  echo "== main.jsbundle contains the Supabase host ($host)"
fi

NAME="Dawnage-$VERSION-$BUILD"
[ "$unconfigured" = 0 ] || NAME="$NAME-unconfigured"
STAGE="$(mktemp -d)"
mkdir "$STAGE/Payload"
cp -R "$APP" "$STAGE/Payload/"
(cd "$STAGE" && zip -qry "$OUT/$NAME.ipa" Payload)
rm -rf "$STAGE"

{
  for bundle in "$APP" "$APP"/PlugIns/*.appex; do
    echo "## $(basename "$bundle"): $(plist "$bundle" CFBundleIdentifier) $(plist "$bundle" CFBundleShortVersionString 2>/dev/null || true) ($(plist "$bundle" CFBundleVersion 2>/dev/null || true))"
    codesign -d --entitlements :- "$bundle" 2>/dev/null || echo "(no entitlements)"
    echo
  done
} > "$OUT/entitlements.txt"
cat "$OUT/entitlements.txt"

echo "== $OUT/$NAME.ipa ($(du -h "$OUT/$NAME.ipa" | cut -f1))"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "ipa=$NAME.ipa" >> "$GITHUB_OUTPUT"
  echo "unconfigured=$unconfigured" >> "$GITHUB_OUTPUT"
fi
