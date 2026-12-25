#!/usr/bin/env bash
# Tests for try.sh. Run: bash herdr-app/try.test.sh
# Each case runs try.sh against a fake ~/.config/herdr-app and a stub herdr-app
# whose window is "open" while a marker file exists. settle.test.mjs covers shot.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

fail() {
  printf 'FAIL  %s\n' "$1"
  failed=1
}
pass() { printf 'ok    %s\n' "$1"; }

# The person's home, with an installed tc-changes the repo copy replaces.
src="$tmp/source"
mkdir -p "$src/mods/tc-changes" "$src/mods/agents" "$src/layouts" "$src/themes"
printf 'old\n' > "$src/mods/tc-changes/main.js"
printf '{}\n' > "$src/mods/agents/mod.json"
printf 'typings\n' > "$src/mods/agents/gpui-kit.d.ts"
# As the installer links badge.mjs. Git Bash makes a copy instead.
printf 'linked\n' > "$tmp/linked.mjs" && ln -s "$tmp/linked.mjs" "$src/mods/agents/linked.mjs"
printf '{ "id": "root", "children": [{ "id": "sidebar" }], "link_handlers": ["tc-docs"] }\n' > "$src/layouts/tc.json"
printf '{ "font_size": 14 }\n' > "$src/settings.json"
printf '{ "global": { "f2": "tab.rename" }, "terminal": { "ctrl-shift-c": "terminal.copy", "ctrl-insert": { "command": "terminal.copy" }, "ctrl-shift-v": "terminal.paste" } }\n' > "$src/keys.json"
printf '{\r\n  "layout": "tc",\r\n  "frame.welcomed": "finished",\r\n  "tc.home.work": { "reviews": [{ "title": "a real pull request" }] },\r\n  "tc.docs.list": [{ "title": "a real doc" }],\r\n  "tc.docs.needs": [{ "title": "a real ask" }],\r\n  "tc.docs.reads": [{ "title": "a real read" }],\r\n  "tc.projects": { "names": { "a real session": "api" } },\r\n  "tc.side.tab-agents": [{ "name": "a real tab" }],\r\n  "tc.tabs.asks": { "t1": "a real question" },\r\n  "comments::C:/work/api": [{ "text": "a draft" }],\r\n  "tc.side.stopped": [{ "name": "a real name", "says": "a real question" }],\r\n  "tc.of-next-month": "a real list",\r\n  "tc.docs.font": { "font": "allo" },\r\n  "tc.wrapLines": false,\r\n' > "$src/shared.json"
printf '  "tc.docs.comments": { "A": { "list": [], "drafts": [{ "text": "a docs draft" }] } },\r\n  "tc.docs.answers": { "A": { "from": null, "said": { "20": { "pick": "a", "sent": 5 }, "21": { "note": "an unsent note" }, "22": { "pick": "b", "note": "an unsent change", "sent": null, "was": { "pick": "a", "sent": 4 } }, "23": "odd", "24": { "note": "an unsent copied note", "sent": 6, "copied": true }, "25": { "note": "an unsent edit", "sent": null, "was": { "note": "an unsent copied one", "sent": 6, "copied": true } } } }, "B": { "held": true, "sending": 5, "sendId": "side-a", "goes": { "20": 5 }, "next": { "at": 5 }, "went": { "20": {} }, "words": "an unsent half", "lost": {} }, "C": "odd", "D": { "said": [1] } },\r\n  "tc.side.answers": { "open": ["7"], "said": { "7": { "pick": "b", "note": "an unsent board note" } }, "links": {}, "wrote": [{ "note": "an unsent line" }], "lost": [{ "to": "a real session" }], "out": { "hq": { "to": "a real one" } }, "sending": { "hq": 5 }, "lines": [{ "key": "7|a real asker" }] }\r\n}\r\n' >> "$src/shared.json"
printf '{ "spaces": ["the person'"'"'s"] }\n' > "$src/view.json"

