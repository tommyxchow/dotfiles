#!/usr/bin/env bash
# Tests for try.sh. Run: bash herdr-app/try.test.sh
# Each case runs try.sh against a fake ~/.config/herdr-app and a stub herdr-app
# whose window is "open" while a marker file exists. settle.test.mjs covers shot.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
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
printf '{}\n' > "$src/layouts/tc.json"
printf '{ "font_size": 14 }\n' > "$src/settings.json"
printf '{\r\n  "layout": "tc",\r\n  "frame.welcomed": "finished",\r\n  "tc.docs.waiting": [{ "tab": "tb1" }],\r\n  "comments::C:/work/api": [{ "text": "a draft" }]\r\n}\r\n' > "$src/shared.json"
printf '{ "spaces": ["the person'"'"'s"] }\n' > "$src/view.json"

# The repo's mod folder and the shared files the installer puts beside it.
repo="$tmp/repo/herdr-app"
mkdir -p "$repo/mods/tc-changes" "$repo/shared"
printf '{ "name": "tc-changes" }\n' > "$repo/mods/tc-changes/mod.json"
printf 'import { fade } from "./shared/fade.js"; // new\n' > "$repo/mods/tc-changes/main.js"
printf 'test\n' > "$repo/mods/tc-changes/panel.test.mjs"
printf 'export {};\n' > "$repo/shared/fade.js"
printf 'export {};\n' > "$repo/shared/unused.js"

# The stub's window is open while $tmp/open exists; status prints $tmp/status.json.
stub="$tmp/herdr-app"
cat > "$stub" <<EOF
#!/usr/bin/env bash
case "\${1:-}" in
  "") printf '%s\n' "\$HERDR_APP_HOME" >> "$tmp/opened"; touch "$tmp/open"
      # Like the real app on macOS, keep running after the window closes, for up to 10s.
      for _ in \$(seq 100); do [ -f "$tmp/linger" ] || break; sleep 0.1; done ;;
  status) [ -f "$tmp/open" ] || exit 2; cat "$tmp/status.json" ;;
  do) [ "\$2" = window.close ] && rm -f "$tmp/open" ;;
  check) if grep -q broken "\$2/main.js"; then echo "main.js:1: SyntaxError: unexpected token"; exit 1; fi ;;
esac
EOF
chmod +x "$stub"
printf '{ "layout": "tc", "errors": [] }\n' > "$tmp/status.json"

try() { HERDR_APP="$stub" TRY_SOURCE_HOME="$src" TRY_POLL=0 bash "$here/try.sh" "$@"; }

dir="$tmp/try"
home="$dir/home"
out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)" || fail "up exits 0: $out"
try wait "$dir" 30 >/dev/null 2>&1 || fail "wait finds the window up opened"

if grep -q new "$home/mods/tc-changes/main.js" && [ -f "$home/mods/tc-changes/shared/fade.js" ] &&
  [ ! -e "$home/mods/tc-changes/shared/unused.js" ] && [ ! -e "$home/mods/tc-changes/panel.test.mjs" ] &&
  [ -f "$home/mods/agents/mod.json" ]; then
  pass "up puts the repo's mod and the shared files it imports over the installed copy, without its tests"
else
  fail "up copies the mod: $(ls -R "$home/mods" | tr '\n' ' ')"
fi

shared="$(tr -d '\r' < "$home/shared.json")"
case "$shared" in
  *'"frame.welcomed": "finished"'*'"layout": "tc"'* | *'"layout": "tc"'*'"frame.welcomed": "finished"'*)
    case "$shared" in
      *tc.docs.waiting*) fail "the Docs tabs waiting in the person's window stay out of the private home: $shared" ;;
      *comments::*) fail "the person's draft review comments stay out of the private home: $shared" ;;
      *) pass "up keeps the person's layout and finished welcome, and leaves their draft comments out" ;;
    esac ;;
  *) fail "shared.json keeps layout and welcome: $shared" ;;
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

printf 'edited\n' > "$repo/mods/tc-changes/main.js"
out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)"
if [ "$(wc -l < "$tmp/opened" | tr -d ' ')" = 1 ] && [ "$(cat "$home/mods/tc-changes/main.js")" = edited ]; then
  pass "a second up on an open window recopies the mod and opens nothing"
else
  fail "second up: opened $(wc -l < "$tmp/opened") times, main.js $(cat "$home/mods/tc-changes/main.js"): $out"
fi

printf 'broken\n' > "$repo/mods/tc-changes/main.js"
out="$(try up "$dir" "$repo/mods/tc-changes" 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'SyntaxError'; then
  pass "up fails with Herdr's check output when the edit doesn't load"
else
  fail "up with a broken edit: $out"
fi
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

out="$(try down "$dir" 2>&1)"
if [ ! -e "$tmp/open" ] && printf '%s' "$out" | grep -q 'window closed'; then
  pass "down closes the window"
else
  fail "down: $out"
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
rm -f "$tmp/open"
out="$(try up "$dir2" 2>&1)"
if [ -n "$old" ] && ! kill -0 "$old" 2>/dev/null && printf '%s' "$out" | grep -q 'app stopped'; then
  pass "up stops an app a window closed by hand left running"
else
  fail "up leaves the earlier app running (pid ${old:-none}): $out"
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

# The quiet Windows start needs a real .exe, so these use ones that never open a window.
if command -v cygpath >/dev/null 2>&1; then
  dir3="$tmp/try3"
  quiet() { HERDR_APP="$1" TRY_SOURCE_HOME="$src" TRY_POLL=0 bash "$here/try.sh" up "$dir3" 2>&1; }
  printf 'not a program\n' > "$tmp/bad.exe" && chmod +x "$tmp/bad.exe"
  out="$(quiet "$tmp/bad.exe")"
  if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'did not start' && [ ! -e "$dir3/app.pid" ]; then
    pass "up fails when Windows can't run the app"
  else
    fail "up with a broken exe: $out"
  fi

  cp "$(cygpath -u 'C:\Windows\System32\whoami.exe')" "$tmp/brief.exe"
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

out="$(try wait "$dir" 0 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'no window answered'; then
  pass "wait fails at its deadline when no window answers"
else
  fail "wait with no window: $out"
fi

exit "$failed"
