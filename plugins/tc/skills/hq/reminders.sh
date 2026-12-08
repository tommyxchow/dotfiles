#!/usr/bin/env bash
# Usage: reminders.sh <HQ's pid> [<waits running>]
# For hq's hooks, wait-guard.sh and session-start.sh: prints one line for
# each thing HQ might have missed, or nothing. The first names the workers
# that are working, blocked, or starting while no background wait runs for
# HQ; the second names close files left unread in the closes folder, which is
# how a worker that finished with no wait running, like one the user typed
# into, still reaches HQ. A close counts only for one of HQ's children or a
# session the board tracks, since save-close.sh saves one for every named
# session. The waits count is taken from hq-waits.sh when the caller doesn't
# pass it, and the first line stays out when it can't be read. Portable to
# Git Bash and bash 3.2 on macOS.
here="$(cd "$(dirname "$0")" && pwd)"
root="$1"
waits="$2"
state="$HOME/.local/state/hq"

join() { awk 'NR > 1 { printf ", " } { printf "%s", $0 }'; }

listed=$(hc ls --json 2>/dev/null | tr -d '\r')
busy=$(printf '%s' "$listed" | jq -r --arg me "$HC_TERMINAL_ID" -f "$here/busy.jq" 2>/dev/null | tr -d '\r')
if [ -n "$busy" ] && [ -n "$root" ]; then
  [ -n "$waits" ] || waits=$(bash "$here/hq-waits.sh" "$root" 2>/dev/null)
  if [ "$waits" = 0 ]; then
    count=$(printf '%s\n' "$busy" | wc -l | tr -d ' ')
    echo "No background hc wait --children is running for HQ, so $count worker(s) working or blocked ($(printf '%s\n' "$busy" | join)) could finish unnoticed. Start one now with the Bash tool's run_in_background: bash $here/hq-wait.sh"
  fi
fi

# The names a close can carry for one of HQ's children: their hc names. A
# picked-up session, named only by a label, counts through its board line.
children=$(printf '%s' "$listed" | jq -r --arg me "$HC_TERMINAL_ID" \
  '.terminals[] | select(.parent == $me) | .name // empty' 2>/dev/null | tr -d '\r')
# tracked <name>: a child of HQ, or a name on a board line that doesn't say
# "not tracked". save-close.sh allows only letters, digits, _ and -, so the
# name is safe inside a pattern.
tracked() {
  printf '%s\n' "$children" | grep -qxF "$1" && return 0
  [ -f "$state/board.md" ] &&
    grep -v "not tracked" "$state/board.md" | grep -qE "(^|[^A-Za-z0-9_-])$1([^A-Za-z0-9_-]|$)"
}
unread=$(for close in "$state/closes"/*.md; do
  [ -f "$close" ] || continue
  name=$(basename "$close" .md)
  tracked "$name" && echo "$name.md"
done | join)
if [ -n "$unread" ]; then
  echo "Unread close file(s) in ~/.local/state/hq/closes/: $unread. Read each and move it to closes/seen/ as waits.md says; a worker that finished while no wait ran, like one the user typed into, reaches you only this way."
fi
exit 0
