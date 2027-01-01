#!/usr/bin/env bash
# Tests for try.sh: what the window takes, how it closes by itself, and its layouts. Run: bash herdr-app/try-settings.test.sh
# try.fixture.sh has the rest of its parts and what they share. What it takes from this folder is named here, so a change
# to one still runs a suite: badge.mjs, look.mjs.
. "$(dirname "$0")/try.fixture.sh" || exit 1

TRY_GITHUB=1 TRY_SIZE=1920x2160 try up "$dir" >/dev/null 2>&1
if [ "$(cat "$tmp/app-github")" = "|FAKE-TOKEN" ] && [ "$(cat "$tmp/app-core")" = "$(cat "$dir/core")|" ]; then
  pass "TRY_GITHUB=1 leaves a private window the person's GitHub sign-in"
else
  fail "TRY_GITHUB: sign-in $(cat "$tmp/app-github"), app got $(cat "$tmp/app-core")"
fi
try down "$dir" >/dev/null 2>&1
try up "$dir" >/dev/null 2>&1
if grep -q '1920.0,2160.0' "$home/window.json"; then
  pass "TRY_SIZE sets the window's size, which it keeps until the next one"
else
  fail "TRY_SIZE: $(cat "$home/window.json")"
fi
try down "$dir" >/dev/null 2>&1
CLAUDECODE=1 CLAUDE_PID=4242 try up "$dir" >/dev/null 2>&1
if grep -qx 'CLAUDE_PID=4242' "$tmp/state/herdr-core/$(cat "$dir/core")/started-by"; then
  pass "a window's own core has a note of the session that opened it"
else
  fail "who opened it: $(ls -R "$tmp/state/herdr-core" 2>&1)"
fi
try down "$dir" >/dev/null 2>&1

# What try-safe hands our scripts that run outside the window.
try up "$dir" >/dev/null 2>&1
if [ -s "$dir/core" ] && [ "$(cat "$home/mods/try-safe/core.js")" = "export const core = \"$(cat "$dir/core")\";" ]; then
  pass "a window has its own core's name"
else
  fail "no core's name in the window's home: $(cat "$home/mods/try-safe/core.js")"
fi
try down "$dir" >/dev/null 2>&1

# As idle.mjs leaves it.
opened="$(wc -l < "$tmp/opened")"
printf 1798138800 > "$dir/closed"
rm -f "$dir/used"
out="$(try shot "$dir" "$tmp/none.png" 2>&1)" && fail "a shot of a window that closed by itself works"
if printf '%s' "$out" | grep -q 'closed by itself at .*m, after 2 minutes unused.*try.sh up' && [ "$(printf '%s\n' "$out" | wc -l)" -eq 1 ] && [ ! -e "$dir/used" ]; then
  pass "a window that closed by itself says so, and how to open it again"
else
  fail "a window that closed by itself: $out"
fi
# As down leaves it for one that was open too long, with words after the time.
printf '1798138800 2 hours' > "$dir/closed"
out="$(try shot "$dir" "$tmp/none.png" 2>&1)"
if printf '%s' "$out" | grep -q 'closed by itself at .*m, after 2 hours\. Open it again'; then
  pass "and one that was open too long says that"
else
  fail "a window that was open too long: $out"
fi
# All of its answer is taken first: grep stops reading at the first match, which ends an up that has more to say.
out="$(try up "$dir" 2>&1)"
if printf '%s' "$out" | grep -q 'closed by itself' && [ ! -e "$dir/closed" ] && [ -e "$dir/used" ] && [ "$(wc -l < "$tmp/opened")" -gt "$opened" ] &&
  [ -f "$home/mods/try-safe/idle.mjs" ] && [ -f "$home/mods/try-safe/try.sh" ]; then
  pass "up opens it again, with what closes it two unused minutes later"
else
  fail "up after a window closed by itself: $(ls "$dir" "$home/mods/try-safe")"
fi
try down "$dir" >/dev/null 2>&1
opened="$(wc -l < "$tmp/opened")"
if out="$(TRY_SIZE='1920 by 2160' try up "$dir" 2>&1)" || [ "$(wc -l < "$tmp/opened")" != "$opened" ]; then
  fail "a TRY_SIZE that isn't one: $out"
else
  pass "a TRY_SIZE that isn't one opens no window"
fi

# With a Linux behind it, a window is judged from out here, also once it didn't answer. The judge here only says it looked.
cp "$home/settings.json" "$tmp/home-settings-kept"
printf '{ "font_size": 14, "wsl": "Tux" }\n' > "$home/settings.json"
TRY_LOOK=0.3 try up "$dir" >/dev/null 2>&1
printf 'import { appendFileSync } from "node:fs"; appendFileSync(process.env.HERDR_APP_HOME + "/judged", "x");\n' > "$home/mods/try-safe/idle.mjs"
judged() { rm -f "$home/judged"; local end=$((SECONDS + 20)); until [ -s "$home/judged" ]; do [ "$SECONDS" -lt "$end" ] || return 1; sleep 0.1; done; }
if judged && mv "$tmp/open" "$tmp/open-late" && sleep 1 && mv "$tmp/open-late" "$tmp/open" && judged; then
  pass "a window with a Linux behind is still judged after it didn't answer for a while"
