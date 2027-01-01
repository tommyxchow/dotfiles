#!/usr/bin/env bash
# Tests for cloud.sh and pointer.sh. Run: bash herdr-app/cloud.test.sh
# Every program they start is a stub that notes its call, so nothing is installed and no window opens, on any system.
# A real Mac only tries that cloud.sh does nothing there.
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

fail() {
  printf 'FAIL  %s\n' "$1"
  failed=1
}
pass() { printf 'ok    %s\n' "$1"; }

# A checkout with one panel, whose install-mods.sh only writes what cloud.sh looks for.
repo="$tmp/repo"
mkdir -p "$repo/herdr-app/mods/tc-docs" "$repo/herdr-app/shared" "$repo/herdr-app/themes" "$repo/fonts/nordwand-mono" "$repo/fonts/symbols-nerd-font"
cp "$here/cloud.sh" "$here/pointer.sh" "$repo/herdr-app/"
echo one > "$repo/herdr-app/mods/tc-docs/main.js"
echo font > "$repo/fonts/nordwand-mono/a.otf"
echo font > "$repo/fonts/symbols-nerd-font/b.ttf"
cat > "$repo/herdr-app/install-mods.sh" <<'EOF'
copy_herdr_app_mods() { mkdir -p "$HERDR_APP_DIR/layouts" "$HERDR_APP_DIR/fonts"; echo '{}' > "$HERDR_APP_DIR/layouts/tc.json"
  ! grep -q newer "$DOTFILES/herdr-app/mods/tc-docs/main.js" || echo '  WARN  tc-docs is ported from Herdr 9.0.0 and this app is 0.1.21; update Herdr and re-run (not installed)'; }
EOF
echo 'console.log(process.argv.slice(2).join("|"));' > "$repo/herdr-app/win.mjs"

bin="$tmp/bin"
log="$tmp/log"
mkdir -p "$bin" "$tmp/person"
stub() { { printf '#!/usr/bin/env bash\nprintf "%%s\\n" "%s $*" >> "%s"\n' "$1" "$log"; cat; } > "$bin/$1"; chmod +x "$bin/$1"; }
stub uname <<< "[ \"\$1\" != -s ] || cat '$tmp/system'"
stub id <<< 'echo 0'
stub dpkg-query <<< "[ ! -f '$tmp/packages' ] || for one in 1 2 3 4 5; do echo installed; done"
stub apt-get <<< "[ ! -f '$tmp/no-packages' ] || { echo 'no such package'; exit 100; }; [ \"\$1\" != install ] || touch '$tmp/packages'"
stub setsid <<< 'exec "$@"'
stub nohup <<< 'exec "$@"'
stub Xvfb <<< "[ ! -f '$tmp/no-screen' ] || { echo \$\$ > '$tmp/xvfb'; exec sleep 60; }; echo \"Xvfb \$*\" > '$tmp/screen'; echo 42 >&3"
stub ps <<< "cat '$tmp/screen'"
stub xdotool <<< "[ \"\$1\" != search ] || echo 77; [ \"\$1\" != getdisplaygeometry ] || [ -f '$tmp/screen' ]"
stub flock <<< ':'
# Both go to the person's own core when their config or their surroundings name its socket, whatever the core's name is.
persons='! { [ -f "${XDG_CONFIG_HOME:-$HOME/.config}/herdr-core/config.toml" ] || [ -n "${HC_SOCKET:-}${HC_TERMINAL_SOCKET:-}" ]; } || echo "the person'"'"'s core: $0 $*" >> '"'$log'"
stub hc <<< "$persons; [ ! -f '$tmp/stop-it' ] || [ \"\$2\" != stop ] || { kill -TERM \"\$(cat '$tmp/main')\"; \"\$SLEEP\" 1; echo ended >> '$tmp/ended'; }"
# Its window is open while $tmp/open is there. It's here from the start, or a computer that has Herdr would open its real one.
cat > "$bin/herdr-app" <<EOF
#!/usr/bin/env bash
printf 'herdr-app %s\n' "\$*" >> "$log"
case "\${1:-}" in
  --version) echo 'herdr-app 0.1.21' ;;
  "") $persons
      [ ! -f "$tmp/no-answer" ] || { echo \$\$ > "$tmp/window"; exec sleep 60; }
      mkdir -p "\$HERDR_APP_HOME"; echo '{ "layout": "main" }' > "\$HERDR_APP_HOME/shared.json"; echo '{ "zoom": 1 }' > "\$HERDR_APP_HOME/settings.json"
      touch "$tmp/open"; for _ in \$(seq 100); do [ -f "$tmp/open" ] || exit 0; sleep 0.1; done ;;
  status) [ ! -f "$tmp/stop-it" ] || [ ! -s "$tmp/window" ] || [ ! -s "$tmp/main" ] || kill -TERM "\$(cat "$tmp/main")"; [ -f "$tmp/open" ] ;;
  do) [ "\$2" != window.close ] || rm -f "$tmp/open" ;;
