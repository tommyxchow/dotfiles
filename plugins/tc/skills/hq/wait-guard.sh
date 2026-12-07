#!/usr/bin/env bash
# Claude Code Stop hook for hq. When HQ ends a turn with live agent children
# but no background `hc wait --children` running, it tells HQ to start one, so
# a worker can't finish unnoticed. The wait it asks for is hq-wait.sh, which
# holds the one `hc wait --children` and returns early for a stuck worker.
# Quiet in every other session. It adds at most one continuation a turn, since
# it stays quiet when stop_hook_active is set, and it always exits 0, since a
# Stop hook that exits 2 keeps Claude working. settings.json runs it; portable to Git Bash and bash 3.2 on macOS.
here="$(cd "$(dirname "$0")" && pwd)"
input=$(cat)

[ -n "$HC_TERMINAL_ID" ] || exit 0
me=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null) || exit 0
[ "$(printf '%s' "$me" | jq -r '.labels["tc.agent"] // empty' 2>/dev/null | tr -d '\r')" = hq ] || exit 0
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null | tr -d '\r')" = true ] && exit 0

# Agents carry a status; servers don't.
live=$(hc ls --json 2>/dev/null |
  jq --arg me "$HC_TERMINAL_ID" '[.terminals[] | select(.parent == $me and .status != null)] | length' 2>/dev/null |
  tr -d '\r')
[ "${live:-0}" -gt 0 ] 2>/dev/null || exit 0

root=$(printf '%s' "$me" | jq -r '.foreground.pid // empty' 2>/dev/null | tr -d '\r')
[ -n "$root" ] || exit 0
waits=$(bash "$here/hq-waits.sh" "$root") || exit 0
[ "$waits" = 0 ] || exit 0

message="No background hc wait --children is running for HQ, so $live agent(s) could finish unnoticed. Start one now with the Bash tool's run_in_background: bash $here/hq-wait.sh"
jq -n --arg m "$message" '{systemMessage: $m, hookSpecificOutput: {hookEventName: "Stop", additionalContext: $m}}' 2>/dev/null
exit 0
