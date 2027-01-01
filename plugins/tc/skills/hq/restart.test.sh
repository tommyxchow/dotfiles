#!/usr/bin/env bash
# Tests for restart.sh: when HQ may restart (hq-waits.sh), and the line it types, with the account, model and effort.
# quit.sh is its other half.
# Run: bash plugins/tc/skills/hq/restart.test.sh
# restart.fixture.sh has what the suites share.
. "$(dirname "$0")/restart.fixture.sh" || exit 1

# A restart takes a reason, so a long chat alone never gets one.
for given in "" "--why" "--why long" "opus"; do
  fresh; said=$(bash "$tmp/hq/restart.sh" $given 2>&1); code=$?
  case "$code $said" in 1*"A long chat isn't a reason"*) ;; *) fail "it takes a reason, not '$given': $code $said" ;; esac
  grep -q "^run" "$tmp/log" && fail "without a reason it starts no helper"
done
for why in asked update quiet account; do
  fresh; said=$(bash "$tmp/hq/restart.sh" --why $why 2>&1); code=$?
  [ "$code" = 0 ] || fail "$why is a reason: $code $said"
done

fresh; echo nav >"$tmp/label"; refused "isn't HQ's" "only HQ's own terminal restarts"
fresh; echo 20 >"$tmp/shell"; OPENCODE_SESSION_ID=ses_old refused "no shell runs" "with no shell under it, HQ in OpenCode stays"
fresh; echo '# HQ board' >"$state/board.md"; refused "no handoff note" "the handoff is written first"
fresh; touch -t 202601010000 "$state/board.md"; refused "no handoff note" "an old handoff doesn't count"
fresh; echo 1 >"$tmp/waits"; refused "background wait" "a wait still running stops it"
fresh; echo 1 >"$tmp/waits"; : >"$tmp/leftover"; ask
[ "$code" = 0 ] || fail "what a stopped wait leaves behind ends by itself, and is waited for: $code $said"

fresh; ask
[ "$code" = 0 ] && grep -q -- '--no-parent .*--name hq-restart .*restart.sh --now [0-9-]* t1 20 3 claude claude --name hq --model fable --effort high /hq$' "$tmp/log" ||
  fail "the helper gets the line to type, with the model HQ was started on, and high effort: $code $said $(cat "$tmp/log")"

[ -f "$state/restarting" ] || fail "the stop hook is told a restart is on its way"
# message <the line in HQ's conversation, where NOW is after the note> <0 or 1, whether it restarts> <what the case shows>
mkdir -p "$HOME/.claude/projects/app"
message() {
  fresh; printf '%b\n' "${1//NOW/2099-01-01T00:00:00.000Z}" >"$HOME/.claude/projects/app/talk-1.jsonl"
  CLAUDE_CODE_SESSION_ID=talk-1 ask
  [ "$code" = "$2" ] || fail "$3: $code $said"
}
message '{"type":"user","timestamp":"NOW","message":{"content":"ok push it"}}' 1 "a message after the note has to be in it first"
message '{"type":"user","timestamp":"NOW","message":{"content":[{"type":"text","text":"ok"}]}}' 1 "also one with parts"
message '{"type":"queue-operation","operation":"enqueue","timestamp":"NOW","content":"ok push it"}' 1 "one still waiting its turn"
message '{"type":"attachment","timestamp":"NOW","attachment":{"type":"queued_command","prompt":"ok"}}' 1 "and one that reached HQ at work"
message '{"type":"user","timestamp":"2026-01-01T00:00:00.000Z","message":{"content":"restart"}}' 0 "one from before it is in it"
saved='{"type":"user","timestamp":"NOW","message":{"content":[{"type":"tool_result","content":"note saved"}]}}'
message "$saved"'\n{"type":"attachment","timestamp":"2026-01-01T00:00:00.000Z","attachment":{"type":"queued_command","prompt":"ok"}}' 1 "one sent while HQ wrote the note, that it saw after"
message '{"type":"attachment","timestamp":"2026-01-01T00:00:00.000Z","attachment":{"type":"queued_command","prompt":"ok"}}\n'"$saved" 0 "one it saw before it wrote the note is in it"
message "$saved"'\n{"type":"user","timestamp":"NOW","message":"odd"}\n{"type":"user","timestamp":"NOW","message":{"content":"ok"}}' 1 "an entry of another shape hides no message"
message "$saved"'\n{"type":"user","isCompactSummary":true,"timestamp":"NOW","message":{"content":"so far"}}' 0 "a summary of the conversation is no message"
message '{"type":"user","timestamp":"NOW","message":{"content":[{"type":"tool_result","content":"x"}]}}' 0 "a command's result is no message"
message '{"type":"queue-operation","operation":"enqueue","timestamp":"NOW","content":"<task-notification> done"}' 0 "nor is news of a background task"
echo '["claude.exe", "--model", "fable[1m]"]' >"$tmp/argv"; : >"$tmp/log"; ask
grep -q -- "claude --name hq --model 'fable\[1m\]' --effort high /hq$" "$tmp/log" || fail "a model with brackets is kept, in quotes: $(tail -1 "$tmp/log")"
# effort <what HQ was started on, or -> <what it runs on now> <what the new one gets> <what the case shows>
effort() {
  fresh; echo "$2" >"$tmp/effort"
  : >"$tmp/model"
  if [ "$1" = - ]; then echo '["claude.exe", "--name", "hq", "/hq"]'; else echo "[\"claude.exe\", \"--effort\", \"$1\", \"/hq\"]"; fi >"$tmp/argv"
  ask
  grep -q -- "claude --name hq --effort $3 /hq$" "$tmp/log" || fail "$4: $code $(tail -1 "$tmp/log")"
}
effort - medium high "an HQ on the saved default comes back on high"
effort - "" high "so does one whose effort can't be read"
effort - max max "an effort picked by hand stays"
effort high medium medium "a lower one picked by hand too"
effort medium medium medium "and it stays through the next restart"
effort xhigh "" xhigh "with no label, what it was started on counts"