# The repo's mod folder and the shared files the installer puts beside it.
repo="$tmp/repo/herdr-app"
mkdir -p "$repo/mods/tc-changes" "$repo/shared"
printf '{ "name": "tc-changes" }\n' > "$repo/mods/tc-changes/mod.json"
printf 'import { fade } from "./shared/fade.js"; // new\n' > "$repo/mods/tc-changes/main.js"
printf 'test\n' > "$repo/mods/tc-changes/panel.test.mjs"
printf 'export {};\n' > "$repo/shared/fade.js"
printf 'export {};\n' > "$repo/shared/unused.js"
printf 'import { wait } from "../agents/wait.mjs";\n' > "$repo/mods/tc-changes/look.mjs"
mkdir -p "$repo/mods/agents" && printf 'export const wait = 1;\n' > "$repo/mods/agents/wait.mjs"

# The stub's window is open while $tmp/open exists; status prints $tmp/status.json.
stub="$tmp/herdr-app"
cat > "$stub" <<EOF
#!/bin/bash
case "\${1:-}" in
  "") printf '%s\n' "\$HERDR_APP_HOME" >> "$tmp/opened"
      printf '%s|%s\n' "\${HC_SESSION:-}" "\${HC_TERMINAL_SOCKET:-}" > "$tmp/app-core"; touch "$tmp/open"
      printf '%s|%s\n' "\${GH_CONFIG_DIR##*/}" "\${GH_TOKEN:-}" > "$tmp/app-github"
      # As the try-safe mod does once it has made its swap.
      [ -f "$tmp/no-swap" ] || touch "\$HERDR_APP_HOME/try-safe/ready"
      # Like the real app on macOS, keep running after the window closes, for up to 10s.
      for _ in \$(seq 100); do [ -f "$tmp/linger" ] || break; sleep 0.1; done ;;
  status) [ -f "$tmp/open" ] || exit 2; cat "$tmp/status.json" ;;
  do) [ "\$2" = window.close ] && rm -f "$tmp/open" ;;
  check) echo check >> "$tmp/checks"; if grep -q broken "\$2/main.js"; then echo "main.js:1: SyntaxError: unexpected token"; exit 1; fi ;;
esac
EOF
chmod +x "$stub"
printf '{ "layout": "tc", "errors": [] }\n' > "$tmp/status.json"

# The stub hc keeps one file per live terminal in $tmp/cores/<session>, holding the
# command that started it, and a core's id in its state folder as a real one does. It logs
# every call with the session and the address variables it was given.
hc_stub="$tmp/hc"
mkdir -p "$tmp/cores"
cat > "$hc_stub" <<EOF
#!/bin/bash
printf '%s|%s|%s\n' "\${HC_SESSION:-}" "\${HC_SOCKET:-}\${HC_TERMINAL_SOCKET:-}\${HC_TERMINAL_ID:-}" "\$*" >> "$tmp/hc.log"
core="$tmp/cores/\${HC_SESSION:-person}"
state="\${XDG_STATE_HOME:-$tmp/state}/herdr-core/\${HC_SESSION:-default}"
# Told to look for its config somewhere else, it finds no socket there.
[ ! -f "$tmp/socket-in-config" ] || [ -n "\${XDG_CONFIG_HOME:-}" ] || core="$tmp/cores/person"
case "\$1" in
  run) if [ ! -d "\$core" ] && { [ -f "$tmp/half-up" ] || [ ! -f "$tmp/hc-broken" ]; }; then
         mkdir -p "\$core" "\$state"; printf '{ "id": "%s" }\r\n' "\${core##*/}" > "\$state/core.json"
       fi
       [ ! -f "$tmp/hc-broken" ] || { echo "no core here"; exit 1; }
       new=t1; while [ -e "\$core/\$new" ]; do new=\${new}1; done
       printf '%s\n' "\$*" > "\$core/\$new"; printf '{"address":"%s"}\r\n' "\$new"
       [ ! -f "$tmp/then-socket" ] || mv "$tmp/then-socket" "$tmp/socket-in-config"
       [ ! -f "$tmp/then-silent" ] || mv "$tmp/then-silent" "$tmp/answers" ;;
  ls) printf '{"terminals":['; sep=; for t in "\$core"/*; do [ -e "\$t" ] || continue
         [ "\$2" != --label ] || grep -qF -- "--label \$3" "\$t" || continue; printf '%s{"address":"%s"}' "\$sep" "\${t##*/}"; sep=,; done; printf ']}\r\n' ;;
  kill) rm "\$core/\$2"; [ ! -f "$tmp/kill-then-socket" ] || mv "$tmp/kill-then-socket" "$tmp/socket-in-config" ;;
  # Each core's id is its folder's name, as a real core's id is its own. A name with
  # no core gets the words of hc 0.1.23 on Windows. \$tmp/answers says how many looks
  # still get an answer, or with a minus how many go without one first.
  server) if [ "\$2" = stop ]; then [ ! -f "$tmp/no-stop" ] || exit 5; rmdir "\$core"; exit; fi
          left="\$(cat "$tmp/answers" 2>/dev/null)"
          case "\$left" in
            0) echo '{"error":{"kind":"unavailable","message":"the core did not answer"}}' >&2; exit 5 ;;
            -1) rm "$tmp/answers"; exit 5 ;;
            -*) echo "\$((left + 1))" > "$tmp/answers"; exit 5 ;;
            ?*) echo "\$((left - 1))" > "$tmp/answers" ;;
          esac
          # On Linux asking starts one (hc 0.1.23).
          [ -d "\$core" ] || [ ! -f "$tmp/asking-starts" ] || { mkdir -p "\$core" "\$state"; printf '{ "id": "%s" }\n' "\${core##*/}" > "\$state/core.json"; }
          [ -d "\$core" ] || { echo '{"error":{"hint":"open Herdr","kind":"unavailable","message":"the Windows core is not reachable: The system cannot find the file specified. (os error 2)"}}' >&2; exit 5; }
          # \$tmp/looks-then-socket: how many more answers come before a socket is set.
          if left="\$(cat "$tmp/looks-then-socket" 2>/dev/null)"; then
            if [ "\$left" = 1 ]; then rm "$tmp/looks-then-socket"; touch "$tmp/socket-in-config"; else echo "\$((left - 1))" > "$tmp/looks-then-socket"; fi
          fi
          printf '{"core":{"id":"%s"},"live":%s,"finished":0}\r\n' "\${core##*/}" "\$(ls "\$core" | wc -l | tr -d ' ')" ;;
