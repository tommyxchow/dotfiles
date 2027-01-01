#!/usr/bin/env bash
# Tries a mod from this repo in a private Herdr window, so a check never
# touches the person's own window, settings, layout or terminals. Its tests are
# the try*.test.sh suites.
#
#   try.sh up <dir> [mod folder...]   build <dir>/home from ~/.config/herdr-app
#                                     once, copy each mod folder over its
#                                     installed copy, and open the window if it
#                                     isn't open. Run it again after an edit:
#                                     the copy is the reload, and it fails
#                                     when Herdr's check on the mod does.
#                                     On a Mac it starts hidden and on Windows
#                                     minimized, so it
#                                     never covers the screen or takes the
#                                     keyboard. A mod that reads
#                                     window().visible sees false there, so
#                                     its timers pause, and the sidebar's
#                                     Spaces list can stay on "Loading...":
#                                     `down`, then TRY_SHOW=1 `up`, opens the
#                                     window normally to check those, and
#                                     on Windows TRY_SHOW=away opens it past the edge of
#                                     the screens, so they run while it still
#                                     covers nothing.
#                                     It opens on one private space, whose
#                                     terminal starts in TRY_FOLDER (default:
#                                     an empty <dir>/space). `down`, then
#                                     TRY_REAL_SPACES=1 `up`, opens it on the
#                                     person's real spaces instead.
#                                     It is 1920 by 1080 at first; `down`, then
#                                     TRY_SIZE=1920x2160 `up`, changes that.
#   try.sh wait <dir> [seconds]       wait until the window answers, then fail
#                                     if any mod reports an error (default 30)
#   try.sh shot <dir> <file> [seconds]
#                                     save a frame once it has stopped changing
#                                     for 300ms, apart from the agents' rings,
#                                     so a redraw in flight isn't what you look
#                                     at (default 10; settle.mjs does this)
#   try.sh hc <dir> <hc arguments...>
#                                     run hc against the window's private core,
#                                     like `run --bg --no-parent --label
#                                     herdr.space=try ...` for one more terminal.
#                                     A Claude session there gets --settings
#                                     '{"remoteControlAtStartup":false}', since
#                                     down kills it, and a killed one would stay
#                                     on the person's claude.ai list
#   try.sh down <dir>                 close the window, wait until it's gone,
#                                     and stop the app process and the private
#                                     core up started, with its terminals. A
#                                     window nobody used for 2 minutes does
#                                     this by itself (try-safe/idle.mjs), and
#                                     every command here then says so
#
# The PC has two private windows at once for all sessions together, so `up` waits in line for one (windows.mjs says who has them).
# TRY_WHY="<why this check needs its own>" may take a third.
#
# A link pressed in the window is a line in <dir>/home/try-safe/opened.log and never opens, and
# what a mod copies is in copied.txt beside it, never on the clipboard. What the system would notify is in told.txt. A drag or a program in a
# terminal copies nothing. Herdr's own Copy still reaches the real clipboard: Ctrl+C on selected
# text in a panel, and `terminal.copy`, like Copy in a terminal's menu. A paste reads the real one
# too, and Docs' "Type into" button pastes, so it types what the person last copied. Press none of these.
# `wait` closes a window where the swap wasn't made.
#
# The window has no GitHub sign-in, so its panels ask GitHub nothing while nobody looks at them. TRY_GITHUB=1 `up`
# opens it with the person's own, for a check that needs real pull requests, and so does TRY_REAL_SPACES=1.
#
# Every other window command goes to the private window through
# `HERDR_APP_HOME=<dir>/home herdr-app ...`, which `up` prints. Delete <dir>/home
# for a fresh copy.
#
# The private space lives in a herdr-core of its own (an HC_SESSION), because a
# window opening on the shared core attaches the terminals of every space there
# for a moment, even those it doesn't show, and that resizes them in the person's
# window. TRY_REAL_SPACES=1 does exactly that, so use it only for a check that
# needs their real spaces or agents on screen, and run `down` right after.
set -u

app="${HERDR_APP:-herdr-app}"
hc="${TRY_HC:-hc}"
source_home="${TRY_SOURCE_HOME:-$HOME/.config/herdr-app}"
# Seconds between polls; the test sets 0.
poll="${TRY_POLL:-0.2}"
here="$(cd "$(dirname "$0")" && pwd)"

