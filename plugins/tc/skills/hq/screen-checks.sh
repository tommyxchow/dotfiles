#!/usr/bin/env bash
# screen-checks.sh <transcript> <close file>: for save-close.sh. When the
# session edited a file and took a screenshot of what it built this turn
# (screen-checks.jq lists the kinds), it's a screen task, so its close has to
# name the critic and the two sizes ui.md's "Before a screen is done" asks
# for, 1920 by 2160 and 1920 by 1080, as run or skipped with a reason. Prints
# each one the close leaves out, one per line, and exits 4 when there are any.
# Exits 0 with nothing printed when no screenshot was taken or the transcript
# can't be read, since a false ask costs a worker a resend.
#
# This turn runs from the last prompt a person or another session sent. A
# subagent's hand-back, a background task's notice, a compaction, and this
# hook's own feedback only continue a turn, so screenshots taken before a
# critic report still count when the close comes after it.
# Portable to Git Bash on Windows and bash 3.2 on macOS.
transcript=$1
close=$2
here="$(cd "$(dirname "$0")" && pwd)"
[ -f "$transcript" ] && [ -s "$close" ] || exit 0

# Claude Code marks a person's prompt with a human origin, and stores another
# session's message, like hq's, as a meta line with a peer origin; other meta
# lines, like a subagent's hand-back, carry an origin too or none.
continues_turn='"content":"(<task-notification>|Another Claude session sent a message:.{0,4}<agent-message|Stop hook feedback|This session is being continued|<local-command-stdout>)|\[Request interrupted by user'
start=$(grep -n '"type":"user"' "$transcript" | grep -v '"tool_use_id"' |
  awk '/"origin":\{"kind":"human"/ || /<cross-session-message/ { print; next } /"origin":/ || /"isMeta":true/ { next } { print }' |
  grep -vE "$continues_turn" | tail -n 1 | cut -d: -f1)

# Only this turn's tool calls reach jq, which keeps a long transcript fast.
shot=$(tail -n "+${start:-1}" "$transcript" | grep '"type":"tool_use"' |
  jq -Rrs --arg mode shot -f "$here/screen-checks.jq" 2>/dev/null | tr -d '\r')
[ "$shot" = shot ] || exit 0

# A check an earlier close in this session already named counts, since a
# follow-up turn, like a send-back for one size or the push, re-shoots only
# what it changed.
missing=$({
  grep '"type":"assistant"' "$transcript" | grep 'Checks' |
    jq -Rrs --arg mode earlier -f "$here/screen-checks.jq" 2>/dev/null
  printf '\n'
  cat "$close"
} | jq -Rrs --arg mode close -f "$here/screen-checks.jq" 2>/dev/null | tr -d '\r')
[ -n "$missing" ] || exit 0
printf '%s\n' "$missing"
exit 4
