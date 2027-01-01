#!/usr/bin/env bash
# Tests for run-tests.sh: the Node tests, what hangs or dies there, and the hook check. Run: bash .github/run-tests-node.test.sh
# run-tests.fixture.sh has the rest of its parts and what they share.
# It runs node-files.mjs and leak-check.mjs, named here so a change to one runs this suite.
. "$(dirname "$0")/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/run-tests.fixture.sh"

printf 'echo "FAIL  it broke"\necho after\nexit 1\n' >six.test.sh
cat >a/sum.test.mjs <<'EOF'
import test from "node:test";
const broken = () => { throw new Error("no"); };
test("adds up", () => {});
test("unfinished", { todo: true }, broken);
test("known", { todo: "two windows" }, broken);
test("holds", broken);
EOF
git add a
out=$(bash "$run" node 1/1) && fail "a red Node test fails the run"
[ "$(grep '^::error::' <<<"$out")" = "::error::a Node test failed: holds" ] || fail "only the real failure is named, even beside failing TODO tests"
for name in two three four; do printf 'import test from "node:test";\ntest("in %s", () => {});\n' $name >a/$name.test.mjs; done; git add a
out=$(for part in 1/3 2/3 3/3; do bash "$run" node "$part"; done)
[ "$(grep -oE '(in (two|three|four)|adds up) \(' <<<"$out" | sort | tr '\n' ' ')" = "adds up ( in four ( in three ( in two ( " ] || fail "every Node test runs in exactly one part"
tmp_js=$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp") # As Node on Windows reads it.
# One that spins, which only a stop from outside ends, and one that holds something open once its tests are through.
printf 'import test from "node:test";\nimport { existsSync, writeFileSync } from "node:fs";\ntest("goes on", () => { writeFileSync("%s/up-spins", ""); while (existsSync("running")); process.exit(); });\n' "$tmp_js" >a/spins.test.mjs
printf 'import test from "node:test";\nimport { existsSync, writeFileSync } from "node:fs";\ntest("ends", () => {});\nsetInterval(() => (existsSync("running") ? (writeFileSync("alive", ""), writeFileSync("%s/up-open", "")) : process.exit()), 200);\n' "$tmp_js" >a/open.test.mjs; git add a
for what in node changed; do
  begins; rm -f "$tmp"/up-*
  out=$(NODE_LIMIT=5 held "$tmp/up-spins $tmp/up-open" bash "$run" $what) && fail "$what: Node tests that hang fail the run"
  [ -e "$tmp/held" ] || fail "$what: the time limit is still held by its \`sleep 2\`"
  grep -qx '::error::the Node tests hung: stopped after 5s, and what was still running is above' <<<"$out" || fail "$what: and it says so"
  grep -q 'spins.test.mjs' <<<"$out" && grep -q 'open.test.mjs' <<<"$out" || fail "$what: and names each file"
  ends || fail "$what: what they started ends with them"
done
git rm -qf a/spins.test.mjs a/open.test.mjs
# A file that dies, as one that's out of memory does.
printf 'import test from "node:test";\ntest("lives", () => {});\nsetTimeout(() => { process.stderr.write("why it died\\n"); process.exit(7); }, 50);\nawait new Promise(() => {});\n' >a/dies.test.mjs; git add a
out=$(bash "$run" changed) && fail "a Node test file that dies fails the run"
grep -q 'dies.test.mjs died with exit code 7, signal ~\. The last it wrote:$' <<<"$out" && grep -qx ' *# why it died' <<<"$out" || fail "and it says how it died, and what of"
! grep -q 'sum.test.mjs died' <<<"$out" || fail "and says that of no file whose test only failed"
git rm -qf a/dies.test.mjs
git rm -qf a/two.test.mjs a/three.test.mjs a/four.test.mjs
git commit -qam red && git update-ref refs/remotes/origin/main HEAD
mkdir -p .claude/hooks
echo 'console.log("good")' >.claude/hooks/input.test.mjs
git add .claude/hooks/input.test.mjs
out=$(bash "$run" hooks) && fail "the Windows hook check needs shell suites too"
grep -q 'no shell hook tests' <<<"$out" || fail "names the missing shell suites"
echo 'echo shell-hook' >.claude/hooks/guard.test.sh
echo 'throw Error("bad hook")' >.claude/hooks/input.test.mjs
git add .claude/hooks
out=$(bash "$run" hooks) && fail "a red Node hook test fails the Windows check"
grep -q 'guard.test.sh passed' <<<"$out" && grep -q 'bad hook' <<<"$out" || fail "the shell and Node hook tests both run"
echo 'console.log("good")' >.claude/hooks/input.test.mjs
out=$(bash "$run" hooks) || fail "failures outside the hooks don't count in the Windows hook check"
echo 'exit 1' >.claude/hooks/guard.test.sh
out=$(bash "$run" hooks) && fail "a red shell hook test fails the Windows check"
# A session pays for every line it reads.
echo 'echo all of it; exit "${bad:-0}"' >.claude/hooks/guard.test.sh
out=$(bash "$run" hooks) && ! grep -q 'all of it' <<<"$out" || fail "a passing suite's own words are left out"
echo 'echo all of it; echo "SKIP  the zsh case"' >.claude/hooks/guard.test.sh
out=$(bash "$run" hooks); grep -q 'SKIP  the zsh case' <<<"$out" && ! grep -q 'all of it' <<<"$out" || fail "but not what it skipped"
echo 'echo all of it; echo "FAIL  Quuxcorp adjacent"; exit "${bad:-0}"' >.claude/hooks/guard.test.sh
echo Quuxcorp >"$tmp/private-names"
out=$(LEAK_CHECK_DENYLIST="$tmp/private-names" CI=true bash "$run" hooks) && grep -q 'all of it' <<<"$out" &&
  ! grep -Eq 'Quuxcorp|adjacent' <<<"$out" || fail "GitHub keeps a passing suite's safe lines only"
out=$(LEAK_CHECK_DENYLIST="$tmp/private-names" bad=1 bash "$run" hooks); [ $? != 0 ] && grep -q 'all of it' <<<"$out" &&
  ! grep -Eq 'Quuxcorp|adjacent' <<<"$out" || fail "a private failure stays out of the log and annotation"
echo 'import test from "node:test"; test("why it broke", () => { throw Error("the whole reason"); });' >.claude/hooks/input.test.mjs
out=$(bash "$run" hooks); [ $? != 0 ] && grep -q 'why it broke' <<<"$out" && grep -q 'the whole reason' <<<"$out" || fail "a failing Node test shows its name and reason"
git rm -qf .claude/hooks/*.test.*

[ "$failed" = 0 ] && echo "run-tests-node: all cases pass"
exit "$failed"
