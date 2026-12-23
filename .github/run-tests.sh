#!/usr/bin/env bash
# Runs the tests, from the repo's root. It must stay portable to Git Bash on
# Windows and bash 3.2 on macOS.
#   run-tests.sh node [i/n]    the Node tests, or one part of them
#   run-tests.sh shell [i/n]   the shell suites, or one part of them
#   run-tests.sh changed       the shell suites that cover what differs from origin/main
# The suites run four at a time. The ones covering a changed file go first, then the
# slow ones, then the longest. Split into parts, the first part holds only the covering
# ones, since GitHub shows what failed in a job once that job ends. CI gives the commit
# before the push as $BEFORE. Every part works out the same order, so none is left out:
# it reads only what the checkout holds, and fetches nothing.
part=${2:-1/1}
[[ $part =~ ^[1-9][0-9]*/[1-9][0-9]*$ ]] && [ "${part%/*}" -le "${part#*/}" ] || set -- usage
case "$1" in
  node | shell | changed) ;;
  *) echo "usage: run-tests.sh node [i/n] | shell [i/n] | changed" >&2; exit 64 ;;
esac
# Suites that take far longer than their length says. A stale name costs only order.
slow='/(finished-workers|hq-wait|hooks|try|photos|restart)[^/]*$|^bin/push-watch'

out=$(mktemp -d) || exit 1
trap 'rm -rf "${out:?}"' EXIT
export out
if [ "$1" = node ]; then
  node --test --test-shard="$part" --test-reporter=spec --test-reporter-destination=stdout \
    --test-reporter=tap --test-reporter-destination="$out/tap" $(git ls-files '*.test.mjs')
  code=$?
  # Named as errors, since those are what push-watch can read while the other jobs still run.
  [ "$code" = 0 ] || sed -n 's/^ *not ok [0-9]* - /::error::a Node test failed: /p' "$out/tap" | head -n 8
  exit "$code"
fi
# Each suite's output is kept until it ends, so two never mix.
one() {
  # Never a name that starts with a dot, like .claude's, which ls and * skip.
  local name=suite-${1//\//_} start=$SECONDS end=passed
  bash "$1" >"$out/$name.log" 2>&1 </dev/null || { end=failed; : >"$out/$name.failed"; }
  : >"$out/$name.ran"
  {
    echo "::group::$1 $end in $((SECONDS - start))s"; cat "$out/$name.log"; echo "::endgroup::"
    [ "$end" = passed ] || echo "::error::$1 failed: $(grep -m 1 '^FAIL' "$out/$name.log" || tail -n 1 "$out/$name.log")"
  } >"$out/$name.said"
  cat "$out/$name.said"
}
export -f one

changed=
if [ "$1" = changed ]; then
  base=$(git merge-base origin/main HEAD) || exit 1
  changed=$(git diff --name-only "$base"; git ls-files -o --exclude-standard)
elif [ -n "$BEFORE" ] && git cat-file -e "$BEFORE^{commit}" 2>/dev/null; then
  changed=$(git diff --name-only "$BEFORE" HEAD)
fi
# A suite covers a script beside it whose name starts its own, and any script it names.
names=()
while IFS= read -r file; do
  case "$file" in *.test.*) ;; *.sh | *.mjs | *.jq | *.ps1 | *.pl) names+=(-e "${file##*/}") ;; esac
done <<<"$changed"
named=
[ "${#names[@]}" = 0 ] || named=$(git grep -lwF "${names[@]}" -- '*.test.sh')
# `<0 when it covers a change, else 1> <suite>`, in the order they run.
ordered=$(git ls-files -co --exclude-standard '*.test.sh' | tr '\n' '\0' | xargs -0 wc -l |
  CHANGED=$changed NAMED=$named SLOW=$slow awk '
    BEGIN {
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
      print ($2 in covers ? 0 : 1), ($2 ~ ENVIRON["SLOW"] ? 0 : 1), $1, $2
    }' | sort -k1,1n -k2,2n -k3,3nr -k4 | awk '{ print $1, $4 }')
# The first part takes four, as many as run at once, so it ends as soon as it can.
mine=$(awk -v only="$1" -v part="${part%/*}" -v parts="${part#*/}" '
  { covering += $1 == 0 }
  { suite[NR] = $2; risky[NR] = $1 == 0 }
  END {
    first = covering && parts > 1
    for (i = 1; i <= NR; i++) {
      if (only == "changed" && !risky[i]) continue
      if (first && risky[i] && i <= 4) at = 1
      else at = first ? 2 + turn++ % (parts - 1) : 1 + turn++ % parts
      if (at == part) print suite[i]
    }
  }' <<<"$ordered")
all=$(grep -c . <<<"$mine")
[ "$all" -gt 0 ] || [ "$1" != changed ] || { echo "No shell suite covers what changed."; exit 0; }
tr '\n' '\0' <<<"$mine" | xargs -0 -P 4 -n 1 bash -c 'one "$1"' _

# With nothing run, nothing failed either.
ran=$(ls "$out" | grep -c '\.ran$')
set -- "$out"/*.failed
[ "$ran" = "$all" ] || echo "::error::only $ran of $all suites ran"
[ "$ran" = "$all" ] && [ "$all" -gt 0 ] && [ ! -e "$1" ]
