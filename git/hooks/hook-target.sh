#!/usr/bin/env bash
# Prints where the budget hook should be linked for the repo at $1, or exits 1
# with the folder on stderr when git uses a hooks folder outside that repo's
# .git, like a machine-wide core.hooksPath that would lose its own hook.
# It resolves the hooks folder rather than the hook file, because git's
# absolute form of a path follows symlinks, so once the hook is linked the
# file would resolve to its source in git/hooks. install.sh runs this; its
# test is pre-commit.test.sh.
repo="$1"
hooks="$(git -C "$repo" rev-parse --path-format=absolute --git-path hooks)" || exit 1
common="$(git -C "$repo" rev-parse --path-format=absolute --git-common-dir)" || exit 1
case "$hooks" in
  "$common" | "$common"/*) printf '%s/pre-commit\n' "$hooks" ;;
  *) printf '%s\n' "$hooks" >&2; exit 1 ;;
esac
