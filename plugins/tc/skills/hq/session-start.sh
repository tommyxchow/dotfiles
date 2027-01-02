#!/usr/bin/env bash
# Claude Code SessionStart hook for hq, run twice by settings.json. In HQ's
# terminal (tc.agent=hq), `session-start.sh notice` prints only the line to
# Read the skill's core, from its own fast entry, so a slow --apply in the
# other run can't time out and drop it. The plain run prints a warning when
# the session name isn't hq, another live session is named hq too, or the
# session isn't the one HQ recorded, what
# `finished-workers.sh --apply` ended, a warning about a second background
# wait, what reminders.sh prints about workers with no wait and unread
# closes, and a warning about the board's length. Quiet in every other
# session, and it always exits 0. Portable to Git Bash and bash 3.2 on macOS.
here="$(cd "$(dirname "$0")" && pwd)"
input=$(cat)

[ -n "$HC_TERMINAL_ID" ] || exit 0
# The common hook input identifies a subagent by agent_id. A top-level --agent also has agent_type.
jq -e '(.agent_id // "") == ""' <<<"$input" >/dev/null 2>&1 || exit 0
# One labeled hq in a private test window (herdr-app/try.sh) isn't the real HQ.
case "${HC_SESSION:-}" in try-*) exit 0 ;; esac
me=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null) || exit 0
[ "$(printf '%s' "$me" | jq -r '.labels["tc.agent"] // empty' 2>/dev/null | tr -d '\r')" = hq ] || exit 0

source=$(printf '%s' "$input" | jq -r '.source // empty' 2>/dev/null | tr -d '\r')
session=$(printf '%s' "$input" | jq -r '.session_id // empty' 2>/dev/null | tr -d '\r')
state="$HOME/.local/state/hq"

if [ "$1" = notice ]; then
  core="$here/SKILL.md"
  # The Read tool on Windows takes C:/..., not Git Bash's /c/... form.
  command -v cygpath >/dev/null 2>&1 && core=$(cygpath -m "$core")
  # Invoking a skill that is already loaded only adds an "already loaded"
  # note, and a compaction keeps just the first 5K tokens of it, so after
  # either one HQ has to Read the file itself.
  case "$source" in
    compact | resume)
      echo "This is HQ after a $source. Use the Read tool on $core now, before you act on a worker, then Read the references it names for the moment you are in." ;;
    *)
      echo "This terminal is HQ. The hq skill's core is $core." ;;
  esac
  exit 0
fi

# Workers' cross-session messages go to the session named hq.
if [ -n "$session" ]; then
  live=$(claude agents --json 2>/dev/null | tr -d '\r')
  name=$(printf '%s' "$live" | jq -r --arg s "$session" '.[] | select(.sessionId == $s) | .name // empty' 2>/dev/null | tr -d '\r')
  printf '%s' "$live" | jq -r --arg s "$session" --arg p "$(printf '%s' "$me" | jq -r '.foreground.pid // empty' | tr -d '\r')" '.[] | select(.name == "hq" and .sessionId != $s and (.pid | tostring) != $p)
    | "Another live session is named hq too (process \(.pid)), so a message to hq can reach either one. Tell the user in your first sentence, and see step 1 of pickup.md."' 2>/dev/null
  if [ -n "$name" ] && [ "$name" != hq ]; then
    echo "Your session name is $name, not hq, so workers' messages to hq don't reach you. Ask the user to type /rename hq."
  fi
fi

# HQ's own conversation is recorded with its terminal when it starts fresh,
# after /clear, on first use, or in a terminal other than the recorded one.
# A new HQ gets its label from /hq after its startup run, so its first run
# here is a compaction or resume in a new terminal. A resume in the recorded
# terminal keeps the id it resumed, so a terminal labeled hq that resumed some
# other conversation ends no workers.
recorded="" recorded_terminal=""
[ -f "$state/session-id" ] && recorded=$(tr -d '\r\n' <"$state/session-id")
[ -f "$state/session-terminal" ] && recorded_terminal=$(tr -d '\r\n' <"$state/session-terminal")
record() {
  # The last few HQ sessions, the newest last, whose chats last-chat.mjs reads for the next one.
  mkdir -p "$state" && { cat "$state/session-ids" 2>/dev/null; printf '%s\n' "$recorded" "$session"; } | tr -d '\r' |
    awk 'NF { at[$0] = NR } END { for (id in at) print at[id], id }' | sort -n | tail -n 5 | cut -d' ' -f2 >"$state/session-ids.$$" &&
    mv -f "$state/session-ids.$$" "$state/session-ids"
  printf '%s\n' "$session" >"$state/session-id" &&
    printf '%s\n' "$HC_TERMINAL_ID" >"$state/session-terminal"
}
stranger=""
if [ -n "$session" ]; then
  case "$source" in
    startup | clear | fork) record ;;
    *)
      if [ -z "$recorded" ] || [ "$recorded_terminal" != "$HC_TERMINAL_ID" ]; then
        record
      elif [ "$recorded" != "$session" ]; then
        stranger=1
      fi ;;
  esac
fi

if [ -n "$stranger" ]; then
  echo "This terminal is labeled hq, but this session ($session) isn't the one HQ recorded ($recorded), so it may have resumed another conversation, and finished-workers.sh --apply didn't run. If this conversation is HQ's, record it with: printf '%s\n' $session >\"$state/session-id\""
else
  ended=$(bash "$here/finished-workers.sh" --apply 2>&1)
  case "$ended" in
    "" | "No done or idle workers.") ;;
    *) printf 'finished-workers.sh --apply ran. Update the board for each worker it ended or paused, read and relay each close it calls unread, and handle the rest as finishing.md says:\n%s\n' "$ended" ;;
  esac
fi

root=$(printf '%s' "$me" | jq -r '.foreground.pid // empty' 2>/dev/null | tr -d '\r')
waits=""
[ -n "$root" ] && waits=$(bash "$here/hq-waits.sh" "$root" 2>/dev/null)
if [ -n "$waits" ] && [ "$waits" -gt 1 ]; then
  echo "$waits background hc wait --children are running for HQ. Stop all but one, since each would wake you for the same news."
fi
bash "$here/reminders.sh" "$root" "$waits"

# Autopilot outlives a compaction and the HQ that turned it on.
if [ -s "$state/autopilot" ]; then
  since=$(tr -dc '0-9' <"$state/autopilot")
  echo "Autopilot has been on since $(date -d "@$since" '+%I:%M%p' 2>/dev/null || date -r "$since" '+%I:%M%p'). Read autopilot.md."
fi

board="$state/board.md"
if [ -f "$board" ]; then
  lines=$(wc -l <"$board" | tr -d ' \r')
  if [ "$lines" -gt 100 ]; then
    echo "The board is $lines lines, over 100. Trim it as board.md says: state only, with no history and no rule an instruction file already holds."
  fi
fi
exit 0