else
  fail "nobody judges a window with a Linux behind: $(cat "$dir/idle.log" 2>/dev/null)"
fi
try down "$dir" >/dev/null 2>&1
cp "$tmp/home-settings-kept" "$home/settings.json"

mkdir -p "$tmp/demo"
TRY_FOLDER="$tmp/demo" try up "$dir" >/dev/null 2>&1
try wait "$dir" 30 >/dev/null 2>&1
if grep -q 'run .*/demo --label' "$tmp/hc.log"; then
  pass "TRY_FOLDER is where the private space's terminal starts"
else
  fail "TRY_FOLDER: hc got $(cat "$tmp/hc.log")"
fi
try down "$dir" >/dev/null 2>&1

# The person installed a broken panel since, so a home made again holds the same as the repo from the start.
dir5="$tmp/try5"
try up "$dir5" "$repo/mods/tc-changes" >/dev/null 2>&1 || fail "up in a folder of its own"
rm -rf "$tmp/try5/home"
cp "$repo/mods/tc-changes/main.js" "$tmp/main.kept"
printf 'broken\n' | tee "$src/mods/tc-changes/main.js" > "$repo/mods/tc-changes/main.js"
out="$(try up "$dir5" "$repo/mods/tc-changes" 2>&1)" && fail "a pass in a home that's gone counts for nothing: $out" ||
  pass "a pass in a home that's gone counts for nothing"
printf 'old\n' > "$src/mods/tc-changes/main.js"
cp "$tmp/main.kept" "$repo/mods/tc-changes/main.js"
try down "$dir5" >/dev/null 2>&1

# What keeps the window's links and copies in it, put in again by a later up but only once.
dir4="$tmp/try4"
printf '{ "children": [] }\n' > "$src/layouts/other.json"
mkdir -p "$src/layouts/.state" && printf '{ "theme": { "dark": "OLED" }, "sidebar": 480 }\n' > "$src/layouts/.state/tc.json"
printf '{ "layout:other": { "json": "1" }, "agents": { "main.js": "2" } }\n' > "$src/installed.json"
try up "$dir4" >/dev/null 2>&1 && try wait "$dir4" 30 >/dev/null 2>&1 && touch "$dir4/home/try-safe/copied.txt" && try down "$dir4" >/dev/null 2>&1 && try up "$dir4" >/dev/null 2>&1
if [ "$(jq -c '[[.children[].id], .link_handlers]' "$dir4/home/layouts/tc.json" | tr -d '\r')" = '[["sidebar","try-safe"],["tc-docs","try-safe"]]' ] &&
  [ "$(jq -c . "$dir4/home/settings.json" | tr -d '\r')" = '{"font_size":14,"copy_on_select":false,"clipboard_write":false}' ] &&
  [ "$(jq -c .terminal "$dir4/home/keys.json" | tr -d '\r')" = '{"ctrl-shift-v":"terminal.paste"}' ] &&
  [ "$(jq -r '.link_handlers[0]' "$dir4/home/layouts/other.json" | tr -d '\r')" = try-safe ] && [ ! -e "$dir4/home/try-safe/copied.txt" ] &&
  [ -f "$dir4/home/mods/try-safe/guard.js" ] && [ "$(cat "$src/settings.json")" = '{ "font_size": 14 }' ]; then
  pass "up keeps links and copies in the window, and leaves the person's own files alone"
else
  fail "up without the swap: $(cat "$dir4/home/layouts/tc.json" "$dir4/home/settings.json" "$dir4/home/keys.json" 2>&1)"
fi
[ "$(jq -c . "$dir4/home/layouts/.state/tc.json" | tr -d '\r')" = '{"sidebar":480}' ] && [ "$(jq -r .theme.dark "$src/layouts/.state/tc.json" | tr -d '\r')" = OLED ] &&
  pass "a window starts in the layout's own theme, whatever the person picked, and that pick stays" ||
  fail "the theme picked: $(cat "$dir4/home/layouts/.state/tc.json" 2>&1)"
[ "$(jq -c . "$dir4/home/installed.json" | tr -d '\r')" = '{"agents":{"main.js":"2"}}' ] &&
  pass "Herdr isn't told a layout was as shipped, so it has no edits to put a note about over the page" ||
  fail "installed.json: $(cat "$dir4/home/installed.json" 2>&1)"
rm "$src/installed.json"
try down "$dir4" >/dev/null 2>&1

touch "$tmp/no-swap"
try up "$dir4" >/dev/null 2>&1
out="$(try wait "$dir4" 1 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'would reach your browser and clipboard' && [ ! -e "$tmp/open" ]; then
  pass "wait closes a window where the swap wasn't made"
else
  fail "wait without the swap: $out"
