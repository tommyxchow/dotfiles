#!/usr/bin/env bash
# What CI runs, from the repo's root: `run-tests.sh node` or `run-tests.sh shell`.
# The shell suites run four at a time, the longest first, since most of their
# time goes to waiting and to starting programs. It must stay portable to Git
# Bash on Windows and bash 3.2 on macOS.
case "$1" in
  node) exec node --test $(git ls-files '*.test.mjs') ;;
  shell) ;;
  *) echo "usage: run-tests.sh node | shell" >&2; exit 64 ;;
esac

out=$(mktemp -d) || exit 1
trap 'rm -rf "${out:?}"' EXIT
export out
# Each suite's output is kept until it ends, so two never mix.
one() {
  # Never a name that starts with a dot, like .claude's, which ls and * skip.
  local name=suite-${1//\//_} start=$SECONDS end=passed
  bash "$1" >"$out/$name.log" 2>&1 </dev/null || { end=failed; echo "$1" >"$out/$name.failed"; }
  : >"$out/$name.ran"
  { echo "::group::$1 $end in $((SECONDS - start))s"; cat "$out/$name.log"; echo "::endgroup::"; } >"$out/$name.said"
  cat "$out/$name.said"
}
export -f one
all=$(git ls-files '*.test.sh' | wc -l | tr -d ' ')
git ls-files '*.test.sh' | tr '\n' '\0' | xargs -0 wc -l | sort -rn | awk '$2 != "total" { print $2 }' |
  xargs -P 4 -n 1 bash -c 'one "$1"' _

# With nothing run, nothing failed either.
ran=$(ls "$out" | grep -c '\.ran$')
set -- "$out"/*.failed
[ "$ran" = "$all" ] && [ "$all" -gt 0 ] && [ ! -e "$1" ] && exit 0
[ "$ran" = "$all" ] || echo "::error::only $ran of $all suites ran"
[ ! -e "$1" ] || for failed; do echo "::error::$(cat "$failed") failed"; done
exit 1
