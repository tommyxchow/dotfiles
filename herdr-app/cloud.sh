#!/usr/bin/env bash
# Gets Herdr to open and draw on a Linux computer with no screen and no graphics card, like a cloud session's, and runs a
# command there with it. Its test is cloud.test.sh.
#
#   cloud.sh                    puts what's missing in place, and says what took how long
#   cloud.sh <command...>       the same, and then runs the command with the window's screen, like
#                               cloud.sh node herdr-app/win.mjs --demo "do tc-docs.page=home" "shot home.png" close
#   cloud.sh pictures <folder>  Home, Docs, Changes, Activity and Analytics on made-up data, dark and light, as <folder>/<page>-<theme>.png
#
# What it puts in place, each only once: the system's packages (Mesa's Vulkan driver that draws on the processor, a virtual screen, and
# what moves its pointer), Herdr from its own installer, a virtual screen for these windows alone, and a Herdr home with this
# checkout's panels, which try.sh and win.mjs copy from. That home is in the state folder and never ~/.config/herdr-app, and nothing
# here reaches the person's own herdr-core or a screen of theirs.
# Nothing here runs by itself. The screen stays up until the computer goes, so the next call starts at once.
set -eu

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
state="${XDG_STATE_HOME:-$HOME/.local/state}/herdr-cloud"
packages="mesa-vulkan-drivers libxkbcommon-x11-0 xvfb xdotool jq"
installer=https://releases.herdr.dev/app/install.sh

die() {
  printf 'cloud.sh: %s\n' "$1" >&2
  exit 1
}

[ "$(uname -s)" = Linux ] || die "this is for a Linux computer with no screen; here Herdr has one, so run the command by itself"
mkdir -p "$state"
export PATH="$HOME/.local/bin:$PATH"

# Runs one part and says how long it took, with what it wrote only when it failed.
running=""
part() {
  local name="$1" began="$SECONDS"
  shift
  # In the background, since a shell that waits for a program hears of a stop only once that's done.
  "$@" > "$state/$name.log" 2>&1 </dev/null &
  running=$!
  wait "$running" || { tail -n 20 "$state/$name.log" >&2; die "$name failed (all of it: $state/$name.log)"; }
  running=""
  printf '%s: %ss\n' "$name" "$((SECONDS - began))"
}
# Stopped halfway, it goes only once the part has cleaned up after itself, so the lock below isn't free before that.
stopped() {
  trap '' INT TERM HUP # A second one would cut that short.
  [ -z "$running" ] || { kill "$running" 2>/dev/null || true; wait "$running" || true; }
  exit 1
}
trap stopped INT TERM HUP
# What can stay up, or start something that does, goes without that lock, or it would hold it for good.
herdr-app() { command herdr-app "$@" 9>&-; }
hc() { command hc "$@" 9>&-; }

has_packages() { [ "$(dpkg-query -W -f '${db:Status-Status}\n' $packages 2>/dev/null | grep -cx installed)" = "$(set -- $packages; echo $#)" ]; }
get_packages() {
  local sudo=""
  [ "$(id -u)" = 0 ] || sudo=sudo
  # A mirror that says nothing for 15 seconds is asked again, since a stall here has taken minutes.
  local again="-o Acquire::Retries=3 -o Acquire::http::Timeout=15 -o Acquire::https::Timeout=15"
  $sudo apt-get update -qq $again && $sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends $again $packages
}
# Read before it runs, so half a download is never run.
get_herdr() { curl -fsSL "$installer" -o "$state/install.sh" && sh "$state/install.sh" 9>&-; }

# Every window and core started from here on is a test one: it draws on the processor, counts nothing and updates nothing.
windows_env() {
  export HERDR_TELEMETRY=0 HERDR_APP_NO_UPDATE=1 HERDR_APP_NO_SOUND=1 TRY_SOURCE_HOME="$home"
  unset WAYLAND_DISPLAY
  # A Linux with a person in it has a desktop's bus, whose missing parts Herdr warns of at each start, and try.sh takes a warning for a fault.
  export DBUS_SESSION_BUS_ADDRESS=unix:path=/nowhere
  local icd
  for icd in /usr/share/vulkan/icd.d/lvp_icd*.json; do export VK_DRIVER_FILES="$icd"; done
}

# The number stays in the file after the screen has gone, and by then it can be the person's own desktop, so it's up only
# while the program that was given it is still the one started here.
screen_options="-displayfd 3 -screen 0 3840x2400x24 -nolisten tcp -noreset"
screen_up() {
  local number pid
  [ -f "$state/display" ] && read -r number pid < "$state/display" && [ "$(ps -o args= -p "$pid" 2>/dev/null)" = "Xvfb $screen_options" ] &&
    DISPLAY="$number" xdotool getdisplaygeometry >/dev/null 2>&1
}
start_screen() {
  # One that no longer answers would stay for good once the file names the next.
  local old
  for old in $(pgrep -x Xvfb || true); do
    [ "$(readlink "/proc/$old/fd/1")" != "$state/xvfb.log" ] || kill "$old" 2>/dev/null || true
  done
  # It picks a free number itself. Room for a window as large as a 4K screen, since a larger one is cut to it.
  rm -f "$state/display.new"
  setsid nohup Xvfb $screen_options 3>"$state/display.new" >"$state/xvfb.log" 2>&1 </dev/null 9>&- &
  local pid=$!
  screen_comes_up "$pid" || { kill "$pid" 2>/dev/null || true; return 1; }
}
screen_comes_up() {
  local tries=0
  until [ -s "$state/display.new" ]; do
    tries=$((tries + 1))
    [ "$tries" -lt 100 ] || return 1
    sleep 0.1
  done
  printf ':%s %s\n' "$(cat "$state/display.new")" "$1" > "$state/display"
  # Its pointer starts in the middle, where it would light up a row in every picture. With no -noreset it's back there once xdotool is done.
  DISPLAY=":$(cat "$state/display.new")" xdotool mousemove 9999 9999
  screen_up
}

