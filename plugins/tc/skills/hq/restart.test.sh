#!/usr/bin/env bash
# Tests for restart.sh and quit.sh --to-shell. Run: bash plugins/tc/skills/hq/restart.test.sh
# hc, opencode and node are stand-ins first on PATH, and home is a throwaway
# folder, so no session is closed or started.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
fail() { echo "FAIL  $1"; failed=1; }

export HOME="$tmp/home" FAKE="$tmp" PATH="$tmp/bin:$PATH" HC_TERMINAL_ID=t1
unset OPENCODE_SESSION_ID CLAUDE_CONFIG_DIR
state="$HOME/.local/state/hq"
mkdir -p "$tmp/bin" "$tmp/hq" "$state"
cp "$here/restart.sh" "$here/quit.sh" "$tmp/hq/"
fake() { cat >"$1" && chmod +x "$1"; }
# How many background waits run, as hq-waits.sh counts them.
echo 0 >"$tmp/waits"
fake "$tmp/hq/hq-waits.sh" <<'EOF'
#!/bin/bash
cat "$FAKE/waits"
[ ! -f "$FAKE/leftover" ] || { rm "$FAKE/leftover"; echo 0 >"$FAKE/waits"; }
EOF
# The terminal is a shell, pid 10, with HQ, pid 20, until enter follows /exit
# or OpenCode is closed by hand. A line typed into the shell starts pid 30.
# It uses bash alone for what it's asked most, since starting a program is slow on Windows.
fake "$tmp/bin/hc" <<'EOF'
#!/bin/bash
echo "$*" >>"$FAKE/log"
case "$1" in
  run) case "$*" in *--now*) ;; *) echo '{"address": "t2"}' ;; esac; exit 0 ;;
esac
case "$1 $2" in
  # The new tab's shell, until a line is typed there.
  "get t2") state=live; [ "$(<"$FAKE/new")" != 0 ] || state=finished
    printf '{"pid": 40, "cwd": "/w", "argv": ["pwsh.exe"], "state": "%s", "foreground": {"pid": %s}, "status": {"state": "idle", "app": "claude-code"}}\n' "$state" "$(<"$FAKE/new")"
    exit 0 ;;
  "keys t2") case "$*" in *enter) echo 0 >"$FAKE/new" ;; esac; exit 0 ;;
  "send t2") [ ! -f "$FAKE/nosend" ] || exit 1; echo 50 >"$FAKE/new"; exit 0 ;;
esac
case "$1" in
  get)
    [ ! -f "$FAKE/blink" ] || { rm "$FAKE/blink"; exit 1; }
    printf '{"pid": %s, "argv": ["pwsh.exe"], "state": "live", "turn": %s, "labels": {"tc.agent": "%s", "effort": "%s"}, "foreground": {"pid": %s, "argv": %s}, "status": {"state": "idle", "app": "%s"}}\n' \
      "$(<"$FAKE/shell")" "$(<"$FAKE/turn")" "$(<"$FAKE/label")" "$(<"$FAKE/effort")" "$(<"$FAKE/pid")" "$(<"$FAKE/argv")" "$(<"$FAKE/app")" ;;
  keys)
    case "$*" in *enter) ! grep -q '^keys t1 / r' "$FAKE/log" || { [ -f "$FAKE/stuck" ] || grep '^keys t1 / r' "$FAKE/log" | tail -1 | sed 's/.*space //; s/ //g' >"$FAKE/name"; exit 0; } ;; esac
    case "$*" in *enter) [ -f "$FAKE/stuck" ] || echo 10 >"$FAKE/pid" ;; esac ;;
  send) echo 30 >"$FAKE/pid" ;;
  attach) echo painted ;;
  read) cat "$FAKE/screen" ;;