esac
EOF
chmod +x "$hc_stub"
# The shell runs inside a terminal of the person's core, as an agent's does.
unset XDG_CONFIG_HOME GH_CONFIG_DIR
export GH_TOKEN=FAKE-TOKEN
export HC_TERMINAL_SOCKET=person.sock HC_TERMINAL_ID=t9 HC_SOCKET=person.sock
# down deletes the private core's state folder, so that is a fake one too.
if command -v cygpath >/dev/null 2>&1; then
  export LOCALAPPDATA="$(cygpath -w "$tmp/state")"
else
  unset LOCALAPPDATA
  export XDG_STATE_HOME="$tmp/state"
fi
mkdir -p "$tmp/cores/person" "$tmp/state/herdr-core/default"
touch "$tmp/cores/person/t9"

export TRY_LINE="$tmp/line"
try() { HERDR_APP="$stub" TRY_HC="$hc_stub" TRY_SOURCE_HOME="$src" TRY_POLL=0 bash "$here/try.sh" "$@"; }

dir="$tmp/try"
home="$dir/home"
out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)" || fail "up exits 0: $out"
try wait "$dir" 30 >/dev/null 2>&1 || fail "wait finds the window up opened"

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
if try up "$dir" 2>&1 | grep -q 'closed by itself' && [ ! -e "$dir/closed" ] && [ -e "$dir/used" ] && [ "$(wc -l < "$tmp/opened")" -gt "$opened" ] &&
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

mkdir -p "$tmp/demo"
TRY_FOLDER="$tmp/demo" try up "$dir" >/dev/null 2>&1
try wait "$dir" 30 >/dev/null 2>&1
if grep -q 'run .*/demo --label' "$tmp/hc.log"; then
  pass "TRY_FOLDER is where the private space's terminal starts"
else
  fail "TRY_FOLDER: hc got $(cat "$tmp/hc.log")"
fi
try down "$dir" >/dev/null 2>&1

# Without its private space, the window would open on the person's.
opened="$(wc -l < "$tmp/opened")"
touch "$tmp/hc-broken"
out="$(try up "$dir" 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'no core here' && ! printf '%s' "$out" | grep -q 'core.json' && [ "$(wc -l < "$tmp/opened")" = "$opened" ]; then
  pass "up opens no window when its private space can't start"
