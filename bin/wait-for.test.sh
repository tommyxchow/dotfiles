#!/usr/bin/env bash
# Tests for wait-for's process check. Run: bash bin/wait-for.test.sh
# Port 1 on this machine answers nothing, so only the process and the deadline
# decide how each case ends.
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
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

# --job: the check-in of a worker whose chat is cached for five minutes. It's over as soon as something the session
# started ends, and hc says what still runs.
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "${tmp:?}"' EXIT
cat >"$tmp/hc" <<'FAKE'
#!/usr/bin/env bash
# Each look takes the next line of $FAKE/looks, and the last one stays.
[ -s "$FAKE/looks" ] || exit 1
head -n 1 "$FAKE/looks"
[ "$(wc -l <"$FAKE/looks")" -le 1 ] || sed -i.was 1d "$FAKE/looks"
FAKE
chmod +x "$tmp/hc"
tests='{"records":{"a":{"state":"working","title":"Run the tests"},"s":{"state":"working","title":"Dev server"}}}'
server='{"records":{"a":{"state":"done","title":"Run the tests"},"s":{"state":"working","title":"Dev server"}}}'

# job <exit code> <words it says> <what the case shows> [arguments]; the looks come from stdin
job() {
  local code=$1 words=$2 shows=$3 said got
  shift 3
  cat >"$tmp/looks"
  said=$(FAKE="$tmp" PATH="$tmp:$PATH" HC_TERMINAL_ID="${terminal-t1}" bash "$cmd" --job "$@" 2>&1)
  got=$?
  [ "$got" = "$code" ] && [[ $said == *"$words"* ]] || { echo "FAIL  $shows: exited $got and said: $said"; failed=1; }
}

printf '%s\n' "$tests" "$tests" "$server" | job 0 "ended: Run the tests" "it ends with the first job that does" 30
printf '%s\n' "$tests" "$tests" '{"records":{}}' | job 0 "ended: " "also when hc drops the job" 30
echo "$tests" | job 0 "still running: Run the tests, Dev server" "it says at the deadline to run it again" 2
echo '{"records":null}' | job 0 "nothing you started is running" "with nothing running it returns at once" 600
# Not knowing what runs, it still returns at the deadline, so the check-in happens.
job 0 "check in again" "hc that doesn't answer leaves the deadline" 2 </dev/null
terminal="" job 0 "check in again" "so does a session outside Herdr" 2 </dev/null
echo "$tests" | job 64 "usage:" "a deadline that is no number is refused" soon

# --line: what a log says, instead of a sleep loop around grep.
# line <exit code> <words it says> <what the case shows> <arguments>
line() {
  local code=$1 words=$2 shows=$3 said got
  shift 3
  said=$(bash "$cmd" --line "$@" 2>&1)
  got=$?
  [ "$got" = "$code" ] && [[ $said == *"$words"* ]] || { echo "FAIL  $shows: exited $got and said: $said"; failed=1; }
}
log="$tmp/a log.txt"
(sleep 2; printf 'one\ntwo\n-- 3 passed\n' >"$log") &
line 0 "-- 3 passed" "a line that comes later ends the wait, also in a file that wasn't there, and the log's end is shown" "-- 3 passed|FAIL" "$log" 60
line 1 "not there after 1s" "at the deadline it says so" "four" "$log" 1
(exit 0) & ended=$!; wait "$ended"
line 2 "ended after" "a program that ended without it stops the wait" "four" "$log" 60 "$ended"
line 0 "there after" "one that wrote it and then ended counts as there" "two" "$log" 60 "$ended"
line 64 "usage:" "a text with no file is refused" "two"
line 64 "" "a pattern grep can't read is refused at once" "a(" "$log" 60

[ "$failed" = 0 ] && echo "wait-for: all cases pass"
exit "$failed"
