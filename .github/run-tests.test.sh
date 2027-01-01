#!/usr/bin/env bash
# Tests for run-tests.sh, on a small repo of its own. Run: bash .github/run-tests.test.sh
. "$(dirname "$0")/no-runaway.sh" watch "$@" || exit 1
run="$(cd "$(dirname "$0")" && pwd)/run-tests.sh"
tmp=$(mktemp -d) || exit 1
trap 'cd /; rm -rf "${tmp:?}"' EXIT
failed=0
fail() { echo "FAIL  $1"; sed 's/^/        /' <<<"$out"; failed=1; }
# Host scripts and tests also run with the Mac's tools. The programs inside
# Ubuntu use GNU options, which their Mac tests must translate.
out=$(git -C "${run%/*}/.." grep -nE '(^|[ (;])(stat -c|readlink -f|date -d|mv -Tn?|sed -i)[[:space:]]' -- '*.sh' 'bin/*' ':!*-inside.sh' ':!*.mjs') ||
  [ "$?" = 1 ] || fail "could not check shell commands for Mac support"
out=$(grep -vE ':[0-9]+: *#|stat -f |date -[rvj]' <<<"$out")
[ -z "$out" ] || fail "a GNU-only command has no Mac alternative"

export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
unset BEFORE CI AT_ONCE TYPES_ELSEWHERE RUNNER_OS
export TEST_ROOM="$tmp/room" # Its small runs never wait for this computer's other tests.
mkdir "$tmp/bin"; printf '#!/bin/bash\necho "$*" >>"%s/noted"\n' "$tmp" >"$tmp/bin/slow-steps"; chmod +x "$tmp/bin/slow-steps"; export PATH="$tmp/bin:$PATH"
git config --global core.autocrlf input
mkdir -p "$tmp/repo/a" "$tmp/repo/.b" && cd "$tmp/repo" && git init -q || exit 1
for each in a/one a/one-more a/two .b/three .b/four five six; do echo 'echo fine' >"$each.test.sh"; done
echo '# It runs shared.sh.' >>.b/four.test.sh; echo '# It reads references/how.md.' >>five.test.sh; echo '# It reads skills/*/SKILL.md.' >>.b/three.test.sh; echo '# It reads words.md.' >>a/two.test.sh
mkdir -p b/skills/x/references; touch b/skills/x/{SKILL,words}.md b/skills/x/references/{how,other}.md
touch a/one.sh a/shared.sh notes.md
git add . && git commit -qm base && base=$(git rev-parse HEAD) && git update-ref refs/remotes/origin/main HEAD
every=$(git ls-files '*.test.sh' | sort)
# ran: the suites the output says ran, in order.
ran() { sed -n 's/^::group::\(.*\) [a-z]* in [0-9]*s$/\1/p' <<<"$out"; }
# split <shell or changed> <what it shows> [<suites>]: three parts run each of them once between them, every suite unless told.
split() {
  local part all=
  for part in 1/3 2/3 3/3; do
    out=$(bash "$run" "$1" "$part") || fail "$2: part $part passes"
    part_output[${part%/*}]=$out
    all="$all$(ran)"$'\n'
  done
  [ "$(grep . <<<"$all" | sort)" = "$(tr ' ' '\n' <<<"${3:-$every}")" ] || { out=$all; fail "$2: every suite runs in exactly one part"; }
}

# What a case leaves running makes the file `alive` over and over, for as long as `running` is there, so a leak ends with its case.
# ends: whether it began, and stopped with the run. Never by when it would have been through: a busy Mac stops a suite seconds
# late (2026-12-26), and that's no leak.
beats='while [ -e running ]; do : >alive; sleep 0.2; done'
begins() { rm -f alive; : >running; }
ends() {
  local left=5 ended=
  if [ -e alive ]; then
    until rm -f alive; sleep 2; [ ! -e alive ] && ended=1; do left=$((left - 1)); [ "$left" -gt 0 ] || break; done
  fi
  rm -f running
  [ -n "$ended" ]
}

# held "<files>" <command...>: runs it with run-tests.sh's time limit held until those files are there, so a busy Mac can't stop
# what has to hang before it's up. `limited` in no-runaway.sh keeps its time with `sleep 2`, and "$tmp/held" shows it still does.
held() (
  export until_there=$1
  shift
  rm -f "$tmp/held"
  sleep() {
    if [ "$1" = 2 ]; then
      : >"$tmp/held"
      local each left=600
      for each in $until_there; do
        until [ -e "$each" ] || [ "$left" = 0 ]; do command sleep 0.2; left=$((left - 1)); done
      done
    fi
    command sleep "$@"
  }
  export tmp
  export -f sleep
  "$@"
)

# While the shell cases run, exercise node-files.mjs with no failing assertions or group timeout to hide a miss.
(
  mkdir -p "$tmp/files/a" && cd "$tmp/files" && git init -q || exit 1
  begins
  echo 'import { existsSync } from "node:fs"; while (existsSync("running"));' >a/spins.test.mjs
  echo 'import test from "node:test"; test("still runs", () => {});' >a/other.test.mjs
  cat >a/child.test.mjs <<'EOF'
import { spawn } from "node:child_process";
// Escape the shell's final process-group kill so only the file timeout can stop us.
spawn(process.execPath, ["-e", `
  const fs = require("node:fs");
  setInterval(() => fs.existsSync("running") ? fs.writeFileSync("alive", "") : process.exit(), 100);
`], { stdio: "ignore", detached: true, windowsHide: true });
EOF
  # Sets each file's limit, before the reporter's spawn listener arms it: 3s for one that has to be stopped, and plenty for the
  # healthy one, which a busy Mac can take longer than 3s to start (2026-12-31). One that has something to do first says so in a
  # file, and its 3s start there. Its child writes from another process, so it can signal even while the runner waits.
  cat >limits.mjs <<'EOF'
import { subscribe } from "node:diagnostics_channel";
import { existsSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
const first = { "child.test.mjs": "alive", "inherited.test.mjs": "leaving" };
subscribe("child_process", ({ process: file }) => {
  file.prependOnceListener("spawn", () => {
    const name = basename(file.spawnargs.at(-1));
    process.env.NODE_FILE_LIMIT = name === "other.test.mjs" ? "60" : "3";
    if (!first[name]) return;
    const deadline = Date.now() + 20000;
    const wait = new Int32Array(new SharedArrayBuffer(4));
    while (!existsSync(first[name]) && Date.now() < deadline) Atomics.wait(wait, 0, 0, 25);
    if (existsSync(first[name])) writeFileSync(`saw-${first[name]}`, "");
  });
});
EOF
  git add a
  out=$(NODE_OPTIONS=--require=./limits.mjs NODE_LIMIT=60 bash "$run" node) && fail "a file that hangs fails its part"
  for file in spins child; do
    grep -Fxq "::error::a/$file.test.mjs hung: stopped after 3s" <<<"$out" || fail "the file limit names $file"
  done
  ! grep -q 'the Node tests hung' <<<"$out" && grep -q 'still runs (' <<<"$out" || fail "other files finish before the group limit"
  if [ ! -e saw-alive ]; then
    rm -f running
    fail "the hung file's child didn't signal startup in time"
  else
    ends || fail "the hung file's child kept running after the file stopped"
  fi
  grep -F '::error::a/spins.test.mjs hung:' <<<"$out" | sed 's/^::error::/Expected timeout: /'

  # Run just the spinner, with the run's clock in the test's hands: no time passes until the file starts, and then 3s are left.
  # On the real clock, a busy Mac took all of a small budget before the file had started (2026-12-31).
  git rm -q --cached a/child.test.mjs a/other.test.mjs
  cat >late.mjs <<'EOF'
import { subscribe } from "node:diagnostics_channel";
process.uptime = () => 0;
subscribe("child_process", ({ process: file }) => {
  file.prependOnceListener("spawn", () => (process.uptime = () => Number(process.env.NODE_FILE_BUDGET) - 3));
});
EOF
  begins
  out=$(NODE_OPTIONS=--require=./late.mjs NODE_FILE_LIMIT=60 NODE_LIMIT=620 bash "$run" node) && fail "the group budget fails the run"
  grep -Eq "^::error::a/spins.test.mjs didn't finish: the run was out of time, [0-9]+s after it started$" <<<"$out" &&
    ! grep -q 'hung:' <<<"$out" || fail "a file cut short by the group budget isn't called hung"
  git add a
  # Force one worker so a healthy file is still queued when the time runs out.
  reporter=$(node -p 'require("node:url").pathToFileURL(process.argv[1]).href' "${run%/*}/node-files.mjs")
  out=$(NODE_FILE_BUDGET=2 node --test --test-concurrency=1 --test-reporter="$reporter" a/child.test.mjs a/other.test.mjs)
  grep -Fxq "::error::a/other.test.mjs didn't start: the run was out of time" <<<"$out" &&
    ! grep -q 'hung:' <<<"$out" || fail "a queued file is named without blaming it"
  rm -f running

  # The file exits successfully. Its output stays open until the program it started lets go.
  git rm -qf a/spins.test.mjs a/child.test.mjs
  begins
  cat >a/inherited.test.mjs <<'EOF'
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
spawn(process.execPath, ["-e", `
  const fs = require("node:fs");
  setInterval(() => { if (!fs.existsSync("running")) process.exit(); }, 100);
  setTimeout(() => process.exit(), 20000);
`], { stdio: "inherit", detached: true, windowsHide: true }).unref();
writeFileSync("leaving", "");
process.exit(0);
EOF
  git add a/inherited.test.mjs
  out=$(NODE_OPTIONS=--require=./limits.mjs NODE_LIMIT=60 bash "$run" node); code=$?
  rm -f running
  [ -e saw-leaving ] || fail "the file that holds its output didn't get as far as leaving"
  [ "$code" = 1 ] && grep -Fxq '::error::a/inherited.test.mjs hung: stopped after 3s' <<<"$out" &&
    grep -q 'still runs (' <<<"$out" || fail "a file whose program holds its output fails by name and the other result survives"
  exit "$failed"
) &
files=$!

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
mkdir a/shared
echo 'export const two = 2;' >a/shared/two.mjs; echo 'export * from "./shared/two.mjs";' >a/more.mjs
printf 'import test from "node:test";\nimport "./more.mjs";\ntest("far", () => {});\n' >a/far.test.mjs; git add a; git commit -qm more; git update-ref refs/remotes/origin/main HEAD
echo '// new' >>a/shared/two.mjs
out=$(bash "$run" changed) && grep -qx '0 shell suites and 1 Node test files cover what changed, and all passed.' <<<"$out" || fail "a Node test covers what it imports, through another file too, and one that doesn't isn't run"
for name in near next; do printf 'import test from "node:test";\nimport "./more.mjs";\ntest("%s", () => { console.log("ran %s"); });\n' $name $name >a/$name.test.mjs; done
out=$(for part in 1/2 2/2; do bash "$run" changed "$part" || echo "part $part failed"; done)
[ "$(grep -c '^0 shell suites and [12] Node test files cover what changed, and all passed.$' <<<"$out")" = 2 ] || fail "the Node tests that cover a change are split between the parts too"
# Record the runner's starts, since the children can finish in any order.
cat >order.cjs <<'EOF'
require("node:diagnostics_channel").subscribe("child_process", ({ process: child }) => {
  child.once("spawn", () => {
    const file = child.spawnargs.at(-1);
    if (file.endsWith(".test.mjs")) require("node:fs").appendFileSync("starts", require("node:path").basename(file) + "\n");
  });
});
EOF
printf '1 60 0 a/next.test.mjs\n30 30 0 a/near.test.mjs\n60 1 0 a/far.test.mjs\n' >"$tmp/seconds"
echo 'test("known", { todo: true }, () => { throw Error("later"); });' >>a/next.test.mjs
out=$(CI=1 RUNNER_OS=Linux TEST_SECONDS="$tmp/seconds" NODE_OPTIONS=--require=./order.cjs bash "$run" changed) || fail "Linux runs the selected files with a failing TODO"
[ "$(cat starts)" = $'next.test.mjs\nnear.test.mjs\nfar.test.mjs' ] || fail "Linux starts every changed Node file once, longest first: $(cat starts)"
grep -q 'took .*s a/next.test.mjs' <<<"$out" || fail "the file watchdog still reports the time"
echo 'test("broken", () => { throw Error("failed on purpose"); });' >>a/next.test.mjs
out=$(CI=1 RUNNER_OS=Linux bash "$run" changed) && fail "an assertion failure fails the Linux part"
grep -q 'failed on purpose' <<<"$out" || fail "the Linux part keeps the reason for a failure"
rm order.cjs starts
rm a/near.test.mjs a/next.test.mjs
git commit -qam landed; was=$(git rev-parse HEAD~1); git update-ref refs/remotes/origin/main HEAD
out=$(bash "$run" changed); grep -q '^0 shell suites and 0 Node' <<<"$out" || fail "a change that landed is no change any more"
out=$(BEFORE=$was bash "$run" changed); grep -q '^0 shell suites and 1 Node' <<<"$out" || fail "unless it's told what to count from"
out=$(BEFORE=nothing bash "$run" changed 2>&1) && fail "which has to be a commit"
git update-ref refs/remotes/origin/main "$was"; git reset -q --soft "$was"; git reset -q
echo 'throw new Error("broke");' >>a/shared/two.mjs
rm "$tmp/noted"
out=$(bash "$run" changed) && fail "a red Node test that covers the change fails it"
[ ! -e "$tmp/noted" ] || fail "how long a failed run took says nothing of the usual"
git checkout -q a
printf '#!/bin/bash\n[ "$1" = --version ] && cat "%s" && exit\necho "bun $*"; [ ! -e "not-$1" ]\n' "$(dirname "$run")/../.bun-version" >"$tmp/bin/bun"; chmod +x "$tmp/bin/bun"
echo '{}' | tee .oxfmtrc.json >.oxlintrc.json
out=$(bash "$run" changed) || fail "formatted code with no bug passes"
touch not-fmt
out=$(bash "$run" changed) && fail "code that isn't formatted fails it"
grep -qx 'bun fmt --check' <<<"$out" && grep -q '^::error::not formatted: run ' <<<"$out" || fail "and says so, with what puts it right"
out=$(bash "$run" changed 1/2) && fail "in the first part too"
out=$(bash "$run" changed 2/2) || fail "and no other part looks at it again"
mv not-fmt not-lint
out=$(bash "$run" changed) && fail "a bug the linter finds fails it"
grep -qx 'bun lint .' <<<"$out" && grep -q '^::error::the linter found a bug' <<<"$out" || fail "and says so"
rm not-lint; mkdir herdr-app; echo '{}' >herdr-app/tsconfig.json
printf '#!/bin/bash\n[ "$1" = check ] && echo types >"$2/gpui-kit.d.ts"\n' >"$tmp/bin/herdr-app"; chmod +x "$tmp/bin/herdr-app"
out=$(bash "$run" changed) || fail "pages with no type error pass"
touch not-check
out=$(bash "$run" changed) && fail "a type error in Herdr's pages fails it"
grep -q '^bun check ' <<<"$out" && grep -q '^::error::the type check found a mistake' <<<"$out" || fail "and says so"
out=$(HERDR_APP=no-herdr HERDR_RELEASES=file:///nowhere bash "$run" changed 2>&1) || fail "where Herdr's types can't be had, the rest still counts"
grep -q "^::warning::type-check: couldn't get Herdr's types" <<<"$out" || fail "and it says that nothing was checked"
rm -r not-check herdr-app
printf '#!/bin/bash\nexit 1\n' >"$tmp/bin/bun"
out=$(bash "$run" changed) && fail "with no Bun to be had it fails"
grep -q '^::error::the Bun that .bun-version names' <<<"$out" && ! grep -q 'not formatted\|found a bug' <<<"$out" || fail "and doesn't blame the code"
rm .oxfmtrc.json .oxlintrc.json
mkdir -p bin; echo 'console.log("leak: " + process.argv.slice(2).join(" ")); process.exitCode = 1;' >bin/leak-check.mjs
out=$(bash "$run" changed) && fail "what the leak check finds in a commit fails it"
grep -qx 'leak: commits HEAD --not --remotes=origin' <<<"$out" || fail "and says what it found"
out=$(CI=1 bash "$run" changed) || fail "GitHub leaves that to the push"
rm bin/leak-check.mjs
# In a Temp of its own: what a suite leaves goes with the run, and what a killed run left goes with a later one.
mkdir "$tmp/temp"
printf 'mktemp -d; mktemp\nwhile [ -e hang ]; do : >hanging; sleep 0.2; done\n' >leaves.test.sh
in_temp() { TMPDIR="$tmp/temp" TEMP="$tmp/temp" TMP="$tmp/temp" bash "$run" changed; }
out=$(CI=1 in_temp); [ "$(grep -c 'tc-tests-.*/tmp/tmp\.' <<<"$out")" = 2 ] && [ -z "$(ls "$tmp/temp")" ] || fail "what a suite leaves in Temp goes with the run: $(ls "$tmp/temp")"
touch hang; in_temp >/dev/null 2>&1 & killed=$!
until [ -e hanging ]; do sleep 0.2; done
# The run itself, which the function above only starts.
at=$(ls "$tmp/temp"); pid=${at#tc-tests-}; node -e 'process.kill(+process.argv[1], "SIGKILL")' "${pid%-*}"; wait "$killed" 2>/dev/null
rm hang; out=$(in_temp); [ "$(ls "$tmp/temp")" = "$at" ] || fail "a run killed just now keeps its folder, since what it started can still be going"
# The suite it had started still writes there as it ends, which would make the folder new again.
until grep -q '^::endgroup::' "$tmp/temp/$at/suite-leaves.test.sh.said" 2>/dev/null; do sleep 0.2; done
# Under a number no process has: GitHub's Windows soon gives the killed run's to another program, and the run then looks like it's still going.
# Windows doesn't rename it while the killed run's last program still reads a file in there.
until mv "$tmp/temp/$at" "$tmp/temp/tc-tests-99999999-${at##*-}" 2>/dev/null; do sleep 0.2; done; at=tc-tests-99999999-${at##*-}
touch -t 202601010000 "$tmp/temp/$at"
out=$(in_temp); [ -z "$(ls "$tmp/temp")" ] || fail "and a later run clears it: $(ls "$tmp/temp")"
rm leaves.test.sh
out=$(bash "$run" shell 4/3 2>&1); [ $? = 64 ] || fail "a part past the last is refused"
# touched: the changed test files themselves, committed or not, and neither the hooks' nor what's too slow.
git add -A . && git commit -qm all && git update-ref refs/remotes/origin/main HEAD
out=$(bash "$run" touched) && grep -qx 'no changed test file to run' <<<"$out" || fail "with no test changed, touched passes and runs nothing"
echo more >>a/one.sh; echo 'echo more' >>a/two.test.sh; echo 'echo slow' >>five.test.sh
printf 'import test from "node:test";\ntest("new one", () => {});\n' >a/new.test.mjs
mkdir -p .claude/hooks; echo 'exit 1' >.claude/hooks/new.test.sh
printf 'import test from "node:test";\ntest("long", () => { console.log("ran long"); });\n' >a/long.test.mjs
printf '151 9 0 five.test.sh\n151 9 0 a/long.test.mjs\n150 9 0 a/two.test.sh\n' >"$tmp/seconds"
out=$(TEST_SECONDS="$tmp/seconds" bash "$run" touched) || fail "changed tests that pass, pass"
[ "$(ran)" = a/two.test.sh ] || fail "touched runs the changed suites only, not what covers a changed script, a slow one or a hook's"
grep -qx '1 shell suites and 1 Node test files this push changes ran, and all passed.' <<<"$out" || fail "and says so"
grep -qx 'five.test.sh' <<<"$out" || fail "and names what it leaves to the full run"
# With another that fits by itself, but not beside it, the quicker one goes.
printf '151 9 0 five.test.sh\n151 9 0 a/long.test.mjs\n150 9 0 a/two.test.sh\n100 9 0 six.test.sh\n' >"$tmp/seconds"; echo 'echo more' >>six.test.sh
out=$(TEST_SECONDS="$tmp/seconds" bash "$run" touched); [ "$(ran)" = six.test.sh ] || fail "together they fit in the time GitHub gets"
git checkout -q six.test.sh
echo 'exit 1' >>a/two.test.sh
TEST_SECONDS="$tmp/seconds" bash "$run" touched >/dev/null && fail "a red changed suite fails it"
git checkout -q a/two.test.sh; echo 'throw new Error("broke");' >>a/new.test.mjs
TEST_SECONDS="$tmp/seconds" bash "$run" touched >/dev/null && fail "and a red changed Node test"
rm -r .claude/hooks a/new.test.mjs a/long.test.mjs; git checkout -q a five.test.sh
# A changed helper has the three quickest of the tests that name it run, and not one that only reaches it through another.
mkdir -p b/test; echo '# old' >b/test/help.mjs; echo 'import "./help.mjs";' >b/test/over.mjs; echo '# old' >b/x.fixture.sh
for each in 1 2 3 4; do printf 'import test from "node:test"; import "./test/help.mjs";\ntest("t%s", () => {});\n' "$each" >"b/t$each.test.mjs"; done
printf 'import test from "node:test"; import "./test/over.mjs";\ntest("far", () => {});\n' >b/far.test.mjs
echo '. x.fixture.sh' >b/uses.test.sh; echo 'true' >b/x.fixture.sh; printf '' >b/test/help.mjs
git add -A . && git commit -qm helpers && git update-ref refs/remotes/origin/main HEAD
printf '1 1 0 b/far.test.mjs\n9 1 0 b/t2.test.mjs\n' >"$tmp/seconds"; echo '// new' >>b/test/help.mjs
cat >"$tmp/names.cjs" <<'EOF'
if (/b.\w+\.test\.mjs$/.test(process.argv[1])) require("node:fs").appendFileSync(process.env.NAMES, require("node:path").basename(process.argv[1]) + "\n");
EOF
out=$(NAMES="$tmp/names" NODE_OPTIONS="--require=$(cygpath -m "$tmp/names.cjs" 2>/dev/null || echo "$tmp/names.cjs")" TEST_SECONDS="$tmp/seconds" bash "$run" touched) || fail "a changed helper's tests pass"
[ "$(sort -u "$tmp/names" | tr '\n' ' ')" = "t1.test.mjs t3.test.mjs t4.test.mjs " ] || fail "the three quickest that name it ran, not $(sort -u "$tmp/names" | tr '\n' ' ')"
git checkout -q b; echo 'exit 1' >>b/x.fixture.sh
out=$(cd b && TEST_SECONDS="$tmp/seconds" bash "$run" touched); [ "$(ran)" = b/uses.test.sh ] || fail "and a suite that names a changed helper"
git checkout -q b

# 87ecc5cf2: the installer calls a linked PowerShell command only on Windows.
mkdir -p bin
echo 'true' >bin/leak-check.mjs
echo 'true' >bin/another.mjs
command=leak-check
printf ': "$dir\\\\%s.ps1"\n' "$command" >install.test.sh
printf ': "$dir\\\\%s.ps1"\n' wait-for >>install.test.sh
echo 'echo "${1:-full}" > mode' >>install.test.sh
echo ': "$dir\\another.ps1"' >second.test.sh
git add bin install.test.sh second.test.sh && git commit -qm commands && git update-ref refs/remotes/origin/main HEAD
echo '// new' >>bin/leak-check.mjs
out=$(bash "$run" changed) && [ "$(ran)" = install.test.sh ] || fail "the installed name covers the Node command"
echo 'echo more' >>a/two.test.sh
printf '150 1 0 a/two.test.sh\n100 1 0 install.test.sh\n' >"$tmp/seconds"
out=$(TEST_SECONDS="$tmp/seconds" bash "$run" touched) && [ "$(ran | sort)" = $'a/two.test.sh\ninstall.test.sh' ] || fail "Windows still checks the link beside a busy changed suite"
[ "$(cat mode)" = --commands ] || fail "only the commands need a second run"
echo 'true' >>install.test.sh
out=$(TEST_SECONDS=/dev/null bash "$run" touched) && [ "$(cat mode)" = full ] || fail "a changed suite still runs in full"
git checkout -q install.test.sh
git checkout -q a/two.test.sh bin/leak-check.mjs
echo '// new' >>bin/another.mjs
out=$(bash "$run" touched) && [ "$(ran)" = second.test.sh ] || fail "a second command selects only its own Windows caller"
git checkout -q bin/another.mjs
for command in wait-for {wait-for,node-command}.ps1; do
  echo '# new' >"bin/$command"
  out=$(bash "$run" touched) && [ "$(ran)" = install.test.sh ] || fail "$command selects the Windows installer checks"
  rm "bin/$command"
done

wait "$files" || failed=1
[ "$failed" = 0 ] && echo "run-tests: all cases pass"
exit "$failed"
