#!/usr/bin/env bash
# Tests for quit.sh --unlist (run-as.mjs), and restart.sh where it has to rename HQ or answer Claude Code.
# restart-quit-look.test.sh and restart-quit-opencode.test.sh have the rest.
# Run: bash plugins/tc/skills/hq/restart-quit.test.sh
# restart.fixture.sh has what the suites share.
. "$(dirname "$0")/restart.fixture.sh" || exit 1

# A scheduled check still set has Claude Code ask before it closes.
fresh; : >"$tmp/stuck"; : >"$tmp/asks"; echo "Background work is running" >"$tmp/screen"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && grep -qx 'keys t1 escape' "$tmp/log" && grep -q '^send t1 restart.sh stopped.*CronDelete' "$tmp/log" && ! grep -q '^send t1 claude' "$tmp/log" || fail "its question is closed and HQ hears why: $code $(tail -4 "$tmp/log")"
fresh; echo "Background work is running" >"$tmp/screen"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && ! grep -q escape "$tmp/log" || fail "the same words in the chat are no question: $code $(tail -4 "$tmp/log")"

# With no shell under it, the old HQ gives up its name before the new one takes it.
fresh; echo 20 >"$tmp/shell"; ask
[ "$code" = 0 ] && case "$said" in *"in a new tab, and this session becomes hq-old"*) ;; *) false ;; esac || fail "with no shell under it, HQ hears it becomes hq-old: $code $said"
fresh; echo 20 >"$tmp/shell"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && [ "$(cat "$tmp/name")" = hq-old ] && grep -q '^label t1 tc.agent=hq-retired' "$tmp/log" &&
  [ "$(grep -n '^label t1' "$tmp/log" | cut -d: -f1)" -lt "$(grep -n '^send t2 claude --name hq /hq$' "$tmp/log" | cut -d: -f1)" ] || fail "it is renamed, and then the new one starts in its own tab: $code $(cat "$tmp/log")"
grep -q '^kill\|x i t' "$tmp/log" && fail "and nothing is ended then"
fresh; echo 20 >"$tmp/shell"; : >"$tmp/stuck"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -qE '^(kill|rm|send) t2|^label' "$tmp/log" && grep -q "couldn't be renamed" "$tmp/log" || fail "a failed rename leaves the other tab alone: $code $(cat "$tmp/log")"
fresh; echo 20 >"$tmp/shell"; : >"$tmp/nosend"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && [ "$(cat "$tmp/name")" = hq ] && grep -q '^label t1 tc.agent=hq herdr.pinned=1' "$tmp/log" && ! grep -qE '^(kill|rm) t2' "$tmp/log" && grep -q '^send t1 restart.sh stopped' "$tmp/log" || fail "a new HQ that can't start leaves both tabs alone, and HQ hears why: $code $(cat "$tmp/log")"

# --unlist, on a home where process 60 is connected to the list.
mkdir -p "$HOME/.claude/projects/app"; echo '{"type":"agent-name","agentName":"nav-links","sessionId":"abc-2"}' >"$HOME/.claude/projects/app/abc-2.jsonl"
mkdir -p "$HOME/.claude/sessions"; echo '{"sessionId":"abc-2","bridgeSessionId":"session_1"}' >"$HOME/.claude/sessions/60.json"
unlist() { said=$(bash "$tmp/hq/quit.sh" --unlist "$1"); code=$?; }
fresh; echo 60 >"$tmp/new"; unlist abc-1
[ "$code" = 1 ] && ! grep -q '^run' "$tmp/log" || fail "a session that still runs isn't opened a second time: $said"
fresh; echo 60 >"$tmp/new"; mv "$tmp/bin/claude" "$tmp/claude.off"; printf '#!/bin/bash\nexit 1\n' | fake "$tmp/bin/claude"; unlist abc-2; mv "$tmp/claude.off" "$tmp/bin/claude"
[ "$code" = 1 ] && ! grep -q '^run' "$tmp/log" || fail "nor is any while Claude Code doesn't say which run: $said"
fresh; echo 60 >"$tmp/new"; unlist abc-2
[ "$code $said" = "0 unlisted" ] && grep -q '^run .*claude --resume abc-2 --name ended-nav-links --tools  --strict-mcp-config --no-chrome ' "$tmp/log" && grep -q '^keys t2 / e x i t' "$tmp/log" && grep -qx 'rm t2' "$tmp/log" && [ "$(grep -c '^run' "$tmp/log")" = 1 ] ||
  fail "a killed one is resumed under a name nobody writes to, and quits: $code $said $(cat "$tmp/log")"