esac
EOF
chmod +x "$bin/herdr-app"
stub curl <<< 'exit 6'
# Each wait is short, so what never answers is soon given up on, and long enough for a program that's slow to start, as each is the first time on a Mac.
stub sleep <<< '[ "$1" = 60 ] || set -- 0.03; exec "$SLEEP" "$1"'
SLEEP="$(command -v sleep)"
export SLEEP

unset XDG_STATE_HOME DISPLAY HERDR_CLOUD_SCREEN TRY_SOURCE_HOME
# In its place, so what's started in the background can be stopped by its number.
as_cloud() { HC_SOCKET=/the/persons.sock HC_TERMINAL_SOCKET=/the/persons.sock HOME="$tmp/person" PATH="$bin:${rest:-$PATH}" exec bash "$repo/herdr-app/cloud.sh" "$@" 2>&1; }
cloud() { (as_cloud "$@"); }
state="$tmp/person/.local/state/herdr-cloud"
mkdir -p "$tmp/person/.config/herdr-core"
echo 'socket = "/the/persons.sock"' > "$tmp/person/.config/herdr-core/config.toml"

echo Darwin > "$tmp/system"
if out="$(cloud true)" || grep -qE '^(apt-get|curl|Xvfb)' "$log"; then
  fail "on a Mac it does nothing: $out"
else
  pass "it does nothing on a computer with a screen of its own"
fi
# The rest is what it does on Linux, and a Mac's bash 3.2 can't stand in for the one there: under set -e it ends the shell at the first
# `command` that fails, even one an `until` waits for, so a build is over before its window opens.
if [ "$(command uname -s)" = Darwin ]; then
  echo "skip  the rest, since cloud.sh and pointer.sh only ever run on Linux"
  exit "$failed"
fi
echo Linux > "$tmp/system"

touch "$tmp/no-packages"
if out="$(cloud touch "$tmp/ran")" || [ -e "$tmp/ran" ] || ! printf '%s' "$out" | grep -q 'no such package'; then
  fail "a part that fails: $out"
else
  pass "a part that fails says why, and the command doesn't run"
fi
rm "$tmp/no-packages"

# With only the system's programs beside the stubs, or a computer that has Herdr would open its real one.
mv "$bin/herdr-app" "$tmp/herdr-app"
: > "$log"
if PATH="$bin:/usr/bin:/bin" command -v herdr-app >/dev/null; then
  fail "this system has a herdr-app of its own in /usr/bin"
elif out="$(rest=/usr/bin:/bin cloud true)" || ! grep -q '^curl .*releases.herdr.dev' "$log" || ! printf '%s' "$out" | grep -q 'herdr failed'; then
  fail "with no Herdr: $out"
else
  pass "Herdr is fetched where there's none, and a site that refuses stops it there"
fi
mv "$tmp/herdr-app" "$bin/herdr-app"

cat > "$tmp/show" <<'EOF'
printf '%s|%s|%s|%s\n' "$DISPLAY" "$HERDR_CLOUD_SCREEN" "$HERDR_TELEMETRY" "$TRY_SOURCE_HOME"
EOF
out="$(cloud bash "$tmp/show")"
home="$(printf '%s\n' "$out" | tail -n 1 | cut -d'|' -f4)"
case "$(printf '%s\n' "$out" | tail -n 1)" in ":42|:42|0|$state/home-"*) right=1 ;; *) right="" ;; esac
if [ -n "$right" ]; then
  pass "the command gets the screen, a home to copy from, and a Herdr that reports nothing"
else
  fail "the command's surroundings: $out"
