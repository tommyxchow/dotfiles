#!/usr/bin/env bash
# Photographs our Herdr screens in my three window setups, dark and light, in a
# private window (try.sh) on made-up content, for the before and after of a
# screen change. Its test is photos.test.sh.
#
#   photos.sh before <screen>...   the code on main that this branch started
#                                  from, so it's right even after an edit
#   photos.sh after <screen>...    this checkout as it is now
#
# Screens: sidebar home docs changes files, or all. Photos go to
# ~/.local/state/herdr-photos/<checkout>/<before or after>/, named
# <scene>-<size>-<theme>.png. A new run replaces that checkout's last set, and
# clears the sets of worktrees that are gone. On a Mac the window shows over the
# screen while it runs, since only Windows can open it out of sight (TRY_SHOW).
set -u

# The first two sizes "Before a screen is done" in ui.md asks for: a quarter of
# the 4K screen, and its left half.
SIZES="1920x1080 1920x2160"
THEMES="dark light"
# Each scene with the screens it shows. The setups: rail-home has the sidebar
# folded, HQ, and Home on a half; the docs, changes and files scenes have the
# sidebar open and HQ full, with Docs in a tab or a panel at the side;
# open-home has the sidebar open, HQ, and Home on a half.
SCENES="rail-home:sidebar,home
open-home:sidebar,home
docs:docs
doc:docs
changes:changes
files:files"
# The widths I keep the open sidebar and the side panel at.
OPEN=430
PANEL=830

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"

die() {
  printf 'photos.sh: %s\n' "$1" >&2
  exit 1
}

usage() {
  sed -n '6,14p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

set_name="${1:-}"
case "$set_name" in before | after) shift ;; *) usage ;; esac
[ $# -gt 0 ] || usage

for screen in "$@"; do
  case "$screen" in
    sidebar | home | docs | changes | files | all) ;;
    *) die "no screen called $screen (sidebar, home, docs, changes, files, or all)" ;;
  esac
done
# The scenes the named screens are in, in the order above whatever order they came in.
wanted=""
for scene in $SCENES; do
  for screen in "$@"; do
    case ",${scene#*:},all," in *",$screen,"*) wanted="$wanted ${scene%%:*}"; break ;; esac
  done
done

state="${XDG_STATE_HOME:-$HOME/.local/state}"
sets="$state/herdr-photos"
checkout="$(basename "$repo")"
out="$sets/$checkout/$set_name"
# A fixed place, since its path shows in a photo, and a short one, since macOS
# caps a socket's path at 104 characters.
work="/tmp/photos-$checkout"
started=$SECONDS
# The person's own Herdr settings and state folder, named before HOME changes.
export TRY_SOURCE_HOME="${TRY_SOURCE_HOME:-$HOME/.config/herdr-app}" XDG_STATE_HOME="$state"
# The window plays a sound when a session starts waiting, and four start here.
export HERDR_APP_NO_SOUND=1

try() { "$here/try.sh" "$@"; }
# Waits for something the window gives no signal for. The test sets PHOTOS_NO_WAIT.
pause() { [ -n "${PHOTOS_NO_WAIT:-}" ] || sleep "$1"; }

# Runs a window command, and stops at one that fails rather than photograph the
# wrong thing. Its answer is left in $said.
app() {
  said="$(HERDR_APP_HOME="$work/home/try/home" herdr-app do "$@" 2>&1)" || die "herdr-app do $* failed: $said"
}

listed() { HERDR_APP_HOME="$work/home/try/home" herdr-app ls | tr -d '\r' | jq -r "$1"; }

# The private window's folder is inside the made-up home, since Herdr lets a mod
# read only there, and Docs copies a doc's pictures into it.
clean() {
  [ ! -d "$work/home/try" ] || try down "$work/home/try" >/dev/null 2>&1
  rm -rf "${work:?}"
}
# Two runs share the folder, and each would close the other's window.
other="$(cat "$work/pid" 2>/dev/null)"
if [ -n "$other" ] && kill -0 "$other" 2>/dev/null; then
  die "another run is taking this checkout's photos (process $other); wait for it to end"
fi
trap clean EXIT
trap 'exit 130' INT TERM
# What a run that was killed left behind.
clean
mkdir -p "$work/home"
printf '%s\n' "$$" > "$work/pid"
# macOS links /tmp to another folder, and Herdr checks what a mod reads by the real path.
work="$(cd "$work" && pwd -P)"
# A Windows path from here on, since the app and node read it too.
! command -v cygpath >/dev/null 2>&1 || work="$(cygpath -m "$work")"

