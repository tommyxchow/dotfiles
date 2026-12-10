#!/usr/bin/env bash
# Claude Code Stop hook for hq. When HQ ends a turn, it passes on what
# reminders.sh prints: the workers working, blocked, or starting, and the
# pushed commits whose CI run only HQ's wait watches, while no background
# `hc wait --children` runs, so none finishes unnoticed, and any
# close file left unread by a worker no longer working, which is how a worker
# that finished with no wait running still reaches HQ. With every worker idle
# and no CI run pending it says nothing, since HQ then runs no wait and its
# row in Herdr goes quiet. Quiet in every other
# session. It adds at most one continuation a turn, since it stays quiet when
# stop_hook_active is set, and it always exits 0, since a Stop hook that exits
# 2 keeps Claude working. settings.json runs it; portable to Git Bash and
# bash 3.2 on macOS.
here="$(cd "$(dirname "$0")" && pwd)"
input=$(cat)

[ -n "$HC_TERMINAL_ID" ] || exit 0
me=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null) || exit 0
[ "$(printf '%s' "$me" | jq -r '.labels["tc.agent"] // empty' 2>/dev/null | tr -d '\r')" = hq ] || exit 0
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null | tr -d '\r')" = true ] && exit 0

root=$(printf '%s' "$me" | jq -r '.foreground.pid // empty' 2>/dev/null | tr -d '\r')
message=$(bash "$here/reminders.sh" "$root" | awk 'NR > 1 { printf " " } { printf "%s", $0 }')
[ -n "$message" ] || exit 0
jq -n --arg m "$message" '{systemMessage: $m, hookSpecificOutput: {hookEventName: "Stop", additionalContext: $m}}' 2>/dev/null
exit 0
