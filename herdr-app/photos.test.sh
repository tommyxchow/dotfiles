#!/usr/bin/env bash
# Tests for photos.sh. Run: bash herdr-app/photos.test.sh
# Each case runs a copy of it in a throwaway checkout, with a try.sh and a
# herdr-app that only write down what they were asked and what code was there.
here="$(cd "$(dirname "$0")" && pwd)"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
work="/tmp/photos-photos-test-$$"
trap 'rm -rf "$tmp" "$work" "$work".run-*' EXIT
failed=0
fail() { printf 'FAIL  %s\n' "$1"; failed=1; }
pass() { printf 'ok    %s\n' "$1"; }
check() { if [ "$1" = "$2" ]; then pass "$3"; else fail "$3: got $(printf '%s' "$1" | tr '\n' ' ') and not $(printf '%s' "$2" | tr '\n' ' ')"; fi; }

export XDG_STATE_HOME="$tmp/state" LOG="$tmp/log" PHOTOS_NO_WAIT=1
repo="$tmp/photos-test-$$"
mkdir -p "$repo/herdr-app/mods/tc-side" "$tmp/bin" "$tmp/home/.config/herdr-app"
export HOME="$tmp/home"
cp -r "$here/photos.sh" "$here/photos-demo.mjs" "$here/settle.mjs" "$here/parts" "$here/shared" "$repo/herdr-app/"
printf '{}\n' > "$repo/herdr-app/mods/tc-side/mod.json"
mkdir -p "$repo/herdr-app/themes" "$repo/fonts/allo-tt" "$repo/fonts/libron"
printf 'font\n' | tee "$repo/fonts/allo-tt/Demo.ttf" > "$repo/fonts/libron/Reading.ttf"
printf 'on main\n' > "$repo/herdr-app/themes/ours.json"
printf 'on main\n' > "$repo/herdr-app/mods/tc-side/main.js"
printf 'console.log("{}");\n' > "$repo/herdr-app/make-layout.mjs"

