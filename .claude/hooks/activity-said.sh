#!/usr/bin/env bash
# Claude Code prompt hook: when a message I type answers a question that is open
# in a doc or on HQ's board, like "20c 21a", writes the answer into the activity
# log, so the sidebar's Inbox stops asking and HQ hears it. settings.json runs it
# on UserPromptSubmit with "async", so no message waits for it. A message with no
# digit answers nothing by number, so it ends here, before Node starts. What
# counts as an answer is in herdr-app/shared/chat-answers.js.
[ -n "$HC_TERMINAL_ID" ] || exit 0
[ "$CLAUDE_CODE_ENTRYPOINT" = sdk-cli ] && exit 0 # A `claude -p` that a session runs, where no one types.
input=$(cat)
prompt="${input#*\"prompt\":}"
case "$prompt" in *[0-9]*) ;; *) exit 0 ;; esac
activity="$HOME/.local/bin/activity"
[ -f "$activity" ] && command -v node >/dev/null || exit 0
printf '%s' "$input" | node "$activity" said