usage() {
  sed -n '6,73p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

# Runs hc against the private core named $1. HC_SOCKET would win over the name,
# and the others are the address of the terminal this runs in, on the shared core.
private_hc() {
  local session="$1"
  shift
  (unset HC_SOCKET HC_TERMINAL_SOCKET HC_TERMINAL_ID HC_SCOPE && HC_SESSION="$session" exec "$hc" "$@")
}

# The same for folder $1, with no herdr-core config in sight, for what must not reach the
# person's core even when a socket is set there right after a look at whose core answers. The
# looks themselves go without this, or they would never notice one.
pinned_hc() {
  local none="$1/no-config"
  shift
  XDG_CONFIG_HOME="$none" private_hc "$@"
}

# The private core's name, or a failure when up didn't start one. Only a name up
# made counts, since down stops this core and an empty one means the person's.
core_of() {
  local session
  [ -f "$1/core" ] && read -r session < "$1/core" || return 1
  [[ $session =~ ^try-[0-9]+-[0-9]+$ ]] || return 1
  printf '%s\n' "$session"
}

# Starts a private core holding one space with one terminal.
start_core() {
  local dir="$1" folder="${TRY_FOLDER:-$1/space}" session now made
  [ -n "${TRY_FOLDER:-}" ] || mkdir -p "$folder"
  if ! folder="$(cd "$folder" 2>/dev/null && pwd)"; then
    printf 'try.sh: TRY_FOLDER %s is not a folder\n' "$TRY_FOLDER" >&2
    return 1
  fi
  session="try-$(date +%s)-$$"
  # A socket set in herdr-core's config wins over the name, and then this would be
  # the person's core, which down must never stop. No core answers to a new name, but for
  # the one that asking starts on a Mac and on Linux, whose id is in the new name's folder.
  now="$(core_state "$session")"
  case "$now" in "up $(own_id "$session") "*) ;; up\ *)
    printf 'try.sh: a core already answers to a new private name, so it is a shared one (is a socket set in the herdr-core config?); no window was opened\n' >&2
    return 1 ;;
  esac
  printf '%s\n' "$session" > "$dir/core" || return 1
  rm -f "$dir/core.id"
  # To a file, since the core this starts could hold a pipe open. The second label marks
  # the terminal as this run's, on whichever core it lands.
  if private_hc "$session" run --bg --cwd "$folder" --label herdr.space=try --label "tc.try=$session" </dev/null >"$dir/core.log" 2>&1; then
    now="$(core_state "$session")"
    if save_own_id "$dir" "$session" "$now"; then note_starter "$session" "$dir"; return 0; fi
    [ "$now" != unknown ] || { cant_tell "$session"; return 1; }
    # By its label, since the address up was given can be one of the person's on the
    # core that answers now. A core that did start under this name has the terminal
    # itself, and down ends that one.
    [ -n "$(own_id "$session")" ] || for made in $(addresses "$(private_hc "$session" ls --label "tc.try=$session" --json 2>/dev/null)"); do
      private_hc "$session" kill "$made" >/dev/null 2>&1
      private_hc "$session" rm "$made" >/dev/null 2>&1
    done
    printf 'try.sh: the core answering to %s is not a new one of its own (is a socket set in the herdr-core config?), so at most the terminal just started was ended there, and no window was opened\n' "$session" >&2
  else
    printf 'try.sh: the private space did not start, so no window was opened:\n%s\n' "$(cat "$dir/core.log")" >&2
    # The core can be up even when its terminal isn't.
    now="$(core_state "$session")"
    if save_own_id "$dir" "$session" "$now"; then end_core "$dir"; return 1; fi
    case "$now" in
      up\ *) printf 'try.sh: a core still answers to %s and is not a new one, so it was left alone\n' "$session" >&2 ;;
      unknown) cant_tell "$session"; return 1 ;;
    esac
  fi
  # A core that did start under this name is still out there, so down needs its files.
  [ -n "$(own_id "$session")" ] || rm -f "$dir/core" "$dir/core.log"
  return 1
}

# What hc says of the private name $1: "up <core id> <live terminals> <finished>",
# "gone" when it finds no core there, or "unknown" when that can't be told, like a
# core too busy to answer. All but an "up" get a second look.
core_state() {
  local said look
  for look in 1 2; do
    said="$(private_hc "$1" server status 2>&1 | jq -Rrs 'gsub("\r"; "")
      | [., split("\n")[]] | map(fromjson? | objects) | .[0] // {}
      | if .core.id then "up \(.core.id) \(.live) \(.finished)"
        # No socket or pipe there, or one nothing listens on. hc 0.1.23 has the same kind
        # for a core that is starting, stopping, or slow, so any other words tell nothing.
        elif .error.kind == "unavailable" and (.error.message | tostring | test("os error (2|61|111)\\)"))
        then "gone" else "unknown" end' 2>/dev/null)"
    case "$said" in up\ *) break ;; esac
    [ "$look" = 2 ] || sleep "$poll"
  done
  printf '%s\n' "${said:-unknown}"
}

# The state folder of the core named $1, looked for in the order hc does, on Windows too.
state_of() {
  local state
  if [ -n "${XDG_STATE_HOME:-}" ]; then state="$XDG_STATE_HOME"
  elif [ -n "${LOCALAPPDATA:-}" ]; then state="$(cygpath -u "$LOCALAPPDATA")"
  else state="$HOME/.local/state"; fi
  printf '%s\n' "${state:?}/herdr-core/$1"
}

# The id a core started under the name $1 wrote in its own state folder, or nothing when
# none did. up makes the name up for each run, so this is the id of the core it started.
own_id() {
  local kept
  kept="$(state_of "$1")/core.json"
  [ -f "$kept" ] && jq -r '.id // empty' 2>/dev/null < "$kept" | tr -d '\r'
}

# Notes which session opened this window, with the core named $1. A core outlives a window that is stopped from outside and says
# nothing of whose it is, so the sidebar's leftovers.mjs reads this to end it once that session is over.
note_starter() {
  local mark kept
  kept="$(state_of "$1")/started-by"
  for mark in CLAUDECODE CLAUDE_PID CLAUDE_CODE_SESSION_ID OPENCODE HC_TERMINAL_ID HC_SESSION CLAUDE_CONFIG_DIR; do
    [ -z "${!mark:-}" ] || printf '%s=%s\n' "$mark" "${!mark}"
  done > "$kept"
  # Where its folder is, for a core that lost its window while that session goes on.
  mark="$2"
  ! command -v cygpath >/dev/null 2>&1 || mark="$(cygpath -m "$2")"
  printf 'TRY_DIR=%s\n' "$mark" >> "$kept"
}

# Says that the window of folder $1 closed by itself, and then $2, and fails unless it did.
told_closed() {
  local at="" why=""
  [ -s "$1/closed" ] && read -r at why < "$1/closed" || [ -n "$at" ] || return 1
  at="$(date -d "@$at" +%I:%M%p 2>/dev/null || date -r "$at" +%I:%M%p)"
  printf 'try.sh: this window closed by itself at %s, after %s. %s\n' "$(printf '%s' "${at#0}" | tr APM apm)" "${why:-2 minutes unused}" "$2" >&2
}

# Saves the id down checks before it ends anything in folder $1, and fails unless the core
# in $3, an "up" from core_state, is the one that ran under the name $2. Answering to the
# name isn't enough, since a socket set in the config makes that the person's core, and
# neither is what it holds: every core starts its addresses at t1, and theirs can be empty.
save_own_id() {
  local id
  id="$(own_id "$2")"
  [ -n "$id" ] || return 1
  case "$3" in "up $id "*) printf '%s\n' "$id" > "$1/core.id" ;; *) return 1 ;; esac
}