else
  fail "up without a private space: $out"
fi
touch "$tmp/half-up"
out="$(try up "$dir" 2>&1)"
if [ $? -ne 0 ] && [ "$(ls "$tmp/cores")" = person ] && [ ! -e "$dir/core" ]; then
  pass "up stops a private core that came up without its terminal"
else
  fail "up with a core and no terminal: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
fi
echo 0 > "$tmp/answers"
out="$(try up "$dir" 2>&1)"
if [ $? -ne 0 ] && [ -s "$dir/core" ] && [ -d "$tmp/cores/$(cat "$dir/core")" ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ]; then
  pass "up keeps the name of a core that may be running when it can't tell"
else
  fail "up with a core that doesn't answer: $out, core $(cat "$dir/core" 2>&1)"
fi
rm -f "$tmp/hc-broken" "$tmp/half-up" "$tmp/answers"
if out="$(try down "$dir" 2>&1)" && [ "$(ls "$tmp/cores")" = person ] && [ ! -e "$dir/core" ]; then
  pass "and down ends that core once it answers"
else
  fail "down after an up that couldn't tell: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
fi
# Two looks with no answer right after the terminal started, then one with.
echo -2 > "$tmp/then-silent"
out="$(try up "$dir" 2>&1)"
code=$?
if [ "$code" -ne 0 ] && [ -e "$tmp/cores/$(cat "$dir/core")/t1" ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] &&
  out="$(try down "$dir" 2>&1)" && [ "$(ls "$tmp/cores")" = person ] && [ ! -e "$dir/core" ]; then
  pass "a core that is slow to answer after its start is kept, and down ends it"
else
  fail "up with a slow core: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
fi

# A socket set in herdr-core's config sends every name to the person's core.
: > "$tmp/hc.log"
touch "$tmp/socket-in-config"
out="$(try up "$dir" 2>&1)"
code=$?
try down "$dir" >/dev/null 2>&1
if [ "$code" -ne 0 ] && printf '%s' "$out" | grep -q 'shared one' && [ "$(wc -l < "$tmp/opened")" = "$opened" ] &&
  [ -e "$tmp/cores/person/t9" ] && ! grep -Eq 'run|kill|stop' "$tmp/hc.log"; then
  pass "up refuses a private core that turns out to be the person's, and down leaves theirs alone"
else
  fail "up with a socket in the config: $out, hc got $(cat "$tmp/hc.log")"
fi
# The same when that core doesn't answer the first look: only the terminal up
# started there goes.
: > "$tmp/hc.log"
echo -2 > "$tmp/answers"
out="$(try up "$dir" 2>&1)"
code=$?
try down "$dir" >/dev/null 2>&1
if [ "$code" -ne 0 ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] && [ ! -e "$tmp/answers" ] && grep -q kill "$tmp/hc.log" &&
  [ "$(ls "$tmp/cores/person")" = t9 ] && ! grep -q 'stop' "$tmp/hc.log"; then
  pass "up doesn't take the person's core for a new one when its first look fails"
else
  fail "up after a failed first look: $out, hc got $(cat "$tmp/hc.log"), person has $(ls "$tmp/cores/person" 2>&1)"
fi
# And when it doesn't answer after the start either, so up can't tell whose it is.
: > "$tmp/hc.log"
echo -2 > "$tmp/answers"
echo -2 > "$tmp/then-silent"
try up "$dir" >/dev/null 2>&1
if [ -s "$dir/core" ] && ! out="$(try down "$dir" 2>&1)" && [ -e "$tmp/cores/person/t9" ] && ! grep -Eq 'kill|stop' "$tmp/hc.log"; then
  pass "down leaves a core alone when it holds more than up started"
else
  fail "down on a core up couldn't tell: $out, hc got $(cat "$tmp/hc.log")"
fi
rm -f "$tmp/socket-in-config" "$tmp/cores/person/t1" "$dir/core" "$dir/core.log"

