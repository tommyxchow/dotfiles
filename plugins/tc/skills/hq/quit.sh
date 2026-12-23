#!/usr/bin/env bash
# For hq: ends a terminal the way that lets a Claude Code session archive
# itself. A Claude Code session that quits on /exit closes its Remote Control
# session, so it leaves the claude.ai session list; one ended with hc kill
# stays there as offline until someone archives it by hand. So for an idle or
# done Claude Code session this types /exit and waits for its process to exit,
# and for anything else, or a session still running at the deadline, it falls
# back to hc kill. OpenCode, servers, and a busy session go straight to hc kill.
# It never runs hc rm or notes the address in ended; the caller does both,
# noting it first so hq's wait doesn't take the exit for news.
# It must stay portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   quit.sh [--unless-moved <turn>] <address> [seconds, default 15]
#   quit.sh --look <address>
#   quit.sh --to-shell <address> [seconds]
#
# Prints "exited" when the session quit on /exit, else "killed".
#
# Words someone left unsent in a Claude Code session's input would go out with
# /exit, or be lost to hc kill, so a session with any is left open: this prints
# "typed" and exits 3. --look only says so, and exits 0 when nothing waits
# there or the terminal runs something else.
#
# --to-shell is for restart.sh: the session quits and the shell it was started
# from stays, so nothing is ever killed. It prints "exited" once the session is
# gone, or "stayed" and exits 3.
#
# finished-workers.sh passes --unless-moved, since it ends workers without
# asking and spends seconds stopping their leftovers first, when a message can
# start one on a new turn. Then an agent that is at work, at a turn other than
# <turn>, or can't be read is left alone: this prints "moved" and exits 3. It
# checks again right before any hc kill, since a message can reach the session
# while /exit waits. A session whose input can't be read, like one with a menu
# open, is left as "typed".
here="$(cd "$(dirname "$0")" && pwd -P)"
turn="" look="" pid=""
pid_now() { hc get "$address" --json 2>/dev/null | jq -r '.foreground.pid // empty' | tr -d '\r'; }
if [ "$1" = --look ]; then
  look=1
  shift
elif [ "$1" = --to-shell ]; then
  shift
  address=$1
  pid=$(pid_now)
  shell=$(hc get "$address" --json 2>/dev/null | jq -r '.pid // empty' | tr -d '\r')
  [ -n "$pid" ] && [ -n "$shell" ] || { echo stayed; exit 3; }
elif [ "$1" = --unless-moved ]; then
  turn=$2
  [ -n "$turn" ] || { echo "usage: quit.sh --unless-moved <turn> <address> [seconds]" >&2; exit 2; }
  shift 2
fi
address=$1
deadline=${2:-15}
[ -n "$address" ] || { echo "usage: quit.sh [--look | --unless-moved <turn>] <address> [seconds]" >&2; exit 2; }

# Reads the terminal once into $app and $state, empty when it can't be. With
# --unless-moved it stops the script when the agent moved or can't be read.
read_it() {
  local live now
  read -r state live now app <<<"$(hc get "$address" --json 2>/dev/null |
    jq -r '[.status.state, .state, .turn, .status.app] | map(. // "-") | join(" ")' 2>/dev/null | tr -d '\r')"
  app=${app#-} state=${state#-}
  [ -n "$turn" ] || return 0
  # It may have quit since the last look, and a terminal that has shows no status.
  case "$live" in "" | - | live) ;; *) echo exited; exit 0 ;; esac
  [ "$now" = "$turn" ] && { [ "$state" = idle ] || [ "$state" = done ]; } && return 0
  echo moved
  exit 3
}

# Reads the words waiting in a Claude Code session's input into $words, as the
# sidebar's Close finished does. Fails when no input shows.
read_words() {
  local paint watch size last="" status
  words=""
  paint=$(mktemp) || return 1
  hc attach --observe "$address" >"$paint" 2>/dev/null </dev/null &
  watch=$!
  # It paints at once and then watches on, so it's stopped once nothing more
  # comes, or after five seconds. One that ended by itself had nothing to show.
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25; do
    sleep 0.2
    size=$(wc -c <"$paint")
    [ "$size" -gt 0 ] && [ "$size" = "$last" ] && break
    last=$size
    kill -0 "$watch" 2>/dev/null || break
  done
  kill "$watch" 2>/dev/null
  wait "$watch" 2>/dev/null
  words=$(node "$here/../../../../herdr-app/mods/tc-side/finish.mjs" typed <"$paint" 2>/dev/null)
  status=$?
  rm -f "$paint"
  return "$status"
}

leave_typed() {
  echo typed
  exit 3
}

kill_it() {
  [ -z "$pid" ] || { echo stayed; exit 3; }
  # A leftover /exit is this script's own.
  [ "$app" != claude-code ] || ! read_words || [ -z "$words" ] || [ "$words" = /exit ] || leave_typed
  [ -z "$turn" ] || read_it
  hc kill "$address" >/dev/null 2>&1
  echo killed
  exit 0
}

read_it
if [ -n "$look" ]; then
  [ "$app" != claude-code ] || { read_words && [ -z "$words" ]; } || leave_typed
  exit 0
fi
# Typed into a session mid-turn, /exit would wait in its queue or reach the
# turn as a message, so only an idle or done one gets it.
[ "$app" = claude-code ] || kill_it
[ "$state" = idle ] || [ "$state" = done ] || kill_it

# With --unless-moved nobody asked for this end, so a menu someone has open stays.
read_words || { [ -n "$turn" ] && leave_typed; kill_it; }
[ -z "$words" ] || leave_typed
# Git Bash rewrites a lone / into a Windows path without MSYS_NO_PATHCONV.
MSYS_NO_PATHCONV=1 hc keys "$address" / e x i t >/dev/null 2>&1 || kill_it
# Enter sends whatever is in the box, so it's read once more, a few times over
# since /exit is drawn a moment after it's typed.
for _ in 1 2 3; do
  read_words
  case /exit in "$words") break ;; "$words"*) ;; *) break ;; esac
done
if [ "$words" != /exit ]; then
  case "$words" in "" | / | /e | /ex | /exi | */exit) hc keys "$address" backspace backspace backspace backspace backspace >/dev/null 2>&1 ;; esac
  [ -z "$words" ] && [ -z "$turn" ] && kill_it
  leave_typed
fi
hc keys "$address" enter >/dev/null 2>&1 || kill_it

# The terminal's state leaves live once its process exits, about a second
# after /exit when tried on 2026-12-13.
tries=$((deadline * 2))
while [ "$tries" -gt 0 ]; do
  if [ -n "$pid" ]; then
    [ "$(pid_now)" != "$shell" ] || { echo exited; exit 0; }
  fi
  live=$(hc get "$address" --json 2>/dev/null | jq -r '.state // empty' | tr -d '\r')
  if [ -n "$live" ] && [ "$live" != live ]; then
    echo exited
    exit 0
  fi
  sleep 0.5
  tries=$((tries - 1))
done
kill_it
