#!/usr/bin/env bash
# A Claude Code PreToolUse hook for the Bash tool. It blocks a test, lint, or type
# check piped into tail, grep, or the like when the next step acts on its exit
# code, as in `node --test | grep fail && git commit`, since the pipe hides a
# failure and the commit goes through. The message shows the same command with
# pipefail. pipe-guard.jq says what counts.
#
# Exit 2 blocks the command and shows stderr to the agent. checked lets it run, and
# tells guards.sh this got to its end. Any other exit means a step failed, and
# guards.sh blocks on it. It must stay portable to Git Bash on Windows and
# bash 3.2 on macOS.
checked() { exit "${GUARD_CHECKED:-0}"; }

input=$(cat) && [[ $input == *'}' ]] || exit 1
case "$input" in *'|'*) ;; *) checked ;; esac
here="${BASH_SOURCE[0]%/*}"
found=$(jq -r -L "$here" -f "$here/pipe-guard.jq" <<<"$input") || exit 1
found="${found//$'\r'/}"
[ "$found" != end ] || checked
[[ $found == *$'\n'end ]] || exit 1
found="${found%$'\n'end}"
echo "Blocked, and nothing ran: a pipe hides the exit code of \`$found\`, so what comes after it goes ahead even when that check fails. Put \`set -o pipefail; \` in front of the whole command and run it again." >&2
exit 2
