#!/usr/bin/env bash
# Tests for install.sh: how Herdr's panels are updated under a running app. Run: bash install-panels.test.sh
# install.fixture.sh has the home it runs into, and install.test.sh the ordinary install.
# The fixture copies these into each case's repo, named here so a change to one runs this suite:
# install-turn.pl, machine-tools.sh, install-mods.sh, fresh-engine.mjs, serifs.js, look.js, install-test-home.sh.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/install.fixture.sh"

# An ordinary install first, as the cases here find a machine that has had one.
install "$tmp/plain.gitconfig" >/dev/null
# The closed install waits for a separate close. Only the stand-ins below get a process id.
bin="$tmp/bin"
mkdir -p "$bin"
cat > "$bin/clean" <<'STUB'
#!/bin/bash
if [ -n "${HC_SCOPE:-}${HC_SESSION:-}${HC_TERMINAL_ID:-}${HC_SOCKET:-}${CLAUDECODE:-}${CLAUDE_CONFIG_DIR:-}${OPENCODE_SESSION_ID:-}${CODEX_THREAD_ID:-}" ]; then
  echo leaked >> "$HOME/order"
fi
[ "$HERDR_APP_HOME" = "$HOME/herdr-app" ] || echo "wrong home" >> "$HOME/order"
STUB
cat > "$bin/uname" <<'STUB'
#!/bin/bash
echo "${system:-MINGW64}"
STUB
cat > "$bin/powershell.exe" <<'STUB'
#!/bin/bash
case "$*" in
  *window-place.ps1*wait*12345*) echo wait >> "$HOME/order"; [ ! -f "$HOME/still-open" ] || exit 1; echo '1,0,1918,2159,0' ;;
  *window-place.ps1*open*1,0,1918,2159,0*)
    clean
    echo reopen >> "$HOME/order"
    if [ -f "$HOME/started" ]; then echo started; exit 1; fi
    [ ! -f "$HOME/fallback" ] ;;
  *-Command*WScript.Shell*) clean; echo plain >> "$HOME/order" ;;
esac
STUB
printf '#!/bin/bash\nexit 1\n' > "$bin/herdr-app"
printf '#!/bin/bash\n[ "$2" != 99999997 ] || exit 1\necho /Applications/Herdr.app/Contents/MacOS/Herdr\n' > "$bin/ps"
printf '#!/bin/bash\nclean\n[ "$1" = -g ] && echo background >> "$HOME/order"\n' > "$bin/open"
chmod +x "$bin/clean" "$bin/uname" "$bin/powershell.exe" "$bin/herdr-app" "$bin/ps" "$bin/open"
# A failed wait must not run the installer. A failed install must still bring the window back.
touch "$home/still-open"
if out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --reopen 12345)" || finished "$out"; then
  fail "a window still open stops a closed install" "$out"
