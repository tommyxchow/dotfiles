#!/usr/bin/env bash
# Tests for quit.sh: --to-shell, --look and --unlist (run-as.mjs), --old-hqs, and restart.sh where it has
# to rename HQ, answer Claude Code, or restart OpenCode.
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

# A screen that animates never stops painting, and its first picture has the box.
fresh; mv "$tmp/bin/hc" "$tmp/hc.off"
fake "$tmp/bin/hc" <<'EOF'
#!/bin/bash
[ "$1" = attach ] || exec "$FAKE/hc.off" "$@"
for ((i = 0; i < 400; i++)); do echo painted; read -r -t 0.05 <> <(:); done
EOF
: >"$tmp/looks"; sleep() { echo x >>"$FAKE/looks"; command sleep "$1"; }; export -f sleep
bash "$tmp/hq/quit.sh" --look t1 || fail "an input on a screen that never rests is read"
[ "$(wc -l <"$tmp/looks")" -le 3 ] || fail "and at its first picture: $(wc -l <"$tmp/looks") looks"
mv "$tmp/hc.off" "$tmp/bin/hc"
sleep() {
  case "$1" in 1 | 2 | 0.4) echo $(($(cat "$FAKE/clock" 2>/dev/null || echo 0) + 60)) >"$FAKE/clock" ;; 0.2) command sleep 0.1 ;; esac
  if [ -f "$FAKE/close-by-hand" ]; then
    rm "$FAKE/close-by-hand"
    echo 10 >"$FAKE/pid"
    : >"$FAKE/blink"
  fi
  if [ -f "$FAKE/shell-moved" ]; then echo 40 >"$FAKE/pid"; fi
}
export -f sleep

# OpenCode never gets /exit from quit.sh, so even those words belong to its user.
fresh; echo opencode >"$tmp/app"; echo /exit >"$tmp/typed"
[ "$(bash "$tmp/hq/quit.sh" --unless-moved 3 t1)" = typed ] && ! grep -q '^kill' "$tmp/log" ||
  fail "an unsent OpenCode /exit stays in the box"
fresh; echo opencode >"$tmp/app"; : >"$tmp/unreadable"
[ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log" ||
  fail "an unreadable OpenCode box stays open"
rm "$tmp/unreadable"
# Herdr can name no agent while an editor OpenCode opened is in front, with an empty prompt left behind it.
for argv in '["C:\\bin\\opencode.exe", "mini"]' '["C:\\Git\\env.exe", "OPENCODE_CLI_CONFIG_CONTENT={}", "opencode", "mini"]' '["/bin/opencode"]' '["opencode", "web"]'; do
  echo "$argv" >"$tmp/editor"
  { [ "$(bash "$tmp/hq/quit.sh" --look t1)" = typed ] && [ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log"; } ||
    fail "OpenCode with its editor in front stays open: $argv"
done
# A server's command line doesn't establish that the editor in front is safe to close.
for argv in '["opencode", "serve"]' '["node", "serve.mjs", "/work/opencode"]'; do
  echo "$argv" >"$tmp/editor"
  [ "$(bash "$tmp/hq/quit.sh" --look t1)" = typed ] && [ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log" ||
    fail "an editor over a server stays open: $argv"
done
rm "$tmp/editor"
# When hc fails, nothing says whether words wait there. One failure is asked again.
: >"$tmp/down"
{ [ "$(bash "$tmp/hq/quit.sh" --look t1)" = typed ] && [ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log"; } ||
  fail "a session hc can't look at stays open"
rm "$tmp/down"; : >"$tmp/gone"
bash "$tmp/hq/quit.sh" --look t1 >/dev/null || fail "a terminal that's gone has no words"
rm "$tmp/gone"; : >"$tmp/unreadable"; : >"$tmp/blink"
{ [ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log"; } || fail "one failed look isn't taken for an empty tab"
rm "$tmp/unreadable"; : >"$tmp/blink"
bash "$tmp/hq/quit.sh" --look t1 >/dev/null || fail "one failed look is asked again"
echo pwsh >"$tmp/app"; : >"$tmp/blink"
[ "$(bash "$tmp/hq/quit.sh" --look t1)" = typed ] && ! grep -q '^kill' "$tmp/log" || fail "a retry that finds a shell still leaves it alone"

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

[ "$failed" = 0 ] && echo "restart-quit: all cases pass"
exit "$failed"
