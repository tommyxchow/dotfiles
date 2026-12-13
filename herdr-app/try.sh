#!/usr/bin/env bash
# Tries a mod from this repo in a private Herdr window, so a check never
# touches the person's own window, settings or layout. Its test is try.test.sh.
#
#   try.sh up <dir> [mod folder...]   build <dir>/home from ~/.config/herdr-app
#                                     once, copy each mod folder over its
#                                     installed copy, and open the window if it
#                                     isn't open. Run it again after an edit:
#                                     the copy is the reload, and it fails
#                                     when Herdr's check on the mod does.
#   try.sh wait <dir> [seconds]       wait until the window answers, then fail
#                                     if any mod reports an error (default 30)
#   try.sh shot <dir> <file> [seconds]
#                                     save a frame once it has stopped changing
#                                     for 300ms, apart from the agents' rings,
#                                     so a redraw in flight isn't what you look
#                                     at (default 10; settle.mjs does this)
#   try.sh down <dir>                 close the window and wait until it's gone
#
# Every other window command goes to the private window through
# `HERDR_APP_HOME=<dir>/home herdr-app ...`, which `up` prints. Terminals run in
# the one shared herdr-core, so a terminal started for the private window
# shows in the person's window too. Delete <dir>/home for a fresh copy.
set -u

app="${HERDR_APP:-herdr-app}"
source_home="${TRY_SOURCE_HOME:-$HOME/.config/herdr-app}"
# Seconds between polls; the test sets 0.
poll="${TRY_POLL:-0.2}"
here="$(cd "$(dirname "$0")" && pwd)"

usage() {
  sed -n '5,19p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

window_up() { HERDR_APP_HOME="$1" "$app" status >/dev/null 2>&1; }

# Copies what the window reads from the person's home, never their sessions'
# state, and sizes it to a quarter of the 4K screen ui.md asks about first.
build_home() {
  local home="$1" item
  mkdir -p "$home"
  for item in mods layouts themes fonts icons keys.json installed.json seen.json settings.json update-notes.json; do
    [ -e "$source_home/$item" ] && cp -RL "$source_home/$item" "$home/"
  done
  # -L above: the installer links badge.mjs into the person's tc-side, and a copied
  # link would let a later copy write through it into their checkout.
  # Shared state holds the chosen layout and the welcome card's "finished", so
  # the window opens like the person's. Their draft review comments stay out.
  if [ -f "$source_home/shared.json" ]; then
    tr -d '\r' < "$source_home/shared.json" |
      jq 'with_entries(select(.key | startswith("comments::") | not))' > "$home/shared.json"
  fi
  printf '{"state":"windowed","bounds":[0.0,0.0,1920.0,1080.0]}\n' > "$home/window.json"
}

# Copies one repo mod folder over the private copy the way install.sh does,
# with its functions: only the shared files it imports, those before its own
# files so a reload never sees an import ahead of its file, and only what
# changed. Then Herdr's own check loads it once, so a broken edit fails here
# rather than waiting on the window's reload to show up in status.
copy_mod() {
  local src="${1%/}" home="$2" name dest file out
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
  mkdir -p "$dest"
  {
    for file in $(herdr_shared_imports "$src"); do
      mkdir -p "$dest/shared"
      copy_herdr_file "$DOTFILES/herdr-app/shared/$file" "$dest/shared/$file" "herdr-app/shared/$file"
    done
    for file in "$src"/*; do
      [ -f "$file" ] || continue
      case "$(basename "$file")" in *.test.* | gpui-kit.d.ts | jsconfig.json) continue ;; esac
      copy_herdr_file "$file" "$dest/$(basename "$file")" "$file"
    done
  } | grep -v '^  OK '
  link_herdr_badge "$name"
  if ! out="$("$app" check "$dest" 2>&1)" || printf '%s\n' "$out" | grep -q 'WARN'; then
    printf 'try.sh: herdr-app check on %s:\n%s\n' "$name" "$out" >&2
    return 1
  fi
  printf 'copied %s, check passed\n' "$name"
}

cmd_up() {
  # An empty folder would put the home at /home.
  [ -n "${1:-}" ] || usage
  local dir="$1" home mod
  shift
  home="$dir/home"
  if [ ! -d "$home" ]; then
    build_home "$home"
    printf 'built %s\n' "$home"
  fi
  for mod in "$@"; do
    copy_mod "$mod" "$home" || return 1
  done
  if window_up "$home"; then
    printf 'window already open, mods reload from the copy\n'
  else
    rm -f "$home/herdr-app.sock"
    # Detached with every stream redirected, so the calling tool doesn't wait on it.
    HERDR_APP_HOME="$home" nohup "$app" </dev/null >"$dir/app.log" 2>&1 &
    printf 'opening the window (log: %s)\n' "$dir/app.log"
  fi
  printf 'other commands: HERDR_APP_HOME=%s herdr-app ...\n' "$home"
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

cmd_down() {
  [ -n "${1:-}" ] || usage
  local home="$1/home" start
  window_up "$home" || { printf 'no window open at %s\n' "$home"; return 0; }
  HERDR_APP_HOME="$home" "$app" do window.close >/dev/null
  start=$SECONDS
  while window_up "$home"; do
    if [ $((SECONDS - start)) -ge 10 ]; then
      printf 'try.sh: the window at %s is still answering after 10s\n' "$home" >&2
      return 1
    fi
    sleep "$poll"
  done
  printf 'window closed\n'
}

command="${1:-}"
[ $# -gt 0 ] && shift
case "$command" in
  up) cmd_up "$@" ;;
  wait) cmd_wait "$@" ;;
  shot) cmd_shot "$@" ;;
  down) cmd_down "$@" ;;
  *) usage ;;
esac
