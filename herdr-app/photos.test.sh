#!/usr/bin/env bash
# Tests for photos.sh: what is photographed, in which code and theme. Run: bash herdr-app/photos.test.sh
# photos.fixture.sh has the rest of its parts and what they share. What it takes from this folder or stands in for is
# named here, so a change to one still runs a suite: photos-demo.mjs, settle.mjs, stand-ins.mjs, windows.mjs, make-layout.mjs, try.sh.
. "$(dirname "$0")/photos.fixture.sh" || exit 1

touch "$LOG.no-shot"
if out="$(PHOTOS_SCREEN=1 photos after sidebar)" || grep -q '^do tab.select' "$LOG" ||
    [[ "$out" != *"the first frame never settled before tab selection"* ]]; then
  fail "the Mac waits for the first settled frame before selecting a tab"
fi
rm "$LOG.no-shot"

out="$(photos before sidebar)" || fail "before exits 0: $out"
check "$(ls "$mine/before")" "$(for s in open-home rail-home; do for z in 1920x1080 1920x2160; do for t in dark light; do echo "$s-$z-$t.png"; done; done; done)" \
  "a screen is taken in the setups that show it, at both sizes, dark and light"
check "$(grep -aoE "light|dark" "$mine/before/open-home-1920x2160-light.png")" light "each photo is taken in its own theme"
check "$(grep -c '^on main' "$LOG") $(grep -c 'my edit' "$LOG")" "1 0" "before is the code on main, even after an edit, copied once for both sizes"
check "$(grep -o 'direction [a-z]*' "$LOG" | tr '\n' ' ')" "direction right direction down " "Home goes on the right half of the wide window and the bottom of the tall one"

check "$(grep '^theme' "$LOG" | sort -u)" "theme on main" "before is drawn in the themes on main too"
case "$out" in *"no room"*) fail "a window at the size asked for says nothing: $out" ;; *) pass "a window at the size asked for says nothing" ;; esac

photos after changes >/dev/null
check "$(grep -c 'my edit' "$LOG")" 1 "after is this checkout as it is"
check "$(grep '^theme' "$LOG" | sort -u)" "theme my theme" "after is drawn in this checkout's themes"
check "$(ls "$mine/after" | wc -l | tr -d ' ')$(ls "$mine/before" | wc -l | tr -d ' ')" 48 "after leaves the before set alone"
photos after changes docs >/dev/null
check "$(grep -oE 'tab.new|tab.close --id tb9|child [a-z]+' "$LOG" | tr '\n' ' ')" "tab.new tab.close --id tb9 child changes tab.new tab.close --id tb9 child changes " \
  "a scene looks the same alone: Docs' tab is gone before the Changes one, whatever order they were asked in"
check "$(grep -oE 'tab.select --id tb[0-9]+|child [a-z]+' "$LOG" | grep -B1 child | grep -v '^--' | tr '\n' ' ')" "tab.select --id tb3 child changes tab.select --id tb3 child changes " \
  "Changes is beside a session in a repo, and not HQ, whose folder has none"
photos few home none >/dev/null
check "$(grep -oE '^sessions .*' "$LOG" | tr '\n' ' ')$(ls "$mine/few" | tr '\n' ' ')" \
  "sessions start few sessions end undefined home-dark.png home-light.png index.html none-dark.png none-light.png " \
  "the set with next to nothing has a session with no HQ, and then none"
rm -rf "${mine:?}/few"
photos after files >/dev/null
check "$(ls "$mine/after" | sed 's/-.*//' | sort -u)" files "a new run replaces the last set"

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

out="$(photos after files)"
case "$out" in *"run before again"*) fail "after a before set of the same main says nothing: $out" ;; *) pass "after a before set of the same main says nothing" ;; esac
git commit -qm "chore: move on" --allow-empty && git update-ref refs/remotes/origin/main HEAD
out="$(photos after files)"
case "$out" in *"run before again"*) pass "after a rebase, after says the before set is out of date" ;; *) fail "a stale before set: $out" ;; esac

touch "$LOG.short"
check "$(photos after files | grep 'no room')" "photos.sh: the 1920x2160 photos are 1920x1080, since this screen has no room for more" \
  "a window cut to fit the screen is said once, for the size it happened to"
rm "$LOG.short"

exit "$failed"
