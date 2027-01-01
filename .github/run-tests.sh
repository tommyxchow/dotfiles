#!/usr/bin/env bash
# Runs the tests, from the repo's root. It must stay portable to Git Bash on
# Windows and bash 3.2 on macOS.
#   run-tests.sh node [i/n]    the Node tests, or one part of them
#   run-tests.sh shell [i/n]   the shell suites, or one part of them
#   run-tests.sh hooks         all Claude hook tests, both shell and Node
#   run-tests.sh touched       the test files that differ from origin/main, outside the hooks, and three quick ones for each
#                              helper of theirs that does. A push's runs them on Windows, since a test a push changes is what
#                              breaks there most (2026-12-31). What's too slow for that is left to the full run
#   run-tests.sh changed [i/n] only what covers the difference from origin/main, of both, or one part of it, and in the first
#                              part whether every file is formatted and whether the linter or the type check finds a bug
# The suites run four at a time, and two on CI, whose machines are small: there each then takes
# two thirds of the time, and more parts make up for it. The ones covering a changed file go first, then the
# slowest, by the seconds in test-seconds. Split into parts, the work is shared out by those seconds too. CI gives the commit
# before the push as $BEFORE, and with `changed` the one to count from. Every part works out the same order, so none is left out:
# it reads only what the checkout holds, and fetches nothing.
part=${2:-1/1}
[[ $part =~ ^[1-9][0-9]*/[1-9][0-9]*$ ]] && [ "${part%/*}" -le "${part#*/}" ] || set -- usage
case "$1" in
  node | shell | changed | hooks | touched) ;;
  *) echo "usage: run-tests.sh node [i/n] | shell [i/n] | changed | hooks | touched" >&2; exit 64 ;;
esac
# Git names files from the folder it's run in, so a run from further down would find that nothing changed.
here=$(cd "$(dirname "$0")" && pwd) && cd "$(git rev-parse --show-toplevel)" || exit 1
redact() { node "$here/../bin/leak-check.mjs" redact; }
# How long each takes on GitHub, as `<seconds on Windows> <on Linux> <on a Mac> <file>` a line, with 0 for not known. A stale one only makes the
# parts less even, but then one took 11 minutes beside one of 2 (2026-12-31). `node .github/github-tests.mjs seconds` fills it from the latest runs.
seconds=${TEST_SECONDS:-$here/test-seconds}
[ -f "$seconds" ] || seconds=/dev/null

set_of=$1
at_once=${AT_ONCE:-$([ -n "$CI" ] && echo 2 || echo 4)}
# The memory a test file may take, which Node otherwise fills with leftovers for as long as some is free: one took 1.7 GB on 2026-12-24,
# and none needs more than 0.8: Node never lets go of the panels' code, and a test that has them load again loads it anew each time. One that
# runs out holds on to something.
heap=--max-old-space-size=1024

# Reads `<0 when it covers a change, else 1> <seconds> <file>` a line, the slowest first, and prints this part's: each file goes
# to the part with the least to do so far.
share() {
  awk -v only="$1" -v part="${part%/*}" -v parts="${part#*/}" '
    only != "changed" || $1 == 0 {
      at = 1
      for (other = 2; other <= parts; other++) if (load[other] < load[at]) at = other
      load[at] += $2
      if (at == part) print $3
    }'
}

# Everything the tests leave behind goes with this folder. It's named for this process as Windows knows it, so when this run is
# killed, herdr-app/test/temp-folder.mjs can tell and takes the folder away on a later one, as it does here for earlier ones.
node "$here/../herdr-app/test/temp-folder.mjs"
pid=$(cat "/proc/$$/winpid" 2>/dev/null || echo "$$")
temp=${TMPDIR:-/tmp} # Which ends in a slash on a Mac.
out=$(mktemp -d "${temp%/}/tc-tests-$pid-XXXXXX") && mkdir "$out/tmp" || exit 1
trap 'rm -rf "${out:?}"' EXIT
export out TMPDIR="$out/tmp" TEMP="$out/tmp" TMP="$out/tmp"
# `<seconds> <file>` as this kind of computer has it, or as another does when that's all that's known.
at=1
[ "$RUNNER_OS" != Linux ] || at=2
[ "$RUNNER_OS" != macOS ] || at=3
awk -v at="$at" '{ print ($at ? $at : $1 ? $1 : $2 ? $2 : $3), $4 }' "$seconds" >"$out/seconds"
# A Mac's own mktemp only looks at TMPDIR when it's given a whole path.
if [ "$(uname)" = Darwin ]; then
  mktemp() {
    local last=
    [ "$#" = 0 ] || last=${!#}
    case "$last" in "" | -*) command mktemp "$@" "${TMPDIR:-/tmp}/tmp.XXXXXXXXXX" ;; *) command mktemp "$@" ;; esac
  }
  export -f mktemp