addresses() { printf '%s' "$1" | jq -r '.. | objects | .address? // empty' | tr -d '\r'; }

cant_tell() {
  printf 'try.sh: could not tell whether the private core %s is still running, so its files were kept; run down again\n' "$1" >&2
}

# Ends the private core with every terminal in it, and deletes its state folder.
# It ends nothing unless the core answering to the name is still the one up
# started, checked again right before the stop, and forgets it only once it is gone.
end_core() {
  local session terminal terminals folder saved now
  session="$(core_of "$1")" || return 0
  saved="$(cat "$1/core.id" 2>/dev/null)"
  now="$(core_state "$session")"
  # up saves no id when the core doesn't answer it.
  if [ -z "$saved" ] && save_own_id "$1" "$session" "$now"; then saved="$(cat "$1/core.id")"; fi
  case "$now" in "up $saved "*)
    # A stop alone parks terminals for the next start rather than ending them.
    terminals="$(pinned_hc "$1" "$session" ls --json 2>/dev/null)" || { cant_tell "$session"; return 1; }
    for terminal in $(addresses "$terminals"); do
      # Looked at again before each one: the name can come to mean the person's core halfway.
      case "$(core_state "$session")" in "up $saved "*) ;; *) break ;; esac
      pinned_hc "$1" "$session" kill "$terminal" >/dev/null 2>&1
    done
    now="$(core_state "$session")"
    case "$now" in "up $saved "*)
      if pinned_hc "$1" "$session" server stop >/dev/null 2>&1; then now=gone; else now="$(core_state "$session")"; fi ;;
    esac ;;
  esac
  case "$now" in
    gone) ;;
    unknown) cant_tell "$session"; return 1 ;;
    "up $saved "*) printf 'try.sh: the private core %s is still running; run down again\n' "$session" >&2; return 1 ;;
    *)
      printf 'try.sh: the core answering to %s is not the one up started (is a socket set in the herdr-core config?), so down left it alone; stop the private core by hand once you know which it is\n' "$session" >&2
      return 1 ;;
  esac
  folder="$(state_of "$session")"
  rm -rf "${folder:?}"
  rm -f "$1/core" "$1/core.id" "$1/core.log"
  printf 'private space ended\n'
}

window_up() { HERDR_APP_HOME="$1" "$app" status >/dev/null 2>&1; }

