#!/usr/bin/env bash
# Photographs our Herdr screens in my three window setups, dark and light, in a
# private window (try.sh) on made-up content, for the before and after of a
# screen change. Its tests are the photos*.test.sh suites.
#
#   photos.sh before <screen>...   the code on main that this branch started
#                                  from, so it's right even after an edit
#   photos.sh after <screen>...    this checkout as it is now
#   photos.sh parts [scene]...     the same thing as each of our screens draws it,
#                                  side by side on one page, in this checkout. It
#                                  takes about three minutes, and one of
#                                  parts/same.mjs's scenes, half of one. The parts
#                                  themselves are in `node kitchen-sink.mjs`, which takes
#                                  under a minute.
#   photos.sh heavy [scene]...     our screens with far too much in them, and
#   photos.sh few today-new today-first-hour today-one today-working today-full today-past
#   photos.sh few today-tuesday today-monday today-return
#   photos.sh few today-workday today-sixty today-slow today-begun today-midday today-evening
#   photos.sh few today-two today-full-morning today-full-day today-full-night
#   photos.sh few [scene]...       with next to nothing, for what grows without
#                                  end or looks lost.
#   photos.sh mac <screen>...      the last commit here on GitHub's Mac, at a
#                                  MacBook's size, with nothing opened here
#                                  (mac-photos.sh).
#   --dark after any but mac       dark alone, for the rounds before the last look.
#
# Screens: sidebar home docs changes files search, or all. Photos go to
# ~/.local/state/herdr-photos/<checkout>/<before or after>/, named
# <scene>-<size>-<theme>.png. A new run replaces that checkout's last set, and
# clears the sets of worktrees that are gone. TRY_SHOW=1 keeps the window visible.
set -u

# The first two sizes "The whole screen" in ui-done.md asks for: a quarter of
# the 4K screen, and its left half.
SIZES="${PHOTOS_SIZES:-1920x1080 1920x2160}" # A MacBook's, on GitHub's Mac (.github/mac-window.sh).
THEMES="dark light"
# Each scene with the screens it shows. The setups: rail-home has the sidebar
# folded, HQ, and Home on a half; the docs, changes and files scenes have the
# sidebar open, with Docs in a tab, or a panel beside a session in a repo;
# open-home has the sidebar open, HQ, and Home on a half, and split-doc a doc
# there. The search lies over whatever is shown until it's closed, so it's last.
SCENES="rail-home:sidebar,home
open-home:sidebar,home
split-doc:docs
docs:docs
doc:docs
changes:changes
files:files
search:search"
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
  sed -n '6,/^# clears the sets/p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

set_name="${1:-}"
if [ "$set_name" != mac ]; then
  for arg in "$@"; do
    shift
    if [ "$arg" = --dark ]; then THEMES=dark; else set -- "$@" "$arg"; fi
  done
  set_name="${1:-}"
fi
case "$set_name" in
  mac) shift; exec bash "$here/mac-photos.sh" "$@" ;;
  before | after) shift; [ $# -gt 0 ] || usage ;;
  parts | heavy | few) shift; parts_wanted="$*"; set --; SIZES="1920x2160" ;; # The tall one, so whole lists are on it.
  *) usage ;;
esac

for screen in "$@"; do
  case "$screen" in
    sidebar | home | docs | changes | files | search | all) ;;
    *) die "no screen called $screen (sidebar, home, docs, changes, files, search, or all)" ;;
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
# The next set and the last one while they trade places.
out_new="$sets/$checkout/.$set_name.new"
out_old="$sets/$checkout/.$set_name.old"
# A fixed place, since its path shows in a photo, and a short one, since macOS
# caps a socket's path at 104 characters.
work="/tmp/photos-$checkout"
[ ! -e "$work" ] || [ -O "$work" ] || die "$work belongs to another account on this computer"
started=$SECONDS
# The person's own Herdr settings and state folder, named before HOME changes.
export TRY_SOURCE_HOME="${TRY_SOURCE_HOME:-$HOME/.config/herdr-app}" XDG_STATE_HOME="$state"
# The window plays a sound when a session starts waiting, and some do here.
export HERDR_APP_NO_SOUND=1
# The window is closed and opened again for each size, and keeps its turn meanwhile (windows.mjs), under the number Windows knows this by.
TRY_HOLDER="$(cat /proc/$$/winpid 2>/dev/null || echo $$)"
export TRY_HOLDER

