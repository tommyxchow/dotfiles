#!/usr/bin/env bash
# Tests for try.sh: the private home and its window. Run: bash herdr-app/try.test.sh
# try.fixture.sh has the rest of its parts and what they share. What it takes from this folder is named here, so a change
# to one still runs a suite: badge.mjs, look.mjs.
. "$(dirname "$0")/try.fixture.sh" || exit 1

# A stand-in bundle and Launch Services: the only way to find this process is by the private log it holds.
(
  bin="$tmp/commands"
  mac="$tmp/Herdr.app/Contents/MacOS/Herdr"
  mkdir -p "$bin" "${mac%/*}"
  cp "$stub" "$mac"
  printf '#!/bin/bash\necho Darwin\n' > "$bin/uname"
  cat > "$bin/open" <<'EOF'
#!/bin/bash
set -eu
[[ $* == *"-n -g -j"* && $* != *TOKEN* && -z ${SECRET_TOKEN:-} ]] || exit 1
while [ $# -gt 0 ]; do
  case "$1" in
    --env) export "$2"; shift ;;
    --stdout) log="$2"; shift ;;
    *.app) bundle="$1" ;;
  esac
  shift
done
printf '%s\n' "${TRY_HOLDER:-}" "${CLAUDE_CODE_SESSION_ID:-}" "${TRY_SESSIONS:-}" "${CLAUDE_CONFIG_DIR:-}" > "$log.auto-close"
"$bundle/Contents/MacOS/Herdr" </dev/null >"$log" 2>&1 &
echo $! > "$log.pid"
if [ -e "$log.twice" ]; then
  "$bundle/Contents/MacOS/Herdr" </dev/null >>"$log" 2>&1 &
  echo $! >> "$log.pid"
fi
EOF
  printf '#!/bin/bash\ncat "${!#}.pid"\n' > "$bin/lsof"
  cat > "$bin/osascript" <<'EOF'
#!/bin/bash
[[ $1 == -l && $2 == JavaScript && $4 == "$(cat "${5%/home}/app.log.pid")" ]] || exit 1
node - "$4" "$5" <<JS
const [pid, home] = process.argv.slice(2);
const ObjC = { import() {} };
let hidden = 0;
const \$ = {
  NSRunningApplication: { runningApplicationWithProcessIdentifier(id) {
    if (id !== Number(pid)) throw Error("wrong app");
    return { isNil: () => false, get hide() { hidden++; return true; }, isHidden: hidden >= 2, isFinishedLaunching: hidden > 0 };
  } },
  NSFileManager: { defaultManager: { fileExistsAtPath: path => path === home + "/try-safe/ready" && hidden >= 2 } },
  NSRunLoop: { currentRunLoop: { runUntilDate() { if (hidden > 2) throw Error("still hiding"); } } },
  NSDate: { dateWithTimeIntervalSinceNow() {} },
};
$(cat)
run([pid, home]);
if (hidden === 2) require("node:fs").writeFileSync(home + "/hidden", "");
JS
EOF
  chmod +x "$bin/"* "$mac"
  export PATH="$bin:$PATH" SECRET_TOKEN=FAKE-TEST-TOKEN
  stub="$mac"
  touch "$tmp/linger"
  place="$tmp/mac try"
  TRY_SHOW=away TRY_HOLDER=1234 CLAUDE_CODE_SESSION_ID=demo-id TRY_SESSIONS="two folders" CLAUDE_CONFIG_DIR="config here" try up "$place" >/dev/null || exit 1
  result=0
  [ "$(cat "$tmp/app-core")" = "$(cat "$place/core")|" ] && [ "$(cat "$tmp/app-github")" = "no-github|" ] &&
    [ "$(cat "$tmp/opened")" = "$place/home" ] && [ -e "$place/home/hidden" ] || result=1
  try down "$place" >/dev/null || result=1
  [ "$(cat "$place/app.log.auto-close")" = $'1234\ndemo-id\ntwo folders\nconfig here' ] || fail "the hidden window receives its four auto-close settings" >&2
  # Two private instances keep the log open until stopped. Advance the launch deadline at its first poll.
  touch "$place/app.log.twice"
  sleep() { if [ "$1" = 0 ]; then SECONDS=$((SECONDS + 31)); else command sleep "$@"; fi; }
  export -f sleep
  if TRY_SHOW=away try up "$place" >"$tmp/twice" 2>&1 || ! grep -q 'could not open and hide' "$tmp/twice"; then
    fail "an ambiguous hidden launch fails" >&2
  fi
  [ "$(wc -l < "$place/app.log.pid")" -eq 2 ] || exit 1
  while read -r pid; do
    if kill -0 "$pid" 2>/dev/null; then
      fail "the failed launch left a private app running" >&2
      kill "$pid" 2>/dev/null
    fi
  done < "$place/app.log.pid"
  rm -f "$tmp/open"
  [ "$failed" = 0 ] || exit 1
  exit "$result"
) && pass "a Mac opens only the private bundle in the background and hides that process" ||
  fail "a Mac launch needs a private log, home and core, without Apple events or tokens"
