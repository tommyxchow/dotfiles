#!/usr/bin/env bash
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
check() {
  local out
  out=$(jq -n --arg command "$2" '{tool_input:{command:$command}}' | bash "$here/watch-guard.sh" 2>&1)
  if [ "$?" != "$1" ] || { [ "$1" = 2 ] && [[ "$out" != *"--interval 60"* ]]; }; then
    echo "FAIL $2: $out"; failed=1
  fi
}
failed=0
check 2 'gh run watch 1'
check 2 'gh pr checks 3 --watch --fail-fast --interval=59'
check 2 'gh -R me/repo run watch -i7'
check 2 'gh run watch 2 -i 60 && gh pr checks 8 --watch'
check 0 'gh pr checks 3 --watch --interval 60'
check 0 'gh run watch 1 -i 70'
check 0 'gh run watch --help'
check 0 'gh run watch 1 --interval "$seconds"'
check 0 'echo "gh run watch"'
check 0 'gh pr checks 2'
echo "watch-guard failures: $failed"
exit "$failed"