try() { "$here/try.sh" "$@"; }
# A close can end the window and still fail for how long that took, so a second one
# says whether anything is left.
close() { try down "$work/home/try" 2>&1 || try down "$work/home/try" 2>&1; }
# Waits for something the window gives no signal for. The test sets PHOTOS_NO_WAIT.
pause() { [ -n "${PHOTOS_NO_WAIT:-}" ] || sleep "$1"; }

# Runs a window command, and stops at one that fails rather than photograph the
# wrong thing. Its answer is left in $said.
app() {
  said="$(HERDR_APP_HOME="$work/home/try/home" herdr-app do "$@" 2>&1)" || die "herdr-app do $* failed: $said"
}

listed() { HERDR_APP_HOME="$work/home/try/home" herdr-app ls | tr -d '\r' | jq -r "$1"; }

# A hidden Mac window draws on demand, including while we wait for its sidebar to fill in.
draw_if_hidden() {
  if [[ $OSTYPE == darwin* && ${TRY_SHOW:-} != 1 ]]; then
    HERDR_APP_HOME="$work/home/try/home" herdr-app shot "$work/waiting.png" >/dev/null || die "no frame while waiting for the sidebar"
  fi
}

# Two runs share the folder, and each would close the other's window. A run writes down
# that it's here before it looks for others, so of two that start together at least one
# sees the other, and one that does steps back for a moment. Only its own process ends it.
run="$work.run-"
claim() {
  local file other tries=0
  while :; do
    : > "$run$$" || die "couldn't write $run$$"
    other=""
    for file in "$run"*; do
      [ "$file" != "$run$$" ] || continue
      if kill -0 "${file#"$run"}" 2>/dev/null; then other="${file#"$run"}"; else rm -f "$file"; fi
    done
    [ -n "$other" ] || return 0
    rm -f "$run$$"
    tries=$((tries + 1))
    [ "$tries" -lt 4 ] || die "another run is taking this checkout's photos (process $other); wait for it to end"
    sleep "0.$((RANDOM % 9 + 1))"
  done
}
# The private window's folder is inside the made-up home, since Herdr lets a mod
# read only there, and Docs copies a doc's pictures into it. It also has what down
# needs to end that window, so it stays when that fails.
clean() {
  local said
  if [ -d "$work/home/try" ] && ! said="$(close)"; then
    printf 'photos.sh: the private window did not close, so %s stays and the next run tries again:\n%s\n' "$work" "$said" >&2
    return 1
  fi
  # Windows keeps a folder some program still sits in, which the next run clears.
  rm -rf "${work:?}"
  return 0
}
leave() {
  local code=$?
  # What there is of a set that failed too, for GitHub's Mac, which nobody can look at after.
  [ -z "${PHOTOS_ALSO:-}" ] || cp "$work/photos"/*.png "$PHOTOS_ALSO/"
  clean || code=1
  rm -f "$run$$"
  exit "$code"
}
claim
trap 'exit 130' INT TERM
# What a run that was killed left behind.
clean || { rm -f "$run$$"; exit 1; }
trap leave EXIT
[ -e "$out" ] || [ ! -d "$out_old" ] || mv "$out_old" "$out"
mkdir -p "$work/home"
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
mods=()
for mod in "$tree"/herdr-app/mods/*/mod.json; do mods+=("${mod%/mod.json}"); done

node "$here/photos-demo.mjs" "$work/home" || die "couldn't build the demo home"
case "$set_name" in parts | heavy | few) node "$here/photos-demo.mjs" "$set_name" "$work/home" || die "couldn't build the demo home" ;; esac
# The mods read docs from the home folder, so the window gets the made-up one.
export TRY_FOLDER="$work/home/Developer/shop"
export TRY_SESSIONS="${TRY_SESSIONS:-${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects}"
export HOME="$work/home" USERPROFILE="$work/home"
# On Windows gh keeps its sign-in outside the home folder. With none, no pull request of mine gets into a photo.
export GH_CONFIG_DIR="$work/home/.config/gh"
unset GH_TOKEN GITHUB_TOKEN GH_HOST