# Addresses repeat across cores, so a t1 on the person's core says nothing about whose
# core it is. up starts its own t1 and gets no answer after it, then a socket set in the
# config sends the name to the person's core, which has just a t1 of theirs, or nothing.
mv "$tmp/cores/person/t9" "$tmp/t9"
for theirs in t1 ""; do
  : > "$tmp/hc.log"
  [ -z "$theirs" ] || touch "$tmp/cores/person/$theirs"
  [ -n "$theirs" ] || touch "$tmp/hc-broken" "$tmp/half-up"
  echo 0 > "$tmp/then-silent"
  [ -n "$theirs" ] || echo 0 > "$tmp/answers"
  try up "$dir" >/dev/null 2>&1
  rm -f "$tmp/answers" "$tmp/then-silent" "$tmp/hc-broken" "$tmp/half-up"
  own="$(cat "$dir/core")"
  touch "$tmp/socket-in-config"
  if ! out="$(try down "$dir" 2>&1)" && ! grep -Eq '[|](kill|rm|server stop)' "$tmp/hc.log" && [ -d "$tmp/cores/person" ] &&
    [ "$(ls "$tmp/cores/person")" = "$theirs" ] && [ -s "$dir/core" ] && [ ! -e "$dir/core.id" ]; then
    pass "down after an up that couldn't tell leaves the person's core alone, holding ${theirs:-nothing}"
  else
    fail "down took the person's core, holding ${theirs:-nothing}, for its own: $out, hc got $(cat "$tmp/hc.log")"
  fi
  mkdir -p "$tmp/cores/person"
  rm -f "$tmp/socket-in-config" "$tmp/cores/person/t1"
  if out="$(try down "$dir" 2>&1)" && [ ! -e "$tmp/cores/$own" ] && [ ! -e "$dir/core" ]; then
    pass "and down ends its own once the name reaches it again"
  else
    fail "down after the socket went: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
  fi
done

# The same when the socket is set while up starts its terminal: up's own cleanup must not
# end the t1 of theirs, nor stop their core when it holds nothing else.
for theirs in "t1 t9" t1 ""; do
  : > "$tmp/hc.log"
  for terminal in $theirs; do touch "$tmp/cores/person/$terminal"; done
  touch "$tmp/then-socket"
  opened="$(wc -l < "$tmp/opened")"
  if ! out="$(try up "$dir" 2>&1)" && ! grep -Eq '[|](kill|rm|server stop)' "$tmp/hc.log" && [ -d "$tmp/cores/person" ] &&
    [ "$(ls "$tmp/cores/person" | tr '\n' ' ')" = "${theirs:+$theirs }" ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] && [ -s "$dir/core" ]; then
    pass "up ends nothing on the person's core when a socket sends it there halfway, holding ${theirs:-nothing}"
  else
    fail "up sent to the person's core halfway, holding ${theirs:-nothing}: $out, hc got $(cat "$tmp/hc.log")"
  fi
  mkdir -p "$tmp/cores/person"
  rm -f "$tmp/then-socket" "$tmp/socket-in-config" "$tmp/cores/person/t1" "$tmp/cores/person/t9"
  try down "$dir" >/dev/null 2>&1 || fail "down after that ends its own core"
done

# The person's core empty and not answering the first look: up's terminal is the only one there,
# and that still doesn't make the core up's.
: > "$tmp/hc.log"
touch "$tmp/socket-in-config"
echo -2 > "$tmp/answers"
opened="$(wc -l < "$tmp/opened")"
if ! out="$(try up "$dir" 2>&1)" && ! grep -q 'stop' "$tmp/hc.log" && [ -d "$tmp/cores/person" ] &&
  [ -z "$(ls "$tmp/cores/person")" ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] && [ ! -e "$dir/core" ]; then
  pass "up doesn't take an empty core of the person's for a new one"
else
  fail "up on the person's empty core: $out, hc got $(cat "$tmp/hc.log")"
fi
mkdir -p "$tmp/cores/person"
rm -f "$tmp/socket-in-config" "$tmp/answers" "$dir/core" "$dir/core.id" "$dir/core.log"
mv "$tmp/t9" "$tmp/cores/person/t9"

