#!/usr/bin/env bash
# Tests for photos.sh: what's kept when a run fails, and where the photos go. Run: bash herdr-app/photos-saves.test.sh
# photos.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/photos.fixture.sh" || exit 1

photos after files >/dev/null
last="$(cat "$mine/after"/* | cksum)"
photos before changes >/dev/null
touch "$LOG.no-copy"
faults="$bad"
if out="$(photos after changes)"; then fail "a failed copy exits 1: $out"; fi
check "$(cat "$mine/after"/* | cksum) $(ls "$mine" | tr '\n' ' ')" "$last after base before checkout " "photos that can't be saved leave the last set as it was"
rm "$LOG.no-copy"
printf '/after' > "$LOG.no-move"
if out="$(photos after changes)"; then fail "a set that can't be moved exits 1: $out"; fi
check "$(cat "$mine/after"/* | cksum) $(ls "$mine" | tr '\n' ' ')" "$last after base before checkout " "and so does a set that can't be put in its place"
faults=""
mv "$mine/after" "$mine/.after.old"
touch "$LOG.no-shot"
photos after files >/dev/null
check "$(cat "$mine/after"/* 2>/dev/null | cksum)" "$last" "a set left aside by a run that was killed comes back, even when the next one fails"
rm "$LOG.no-shot"

touch "$LOG.no-shot"
if out="$(photos after changes)"; then fail "a photo that fails stops the run"; fi
check "$(ls "$mine/after" | sed 's/-.*//' | sort -u)" files "a run that fails keeps the last set"
rm "$LOG.no-shot"
touch "$LOG.no-light"; mkdir "$tmp/also"
if out="$(PHOTOS_ALSO="$tmp/also" photos after changes)"; then fail "a second photo that fails stops the run"; fi
check "$(ls "$tmp/also")" changes-1920x1080-dark.png "PHOTOS_ALSO gets the photos a run took before it failed"
rm "$LOG.no-light"

mkdir -p "$sets/gone/before"; printf '%s\n' "$tmp/no-such-worktree" > "$sets/gone/checkout"
photos after files >/dev/null
[ ! -e "$sets/gone" ] && [ -d "$mine/before" ] && pass "the set of a worktree that is gone is cleared" || fail "sets left: $(ls "$sets")"
[ ! -e "$work" ] && pass "the working folder is gone afterwards" || fail "the working folder is left"

out="$(photos before sidebr)" && fail "a wrong screen name exits 1"
case "$out" in *"no screen called sidebr"*) pass "a wrong screen name is named, before any window opens" ;; *) fail "wrong name: $out" ;; esac
check "$(cat "$LOG")" "" "and nothing was opened for it"

spaced="$tmp/My Projects/photos-test-$$"
mkdir -p "$tmp/My Projects" && cp -R "$repo" "$spaced"
: > "$LOG"
if out="$(bash "$spaced/herdr-app/photos.sh" after files 2>&1)"; then
  check "$(grep -c 'my edit' "$LOG") $(grep -c '^up' "$LOG")" "1 2" "a space in the checkout's path is part of it, and the second window copies no mods"
else
  fail "a checkout with a space in its path: $out"
fi

node "$here/photos-demo.mjs" "$tmp/demo" && [ "$(command git -C "$tmp/demo/Developer/shop" status --porcelain | wc -l | tr -d ' ')" = 5 ] &&
  pass "the demo repo has five changes in it" || fail "the demo home: $(ls -R "$tmp/demo" | head)"
if command -v cygpath >/dev/null 2>&1; then
  local_data="$(cd "$tmp" && USERPROFILE="$(cygpath -w "$tmp/demo")" powershell.exe -NoProfile -NonInteractive -Command '[Environment]::GetFolderPath("LocalApplicationData")' | tr -d '\r')"
  check "$local_data" "$(cygpath -w "$tmp/demo/AppData/Local")" "PowerShell can keep its cache in the demo home"
fi

exit "$failed"
