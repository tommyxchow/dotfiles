# Runs a shell suite so that it can be ended with everything it started: once its time is over, and when it starts programs without end.
# On 2026-12-31 a stand-in for `cat` that called itself made 1,250 a minute, up to 5,738, and took this computer's memory.
# run-tests.sh runs each suite this way. What suites share sources this with `watch "$@"`, so one of those is watched when it's
# run by itself too. `ulimit -u` can't do it: Git Bash has no such limit, and a Mac counts every program you run.

# A normal suite has 60 at most (hq-wait.test.sh), and the most anyone ran on purpose was 240.
export RUNAWAY_MOST=${RUNAWAY_MOST:-500}
# still <group>: puts the ids of that group's running programs in `left`. Git Bash has them in files, read without starting a program.
still() {
  local each group stat
  left=()
  if [ -e /proc/self/pgid ]; then
    for each in /proc/[0-9]*; do
      { read -r group <"$each/pgid" && [ "$group" = "$1" ] && read -r stat <"$each/stat"; } 2>/dev/null || continue
      stat=${stat##*) } # One that has ended and only waits to be heard of is "Z".
      [ "${stat:0:1}" = Z ] || left+=("${each#/proc/}")
    done
  else left=($(ps -A -o pid=,pgid=,stat= | awk -v its="$1" '$2 == its && $3 !~ /^Z/ { print $1 }')); fi
}
# too_many <group>: how many programs that group has, and false while that's fine.
too_many() {
  local left
  still "$1"
  echo "${#left[@]}"
  [ "${#left[@]}" -gt "$RUNAWAY_MOST" ]
}
# takes_place <suite>: waits until this computer has room for one more suite, and puts the file that keeps its place in `place`, for whoever ran it
# to remove. One that a killed suite leaves counts for nothing. What a suite runs itself is in its place too. Never holds up a test when it fails.
takes_place() {
  place=
  [ -z "$CI$TEST_PLACE" ] || return 0
  place=$(node "$room_script" "$1" "$(cat "/proc/$$/winpid" 2>/dev/null || echo "$$")") || place=
  export TEST_PLACE=1
}
room_script=$(cd "$(dirname "${BASH_SOURCE[0]}")/../herdr-app/test" && pwd)/room.mjs
# The seconds in which a test of this run waited for room on this computer (herdr-app/test/room.mjs), which no time limit counts.
waited() { if [ -s "$TEST_WAITED" ]; then sort -u "$TEST_WAITED" | grep -c .; else echo 0; fi; }
# The whole group in one go, then whatever is left of it one by one, until there's none: they can start more while they're being
# stopped, and Git Bash's kill of a group can say it failed with some still running (CI on 2026-12-31). Ten seconds at most.
ends_all() {
  local tries left
  for tries in {1..100}; do
    kill -KILL -- "-$1" 2>/dev/null
    still "$1"
    [ "${#left[@]}" -gt 0 ] || return 0
    kill -KILL "${left[@]}" 2>/dev/null
    sleep 0.1 # One that was told to end can take a moment to.
  done
}
# limited <seconds> <a file it makes for one that hung> <command...>: says 124 for that, and ends one that starts programs without end. In a
# group of its own (set -m), so everything it started ends with it.
limited() {
  local suite= timer= code limit=$1 hung=$2 end=$((SECONDS + $1))
  shift 2
  # Neither Ctrl+C nor a closed terminal reaches a group of its own. Before it starts, so a stop right after isn't lost.
  trap 'kill -TERM -- "-$suite" "-$timer" 2>/dev/null; sleep 1; ends_all "$suite"; exit 130' INT TERM HUP
  set -m
  "$@" </dev/null &
  suite=$!
  # A Mac has no `timeout`. The suite is asked first, so it can print what it kept back.
  (
    # In short ones, since Git Bash can miss one that only just started as the rest is stopped.
    until [ "$SECONDS" -ge "$end" ] && [ "$SECONDS" -ge $((end + $(waited))) ]; do
      sleep 2
      kill -0 "$$" || { ends_all "$suite"; exit; } # Whoever ran it was killed, which no trap hears of.
      many=$(too_many "$suite") || continue
      echo "FAIL  stopped with $many programs at once, where a suite needs 60 at most. One of them likely starts itself again."
      ends_all "$suite"
      exit
    done
    : >"$hung"
    echo "Still running after ${limit}s. What it was doing, on a Mac or Linux:"
    # Keep the program and elapsed time even when its arguments have to be hidden.
    ps -A -o pgid=,etime=,comm=,command= 2>/dev/null |
      awk -v its="$suite" '$1 == its { sub(/^.*\//, "", $3); print $1, $2, $3; $1=$2=$3=""; print }' |
      node "${room_script%/*}/../../bin/leak-check.mjs" redact
    kill -TERM "$suite"
    sleep 5
    kill -KILL -- "-$suite"
  ) 2>/dev/null &
  timer=$!
  set +m # Or bash 3.2 says in the log that each is done, as the suite's last words.
  wait "$suite"
  code=$?
  ends_all "$suite" # What it left running, also when it passed.
  [ ! -e "$hung" ] || code=124
  # bash 3.2 says that it was killed at whatever command comes next, so those in ends_all are quiet too.
  { ends_all "$timer"; wait "$timer"; } 2>/dev/null
  trap - INT TERM HUP
  return "$code"
}

# Once for all the parts it runs. The time is only for `run-tests.sh`, so here it has a day.
if [ "$1" = watch ] && [ -z "$RUNAWAY_WATCHED" ]; then
  export RUNAWAY_WATCHED=1
  shift
  takes_place "${0##*/}"
  trap '[ -z "$place" ] || rm -f "$place"' EXIT # Also when it's stopped, where `limited` exits by itself.
  limited 86400 "${TMPDIR:-/tmp}/suite-$$.hung" bash "$0" "$@"
  exit
fi