# The same with the socket set right after any of down's looks, before what it does next.
for looks in 1 2 3; do
  try up "$dir" >/dev/null 2>&1
  touch "$tmp/cores/person/t1"
  echo "$looks" > "$tmp/looks-then-socket"
  out="$(try down "$dir" 2>&1)"
  if [ "$(ls "$tmp/cores/person" 2>/dev/null | tr '\n' ' ')" = "t1 t9 " ] && [ ! -e "$tmp/looks-then-socket" ]; then
    pass "down touches nothing on the person's core when a socket is set after look $looks"
  else
    fail "down with a socket set after look $looks: $out, hc got $(cat "$tmp/hc.log"), person has $(ls "$tmp/cores/person" 2>&1 | tr '\n' ' ')"
  fi
  rm -f "$tmp/looks-then-socket" "$tmp/socket-in-config" "$tmp/cores/person/t1"
  mkdir -p "$tmp/cores/person"
  touch "$tmp/cores/person/t9"
  try down "$dir" >/dev/null 2>&1
done
# And right after the look a command sent through hc takes.
try up "$dir" >/dev/null 2>&1
touch "$tmp/cores/person/t1"
echo 1 > "$tmp/looks-then-socket"
try hc "$dir" kill t1 >/dev/null 2>&1
if [ -e "$tmp/cores/person/t1" ] && [ ! -e "$tmp/cores/$(cat "$dir/core")/t1" ]; then
  pass "a kill sent through hc stays on the private core when a socket is set after its look"
else
  fail "hc kill with a socket set after its look: person has $(ls "$tmp/cores/person" | tr '\n' ' ')"
fi
rm -f "$tmp/looks-then-socket" "$tmp/socket-in-config" "$tmp/cores/person/t1"
try down "$dir" >/dev/null 2>&1 || fail "down after that ends its own core"

# A socket set while down is ending terminals: the next kill would go to the person's core.
try up "$dir" >/dev/null 2>&1
try hc "$dir" run >/dev/null 2>&1
touch "$tmp/cores/person/t11" "$tmp/kill-then-socket"
: > "$tmp/hc.log"
if ! out="$(try down "$dir" 2>&1)" && [ "$(ls "$tmp/cores/person" | tr '\n' ' ')" = "t11 t9 " ] && ! grep -q 'stop' "$tmp/hc.log"; then
  pass "down ends no more terminals once the name reaches another core"
else
  fail "down with a socket set halfway: $out, hc got $(cat "$tmp/hc.log"), person has $(ls "$tmp/cores/person" | tr '\n' ' ')"
fi
rm -f "$tmp/kill-then-socket" "$tmp/socket-in-config" "$tmp/cores/person/t11"
try down "$dir" >/dev/null 2>&1 || fail "down after that ends its own core"

# A socket set in the config after up sends down's calls to the person's core,
# so down checks the core is the one up started before it ends anything.
try up "$dir" >/dev/null 2>&1
touch "$tmp/socket-in-config"
: > "$tmp/hc.log"
out="$(try down "$dir" 2>&1)"
code=$?
rm -f "$tmp/socket-in-config"
if [ "$code" -ne 0 ] && [ -e "$tmp/cores/person/t9" ] && [ -d "$tmp/cores/person" ] &&
  ! grep -Eq 'kill|stop' "$tmp/hc.log" && printf '%s' "$out" | grep -q 'not the one up started'; then
  pass "down leaves a core alone that isn't the one up started, and says so"
else
  fail "down with a socket set after up: $out, hc got $(cat "$tmp/hc.log"), person has $(ls "$tmp/cores/person" 2>&1)"
fi
[ -d "$tmp/cores/person" ] || mkdir -p "$tmp/cores/person"
[ -e "$tmp/cores/person/t9" ] || touch "$tmp/cores/person/t9"

# The same for a command sent through hc, and with no id to tell the core by.
: > "$tmp/hc.log"
touch "$tmp/socket-in-config"
moved="$(try hc "$dir" kill t9 2>&1)" && fail "hc into another core exits 1"
rm -f "$tmp/socket-in-config"
mv "$dir/core.id" "$tmp/core.id"
unknown="$(try hc "$dir" kill t1 2>&1)" && fail "hc with no saved id exits 1"
mv "$tmp/core.id" "$dir/core.id"
if ! grep -q 'kill' "$tmp/hc.log" && [ -e "$tmp/cores/person/t9" ] && [ -e "$tmp/cores/$(cat "$dir/core")/t1" ] &&
  printf '%s' "$moved" | grep -q 'not the one up started' && printf '%s' "$unknown" | grep -q 'not the one up started'; then
  pass "hc sends nothing to a core that isn't the one up started"
