#!/usr/bin/env bash
# A Claude Code PreToolUse hook for the Bash tool. It blocks a test, lint, or type
# check piped into tail, grep, or the like when the next step acts on its exit
# code, as in `node --test | grep fail && git commit`, since the pipe hides a
# failure and the commit goes through. The message shows the same command with
# pipefail. pipe-guard.jq says what counts.
#
# Exit 2 blocks the command and shows stderr to the agent; exit 0 lets it run, as
# every doubt does. It must stay portable to Git Bash on Windows and bash 3.2 on
# macOS.

input=$(cat)
case "$input" in *'|'*) ;; *) exit 0 ;; esac
command -v jq >/dev/null 2>&1 || exit 0
here="${BASH_SOURCE[0]%/*}"
found=$(jq -r -L "$here" -f "$here/pipe-guard.jq" <<<"$input" 2>/dev/null | tr -d '\r')
[ -n "$found" ] || exit 0
echo "Blocked, and nothing ran: a pipe hides the exit code of \`$found\`, so what comes after it goes ahead even when that check fails. Put \`set -o pipefail; \` in front of the whole command and run it again." >&2
exit 2
