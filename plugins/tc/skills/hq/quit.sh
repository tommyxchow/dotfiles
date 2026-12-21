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
#
# Prints "exited" when the session quit on /exit, else "killed".
#
# finished-workers.sh passes --unless-moved, since it ends workers without
# asking and spends seconds stopping their leftovers first, when a message can
# start one on a new turn. Then an agent that is at work, at a turn other than
# <turn>, or can't be read is left alone: this prints "moved" and exits 3. It
# checks again right before any hc kill, since a message can reach the session
# while /exit waits.
turn=""
if [ "$1" = --unless-moved ]; then
  turn=$2
  [ -n "$turn" ] || { echo "usage: quit.sh --unless-moved <turn> <address> [seconds]" >&2; exit 2; }
  shift 2
fi
address=$1
deadline=${2:-15}
[ -n "$address" ] || { echo "usage: quit.sh [--unless-moved <turn>] <address> [seconds]" >&2; exit 2; }

# Reads the terminal once into $info, $app, and $state. With --unless-moved it
# stops the script when the agent moved or can't be read.
read_it() {
  info=$(hc get "$address" --json 2>/dev/null) || info=""
  app=$(printf '%s' "$info" | jq -r '.status.app // empty' 2>/dev/null | tr -d '\r')
  state=$(printf '%s' "$info" | jq -r '.status.state // empty' 2>/dev/null | tr -d '\r')
  [ -n "$turn" ] || return 0
  # It may have quit since the last look, and a terminal that has shows no status.
  live=$(printf '%s' "$info" | jq -r '.state // empty' 2>/dev/null | tr -d '\r')
  [ -z "$live" ] || [ "$live" = live ] || { echo exited; exit 0; }
  [ "$(printf '%s' "$info" | jq -r '.turn // empty' 2>/dev/null | tr -d '\r')" = "$turn" ] &&
    { [ "$state" = idle ] || [ "$state" = done ]; } && return 0
  echo moved
  exit 3
}

kill_it() {
  [ -z "$turn" ] || read_it
  hc kill "$address" >/dev/null 2>&1
  echo killed
  exit 0
}

read_it
[ -n "$info" ] || kill_it
# Typed into a session mid-turn, /exit would wait in its queue or reach the
# turn as a message, so only an idle or done one gets it.
[ "$app" = claude-code ] || kill_it
[ "$state" = idle ] || [ "$state" = done ] || kill_it

# Git Bash rewrites a lone / into a Windows path without MSYS_NO_PATHCONV.
MSYS_NO_PATHCONV=1 hc keys "$address" / e x i t >/dev/null 2>&1 &&
  hc keys "$address" enter >/dev/null 2>&1 || kill_it

# The terminal's state leaves live once its process exits, about a second
# after /exit when tried on 2026-12-13.
tries=$((deadline * 2))
while [ "$tries" -gt 0 ]; do
  live=$(hc get "$address" --json 2>/dev/null | jq -r '.state // empty' | tr -d '\r')
  if [ -n "$live" ] && [ "$live" != live ]; then
    echo exited
    exit 0
  fi
  sleep 0.5
  tries=$((tries - 1))
done
kill_it