# The layout, themes and fonts of this code, which the installed ones the window copied can
# differ from, and no toasts: one shows when a session starts waiting, at its own time.
put_looks() {
  local home="$work/home/try/home" version custom="$work/home/try/custom.js"
  [ -s "$custom" ] || custom="" # What try.sh made of the custom.js in this code, if it has one.
  mkdir -p "$home/mods/toast" "$home/themes" "$home/fonts"
  cat > "$home/mods/toast/main.js" <<'JS'
import { View, div } from "gpui-kit";
import { props, closeOverlay } from "herdr";
export default class Toast extends View {
  init() { closeOverlay(props().overlay); }
  render() { return div(); }
}
JS
  # Ours, where this code has it.
  [ ! -d "$home/mods/tc-notice" ] || cp "$home/mods/toast/main.js" "$home/mods/tc-notice/main.js" || die "couldn't turn the notices off"
  # The sidebar asks GitHub for the pull requests that wait for you, and a photo has only made-up ones.
  [ ! -f "$home/mods/tc-side/reviews.mjs" ] || node "$here/photos-demo.mjs" reviews "$set_name" > "$home/mods/tc-side/reviews.mjs" || die "couldn't put the made-up reviews in"
  [ ! -f "$home/mods/tc-side/cloud.mjs" ] || node "$here/photos-demo.mjs" cloud "$set_name" > "$home/mods/tc-side/cloud.mjs" || die "couldn't put the made-up cloud sessions in"
  # Nor for how your pushes went. The real one is kept beside the stand-in, which asks it for what the made-up repos hold.
  if [ "$set_name" != few ] && [ -f "$home/mods/tc-side/badge.mjs" ]; then
    [ -f "$home/mods/tc-side/badge-real.mjs" ] || cp "$home/mods/tc-side/badge.mjs" "$home/mods/tc-side/badge-real.mjs" || die "couldn't keep the real badge.mjs"
    { node "$here/photos-demo.mjs" pushes "$set_name" > "$home/mods/tc-side/badge.mjs" && node "$here/photos-demo.mjs" why > "$home/mods/tc-side/failure.mjs"; } || die "couldn't put the made-up pushes in"
  fi
  cp "$tree"/herdr-app/themes/*.json "$home/themes/" || die "couldn't copy the themes"
  cp "$tree"/fonts/*/*.ttf "$home/fonts/" || die "couldn't copy the fonts"
  version="$(herdr-app --version | tr -d '\r' | awk '{print $NF}')"
  node "$tree/herdr-app/make-layout.mjs" "$home/layouts/main.json" "$version" ${custom:+"$custom"} > "$work/layout.json" || die "make-layout.mjs failed"
  # The theme this code comes with, over the one picked in the window the copy was made from.
  if jq -e .theme "$work/layout.json" >/dev/null && [ -f "$home/layouts/.state/tc.json" ]; then
    jq 'del(.theme)' "$home/layouts/.state/tc.json" > "$work/picks.json" && cp "$work/picks.json" "$home/layouts/.state/tc.json" || die "couldn't put the theme back to this code's"
  fi
  cmp -s "$work/layout.json" "$home/layouts/tc.json" && return
  cp "$work/layout.json" "$home/layouts/tc.json"
  pause 1 # The window reads it again within the second.
}

