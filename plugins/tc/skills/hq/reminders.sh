#!/usr/bin/env bash
# Usage: reminders.sh <HQ's pid> [<waits running>]
# For hq's hooks, wait-guard.sh and session-start.sh: prints one line for
# each thing HQ might have missed, or nothing. The first names the workers
# that are working, blocked, or starting while no background wait runs for
# HQ, or with none of those, the sessions in the cloud, or the ones I started myself; the second names close files left unread in the closes folder, which is
# how a worker that finished with no wait running, like one the user typed
# into, still reaches HQ, skipping a close from a session still working. A close counts only for one of HQ's children or a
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
elif [ -n "$root" ]; then
  cloud=""
  # An idle one is over for now, and hq-wait.sh doesn't wait for it either.
  # Asked only where there can be one: Claude's were noted, or another system lists its own (docs/cloud.md).
  if [ -n "$(ls "$HOME/.local/state/cloud-sessions/noted" 2>/dev/null)" ] || grep -q '"list"' "$HOME/.config/cloud-sessions.json" 2>/dev/null; then
    [ -n "$waits" ] || waits=$(bash "$here/hq-waits.sh" "$root" 2>/dev/null)
    [ "$waits" != 0 ] || cloud=$(cloud-sessions list --soon 2>/dev/null </dev/null | jq -r '[.sessions[] | select(.state != "idle")] | (.[0] // empty | .place // "the cloud"), .[].name' 2>/dev/null | tr -d '\r')
  fi
  if [ -n "$cloud" ]; then
    echo "No background wait is running for HQ, so nothing says when a session in ${cloud%%$'\n'*} ($(printf '%s\n' "${cloud#*$'\n'}" | join)) needs the user. Start one now with the Bash tool's run_in_background: bash $here/hq-wait.sh"
  elif [ "${waits:-0}" = 0 ]; then
    own=$(node "$here/own-sessions.mjs" working 2>/dev/null </dev/null | tr -d '\r')
    [ -z "$own" ] || [ -n "$waits" ] || waits=$(bash "$here/hq-waits.sh" "$root" 2>/dev/null)
    [ -z "$own" ] || [ "$waits" != 0 ] || echo "No background wait is running for HQ, so nothing says when a session the user started ($(printf '%s\n' "$own" | join)) finishes or needs them. Start one now with the Bash tool's run_in_background: bash $here/hq-wait.sh"
  fi
fi

# The names a close can carry for one of HQ's children: their hc names. A
# picked-up session, named only by a label, counts through its board line.
# And the names hc shows working, read with them.
working_filter='.terminals[] | select((.state // "live") == "live" and .status == "working")'
children="" working=""
while read -r kind name; do
  case "$kind" in child) children="$children$name"$'\n' ;; working) working="$working$name"$'\n' ;; esac
done <<<"$(printf '%s' "$listed" | jq -r --arg me "$HC_TERMINAL_ID" \
  "(.terminals[] | select(.parent == \$me) | .name // empty | \"child \" + .), ($working_filter | .name // empty | \"working \" + .)" 2>/dev/null | tr -d '\r')"
# has <names, one a line> <name>. Asked for every close, so it starts no program, where a pipe into grep starts three on Windows.
has() { case $'\n'"$1" in *$'\n'"$2"$'\n'*) return 0 ;; esac; return 1; }
# tracked <name>: a child of HQ, or a name on a board line that doesn't say
# "not tracked". The board is read once, for the first close that needs it.
board_lines="" not_name='[^A-Za-z0-9_-]'
tracked() {
  has "$children" "$1" && return 0
  [ -f "$state/board.md" ] || return 1
  [ -n "$board_lines" ] || board_lines=$(grep -v "not tracked" "$state/board.md")
  [[ " $board_lines " =~ $not_name"$1"$not_name ]]
}
# A close whose session hc still shows working is a progress note, like "the
# reviewer is running", so it stays unnamed until that session is done,
# blocked, or ended, and HQ isn't called into a turn for each note.
# still_working <name>: a working session by hc name, or a picked-up one by its
# tc.agent label, which plain hc ls leaves out, so that takes its own lookup.
still_working() {
  has "$working" "$1" && return 0
  has "$children" "$1" && return 1
  [ -n "$(hc ls --label "tc.agent=$1" --json 2>/dev/null | jq -r "$working_filter | .address" 2>/dev/null)" ]
}
unread=$(now=""; for close in "$state/closes"/*.md; do
  [ -f "$close" ] || continue
  name=${close##*/} name=${name%.md}
  # As in hq-wait.sh, give the hook ten seconds. After a kill look up
  # the worker by name, but tell HQ the file it can actually read.
  if [[ $name =~ ^(.+)-pending-([0-9]{10})[0-9]{3}-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]]; then
    now=${now:-${EPOCHSECONDS:-$(date +%s)}}
    (( now - 10#${BASH_REMATCH[2]} < 10 )) && continue
    name=${BASH_REMATCH[1]}
  fi
  tracked "$name" || continue
  still_working "$name" || echo "${close##*/}"
done | join)
if [ -n "$unread" ]; then
  echo "Unread close file(s) in ~/.local/state/hq/closes/: $unread. Run news.mjs, as waits.md says, which prints and files each; a worker that finished while no wait ran, like one the user typed into, reaches you only this way."
fi
exit 0
