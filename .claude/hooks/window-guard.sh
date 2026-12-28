#!/usr/bin/env bash
# A Claude Code PreToolUse hook for Bash and PowerShell. It blocks an hq worker's
# `herdr-app do` that would act on the person's own window, since a test meant for
# a private window moves their tabs and panels while they work when its
# HERDR_APP_HOME is missing. window-guard.jq says what counts and what a worker
# may still run there. HQ itself and the user's own sessions pass.
#
# Exit 2 blocks the command and shows stderr to the agent. checked lets it run, and
# tells guards.sh this got to its end. Any other exit means a step failed, and
# guards.sh blocks on it. It must stay portable to Git Bash on Windows and
# bash 3.2 on macOS.
checked() { exit "${GUARD_CHECKED:-0}"; }

input=$(cat) && [[ $input == *'}' ]] || exit 1
case "$input" in *herdr-app*' do '*) ;; *) checked ;; esac
[ -n "$HC_TERMINAL_ID" ] || checked
here="${BASH_SOURCE[0]%/*}"
found=$(jq -r -L "$here" -f "$here/window-guard.jq" <<<"$input") || exit 1
found="${found//$'\r'/}"
[ "$found" != end ] || checked
[[ $found == *$'\n'end ]] || exit 1
found="${found%$'\n'end}"
. "$here/under-hq.sh" || exit 1
under_hq
case $? in 0) ;; 1) checked ;; *) exit 1 ;; esac
echo "Blocked, and nothing ran: \`herdr-app do $found\` would act on the user's own window. Set HERDR_APP_HOME to your private window's home first, like \`export HERDR_APP_HOME=<folder>/home\` after \`try.sh up <folder>\`. In the real window a worker only runs tc-docs.wait, read, open, mark-read, mark-done, and reply." >&2
exit 2
