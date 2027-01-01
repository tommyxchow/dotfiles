#!/usr/bin/env bash
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
set -eu
here=$(cd "$(dirname "$0")" && pwd)
file=$(mktemp)
trap 'rm -f "$file"' EXIT
hook=$(jq -r '.hooks.SessionStart[].hooks[] | .command | select(contains("no_nomatch"))' "$here/../settings.json" | tr -d '\r')
run() {
  echo 'export BEFORE=kept' >"$file"
  (export CLAUDE_ENV_FILE="$file" SHELL="$2" CLAUDE_CODE_USE_POWERSHELL_TOOL="$3"
   unset CLAUDE_CODE_SHELL
   platform=$1
   uname() { echo "$platform"; }
   eval "$hook")
  bash -eu -c '. "$1"; test "$BEFORE" = kept' sh "$file"
}
run Darwin /bin/zsh 0
grep -q 'setopt no_nomatch' "$file" || { echo "No Mac zsh option"; exit 1; }
if command -v zsh >/dev/null; then
  zsh -fc '. "$1"; print -r -- /no-such-folder/*.txt' sh "$file" | grep -Fx '/no-such-folder/*.txt'
fi
for args in "Darwin /bin/bash 0" "Darwin /bin/zsh 1" "Linux /bin/zsh 0" "MINGW64 /bin/zsh 0"; do
  run $args
  [ "$(cat "$file")" = 'export BEFORE=kept' ]
done
echo "OK  only Mac zsh with PowerShell off"