esac
EOF
# The words in its input: none, then the /exit that was typed.
fake "$tmp/bin/node" <<'EOF'
#!/bin/bash
# No input shows while Claude Code asks something.
if [ -f "$FAKE/asks" ] && grep -q '^keys t1 enter' "$FAKE/log"; then grep -q '^keys t1 escape' "$FAKE/log"; exit; fi
[ ! -f "$FAKE/typed" ] || { cat "$FAKE/typed"; exit 0; }
grep -q '^keys t[12] / e x i t' "$FAKE/log" && printf /exit
# A /rename shows until enter sends it.
last=$(grep '^keys t1 ' "$FAKE/log" | tail -1)
case "$last" in "keys t1 / r"*) printf '%s' "${last#keys t1 }" | sed 's/ //g; s/space/ /' ;; esac
exit 0
EOF
fake "$tmp/bin/claude" <<'EOF'
#!/bin/bash
[ "$1" = agents ] && jq -n --arg n "$(cat "$FAKE/name")" '[{pid: 20, name: $n, sessionId: "abc-1"}]'
EOF
fake "$tmp/bin/opencode" <<'EOF'
#!/bin/bash
echo "opencode $*" >>"$FAKE/log"
case "$2" in
  session.get) echo '{"data": {"id": "ses_old", "model": {"providerID": "p", "id": "m", "variant": "high"}, "location": {"directory": "C:/x"}}}' ;;
  session.create) echo '{"data": {"id": "ses_New1"}}' ;;
esac
EOF
fake "$tmp/bin/activity" <<'EOF'
#!/bin/bash
echo "activity $*" >>"$FAKE/log"
EOF
# No time passes, except that a sleep counts for sixty times its length.
# Functions, since restart.sh puts /usr/bin first on Windows.
sleep() {
  case "$1" in 1 | 5) echo $(($(cat "$FAKE/clock" 2>/dev/null || echo 0) + $1 * 60)) >"$FAKE/clock" ;; esac
  if [ -f "$FAKE/close-by-hand" ]; then
    rm "$FAKE/close-by-hand"
    echo 10 >"$FAKE/pid"
    : >"$FAKE/blink"
  fi
  if [ -f "$FAKE/shell-moved" ]; then echo 40 >"$FAKE/pid"; fi
}
date() { if [ "$1" = +%s ]; then echo $((1000 + $(cat "$FAKE/clock" 2>/dev/null || echo 0))); else command date "$@"; fi; }
export -f sleep date
[ "$(command -v hc)" = "$tmp/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran"; exit 1; }

# HQ as it stands when a restart is asked for.
fresh() {
  echo 20 >"$tmp/pid"; echo 10 >"$tmp/shell"; echo hq >"$tmp/label"; echo claude-code >"$tmp/app"
  echo '["claude.exe", "--name", "hqv", "--model", "fable", "--resume", "x"]' >"$tmp/argv"
  printf '# HQ board\n\n## Handoff, 9:00pm\nx\n' >"$state/board.md"
  echo hq >"$tmp/name"; echo medium >"$tmp/effort"; echo 40 >"$tmp/new"
  : >"$tmp/screen"; rm -f "$tmp/asks" "$tmp/leftover"
  echo 0 >"$tmp/waits"; echo 3 >"$tmp/turn"; rm -f "$tmp/nosend" "$tmp/typed" "$tmp/stuck" "$tmp/close-by-hand" "$tmp/shell-moved" "$tmp/blink" "$tmp/clock" "$state/restarting" "$state/restart.log"; : >"$tmp/log"
}
ask() { said=$(bash "$tmp/hq/restart.sh" "$@" 2>&1); code=$?; }
# refused <words it says> <what the case shows>
refused() {
  ask
  case "$code $said" in 1*"$1"*) ;; *) fail "$2: $code $said" ;; esac
  grep -q "^run" "$tmp/log" && fail "$2 starts no helper"
}