fi
if [ -f "$home/layouts/tc.json" ] && [ -f "$home/fonts/a.otf" ] && [ -f "$home/fonts/b.ttf" ] && [ ! -e "$tmp/person/.config/herdr-app" ] &&
  [ "$(jq -c . "$home/shared.json" | tr -d '\r')" = '{"layout":"main","frame.welcomed":"finished"}' ] &&
  [ "$(jq -r .appearance "$home/settings.json" | tr -d '\r')" = dark ] && [ ! -e "$tmp/open" ]; then
  pass "the home has the panels and the code's fonts and no welcome card, and the person's own is never made"
else
  fail "the home: $(ls "$home" "$home/fonts" 2>&1 | tr '\n' ' ')"
fi
if grep "^the person's core" "$log"; then fail "building the home reached the person's own core"; else pass "building the home never reaches the person's own core"; fi
if grep -q '^hc server stop' "$log"; then pass "and ends the core it had"; else fail "its core was left running"; fi

: > "$log"
out="$(cloud echo hello)"
if [ "$out" = hello ] && ! grep -qE '^(apt-get|curl|Xvfb|setsid)' "$log"; then pass "a second call goes straight to its command"; else fail "a second call: $out"; fi

echo two > "$repo/herdr-app/mods/tc-docs/main.js"
out="$(cloud bash "$tmp/show")"
if printf '%s' "$out" | grep -q '^panels: ' && [ "${out##*|}" != "$home" ] && [ -f "$home/layouts/tc.json" ]; then
  pass "an edited panel gets a home of its own, and a command still on the last one keeps it"
else
  fail "after an edit: $out"
fi

# The number it saved can be the person's own desktop after a restart.
echo 'Xorg vt2' > "$tmp/screen"
echo ":0 4242" > "$state/display"
: > "$log"
out="$(cloud bash "$tmp/show")"
if grep -q '^Xvfb' "$log" && printf '%s\n' "$out" | tail -n 1 | grep -q '^:42|:42|'; then pass "a screen it didn't start is never taken for its own"; else fail "on another's screen: $out"; fi

echo three > "$repo/herdr-app/mods/tc-docs/main.js"
touch "$tmp/no-answer"
homes() { ls -d "$state"/home-* | wc -l | tr -d ' '; }
before="$(homes)"
# A cloud computer never clears an ended program off its list, and kill still finds that one.
runs() { kill -0 "$1" 2>/dev/null && ! grep -q '^State:[[:space:]]*Z' "/proc/$1/status" 2>/dev/null; }
# A busy computer takes a moment to end one that was told to.
gone() {
  for _ in $(seq 50); do runs "$1" || return 0; "$SLEEP" 0.1; done
  return 1
}
window_gone() { [ -s "$tmp/window" ] && gone "$(cat "$tmp/window")"; }
: > "$log"
if out="$(cloud true)" || ! window_gone || [ "$(homes)" != "$before" ]; then
  fail "a window that never answers: $before homes, then $(homes): $out"
else
  pass "a window that never answers is closed when the build gives up, and its half-made home goes"
fi
# Stopped halfway, once the window is open: cloud.sh alone, as a plain kill does it, where Ctrl+C would reach the build too.
rm -f "$tmp/window" "$tmp/main"
: > "$log"
touch "$tmp/stop-it"
as_cloud true > "$tmp/stopped" &
main=$!
echo "$main" > "$tmp/main"
if wait "$main" || [ ! -s "$tmp/ended" ] || ! window_gone || [ "$(homes)" != "$before" ] || ! grep -q '^hc server stop' "$log"; then
  fail "a build that's stopped: $before homes, then $(homes): $(cat "$tmp/stopped")"
else
  pass "and so when the build is stopped halfway, and once more while it cleans up"
fi
[ ! -s "$tmp/window" ] || kill "$(cat "$tmp/window")" 2>/dev/null
rm -f "$tmp/no-answer" "$tmp/stop-it"

echo newer > "$repo/herdr-app/mods/tc-docs/main.js"
first="$(cloud echo hello)"
again="$(cloud echo hello)"
if printf '%s' "$first" | grep -q 'WARN.*tc-docs' && printf '%s' "$again" | grep -q 'WARN.*tc-docs' && [ "${again##*$'\n'}" = hello ]; then
  pass "a panel this Herdr is too old for is named, at every call"
else
  fail "a panel that's left out: $first, then $again"
