#!/usr/bin/env bash
# Tests for photos.sh: the sets with next to nothing and with parts alone, and one theme alone. Run: bash herdr-app/photos-sets.test.sh
. "$(dirname "$0")/photos.fixture.sh" || exit 1

photos few home none >/dev/null
check "$(grep -oE '^sessions .*' "$LOG" | tr '\n' ' ')$(ls "$mine/few" | tr '\n' ' ')" \
  "sessions start few sessions end undefined home-dark.png home-light.png index.html none-dark.png none-light.png " \
  "the set with next to nothing has a session with no HQ, and then none"
rm -rf "${mine:?}/few"
photos heavy docs home >/dev/null
check "$(ls "$mine/heavy" | tr '\n' ' ')$(grep '^probed' "$LOG" | sort -u)" "docs-dark.png docs-light.png home-dark.png home-light.png index.html probed my edit" \
  "a set of parts takes the scenes named, of this checkout with the probe in, and writes their page"
check "$(photos heavy nowhere | grep -c 'no scene called nowhere')" 1 "a scene there isn't is said"
photos heavy docs --dark >/dev/null
check "$(ls "$mine/heavy" | tr '\n' ' ')$(grep -c 'docs-light' "$mine/heavy/index.html")" "docs-dark.png home-dark.png home-light.png index.html 0" \
  "dark alone leaves no older light photo of what it took, on the page either"
rm -rf "${mine:?}/heavy"
photos after --dark files >/dev/null
check "$(ls "$mine/after" | tr '\n' ' ')" "files-1920x1080-dark.png files-1920x2160-dark.png " "--dark takes a screen in dark alone, at both sizes"

exit "$failed"