# The code to photograph. A mod's shared files are found from the tree it is in.
tree="$repo"
base="$(git -C "$repo" merge-base HEAD origin/main)" || die "no commit in common with origin/main, so there is no before"
if [ "$set_name" = before ]; then
  tree="$work/before"
  mkdir -p "$tree"
  git -C "$repo" archive "$base" herdr-app fonts | tar -x -C "$tree" || die "couldn't read the code at $base"
fi
mods=""
for mod in "$tree"/herdr-app/mods/*/mod.json; do mods="$mods ${mod%/mod.json}"; done

node "$here/photos-demo.mjs" "$work/home" || die "couldn't build the demo home"
# The mods read docs from the home folder, so the window gets the made-up one.
export TRY_FOLDER="$work/home/Developer/shop"
export HOME="$work/home" USERPROFILE="$work/home"

# agent <name> <state> <line> [hc label...]: a stand-in session in a tab.
agent() {
  local name="$1" status="$2" line="$3"
  shift 3
  try hc "$work/home/try" run --bg --no-parent --no-notify --name "$name" --cwd "$TRY_FOLDER" --label herdr.space=try "$@" -- \
    node "$here/photos-demo.mjs" agent "$status" "$name" "$line" >/dev/null || die "the stand-in session $name didn't start"
}

# The layout, themes and fonts of this code, which the installed ones the window copied can
# differ from, and no toasts: one shows when a session starts waiting, at its own time.
put_looks() {
  local home="$work/home/try/home" version
  mkdir -p "$home/mods/toast" "$home/themes" "$home/fonts"
  cat > "$home/mods/toast/main.js" <<'JS'
import { View, div } from "gpui-kit";
import { props, closeOverlay } from "herdr";
export default class Toast extends View {
  init() { closeOverlay(props().overlay); }
  render() { return div(); }
}
JS
  cp "$tree"/herdr-app/themes/*.json "$home/themes/" || die "couldn't copy the themes"
  cp "$tree"/fonts/{allo-tt,libron}/*.ttf "$home/fonts/" || die "couldn't copy the fonts"
  version="$(herdr-app --version | tr -d '\r' | awk '{print $NF}')"
  node "$tree/herdr-app/make-layout.mjs" "$home/layouts/main.json" "$version" > "$work/layout.json" || die "make-layout.mjs failed"
  cmp -s "$work/layout.json" "$home/layouts/tc.json" && return
  cp "$work/layout.json" "$home/layouts/tc.json"
  pause 1 # The window reads it again within the second.
}

# Opens the window at a size, with HQ in front.
open_window() {
  local first hq tries=0
  try down "$work/home/try" >/dev/null 2>&1
  # The mods are only copied for the first size; the second opens on the same copy.
  # shellcheck disable=SC2086
  TRY_SIZE="$1" TRY_SHOW=away try up "$work/home/try" $mods >"$work/up.log" 2>&1 && try wait "$work/home/try" >>"$work/up.log" 2>&1 ||
    die "the window didn't open: $(tail -n 5 "$work/up.log")"
  mods=""
  put_looks
  first="$(listed '.spaces[0].tabs[0].id')"
  agent hq working "Two sessions building, one waiting on you" --label tc.agent=hq
  agent nav-flicker blocked "Push it to main?" --label tc.step=build
  agent invoice-export working "Running the tests" --label tc.step=ci
  agent customer-email-verification-run idle "The banner is live" --label tc.step=shipped
  until [ "$(listed '[.spaces[].tabs[].terminals[].status | select(. != null)] | length')" = 4 ]; do
    tries=$((tries + 1))
    [ "$tries" -lt 50 ] || die "the stand-in sessions never showed in the window"
    pause 0.2
  done
  hq="$(listed '.spaces[].tabs[] | select(any(.terminals[]; .name == "hq")).id')"
  app tab.select --id "$hq"
  app tab.close --id "$first" --confirmed true
  hq_tab="$hq"
  hq_pane="$(listed '.spaces[].tabs[].terminals[] | select(.name == "hq").pane')"
  half="" docs=""
}

# Puts Home on a half of HQ's tab, the bottom of a tall window and the right of a
# wide one, or takes it away. HQ keeps the focus, as when Home's row opens it.
home_half() {
  local side=right
  app tab.select --id "$hq_tab"
  if [ "$1" = off ]; then
    [ -z "$half" ] || app pane.close --pane "$half"
    half=""
  elif [ -z "$half" ]; then
    [ "${2#*x}" -le "${2%x*}" ] || side=down
    app pane.split --direction "$side" --mod tc-home --pane "$hq_pane"
    half="$(printf '%s' "$said" | jq -r .pane)"
    app pane.focus --pane "$hq_pane"
    pause 1.2 # Home names its pane and reads the sidebar's lists once a second.
  fi
}

sidebar() { app layout.resize --id sidebar --px "$1"; }

side_panel() {
  if [ "$1" = off ]; then app layout.hide --id panel; return; fi
  app layout.show --id panel
  app layout.resize --id panel --px "$PANEL"
  app layout.select --stack panel-body --child "$1"
}

# Shows Docs in a tab of its own, or takes the tab away.
docs_tab() {
  if [ "$1" = off ]; then
    [ -z "$docs" ] || app tab.close --id "$docs" --confirmed true
    docs=""
  elif [ -n "$docs" ]; then
    app tab.select --id "$docs"
  else
    app tab.new --mod tc-docs --name Docs
    docs="$(printf '%s' "$said" | jq -r .tab)"
  fi
}

# Sets a scene up from whatever the last one left, so it looks the same alone.
arrange() {
  local rail=48
  [ "$(uname -s)" != Darwin ] || rail=76
  case "$1" in
    rail-home) docs_tab off; side_panel off; sidebar "$rail"; home_half on "$2" ;;
    open-home) docs_tab off; side_panel off; sidebar "$OPEN"; home_half on "$2" ;;
    docs) home_half off; side_panel off; sidebar "$OPEN"; docs_tab on; app tc-docs.home ;;
    doc) home_half off; side_panel off; sidebar "$OPEN"; docs_tab on; app tc-docs.open=nav-flicker/plan.md ;;
    changes) docs_tab off; home_half off; sidebar "$OPEN"; side_panel changes ;;
    files) docs_tab off; home_half off; sidebar "$OPEN"; side_panel files; app tc-files.open=src/nav.js; pause 1.2 ;; # The tree opens to it once it has listed src.
  esac
}

# The window reads its settings file again within half a second.
theme() {
  local file="$work/home/try/home/settings.json"
  jq --arg theme "$1" '.appearance = $theme' "$file" > "$work/settings.json" && cp "$work/settings.json" "$file" || die "couldn't switch to $1"
  pause 0.5
}

# Says so when the window came out another shape, since one taller than the screen is
# cut to fit. A photo at twice the size, as on a Mac's screen, is the same shape.
check_size() {
  local got
  got="$(node -p 'const b = require("fs").readFileSync(process.argv[1]); b.readUInt32BE(16) + "x" + b.readUInt32BE(20)' "$1")" || die "couldn't read $1"
  [ $((${got%x*} * ${2#*x})) = $((${got#*x} * ${2%x*})) ] ||
    printf 'photos.sh: the %s photos are %s, since this screen has no room for more\n' "$2" "$got" >&2
}

mkdir -p "$work/photos"
count=0
for size in $SIZES; do
  open_window "$size"
  checked=""
  for scene in $wanted; do
    arrange "$scene" "$size"
    for look in $THEMES; do
      theme "$look"
      try shot "$work/home/try" "$work/photos/$scene-$size-$look.png" >/dev/null || die "no photo of $scene at $size in $look"
      [ -n "$checked" ] || check_size "$work/photos/$scene-$size-$look.png" "$size"
      checked=1
      count=$((count + 1))
    done
  done
done

# Swapped in only once it's whole, so a run that fails keeps the last set.
rm -rf "${out:?}"
mkdir -p "$out"
cp "$work/photos"/*.png "$out/"
printf '%s\n' "$repo" > "$sets/$checkout/checkout"
# A rebase brings in other people's changes, which would look like this task's.
if [ "$set_name" = before ]; then
  printf '%s\n' "$base" > "$sets/$checkout/base"
elif [ -d "$sets/$checkout/before" ] && [ "$(cat "$sets/$checkout/base" 2>/dev/null)" != "$base" ]; then
  printf 'photos.sh: the before set is of an older main than this checkout is on; run before again\n' >&2
fi
for file in "$sets"/*/checkout; do
  [ -d "$(cat "$file")" ] || rm -rf "${file%/checkout}"
done
printf '%s photos in %ss: %s\n' "$count" "$((SECONDS - started))" "$out"
