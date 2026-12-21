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
brew install -q cliclick 2>&1 | tail -1
version="$(herdr-app --version | awk '{print $NF}')"
w="$HOME/try-after"; mkdir -p "$w"
TRY_REAL_SPACES=1 TRY_SIZE=1000x640 TRY_SHOW=1 try up "$w" "$repo"/herdr-app/mods/tc-* && try wait "$w" 60
node "$repo/herdr-app/make-layout.mjs" "$w/home/layouts/main.json" "$version" > "$w/home/layouts/tc.json"
cp "$repo"/herdr-app/themes/*.json "$w/home/themes/"
state '{"theme":{"light":"flexoki-light","dark":"flexoki-dark"}}'
app layout.switch --name tc; app space.new; sleep 2; app layout.resize --id sidebar --px 268; sleep 1
osascript -e 'tell application "System Events" to set frontmost of process "herdr-app" to true'
front() { osascript -e 'tell application "System Events" to set frontmost of process "herdr-app" to true'; }
place() { node -e 'const fs=require("fs"),f=process.argv[1],t=JSON.parse(fs.readFileSync(f));t.traffic_lights=[15,+process.argv[2]];fs.writeFileSync(f,JSON.stringify(t))' "$w/home/layouts/tc.json" "$1"; app layout.switch --name main; sleep 1; app layout.switch --name tc; sleep 1.5; }
full() { osascript -e "tell application \"System Events\" to set value of attribute \"AXFullScreen\" of window 1 of process \"herdr-app\" to $1"; sleep 4; }
side() { app layout.resize --id sidebar --px "$1"; sleep 1; }
cliclick m:700,500
for y in 20 21 20.5; do place $y; look y$y; done
round() {
  side 430; look $1-430; side 268; look $1-268; state '{"appearance":"light"}'; look $1-light; state '{"appearance":"dark"}'
  side 200; look $1-200; side 84; look $1-folded; side 268
  state '{"zoom":1.3}'; look $1-zoom130; state '{"zoom":0.8}'; look $1-zoom80; state '{"zoom":1}'
  full true; look $1-full; full false
}
round one
cat > "$HOME/hidpi.swift" <<'SW'
import CoreGraphics
let d = CGMainDisplayID(), o = [kCGDisplayShowDuplicateLowResolutionModes: kCFBooleanTrue!] as CFDictionary
let modes = (CGDisplayCopyAllDisplayModes(d, o) as! [CGDisplayMode])
for m in modes { print(m.width, m.height, m.pixelWidth, m.pixelHeight) }
if let m = modes.filter({ $0.pixelWidth == 2 * $0.width }).max(by: { $0.width < $1.width }) { print("set", m.width, m.height, CGDisplaySetDisplayMode(d, m, nil).rawValue) } else { print("no 2x mode") }
SW
swift "$HOME/hidpi.swift" | tee "$out/modes.txt"
if grep -q '^set' "$out/modes.txt"; then sleep 3; front; round two; fi
HERDR_APP_HOME="$w/home" herdr-app status; try down "$w"
exit 0