# No window opens here, so none waits in line for one.
: > "$repo/herdr-app/windows.mjs"
cat > "$repo/herdr-app/try.sh" <<'S'
#!/bin/bash
cmd="$1" dir="$2"; shift 2
owner=""; [ ! -f "$dir/owner" ] || read -r owner < "$dir/owner"
[ -z "$owner" ] || [ "$owner" = "${RUN:-}" ] || printf '%s of the window of run %s\n' "$cmd" "$owner" >> "$LOG.crossed"
case "$cmd" in
  down) [ ! -f "$LOG.slow-down" ] || [ ! -d "$dir/home" ] || { rm -rf "${dir:?}"/*; echo "still answering after 10s"; exit 1; }
        [ ! -f "$LOG.no-down" ] || [ -z "$owner$(ls "$dir" 2>/dev/null)" ] || { echo "the core is still running"; exit 1; } ;;
  up) mkdir -p "$dir/home/layouts"; rm -f "$LOG.sessions"; printf '%s\n' "${RUN:-}" > "$dir/owner"; printf '{}\n' > "$dir/home/settings.json"; printf '{}\n' > "$dir/home/layouts/tc.json"
      printf 'up %s\n' "$TRY_SIZE" >> "$LOG"
      printf '%s\n' "${TRY_SIZE#*x}" > "$dir/tall"
      for mod in "$@"; do cat "$mod/main.js" >> "$LOG"; mkdir -p "$dir/home/mods/$(basename "$mod")/shared"; cp "$mod/main.js" "$dir/home/mods/$(basename "$mod")/"; done ;;
  shot) [ ! -f "$LOG.no-shot" ] || exit 1
        read -r look < "$dir/home/themes/ours.json"; printf 'theme %s\n' "$look" >> "$LOG"
        [ ! -f "$dir/home/mods/tc-side/own.js" ] || printf 'probed %s\n' "$(cat "$dir/home/mods/tc-side/own.js")" >> "$LOG"
        # A PNG's first bytes, 1920 wide and as tall as asked unless the screen is short.
        read -r tall < "$dir/tall"
        [ ! -f "$LOG.short" ] || tall=1080
        printf '\211PNG\r\n\032\n\0\0\0\rIHDR\0\0\007\200\0\0' > "$1"
        printf -v tall '\\%03o\\%03o' $((tall / 256)) $((tall % 256)); printf "$tall" >> "$1"
        jq -r .appearance "$dir/home/settings.json" >> "$1" ;;
esac
S
cat > "$repo/herdr-app/stand-ins.mjs" <<'S'
import { appendFileSync, writeFileSync } from "node:fs";
const [what, , , set] = process.argv.slice(2),
  names = set === "few" ? ["-"] : ["hq", "a", "b", "c"];
appendFileSync(process.env.LOG, `sessions ${what} ${set}\n`);
writeFileSync(`${process.env.LOG}.sessions`, what === "end" ? "" : names.map((name, i) => `${i + 1} ${name}\n`).join(""));
if (what === "start") console.log(`${names.length} t${names.length > 1 ? 3 : 1}`);
S
cat > "$tmp/bin/herdr-app" <<'S'
#!/bin/bash
case "$1" in
  --version) echo "herdr-app 0.1.21" ;;
  ls) printf '{"spaces":[{"tabs":['; sep=""
      [ ! -f "$LOG.sessions" ] || while read -r at name; do
        printf '%s{"id":"tb%s","terminals":[{"name":"%s","terminal":"t%s","pane":"p%s","status":"idle"}]}' "$sep" "$at" "$name" "$at" "$at"; sep=,
      done < "$LOG.sessions"
      printf ']}]}\r\n' ;;
  do) printf 'do %s\n' "${*:2}" >> "$LOG"; echo '{"ok":true,"pane":"p9","tab":"tb9"}' ;;
esac
S
# A full disk while the photos are saved: one gets there and the rest don't. And a
# folder that can't be moved, for which $LOG.no-move holds the last part of its new name.
for tool in cp mv mkdir; do printf '#!/bin/bash\nreal=%s\n' "$(command -v $tool)" > "$tmp/bin/$tool"; done
cat >> "$tmp/bin/cp" <<'S'
case "${!#}" in *herdr-photos*) [ ! -f "$LOG.no-copy" ] || { "$real" "$1" "${!#}"; echo "No space left" >&2; exit 1; } ;; esac
exec "$real" "$@"
S
cat >> "$tmp/bin/mv" <<'S'
[ ! -f "$LOG.no-move" ] || case "${!#}" in *"$(cat "$LOG.no-move")") rm "$LOG.no-move"; exit 1 ;; esac
exec "$real" "$@"
S
# And a run that waits, between its look for others and its first folder, until the other one is there too or over.
cat >> "$tmp/bin/mkdir" <<'S'
[ -z "${RUN:-}" ] || case "${!#}" in /tmp/photos-*/home)
  other=a; [ "$RUN" = b ] || other=b
  : > "$LOG.there-$RUN"
  end=$((SECONDS + 60)); until [ -e "$LOG.there-$other" ] || [ -e "$LOG.over-$other" ] || [ "$SECONDS" -ge "$end" ]; do sleep 0.05; done ;;
