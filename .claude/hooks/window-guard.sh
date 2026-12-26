#!/usr/bin/env bash
# A Claude Code PreToolUse hook for Bash and PowerShell. It blocks an hq worker's
# `herdr-app do` that would act on the person's own window, since a test meant for
# a private window moves their tabs and panels while they work when its
# HERDR_APP_HOME is missing. window-guard.jq says what counts and what a worker
# may still run there. HQ itself and the user's own sessions pass.
#
# Exit 2 blocks the command and shows stderr to the agent; exit 0 lets it run, as
# every doubt does. It must stay portable to Git Bash on Windows and bash 3.2 on
# macOS.

input=$(cat)
case "$input" in *herdr-app*' do '*) ;; *) exit 0 ;; esac
[ -n "$HC_TERMINAL_ID" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 0
here="${BASH_SOURCE[0]%/*}"
found=$(jq -r -L "$here" -f "$here/window-guard.jq" <<<"$input" 2>/dev/null | tr -d '\r')
[ -n "$found" ] || exit 0
. "$here/under-hq.sh" 2>/dev/null && under_hq || exit 0
echo "Blocked, and nothing ran: \`herdr-app do $found\` would act on the user's own window. Set HERDR_APP_HOME to your private window's home first, like \`export HERDR_APP_HOME=<folder>/home\` after \`try.sh up <folder>\`. In the real window a worker only runs tc-docs.wait, read, open, mark-read, mark-done, and reply." >&2
exit 2
