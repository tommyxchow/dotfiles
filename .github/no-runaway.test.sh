#!/usr/bin/env bash
# Tests for no-runaway.sh, and that waiting for room counts toward no time limit. Run: bash .github/no-runaway.test.sh
# Nothing here starts itself again: a fixed number of programs that sleep is too many as well, with the limit at 10.
. "$(dirname "$0")/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp=$(mktemp -d) || exit 1
trap 'cd /; rm -rf "${tmp:?}"' EXIT
failed=0
fail() { echo "FAIL  $1"; sed 's/^/        /' <<<"$out"; failed=1; }
export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
unset BEFORE CI AT_ONCE RUNAWAY_WATCHED TEST_WAITED
export TEST_ROOM="$tmp/room"
mkdir "$tmp/repo" && cd "$tmp/repo" && git init -q || exit 1

# A timed-out program's arguments can contain anything. Stand in for Unix ps.
(
  . "$here/no-runaway.sh"
  echo private-argument >"$tmp/names"
  export LEAK_CHECK_DENYLIST="$tmp/names"
  ps() {
    case "$*" in
      *command=*) echo "$suite 00:02 node node private-argument adjacent"
                  echo "$suite 00:01 bash bash child.test.sh" ;;
      *comm=*) echo "$suite 00:02 node" ;;
      *) command ps "$@" ;;
    esac
  }
  limited 0 "$tmp/hung" sleep 20
) >"$tmp/timeout" 2>&1
grep -q '00:02 node' "$tmp/timeout" && grep -q 'bash child.test.sh' "$tmp/timeout" &&
  ! grep -Eq 'private-argument|adjacent' "$tmp/timeout" || fail "a timeout exposed arguments or lost the child command"

# In a group of its own, as a session's command has. sleeps: how many of the suite's still run.
sleeps() { local n=0 pid; for pid in $(cat pids 2>/dev/null); do ! kill -0 "$pid" 2>/dev/null || n=$((n + 1)); done; echo "$n"; }
# They keep coming while they're being stopped, from the suite and from what it started, 200 in all.
starts='more() { for i in {1..100}; do sleep 60 & echo $! >>pids; sleep 0.02; done; wait; }; more & more; wait; echo went on'
printf '. "%s/no-runaway.sh" watch "$@"\n%s\n' "$here" "$starts" >many.sh
alone() { set -m; bash "$1" >out 2>&1 </dev/null & wait $!; code=$?; set +m; out=$(cat out); }
RUNAWAY_MOST=10 alone many.sh
[ "$code" != 0 ] && grep -q '^FAIL  stopped with [0-9]* programs at once' <<<"$out" || fail "a suite run by itself is ended, and says why: $code"
[ "$(grep -c . pids)" -gt 10 ] && [ "$(sleeps)" = 0 ] || fail "all it started are gone: $(sleeps) of $(grep -c . pids) run"
# What stands beside the suite in the same command isn't its own, like the tee it's piped to.
rm pids; printf 'sleep 60 & echo $! >beside\nbash many.sh\n' >both.sh; RUNAWAY_MOST=10 alone both.sh
[ "$(sleeps)" = 0 ] || fail "all the suite started are gone, with something beside it: $(sleeps) of $(grep -c . pids) run"
kill -0 "$(cat beside)" || fail "only what the suite started is ended"
kill "$(cat beside)"
# Git Bash's kill of a whole group can say it failed with some of the group still running, so here it never reaches any.
rm pids; printf '. "%s/no-runaway.sh" watch "$@"\nfor i in {1..5}; do sleep 60 & echo $! >>pids; done\n' "$here" >missed.sh
kill() { if [[ "$1 $2 $3" == "-KILL -- -"* ]]; then return 1; fi; builtin kill "$@"; }
export -f kill; alone missed.sh; unset -f kill
[ "$code" = 0 ] && [ "$(sleeps)" = 0 ] || { fail "what a kill of the group misses is ended one by one: $code, $(sleeps) run"; kill $(cat pids); }
# Whoever ran it is killed, which no trap hears of.
rm pids; printf '. "%s/no-runaway.sh" watch "$@"\nsleep 60 & echo $! >>pids; wait\n' "$here" >long.sh; bash long.sh & caller=$!
until [ -s pids ]; do sleep 0.2; done; { kill -KILL "$caller"; wait "$caller"; } 2>/dev/null
left=20; until [ "$(sleeps)" = 0 ] || [ "$left" = 0 ]; do left=$((left - 1)); sleep 0.5; done
[ "$(sleeps)" = 0 ] || { fail "a suite ends with what ran it"; kill $(cat pids); }
! grep -q '^went on$' <<<"$out" || fail "it doesn't go on"

rm pids; printf '. "%s/no-runaway.sh" watch "$@"\necho "fine $*"; exit 3\n' "$here" >few.sh
out=$(bash few.sh a "b c"); [ "$?$out" = "3fine a b c" ] || fail "a suite with few runs as it is, with what it was given"

echo "$starts" >many.test.sh; echo 'echo fine' >other.test.sh; git add ./*.test.sh; git commit -qm base
out=$(RUNAWAY_MOST=10 bash "$here/run-tests.sh" shell) && fail "a run with such a suite fails"
grep -q '^::error::many.test.sh failed: FAIL  stopped with' <<<"$out" && grep -q '^::group::other.test.sh passed' <<<"$out" || fail "it says which, and the others go on"
[ "$(sleeps)" = 0 ] || fail "nothing of it is left running"

# Four seconds of waiting and one of work, where a file has three.
cat >waits.test.mjs <<'EOF'
import { appendFileSync } from "node:fs";
import { test } from "node:test";
const from = Date.now();
while (process.env.WAITS && Date.now() - from < 4000) {
  appendFileSync(process.env.TEST_WAITED, `${Math.floor(Date.now() / 1000)}\n`);
  await new Promise((done) => setTimeout(done, 200));
}
await new Promise((done) => setTimeout(done, process.env.WAITS ? 1000 : 6000));
test("fine", () => {});
EOF
git add waits.test.mjs; git commit -qm waits
out=$(WAITS=1 NODE_FILE_LIMIT=3 bash "$here/run-tests.sh" node) || fail "a file that waited for room has its whole time after that"
out=$(NODE_FILE_LIMIT=3 bash "$here/run-tests.sh" node) && fail "one that didn't wait is stopped at its limit"

# Ctrl+C gives its place back as well.
rm -f pids; (unset TEST_PLACE; CI= exec bash long.sh) & caller=$!
until [ -s pids ]; do sleep 0.2; done
ls "$TEST_ROOM"/*.in >/dev/null 2>&1 || fail "a suite run by itself takes a place"
kill -TERM "$caller"; wait "$caller" 2>/dev/null
out=$(ls "$TEST_ROOM"); ! grep -q '\.in$' <<<"$out" || fail "one that's stopped leaves no place taken"

# Sessions run one suite by itself more often than all of them, and 44 of them took no place then (2026-12-31).
cd "$here/.." || exit 1
without=$(git ls-files '*.test.sh' | while read -r each; do
  grep -q 'no-runaway.sh" watch "$@"' "$each" && continue
  shared=$(sed -n 's|^\. "$(dirname "$0")/\([^"]*\)".*|\1|p' "$each" | head -n 1)
  [ -n "$shared" ] && grep -q 'no-runaway.sh" watch "$@"' "$(dirname "$each")/$shared" || echo "$each"
done)
out=$without; [ -z "$without" ] || fail "each suite is watched and takes a place when it's run by itself, with the line the others have at their top"

[ "$failed" = 0 ] && echo "no-runaway: all cases pass"
exit "$failed"