# Copies what the window reads from the person's home, never their sessions'
# state.
build_home() {
  local home="$1" item
  mkdir -p "$home"
  set --
  for item in mods layouts themes fonts icons keys.json installed.json seen.json settings.json update-notes.json; do
    [ ! -e "$source_home/$item" ] || set -- "$@" "$item"
  done
  # Without the editor typings: they're three quarters of it, no window reads them, and Windows Defender reads every
  # file written. -h, since the installer links badge.mjs into the person's tc-side, and a copied link would let a later
  # copy write through it into their checkout.
  [ $# = 0 ] || tar -C "$source_home" --exclude='*.d.ts' -chf - "$@" | tar -C "$home" -xf -
  # Every window starts in the theme our layout names, so two sessions' pictures are of the same thing: one picked here last night was in some
  # of them and not in others (2026-12-26). Another is put on by its name (pick-theme.mjs).
  if [ -f "$home/layouts/.state/tc.json" ]; then
    jq 'del(.theme)' "$home/layouts/.state/tc.json" > "$home/state.new" && mv "$home/state.new" "$home/layouts/.state/tc.json"
  fi
  copy_shared "$home"
}
copy_shared() {
  local home="$1"
  # Shared state holds the chosen layout and the welcome card's "finished", so
  # the window opens like the person's. Of what our mods keep there only how things look goes along, by name here, and the
  # answers that went. The rest is told again in seconds, and it names teammates' pull requests and the person's docs
  # and sessions, with their last words, while photos.sh shows this home as made up. What they haven't sent stays out too: draft
  # comments, answers that never went, may not have or were only copied, changes to ones that did, and a send
  # that's under way, which this window would send once more.
  if [ -f "$source_home/shared.json" ]; then
    tr -d '\r' < "$source_home/shared.json" |
      jq 'def out: .sent? and (.copied | not);
        def went: if type == "object" and (.said | type) == "object" then
          .said |= (map_values(if type != "object" then empty elif out then . elif .was | out then .was else empty end)) else . end;
        def only($keys): if type == "object" then with_entries(select(.key | IN($keys[]))) else . end;
        with_entries(select(.key | (test("^(tc[.-]|comments::)") | not) or IN("tc.docs.answers", "tc.side.answers", "tc.docs.font",
            "tc.docs.opens-in", "tc.wide", "tc.wrapLines", "tc-changes.tabWidth", "tc.sideWidth", "tc.side.split.px"))
          | if .key == "tc.docs.answers" then .value[]? |= (went | only(["from", "said", "held", "settled", "named"]))
            elif .key == "tc.side.answers" then .value |= (went | only(["open", "said", "links"])) else . end)' > "$home/shared.json"
  fi
}

# The window first opens at a quarter of the 4K screen ui-done.md asks about first,
# then at the size it was left at, unless TRY_SIZE says otherwise.
set_size() {
  local size="${TRY_SIZE:-}"
  [ -n "$size" ] || [ ! -f "$1/window.json" ] || return 0
  size="${size:-1920x1080}"
  if ! printf '%s\n' "$size" | grep -Eqx '[0-9]+x[0-9]+'; then
    printf 'try.sh: TRY_SIZE is a width and a height, like 1920x2160, not %s\n' "$size" >&2
    return 1
  fi
  printf '{"state":"windowed","bounds":[0.0,0.0,%s.0,%s.0]}\n' "${size%x*}" "${size#*x}" > "$1/window.json"
}

# Copies one repo mod folder over the private copy the way install.sh does,
# with its functions: only the shared files it imports, those before its own
# files so a reload never sees an import ahead of its file, and only what
# changed. Then Herdr's own check loads it once, so a broken edit fails here
# rather than waiting on the window's reload to show up in status.
copy_mod() {
  local src="${1%/}" home="$2" name dest file files shared same out copied mark herdr passed=""
  if [ ! -f "$src/mod.json" ]; then
    printf 'try.sh: %s is not a mod folder (no mod.json)\n' "$src" >&2
    return 1
  fi
  name="$(basename "$src")"
  dest="$home/mods/$name"
  # The shared files and badge.mjs are found from the checkout the mod sits in.
  if [ "$(cd "$src/.." && pwd)" != "$(cd "$src/../../.." && pwd)/herdr-app/mods" ]; then
    printf 'try.sh: %s is not in a checkout'"'"'s herdr-app/mods folder, so its shared files can'"'"'t be found\n' "$src" >&2
    return 1
  fi
  # install-mods.sh reads these; link() copies, so nothing in the private home
  # points back into a checkout.
  DOTFILES="$(cd "$src/../../.." && pwd)"
  HERDR_APP_DIR="$home"
  link() { [ -f "$DOTFILES/$1" ] && rm -f "$2" && cp "$DOTFILES/$1" "$2"; }
  . "$here/install-mods.sh"
  use_herdr_custom "$(dirname "$home")"
  shared="$(herdr_shared_imports "$src")"
  files="$(herdr_mod_files "$src")"
  same="$(same_herdr_files "$name" "$dest")"
  # A panel that passed here and is the same to the byte passes again, and the check takes seconds. The mark sits in the
  # home, so a fresh copy has none, it's gone before anything is copied, in case this stops halfway, and it has
  # the date of the Herdr that checked, so an update, which can bring an older date, checks again.
  mark="$home/try-safe/passed-$name" herdr="$(command -v "$app")"
  if [ -f "$mark" ]; then
    [ "$mark" -nt "$herdr" ] || [ "$mark" -ot "$herdr" ] || passed=1
    rm -f "$mark"
  fi
  # Once, not in the loop: one for each of a hundred shared files was half of an up on Windows.
  mkdir -p "$dest${shared:+/shared}"
  copied="$({
    copy_herdr_file "$src/mod.json" "$dest/mod.json" "$src/mod.json"
    for file in $shared; do
      find_shared_file "$file"
      copy_herdr_file "$SHARED_FROM" "$dest/shared/$file" "herdr-app/shared/$file"
    done
    for file in $files; do
      [ "$file" = mod.json ] || copy_herdr_file "$src/$file" "$dest/$file" "$src/$file"
    done
  } | grep -v '^  OK ')"
  # A script here can use one of another mod's, whose copy in the home can be from before it had it.
  for file in $(grep -ohE '"\.\./[a-z][a-z-]*/[^"/]+\.mjs"' "$src"/*.mjs 2>/dev/null | tr -d '"' | sort -u); do
    file="${file#../}"
    [ -f "$src/../$file" ] || continue # badge.mjs isn't kept in tc-side, and link_herdr_badge brings it.
    cmp -s "$src/../$file" "$home/mods/$file" || { mkdir -p "$home/mods/${file%/*}" && cp "$src/../$file" "$home/mods/$file"; }
  done
  link_herdr_badge "$name"
  mkdir -p "$home/try-safe"
  if [ -n "$copied" ]; then
    printf '%s\n' "$copied"
  elif [ -n "$passed" ]; then
    touch -r "$herdr" "$mark"
    printf '%s is as it was, check passed before\n' "$name"
    return 0
  fi
  if ! out="$("$app" check "$dest" 2>&1)" || printf '%s\n' "$out" | grep -q 'WARN'; then
    printf 'try.sh: herdr-app check on %s:\n%s\n' "$name" "$out" >&2
    return 1
  fi
  touch -r "$herdr" "$mark"
  printf 'copied %s, check passed\n' "$name"
}

# Keeps the window's links and copies from the person's browser and clipboard. try-safe holds what
# mods open and copy, and Herdr's settings and keys turn
# off what a terminal copies by itself. Run each time the window opens, since a check can put its own layout in.
make_safe() {
  mkdir -p "$1/mods/try-safe/shared" "$1/try-safe" && cp "$here/shared/where.js" "$here/shared/unless-cut.js" "$1/mods/try-safe/shared/" && cp "$here"/try-safe/*.js* "$here/try-safe/idle.mjs" "$here/try.sh" "$here/windows.mjs" "$here/in-linux.mjs" "$1/mods/try-safe/" && node "$here/try-home.mjs" "$1"
}

# This checkout's layout in place of the installed one, whose sizes another version's panels may not fit.
own_layout() {
  local version
  version="$("$app" --version | tr -d '\r' | awk '{print $NF}')"
  set -- "$1" "${1%/*}/custom.js" # What use_herdr_custom made as a panel was copied, if this checkout has one.
  [ -s "$2" ] || set -- "$1"
  if ! node "$here/make-layout.mjs" "$1/layouts/main.json" "$version" ${2:+"$2"} > "$1/layout.new"; then
    rm -f "$1/layout.new"
    printf 'try.sh: make-layout.mjs failed, so the window was not opened\n' >&2
    return 1
  fi
}

# Herdr doesn't report input across all panels and terminals. Even an unresponsive window may hold unsent text.
layout_in_use() {
  [ -n "${TRY_LAYOUT:-}" ] && { [ -e "$1/app.pid" ] || [ -e "$1/core" ] || window_up "$1/home"; }
}

prepare_layout() {
  local home="$1/home"
  case "$TRY_LAYOUT" in
    installed) cp "$source_home/layouts/tc.json" "$home/layout.new" || return 1 ;;
    *) own_layout "$home" || return 1 ;;
  esac
  if [ "$2" = busy ] || layout_in_use "$1"; then
    rm -f "$home/layout.new"
    printf 'try.sh: the layout changed and the window may have unsent text. Save it and run close first.\n' >&2
    return 1
  fi
  mv "$home/layout.new" "$home/layouts/tc.json"
}

# Opens the window of folder $1, whose home is $2, once it's this one's turn.
open_window() {
  local dir="$1" home="$2" exe
  # One left by a window closed by hand or crashed, which would pile up.
  stop_app "$dir" && end_core "$dir" || return 1
  rm -f "$home/herdr-app.sock"
  set_size "$home" || return 1
  # What the last window opened and copied goes too, or a check could read it as this one's.
  rm -f "$home/try-safe/ready" "$home/try-safe/opened.log" "$home/try-safe/copied.txt" "$home/try-safe/told.txt" "$home/try-safe/delayed"
  make_safe "$home" || { printf 'try.sh: the private window could not be kept from your browser and clipboard, so it was not opened\n' >&2; return 1; }
  # The made-up Herdr to click around in (mock.mjs), whose panels are all kept from what's real before one of them loads.
  [ -z "${TRY_MOCK:-}" ] || node "$TRY_MOCK" put "$home" || { printf 'try.sh: the made-up window could not be kept from what is real, so it was not opened\n' >&2; return 1; }
  if [ -z "${TRY_REAL_SPACES:-}" ]; then
    start_core "$dir" || return 1
    # The app finds its core the way hc does.
    unset HC_SOCKET HC_TERMINAL_SOCKET HC_TERMINAL_ID HC_SCOPE
    # Never open without a name: an empty one is the person's core.
    HC_SESSION="$(core_of "$dir")" || return 1
    export HC_SESSION
    printf 'export const core = "%s";\n' "$HC_SESSION" > "$home/mods/try-safe/core.js" || return 1
    # Film an existing set of sessions from the first frame, before the window has read any of them.
    if [ -n "${TRY_FIRST:-}" ]; then
      node "$here/photos-demo.mjs" reviews "${TRY_FIRST_SET:-after}" > "$home/mods/tc-side/reviews.mjs" || { end_core "$dir"; return 1; }
      if [ -z "${TRY_LATE_SESSIONS:-}" ]; then
        node "$here/stand-ins.mjs" start "$dir" "$dir/demo" "${TRY_FIRST_SET:-after}" || { end_core "$dir"; return 1; }
      fi
    fi
    if [ -z "${TRY_GITHUB:-}" ]; then
      # A folder that isn't there, so gh is signed out and stops before it asks.
      unset GH_TOKEN GITHUB_TOKEN GH_ENTERPRISE_TOKEN GITHUB_ENTERPRISE_TOKEN GH_HOST
      export GH_CONFIG_DIR="$dir/no-github"
    fi
  fi
  if [ "${TRY_SHOW:-}" != 1 ] && [ "$(uname -s)" = Darwin ]; then
    start_hidden "$home" "$dir" || {
      printf 'try.sh: could not open and hide the private Herdr window (see %s/app.log)\n' "$dir" >&2
      if [ -f "$dir/app.pid" ]; then
        stop_app "$dir"
      else
        # Launch Services can start the app even when we never get exactly one pid.
        # Recheck the private log before stopping each writer, including a late arrival.
        local pid started
        while read -r pid; do
          [[ $pid =~ ^[1-9][0-9]*$ ]] || continue
          started="$(started_at "$pid")"
          [ -n "$started" ] && hidden_writers "$dir/app.log" | grep -qx "$pid" || continue
          printf '%s %s\n' "$pid" "$started" > "$dir/app.pid" && stop_app "$dir"
        done < <(hidden_writers "$dir/app.log")
      fi
      end_core "$dir"
      return 1
    }
  elif [ "${TRY_SHOW:-}" != 1 ] && exe="$(windows_exe)"; then
    start_minimized "$exe" "$home" "$dir" || { end_core "$dir"; return 1; }
  else
    # Detached with every stream redirected, so the calling tool doesn't wait on it.
    HERDR_APP_HOME="$home" nohup "$app" </dev/null >"$dir/app.log" 2>&1 &
    # down ends this process: on macOS, closing the last window leaves the app
    # running with its own Dock icon. Its start time goes beside the pid, so
    # down never stops a process that reused the pid.
    printf '%s %s\n' "$!" "$(settled_start "$!")" > "$dir/app.pid"
  fi
  [ -z "$(jq -r '.wsl // empty' "$home/settings.json" 2>/dev/null)" ] || look_from_here "$home" </dev/null >>"$dir/idle.log" 2>&1 &
  printf 'opening the window (log: %s)\n' "$dir/app.log"
}
# Judges whether window $1 is unused, as try-safe does in any other one (its main.js says why not there).
look_from_here() {
  local mine missed=0
  mine="$(cat "$1/../app.pid" 2>/dev/null)"
  # A busy PC has a window that answers late, or not every time, so only one that's closed or silent for five minutes is given up.
  while [ "$missed" -lt 10 ]; do
    sleep "${TRY_LOOK:-30}"
    [ "$(cat "$1/../app.pid" 2>/dev/null)" = "$mine" ] || return 0
    if window_up "$1"; then
      missed=0
      HERDR_APP_HOME="$1" node "$1/mods/try-safe/idle.mjs" "$(cat "$1/try-safe/seen" 2>/dev/null || echo 0)"
    else
      missed=$((missed + 1))
    fi
  done
}

cmd_up() {
  # An empty folder would put the home at /home.
  [ -n "${1:-}" ] || usage
  # First of all, since the last window in that folder may still be closing.
  node "$here/windows.mjs" take "$1" || return 1
  up_in_turn "$@" && return
  layout_in_use "$1" || window_up "$1/home" || node "$here/windows.mjs" give "$1"
  return 1
}
up_in_turn() {
  local dir="$1" home mod session
  shift
  home="$dir/home"
  if [ ! -d "$home" ]; then
    build_home "$home"
    printf 'built %s\n' "$home"
  elif layout_in_use "$dir"; then
    # Report a broken layout before asking for a close. Leave even the running panels alone.
    prepare_layout "$dir" busy
    return 1
  elif [ -n "${TRY_FRESH:-}" ] && ! window_up "$home"; then
    node "$here/fresh-home.mjs" "$source_home" "$home" && copy_shared "$home" || return 1
  fi
  for mod in "$@"; do
    copy_mod "$mod" "$home" || return 1
  done
  [ -z "${TRY_LAYOUT:-}" ] || prepare_layout "$dir" new || return 1
  if window_up "$home"; then
    printf 'window already open, mods reload from the copy\n'
    [ -z "${TRY_SIZE:-}" ] || printf 'it keeps its size: run down first to open it at TRY_SIZE\n'
    [ -z "${TRY_SHOW:-}" ] || printf 'it stays as it was opened: run down first to open it with TRY_SHOW=%s\n' "$TRY_SHOW"
    [ -z "${TRY_REAL_SPACES:-}" ] || ! core_of "$dir" >/dev/null ||
      printf 'it stays on its private space: run down first to open it with TRY_REAL_SPACES=1\n'
  else
    open_window "$dir" "$home" || return 1
  fi
  : > "$dir/used"
  printf 'other commands: HERDR_APP_HOME=%s herdr-app ...\n' "$home"
  printf 'when you are done: try.sh down %s (left alone, it closes after 2 minutes unused)\n' "$dir"
  if session="$(core_of "$dir")"; then
    printf 'its terminals: try.sh hc %s run --bg --no-parent --label herdr.space=try ...\n' "$dir"
  else
    printf 'this window is on the real spaces and resizes their terminals: run down as soon as you have the frame\n'
  fi
}

cmd_wait() {
  [ -n "${1:-}" ] || usage
  local home="$1/home" seconds="${2:-30}" start status errors
  start=$SECONDS
  until window_up "$home"; do
    if [ $((SECONDS - start)) -ge "$seconds" ]; then
      printf 'try.sh: no window answered at %s within %ss\n' "$home" "$seconds" >&2
      [ -s "$1/app.log" ] && tail -n 5 "$1/app.log" >&2
      return 1
    fi
    sleep "$poll"
  done
  until [ -f "$home/try-safe/ready" ]; do
    if [ $((SECONDS - start)) -ge "$seconds" ]; then
      printf 'try.sh: links and copies in this window would reach your browser and clipboard, so it was closed. Did a Herdr update move what try-safe/guard.js swaps?\n' >&2
      HERDR_APP_HOME="$home" "$app" status | jq '.errors' >&2
      cmd_down "$1" >&2
      return 1
    fi
    sleep "$poll"
  done
  status="$(HERDR_APP_HOME="$home" "$app" status | tr -d '\r')"
  errors="$(printf '%s\n' "$status" | jq -c '.errors')"
  if [ "$errors" != "[]" ]; then
    printf 'try.sh: the window is up but reports errors:\n%s\n' "$(printf '%s\n' "$status" | jq '.errors')" >&2
    return 1
  fi
  printf 'window up after %ss, no errors\n' "$((SECONDS - start))"
}

cmd_shot() {
  [ -n "${1:-}" ] && [ -n "${2:-}" ] || usage
  HERDR_APP_HOME="$1/home" HERDR_APP="$app" node "$here/settle.mjs" "$2" "${3:-10}"
}

cmd_hc() {
  [ -n "${2:-}" ] || usage
  local session
  if ! session="$(core_of "$1")"; then
    printf 'try.sh: no private core at %s; run up first\n' "$1" >&2
    return 1
  fi
  # As down does, since a command like kill would reach the person's terminals.
  case "$(core_state "$session")" in
    "up $(cat "$1/core.id" 2>/dev/null) "*) ;;
    up\ *)
      printf 'try.sh: the core answering to %s is not the one up started (is a socket set in the herdr-core config?), so nothing was sent to it\n' "$session" >&2
      return 1 ;;
    *) printf 'try.sh: the private core %s does not answer, so nothing was sent to it\n' "$session" >&2; return 1 ;;
  esac
  # The programs run starts would get the empty config too.
  if [ "$2" = run ]; then shift; private_hc "$session" "$@"; else pinned_hc "$1" "$session" "${@:2}"; fi
}

close_window() {
  local home="$1/home" start
  if window_up "$home"; then
    HERDR_APP_HOME="$home" "$app" do window.close >/dev/null
    start=$SECONDS
    while window_up "$home"; do
      if [ $((SECONDS - start)) -ge 10 ]; then
        printf 'try.sh: the window at %s is still answering after 10s\n' "$home" >&2
        stop_app "$1"
        end_core "$1"
        return 1
      fi
      sleep "$poll"
    done
    printf 'window closed\n'
  else
    printf 'no window open at %s\n' "$home"
  fi
}

cmd_down() {
  [ -n "${1:-}" ] || usage
  # Nobody gets its turn until all of it is gone. One that was to close for being unused stays when somebody just took it up.
  node "$here/windows.mjs" closing "$1"
  # Cleanup of a stopped run takes success as permission to remove the home, even before app.pid exists.
  [ $? != 3 ] || { [ -z "${TRY_STOPPED:-}" ]; return; }
  [ -z "${TRY_UNUSED:-${TRY_OVER:-}}" ] || printf '%s' "${TRY_UNUSED:-$TRY_OVER}" > "$1/closed"
  close_window "$1" || return 1
  local failed=0
  stop_app "$1" || failed=1
  end_core "$1" || failed=1
  [ "$failed" = 1 ] || node "$here/windows.mjs" give "$1"
  return "$failed"
}

# Launch Services starts a new instance, so $! would be open itself. Only the private instance writes to this
# home's log. Look up that file descriptor, never a process list with everyone's environment in it.
hidden_writers() {
  lsof -nP -t -a -c Herdr -d 1 "$1" 2>/dev/null
}

start_hidden() {
  local home="$1" dir="$2" log="$2/app.log" exe bundle name pid started end
  exe="$(perl -MCwd=realpath -e 'print realpath($ARGV[0])' "$(command -v "$app")")" || return 1
  case "$exe" in *.app/Contents/MacOS/Herdr) bundle="${exe%/Contents/MacOS/Herdr}" ;; *) return 1 ;; esac
  command -v lsof >/dev/null && command -v osascript >/dev/null || return 1
  set -- -n -g -j --stdout "$log" --stderr "$log" --env "HERDR_APP_HOME=$home"
  for name in PATH HOME USERPROFILE XDG_STATE_HOME HC_SESSION GH_CONFIG_DIR HERDR_APP_NO_SOUND HERDR_APP_NO_UPDATE DO_NOT_TRACK \
    TRY_HOLDER CLAUDE_CODE_SESSION_ID TRY_SESSIONS CLAUDE_CONFIG_DIR; do
    [ -z "${!name:-}" ] || set -- "$@" --env "$name=${!name}"
  done
  : > "$log" || return 1
  env -i PATH="$PATH" open "$@" "$bundle" || return 1
  end=$((SECONDS + 30))
  until pid="$(hidden_writers "$log")" && [[ $pid =~ ^[1-9][0-9]*$ ]]; do
    [ "$SECONDS" -lt "$end" ] || return 1
    sleep "$poll"
  done
  started="$(started_at "$pid")"
  [ -n "$started" ] || return 1
  printf '%s %s\n' "$pid" "$started" > "$dir/app.pid" || return 1
  # Direct Objective-C calls through the JavaScript bridge. No Application(), System Events or accessibility.
  # -j alone can be undone when the window first draws. Keep it hidden until the private guard has loaded.
  osascript -l JavaScript - "$pid" "$home" <<'JS'
ObjC.import("AppKit");
function run([pid, home]) {
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(pid));
    if (!app.isNil()) {
      if (app.isTerminated) break;
      if (!app.isHidden) app.hide;
      else if (app.isFinishedLaunching && !app.isActive &&
          $.NSFileManager.defaultManager.fileExistsAtPath(home + "/try-safe/ready")) return;
    }
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.02));
  }
  throw Error("Herdr did not finish opening hidden");
}
JS
}

# The app's .exe as a Windows path, or a failure anywhere but Windows (and for
# the tests' stub, which is a shell script).
windows_exe() {
  local path
  path="$(command -v "$app")" && [ -f "${path%.exe}.exe" ] && cygpath -w "${path%.exe}.exe" 2>/dev/null
}

# Starts the app minimized without focus, and records its Windows pid and start
# time, marked "win" since Git Bash's own pids are different ones. It calls
# CreateProcess because Start-Process's Minimized (show value 2) still takes the
# keyboard for a second; 7 is SW_SHOWMINNOACTIVE, which doesn't. The app inherits
# the log as its output, so PowerShell writes the pid file itself and its own
# output goes to files: the app would hold a pipe open and hang the caller.
start_minimized() {
  rm -f "$3/app.pid" "$3/app.log"
  TRY_EXE="$1" HERDR_APP_HOME="$2" TRY_DIR="$(cygpath -w "$3")" powershell.exe -NoProfile -Command '
    $ErrorActionPreference = "Stop"
    Add-Type -TypeDefinition @"
      using System; using System.ComponentModel; using System.Diagnostics; using System.IO; using System.Runtime.InteropServices;
      public static class Quiet {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct Startup { public int cb; public string a, desktop, title; public int x, y, w, h, cw, ch, fill, flags; public short show, b; public IntPtr c, input, output, error; }
        [StructLayout(LayoutKind.Sequential)]
        struct Info { public IntPtr process, thread; public int pid, tid; }
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool CreateProcessW(string exe, string args, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string dir, ref Startup s, out Info i);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int show);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
        // Restored without focus (SW_SHOWNOACTIVATE), then put behind everything
        // and past the left edge, since Windows moves a window restored out there back.
        public static void Away(IntPtr h) {
          ShowWindow(h, 4);
          SetWindowPos(h, new IntPtr(1), -20000, 0, 0, 0, 0x11); // SWP_NOSIZE and SWP_NOACTIVATE
        }
        [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
        public static int Start(string exe, string log) {
          using (var file = new FileStream(log, FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Inheritable)) {
            var s = new Startup(); s.cb = Marshal.SizeOf(typeof(Startup)); s.show = 7;
            s.flags = 0x101; // STARTF_USESHOWWINDOW and STARTF_USESTDHANDLES
            s.output = s.error = file.SafeFileHandle.DangerousGetHandle();
            Info i;
            // 0x08000000 is CREATE_NO_WINDOW: no console window either.
            if (!CreateProcessW(exe, null, IntPtr.Zero, IntPtr.Zero, true, 0x08000000, IntPtr.Zero, null, ref s, out i)) throw new Win32Exception();
            // It has started once it has a window. One that quits instead can take seconds to on a
            // busy machine, and is asked through the handle, since an app already gone has no pid to look up.
            bool exited = false, shown = false;
            for (var clock = Stopwatch.StartNew(); !exited && !shown && clock.ElapsedMilliseconds < 10000;) {
              exited = WaitForSingleObject(i.process, 50) == 0;
              try { using (var p = Process.GetProcessById(i.pid)) shown = p.MainWindowHandle != IntPtr.Zero; } catch (Exception) { }
            }
            CloseHandle(i.process); CloseHandle(i.thread);
            if (exited) throw new Exception("it exited right away");
            return i.pid;
          }
        }
      }
"@
    $started = [Quiet]::Start($env:TRY_EXE, "$env:TRY_DIR\app.log")
    # It can still go right after its window came up.
    $p = Get-Process -Id $started -ErrorAction SilentlyContinue
    if (-not $p) { throw "it exited right away" }
    [IO.File]::WriteAllText("$env:TRY_DIR\app.pid", "win $($p.Id) $($p.StartTime.Ticks)`n")
    if ($env:TRY_SHOW -eq "away") {
      for ($i = 0; $i -lt 100 -and $p.MainWindowHandle -eq 0; $i++) { Start-Sleep -Milliseconds 50; $p.Refresh() }
      [Quiet]::Away($p.MainWindowHandle)
    }' </dev/null >/dev/null 2>"$3/start.log"
  grep -q '^win [0-9][0-9]* [0-9][0-9]*$' "$3/app.pid" 2>/dev/null && return 0
  printf 'try.sh: the app did not start:\n%s\n' "$(cat "$3/start.log" "$3/app.log" 2>/dev/null)" >&2
  rm -f "$3/app.pid"
  return 1
}

# A process's start time, to tell it from a later one with the same pid. Git
# Bash's ps has no -o, so where /proc exists (Git Bash, Linux) this reads
# field 22 of its stat line, counted after the command name, which can hold
# spaces; macOS has no /proc and uses ps.
started_at() {
  if [ -r "/proc/$1/stat" ]; then
    sed 's/.*) //' "/proc/$1/stat" | awk '{ print $20 }'
  else
    ps -p "$1" -o lstart= 2>/dev/null | sed 's/ *$//'
  fi
}

# The same for a process just started, once two reads agree: Git Bash gives one a
# new start time when the real program takes over, which a busy machine puts off,
# and `down` would then never know it again. Linux and macOS keep the first one.
settled_start() {
  local was="" now
  now="$(started_at "$1")"
  if command -v cygpath >/dev/null 2>&1; then
    until [ "$was" = "$now" ]; do
      sleep 0.3
      was="$now"
      now="$(started_at "$1")"
    done
  fi
  printf '%s\n' "$now"
}

# Ends the process `up` started, only while its start time still matches, and
# keeps its pid file for another try when it doesn't end.
stop_app() {
  local pid_file="$1/app.pid" pid started start said dump
  [ -f "$pid_file" ] || return 0
  read -r pid started < "$pid_file"
  if [ "$pid" = win ]; then
    if ! said="$(TRY_PID="${started% *}" TRY_TICKS="${started#* }" powershell.exe -NoProfile -Command '
      $p = Get-Process -Id $env:TRY_PID -ErrorAction SilentlyContinue
      if ($p -and "$($p.StartTime.Ticks)" -eq $env:TRY_TICKS -and -not $p.WaitForExit(2000)) {
        $p | Stop-Process -Force
        if (-not $p.WaitForExit(5000)) { exit 1 }
        "app stopped"
      }
      exit 0' </dev/null)"; then
      printf 'try.sh: the app (pid %s) is still running after a stop\n' "${started% *}" >&2
      return 1
    fi
    # On 2026-12-26 twelve crashed as they closed and nobody saw, and the same fault ended the real one an hour later.
    dump="$(cygpath -u "${LOCALAPPDATA:-$HOME/AppData/Local}" 2>/dev/null)/CrashDumps/herdr-app.exe.${started% *}.dmp"
    if [ "$dump" -nt "$pid_file" ]; then
      printf 'try.sh: THIS WINDOW CRASHED (%s). The same code can end the real one: herdr-app/guide/code.md, "What ends the whole window"\n' "$dump" |
        tee "$1/crashed" >&2
    fi
    rm -f "$pid_file"
    [ -z "$said" ] || printf '%s\n' "$said" | tr -d '\r'
    return 0
  fi
  [ -n "$started" ] && [ "$(started_at "$pid")" = "$started" ] || { rm -f "$pid_file"; return 0; }
  kill "$pid" 2>/dev/null
  start=$SECONDS
  while kill -0 "$pid" 2>/dev/null; do
    if [ $((SECONDS - start)) -ge 5 ]; then
      printf 'try.sh: the app (pid %s) is still running 5s after a stop\n' "$pid" >&2
      return 1
    fi
    sleep 0.1
  done
  rm -f "$pid_file"
  printf 'app stopped\n'
}

command="${1:-}"
[ $# -gt 0 ] && shift
case "$command" in up | wait | shot | hc)
  # Each use starts the two minutes over. A window that has closed says so in place of a failure nobody can read.
  if [ -n "${1:-}" ] && [ -d "$1" ]; then
    if [ "$command" = up ]; then told_closed "$1" "It opens again now."
    elif told_closed "$1" "Open it again the way it was opened, with: try.sh up $1"; then exit 1; fi
    rm -f "$1/closed"
    : > "$1/used"
  fi ;;
esac
case "$command" in
  up) cmd_up "$@" ;;
  wait) cmd_wait "$@" ;;
  shot) cmd_shot "$@" ;;
  hc) cmd_hc "$@" ;;
  down) cmd_down "$@" ;;
  *) usage ;;
esac
