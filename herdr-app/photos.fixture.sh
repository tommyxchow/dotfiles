# What the tests of photos.sh share, which are in parts so they can run side by side:
#   photos.test.sh        what is photographed, in which code and theme
#   photos-runs.test.sh   two runs at once, and a window that doesn't close
#   photos-saves.test.sh  what's kept when a run fails, and where the photos go
# Each case runs a copy of it in a throwaway checkout, with a try.sh and a
# herdr-app that only write down what they were asked and what code was there.
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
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
cp -r "$here/photos.sh" "$here/settle.mjs" "$here/pick-theme.mjs" "$here/parts" "$here/shared" "$repo/herdr-app/"
mkdir "$repo/herdr-app/test" && cp "$here/test/temp-folder.mjs" "$repo/herdr-app/test/"
printf '{}\n' > "$repo/herdr-app/mods/tc-side/mod.json"
mkdir -p "$repo/herdr-app/themes" "$repo/fonts/allo-tt" "$repo/fonts/libron"
printf 'font\n' | tee "$repo/fonts/allo-tt/Demo.ttf" > "$repo/fonts/libron/Reading.ttf"
printf 'on main\n' > "$repo/herdr-app/themes/ours.json"
cp "$here"/themes/tidy-*.json "$repo/herdr-app/themes/"
printf 'on main\n' > "$repo/herdr-app/mods/tc-side/main.js"
printf 'console.log("{}");\n' > "$repo/herdr-app/make-layout.mjs"

# The made-up home takes Git two dozen programs, so the real one makes it once, and each later run gets a copy, in the same place.
cp "$here/photos-demo.mjs" "$repo/herdr-app/real-demo.mjs"
cp "$here/photos-day.mjs" "$here/photos-range.mjs" "$repo/herdr-app/"
mkdir -p "$repo/herdr-app/test" && cp -r "$here/test/shop" "$repo/herdr-app/test/"
mkdir -p "$repo/bin" && cp "$here/../bin/today.mjs" "$here/../bin/replace-file.mjs" "$repo/bin/" && cp "$here/mods/tc-side/summary.mjs" "$here/mods/tc-side/replace-file.mjs" "$repo/herdr-app/mods/tc-side/"
cat > "$repo/herdr-app/photos-demo.mjs" <<'S'
import { cpSync, existsSync } from "node:fs";
const [to] = process.argv.slice(2),
  kept = `${process.env.LOG}.home`,
  is = { recursive: true, preserveTimestamps: true };
if (to.includes("/") && existsSync(kept)) cpSync(kept, to, is);
else {
  await import("./real-demo.mjs");
  if (to.includes("/")) cpSync(to, kept, is);
}
S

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
        [ ! -f "$LOG.no-light" ] || case "$1" in *-light.png) exit 1 ;; esac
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
# Commands that go wrong, found first only while a case sets `faults`, since each one stands before the real program and is one more to start.
# A full disk while the photos are saved: one gets there and the rest don't. And a
# folder that can't be moved, for which $LOG.no-move holds the last part of its new name.
bad="$tmp/bad"
mkdir "$bad"
for tool in cp mv mkdir; do printf '#!/bin/bash\nreal=%s\n' "$(command -v $tool)" > "$bad/$tool"; done
cat >> "$bad/cp" <<'S'
case "${!#}" in *herdr-photos*) [ ! -f "$LOG.no-copy" ] || { "$real" "$1" "${!#}"; echo "No space left" >&2; exit 1; } ;; esac
exec "$real" "$@"
S
cat >> "$bad/mv" <<'S'
[ ! -f "$LOG.no-move" ] || case "${!#}" in *"$(cat "$LOG.no-move")") rm "$LOG.no-move"; exit 1 ;; esac
exec "$real" "$@"
S
# And a run that waits, between its look for others and its first folder, until the other one is there too or over.
cat >> "$bad/mkdir" <<'S'
[ -z "${RUN:-}" ] || case "${!#}" in /tmp/photos-*/home)
  other=a; [ "$RUN" = b ] || other=b
  : > "$LOG.there-$RUN"
  end=$((SECONDS + 60)); until [ -e "$LOG.there-$other" ] || [ -e "$LOG.over-$other" ] || [ "$SECONDS" -ge "$end" ]; do sleep 0.05; done ;;
esac
exec "$real" "$@"
S
chmod +x "$repo/herdr-app/try.sh" "$tmp/bin"/* "$bad"/*
export PATH="$tmp/bin:$PATH"
faults=""
[ "$(command -v herdr-app)" = "$tmp/bin/herdr-app" ] && [ "$(PATH="$bad:$PATH"; command -v cp)" = "$bad/cp" ] || { echo "FAIL  the fake commands aren't the ones found, so nothing ran" >&2; exit 1; }
git() { command git -C "$repo" -c user.name=t -c user.email=t@example.com -c commit.gpgsign=false -c core.autocrlf=false "$@"; }
git init -q -b main && git add . && git commit -qm "chore: start" && git update-ref refs/remotes/origin/main HEAD
printf 'my edit\n' > "$repo/herdr-app/mods/tc-side/main.js"
printf 'my theme\n' > "$repo/herdr-app/themes/ours.json"

photos() { : > "$LOG"; PATH="${faults:+$faults:}$PATH" bash "$repo/herdr-app/photos.sh" "$@" 2>&1; }
sets="$tmp/state/herdr-photos"
mine="$sets/photos-test-$$"
