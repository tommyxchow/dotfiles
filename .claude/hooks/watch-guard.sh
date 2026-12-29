#!/usr/bin/env bash
input=$(cat) || exit 1
here=$(dirname "$0")
answer=$(jq -r -L "$here" -f "$here/watch-guard.jq" <<<"$input") || exit 1
case "${answer%$'\r'}" in
  false) exit "${GUARD_CHECKED:-0}" ;;
  true) echo "Watch GitHub at most once a minute. Add --interval 60 to gh run watch or gh pr checks --watch." >&2; exit 2 ;;
  *) exit 1 ;;
esac
