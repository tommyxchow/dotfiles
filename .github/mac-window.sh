#!/usr/bin/env bash
# Opens the real Herdr window with our panels on GitHub's Mac and photographs our screens there, on made-up content only.
# Usage: mac-window.sh <folder for the pictures> <screen>..., with the screens photos.sh takes.
#
# Never run it on a computer someone uses: it installs Herdr and puts our panels in its home.
set -u
[ -n "${GITHUB_ACTIONS:-}" ] && [ "$(uname -s)" = Darwin ] || { echo "mac-window.sh: this runs on GitHub's Mac only" >&2; exit 2; }
repo="$(cd "$(dirname "$0")/.." && pwd)"
out="$1"; shift
mkdir -p "$out" && out="$(cd "$out" && pwd)"
export PATH="$HOME/.local/bin:$PATH" HERDR_APP_NO_SOUND=1 HERDR_APP_NO_UPDATE=1 DO_NOT_TRACK=1
home="$HOME/.config/herdr-app" work="$(mktemp -d)"
die() { printf 'mac-window.sh: %s\n' "$1" >&2; exit 1; }

sw_vers
size=1512x884
# Its official release, whose installer checks what it downloads, and herdr-core with it.
curl -fsSL --retry 3 https://releases.herdr.dev/app/install.sh -o "$work/install.sh" && sh "$work/install.sh" || die "Herdr didn't install"
echo "$(herdr-app --version), $(hc --version)"

clang -fobjc-arc -framework Foundation -framework AppKit -framework CoreGraphics "$repo/.github/mac-screen.m" -o "$work/mac-screen" || die "mac-screen.m didn't build"
"$work/mac-screen" >"$work/screen.log" 2>&1 &
screen=$!
trap 'kill "$screen" 2>/dev/null; true' EXIT
for _ in $(seq 100); do
  ! grep -q '^ready' "$work/screen.log" || break
  kill -0 "$screen" 2>/dev/null || break
  sleep 0.2
done
cat "$work/screen.log"
# Without it the photos are of a smaller window at one pixel a point, which still says whether it opens.
if ! grep -q '^ready' "$work/screen.log"; then
  echo "::warning::There was no MacBook screen, so these pictures are at one pixel a point."
  size=1000x640
fi

# Herdr writes its own files as it first starts, which ours are made from.
herdr-app </dev/null >"$work/first.log" 2>&1 &
first=$!
for _ in $(seq 120); do herdr-app status >/dev/null 2>&1 && [ -f "$home/keys.json" ] && break; sleep 0.5; done
herdr-app shot "$work/first.png" >/dev/null || die "Herdr's window didn't open: $(tail -n 5 "$work/first.log")"
herdr-app do window.close >/dev/null
kill "$first" 2>/dev/null; wait "$first" 2>/dev/null

# Our panels, layout, themes, keys and fonts, as install.sh puts them there.
export DOTFILES="$repo" HERDR_APP_DIR="$home"
link() { ln -sf "$DOTFILES/$1" "$2"; }
started=$SECONDS
(. "$repo/herdr-app/install-mods.sh" && copy_herdr_app_mods && . "$repo/install-fonts.sh" && install_fonts macos) | grep -v '^  \(OK\|COPY\|PRUNE\) '
echo "Panels and fonts took $((SECONDS - started))s"
node -e '
  const fs = require("fs"), at = process.argv[1];
  const put = (file, more) => {
    let was = {};
    try { was = JSON.parse(fs.readFileSync(`${at}/${file}`, "utf8")); } catch {}
    fs.writeFileSync(`${at}/${file}`, JSON.stringify({ ...was, ...more }));
  };
  put("shared.json", { layout: "tc", "frame.welcomed": "finished" });
  put("settings.json", { updates: "off", telemetry: false });
' "$home"

# First exercise the default launch, including a shot while hidden. The desktop photos below need a visible
# window on the runner, or the pictures of the Mac's own window buttons would be of an empty desktop.
try="$repo/herdr-app/try.sh"
hidden="$(mktemp -d /tmp/hidden.XXXXXX)" || die "no folder for the hidden window"
TRY_SIZE="$size" "$try" up "$hidden" && "$try" wait "$hidden" &&
  "$try" shot "$hidden" "$out/hidden.png" && "$try" down "$hidden" || die "the hidden window check failed"
TRY_SHOW=1 PHOTOS_SIZES="$size" PHOTOS_SCREEN=1 PHOTOS_ALSO="$out" "$repo/herdr-app/photos.sh" after "$@"