fi
rm "$home/still-open"
cat > "$bin/test-install" <<'STUB'
#!/bin/bash
echo install >> "$HOME/order"
exit 5
STUB
chmod +x "$bin/test-install"
mv "$repo/install.sh" "$repo/outer.sh"
cp "$bin/test-install" "$repo/install.sh"
reopen() {
  HC_SCOPE=example HC_SESSION=fake HC_TERMINAL_ID=t123 HC_SOCKET=demo CLAUDECODE=1 CLAUDE_CONFIG_DIR=example OPENCODE_SESSION_ID=fake CODEX_THREAD_ID=fake \
    HOME="$home" HERDR_APP_HOME="$home/herdr-app" PATH="$bin:$PATH" bash "$repo/outer.sh" --reopen "${1:-12345}"
}
if out="$(reopen 2>&1)" || [ "$?" != 5 ]; then fail "the installer keeps its own error" "$out"; fi
[ "$(cat "$home/order" 2>/dev/null)" = $'wait\nwait\ninstall\nreopen' ] || fail "wait for a close and reopen once at the same size even on failure" "$out"
: > "$home/order"
if out="$(system=Darwin reopen 99999998 2>&1)" || [ "$?" != 5 ]; then fail "a Mac keeps the install failure too" "$out"; fi
[ "$(cat "$home/order")" = $'install\nbackground' ] || fail "a Mac reopens the same app in the background" "$out"
: > "$home/order"
if out="$(system=Darwin reopen 99999997 2>&1)" || [ -z "$out" ] || [ -s "$home/order" ]; then fail "explain a missing Mac window before installing" "$out"; fi
touch "$home/fallback"
if out="$(reopen 2>&1)" || [ "$?" != 5 ] || [ -z "$out" ]; then fail "report the fallback and keep the installer error" "$out"; fi
[ "$(cat "$home/order")" = $'wait\ninstall\nreopen\nplain' ] || fail "a failed launch gets a plain reopen" "$(cat "$home/order")"
: > "$home/order"
touch "$home/started"
out="$(reopen 2>&1)" || true
[ "$(cat "$home/order")" = $'wait\ninstall\nreopen' ] || fail "a failed move after starting must not open another window" "$out"
mv "$repo/outer.sh" "$repo/install.sh"
rm "$bin/uname" "$bin/powershell.exe" "$bin/ps" "$bin/open" "$bin/clean"
# A pull that lands while a panel is being copied. The stand-in cp runs it at
# the first file of the panel, after the installer has listed what to copy.
panel="$home/herdr-app/mods/demo"
repo_git() { GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig" git -C "$1" -c user.name=x -c user.email=x@example.test -c core.autocrlf=false "${@:2}" 2>&1; }
mkdir -p "$bin" "$repo/herdr-app/mods/demo" "$repo/fonts/demo"
printf 'font\n' > "$repo/fonts/demo/demo.ttf"
cat > "$bin/herdr-app" <<EOF
#!/bin/bash
[ "\$1" != --version ] || if [ -f "$tmp/old-herdr" ]; then echo "herdr-app 0.1.20"; else echo "herdr-app 0.1.21"; fi
EOF
cat > "$bin/cp" <<STUB
#!/bin/bash
case "\$2" in */demo/about.js) # Put aside there first.
  [ ! -e "$tmp/pull" ] || { rm "$tmp/pull"; GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig" git -C "$repo" pull -q --ff-only "$tmp/next" HEAD > "$tmp/pulled" 2>&1 && echo pulled >> "$tmp/pulled"; } ;;
esac
exec $(command -v cp) "\$@"
STUB
chmod +x "$bin/herdr-app" "$bin/cp"
printf '{ "name": "demo", "version": "0.1.21" }\n' > "$repo/herdr-app/mods/demo/mod.json"
printf 'export const about = 1;\n' > "$repo/herdr-app/mods/demo/about.js"
printf 'import "./about.js";\n' > "$repo/herdr-app/mods/demo/main.js"
repo_git "$repo" add -A > /dev/null && out="$(repo_git "$repo" commit -qm one)" || fail "the first version is committed" "$out"
out="$(repo_git "$tmp" clone -q "$repo" "$tmp/next")" || fail "the next version has a clone" "$out"
printf 'export const said = 1;\n' > "$tmp/next/herdr-app/mods/demo/said.js"
printf 'import "./about.js"; import "./said.js";\n' > "$tmp/next/herdr-app/mods/demo/main.js"
repo_git "$tmp/next" add -A > /dev/null && out="$(repo_git "$tmp/next" commit -qm two)" || fail "the next version is committed" "$out"
: > "$tmp/pull"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "an install with a pull in the middle succeeds" "$out"
[ "$(tail -n 1 "$tmp/pulled" 2>/dev/null)" = pulled ] || fail "the pull landed during the copy, or this case proves nothing" "$(cat "$tmp/pulled" 2>&1)"
[ "$(cat "$panel/main.js")" = 'import "./about.js";' ] || fail "a pull in the middle leaves the panel on the version the install started with" "$(ls "$panel"; cat "$panel/main.js")"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "the install after the pull succeeds" "$out"
[ -s "$panel/said.js" ] && grep -q said "$panel/main.js" || fail "the next install brings the version that was pulled" "$(ls "$panel"; cat "$panel/main.js")"
case "$out" in *"aren't committed"*) fail "a clean repo gets no warning about uncommitted edits" "$out" ;; esac

# Edits nobody committed yet stay out, and the install says so.
printf 'export const said = 2;\n' > "$repo/herdr-app/mods/demo/said.js"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "an install with uncommitted edits succeeds" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 1;' ] || fail "an uncommitted edit isn't installed" "$(cat "$panel/said.js")"
printf '%s\n' "$out" | grep -q "WARN .*aren't committed" || fail "an uncommitted edit is warned about" "$out"

