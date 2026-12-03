#!/usr/bin/env bash
# Claude Code SessionStart hook for hq. In HQ's terminal (tc.agent=hq) it
# prints, into HQ's context: the line to Read the skill's core, a warning when
# the session name isn't hq, what `finished-workers.sh --apply` ended, and
# warnings about HQ's background waits and the board's length. Quiet in every
# other session, and it always exits 0. settings.json runs it; portable to Git
# Bash and bash 3.2 on macOS.
here="$(cd "$(dirname "$0")" && pwd)"
input=$(cat)

[ -n "$HC_TERMINAL_ID" ] || exit 0
me=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null) || exit 0
[ "$(printf '%s' "$me" | jq -r '.labels["tc.agent"] // empty' 2>/dev/null | tr -d '\r')" = hq ] || exit 0

source=$(printf '%s' "$input" | jq -r '.source // empty' 2>/dev/null | tr -d '\r')
session=$(printf '%s' "$input" | jq -r '.session_id // empty' 2>/dev/null | tr -d '\r')
core="$here/SKILL.md"
# The Read tool on Windows takes C:/..., not Git Bash's /c/... form.
command -v cygpath >/dev/null 2>&1 && core=$(cygpath -m "$core")

# Invoking a skill that is already loaded only adds an "already loaded" note,
# and a compaction keeps just the first 5K tokens of it, so after either one
# HQ has to Read the file itself.
case "$source" in
  compact | resume)
    echo "This is HQ after a $source. Use the Read tool on $core now, before you act on a worker, then Read the references it names for the moment you are in." ;;
  *)
    echo "This terminal is HQ. The hq skill's core is $core." ;;
esac

# Workers' cross-session messages go to the session named hq.
if [ -n "$session" ]; then
  name=$(claude agents --json 2>/dev/null |
    jq -r --arg s "$session" '.[] | select(.sessionId == $s) | .name // empty' 2>/dev/null | tr -d '\r')
  if [ -n "$name" ] && [ "$name" != hq ]; then
    echo "Your session name is $name, not hq, so workers' messages to hq don't reach you. Ask the user to type /rename hq."
  fi
fi

ended=$(bash "$here/finished-workers.sh" --apply 2>&1)
case "$ended" in
  "" | "No done or idle workers.") ;;
  *) printf 'finished-workers.sh --apply ran. Update the board for each worker it ended, read and relay each close it calls unread, and handle the rest as finishing.md says:\n%s\n' "$ended" ;;
esac

live=$(hc ls --json 2>/dev/null |
  jq --arg me "$HC_TERMINAL_ID" '[.terminals[] | select(.parent == $me and .status != null)] | length' 2>/dev/null |
  tr -d '\r')
root=$(printf '%s' "$me" | jq -r '.foreground.pid // empty' 2>/dev/null | tr -d '\r')
waits=""
[ -n "$root" ] && waits=$(bash "$here/hq-waits.sh" "$root" 2>/dev/null)
if [ -n "$waits" ] && [ "$waits" -gt 1 ]; then
  echo "$waits background hc wait --children are running for HQ. Stop all but one, since each would wake you for the same news."
elif [ "$waits" = 0 ] && [ "${live:-0}" -gt 0 ] 2>/dev/null; then
  echo "No background hc wait --children is running for HQ, so $live agent(s) could finish unnoticed. Start one with the Bash tool's run_in_background: hc wait --children any --timeout 7200"
fi

board="$HOME/.local/state/hq/board.md"
if [ -f "$board" ]; then
  lines=$(wc -l <"$board" | tr -d ' \r')
  if [ "$lines" -gt 100 ]; then
    echo "The board is $lines lines, over 100. Trim it as board.md says: state only, no rule an instruction file already holds, and history only under Incidents."
  fi
fi
exit 0
