#!/usr/bin/env bash
# Tests for run-tests.sh: the parts, the order after a push, and red or hung suites. Run: bash .github/run-tests.test.sh
# run-tests.fixture.sh has the rest of its parts and what they share.
# What it prints goes through leak-check.mjs, named here so a change to it runs this suite.
. "$(dirname "$0")/no-runaway.sh" watch "$@" || exit 1
first_checks() {
# Host scripts and tests also run with the Mac's tools. The programs inside
# Ubuntu use GNU options, which their Mac tests must translate.
out=$(git -C "${run%/*}/.." grep -nE '(^|[ (;])(stat -c|readlink -f|date -d|mv -Tn?|sed -i)[[:space:]]' -- '*.sh' 'bin/*' ':!*-inside.sh' ':!*.mjs') ||
  [ "$?" = 1 ] || fail "could not check shell commands for Mac support"
out=$(grep -vE ':[0-9]+: *#|stat -f |date -[rvj]' <<<"$out")
[ -z "$out" ] || fail "a GNU-only command has no Mac alternative"
}
. "$(dirname "$0")/run-tests.fixture.sh"

split shell "with nothing known of the push"
out=$(bash "$run" shell); [ "$(ran | sort)" = "$every" ] || fail "with no part named, every suite runs"
# One slow suite, and one half as slow, have a part each, and the rest share the third.
printf '60 0 0 six.test.sh\n30 70 0 a/two.test.sh\n' >"$tmp/seconds"; export TEST_SECONDS="$tmp/seconds"
split shell "with the seconds each takes known"
out=${part_output[1]}; [ "$(ran)" = six.test.sh ] || fail "the slowest suite is alone in the first part"
out=${part_output[2]}; [ "$(ran)" = a/two.test.sh ] || fail "and the next slowest in the second"
out=$(RUNNER_OS=Linux bash "$run" shell 1/3); [ "$(ran)" = a/two.test.sh ] || fail "on Linux by what they take there"
printf '60 0 1 six.test.sh
30 0 70 a/two.test.sh
' >"$tmp/seconds"
out=$(RUNNER_OS=macOS bash "$run" shell 1/3); [ "$(ran)" = a/two.test.sh ] || fail "and on a Mac"
unset TEST_SECONDS
out=$(bash "$run" shell 4/3 2>&1); [ $? = 64 ] || fail "a part past the last is refused"

echo more >>a/one.sh; echo more >>a/shared.sh; echo more >>notes.md; echo "echo new" >new.test.sh
out=$(bash "$run" changed)
[ "$(ran | sort | tr '\n' ' ')" = ".b/four.test.sh a/one-more.test.sh a/one.test.sh new.test.sh " ] ||
  fail "changed runs the suites named for a script, naming it, or new, and no other"
grep -qx '4 shell suites and 0 Node test files cover what changed, and all passed.' <<<"$out" || fail "and says so"
grep -qE '^note tests [0-9]+$' "$tmp/noted" || fail "and how long it took is noted"
out=$(cd a && bash "$run" changed); [ "$(ran | grep -c .)" = 4 ] || fail "and the same from a folder further down"
split changed "of what covers a change" ".b/four.test.sh a/one-more.test.sh a/one.test.sh new.test.sh"
rm new.test.sh; git commit -qam change
BEFORE=$base; export BEFORE
split shell "after a push"
out=$(AT_ONCE=1 bash "$run" shell)
[ "$(ran | head -n 3 | sort | tr '\n' ' ')" = ".b/four.test.sh a/one-more.test.sh a/one.test.sh " ] || fail "the suites that cover the push go first"
# Covering ones that are over at once leave their part room for its share of the rest.
printf '1 1 0 .b/four.test.sh\n1 1 0 a/one-more.test.sh\n1 1 0 a/one.test.sh\n60 60 0 six.test.sh\n60 60 0 a/two.test.sh\n60 60 0 five.test.sh\n' >"$tmp/seconds"
for part in 1/3 2/3 3/3; do
  out=$(TEST_SECONDS="$tmp/seconds" bash "$run" shell $part); [ "$(ran | grep -cE '^(six|a/two|five)\.test\.sh$')" = 1 ] || fail "after a push the parts are even too: $part ran $(ran | tr '\n' ' ')"
done
BEFORE=${base//[0-9a-f]/1}; split shell "with a commit the checkout doesn't have"
unset BEFORE
git update-ref refs/remotes/origin/main HEAD
echo more >>b/skills/x/SKILL.md; rm b/skills/x/references/how.md; echo more >>b/skills/x/references/other.md
out=$(bash "$run" changed); [ "$(ran | sort | tr '\n' ' ')" = ".b/three.test.sh five.test.sh " ] || fail "a skill's own files run the suites that read them, a deleted one too"
git checkout -q b; echo more >>b/skills/x/words.md
out=$(bash "$run" changed); [ "$(ran)" = a/two.test.sh ] || fail "and so does a file of words beside its SKILL.md"
git checkout -q b

printf 'echo "FAIL  it broke"\necho after\nexit 1\n' >six.test.sh
out=$(bash "$run" shell) && fail "a red suite fails the run"
grep -qx '::error::six.test.sh failed: FAIL  it broke' <<<"$out" || fail "and says its first failure"
[ "$(ran | sort)" = "$every" ] || fail "and the rest still run"
printf 'trap "echo kept back; exit 1" TERM\necho so far\n(%s) &\nuntil [ -e alive ]; do sleep 0.1; done\n: >"%s/up"\nwhile :; do sleep 0.2; done\n' "$beats" "$tmp" >six.test.sh; begins
# 2s and not 1, which a second that ticks over as it starts would use up before the first `sleep`.
out=$(SUITE_LIMIT=2 held "$tmp/up" bash "$run" shell) && fail "a suite that hangs fails the run"
[ -e "$tmp/held" ] || fail "the time limit is still held by its \`sleep 2\`"
grep -qx '::error::six.test.sh hung: stopped after 2s' <<<"$out" || fail "and is named"
grep -qx 'so far' <<<"$out" && grep -qx 'kept back' <<<"$out" || fail "with what it printed until then"
[ "$(ran | sort)" = "$every" ] || fail "and the rest still run beside one that hangs"
ends || fail "what it started ends with it"
printf '(%s) &\nuntil [ -e alive ]; do sleep 0.1; done\n' "$beats" >six.test.sh; begins
out=$(bash "$run" shell) || fail "a suite that leaves something running passes"
ends || fail "and what it left ends with it"
# One that doesn't listen when it's asked to stop.
echo "trap '' TERM; $beats" >six.test.sh; begins
# As a closed terminal does, to all it ran.
set -m; SUITE_LIMIT=60 bash "$run" shell >/dev/null 2>&1 & closed=$!; set +m
until [ -e alive ]; do sleep 0.2; done; kill -HUP -- "-$closed"; wait "$closed" 2>/dev/null
ends || fail "a closed terminal ends the suites too"

[ "$failed" = 0 ] && echo "run-tests: all cases pass"
exit "$failed"