esac
exec "$real" "$@"
S
chmod +x "$repo/herdr-app/try.sh" "$tmp/bin"/*
export PATH="$tmp/bin:$PATH"
[ "$(command -v cp)" = "$tmp/bin/cp" ] || { echo "FAIL  the fake commands aren't the ones found, so nothing ran" >&2; exit 1; }
git() { command git -C "$repo" -c user.name=t -c user.email=t@example.com -c commit.gpgsign=false -c core.autocrlf=false "$@"; }
git init -q -b main && git add . && git commit -qm "chore: start" && git update-ref refs/remotes/origin/main HEAD
printf 'my edit\n' > "$repo/herdr-app/mods/tc-side/main.js"
printf 'my theme\n' > "$repo/herdr-app/themes/ours.json"

photos() { : > "$LOG"; bash "$repo/herdr-app/photos.sh" "$@" 2>&1; }
sets="$tmp/state/herdr-photos"
mine="$sets/photos-test-$$"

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
rm -rf "${mine:?}/heavy"

out="$(photos after files)"
case "$out" in *"run before again"*) fail "after a before set of the same main says nothing: $out" ;; *) pass "after a before set of the same main says nothing" ;; esac
git commit -qm "chore: move on" --allow-empty && git update-ref refs/remotes/origin/main HEAD
out="$(photos after files)"
case "$out" in *"run before again"*) pass "after a rebase, after says the before set is out of date" ;; *) fail "a stale before set: $out" ;; esac

touch "$LOG.short"
check "$(photos after files | grep 'no room')" "photos.sh: the 1920x2160 photos are 1920x1080, since this screen has no room for more" \
  "a window cut to fit the screen is said once, for the size it happened to"
rm "$LOG.short"

mkdir -p "$work"; : > "$work/theirs"; : > "$work.run-$$"
out="$(photos after files)" && fail "a second run at once exits 1"
[ -f "$work/theirs" ] && [ -f "$work.run-$$" ] && [ ! -s "$LOG" ] && case "$out" in *"another run"*"process $$"*) true ;; *) false ;; esac &&
  pass "a second run at once stops, and leaves the first one's folder and window alone" || fail "a second run at once: $out"
rm "$work.run-$$"; : > "$work.run-999999"
photos after files >/dev/null && [ ! -e "$work.run-999999" ] && pass "what a run that was killed left is cleared" || fail "a killed run's folder blocks the next one"

# Started together, neither can see the other's window yet.
: > "$LOG"
for run in a b; do
  { RUN="$run" bash "$repo/herdr-app/photos.sh" after files > "$tmp/$run.out" 2>&1; : > "$LOG.over-$run"; } &
done
wait
# One that broke off in the other's way would look the same as one that waited, so each says it's done or that it's the second.
if [ ! -e "$LOG.crossed" ] && grep -q '^4 photos' "$tmp/a.out" "$tmp/b.out" &&
  [ "$(grep -l -e '^4 photos' -e 'another run is taking' "$tmp/a.out" "$tmp/b.out" | wc -l)" -eq 2 ]; then
  pass "of two runs started together, neither touches the other's window"
else
  fail "two runs at once: $(cat "$LOG.crossed" "$tmp/a.out" "$tmp/b.out" 2>&1 | head -n 6 | tr '\n' ' ')"
fi
rm -f "$LOG.crossed"

# What down needs to end a window is in the folder.
touch "$LOG.no-down"
if out="$(photos after files)"; then fail "a window that doesn't close exits 1"; fi
case "$out" in *"the core is still running"*) [ -d "$work/home/try" ] ;; *) false ;; esac &&
  pass "a window that doesn't close is said, and its folder stays" || fail "a window that doesn't close: $out, $(ls "$work" 2>&1)"
if out="$(photos after files)"; then fail "a run after one that didn't close exits 1"; fi
[ -d "$work/home/try" ] && ! grep -q '^up' "$LOG" && pass "the next run opens nothing while it still doesn't" || fail "the next run: $out"
rm "$LOG.no-down"
photos after files >/dev/null && [ ! -e "$work" ] && [ -z "$(ls "$work".run-* 2>/dev/null)" ] && pass "and clears it once it does" || fail "the folder is left after it closes"

touch "$LOG.slow-down"
out="$(photos after files)" && pass "a window that was only slow to close stops nothing" || fail "a slow close: $out"
rm "$LOG.slow-down"

last="$(cat "$mine/after"/* | cksum)"
photos before changes >/dev/null
touch "$LOG.no-copy"
if out="$(photos after changes)"; then fail "a failed copy exits 1: $out"; fi
check "$(cat "$mine/after"/* | cksum) $(ls "$mine" | tr '\n' ' ')" "$last after base before checkout " "photos that can't be saved leave the last set as it was"
rm "$LOG.no-copy"
printf '/after' > "$LOG.no-move"
if out="$(photos after changes)"; then fail "a set that can't be moved exits 1: $out"; fi
check "$(cat "$mine/after"/* | cksum) $(ls "$mine" | tr '\n' ' ')" "$last after base before checkout " "and so does a set that can't be put in its place"
mv "$mine/after" "$mine/.after.old"
touch "$LOG.no-shot"
photos after files >/dev/null
check "$(cat "$mine/after"/* 2>/dev/null | cksum)" "$last" "a set left aside by a run that was killed comes back, even when the next one fails"
rm "$LOG.no-shot"

touch "$LOG.no-shot"
if out="$(photos after changes)"; then fail "a photo that fails stops the run"; fi
check "$(ls "$mine/after" | sed 's/-.*//' | sort -u)" files "a run that fails keeps the last set"
rm "$LOG.no-shot"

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

exit "$failed"
