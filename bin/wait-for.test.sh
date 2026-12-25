#!/usr/bin/env bash
# Tests for wait-for's process check. Run: bash bin/wait-for.test.sh
# Port 1 on this machine answers nothing, so only the process and the deadline
# decide how each case ends.
cmd="$(cd "$(dirname "$0")" && pwd)/wait-for"
failed=0

# expect <exit code> <what the case shows> <pid> [deadline]
expect() {
  local got
  bash "$cmd" http://127.0.0.1:1/ "${4:-2}" "$3" >/dev/null 2>&1
  got=$?
  [ "$got" = "$1" ] || { echo "FAIL  $2: exited $got, expected $1"; failed=1; }
}

sleep 60 &
pid=$!
expect 1 "a running process is waited on until the deadline" "$pid"
if [ -r "/proc/$pid/winpid" ]; then
  windows=$(cat "/proc/$pid/winpid")
  expect 1 "one named by its Windows number is too" "$windows"
fi
kill "$pid"
wait "$pid" 2>/dev/null
# On Windows one try of the port takes 2 seconds, so a deadline of 2 leaves a single look at the process, and Windows can
# still list its number then. A wait that works ends at the first look that finds it gone.
expect 2 "a process that ended stops the wait" "$pid" 30
[ -z "$windows" ] || expect 2 "and so does one named by its Windows number" "$windows" 30

[ "$failed" = 0 ] && echo "wait-for: all cases pass"
exit "$failed"
