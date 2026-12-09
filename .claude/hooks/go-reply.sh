#!/usr/bin/env bash
# A Claude Code UserPromptSubmit hook. When the user's whole message is `g` or
# `go`, it adds one context line saying what that reply means under
# ~/.claude/references/next-block.md, since a long, compacted session can lose
# the definition and ask. Plain stdout on exit 0 is added as context.
#
# It runs on every message, so it never blocks: every path exits 0, and every
# doubt, like odd input or no jq, adds nothing. It must stay portable to Git
# Bash on Windows and bash 3.2 on macOS.

# cat, not $(</dev/stdin): when Claude Code, a Windows program, pipes the
# input, Git Bash has no /dev/stdin and the hook would read nothing.
input=$(cat)

# A bash match on the raw JSON lets through only a prompt shaped like a bare
# go, with JSON-escaped whitespace around it, so every other message starts no
# other process. jq then decides from the parsed prompt.
pad='([[:space:]]|\\[nrt])*'
bare_go="\"prompt\"[[:space:]]*:[[:space:]]*\"$pad[gG][oO]?\\.?$pad\""
[[ $input =~ $bare_go ]] || exit 0
command -v jq >/dev/null 2>&1 || exit 0

case "${BASH_SOURCE[0]}" in
  */*) dir="${BASH_SOURCE[0]%/*}" ;;
  *) dir=. ;;
esac
[ -f "$dir/go-reply.jq" ] || exit 0
match=$(jq -r -f "$dir/go-reply.jq" <<<"$input" 2>/dev/null)
match=${match%$'\r'}
[ "$match" = go ] || exit 0

echo 'The user replied with a bare `g` or `go`. Under ~/.claude/references/next-block.md, `go` or `g` takes every `a`: it takes the recommended option of every open choice in your latest Next block, so restate each pick in a few words as you act on it. With no open choice, it is a plain go-ahead for what you just proposed, never a new approval for anything on the ask list that you have not asked about.'
exit 0
