#!/usr/bin/env bash
# Runs the Bun that .bun-version pins, so every machine formats and lints the same way, with any of its commands:
#   .github/bun.sh fmt     .github/bun.sh fmt --check
# Another version on PATH, or none, isn't used: pnpm fetches the pinned one then, which takes about 15s the first time.
pin=$(cat "$(dirname "$0")/../.bun-version") || exit 1
[ "$(bun --version 2>/dev/null)" != "$pin" ] || exec bun "$@"
exec pnpm dlx --allow-build=bun "bun@$pin" "$@"