fi
# No sample hooks in the repos the tests make: they can be a fifth of the files a suite writes, and Windows scans each one.
export GIT_TEMPLATE_DIR=
. "$here/no-runaway.sh"
export RUNAWAY_WATCHED=1 # By `limited`, which is in there.
export TEST_WAITED="$out/waited"
# How long all the Node tests of a run may take together, where one file that never ended once held a session for two hours (2026-12-25).
# They need a minute of it, or a few on a busy PC. GitHub's is under the four minutes that github-tests.mjs waits for its answer.
# With `node`, which runs them all, GitHub's own limits come first.
node_limit=${NODE_LIMIT:-$(if [ "$1" = node ]; then echo 900; elif [ -n "$CI" ]; then echo 200; else echo 420; fi)}
# In Windows runs 52221164353, 52222043016 and 52223687661 the tests in focus-view.test.mjs took
# 270, 251 and 288s together. Give a file twice that. A changed run has a shorter overall limit.
nodes() {
  local code reporter=$here/node-files.mjs tap=$1
  shift
  # Allow cleanup before the group timeout, or GitHub's 14-minute step timeout if it comes first.
  export NODE_FILE_BUDGET=$((node_limit - 20))
  if [ "$RUNNER_OS" = Windows ] && [ "$NODE_FILE_BUDGET" -gt 780 ]; then export NODE_FILE_BUDGET=780; fi
  if [ "$1" = --ordered ]; then
    shift
    limited "$node_limit" "$out/node.hung" node "$heap" "$reporter" "$tap" "$@"
  else
    if command -v cygpath >/dev/null; then reporter=/$(cygpath -m "$reporter"); fi
    limited "$node_limit" "$out/node.hung" node "$heap" --test --test-reporter="file://$reporter" \
      --test-reporter-destination="$tap" "$@"
  fi
  code=$?
  [ ! -e "$out/node.hung" ] || echo "::error::the Node tests hung: stopped after ${node_limit}s, and what was still running is above"
  return "$code"
}
# The Node tests named on stdin, as share reads them. One the list doesn't have takes a second or two.
timed() {
  SECONDS_IN=$out/seconds awk '
    BEGIN { while ((getline each < ENVIRON["SECONDS_IN"]) > 0) { split(each, its, " "); takes[its[2]] = its[1] } }
    { print 1, ($1 in takes ? takes[$1] : 2), $1 }' | sort -k2,2nr -k3
}
if [ "$1" = node ]; then
  mine=$(git ls-files '*.test.mjs' | timed | share node)
  [ -n "$mine" ] || { echo "::error::no Node test is in part $part"; exit 1; }
  # Node 24 sorts the files by path. With the Windows runner's default of three at once, the 150s
  # files under herdr-app/test start too late to finish in five minutes, even in equal parts.
  parallel=()
  if [ "$RUNNER_OS" = Windows ]; then parallel=(--test-concurrency=5); fi
  nodes "$out/tap" "${parallel[@]}" --test-reporter=spec --test-reporter-destination=stdout $mine 2>&1 | redact
  status=("${PIPESTATUS[@]}")
  [ "${status[1]}" = 0 ] || exit 1
  code=${status[0]}
  # push-watch reads these errors. Node also says "not ok" for TODOs, which don't fail the run.
  [ "$code" = 0 ] || sed -En '/ # TODO([[:space:]]|$)/d; s/^ *not ok [0-9]+ - /::error::a Node test failed: /p' "$out/tap" | head -n 8 | redact
  exit "$code"
