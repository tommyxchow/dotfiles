#!/usr/bin/env bash
# hold-awake.sh holds while its wait has a child at work, stays on for the gap
# to the next wait, and leaves nothing behind a killed one. What would hold the
# computer is a stand-in that notes it was started and lives as long as the
# holder does. Every wait for something to happen has a generous deadline.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'kill $(jobs -p) 2>/dev/null; rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
failed=0
# Like the real ones, it stays while the holder that started it lives.
printf '#!/bin/bash\necho $$ >>"%s/held"\nwhile kill -0 $PPID 2>/dev/null; do sleep 0.1; done\n' "$tmp" >"$tmp/bin/powershell.exe"
cp "$tmp/bin/powershell.exe" "$tmp/bin/caffeinate"
# Off Windows and a Mac there is nothing to hold with, so it's tried as on a Mac.
[ "$(uname -s)" != Linux ] || printf '#!/bin/bash\necho Darwin\n' >"$tmp/bin/uname"
chmod +x "$tmp/bin"/*
export PATH="$tmp/bin:$PATH" HQ_HOLD_EVERY=0.1
file="$tmp/awake"

pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; failed=1; }
# asked: whether the holder has started what holds.
asked() {
  local n=0
  until [ -s "$tmp/held" ]; do
    n=$((n + 1))
    [ "$n" -lt 200 ] || return 1
    sleep 0.1
  done
}
# start <linger> <handover>: a stand-in wait and the holder that watches it.
start() {
  sleep 120 >/dev/null 2>&1 &
  waiter=$!
  echo "$waiter work" >"$file"
  : >"$tmp/held"
  HQ_HOLD_LINGER=$1 HQ_HOLD_HANDOVER=$2 bash "$here/hold-awake.sh" "$waiter" "$file" &
  holder=$!
  # Both are running programs before a case touches them: a child killed sooner would run the cleanup above.
  asked || fail "the holder never got as far as holding"
}
gone() {
  local n=0
  while kill -0 "$holder" 2>/dev/null; do
    n=$((n + 1))
    [ "$n" -lt 200 ] || return 1
    sleep 0.1
  done
}
# Long enough for many of its looks.
stays() { sleep 1.5 && kill -0 "$holder" 2>/dev/null; }
# stop <pid>: until it's gone, since Git Bash can lose a kill sent soon after a program starts.
stop() {
  while kill "$1" 2>/dev/null; do sleep 0.1; done
  wait "$1" 2>/dev/null
}
end() {
  stop "$holder"
  stop "$waiter"
}

start 100 1
stays && pass "holds while a child works" || fail "holds while a child works"
stop "$waiter"
gone && pass "a killed wait leaves no hold behind" || fail "a killed wait leaves no hold behind"
end

twice() { [ "$(wc -l <"$tmp/held")" -ge 2 ]; }
start 100 1
kill "$(tail -n 1 "$tmp/held")"
n=0
until twice || [ "$n" -ge 200 ]; do
  n=$((n + 1))
  sleep 0.1
done
twice && pass "starts what holds again when it dies" || fail "starts what holds again when it dies"
end

start 100 1
: >"$file"
stays && pass "a look that lands mid-write changes nothing" || fail "a look that lands mid-write changes nothing"
end

start 100 1
rm "$file"
gone && pass "lets go once its file is removed, as before a sleep" || fail "lets go once its file is removed, as before a sleep"
end

start 100 1
echo "$waiter rest" >"$file"
stop "$waiter"
stays && pass "stays on after the wait ended with news, for the gap to the next" || fail "stays on after the wait ended with news, for the gap to the next"
end

start 2 1
echo "$waiter rest" >"$file"
gone && pass "lets go once nothing has worked for the linger" || fail "lets go once nothing has worked for the linger"
end

start 100 1
echo "$waiter rest" >"$file"
sleep 0.5
echo "$waiter work" >"$file"
stays && pass "a child back at work ends the countdown" || fail "a child back at work ends the countdown"
end

start 100 3
echo "99999999 work" >"$file"
sleep 1 && kill -0 "$holder" 2>/dev/null && pass "a later wait's hold overlaps this one's" || fail "a later wait's hold overlaps this one's"
gone && pass "then this one goes" || fail "then this one goes"
end

exit "$failed"