rm -f "$tmp/linger"
: > "$tmp/opened"
: > "$tmp/hc.log"

out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)" || fail "up exits 0: $out"
try wait "$dir" 30 >/dev/null 2>&1 || fail "wait finds the window up opened"

if [ -f "$home/mods/try-safe/shared/where.js" ] && [ -f "$home/mods/try-safe/shared/unless-cut.js" ]; then
  pass "the private window's link guard has the folder reader and its timeout"
else
  fail "the private window's link guard lacks a file: $(ls "$home/mods/try-safe/shared")"
fi

if grep -q new "$home/mods/tc-changes/main.js" && [ -f "$home/mods/tc-changes/shared/fade.js" ] &&
  [ ! -e "$home/mods/tc-changes/shared/unused.js" ] && [ ! -e "$home/mods/tc-changes/panel.test.mjs" ] &&
  [ -f "$home/mods/agents/mod.json" ] && [ -f "$home/mods/agents/wait.mjs" ] &&
  [ ! -e "$home/mods/agents/gpui-kit.d.ts" ] && [ -f "$home/mods/agents/linked.mjs" ] && [ ! -L "$home/mods/agents/linked.mjs" ]; then
  pass "up puts the repo's mod and the shared files it imports over the installed copy, without its tests, typings or links"
else
  fail "up copies the mod: $(ls -R "$home/mods" | tr '\n' ' ')"
fi

shared="$(tr -d '\r' < "$home/shared.json")"
case "$shared" in
  *'"frame.welcomed": "finished"'*'"layout": "tc"'* | *'"layout": "tc"'*'"frame.welcomed": "finished"'*)
    case "$shared" in
      *"a real "*) fail "the names of the person's docs and of the pull requests that wait for them stay out of the private home: $shared" ;;
      *comments::*) fail "the person's draft review comments stay out of the private home: $shared" ;;
      *) pass "up keeps the person's layout and finished welcome, and leaves their draft comments out" ;;
    esac ;;
  *) fail "shared.json keeps layout and welcome: $shared" ;;
esac
case "$shared" in
  *"a docs draft"* | *"an unsent"*) fail "what the person hasn't sent from Docs or the sidebar stays out of the private home: $shared" ;;
  *) if printf '%s' "$shared" | jq -e '."tc.docs.answers" == { A: { from: null, said: { "20": { pick: "a", sent: 5 }, "22": { pick: "a", sent: 4 } } }, B: { held: true }, C: "odd", D: { said: [1] } } and ."tc.side.answers" == { open: ["7"], said: {}, links: {} } and ."tc.docs.font" == { font: "allo" } and ."tc.wrapLines" == false' >/dev/null; then
       pass "up leaves their Docs comments and unsent answers out, and keeps the answers that went"
     else
       fail "shared.json keeps the answers that went: $shared"
     fi ;;
esac

if [ ! -e "$home/view.json" ] && grep -q '1920.0,1080.0' "$home/window.json"; then
  pass "the window opens at 1920 by 1080, without the person's open spaces"
else
  fail "window.json and view.json: $(cat "$home/window.json" 2>&1), view.json $( [ -e "$home/view.json" ] && echo copied)"
fi

if [ "$(cat "$tmp/opened")" = "$home" ]; then
  pass "up opens one window on the private home"
else
  fail "opened with: $(cat "$tmp/opened")"
fi

session="$(cat "$dir/core")"
if [ "$(cat "$tmp/app-core")" = "$session|" ] && grep -q "^$session||run .*herdr.space=try" "$tmp/hc.log" &&
  printf '%s' "$out" | grep -qF "try.sh hc $dir run"; then
  pass "up opens the window on a private space in a core of its own, and prints how to reach it"
else
  fail "up's core: app got $(cat "$tmp/app-core"), hc got $(cat "$tmp/hc.log"), output: $out"
fi
if [ "$(cat "$tmp/app-github")" = "no-github|" ]; then
  pass "a private window has no GitHub sign-in"
else
  fail "the private window's GitHub sign-in: $(cat "$tmp/app-github")"
fi

if [ "$(try hc "$dir" ls --json | tr -d '\r')" = '{"terminals":[{"address":"t1"}]}' ] && [ "$(tail -n 1 "$tmp/hc.log")" = "$session||ls --json" ] &&
  ! try hc "$tmp/nowhere" ls >/dev/null 2>&1; then
  pass "hc reaches the private core, and nothing when there is none"
else
  fail "hc: $(cat "$tmp/hc.log")"
fi

printf 'edited\n' > "$repo/mods/tc-changes/main.js"
out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)"
if [ "$(wc -l < "$tmp/opened" | tr -d ' ')" = 1 ] && [ "$(cat "$home/mods/tc-changes/main.js")" = edited ] &&
  [ "$(cat "$dir/core")" = "$session" ]; then
  pass "a second up on an open window recopies the mod and opens nothing"
else
  fail "second up: opened $(wc -l < "$tmp/opened") times, main.js $(cat "$home/mods/tc-changes/main.js"): $out"
fi