fi
# The seconds a suite may take, and the job has 14 minutes for all of them. test-seconds.test.mjs names one that usually takes half of it,
# while it still passes.
export SUITE_LIMIT=${SUITE_LIMIT:-600}
# Each suite's output is kept until it ends, so two never mix.
one() {
  # Never a name that starts with a dot, like .claude's, which ls and * skip.
  local name=suite-${1//\//_} start end=passed
  takes_place "$1" # Before its time starts.
  trap '[ -z "$place" ] || rm -f "$place"' EXIT # Each suite has a shell of its own here, and this one is over with it, also when it's stopped.
  start=$SECONDS
  # A suite also selected in its own right always gets its full run.
  if [ -n "$linked_only" ] && grep -Fxq -- "$1" <<<"$linked_only"; then set -- "$1" --commands; fi
  limited "$SUITE_LIMIT" "$out/$name.hung" bash "$@" >"$out/$name.log" 2>&1 || { end=failed; : >"$out/$name.failed"; }
  : >"$out/$name.ran"
  {
    # What a passing suite wrote costs a session tokens and tells it nothing. GitHub folds it away, so there it stays. What it skipped still shows.
    echo "::group::$1 $end in $((SECONDS - start))s"; if [ "$end" = passed ] && [ -z "$CI" ]; then grep -i '^skip ' "$out/$name.log"; else cat "$out/$name.log"; fi; echo "::endgroup::"
    if [ -e "$out/$name.hung" ]; then echo "::error::$1 hung: stopped after ${SUITE_LIMIT}s"
    else [ "$end" = passed ] || echo "::error::$1 failed: $(grep -m 1 '^FAIL' "$out/$name.log" || tail -n 1 "$out/$name.log")"; fi
  } >"$out/$name.said"
  cat "$out/$name.said"
}
export -f one limited waited still too_many ends_all takes_place
export room_script

counted_from() { git rev-parse -q --verify "${BEFORE:-$(git merge-base origin/main HEAD)}^{commit}"; }

changed=
export linked_only=
node_run=
shell_tests='*.test.sh'
if [ "$1" = hooks ]; then
  shell_tests='.claude/hooks/*.test.sh'
  tests=$(git ls-files '.claude/hooks/*.test.mjs') || exit 1
  [ -n "$tests" ] || { echo "::error::no Node hook tests"; exit 1; }
  git ls-files --error-unmatch "$shell_tests" >/dev/null 2>&1 || { echo "::error::no shell hook tests"; exit 1; }
  nodes "$out/node.tap" --test-reporter="$([ -n "$CI" ] && echo spec || echo dot)" --test-reporter-destination=stdout $tests >"$out/node.log" 2>&1 &
  node_run=$!
elif [ "$1" = touched ]; then
  helpers=('*/test/*.mjs' '*.fixture.mjs' '*.fixture.sh' ':!*.test.*' ':!.claude/hooks')
  base=$(counted_from) || { echo "::error::nothing to count what changed from"; exit 1; }
  # Not the hooks', which all run on Windows as it is.
  touched=$({ git diff --name-only --no-renames --diff-filter=d "$base" -- '*.test.sh' '*.test.mjs' ':!.claude/hooks'
    git ls-files -o --exclude-standard -- '*.test.sh' '*.test.mjs' ':!.claude/hooks'; })
  # Prints `<steps> <seconds> <file>` for each on stdin that takes at most 150 seconds, the quickest first.
  quick() { SECONDS_IN=$out/seconds awk '
    BEGIN { while ((getline each < ENVIRON["SECONDS_IN"]) > 0) { split(each, its, " "); takes[its[2]] = its[1] } }
    { file = $NF; s = file in takes ? takes[file] : 2 }
    NF && s <= 150 { print (NF > 1 ? $1 : 0), s, file }' | sort -k1,1n -k2,2n -k3; }
  all_touched=$touched
  # A helper is what only tests use. github-tests.mjs names the same files. Of the tests that use it most directly, the three quickest.
  while IFS= read -r helper; do
    [ -n "$helper" ] || continue
    touched=$({ echo "$touched"
      { node "$here/covering.mjs" --steps <<<"$helper"; git grep -lwF -e "${helper##*/}" -- '*.test.sh' | sed 's/^/1 /'; } |
        quick | head -n 3 | awk '{ print $3 }'; } | grep . | sort -u)
  done < <(git diff --name-only --no-renames --diff-filter=d "$base" -- "${helpers[@]}"
    git ls-files -o --exclude-standard -- "${helpers[@]}")
  # github-tests.mjs waits four minutes for the whole run, and two suites or four Node files go at once. So the quickest go first,
  # as many as fit, and the rest is left to the full run after the push.
  touched=$(quick <<<"$touched" | awk '(sum += /\.mjs$/ ? $2 / 2 : $2) <= 240 { print $3 }')
  long=$(grep -vxF "$touched" <<<"$all_touched")
  [ -z "$long" ] || { echo "too slow for here, so left to the full run:"; echo "$long"; }
  # The Windows-only assertions are cheap on their own. Keep them even when the full suites fill the budget.
  linked=$({ git diff --name-only --no-renames "$base" -- 'bin/*'; git ls-files -o --exclude-standard -- 'bin/*'; } |
    node "$here/command-suites.mjs") || exit 1
  if [ -n "$linked" ]; then
    linked_only=$(grep -vxF "$touched" <<<"$linked")
    touched=$(printf '%s\n' "$touched" "$linked" | grep . | sort -u)
  fi
  [ -n "$touched" ] || { echo "no changed test file to run"; exit 0; }
  tests=$(grep '\.mjs$' <<<"$touched")
  [ -z "$tests" ] || { tests=$(timed <<<"$tests" | awk '{ print $3 }'); nodes "$out/node.tap" --test-concurrency=4 \
    --test-reporter=dot --test-reporter-destination=stdout $tests >"$out/node.log" 2>&1 & node_run=$!; }
elif [ "$1" = changed ]; then
  base=$(counted_from) || { echo "::error::nothing to count what changed from"; exit 1; }
  # Every file, since that takes no longer than a few.
  code=
  if [ -f .oxfmtrc.json ] && [ "${part%/*}" = 1 ]; then
    bun=$here/bun.sh
    if bash "$bun" --version >"$out/code.log" 2>&1; then
      bash "$bun" fmt --check >"$out/code.log" 2>&1 || code="not formatted: run .github/bun.sh fmt"
      bash "$bun" lint . >>"$out/code.log" 2>&1 || code="${code:+$code, and }the linter found a bug, see above"
      if [ -f herdr-app/tsconfig.json ] && [ -z "$TYPES_ELSEWHERE" ]; then # Set where linux-tests.sh does it itself.
        # 75 is a computer without Herdr that can't fetch its types either. GitHub's own check of the push has them.
        bash "$here/type-check.sh" >"$out/types.log" 2>&1
        case $? in 0) ;; 75) echo "::warning::$(tail -n 1 "$out/types.log")" | redact ;;
          *) cat "$out/types.log" >>"$out/code.log"; code="${code:+$code, and }the type check found a mistake in Herdr's pages, see above" ;; esac
      fi
    else
      code="the Bun that .bun-version names couldn't run, so nothing looked at the formatting or for bugs"
    fi
  fi
  # The push looks for an employer's name again (git/hooks/pre-push). Here it's heard of before anything is ready to go. GitHub has no list of names.
  if [ -z "$CI" ] && [ -f bin/leak-check.mjs ] && [ "${part%/*}" = 1 ]; then
    node bin/leak-check.mjs commits HEAD --not --remotes=origin >>"$out/code.log" 2>&1 || code="${code:+$code, and }the leak check found something in a commit, see above"
  fi
  changed=$(git diff --name-only "$base"; git ls-files -o --exclude-standard)
  # Beside the suites, and told after them. Eight at a time leaves the machine room for other sessions.
  tests=$(node "$here/covering.mjs" <<<"$changed") || exit 1
  # Counted from the last part, so the slowest of these isn't beside the slowest suite.
  n=${part#*/}
  [ -z "$tests" ] || tests=$(timed <<<"$tests" | part=$((n + 1 - ${part%/*}))/$n share node)
  # Unquoted, a file each, as with `node` above.
  flags=(--test-concurrency=8 --test-reporter=dot --test-reporter-destination=stdout)
  if [ -n "$CI" ] && [ "$RUNNER_OS" = Linux ]; then flags=(--ordered); fi
  [ -z "$tests" ] || nodes "$out/node.tap" "${flags[@]}" $tests >"$out/node.log" 2>&1 &
  node_run=$!
elif [ -n "$BEFORE" ] && git cat-file -e "$BEFORE^{commit}" 2>/dev/null; then
  changed=$(git diff --name-only "$BEFORE" HEAD)
fi
# A suite covers a script beside it whose name starts its own, and any script, doc, or settings file it names.
names=()
while IFS= read -r file; do
  case "$file" in *.test.*) ;; *.sh | *.mjs | *.jq | *.ps1 | *.pl) names+=(-e "${file##*/}") ;;
    # By its whole path, since Herdr has a settings.json too and its suites are slow.
    .claude/settings.json | docs/*.md) names+=(-e "$file") ;;
    # A skill's own, as the suites beside it name them.
    */references/*.md) names+=(-e "references/${file##*/}") ;;
    */skills/*/SKILL.md) names+=(-e "skills/*/SKILL.md") ;;
    # Any other a script there takes words from, like hq's brief-words.md.
    */skills/*.md) names+=(-e "${file##*/}") ;; esac
done <<<"$changed"
named=
[ "${#names[@]}" = 0 ] || named=$(git grep -lwF "${names[@]}" -- '*.test.sh')
if [ -n "$changed" ]; then
  linked=$(node "$here/command-suites.mjs" <<<"$changed") || exit 1
  named="$named"$'\n'"$linked"
fi
# As share reads them, in the order they run.
ordered=$(git ls-files -co --exclude-standard "$shell_tests" | tr '\n' '\0' | xargs -0 wc -l |
  CHANGED=$changed NAMED=$named SECONDS_IN=$out/seconds awk '
    BEGIN {
      while ((getline each < ENVIRON["SECONDS_IN"]) > 0) { split(each, its, " "); takes[its[2]] = its[1] }
      n = split(ENVIRON["CHANGED"], files, "\n")
      for (i = 1; i <= n; i++) {
        dir = files[i]; sub(/[^\/]*$/, "", dir)
        stem = substr(files[i], length(dir) + 1); sub(/\..*/, "", stem)
        if (stem != "") stems[dir stem] = 1
      }
      n = split(ENVIRON["NAMED"], files, "\n")
      for (i = 1; i <= n; i++) covers[files[i]] = 1
    }
    $2 != "total" {
      for (stem in stems) if (index($2, stem) == 1 && substr($2, length(stem) + 1) ~ /^[.-][^\/]*$/) covers[$2] = 1
      # One not on the list goes by its length.
      print ($2 in covers ? 0 : 1), ($2 in takes ? takes[$2] : $1 / 5), $2
    }' | sort -k1,1n -k2,2nr -k3)
mine=$(share "$1" <<<"$ordered")
[ "$1" != touched ] || mine=$(grep '\.sh$' <<<"$touched")
all=$(grep -c . <<<"$mine")
tr '\n' '\0' <<<"$mine" | xargs -0 -P "$at_once" -n 1 bash -c '[ -z "$1" ] || one "$1"' _ 2>&1 | redact || exit 1

# With nothing run, nothing failed either.
ran=$(ls "$out" | grep -c '\.ran$')
set -- "$out"/*.failed
[ "$ran" = "$all" ] || echo "::error::only $ran of $all suites ran"
good=
[ "$ran" = "$all" ] && [ ! -e "$1" ] && good=1
if [ -n "$node_run" ]; then
  wait "$node_run" || good=
  [ ! -s "$out/node.log" ] || redact <"$out/node.log" || good=
  # The dots say only "test failed" of a file that died, so its exit code, its signal and the last it wrote come from here.
  [ ! -s "$out/node.tap" ] || awk '
    /^not ok / { its = $0; sub(/^not ok [0-9]* - /, "", its) }
    /^# / && !/^# (Subtest: |tests |suites |pass |fail |cancelled |skipped |todo |duration_ms )/ && !/^# *[0-9]+: / { last[++n] = $0 }
    /^  exitCode: / { code = $2 }
    /^  signal: / {
      print its " died with exit code " code ", signal " $2 ". The last it wrote:"
      for (i = n > 12 ? n - 11 : 1; i <= n; i++) print "  " last[i]
    }' "$out/node.tap" | redact || good=
  if [ -n "$code" ]; then
    good=
    redact <"$out/code.log"
    echo "::error::$code"
  fi
  kind='cover what changed'
  [ "$set_of" != touched ] || kind='this push changes ran'
  echo "$all shell suites and $(grep -c . <<<"$tests") Node test files $kind, and $([ -n "$good" ] && echo all passed || echo "some failed, see above")."
  [ -z "$good" ] || [ -n "$CI" ] || ! command -v slow-steps >/dev/null || slow-steps note tests "$SECONDS"
elif [ "$all" = 0 ]; then
  good=
fi
[ -n "$good" ]
