#!/usr/bin/env bash
# Claude Code prompt hook: when a message typed to HQ sounds like a wish meant to
# last, like "in general we should" or "never", tells HQ to name the rule it
# changes. A lasting wish kept turning into one job, which felt finished, so no
# rule got it. settings.json runs it on UserPromptSubmit without "async", since
# an async hook's words reach Claude only on the next turn. So the message waits
# for it, and a message with no lasting word, or not to HQ, ends before jq starts.
#
# Only a hint: it exits 0 whatever happens, and settings.json adds `|| true`,
# since exit code 2, which a broken script gives too, would block the message.
[ -n "$HC_TERMINAL_ID" ] || exit 0
[ "$CLAUDE_CODE_ENTRYPOINT" = sdk-cli ] && exit 0 # A `claude -p` that a session runs, where no one types.
input=$(cat) # Bash's own read takes a pipe a byte at a time, 6 seconds for a very long paste.
shopt -s nocasematch
# Each choice in `wish` below has one of these.
[[ "$input" =~ general|always|usually|never|every|"all the time"|"from now"|forward|"as a rule"|"next time"|rather|prefer|"i only want"|even ]] || exit 0
# HQ's own terminal carries the label. A slow hc would use up the hook's 5 seconds, which drops what it says, so it
# gets 3. A plain Mac has no `timeout`.
limit() {
  if command -v timeout >/dev/null; then timeout 3 "$@"; else perl -e 'alarm shift; exec @ARGV' 3 "$@"; fi
}
hq=$(limit hc ls --label tc.agent=hq --json 2>/dev/null) || exit 0
[[ "$hq" =~ \"address\":[[:space:]]*\"$HC_TERMINAL_ID\" ]] || exit 0

# `wish` was tried on what I typed to HQ from December 28 to 29: it caught all
# seven wishes known to be lasting and spoke up on 11 of 142 messages.
sounds=$(jq -r '
  "(in general|generally|always|never|every ?time|all the time)" as $always
  | "(should|shouldn.?t|want|wanna|need to|must|make sure|like to|prefer|love to|please)" as $want
  # Both in one sentence and close together, since "always" alone is mostly not a wish.
  | "([^.!?]{0,40}[^a-z]| )" as $near
  | ([ "from now on", "(going|moving) forward", "as a rule", "next time[^.!?]{0,12} (should|let|please|tell)",
       "i(.?d| would) (always |usually |really |much )?rather", "i only want", "i never want",
       "i (always |usually |really |generally )?prefer", "i (always|usually|generally) (like|want)",
       $want + $near + $always, $always + $near + $want,
       "(should|shouldn.?t|supposed to)[^.!?]{0,40} even (if|when)" ] | join("|")) as $wish
  # An answer by number, like "ok 20c, and never the other" or "170: always show it", as herdr-app/shared/chat-answers.js reads one.
  | "^\\s*((ok|okay|k|yes|yeah|yep|sure|go|do|lets|let.s|with|i|i.ll|pick|choose|for|then|and|so|answers?|take|going)[\\s,:.!-]+)*\\**[A-Z]{0,2}[0-9]{1,4}([a-z]\\**([^a-z0-9]|$)|\\**\\s*(:|[-–—]\\s))" as $answer
  # What is pasted is as often someone else speaking, so only what is typed around it is read.
  | .prompt | split("<pasted_content id=")
  | [.[0], (.[1:][] | split("</pasted_content") | if length > 1 then last | sub("^[^>]*>"; "") else "" end)] | join("\n")
  | select(length <= 10000) # Far past anything typed, and slow to match.
  # Another session, the harness, and what Docs, the sidebar and Changes send.
  | select(test("<(hc |agent-message|cross-session-message|task-notification|system-reminder|command-name|local-command|bash-)|Answered in (Docs|the sidebar)|^My (review )?comments on ") | not)
  | [split("\n")[] | select(test($answer; "i") | not)] | join(" ")
  | test("(^|[^a-z])(" + $wish + ")([^a-z]|$)"; "i")' <<<"$input" 2>/dev/null) || exit 0
[[ "$sounds" = true* ]] || exit 0
echo "This message may hold a lasting wish. In this same turn, name the rule it changes, or say it's only for now."
exit 0