# With no snapshot to copy from, the folder itself is used, and the install says that too.
printf '#!/bin/bash\necho "tar: disk full" >&2\nexit 1\n' > "$bin/tar"
chmod +x "$bin/tar"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "an install with no snapshot succeeds" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 2;' ] || fail "with no snapshot the panels come from the folder" "$(cat "$panel/said.js")"
printf '%s\n' "$out" | grep -q "WARN .*tar: disk full" || fail "a failed snapshot is warned about, with why" "$out"
rm "$bin/tar"

repo_git "$repo" checkout -q -- . > /dev/null
pull="GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL='$tmp/plain.gitconfig' git -C '$repo' pull -q --ff-only '$tmp/next' HEAD"
next_says() { printf 'export const said = %s;\n' "$1" > "$tmp/next/herdr-app/mods/demo/said.js" && repo_git "$tmp/next" commit -qam "$1" > /dev/null; }

# What's being sent from Docs, and the word you're typing, get there before the panels' code changes (fresh-engine.test.mjs), and an install
# with nothing new has nothing to wait for. With --now it's told so.
cat > "$bin/node" <<STUB
#!/bin/bash
case "\$*" in
  *--room*)
    if [ -f "$tmp/missing-panel" ]; then echo "  WARN  tc-docs did not return"; exit 5; fi
    if [ -f "$tmp/defer" ]; then
      echo x >> "$tmp/tries"
      [ ! -f "$tmp/passes" ] || rm "$tmp/defer" "$tmp/passes"
      echo "  NOTE  The panel update is left for later: you were at work"; exit 4
    fi
    if [ -f "$tmp/full" ]; then echo x >> "$tmp/tries"; echo "  NOTE  This panel update needs a closed window"; exit 7; fi
    if [ -f "$tmp/no-room" ]; then echo "  WARN  this window could end"; exit 3; fi
    exit ;;
  *--still-open*) echo "  WARN  looked after it"; exit ;;
  *--open*) [ -f "$tmp/window" ]; exit ;;
esac
case "\$1" in */fresh-engine.mjs)
  if [ -z "\$3" ]; then
    touch "$tmp/after"
    if [ -f "$tmp/missing-after" ]; then echo "  WARN  tc-side did not return"; exit 5; fi
  fi ;;
esac
case "\$*" in *--sent*) { cat "$panel/said.js"; echo "\$*"; } > "$tmp/sent"; 
  if [ -f "$tmp/typing" ]; then echo x >> "$tmp/tries"; echo "  NOTE  The panel update is left for later: you were typing"; exit 4; fi
  if [ -f "$tmp/failed-while-waiting" ]; then echo "  WARN  the panels ran out"; exit 3; fi
  exit ;; esac
exec "$(command -v node)" "\$@"
STUB
chmod +x "$bin/node"
was="$(cat "$panel/said.js")"
next_says 9 && eval "$pull"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "an install during a send succeeds" "$out"
[ "$(head -n 1 "$tmp/sent" 2>/dev/null)" = "$was" ] && ! grep -q -- --now "$tmp/sent" && [ "$(cat "$panel/said.js")" = 'export const said = 9;' ] || fail "a send gets there before the panels change" "$(cat "$tmp/sent" "$panel/said.js" 2>&1)
$out"
rm -f "$tmp/sent"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "a second install succeeds" "$out"
[ ! -f "$tmp/sent" ] || fail "with no new panel code it doesn't look" "$out"
badge="$home/herdr-app/mods/tc-side/badge.mjs"
mkdir -p "$tmp/next/herdr-app/mods/tc-side" && printf '{ "name": "tc-side", "version": "0.1.21" }\n' > "$tmp/next/herdr-app/mods/tc-side/mod.json"
printf 'export {};\n' | tee "$tmp/next/herdr-app/mods/tc-side/main.js" > "$tmp/next/herdr-app/badge.mjs"
repo_git "$tmp/next" add -A > /dev/null
next_says 10 && eval "$pull"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "an install with --now succeeds" "$out"
grep -q -- --now "$tmp/sent" && [ "$(cat "$panel/said.js")" = 'export const said = 10;' ] || fail "--now doesn't wait for your hands" "$(cat "$tmp/sent" "$panel/said.js" 2>&1)"

