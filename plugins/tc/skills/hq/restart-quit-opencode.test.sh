#!/usr/bin/env bash
# Tests for restart.sh where it restarts OpenCode, and for quit.sh --old-hqs.
# Run: bash plugins/tc/skills/hq/restart-quit-opencode.test.sh
# restart.fixture.sh has what the suites share.
. "$(dirname "$0")/restart.fixture.sh" || exit 1

closing_by_hand

# While OpenCode stays open, the helper never touches its input.
fresh; echo opencode >"$tmp/app"; now opencode "opencode mini -s ses_New1" ses_New1
[ "$code" = 1 ] && ! grep -qE '^(send|keys|kill|opencode)' "$tmp/log" && grep -q "^activity add wrong HQ didn't restart --more OpenCode didn't return to its shell" "$tmp/log" ||
  fail "an OpenCode HQ still open at the deadline is left alone: $code $(tail -3 "$tmp/log")"
fresh; echo 10 >"$tmp/pid"; : >"$tmp/shell-moved"; now opencode "opencode mini -s ses_New1" ses_New1
[ "$code" = 1 ] && ! grep -qE '^(send|keys|kill|opencode)' "$tmp/log" ||
  fail "the launch isn't typed into a program that took over from the shell: $code $(cat "$tmp/log")"
fresh; echo 10 >"$tmp/pid"; echo 5 >"$tmp/turn"; now opencode "opencode mini -s ses_New1" ses_New1
[ "$code" = 1 ] && ! grep -qE '^(send|keys|kill|opencode)' "$tmp/log" && grep -q 'after the handoff' "$tmp/log" ||
  fail "an OpenCode HQ that already closed still refuses a stale handoff: $code $(cat "$tmp/log")"

fresh; : >"$tmp/stuck"
[ "$(bash "$tmp/hq/quit.sh" --to-shell t1 1)" = stayed ] || fail "a session that doesn't quit is said to have stayed"
grep -q '^kill' "$tmp/log" && fail "nor is it killed then"

fresh; echo opencode >"$tmp/app"; said=$(OPENCODE_SESSION_ID=ses_old bash "$tmp/hq/restart.sh" --why asked 2>&1)
grep -q -- '--now [0-9-]* t1 20 3 opencode opencode mini -s ses_New1 ses_New1$' "$tmp/log" &&
  grep -q 'session.create.*"id":"m","variant":"high".*"directory":"C:/x"' "$tmp/log" ||
  fail "OpenCode Mini gets a new session on the same model, effort and folder: $said $(cat "$tmp/log")"
case "$said" in *'/exit'*) ;; *) fail "OpenCode HQ hears how to finish restarting: $said" ;; esac
# A PATH with the stand-ins and the system's own tools, but no claude.
mkdir -p "$tmp/no-claude"; for name in hc node opencode activity; do cp "$tmp/bin/$name" "$tmp/no-claude/"; done
jq=$(dirname "$(command -v jq)"); [ -x "$jq/claude" ] || [ -x "$jq/claude.exe" ] && { cp "$(command -v jq)" "$tmp/no-claude/"; jq=/usr/bin; }
fresh; echo opencode >"$tmp/app"; said=$(PATH="$tmp/no-claude:/usr/bin:/bin:$jq" OPENCODE_SESSION_ID=ses_old bash "$tmp/hq/restart.sh" --why asked 2>&1)
grep -q -- '^run .*opencode mini -s ses_New1' "$tmp/log" || fail "an OpenCode HQ restarts on a computer without Claude Code: $said"
fresh; echo opencode >"$tmp/app"; : >"$tmp/close-by-hand"; now opencode "opencode mini -s ses_New1" ses_New1
awk '/^label t1 tc.session= model= effort= ctx= ctxhigh=$/ { cleared=1 }
     /^send t1 opencode mini / { exit !cleared }' "$tmp/log" ||
  fail "OpenCode clears the old session and context before launching Mini"
[ "$code" = 0 ] && ! grep -q '^keys' "$tmp/log" && grep -qx 'send t1 opencode mini -s ses_New1' "$tmp/log" &&
  grep -q 'session.prompt --param sessionID=ses_New1' "$tmp/log" ||
  fail "the new Mini starts after the shell returns, even if a look fails along the way: $code $(cat "$tmp/log")"
grep -q '"id": "hq"' "$tmp/log" && grep -qF "The board is at $state/board.md." "$tmp/log" ||
  fail "the hq skill and board path come with the first prompt"

# --old-hqs: of last week's sessions, only an ended one that was listed and is still called hq is taken.
mkdir -p "$HOME/.claude/projects/app"
fresh; : >"$tmp/norun"; rm -f "$state/unlist.log"
# said <id> <name it has now> [none]
session() {
  { printf '{"type":"agent-name","agentName":"hq","sessionId":"%s"}\n' "$1"
    [ -n "$3" ] || printf '{"type":"bridge-session","sessionId":"%s","bridgeSessionId":"session_1"}\n' "$1"
    printf '{"type":"agent-name","agentName":"%s","sessionId":"%s"}\n' "$2" "$1"; } >"$HOME/.claude/projects/app/$1.jsonl"
}
session aaa-1 hq; session abc-1 hq; session bbb-1 hq-old; session ccc-1 kitchen; session ddd-1 hq none; session eee-1 hq
# One that gave its entry up, as /clear does.
session fff-1 hq; printf '{"type":"bridge-session","sessionId":"fff-1","bridgeSessionId":""}\n' >>"$HOME/.claude/projects/app/fff-1.jsonl"
touch -t 202601010000 "$HOME/.claude/projects/app/eee-1.jsonl"
bash "$tmp/hq/quit.sh" --old-hqs >/dev/null 2>&1
[ "$(awk '{ print $3 }' "$state/unlist.log" 2>/dev/null)" = aaa-1 ] || fail "only the ended one still called hq is taken off: $(cat "$state/unlist.log")"
rm -f "$tmp/norun"

[ "$failed" = 0 ] && echo "restart-quit-opencode: all cases pass"
exit "$failed"
