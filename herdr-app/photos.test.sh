#!/usr/bin/env bash
# Tests for photos.sh. Run: bash herdr-app/photos.test.sh
# Each case runs a copy of it in a throwaway checkout, with a try.sh and a
# herdr-app that only write down what they were asked and what code was there.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp" "/tmp/photos-photos-test-$$"' EXIT
failed=0
fail() { printf 'FAIL  %s\n' "$1"; failed=1; }
pass() { printf 'ok    %s\n' "$1"; }
check() { if [ "$1" = "$2" ]; then pass "$3"; else fail "$3: got $(printf '%s' "$1" | tr '\n' ' ') and not $(printf '%s' "$2" | tr '\n' ' ')"; fi; }

export XDG_STATE_HOME="$tmp/state" LOG="$tmp/log" PHOTOS_NO_WAIT=1
repo="$tmp/photos-test-$$"
mkdir -p "$repo/herdr-app/mods/tc-side" "$tmp/bin" "$tmp/home/.config/herdr-app"
export HOME="$tmp/home"
cp "$here/photos.sh" "$here/photos-demo.mjs" "$repo/herdr-app/"
printf '{}\n' > "$repo/herdr-app/mods/tc-side/mod.json"
mkdir -p "$repo/herdr-app/themes" "$repo/fonts/allo-tt" "$repo/fonts/libron"
printf 'font\n' | tee "$repo/fonts/allo-tt/Demo.ttf" > "$repo/fonts/libron/Reading.ttf"
printf 'on main\n' > "$repo/herdr-app/themes/ours.json"
printf 'on main\n' > "$repo/herdr-app/mods/tc-side/main.js"
printf 'console.log("{}");\n' > "$repo/herdr-app/make-layout.mjs"

cat > "$repo/herdr-app/try.sh" <<'S'
#!/usr/bin/env bash
cmd="$1" dir="$2"; shift 2
case "$cmd" in
  up) mkdir -p "$dir/home/layouts"; printf '{}\n' > "$dir/home/settings.json"; printf '{}\n' > "$dir/home/layouts/tc.json"
      printf 'up %s\n' "$TRY_SIZE" >> "$LOG"
      printf '%s\n' "${TRY_SIZE#*x}" > "$dir/tall"
      for mod in "$@"; do cat "$mod/main.js" >> "$LOG"; done ;;
  shot) [ ! -f "$LOG.no-shot" ] || exit 1
        printf 'theme %s\n' "$(cat "$dir/home/themes/ours.json")" >> "$LOG"
        # A PNG's first bytes, 1920 wide and as tall as asked unless the screen is short.
        tall="$(cat "$dir/tall")"
        [ ! -f "$LOG.short" ] || tall=1080
        printf '\211PNG\r\n\032\n\0\0\0\rIHDR\0\0\007\200\0\0' > "$1"
        printf "\\$(printf %03o $((tall / 256)))\\$(printf %03o $((tall % 256)))" >> "$1"
        jq -r .appearance "$dir/home/settings.json" >> "$1" ;;
esac
S
cat > "$tmp/bin/herdr-app" <<'S'
#!/usr/bin/env bash
agent() { printf '{"id":"tb%s","terminals":[{"name":"%s","pane":"p%s","status":"idle"}]}' "$1" "$2" "$1"; }
case "$1" in
  --version) echo "herdr-app 0.1.21" ;;
  ls) printf '{"spaces":[{"tabs":[%s,%s,%s,%s]}]}\r\n' "$(agent 1 hq)" "$(agent 2 a)" "$(agent 3 b)" "$(agent 4 c)" ;;
  do) printf 'do %s\n' "${*:2}" >> "$LOG"; echo '{"ok":true,"pane":"p9","tab":"tb9"}' ;;
esac
S
chmod +x "$repo/herdr-app/try.sh" "$tmp/bin/herdr-app"
export PATH="$tmp/bin:$PATH"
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
photos after files >/dev/null
check "$(ls "$mine/after" | sed 's/-.*//' | sort -u)" files "a new run replaces the last set"

out="$(photos after files)"
case "$out" in *"run before again"*) fail "after a before set of the same main says nothing: $out" ;; *) pass "after a before set of the same main says nothing" ;; esac
git commit -qm "chore: move on" --allow-empty && git update-ref refs/remotes/origin/main HEAD
out="$(photos after files)"
case "$out" in *"run before again"*) pass "after a rebase, after says the before set is out of date" ;; *) fail "a stale before set: $out" ;; esac

touch "$LOG.short"
check "$(photos after files | grep 'no room')" "photos.sh: the 1920x2160 photos are 1920x1080, since this screen has no room for more" \
  "a window cut to fit the screen is said once, for the size it happened to"
rm "$LOG.short"

mkdir -p "/tmp/photos-photos-test-$$"; printf '%s\n' "$$" > "/tmp/photos-photos-test-$$/pid"
out="$(photos after files)" && fail "a second run at once exits 1"
[ -f "/tmp/photos-photos-test-$$/pid" ] && [ ! -s "$LOG" ] && case "$out" in *"another run"*"process $$"*) true ;; *) false ;; esac &&
  pass "a second run at once stops, and leaves the first one's folder and window alone" || fail "a second run at once: $out"
printf '999999\n' > "/tmp/photos-photos-test-$$/pid"
photos after files >/dev/null && pass "a folder left by a run that was killed is cleared" || fail "a killed run's folder blocks the next one"

touch "$LOG.no-shot"
if out="$(photos after changes)"; then fail "a photo that fails stops the run"; fi
check "$(ls "$mine/after" | sed 's/-.*//' | sort -u)" files "a run that fails keeps the last set"
rm "$LOG.no-shot"

mkdir -p "$sets/gone/before"; printf '%s\n' "$tmp/no-such-worktree" > "$sets/gone/checkout"
photos after files >/dev/null
[ ! -e "$sets/gone" ] && [ -d "$mine/before" ] && pass "the set of a worktree that is gone is cleared" || fail "sets left: $(ls "$sets")"
[ ! -e "/tmp/photos-photos-test-$$" ] && pass "the working folder is gone afterwards" || fail "the working folder is left"

out="$(photos before sidebr)" && fail "a wrong screen name exits 1"
case "$out" in *"no screen called sidebr"*) pass "a wrong screen name is named, before any window opens" ;; *) fail "wrong name: $out" ;; esac
check "$(cat "$LOG")" "" "and nothing was opened for it"

node "$here/photos-demo.mjs" "$tmp/demo" && [ "$(command git -C "$tmp/demo/Developer/shop" status --porcelain | wc -l | tr -d ' ')" = 5 ] &&
  pass "the demo repo has five changes in it" || fail "the demo home: $(ls -R "$tmp/demo" | head)"

exit "$failed"
