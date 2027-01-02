#!/usr/bin/env bash
# Tests for install.sh: how Herdr's panels are updated under a running app. Run: bash install-panels.test.sh
# install.fixture.sh has the home it runs into, and install.test.sh the ordinary install.
# The fixture copies these into each case's repo, named here so a change to one runs this suite:
# install-turn.pl, machine-tools.sh, install-mods.sh, fresh-engine.mjs, serifs.js, look.js, install-test-home.sh.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/install.fixture.sh"

# An ordinary install first, as the cases here find a machine that has had one.
install "$tmp/plain.gitconfig" >/dev/null
# A pull that lands while a panel is being copied, as another session's can. The stand-in cp runs it at
# the first file of the panel, after the installer has listed what to copy. The app is a stand-in too.
bin="$tmp/bin"
panel="$home/herdr-app/mods/demo"
repo_git() { GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig" git -C "$1" -c user.name=x -c user.email=x@example.test -c core.autocrlf=false "${@:2}" 2>&1; }
mkdir -p "$bin" "$repo/herdr-app/mods/demo" "$repo/fonts/demo"
printf 'font\n' > "$repo/fonts/demo/demo.ttf"
printf '#!/bin/bash\n[ "$1" != --version ] || echo "herdr-app 0.1.21"\n' > "$bin/herdr-app"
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
    [ ! -f "$tmp/defer" ] || exit 4; [ ! -f "$tmp/no-room" ] || exit 3; exit ;;
  *--still-open*) echo "  WARN  looked after it"; exit ;;
  *--open*) [ -f "$tmp/window" ]; exit ;;
esac
case "\$1" in */fresh-engine.mjs)
  if [ -z "\$3" ]; then
    touch "$tmp/after"
    if [ -f "$tmp/missing-after" ]; then echo "  WARN  tc-side did not return"; exit 5; fi
  fi ;;
esac
case "\$*" in *--sent*) { cat "$panel/said.js"; echo "\$*"; } > "$tmp/sent"; [ ! -f "$tmp/failed-while-waiting" ] || exit 3; exit ;; esac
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
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "an install with a window open succeeds" "$out"
[ "$(printf '%s\n' "$out" | tail -n 1)" = "  WARN  looked after it" ] || fail "a window that was open is looked for at the very end" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 10;' ] || fail "the panels stay as they are where new code could end the window" "$out"
[ -e "$badge" ] || fail "and the sidebar's link stays, since taking it away loads the sidebar again" "$out"
case "$out" in *"SKIP  herdr-app tc layout"*) ;; *) fail "and so does the layout, which could name a panel that isn't in yet" "$out" ;; esac
rm "$tmp/no-room"
rm -f "$tmp/after"
touch "$tmp/defer"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "the rest of the install can finish" "$out"
[ ! -f "$tmp/after" ] && [ "$(cat "$panel/said.js")" = 'export const said = 10;' ] && [ -e "$badge" ] ||
  fail "the end of an install must not ask for a restart again after a deferral" "$out"
rm "$tmp/defer"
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
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "the window can run out during a send" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 10;' ] && [ -e "$badge" ] || fail "a refusal after waiting leaves the window alone too" "$out"
rm "$tmp/failed-while-waiting"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "the install after that succeeds" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 11;' ] || fail "and they come with the next one" "$out"
touch "$tmp/missing-after"
if out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")"; then
  fail "a missing panel at the final restart must fail the install too" "$out"
fi
case "$out" in *"WARN  tc-side did not return"*) ;; *) fail "the final restart names the missing panel" "$out" ;; esac

[ "$failed" = 0 ] && echo "all install panel tests passed"
exit "$failed"
