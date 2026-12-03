#!/bin/bash
# Builds CalmicAudio.driver (a renamed BlackHole) into build/macos-driver/.
# Runs on macOS with Xcode. electron-builder then puts it inside Calmic.app, and the
# .pkg installer copies it to /Library/Audio/Plug-Ins/HAL (build/pkg-scripts/postinstall).
#
# Signing: set CALMIC_MAC_SIGN_IDENTITY to a "Developer ID Application" identity for
# release builds. Without it the driver is ad-hoc signed, which is fine for testing.
set -euo pipefail

BLACKHOLE_TAG="v0.7.1"
BUNDLE_ID="com.calmic.audio.driver"
# Calmic's own plug-in factory ID, so it never clashes with an installed BlackHole.
FACTORY_UUID="dba2e332-db0d-4a43-90cb-68725b81b4a4"
BLACKHOLE_FACTORY_UUID="e395c745-4eea-4d94-bb92-46224221047c"

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
WORK="$HERE/.work"
OUT="$ROOT/build/macos-driver"

rm -rf "$WORK" "$OUT"
mkdir -p "$WORK" "$OUT"

echo "Fetching BlackHole $BLACKHOLE_TAG"
git clone --quiet --depth 1 --branch "$BLACKHOLE_TAG" https://github.com/ExistentialAudio/BlackHole.git "$WORK/BlackHole"
cd "$WORK/BlackHole"

# Calmic settings first, so BlackHole's #ifndef defaults are skipped.
cat "$HERE/calmic-driver-config.h" BlackHole/BlackHole.c > BlackHole/BlackHole.calmic.c
mv BlackHole/BlackHole.calmic.c BlackHole/BlackHole.c

echo "Building (universal: arm64 + x86_64)"
xcodebuild \
  -quiet \
  -project BlackHole.xcodeproj \
  -configuration Release \
  -target BlackHole \
  CONFIGURATION_BUILD_DIR="$WORK/build" \
  PRODUCT_BUNDLE_IDENTIFIER="$BUNDLE_ID" \
  ARCHS="arm64 x86_64" \
  ONLY_ACTIVE_ARCH=NO \
  CODE_SIGNING_ALLOWED=NO

DRIVER="$OUT/CalmicAudio.driver"
mv "$WORK/build/BlackHole.driver" "$DRIVER"

PLIST="$DRIVER/Contents/Info.plist"
sed -i '' "s/$BLACKHOLE_FACTORY_UUID/$FACTORY_UUID/g" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleName Calmic Audio" "$PLIST" 2>/dev/null || true

if [ -n "${CALMIC_MAC_SIGN_IDENTITY:-}" ]; then
  echo "Signing with $CALMIC_MAC_SIGN_IDENTITY"
  codesign --force --deep --options runtime --timestamp --sign "$CALMIC_MAC_SIGN_IDENTITY" "$DRIVER"
else
  echo "Ad-hoc signing (set CALMIC_MAC_SIGN_IDENTITY for release builds)"
  codesign --force --deep --sign - "$DRIVER"
fi

rm -rf "$WORK"
echo "Built $DRIVER"
