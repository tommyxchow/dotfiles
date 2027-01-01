#!/usr/bin/env bash
# Tests for run-tests.sh: red and hung suites, and what they leave running. Run: bash .github/run-tests-red.test.sh
# run-tests.fixture.sh has what the run-tests suites share.
# What it prints goes through leak-check.mjs, named here so a change to it runs this suite.
. "$(dirname "$0")/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/run-tests.fixture.sh"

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

[ "$failed" = 0 ] && echo "run-tests-red: all cases pass"
exit "$failed"