else
  fail "hc after a socket was set: $moved, $unknown, hc got $(cat "$tmp/hc.log")"
fi

# A core that stops answering can still be running, so down keeps what a retry needs.
session="$(cat "$dir/core")"
mkdir -p "$tmp/state/herdr-core/$session"
for left in 0 1; do
  echo "$left" > "$tmp/answers"
  if out="$(try down "$dir" 2>&1)" || [ ! -d "$tmp/cores/$session" ] || [ ! -s "$dir/core" ] || [ ! -s "$dir/core.id" ] ||
    [ ! -d "$tmp/state/herdr-core/$session" ] || printf '%s' "$out" | grep -q 'space ended'; then
    fail "down after $left looks that got an answer: $out"
  else
    pass "down keeps the core's files when it gets an answer to $left looks and no more"
  fi
done
rm -f "$tmp/answers"
touch "$tmp/no-stop"
if out="$(try down "$dir" 2>&1)" || [ ! -s "$dir/core.id" ] || ! printf '%s' "$out" | grep -q 'still running'; then
  fail "down when the stop fails: $out"
else
  pass "down keeps them when the stop fails too"
fi
rm -f "$tmp/no-stop"
if out="$(try down "$dir" 2>&1)" && [ ! -e "$tmp/cores/$session" ] && [ ! -e "$dir/core" ] && [ ! -e "$dir/core.id" ] &&
  [ ! -e "$tmp/state/herdr-core/$session" ]; then
  pass "down again ends the core and clears them"
else
  fail "down again: $out"
fi
try up "$dir" >/dev/null 2>&1
rm -rf "$tmp/cores/$(cat "$dir/core")"
if out="$(try down "$dir" 2>&1)" && [ ! -e "$dir/core" ]; then
  pass "down clears the files of a core that is gone"
else
  fail "down with its core gone: $out"
fi
opened="$(wc -l < "$tmp/opened")"

: > "$tmp/hc.log"
mkdir "$dir/core"
out="$(try up "$dir" 2>&1)"
if [ $? -ne 0 ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] && ! grep -q 'run' "$tmp/hc.log"; then
  pass "up starts nothing when it can't record the private core"
else
  fail "up with an unwritable core file: $out, hc got $(cat "$tmp/hc.log")"
fi
rmdir "$dir/core"
out="$(TRY_FOLDER="$tmp/missing" try up "$dir" 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'is not a folder' && [ "$(wc -l < "$tmp/opened")" = "$opened" ]; then
  pass "up refuses a TRY_FOLDER that isn't there"
else
  fail "up with a missing TRY_FOLDER: $out"
fi

# The real app keeps running after its last window closes, so down ends it too.
dir2="$tmp/try2"
touch "$tmp/linger"
try up "$dir2" >/dev/null 2>&1
try wait "$dir2" 30 >/dev/null 2>&1
read -r pid _ < "$dir2/app.pid"
out="$(try down "$dir2" 2>&1)"
if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null && printf '%s' "$out" | grep -q 'app stopped' && [ ! -e "$dir2/app.pid" ]; then
  pass "down stops the app process up started"
else
  fail "down leaves the app running (pid ${pid:-none}): $out"
fi

# A window closed by hand leaves the app running, so the next up stops it first.
try up "$dir2" >/dev/null 2>&1
try wait "$dir2" 30 >/dev/null 2>&1
read -r old _ < "$dir2/app.pid"
old_core="$(cat "$dir2/core")"
rm -f "$tmp/open"
out="$(try up "$dir2" 2>&1)"
if [ -n "$old" ] && ! kill -0 "$old" 2>/dev/null && printf '%s' "$out" | grep -q 'app stopped'; then
  pass "up stops an app a window closed by hand left running"
else
  fail "up leaves the earlier app running (pid ${old:-none}): $out"
fi
if [ -n "$old_core" ] && [ ! -e "$tmp/cores/$old_core" ] && [ -d "$tmp/cores/$(cat "$dir2/core")" ]; then
  pass "up ends the private core that window left, and starts a new one"
