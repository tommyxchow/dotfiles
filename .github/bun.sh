#!/usr/bin/env bash
# Runs the Bun that .bun-version pins, so every machine formats and lints the same way, with any of its commands:
#   .github/bun.sh fmt     .github/bun.sh fmt --check
# When PATH has another version, that one fetches the pinned one, which takes a few seconds the first time.
pin=$(cat "$(dirname "$0")/../.bun-version") || exit 1
have=$(bun --version 2>/dev/null) || {
  echo "bun.sh: Bun isn't installed, and it's what formats and checks this repo. machine-tools.sh has the line that installs it" >&2
  exit 1
}
[ "$have" != "$pin" ] || exec bun "$@"
exec bunx "bun@$pin" "$@"