checks="$(wc -l < "$tmp/checks")"
out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)" && [ "$(wc -l < "$tmp/checks")" = "$checks" ] &&
  pass "a panel that passed and is the same isn't checked again" || fail "up on an unchanged panel: $out"

touch -t 202001010000 "$stub"
out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)" && [ "$(wc -l < "$tmp/checks")" -eq "$((checks + 1))" ] &&
  pass "and is after a Herdr update, also one with an older date" || fail "up after a Herdr update: $out"

printf 'broken\n' > "$repo/mods/tc-changes/main.js"
for again in "" ", also when it's run again with nothing changed"; do
  out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)"
  if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'SyntaxError'; then
    pass "up fails with Herdr's check output when the edit doesn't load$again"
  else
    fail "up with a broken edit$again: $out"
  fi
done
printf 'edited\n' > "$repo/mods/tc-changes/main.js"

printf '{ "errors": ["tc-changes/main.js:12: x is not defined"] }\n' > "$tmp/status.json"
out="$(try wait "$dir" 30 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'x is not defined'; then
  pass "wait fails and shows the error when a mod reports one"
else
  fail "wait with a mod error: $out"
fi
printf '{ "errors": [] }\n' > "$tmp/status.json"

out="$(try up "$dir" "$repo/mods" 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'not a mod folder'; then
  pass "up refuses a folder with no mod.json"
else
  fail "up on a non-mod folder: $out"
fi

mkdir -p "$tmp/loose/tc-side"
printf '{ "name": "tc-side" }\n' > "$tmp/loose/tc-side/mod.json"
out="$(try up "$dir" "$tmp/loose/tc-side" 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q "not in a checkout's herdr-app/mods" && [ ! -e "$home/mods/tc-side" ]; then
  pass "up refuses a mod folder outside a checkout, whose shared files it can't find"
else
  fail "up on a loose mod folder: $out"
fi

out="$(try up "" "$repo/mods/tc-changes" 2>&1)"
if [ $? -eq 2 ] && [ "$(wc -l < "$tmp/opened" | tr -d ' ')" = 1 ]; then
  pass "up refuses an empty folder rather than building a home at /home"
else
  fail "up with an empty folder: $out"
fi

mkdir -p "$tmp/state/herdr-core/$session"
HC_SOCKET='' HC_SESSION="$session" "$hc_stub" run >/dev/null
out="$(try down "$dir" 2>&1)"
if [ ! -e "$tmp/open" ] && printf '%s' "$out" | grep -q 'window closed'; then
  pass "down closes the window"
else
  fail "down: $out"
fi
if [ ! -e "$tmp/cores/$session" ] && [ ! -e "$tmp/state/herdr-core/$session" ] && [ ! -e "$dir/core" ] &&
  [ -e "$tmp/cores/person/t9" ] && [ -d "$tmp/state/herdr-core/default" ] && ! grep -q '^|' "$tmp/hc.log"; then
  pass "down ends the private core, its terminals and its state, and never calls the person's core"
else
  fail "down's core: $(ls -R "$tmp/cores" "$tmp/state" | tr '\n' ' '), hc got $(cat "$tmp/hc.log")"
fi

# photos.sh sets XDG_STATE_HOME, and hc keeps its state there on Windows too.
mkdir -p "$tmp/xdg/herdr-core/try-7-1" "$tmp/state/herdr-core/try-7-1"
printf 'try-7-1\n' > "$dir/core"
XDG_STATE_HOME="$tmp/xdg" LOCALAPPDATA="${LOCALAPPDATA:-}" try down "$dir" >/dev/null 2>&1
if [ ! -e "$tmp/xdg/herdr-core/try-7-1" ] && [ -d "$tmp/state/herdr-core/try-7-1" ]; then
  pass "down deletes the private core's state from XDG_STATE_HOME when that is set"
else
  fail "down with XDG_STATE_HOME: $(ls "$tmp/xdg/herdr-core" "$tmp/state/herdr-core" | tr '\n' ' ')"
fi
rm -rf "$tmp/state/herdr-core/try-7-1"

# A core file that names no private core would aim down's stop at the person's.
: > "$tmp/hc.log"
for name in "" default; do
  printf '%s\n' "$name" > "$dir/core"
  try down "$dir" >/dev/null 2>&1
done
rm -f "$dir/core"
if [ ! -s "$tmp/hc.log" ]; then
  pass "down stops no core that up didn't name"
else
  fail "down with a bad core file ran: $(cat "$tmp/hc.log")"
fi

out="$(TRY_REAL_SPACES=1 try up "$dir" 2>&1)"
try wait "$dir" 30 >/dev/null 2>&1
if [ "$(cat "$tmp/app-core")" = "|person.sock" ] && [ "$(cat "$tmp/app-github")" = "|FAKE-TOKEN" ] && [ ! -s "$tmp/hc.log" ] &&
  printf '%s' "$out" | grep -q 'real spaces'; then
  pass "TRY_REAL_SPACES=1 opens the window on the person's core with their GitHub sign-in, and says so"
else
  fail "up on the real spaces: app got $(cat "$tmp/app-core"), hc got $(cat "$tmp/hc.log"), output: $out"
fi
try down "$dir" >/dev/null 2>&1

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