# account <the folder it's on, or none> <the one named, or none> <what's typed>
account() {
  fresh; echo '["claude.exe"]' >"$tmp/argv"; : >"$tmp/model"
  CLAUDE_CONFIG_DIR=$1 ask $2
  [ "$code" = 0 ] && grep -q -- " $3 --name hq --effort high /hq$" "$tmp/log" || fail "on '$1', asked for '$2', it comes back as $3: $code $said $(tail -1 "$tmp/log")"
}
printf '#!/bin/bash\n' | fake "$tmp/bin/claude2"
account "$HOME/.claude2" "" claude2
account 'C:\Users\x\.claude2' "" claude2
account "" claude2 claude2
account "$HOME/.claude2" claude claude
grep -qF -- ' $env:CLAUDE_CONFIG_DIR = $null; claude --name hq' "$tmp/log" || fail "a folder the tab's own shell has set is cleared on the way back: $(tail -1 "$tmp/log")"

# asked <what's named> <the end of what's typed> <what the case shows>
asked() {
  fresh; echo max >"$tmp/effort"
  ask $1
  [ "$code" = 0 ] && grep -qF -- " $2 /hq" "$tmp/log" || fail "$3: $code $said $(tail -1 "$tmp/log")"
}
asked "" "claude --name hq --model fable --effort max" "with nothing named, all three stay"
asked opus "claude --name hq --model opus --effort max" "a model named alone changes only that"
asked low "claude --name hq --model fable --effort low" "an effort named alone too"
asked "claude2 sonnet xhigh" "claude2 --name hq --model sonnet --effort xhigh" "all three go together"
asked "medium opus claude2" "claude2 --name hq --model opus --effort medium" "in any order"
asked "opus[1m]" "claude --name hq --model 'opus[1m]' --effort max" "one with brackets is quoted"
grep -q '^tried' "$tmp/log" && fail "a short name needs no trying"
asked claude-opus-5-6 "claude --name hq --model claude-opus-5-6 --effort max" "a full name works"
grep -q '^tried on main .*--model claude-opus-5-6' "$tmp/log" || fail "once it answered on that account"
fresh; CLAUDE_CONFIG_DIR="$HOME/.claude2" ask claude claude-opus-5-6
grep -q '^tried on main ' "$tmp/log" || fail "which is the one it goes to, not the one it leaves: $(cat "$tmp/log")"
# bad <what's named> <words it says>
bad() {
  fresh; ask $1
  case "$code $said" in 1*"$2"*) ;; *) fail "'$1' is refused: $code $said" ;; esac
  grep -q '^run' "$tmp/log" && fail "'$1' starts nothing"
  [ ! -f "$state/restarting" ] || fail "'$1' leaves no mark"
}
bad claude3 "claude3 is no account, model or effort"
bad opuss "opuss is no account, model or effort"
bad ultra "low, medium, high, xhigh or max"
bad claude-opus-9-9 "issue with the selected model"
bad "opus sonnet" "two models"
bad "low high" "two efforts"
bad "claude claude2" "two accounts"
bad "claude-x';calc" "no account, model or effort"
fresh; said=$(bash "$tmp/hq/restart.sh" --why asked $'opus\ncalc' 2>&1); code=$?
[ "$code" = 1 ] && ! grep -q '^run' "$tmp/log" || fail "a second line can't ride along with a good name: $code $said"
fresh; OPENCODE_SESSION_ID=ses_old ask opus
[ "$code" = 1 ] && ! grep -q '^run' "$tmp/log" || fail "OpenCode takes none of these: $code $said"
# picked <the model on its status line> <what's typed> <what the case shows> [what HQ was started on, or none]
picked() {
  fresh; echo "$1" >"$tmp/model"
  case "$4" in "") ;; none) echo '["claude.exe"]' >"$tmp/argv" ;; *) echo "[\"claude.exe\", \"--model\", \"$4\"]" >"$tmp/argv" ;; esac
  ask
  grep -qF -- "claude --name hq --model $2 --effort high /hq" "$tmp/log" || fail "$3: $code $(tail -1 "$tmp/log")"
}
picked "Opus 5.6" claude-opus-5-6 "a model picked with /model since the start stays"
picked "Fable 5.2" fable "the short name it was started on counts as that one"
picked "Opus 5" claude-opus-5 "so does an older one of the same family" claude-opus-5-6
picked "Haiku 4.5" claude-haiku-4-5-20251001 "a full name with a date is that version" claude-haiku-4-5-20251001
picked "Sonnet 5.6" claude-sonnet-5-6 "one picked after best stays" best
picked "Opus 5.6" best "and best stays while it's that" best
picked "Opus 5.6" opus "with no model named at the start, the one it's on is, as another session can change the saved default" none
picked "Fable 5.2" claude-fable-5-2 "and one picked after opusplan" opusplan
picked "Sonnet 5.6" opusplan "which itself runs on Sonnet too" opusplan
picked "" fable "with none on the status line, what it was started on counts"
picked "Something new" fable "nor does a name it can't place change it"

[ "$failed" = 0 ] && echo "restart: all cases pass"
exit "$failed"