# Opens the window at a size, with HQ in front.
open_window() {
  local first hq said sessions builder tries=0
  said="$(close)" || die "the last window didn't close: $said"
  # Here, since what it says while it waits in line would go to the log.
  node "$here/windows.mjs" take "$work/home/try" || die "no window came free"
  # The mods are only copied for the first size; the second opens on the same copy.
  # Bash 3.2 calls an empty list unset.
  TRY_SIZE="$1" TRY_SHOW="${TRY_SHOW:-away}" try up "$work/home/try" ${mods[@]+"${mods[@]}"} >"$work/up.log" 2>&1 && try wait "$work/home/try" >>"$work/up.log" 2>&1 ||
    die "the window didn't open: $(tail -n 5 "$work/up.log")"
  mods=()
  put_looks
  first="$(listed '.spaces[0].tabs[0].id')"
  # It says how many have a tab.
  sessions="$(node "$here/stand-ins.mjs" start "$work/home/try" "$work/home" "$set_name")" || die "the stand-in sessions didn't start"
  builder="${sessions#* }" sessions="${sessions%% *}"
  until [ "$(listed '[.spaces[].tabs[].terminals[].status | select(. != null)] | length')" = "$sessions" ]; do
    tries=$((tries + 1))
    [ "$tries" -lt 50 ] || die "the stand-in sessions never showed in the window"
    draw_if_hidden
    pause 0.2
  done
  # The rows say which project each is in once the sidebar has worked that out, which a busy computer takes seconds over.
  if [ -f "$tree/herdr-app/shared/projects.js" ] && [ -f "$work/home/try/home/shared.json" ]; then
    tries=0
    until jq -e --arg at "$builder" '."tc.projects".of[$at]' "$work/home/try/home/shared.json" >/dev/null 2>&1; do
      tries=$((tries + 1))
      [ "$tries" -lt 100 ] || die "the sidebar never said which project each session is in"
      draw_if_hidden
      pause 0.5
    done
  fi
  # HQ's tab, or the only session's where there's no HQ.
  hq="$(listed '[.spaces[].tabs[] | select(any(.terminals[]; .status != null))] | (map(select(any(.terminals[]; .name == "hq"))) + .)[0].id')"
  # On GitHub's Mac, the tabs can be listed while the new panels are still drawing.
  # Wait for the window to paint the stand-ins before sending the first action.
  if [ -n "${PHOTOS_SCREEN:-}" ]; then
    try shot "$work/home/try" "$work/ready.png" || die "the first frame never settled before tab selection"
  fi
  app tab.select --id "$hq"
  app tab.close --id "$first" --confirmed true
  hq_tab="$hq"
  hq_pane="$(listed ".spaces[].tabs[] | select(.id == \"$hq\").terminals[0].pane")"
  # Changes and Files show the folder of the session on screen, and HQ's is no repo.
  repo_tab="$(listed ".spaces[].tabs[] | select(any(.terminals[]; .terminal == \"$builder\")).id")"
  [ -n "$repo_tab" ] || die "the session in the shop repo has no tab"
  half="" half_shows="" docs=""
}

home_mod() { if [ -d "$tree/herdr-app/mods/tc-home" ]; then echo tc-home; else echo tc-docs; fi; }
# Puts Home on a half of HQ's tab, the bottom of a tall window and the right of a
# wide one, or what the command `$3` shows there, or takes it away. HQ keeps the
# focus, as when Home's row opens it.
home_half() {
  local side=right show="${3:-tc-docs.page=home}"
  app tab.select --id "$hq_tab"
  if [ "$1" = off ]; then
    [ -z "$half" ] || app pane.close --pane "$half"
    half=""
  elif [ "$half_shows" != "$show" ] || [ -z "$half" ]; then
    [ "${2#*x}" -le "${2%x*}" ] || side=down
    if [ -z "$half" ]; then
      app pane.split --direction "$side" --mod "$(home_mod)" --pane "$hq_pane"
      half="$(printf '%s' "$said" | jq -r .pane)"
      app pane.focus --pane "$hq_pane"
    fi
    # A set from before Home was one of the pages in tc-docs has it in a mod of its own.
    [ "$(home_mod)" = tc-home ] || app "$show"
    half_shows="$show"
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


# The search, or Herdr's own command list in a set from before it.
open_search() {
  if [ -d "$tree/herdr-app/mods/tc-search" ]; then app mod.open --name tc-search; else app app.palette; fi
}

# Sets a scene up from whatever the last one left, so it looks the same alone.
arrange() {
  local rail=48
  [ "$(uname -s)" != Darwin ] || rail=84
  case "$1" in
    rail-home) docs_tab off; side_panel off; sidebar "$rail"; home_half on "$2" ;;
    open-home) docs_tab off; side_panel off; sidebar "$OPEN"; home_half on "$2" ;;
    split-doc) docs_tab off; side_panel off; sidebar "$OPEN"; home_half on "$2" tc-docs.open=nav-flicker/plan.md ;;
    docs) home_half off; side_panel off; sidebar "$OPEN"; docs_tab on; app tc-docs.home ;;
    doc) home_half off; side_panel off; sidebar "$OPEN"; docs_tab on; app tc-docs.open=nav-flicker/plan.md ;;
    changes) docs_tab off; home_half off; app tab.select --id "$repo_tab"; sidebar "$OPEN"; side_panel changes; pause 2 ;; # It reads the repo with Git first, and gray bars hold as still as a page.
    files) docs_tab off; home_half off; app tab.select --id "$repo_tab"; sidebar "$OPEN"; side_panel files; app tc-files.open=src/nav.js; pause 1.2 ;; # The tree opens to it once it has listed src.
    search) docs_tab off; home_half off; side_panel off; sidebar "$OPEN"; open_search ;;
    page) home_half off; side_panel off; sidebar "$OPEN"; docs_tab on ;;
    open) docs_tab off; home_half off; side_panel off; sidebar "$OPEN" ;;
    none)
      home_half off; side_panel off; sidebar "$OPEN"
      app tab.new # A shell, since the window closes with its last tab.
      hq_tab="$(printf '%s' "$said" | jq -r .tab)"
      hq_pane="$(listed ".spaces[].tabs[] | select(.id == \"$hq_tab\").terminals[0].pane")"
      node "$here/stand-ins.mjs" end "$work/home/try" || die "couldn't end the stand-in session"
      home_half on "$2"
      ;;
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

