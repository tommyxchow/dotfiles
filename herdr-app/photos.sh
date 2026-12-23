#!/usr/bin/env bash
# Photographs our Herdr screens in my three window setups, dark and light, in a
# private window (try.sh) on made-up content, for the before and after of a
# screen change. Its test is photos.test.sh.
#
#   photos.sh before <screen>...   the code on main that this branch started
#                                  from, so it's right even after an edit
#   photos.sh after <screen>...    this checkout as it is now
#   photos.sh parts [scene]...     every part of our screens on one page, in this
#                                  checkout: the shared ones in each state, and
#                                  the same thing as each screen draws it, side
#                                  by side. It takes about four minutes, and one
#                                  of parts/same.mjs's scenes, half of one.
#   photos.sh heavy [scene]...     our screens with far too much in them, and
#   photos.sh few [scene]...       with next to nothing, for what grows without
#                                  end or looks lost.
#
# Screens: sidebar home docs changes files search, or all. Photos go to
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
# open-home has the sidebar open, HQ, and Home on a half. The search lies over
# whatever is shown until it's closed, so it's last.
SCENES="rail-home:sidebar,home
open-home:sidebar,home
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
  sed -n '6,22p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

set_name="${1:-}"
case "$set_name" in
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
started=$SECONDS
# The person's own Herdr settings and state folder, named before HOME changes.
export TRY_SOURCE_HOME="${TRY_SOURCE_HOME:-$HOME/.config/herdr-app}" XDG_STATE_HOME="$state"
# The window plays a sound when a session starts waiting, and four start here.
export HERDR_APP_NO_SOUND=1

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
export HOME="$work/home" USERPROFILE="$work/home"
# On Windows gh keeps its sign-in outside the home folder. With none, no pull request of mine gets into a photo.
export GH_CONFIG_DIR="$work/home/.config/gh"
unset GH_TOKEN GITHUB_TOKEN GH_HOST

# agent <name> <state> <line> [hc label...]: a stand-in session in a tab.
agent() {
  local name="$1" status="$2" line="$3" folder="${agent_in:-$TRY_FOLDER}"
  shift 3
  try hc "$work/home/try" run --bg --no-parent --no-notify --name "$name" --cwd "$folder" --label herdr.space=try "$@" -- \
    node "$here/photos-demo.mjs" agent "$status" "$name" "$line" >/dev/null || die "the stand-in session $name didn't start"
}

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
  local first hq said tries=0 sessions=4
  said="$(close)" || die "the last window didn't close: $said"
  # The mods are only copied for the first size; the second opens on the same copy.
  # Bash 3.2 calls an empty list unset.
  TRY_SIZE="$1" TRY_SHOW=away try up "$work/home/try" ${mods[@]+"${mods[@]}"} >"$work/up.log" 2>&1 && try wait "$work/home/try" >>"$work/up.log" 2>&1 ||
    die "the window didn't open: $(tail -n 5 "$work/up.log")"
  mods=()
  put_looks
  first="$(listed '.spaces[0].tabs[0].id')"
  agent hq working "Two sessions building, one waiting on you" --label tc.agent=hq
  if [ "$set_name" = few ]; then sessions=1; else
    agent_in="$work/home/Developer/nav-flicker" agent nav-flicker blocked "Push it to main?" --label tc.step=build
    agent invoice-export working "Running the tests" --label tc.step=build,review
    agent customer-email-verification-run idle "The banner is live" --label tc.step=shipped
  fi
  until [ "$(listed '[.spaces[].tabs[].terminals[].status | select(. != null)] | length')" = "$sessions" ]; do
    tries=$((tries + 1))
    [ "$tries" -lt 50 ] || die "the stand-in sessions never showed in the window"
    pause 0.2
  done
  hq="$(listed '.spaces[].tabs[] | select(any(.terminals[]; .name == "hq")).id')"
  app tab.select --id "$hq"
  app tab.close --id "$first" --confirmed true
  hq_tab="$hq"
  hq_pane="$(listed '.spaces[].tabs[].terminals[] | select(.name == "hq").pane')"
  half="" docs="" parts=""
}

home_mod() { if [ -d "$tree/herdr-app/mods/tc-home" ]; then echo tc-home; else echo tc-docs; fi; }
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
    app pane.split --direction "$side" --mod "$(home_mod)" --pane "$hq_pane"
    half="$(printf '%s' "$said" | jq -r .pane)"
    app pane.focus --pane "$hq_pane"
    # A set from before Home was one of the pages in tc-docs has it in a mod of its own.
    [ "$(home_mod)" = tc-home ] || app tc-docs.page=home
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

