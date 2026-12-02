#!/usr/bin/env bash
# A Claude Code PreToolUse hook for the shell tools. In a pnpm project it
# blocks a bare npm, npx, or yarn command and says to use pnpm, which the
# global Code rule asks for and agents still forget. A project is pnpm's when
# the nearest lockfile above the folder the command runs in is pnpm-lock.yaml.
# That folder is the session's, or the one a leading `cd <path> &&` names.
# `npm view` is allowed, since it only reads the registry. It must stay
# portable to Git Bash on Windows and bash 3.2 on macOS.
#
# Exit 2 blocks the command and shows stderr to the agent; exit 0 lets it run.
# Every doubt exits 0, because a guard that fails closed would stop all shell
# work on a machine without jq. So a wrapped form like `bash -c "npm ci"` or
# `sudo npm ci` gets through, and the written rule still covers it.

input=$(cat)
case "$input" in
  *npm* | *npx* | *yarn*) ;;
  *) exit 0 ;;
esac
command -v jq >/dev/null 2>&1 || exit 0

# Text that isn't a command is dropped before matching: a line continued with
# a backslash is joined, then heredoc bodies and quoted strings go, so a commit
# message or a file being written can mention npm. A command word is one at the
# start, or after a separator or a keyword like `then`, with any VAR=value
# assignments before it, and it ends at a space, so npm-check-updates and
# npm_config_x=1 don't count.
command_word='
  (.tool_input.command // "")
  | gsub("\\\\\r?\n"; " ")
  | gsub("<<-?\\s*[\"" + $single + "]?(?<tag>[A-Za-z_][A-Za-z0-9_]*)[\"" + $single + "]?[^\n]*\n(?:[^\n]*\n)*?[ \t]*\\k<tag>(?=[\\s)]|$)"; "")
  | gsub($single + "[^" + $single + "]*" + $single; "") | gsub("\"[^\"]*\""; "")
  | [match("(?:^|[;&|(\n{!`]|\\b(?:then|do|else)\\s)\\s*(?:[A-Za-z_][A-Za-z0-9_]*=\\S*\\s+)*(npm|npx|yarn)(?=[\\s;&|)]|$)(?:\\s+(\\S+))?"; "g")
     | [.captures[].string]
     | select((.[0] == "npm" and .[1] == "view") | not)
     | .[0]]
  | first // empty'
# The single quote comes in as an argument, since the filter is itself
# single-quoted.
verdict=$(printf '%s' "$input" | jq -r --arg single "'" "$command_word" 2>/dev/null | tr -d '\r')
[ -n "$verdict" ] || exit 0

dir=$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null | tr -d '\r' | tr '\\' '/')
[ -n "$dir" ] || exit 0

leading_cd='
  (.tool_input.command // "")
  | capture("^\\s*cd\\s+(?:\"(?<quoted>[^\"]+)\"|(?<bare>[^\\s;&|\"]+))\\s*(?:&&|;)")
  | .quoted // .bare'
target=$(printf '%s' "$input" | jq -r "$leading_cd" 2>/dev/null | tr -d '\r' | tr '\\' '/')
case "$target" in
  '') ;;
  '~'*) target="$HOME${target#'~'}" ;;
  /* | [A-Za-z]:*) ;;
  *) target="$dir/$target" ;;
esac
if [ -n "$target" ] && [ -d "$target" ]; then
  dir="$target"
fi

while :; do
  if [ -f "$dir/pnpm-lock.yaml" ]; then
    echo "This is a pnpm project (pnpm-lock.yaml in $dir), so \`$verdict\` is blocked. Use pnpm in its place: pnpm install, pnpm add, pnpm run, or pnpm dlx for a one-off binary. \`npm view\` is allowed." >&2
    exit 2
  fi
  for lock in package-lock.json npm-shrinkwrap.json yarn.lock bun.lock bun.lockb; do
    [ -f "$dir/$lock" ] && exit 0
  done
  parent=$(dirname "$dir")
  [ "$parent" != "$dir" ] && [ "$parent" != "." ] || exit 0
  dir="$parent"
done
