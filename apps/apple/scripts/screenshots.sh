#!/usr/bin/env bash
# Runs the UI journey on several simulators and exports the screenshots to
# docs/screenshots/ios/. Needs Xcode 27 (uses xcresulttool)
# and a Scape server seeded with the dev accounts (make build seed up).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=../../docs/screenshots/ios
mkdir -p "$OUT"
DEVICES=${DEVICES:-"iPhone 17 Pro|iPhone 17 Pro Max|iPhone 16e|iPad Pro 13-inch (M5)|iPad mini (A17 Pro)"}
IFS='|' read -ra LIST <<< "$DEVICES"
for d in "${LIST[@]}"; do
  echo "== $d"
  bundle="build/ui-$(echo "$d" | tr -cd '[:alnum:]').xcresult"
  rm -rf "$bundle"
  TEST_RUNNER_SCAPE_TEST_SERVER="${SCAPE_TEST_SERVER:-http://localhost:8080}" xcodebuild test -project Scape.xcodeproj -scheme Scape -destination "platform=iOS Simulator,name=$d" \
    -only-testing:ScapeUITests/ScapeUITests/testSignInBrowseAndPlay -resultBundlePath "$bundle" | tail -5 || true
  xcrun xcresulttool export attachments --path "$bundle" --output-path "$OUT/$(echo "$d" | tr ' ' '-')" || true
done
echo "Screenshots in $OUT"