# A window that was open before is looked for once all is done, and code that could end it stays out (fresh-engine.test.mjs).
case "$out" in *"looked after it"*) fail "with no window open before, none is looked for" "$out" ;; esac
touch "$tmp/window" "$tmp/no-room"
next_says 11 && eval "$pull"
# The panels that stay out are no success: it ends with 6, and its last line has both versions and why. Nothing is said to be copied that wasn't.
kept() { # <why> <tries> <what it is> [arg of install]...
  local why="$1" tries="$2" what="$3" status=0 new
  shift 3
  rm -f "$tmp/tries"
  out="$(PANELS_REST=0 PATH="$bin:$PATH" install "$tmp/plain.gitconfig" "$@")" || status=$?
  new="$(repo_git "$repo" rev-parse --short=9 HEAD)"
  [ "$status" = 6 ] || fail "$what ends with 6, not $status" "$out"
  [ "$(printf '%s\n' "$out" | tail -n 1)" = "  KEPT  Herdr still runs the panels of $(cut -c 1-9 "$home/herdr-app/commit.txt"), without $new: $why" ] || fail "$what has its last line" "$out"
  case "$out" in *"COPY  "*"/demo/said.js"*) fail "$what says nothing was copied" "$out" ;; esac
  [ "$(cat "$tmp/tries" 2>/dev/null | wc -l | tr -d ' ')" = "$tries" ] || fail "$what is tried $tries times" "$out"
}
kept "this window could end" 0 "a window that new code could end" --now
case "$out" in *"  WARN  looked after it"*) ;; *) fail "a window that was open is looked for at the end" "$out" ;; esac
[ "$(cat "$panel/said.js")" = 'export const said = 10;' ] || fail "the panels stay as they are where new code could end the window" "$out"
[ -e "$badge" ] || fail "and the sidebar's link stays, since taking it away loads the sidebar again" "$out"
case "$out" in *"SKIP  herdr-app tc layout"*) ;; *) fail "and so does the layout, which could name a panel that isn't in yet" "$out" ;; esac
rm "$tmp/no-room"
rm -f "$tmp/after"
touch "$tmp/defer"
kept "you were at work" 3 "no room while you work"
[ ! -f "$tmp/after" ] && [ "$(cat "$panel/said.js")" = 'export const said = 10;' ] && [ -e "$badge" ] ||
  fail "the end of an install must not ask for a restart again after a deferral" "$out"
rm "$tmp/defer"
touch "$tmp/full"
kept "This panel update needs a closed window" 1 "no room in an open window"
rm "$tmp/full"
touch "$tmp/typing"
kept "you were typing" 3 "typing all along"
rm "$tmp/typing"
touch "$tmp/old-herdr"
kept "Herdr 0.1.20 is too old for them" 0 "a Herdr from before the panels"
rm "$tmp/old-herdr"
touch "$tmp/missing-panel"
if out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")"; then
  fail "losing a panel during a restart must fail the install" "$out"
else
  [ "$?" = 5 ] || fail "the failed restart must reach the caller as exit 5" "$out"
fi
case "$out" in *"WARN  tc-docs did not return"*) ;; *) fail "a failed restart names the missing panel" "$out" ;; esac
case "$out" in *"OK    no bullet or list step"*) ;; *) fail "checks after the panels still run on a failed restart" "$out" ;; esac
[ ! -f "$tmp/after" ] && [ "$(cat "$panel/said.js")" = 'export const said = 10;' ] && [ -e "$badge" ] ||
  fail "a failed restart must leave the previous panels alone and never ask again" "$out"
rm "$tmp/missing-panel"
touch "$tmp/failed-while-waiting"
kept "the panels ran out" 0 "a window that runs out during a send" --now
[ "$(cat "$panel/said.js")" = 'export const said = 10;' ] && [ -e "$badge" ] || fail "a refusal after waiting leaves the window alone too" "$out"
rm "$tmp/failed-while-waiting"
touch "$tmp/defer" "$tmp/passes"
out="$(PANELS_REST=0 PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "an install whose second try gets through succeeds" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 11;' ] || fail "and the panels come with that try" "$out"
case "$out" in *"COPY  "*"/demo/said.js"*) ;; *) fail "and what was copied is said" "$out" ;; esac
case "$out" in *KEPT*) fail "and nothing is said to have stayed" "$out" ;; esac
touch "$tmp/missing-after"
if out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")"; then
  fail "a missing panel at the final restart must fail the install too" "$out"
fi
case "$out" in *"WARN  tc-side did not return"*) ;; *) fail "the final restart names the missing panel" "$out" ;; esac

[ "$failed" = 0 ] && echo "all install panel tests passed"
exit "$failed"