else
  fail "up after a window closed by hand: cores $(ls "$tmp/cores" | tr '\n' ' '), was ${old_core:-none}"
fi
try down "$dir2" >/dev/null 2>&1
rm -f "$tmp/linger"

# A pid file whose pid now belongs to another process is left alone.
mkdir -p "$dir2" && printf '%s Mon Jan  1 00:00:00 2024\n' "$$" > "$dir2/app.pid"
out="$(try down "$dir2" 2>&1)"
if kill -0 "$$" 2>/dev/null && ! printf '%s' "$out" | grep -q 'app stopped'; then
  pass "down leaves a pid that isn't the app alone"
else
  fail "down with a reused pid: $out"
fi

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

# The quiet Windows start needs a real .exe, so these use ones that never open a window.
if command -v cygpath >/dev/null 2>&1; then
  dir3="$tmp/try3"
  quiet() { HERDR_APP="$1" TRY_HC="$hc_stub" TRY_SOURCE_HOME="$src" TRY_POLL=0 bash "$here/try.sh" up "$dir3" 2>&1; }
  printf 'not a program\n' > "$tmp/bad.exe" && chmod +x "$tmp/bad.exe"
  out="$(quiet "$tmp/bad.exe")"
  if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'did not start' && [ ! -e "$dir3/app.pid" ] &&
    [ "$(ls "$tmp/cores")" = person ]; then
    pass "up fails when Windows can't run the app, and leaves no private core"
  else
    fail "up with a broken exe: $out"
  fi

  # One that takes a while to quit, as any program does on a busy machine. Given a command, like status, it fails.
  BRIEF="$(cygpath -w "$tmp/brief.exe")" powershell.exe -NoProfile -Command 'Add-Type -OutputType ConsoleApplication -OutputAssembly $env:BRIEF -TypeDefinition "class P { static int Main(string[] given) { if (given.Length > 0) return 1; System.Console.WriteLine(1); System.Threading.Thread.Sleep(1500); return 0; } }"' </dev/null
  out="$(quiet "$tmp/brief.exe")"
  if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'exited right away' && [ ! -e "$dir3/app.pid" ] && [ -s "$dir3/app.log" ]; then
    pass "up fails when the app exits at once, and keeps what it printed"
  else
    fail "up with an app that exits: $out, log: $(cat "$dir3/app.log" 2>&1)"
  fi

  # This shell's own Windows pid, with a start time that isn't its own.
  printf 'win %s 123\n' "$(cat /proc/$$/winpid)" > "$dir3/app.pid"
  out="$(try down "$dir3" 2>&1)"
  if ! printf '%s' "$out" | grep -q 'app stopped'; then
    pass "down leaves a Windows pid that isn't the app alone"
  else
    fail "down with a reused Windows pid: $out"
  fi
fi

# What keeps the window's links and copies in it, put in again by a later up but only once.
dir4="$tmp/try4"
printf '{ "children": [] }\n' > "$src/layouts/other.json"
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
try down "$dir4" >/dev/null 2>&1

touch "$tmp/no-swap"
try up "$dir4" >/dev/null 2>&1
out="$(try wait "$dir4" 5 2>&1)"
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

touch "$tmp/asking-starts"
dir6="$tmp/try-asks"
if out="$(try up "$dir6" 2>&1)" && try wait "$dir6" 30 >/dev/null 2>&1 && session="$(cat "$dir6/core")" && [ -d "$tmp/cores/$session" ] &&
  out="$(try down "$dir6" 2>&1)" && [ ! -d "$tmp/cores/$session" ] && [ -d "$tmp/cores/person" ]; then
  pass "up opens where asking whether a core is there starts it, as on Linux, and down ends that one"
else
  fail "up where asking starts a core: $out"
fi
touch "$tmp/socket-in-config"
if out="$(try up "$dir6" 2>&1)" || [ -e "$tmp/open" ] || ! printf '%s' "$out" | grep -q 'already answers to a new private name'; then
  fail "up where asking starts a core and a socket is set: $out"
else
  pass "and it still opens nothing on the person's core"
fi
rm -f "$tmp/asking-starts" "$tmp/socket-in-config"

exit "$failed"
