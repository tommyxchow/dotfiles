#!/usr/bin/env bash
# For hq: the one background wait HQ keeps, run with the Bash tool's
# background flag. It runs `hc wait --children any --timeout 7200` and, every
# two minutes while that runs, `watch.mjs --stuck`. It returns when the wait
# does, printing what the wait printed, or when the watcher flags one of HQ's
# workers, printing "reason: watcher" and the flags after stopping the wait.
# The checks run in this shell, so waiting costs HQ no model calls. Portable to
# Git Bash and bash 3.2 on macOS.
#
# It starts again with HQ's process id as its argument, so the id is on its
# command line: hq-waits.sh counts the wait inside as HQ's by that id, since on
# Windows the parent chain from this script up to HQ breaks.
here="$(cd "$(dirname "$0")" && pwd)"
foreground() { hc get "$HC_TERMINAL_ID" --json 2>/dev/null | jq -r '.foreground.pid // empty' 2>/dev/null | tr -d '\r'; }
owner="$1"
if [ -z "$owner" ]; then
  owner=$(foreground)
  [ -n "$owner" ] && exec bash "$0" "$owner"
fi

every="${HQ_WATCH_EVERY:-120}" # seconds between watcher runs; tests set it lower
out=$(mktemp)
flags=$(mktemp)
stop=$(mktemp -u)
nap=$(mktemp)

hc wait --children any --timeout 7200 >"$out" 2>&1 &
wait_pid=$!

# The checker's output goes nowhere, so a sleep it leaves behind can't hold
# the background task's output open after this script ends. It stops the wait
# itself and ends when HQ is gone, since this script can be killed outright
# with no chance to run its trap.
(
  while :; do
    sleep "$every" &
    echo $! >"$nap"
    [ -e "$stop" ] && kill $! 2>/dev/null
    wait $!
    [ -e "$stop" ] && exit 0
    now=$(foreground)
    if ! kill -0 $$ 2>/dev/null || { [ -n "$owner" ] && [ -n "$now" ] && [ "$now" != "$owner" ]; }; then
      kill "$wait_pid" 2>/dev/null
      exit 0
    fi
    found=$(node "$here/watch.mjs" --stuck 2>/dev/null)
    if [ -n "$found" ]; then
      printf '%s\n' "$found" >"$flags"
      kill "$wait_pid" 2>/dev/null
      exit 0
    fi
  done
) >/dev/null 2>&1 &
watch_pid=$!

# When HQ stops this task, stop the wait too: a wait left running would take
# a worker's news and print it where nobody reads it.
cleanup() { rm -f "$out" "$flags" "$stop" "$nap"; }
trap 'kill "$wait_pid" "$watch_pid" 2>/dev/null; cleanup; exit 143' TERM INT HUP

wait "$wait_pid"
code=$?

# The watcher marks a flag as shown when it prints it, so a run already under
# way is let finish rather than killed: only the checker's sleep is cut short.
touch "$stop"
kill "$(cat "$nap")" 2>/dev/null
wait "$watch_pid"

# A wait that returned news has marked it seen, so print it even when the
# watcher fired in the same moment.
cat "$out"
if [ -s "$flags" ]; then
  echo "reason: watcher"
  cat "$flags"
  code=0
fi
cleanup
exit "$code"
