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
TRY_SIZE=1280x800 TRY_SHOW=1 try up "$w" "$repo"/herdr-app/mods/tc-* && try wait "$w" 60
HERDR_APP_HOME="$w/home" herdr-app status
app layout.switch --name tc; sleep 2
for size in 430 268 190 76; do app layout.resize --id sidebar --px $size; look "dark-$size"; done
app layout.resize --id sidebar --px 268
state '{"appearance":"light"}'; look light-268
state '{"appearance":"dark","zoom":1.3}'; look zoom130-268
state '{"zoom":0.8}'; look zoom80-268
state '{"zoom":1}'
app layout.hide --id sidebar; look hidden; app layout.show --id sidebar
osascript -e 'tell application "System Events" to keystroke "f" using {control down, command down}'; sleep 4; look fullscreen
app layout.resize --id sidebar --px 76; look fullscreen-rail
osascript -e 'tell application "System Events" to keystroke "f" using {control down, command down}'; sleep 4
app layout.resize --id sidebar --px 268
sed -i '' 's/"titlebar": "none"/"titlebar": "system"/' "$w/home/layouts/tc.json"; sleep 2; look system-268
app layout.resize --id sidebar --px 76; look system-rail
HERDR_APP_HOME="$w/home" herdr-app status
try down "$w"
exit 0