fresh; echo nav >"$tmp/label"; refused "isn't HQ's" "only HQ's own terminal restarts"
fresh; echo 20 >"$tmp/shell"; OPENCODE_SESSION_ID=ses_old refused "no shell runs" "with no shell under it, HQ in OpenCode stays"
fresh; echo '# HQ board' >"$state/board.md"; refused "no handoff note" "the handoff is written first"
fresh; touch -t 202601010000 "$state/board.md"; refused "no handoff note" "an old handoff doesn't count"
fresh; echo 1 >"$tmp/waits"; refused "background wait" "a wait still running stops it"
fresh; echo 1 >"$tmp/waits"; : >"$tmp/leftover"; ask
[ "$code" = 0 ] || fail "what a stopped wait leaves behind ends by itself, and is waited for: $code $said"

fresh; ask
[ "$code" = 0 ] && grep -q -- '--no-parent .*--name hq-restart .*restart.sh --now t1 20 3 claude claude --name hq --model fable --effort high /hq$' "$tmp/log" ||
  fail "the helper gets the line to type, with the model HQ was started on, and high effort: $code $said $(cat "$tmp/log")"

[ -f "$state/restarting" ] || fail "the stop hook is told a restart is on its way"
echo '["claude.exe", "--model", "fable[1m]"]' >"$tmp/argv"; ask
grep -q -- "claude --name hq --model 'fable\[1m\]' --effort high /hq$" "$tmp/log" || fail "a model with brackets is kept, in quotes: $(tail -1 "$tmp/log")"
# effort <what HQ was started on, or -> <what it runs on now> <what the new one gets> <what the case shows>
effort() {
  fresh; echo "$2" >"$tmp/effort"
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
  fresh; echo '["claude.exe"]' >"$tmp/argv"
  CLAUDE_CONFIG_DIR=$1 ask $2
  [ "$code" = 0 ] && grep -q -- " $3 --name hq --effort high /hq$" "$tmp/log" || fail "on '$1', asked for '$2', it comes back as $3: $code $said $(tail -1 "$tmp/log")"
}
printf '#!/bin/bash\n' | fake "$tmp/bin/claude2"
account "$HOME/.claude2" "" claude2
account 'C:\Users\x\.claude2' "" claude2
account "" claude2 claude2
account "$HOME/.claude2" claude claude
grep -qF -- ' $env:CLAUDE_CONFIG_DIR = $null; claude --name hq' "$tmp/log" || fail "a folder the tab's own shell has set is cleared on the way back: $(tail -1 "$tmp/log")"
fresh; ask claude3
[ "$code" = 1 ] && ! grep -q '^run' "$tmp/log" || fail "an account it doesn't know starts nothing: $code $said"

now() { bash "$tmp/hq/restart.sh" --now t1 20 3 "$@" >/dev/null 2>&1; code=$?; }
fresh; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -qx 'send t1 claude --name hq /hq' "$tmp/log" && grep -q 'restarted with: claude --name hq /hq' "$state/restart.log" || fail "HQ closes and starts again: $code $(cat "$tmp/log" "$state/restart.log")"
grep -q '^kill' "$tmp/log" && fail "nothing is killed"
[ -f "$state/restarting" ] && fail "and the stop hook hears it's over"

fresh; echo 10 >"$tmp/pid"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -q '^send t1 claude' "$tmp/log" && ! grep -q '^keys' "$tmp/log" || fail "an HQ that has closed by itself is started: $(cat "$tmp/log")"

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
[ "$code" = 1 ] && grep -qx 'kill t2' "$tmp/log" && ! grep -q '^send t2\|^label' "$tmp/log" && grep -q "couldn't be renamed" "$tmp/log" || fail "one that keeps its name starts no second hq: $code $(cat "$tmp/log")"
fresh; echo 20 >"$tmp/shell"; : >"$tmp/nosend"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && [ "$(cat "$tmp/name")" = hq ] && grep -q '^label t1 tc.agent=hq herdr.pinned=1' "$tmp/log" && grep -qx 'rm t2' "$tmp/log" && grep -q '^send t1 restart.sh stopped' "$tmp/log" || fail "a new HQ that can't start leaves the old one as it was, and it hears why: $code $(cat "$tmp/log")"