fi
home="$(cloud bash "$tmp/show" | tail -n 1 | cut -d'|' -f4)"
rm -rf "$home"
cloud true > /dev/null
if [ -f "$home/layouts/tc.json" ]; then pass "a home that's gone is made again"; else fail "a home that's gone was taken for whole"; fi

echo 'Xorg vt2' > "$tmp/screen"
touch "$tmp/no-screen"
if out="$(cloud true)" || [ ! -s "$tmp/xvfb" ] || ! gone "$(cat "$tmp/xvfb")"; then
  fail "a screen that never comes up: $out"
else
  pass "a screen that never comes up is ended"
fi
[ ! -s "$tmp/xvfb" ] || kill "$(cat "$tmp/xvfb")" 2>/dev/null
rm "$tmp/no-screen"

out="$(cloud pictures "$tmp/my pictures" | tail -n 1)"
if [ "$(printf '%s' "$out" | tr '|' '\n' | grep -c "^shot $tmp/my pictures/[a-z]*-\(dark\|light\).png\$")" = 10 ] && [ "${out%%|*}" = --demo ] && [ "${out##*|}" = close ]; then
  pass "pictures takes five pages in both themes on the made-up data"
else
  fail "pictures: $out"
fi
if [ "$(printf '%s' "$out" | grep -o '|still|shot [^|]*/changes-' | wc -l | tr -d ' ')" = 2 ]; then pass "and gives Changes time to load, which takes it as long as win.mjs waits"; else fail "no wait before Changes: $out"; fi

point() { PATH="$bin:$PATH" bash "$repo/herdr-app/pointer.sh" 123 2>&1; }
: > "$log"
if out="$(echo '5 6' | DISPLAY=:0 point)" || grep -q '^xdotool' "$log"; then
  fail "on a screen that isn't cloud.sh's: $out"
else
  pass "the pointer's script touches no screen but the one cloud.sh made"
fi
out="$(printf '%s\n' active '5 6' '-5 6' 'down 5 6' 'right-up 7 8' 'wheel 1 2 -3' 'type Not yet,  ask Sam -- so' 'type é' 'key enter' 'key escape' 'key backspace' 'key tab' 'key ctrl-shift-z' 'size 800 600' | DISPLAY=:42 HERDR_CLOUD_SCREEN=:42 point | tr '\n' ' ')"
want='windowraise 77 windowfocus --sync 77
mousemove --window 77 -- 5 6
mousemove --window 77 -- -5 6
mousemove --window 77 -- 5 6 mousedown 1
mousemove --window 77 -- 7 8 mouseup 3
mousemove --window 77 -- 1 2
click --repeat 3 --delay 8 5
type --delay 12 -- Not yet,  ask Sam -- so
type --delay 250 -- é
key Return
key Escape
key BackSpace
key Tab
key ctrl+shift+z
windowmove 77 0 0 windowsize 77 800 600
mousemove 9999 9999 mouseup 1 mouseup 3'
if [ "$out" = 'ready ok ok ok ok ok ok ok ok ok ok ok ok ok ok ' ] && [ "$(sed -n 's/^xdotool //p' "$log" | grep -v '^search')" = "$want" ]; then
  pass "it answers each line once it's done, and ends with the pointer out of the way"
else
  fail "the pointer: $out $(cat "$log")"
fi

# win.mjs and stress.mjs end it so, and the screen with its keys and its pointer lives on.
: > "$log"
mkfifo "$tmp/lines"
PATH="$bin:$PATH" DISPLAY=:42 HERDR_CLOUD_SCREEN=:42 bash "$repo/herdr-app/pointer.sh" 123 < "$tmp/lines" > "$tmp/answers" 2>&1 &
pointer=$!
exec 8> "$tmp/lines"
echo 'down 3 4' >&8
tries=0
until grep -q '^ok' "$tmp/answers" || [ "$tries" -ge 100 ]; do tries=$((tries + 1)); "$SLEEP" 0.1; done
kill "$pointer"
wait "$pointer" 2>/dev/null
exec 8>&-
if [ "$(tail -n 1 "$log")" = 'xdotool mousemove 9999 9999 mouseup 1 mouseup 3' ]; then
  pass "and lets go of the button when it's stopped"
else
  fail "a pointer that's stopped: $(cat "$log")"
fi

exit "$failed"