# Puts the probe that finds and presses things in the window's copy of each of our mods.
put_probe() {
  local mods="$work/home/try/home/mods" mod
  for mod in "$mods"/tc-*/; do
    cp "$here/parts/probe.js" "$mod/shared/probe.js" && mv "$mod/main.js" "$mod/own.js" || die "couldn't put the probe in $mod"
    cat > "$mod/main.js" <<JS
import { drawnBy, probe } from "./shared/probe.js";
import Own from "./own.js";
export default class Probed extends Own {
  init(props, cx) { super.init?.(props, cx); probe(this, cx, "$(basename "$mod")"); }
  render(cx) { return drawnBy("$(basename "$mod")", () => super.render(cx)); }
}
JS
  done
}

# Photographs each scene of parts/same.mjs in both themes, and once more with what it names filled in, which says where each is.
photograph_parts() {
  local home="$work/home/try/home" scene setup command look
  put_probe
  same() { node "$here/parts/same.mjs" "$@" || die "parts/same.mjs $1 failed"; }
  # Herdr takes a mod's new code within a second, and lists the new sessions.
  pause 2
  HERDR_APP_HOME="$home" herdr-app ls > "$work/ls.json" || die "couldn't list the sessions"
  # The scenes not asked for keep the photos they have.
  [ -z "$parts_wanted" ] || [ ! -d "$out" ] || cp "$out"/*.png "$work/photos/" || die "couldn't copy the photos there are"
  same scenes "$set_name" $parts_wanted > "$work/scenes"
  while read -r scene setup command; do
    case "$scene" in today-*) node "$here/photos-demo.mjs" "$scene" "$work/home" || die "couldn't draw $scene" ;; esac
    arrange "$setup" "$1"
    for look in $command; do app "$look"; done
    # A pane without the keyboard is drawn a little faded, and Home is in one.
    case "$setup" in *-home | none) app pane.focus --pane "$half" ;; esac
    pause 0.6
    same ask "$scene" act "$work" "$home"
    # In dark alone, a light photo from an earlier run would look like this one's.
    rm -f "$work/photos/$scene-light.png"
    pause 1.2 # A card waits for the pointer to rest, and then rises.
    for look in $THEMES; do
      theme "$look"
      try shot "$work/home/try" "$work/photos/$scene-$look.png" >/dev/null || die "no photo of $scene in $look"
      count=$((count + 1))
    done
    if [ "$set_name" = parts ]; then
      same ask "$scene" mark "$work" "$home"
      pause 0.4
      HERDR_APP_HOME="$home" herdr-app shot "$work/photos/$scene-marks.png" >/dev/null || die "no photo of $scene's marks"
    fi
    same ask "$scene" rest "$work" "$home"
    case "$scene" in search* | menu-tab | menu-space) app overlay.close ;; esac
  done < "$work/scenes"
  same draw "$set_name" "$work/photos"
}

mkdir -p "$work/photos"
count=0
for size in $SIZES; do
  open_window "$size"
  case "$set_name" in parts | heavy | few) photograph_parts "$size"; continue ;; esac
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
    # What the window's own frame leaves out, like a Mac's window buttons and menu bar.
    [ -z "${PHOTOS_SCREEN:-}" ] || screencapture -x "$work/photos/$scene-$size-screen.png" || die "no photo of the screen for $scene"
  done
done

# Swapped in only once it's whole, so a run that fails keeps the last set.
rm -rf "${out_new:?}" "${out_old:?}"
mkdir -p "$out_new" && cp "$work/photos"/* "$out_new/" && diff -rq "$work/photos" "$out_new" >/dev/null ||
  { rm -rf "${out_new:?}"; die "couldn't save the photos in $sets/$checkout, so the last set is as it was"; }
[ ! -e "$out" ] || mv "$out" "$out_old" || { rm -rf "${out_new:?}"; die "couldn't replace the photos in $out, so the last set is as it was"; }
if ! mv "$out_new" "$out"; then
  [ ! -e "$out_old" ] || mv "$out_old" "$out"
  rm -rf "${out_new:?}"
  die "couldn't replace the photos in $out, so the last set is as it was"
fi
rm -rf "${out_old:?}"
printf '%s\n' "$repo" > "$sets/$checkout/checkout"
# A rebase brings in other people's changes, which would look like this task's.
if [ "$set_name" = before ]; then
  printf '%s\n' "$base" > "$sets/$checkout/base"
elif [ "$set_name" = after ] && [ -d "$sets/$checkout/before" ] && [ "$(cat "$sets/$checkout/base" 2>/dev/null)" != "$base" ]; then
  printf 'photos.sh: the before set is of an older main than this checkout is on; run before again\n' >&2
fi
for file in "$sets"/*/checkout; do
  [ -d "$(cat "$file")" ] || rm -rf "${file%/checkout}"
done
printf '%s photos in %ss: %s\n' "$count" "$((SECONDS - started))" "$out"
case "$set_name" in parts | heavy | few) echo "Look at $out/index.html" ;; esac