# The page of shared parts, in a tab of its own.
parts_tab() {
  if [ -n "$parts" ]; then app tab.select --id "$parts"; return; fi
  app tab.new --mod tc-parts --name Parts
  parts="$(printf '%s' "$said" | jq -r .tab)"
  pause 2 # Its page can be turned once it has loaded.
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
    docs) home_half off; side_panel off; sidebar "$OPEN"; docs_tab on; app tc-docs.home ;;
    doc) home_half off; side_panel off; sidebar "$OPEN"; docs_tab on; app tc-docs.open=nav-flicker/plan.md ;;
    changes) docs_tab off; home_half off; sidebar "$OPEN"; side_panel changes ;;
    files) docs_tab off; home_half off; sidebar "$OPEN"; side_panel files; app tc-files.open=src/nav.js; pause 1.2 ;; # The tree opens to it once it has listed src.
    search) docs_tab off; home_half off; side_panel off; sidebar "$OPEN"; open_search ;;
    page) home_half off; side_panel off; sidebar "$OPEN"; docs_tab on ;;
    open) docs_tab off; home_half off; side_panel off; sidebar "$OPEN" ;;
    parts) home_half off; side_panel off; sidebar "$OPEN"; parts_tab ;;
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

# Puts the page of shared parts in the window's copy, and the probe that finds and presses things in each of our mods.
put_parts() {
  local mods="$work/home/try/home/mods" mod
  if [ "$set_name" = parts ]; then
    mkdir -p "$mods/tc-parts/shared"
    cp "$here"/shared/*.js "$mods/tc-parts/shared/" && cp "$here/parts/tc-parts"/* "$mods/tc-parts/" || die "couldn't copy the page of parts"
  fi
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

# More sessions, for a list's harder cases: a long line, a bar nearly full, work of its own, and for `heavy` a crowd.
# Herdr takes a name of 32 letters at most.
more_agents() {
  local n
  [ "$set_name" != few ] || return 0
  agent_in="$work/home/Developer/billing" agent export-retry working "Trying the export again with a longer limit, and writing down which invoices it skips" \
    --label tc.step=plan,build,review --label "ctx=62% 124K/200K" --label "model=Opus 5.6" --label effort=high --label "limits=5h:82: 7d:40:"
  agent checkout-copy idle "Waiting for a word on the button" --label tc.step=plan --label "ctxhigh=91% 182K/200K" --label "model=Sonnet 5.6"
  [ "$set_name" = heavy ] || return 0
  agent move-saved-cards-to-new-checkout blocked "Run node scripts/backfill.mjs --from=2024-01-01 --to=2026-12-31 --tables=customers,addresses,cards,invoices --write against the shared database, or stop here so you can look at the 1,204 rows it would change first?" --label tc.step=plan,build
  agent invoice-links working "請求書の書き出し https://example.com/shop/actions/runs/20418834417/attempts/3/checks?check_suite_focus=true#step:14:1204" --label tc.step=build
  agent x idle "Ok" --label tc.step=plan
  for n in 1 2 3; do
    agent "banner-copy-$n" blocked "Which words go on the banner?" --label tc.step=plan
    agent "tax-rules-$n" working "Reading how each country rounds a line" --label tc.step=build
    agent "old-export-$n" idle "Done, and pushed" --label tc.step=shipped
  done
}

# Photographs each scene of parts/same.mjs in both themes, and once more with what it names filled in, which says where each is.
photograph_parts() {
  local home="$work/home/try/home" scene setup command look
  put_parts
  more_agents
  same() { node "$here/parts/same.mjs" "$@" || die "parts/same.mjs $1 failed"; }
  # Herdr takes a mod's new code within a second, and lists the new sessions.
  pause 2
  HERDR_APP_HOME="$home" herdr-app ls > "$work/ls.json" || die "couldn't list the sessions"
  # The scenes not asked for keep the photos they have.
  [ -z "$parts_wanted" ] || [ ! -d "$out" ] || cp "$out"/*.png "$work/photos/" || die "couldn't copy the photos there are"
  same scenes "$set_name" $parts_wanted > "$work/scenes"
  while read -r scene setup command; do
    arrange "$setup" "$1"
    for look in $command; do app "$look"; done
    # A pane without the keyboard is drawn a little faded, and Home is in one.
    case "$setup" in *-home) app pane.focus --pane "$half" ;; esac
    pause 0.6
    same ask "$scene" act "$work" "$home"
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