# Every state of the panels has a home of its own, so an edit or a second checkout never takes one from under a command that's still on it.
home_for_now() {
  {
    herdr-app --version
    cd "$repo" && find herdr-app/mods herdr-app/shared herdr-app/themes herdr-app/*.* fonts -type f -exec cksum {} + | sort
  } | cksum | sed "s|^\([0-9]*\).*|$state/home-\1|"
}
# As a part it has a shell of its own, so the name of its core is gone from the command's surroundings.
make_home() {
  made=1
  window=""
  export HC_SESSION="cloud-first-$$"
  # A socket in the person's surroundings or in their herdr-core config wins over that name, and it would be their own core's.
  unset HC_SOCKET HC_TERMINAL_SOCKET HC_TERMINAL_ID HC_SCOPE
  export XDG_CONFIG_HOME="$state/no-config"
  # The window and its core go again however it ends, stopped halfway too, and so does a home that isn't whole. Not with an EXIT trap, which
  # a Mac's bash 3.2 never runs in the background.
  trap 'clean_up; exit 1' INT TERM HUP
  ! fill_home || made=0
  trap '' INT TERM HUP
  clean_up
  exit "$made"
}
clean_up() {
  [ -z "$window" ] || kill "$window" 2>/dev/null || true
  hc server stop || true
  rm -rf "${XDG_STATE_HOME:-$HOME/.local/state}/herdr-core/$HC_SESSION"
  [ "$made" = 0 ] || rm -rf "$home"
}
fill_home() {
  local tries=0
  rm -rf "${home:?}"
  mkdir -p "$home"
  # Herdr writes its own layouts, keys and settings as it first opens, and ours are made from those.
  HERDR_APP_HOME="$home" setsid nohup herdr-app >"$state/first.log" 2>&1 </dev/null 9>&- &
  window=$!
  until HERDR_APP_HOME="$home" herdr-app status >/dev/null 2>&1; do
    tries=$((tries + 1))
    if ! kill -0 "$window" 2>/dev/null || [ "$tries" -ge 150 ]; then cat "$state/first.log"; return 1; fi
    sleep 0.2
  done
  # As install.sh does it, with copies for links.
  (
    set +e
    DOTFILES="$repo" HERDR_APP_DIR="$home"
    link() { rm -f "$2" && cp "$DOTFILES/$1" "$2"; }
    . "$here/install-mods.sh"
    copy_herdr_app_mods
  )
  HERDR_APP_HOME="$home" herdr-app do layout.switch --name tc || return 1
  HERDR_APP_HOME="$home" herdr-app do window.close
  tries=0
  while kill -0 "$window" 2>/dev/null && [ "$tries" -lt 50 ]; do tries=$((tries + 1)); sleep 0.1; done
  # The code's font is one this user has, and Linux looks for those under HOME, which is another folder for made-up data. Herdr loads these itself.
  cp "$repo"/fonts/nordwand-mono/*.otf "$repo"/fonts/symbols-nerd-font/*.ttf "$home/fonts/" || return 1
  # Its welcome card would lie over every picture, and with no theme picked the first ones would be light.
  jq '."frame.welcomed" = "finished"' "$home/shared.json" > "$state/edit" && cp "$state/edit" "$home/shared.json" || return 1
  jq '.appearance = "dark"' "$home/settings.json" > "$state/edit" && cp "$state/edit" "$home/settings.json" || return 1
  [ -f "$home/layouts/tc.json" ]
}

began=$SECONDS
# One call at a time from here on, so two never make the same home.
exec 9>"$state/lock"
flock 9
has_packages || part packages get_packages
# As programs, since the two have a function by their name here.
type -P herdr-app >/dev/null && type -P hc >/dev/null || part herdr get_herdr
home="$(home_for_now)"
windows_env
screen_up || part screen start_screen
read -r DISPLAY _ < "$state/display"
export DISPLAY HERDR_CLOUD_SCREEN="$DISPLAY"
# The mark says it's whole, and when it was last used, so the ones a day old can go. In it is each panel that this Herdr is too old for, which
# the home then lacks, and every call says so.
if [ ! -f "$home.made" ] || [ ! -d "$home" ]; then
  part panels make_home
  grep 'WARN.*update Herdr' "$state/panels.log" > "$home.made" || true
fi
touch "$home.made"
cat "$home.made" >&2
find "$state" -maxdepth 1 -name 'home-*.made' -mmin +1440 | while read -r mark; do rm -rf "$mark" "${mark%.made}"; done
exec 9>&-
[ $# -gt 0 ] || { printf '%s is ready in %ss: cloud.sh <command...> runs one with it\n' "$(herdr-app --version)" "$((SECONDS - began))"; exit 0; }
[ "$1" = pictures ] || exec "$@"

[ -n "${2:-}" ] || die "pictures needs a folder to put them in"
steps=()
for theme in dark light; do
  steps+=("theme $theme")
  for page in home docs activity analytics; do steps+=("do tc-docs.page=$page" "shot $2/$page-$theme.png"); done
  # Its diff loads in half a second here, about as long as win.mjs waits for a page to move.
  steps+=("do layout.show --id panel" "do layout.resize --id panel --px 830" "do layout.select --stack panel-body --child changes" still "shot $2/changes-$theme.png" "do layout.hide --id panel")
done
exec node "$here/win.mjs" --demo "${steps[@]}" close