fi
rm -f "$tmp/no-swap"

out="$(try wait "$dir" 0 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'no window answered'; then
  pass "wait fails at its deadline when no window answers"
else
  fail "wait with no window: $out"
fi

# Changing layouts must leave every terminal and its unsent input alone until an explicit close.
dir8="$tmp/try8"
(cd "$here" && node --input-type=module -e 'import { main } from "./test/herdr-layout.mjs"; console.log(JSON.stringify(main()))') > "$src/layouts/main.json"
try up "$dir8" >/dev/null && try wait "$dir8" 30 >/dev/null || fail "the window starts with the installed layout"
original="$(cat "$dir8/core")"
terminal="$tmp/cores/$original/t1"
cp "$dir8/home/layouts/main.json" "$tmp/good.json"
echo '{}' > "$dir8/home/layouts/main.json"
if out="$(TRY_LAYOUT=1 try up "$dir8" 2>&1)" || ! grep -q 'make-layout.mjs failed' <<<"$out" ||
  [ ! -f "$tmp/open" ] || [ ! -f "$terminal" ]; then
  fail "a bad layout must leave the original window and core running: $out"
else
  pass "a bad layout leaves the original window and core running"
fi
cp "$tmp/good.json" "$dir8/home/layouts/main.json"
for input in unknown typed; do
  if [ ! -f "$terminal" ]; then
    try up "$dir8" >/dev/null && try wait "$dir8" 30 >/dev/null || fail "the next window starts"
    original="$(cat "$dir8/core")"
    terminal="$tmp/cores/$original/t1"
  fi
  [ "$input" != typed ] || echo 'unfinished command' >> "$terminal"
  if out="$(TRY_LAYOUT=1 try up "$dir8" 2>&1)" || ! grep -q 'run close first' <<<"$out" ||
    [ ! -f "$tmp/open" ] || [ ! -f "$terminal" ] || [ "$(cat "$dir8/core")" != "$original" ]; then
    fail "a layout change must refuse to close with $input input: $out"
  else
    pass "a layout change refuses to close with $input input"
  fi
done
grep -q 'unfinished command' "$terminal" || fail "lost the unfinished command"
# A missed status reply doesn't mean the app and its terminals are gone.
rm -f "$tmp/open"
if out="$(TRY_LAYOUT=1 try up "$dir8" 2>&1)" || ! grep -q 'run close first' <<<"$out" ||
  ! grep -q 'unfinished command' "$terminal"; then
  fail "a silent window must keep its terminal: $out"
else
  pass "a missed status reply leaves the private terminal alone"
fi
touch "$tmp/open"
try down "$dir8" >/dev/null
if TRY_LAYOUT=1 try up "$dir8" >/dev/null && try wait "$dir8" 30 >/dev/null &&
  grep -q 'tc-side' "$dir8/home/layouts/tc.json" && grep -q 'try-safe' "$dir8/home/layouts/tc.json"; then
  pass "after close the window takes the checkout's layout with the guard"
else
  fail "an open window kept the installed layout"
fi
if out="$(TRY_LAYOUT=installed try up "$dir8" 2>&1)" || ! grep -q 'run close first' <<<"$out" ||
  ! grep -q 'tc-side' "$dir8/home/layouts/tc.json"; then
  fail "a revert must wait for close too: $out"
fi
try down "$dir8" >/dev/null
if TRY_LAYOUT=installed try up "$dir8" >/dev/null && try wait "$dir8" 30 >/dev/null &&
  [ "$(jq -c '[.children[].id]' "$dir8/home/layouts/tc.json" | tr -d '\r')" = '["sidebar","try-safe"]' ]; then
  pass "a revert restores the installed layout with the guard"
else
  fail "a revert kept the checkout's layout"
fi
try down "$dir8" >/dev/null

# A layout this checkout can't make any more says so, where the installed one would open with the wrong sizes.
dir7="$tmp/try7"
printf '{ "id": "root", "children": [] }\n' > "$src/layouts/main.json"
opened="$(wc -l < "$tmp/opened")"
if out="$(TRY_LAYOUT=1 try up "$dir7" 2>&1)" || [ "$(wc -l < "$tmp/opened")" != "$opened" ] || ! printf '%s' "$out" | grep -q 'make-layout.mjs failed' || [ -e "$dir7/home/layout.new" ]; then
  fail "up with a layout that can't be made: $out"
else
  pass "up opens no window when this checkout's own layout can't be made"
fi
rm -f "$src/layouts/main.json"

touch "$tmp/asking-starts" "$tmp/socket-in-config"
dir6="$tmp/try-asks"
if out="$(try up "$dir6" 2>&1)" || [ -e "$tmp/open" ] || ! printf '%s' "$out" | grep -q 'already answers to a new private name'; then
  fail "up where asking starts a core and a socket is set: $out"
else
  pass "up opens nothing on the person's core where asking whether a core is there starts one"
fi
rm -f "$tmp/asking-starts" "$tmp/socket-in-config"

exit "$failed"
