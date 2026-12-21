#!/usr/bin/env bash
# Temporary. Installs Herdr from its official release and photographs our sidebar on a runner.
set -u
repo="$(cd "$(dirname "$0")/.." && pwd)"
out="$repo/look"; mkdir -p "$out"
exec > >(tee "$out/log.txt") 2>&1
export PATH="$HOME/.local/bin:$PATH" HERDR_APP_NO_SOUND=1
sw_vers; system_profiler SPDisplaysDataType
curl -fsSL https://releases.herdr.dev/app/install.sh | sh
herdr-app --version; hc --version
home="$HOME/.config/herdr-app"
snap() { screencapture -x "$out/$1.png" || echo "screencapture failed on $1"; }

# First start: Herdr writes its own files.
nohup herdr-app </dev/null >"$out/first.log" 2>&1 & first=$!
for _ in $(seq 60); do herdr-app status >/dev/null 2>&1 && break; sleep 1; done
sleep 4; herdr-app status; ls "$home"; snap first
herdr-app shot "$out/first-shot.png"
herdr-app do layout.list 2>&1 | head -5
herdr-app do window.close; sleep 2; kill $first 2>/dev/null; sleep 1

# Our mods, themes, fonts and layout, the way install.sh puts them there.
export DOTFILES="$repo" HERDR_APP_DIR="$home"
link() { ln -sf "$DOTFILES/$1" "$2"; }
( . "$repo/herdr-app/install-mods.sh"; copy_herdr_app_mods ) | grep -v '  OK\|  COPY'
node -e '
  const fs = require("fs"), f = process.argv[1] + "/shared.json";
  let s = {}; try { s = JSON.parse(fs.readFileSync(f)); } catch {}
  fs.writeFileSync(f, JSON.stringify({ ...s, layout: "tc", "frame.welcomed": true }));
  const g = process.argv[1] + "/settings.json";
  let t = {}; try { t = JSON.parse(fs.readFileSync(g)); } catch {}
  fs.writeFileSync(g, JSON.stringify({ ...t, appearance: "dark", updates: "off" }));
' "$home"

node "$repo/herdr-app/photos-demo.mjs" "$HOME"
try() { "$repo/herdr-app/try.sh" "$@"; }
w="$HOME/try"; mkdir -p "$w"
app() { HERDR_APP_HOME="$w/home" herdr-app do "$@" || echo "FAILED: $*"; }
state() { node -e '
  const fs = require("fs"), f = process.argv[1] + "/home/settings.json", t = JSON.parse(fs.readFileSync(f));
  Object.assign(t, JSON.parse(process.argv[2])); fs.writeFileSync(f, JSON.stringify(t));' "$w" "$1"; sleep 1.5; }
look() { sleep 1; try shot "$w" "$out/$1-shot.png"; snap "$1"; echo "$1 done"; }
export TRY_FOLDER="$HOME/Developer/shop"
echo "== core"; HC_SESSION=try-none hc server status; echo "== env"; env | grep -E "^(HC|XDG|HERDR)"; hc server status; echo "== end"
base=4cffeb3e; old="$HOME/old"; git -C "$repo" worktree add -q "$old" $base
version="$(herdr-app --version | awk '{print $NF}')"
for tree in "$old" "$repo"; do
  if [ "$tree" = "$old" ]; then tag=before; else tag=after; fi
  w="$HOME/try-$tag"; mkdir -p "$w"
  TRY_REAL_SPACES=1 TRY_SIZE=1000x640 TRY_SHOW=1 "$tree/herdr-app/try.sh" up "$w" "$tree"/herdr-app/mods/tc-* && try wait "$w" 60
  node "$tree/herdr-app/make-layout.mjs" "$w/home/layouts/main.json" "$version" > "$w/home/layouts/tc.json"
  sleep 2; app layout.switch --name tc; app space.new; sleep 2
  sizes="430 268"; [ $tag = before ] || sizes="430 268 200 76"
  for size in $sizes; do app layout.resize --id sidebar --px $size; look "$tag-dark-$size"; done
  if [ $tag = after ]; then
    app layout.resize --id sidebar --px 268
    state '{"appearance":"light"}'; look after-light-268
    state '{"appearance":"dark","zoom":1.3}'; look after-zoom130
    state '{"zoom":0.8}'; look after-zoom80
    state '{"zoom":1}'
    app layout.hide --id sidebar; look after-hidden; app layout.show --id sidebar
    osascript -e 'tell application "System Events" to keystroke "f" using {control down, command down}'; sleep 3; look after-full
    osascript -e 'tell application "System Events" to keystroke "f" using {control down, command down}'; sleep 3
    sed -i '' 's/"titlebar": "none"/"titlebar": "system"/' "$w/home/layouts/tc.json"; sleep 2; look after-system
  fi
  HERDR_APP_HOME="$w/home" herdr-app status; try down "$w"
done
exit 0
