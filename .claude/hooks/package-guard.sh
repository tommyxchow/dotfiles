#!/usr/bin/env bash
# A Claude Code PreToolUse hook for the shell tools. In a Bun or a pnpm project
# it blocks a bare command of another package manager and names the right one,
# which the global Code rule asks for and agents still forget. The nearest
# lockfile above the folder the command runs in says whose a project is.
# That folder is the session's, or where the `cd`s before the command lead.
# package-guard.jq does the parsing.
# `npm view` is allowed, since it only reads the registry. Bun is never blocked,
# since that's how a pnpm project moves to it. It must stay portable to Git Bash
# on Windows and bash 3.2 on macOS.
#
# Exit 2 blocks the command and shows stderr to the agent. checked lets it run, and
# tells guards.sh this got to its end. Any other exit means a step failed, and
# guards.sh blocks on it.
# A command inside $(...), or after a `cd` to a folder the guard can't know, gets
# through, and the written rule covers it.
checked() { exit "${GUARD_CHECKED:-0}"; }

input=$(cat) && [[ $input == *'}' ]] || exit 1
case "$input" in
  *npm* | *npx* | *pnx* | *yarn*) ;;
  *) checked ;;
esac

# hq's transcripts.mjs runs this by a Windows path, with backslashes.
here="${BASH_SOURCE[0]//\\//}"
case "$here" in */*) here="${here%/*}" ;; *) here=. ;; esac
parsed=$(jq -r -L "$here" -f "$here/package-guard.jq" <<<"$input") || exit 1

# check <folder> <command>: blocks it when the nearest lockfile is Bun's or pnpm's, and the command is neither's own. One
# with another manager's lockfile beside Bun's is still that manager's, or on its way to Bun.
check() {
  local dir lock parent
  # The real path, so `cd ..` doesn't find the lockfile of the folder it left.
  dir=$(cd "$1" 2>/dev/null && { pwd -W 2>/dev/null || pwd; }) || exit 1
  while :; do
    if [ -f "$dir/pnpm-lock.yaml" ]; then
      case "$2" in pnpm | pnpx | pnx) return ;; esac
      echo "This is a pnpm project (pnpm-lock.yaml in $dir), so \`$2\` is blocked. Use pnpm in its place: pnpm install, pnpm add, pnpm run, or pnpm dlx for a one-off binary. \`npm view\` is allowed." >&2
      exit 2
    fi
    for lock in package-lock.json npm-shrinkwrap.json yarn.lock; do
      [ -f "$dir/$lock" ] && return
    done
    for lock in bun.lock bun.lockb; do
      [ -f "$dir/$lock" ] || continue
      echo "This is a Bun project ($lock in $dir), so \`$2\` is blocked. Use Bun in its place: bun install, bun add, bun run for a script or a tool the project has, or bunx for a one-off binary. \`npm view\` is allowed." >&2
      exit 2
    done
    parent="${dir%/*}"
    [ "$parent" != "$dir" ] || return
    dir="$parent"
  done
}

end=
while IFS=$'\037' read -r name dir; do
  [ "${name%$'\r'}" != end ] || { end=1; continue; }
  dir="${dir%$'\r'}"
  case "$dir" in '~' | '~/'*) dir="$HOME${dir#'~'}" ;; esac
  [ ! -d "$dir" ] || check "$dir" "$name"
done <<<"$parsed"
[ -n "$end" ] || exit 1
checked