# --unlist, on a home where process 60 is connected to the list.
mkdir -p "$HOME/.claude/projects/app"; echo '{"type":"agent-name","agentName":"nav-links","sessionId":"abc-2"}' >"$HOME/.claude/projects/app/abc-2.jsonl"
mkdir -p "$HOME/.claude/sessions"; echo '{"bridgeSessionId": "session_1"}' >"$HOME/.claude/sessions/60.json"
unlist() { said=$(bash "$tmp/hq/quit.sh" --unlist "$1"); code=$?; }
fresh; echo 60 >"$tmp/new"; unlist abc-1
[ "$code" = 1 ] && ! grep -q '^run' "$tmp/log" || fail "a session that still runs isn't opened a second time: $said"
fresh; echo 60 >"$tmp/new"; mv "$tmp/bin/claude" "$tmp/claude.off"; printf '#!/bin/bash\nexit 1\n' | fake "$tmp/bin/claude"; unlist abc-2; mv "$tmp/claude.off" "$tmp/bin/claude"
[ "$code" = 1 ] && ! grep -q '^run' "$tmp/log" || fail "nor is any while Claude Code doesn't say which run: $said"
fresh; echo 60 >"$tmp/new"; unlist abc-2
[ "$code $said" = "0 unlisted" ] && grep -q '^run .*claude --resume abc-2 --name ended-nav-links --tools  --strict-mcp-config --no-chrome ' "$tmp/log" && grep -q '^keys t2 / e x i t' "$tmp/log" && grep -qx 'rm t2' "$tmp/log" && [ "$(grep -c '^run' "$tmp/log")" = 1 ] ||
  fail "a killed one is resumed under a name nobody writes to, and quits: $code $said $(cat "$tmp/log")"
grep -q 'abc-2 unlisted$' "$state/unlist.log" || fail "and the log says so"
fresh; echo 60 >"$tmp/new"; echo "half a thought" >"$tmp/typed"; unlist abc-2
[ "$code" = 1 ] && ! grep -q '^kill\|^rm' "$tmp/log" || fail "one someone typed in stays open: $said $(cat "$tmp/log")"
fresh; echo 61 >"$tmp/new"; unlist abc-2
[ "$code" = 1 ] && grep -qx 'kill t2' "$tmp/log" && [ "$(grep -c '^run' "$tmp/log")" = 1 ] || fail "one that never connects is ended, with no second helper: $said"

fresh; echo 5 >"$tmp/turn"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^keys' "$tmp/log" && grep -q '^send t1 restart.sh stopped.*after the handoff' "$tmp/log" || fail "a turn after the handoff keeps HQ, and it hears why: $(cat "$tmp/log")"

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

fresh; echo opencode >"$tmp/app"; said=$(OPENCODE_SESSION_ID=ses_old bash "$tmp/hq/restart.sh" 2>&1)
grep -q -- '--now t1 20 3 opencode opencode mini -s ses_New1 ses_New1$' "$tmp/log" &&
  grep -q 'session.create.*"id":"m","variant":"high".*"directory":"C:/x"' "$tmp/log" ||
  fail "OpenCode Mini gets a new session on the same model, effort and folder: $said $(cat "$tmp/log")"
case "$said" in *'/exit'*) ;; *) fail "OpenCode HQ hears how to finish restarting: $said" ;; esac
fresh; echo opencode >"$tmp/app"; : >"$tmp/close-by-hand"; now opencode "opencode mini -s ses_New1" ses_New1
[ "$code" = 0 ] && ! grep -q '^keys' "$tmp/log" && grep -qx 'send t1 opencode mini -s ses_New1' "$tmp/log" &&
  grep -q 'session.prompt --param sessionID=ses_New1' "$tmp/log" ||
  fail "the new Mini starts after the shell returns, even if a look fails along the way: $code $(cat "$tmp/log")"
grep -q '"id": "hq"' "$tmp/log" && grep -qF "The board is at $state/board.md." "$tmp/log" ||
  fail "the hq skill and board path come with the first prompt"

[ "$failed" = 0 ] && echo "restart: all cases pass"
exit "$failed"
