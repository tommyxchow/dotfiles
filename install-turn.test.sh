#!/usr/bin/env bash
# Tests for install-turn.pl. Run: bash install-turn.test.sh
# Runs small stand-in installs through it, and install.sh itself from a copy
# holding nothing to install, so no case touches this machine's setup.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
fail() { echo "FAIL  $1"; printf '%s\n' "$2" | sed 's/^/        /'; failed=1; }

turn() { /usr/bin/perl "$here/install-turn.pl" "$@"; }
# hold <lock file> <log>: takes the turn for a minute, in the background. Perl
# replaces the subshell, so killing $holder kills what has the turn.
hold() {
  (exec /usr/bin/perl "$here/install-turn.pl" "$1" 30 bash "$tmp/job.sh" "$2" holder 60) > /dev/null 2>&1 &
  holder=$!
  until_file "$2" || fail "the install holding the turn starts" ""
}
# until_file <file>: waits up to 20 seconds for it to hold something.
until_file() {
  local tries=0
  until [ -s "$1" ]; do
    tries=$((tries + 1))
    [ "$tries" -lt 200 ] || return 1
    sleep 0.1
  done
}

# Logs its start and end around a job, then exits with what it's told. The job is
# a number of seconds, or runs until the file named last holds something.
cat > "$tmp/job.sh" <<'JOB'
printf 'start %s\n' "$2" >> "$1"
sleep "$3"
tries=0
while [ -n "${5:-}" ] && [ ! -s "$5" ] && [ "$tries" -lt 200 ]; do tries=$((tries + 1)); sleep 0.1; done
printf 'end %s\n' "$2" >> "$1"
exit "${4:-0}"
JOB

# Two at once: the second starts only after the first ends. The first runs until
# the second has said something, so a slow machine can't let them miss each other.
turn "$tmp/lock" 30 bash "$tmp/job.sh" "$tmp/log" one 0 0 "$tmp/two.txt" > "$tmp/one.txt" 2>&1 &
first=$!
until_file "$tmp/log" || fail "the first install starts" "$(cat "$tmp/one.txt")"
turn "$tmp/lock" 30 bash "$tmp/job.sh" "$tmp/log" two 0 > "$tmp/two.txt" 2>&1 || fail "the second install succeeds" "$(cat "$tmp/two.txt")"
two="$(cat "$tmp/two.txt")"
wait "$first" || fail "the first install succeeds" "$(cat "$tmp/one.txt")"
[ "$(cat "$tmp/log")" = "$(printf 'start one\nend one\nstart two\nend two')" ] ||
  fail "two installs at once run one after the other" "$(cat "$tmp/log")"
case "$two" in *WAIT*) ;; *) fail "the second says it is waiting" "$two" ;; esac
[ ! -s "$tmp/one.txt" ] || fail "an install with nothing to wait for says nothing" "$(cat "$tmp/one.txt")"

# Past the deadline it stops without running anything, and says so. The job
# holding the turn is then killed outright, as a crash would, and the next
# install starts without waiting, though the lock's file is still there.
hold "$tmp/lock" "$tmp/held"
late="$(turn "$tmp/lock" 1 bash "$tmp/job.sh" "$tmp/late" late 0 2>&1)"
status=$?
[ "$status" = 75 ] || fail "waiting too long exits 75, got $status" "$late"
[ ! -e "$tmp/late" ] || fail "waiting too long runs nothing" "$late"
case "$late" in *WARN*) ;; *) fail "waiting too long prints a WARN" "$late" ;; esac
kill -9 "$holder"
wait "$holder" 2>/dev/null
[ -e "$tmp/lock" ] || fail "the lock's file outlives a crash, or the next case proves nothing" ""
after="$(turn "$tmp/lock" 1 bash "$tmp/job.sh" "$tmp/after" after 0 2>&1)" || fail "an install after a crash runs" "$after"
[ -z "$after" ] || fail "an install after a crash doesn't wait" "$after"

# The install's own result comes back.
turn "$tmp/lock" 1 bash "$tmp/job.sh" "$tmp/log" failing 0 3 > /dev/null 2>&1
status=$?
[ "$status" = 3 ] || fail "a failed install's exit code comes back, got $status" ""

# A folder the lock can't be made in doesn't stop the install.
printf 'x\n' > "$tmp/file"
open="$(turn "$tmp/file/lock" 1 bash "$tmp/job.sh" "$tmp/open" open 0 2>&1)" || fail "an install with no lock still runs" "$open"
[ -s "$tmp/open" ] || fail "an install with no lock does its work" "$open"
case "$open" in *WARN*) ;; *) fail "an install with no lock prints a WARN" "$open" ;; esac

# install.sh takes its turn. This copy has nothing to install, so it stops
# where the first script it needs is missing, after the turn is settled.
mkdir -p "$tmp/repo/herdr-app" "$tmp/home"
cp "$here/install.sh" "$here/install-turn.pl" "$tmp/repo/"
cp "$here/herdr-app/install-mods.sh" "$tmp/repo/herdr-app/"
hold "$tmp/home/.local/state/dotfiles/install.lock" "$tmp/real"
# On Windows pnpm finds its settings through LOCALAPPDATA, so that one is made up too.
# What it says goes through a cat, which ends once nothing the install started is left.
HOME="$tmp/home" APPDATA="$tmp/home" LOCALAPPDATA="$tmp/home" bash "$tmp/repo/install.sh" > >(cat > "$tmp/stopped.txt"; echo gone > "$tmp/stopped.gone") 2>&1 &
stopped=$!
until_file "$tmp/stopped.txt" || fail "the install about to be stopped is waiting" ""
HOME="$tmp/home" APPDATA="$tmp/home" LOCALAPPDATA="$tmp/home" bash "$tmp/repo/install.sh" > "$tmp/install.txt" 2>&1 &
install=$!
until_file "$tmp/install.txt"
case "$(cat "$tmp/install.txt")" in
  *SKIP*) fail "install.sh changes nothing until its turn" "$(cat "$tmp/install.txt")" ;;
  *WAIT*) ;;
  *) fail "install.sh waits for the install before it" "$(cat "$tmp/install.txt")" ;;
esac
# One stopped while it waits never installs, even when its turn comes up at once.
kill "$stopped"
wait "$stopped" 2>/dev/null
kill -9 "$holder"
wait "$holder" 2>/dev/null
wait "$install"
until_file "$tmp/stopped.gone" || fail "nothing waits on for an install that was stopped" ""
if grep -q SKIP "$tmp/stopped.txt"; then fail "an install stopped while waiting stays stopped" "$(head -n 4 "$tmp/stopped.txt")"; fi
grep -q SKIP "$tmp/install.txt" || fail "install.sh starts once the other is gone" "$(cat "$tmp/install.txt")"

[ "$failed" = 0 ] && echo "all install turn tests passed"
exit "$failed"