grep -q 'abc-2 unlisted$' "$state/unlist.log" || fail "and the log says so"
# Each account's conversations are on one list, so the last account noted in it says which it's resumed on.
mkdir -p "$HOME/.claude2"
echo '{"oauthAccount": {"organizationUuid": "org-1"}}' >"$HOME/.claude.json"
echo '{"oauthAccount": {"organizationUuid": "org-2"}}' >"$HOME/.claude2/.claude.json"
fake "$tmp/hq/run-as.mjs" <<'EOF'
EOF
on() { printf '{"attachment":{"type":"credential_org","organizationUuid":"%s"},"type":"attachment"}\n' "$@" >>"$HOME/.claude/projects/app/abc-2.jsonl"; }
on org-1 org-2
mkdir -p "$HOME/.claude2/sessions"
mv "$HOME/.claude/sessions/60.json" "$HOME/.claude2/sessions/"
fresh; echo 60 >"$tmp/new"; unlist abc-3
[ "$code" = 1 ] && ! grep -q '^run' "$tmp/log" || fail "a session still running on the second account isn't reopened: $said"
fresh; echo 60 >"$tmp/new"; CLAUDE_CONFIG_DIR="" unlist abc-2
[ "$code $said" = "0 unlisted" ] && grep -q '^run-as .*[/\\].claude2 .*run-as.mjs --bg --json --no-parent --no-notify .*claude --resume abc-2 ' "$tmp/log" && ! grep -q '^run ' "$tmp/log" ||
  fail "one of the second account is resumed on that account: $code $said $(cat "$tmp/log")"
on org-1
mv "$HOME/.claude2/sessions/60.json" "$HOME/.claude/sessions/"
fresh; echo 60 >"$tmp/new"; CLAUDE_CONFIG_DIR="$HOME/.claude2" unlist abc-2
[ "$code $said" = "0 unlisted" ] && grep -q '^run .*claude --resume abc-2 ' "$tmp/log" && ! grep -q '^run-as' "$tmp/log" ||
  fail "and one that moved to the main one there, whatever account HQ is on: $code $said $(cat "$tmp/log")"
fresh; echo 60 >"$tmp/new"; echo "half a thought" >"$tmp/typed"; unlist abc-2
[ "$code" = 1 ] && ! grep -q '^kill\|^rm' "$tmp/log" || fail "one someone typed in stays open: $said $(cat "$tmp/log")"
fresh; echo 60 >"$tmp/new"; : >"$tmp/unreadable"; unlist abc-2; rm -f "$tmp/unreadable"
[ "$code" = 1 ] && ! grep -qE '^(kill|rm) t2' "$tmp/log" || fail "a menu can hide typed words, so the terminal stays: $said $(cat "$tmp/log")"
echo '{"sessionId":"abc-4","bridgeSessionId":"old"}' >"$HOME/.claude/sessions/61.json"
fresh; echo 61 >"$tmp/new"; unlist abc-2
[ "$code" = 1 ] && ! grep -qx 'kill t2' "$tmp/log" && [ "$(grep -c '^run' "$tmp/log")" = 1 ] &&
  [ "$(grep -cx 'keys t2 enter' "$tmp/log")" = 1 ] && grep -qx 'rm t2' "$tmp/log" || fail "one that never connects exits safely once and reports the failed unlist: $said"

[ "$failed" = 0 ] && echo "restart-quit: all cases pass"
exit "$failed"
