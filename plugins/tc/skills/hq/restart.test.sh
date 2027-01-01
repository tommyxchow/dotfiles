#!/usr/bin/env bash
# Tests for restart.sh and quit.sh --to-shell. Run: bash plugins/tc/skills/hq/restart.test.sh
# hc, opencode and node are stand-ins first on PATH, and home is a throwaway
# folder, so no session is closed or started.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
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
# With `land`, a message reaches HQ at that call, and its turn ends six calls later.
if [ -f "$FAKE/land" ]; then
  left=$(($(<"$FAKE/land") - 1)); echo "$left" >"$FAKE/land"
  if [ "$left" = 0 ] && [ "$(<"$FAKE/pid")" = 20 ]; then
    [ ! -f "$FAKE/rerun" ] || echo 7-2 >"$HOME/.local/state/hq/restarting"
    echo LANDED >>"$FAKE/log"; echo working >"$FAKE/state"
    printf '{"type":"user","timestamp":"2099-01-01T00:00:00.000Z","message":{"content":"ok push it"}}\n' >>"$FAKE/talk.jsonl"
  elif [ "$left" = -6 ] && [ "$(<"$FAKE/state")" = working ]; then
    echo idle >"$FAKE/state"; echo $(($(<"$FAKE/turn") + 1)) >"$FAKE/turn"
  fi
fi
case "$1" in
  run) [ ! -f "$FAKE/norun" ] || exit 1; case "$*" in *--now*) ;; *) echo '{"address": "t2"}' ;; esac; exit 0 ;;
esac
case "$1 $2" in
  # The new tab's shell, until a line is typed there.
  "get t2") state=live; [ "$(<"$FAKE/new")" != 0 ] || state=finished
    printf '{"pid": 40, "created_ms": 2000, "turn": 1, "cwd": "/w", "argv": ["pwsh.exe"], "state": "%s", "foreground": {"pid": %s}, "status": {"state": "idle", "app": "claude-code"}}\n' "$state" "$(<"$FAKE/new")"
    exit 0 ;;
  "keys t2") case "$*" in *enter) echo 0 >"$FAKE/new" ;; esac; exit 0 ;;
  "send t2") [ ! -f "$FAKE/nosend" ] || exit 1; echo 50 >"$FAKE/new"; exit 0 ;;
esac
case "$1" in
  get)
    [ ! -f "$FAKE/blink" ] || { rm "$FAKE/blink"; exit 1; }
    [ ! -f "$FAKE/down" ] || exit 1
    [ ! -f "$FAKE/gone" ] || { echo '{"error":{"kind":"not_found","message":"no terminal \"t1\""}}' >&2; exit 3; }
    [ ! -f "$FAKE/editor" ] || { echo '{"pid": 20, "argv": '"$(<"$FAKE/editor")"', "state": "live", "turn": 3, "foreground": {"pid": 31, "argv": ["vim"]}, "status": null}'; exit 0; }
    records='{}'; [ ! -f "$FAKE/asks" ] || records='{"job":{"state":"working"}}'
    printf '{"records":%s, "pid": %s, "created_ms": 1000, "argv": ["pwsh.exe"], "state": "live", "turn": %s, "labels": {"tc.agent": "%s", "effort": "%s", "model": "%s"}, "foreground": {"pid": %s, "argv": %s}, "status": {"state": "%s", "app": "%s"}}\n' "$records" \
      "$(<"$FAKE/shell")" "$(<"$FAKE/turn")" "$(<"$FAKE/label")" "$(<"$FAKE/effort")" "$(<"$FAKE/model")" "$(<"$FAKE/pid")" "$(<"$FAKE/argv")" "$(<"$FAKE/state")" "$(<"$FAKE/app")" ;;
  keys)
    # A message starts a turn while the command is being typed.
    [ ! -f "$FAKE/moves" ] || echo 5 >"$FAKE/turn"
    case "$*" in *enter) ! grep -q '^keys t1 / r' "$FAKE/log" || { [ -f "$FAKE/stuck" ] || grep '^keys t1 / r' "$FAKE/log" | tail -1 | sed 's/.*space //; s/ //g' >"$FAKE/name"; echo $(($(<"$FAKE/turn") + 1)) >"$FAKE/turn"; exit 0; } ;; esac
    case "$*" in *enter) [ -f "$FAKE/stuck" ] || echo 10 >"$FAKE/pid" ;; esac ;;
  send) echo 30 >"$FAKE/pid" ;;
  attach) echo painted ;;
  read) [ ! -f "$FAKE/newer" ] || echo 7-2 >"$HOME/.local/state/hq/restarting"
    [ ! -f "$FAKE/late-prompt" ] || { rm "$FAKE/late-prompt"; echo "still drawing"; exit 0; }
    if [ "$(<"$FAKE/pid")" = 10 ] || [ "$2" = t2 ]; then
      prompt='PS C:\test>'; [ ! -f "$FAKE/mac" ] || prompt='user@host dir %'
      draft=$(cat "$FAKE/draft" 2>/dev/null)
      printf '%s%s\n' "$prompt" "${draft:+ $draft}"
    else cat "$FAKE/screen"; fi ;;
esac
EOF
# The words in its input: none, then the /exit that was typed.
fake "$tmp/bin/node" <<'EOF'
#!/bin/bash
case "$1" in *run-as.mjs) echo "run-as $CLAUDE_CONFIG_DIR $*" >>"$FAKE/log"; echo '{"address": "t2"}'; exit 0 ;; esac
# No input shows while Claude Code asks something.
if [ -f "$FAKE/asks" ] && grep -q '^keys t1 enter' "$FAKE/log"; then grep -q '^keys t1 escape' "$FAKE/log"; exit; fi
[ ! -f "$FAKE/unreadable" ] || exit 1
[ ! -f "$FAKE/typed" ] || { cat "$FAKE/typed"; exit 0; }
grep -q '^keys t[12] / e x i t' "$FAKE/log" && printf /exit
# A /rename shows until enter sends it.
last=$(grep '^keys t1 ' "$FAKE/log" | tail -1)
case "$last" in "keys t1 / r"*) printf '%s' "${last#keys t1 }" | sed 's/ //g; s/space/ /' ;; esac
exit 0
EOF
fake "$tmp/bin/claude" <<'EOF'
#!/bin/bash
# Asked to answer once on a model, as the check of a full name does.
case "$*" in
  *-p*claude-opus-9-9*) echo "There's an issue with the selected model (claude-opus-9-9). It may not exist"; exit 1 ;;
  *-p*) echo "tried on ${CLAUDE_CONFIG_DIR:-main} $*" >>"$FAKE/log"; echo ok; exit 0 ;;
esac
if [ "$1" = agents ]; then
  case "$CLAUDE_CONFIG_DIR" in
    *.claude2) echo '[{"pid":21,"sessionId":"abc-3"}]' ;;
    *) jq -n --arg n "$(cat "$FAKE/name")" '[{pid: 20, name: $n, sessionId: "abc-1"}]' ;;
  esac
fi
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
# No time passes, except that each of restart.sh's sleeps counts for a minute, and
# the one that lets a screen paint takes a moment.
# Functions, since restart.sh puts /usr/bin first on Windows.
sleep() {
  case "$1" in 1 | 2 | 0.4) echo $(($(cat "$FAKE/clock" 2>/dev/null || echo 0) + 60)) >"$FAKE/clock" ;; 0.2) command sleep 0.1 ;; esac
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
  echo hq >"$tmp/name"; echo medium >"$tmp/effort"; echo "Fable 5.2" >"$tmp/model"; echo 40 >"$tmp/new"
  echo idle >"$tmp/state"; rm -f "$tmp/land"
  # The words that asked for this, before the note.
  printf '{"type":"user","timestamp":"2026-01-01T00:00:00.000Z","message":{"content":"restart on opus"}}\n' >"$tmp/talk.jsonl"
  : >"$tmp/screen"; rm -f "$tmp/asks" "$tmp/leftover"
  echo 0 >"$tmp/waits"; echo 3 >"$tmp/turn"; rm -f "$tmp/rerun" "$tmp/moves" "$tmp/nosend" "$tmp/typed" "$tmp/stuck" "$tmp/close-by-hand" "$tmp/shell-moved" "$tmp/blink" "$tmp/clock" "$state/restarting" "$state/restart.log"; : >"$tmp/log"
}
ask() { said=$(bash "$tmp/hq/restart.sh" --why asked "$@" 2>&1); code=$?; }
# refused <words it says> <what the case shows>
refused() {
  ask
  case "$code $said" in 1*"$1"*) ;; *) fail "$2: $code $said" ;; esac
  grep -q "^run" "$tmp/log" && fail "$2 starts no helper"
}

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

# The turn that asked has ended by now, which is the fourth.
now() { [ "$(<"$tmp/turn")" != 3 ] || echo 4 >"$tmp/turn"; printf '%s\n' 7-1 "$tmp/talk.jsonl" 2026-06-01T00:00:00 >"$state/restarting"; bash "$tmp/hq/restart.sh" --now 7-1 t1 20 3 "$@" >/dev/null 2>&1; code=$?; }
fresh; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -qx 'send t1 claude --name hq /hq' "$tmp/log" && grep -q 'restarted with: claude --name hq /hq' "$state/restart.log" || fail "HQ closes and starts again: $code $(cat "$tmp/log" "$state/restart.log")"
grep -q '^kill' "$tmp/log" && fail "nothing is killed"
[ -f "$state/restarting" ] && fail "and the stop hook hears it's over"

fresh; echo 10 >"$tmp/pid"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -q '^send t1 claude' "$tmp/log" && ! grep -q '^keys' "$tmp/log" || fail "an HQ that has closed by itself is started: $(cat "$tmp/log")"
fresh; echo 10 >"$tmp/pid"; echo 'unfinished' >"$tmp/draft"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^send t1' "$tmp/log" || fail "the shell's draft stays unsent"
rm "$tmp/draft"
fresh; echo 10 >"$tmp/pid"; touch "$tmp/mac"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -q '^send t1 claude' "$tmp/log" || fail "a trimmed Mac prompt starts HQ"
rm "$tmp/mac"
fresh; echo 10 >"$tmp/pid"; touch "$tmp/late-prompt"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -q '^send t1 claude' "$tmp/log" || fail "the prompt appears after the first read"
fresh; echo 10 >"$tmp/pid"; : >"$tmp/newer"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && ! grep -q '^send' "$tmp/log" && [ "$(cat "$state/restarting")" = 7-2 ] ||
  fail "a newer helper takes over while the old one reads the prompt"
rm "$tmp/newer"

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

fresh; echo 5 >"$tmp/turn"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^keys' "$tmp/log" && grep -q '^send t1 .*message came in after.*same restart.sh command again' "$tmp/log" || fail "a turn after the handoff keeps HQ, and it hears how to go on: $(cat "$tmp/log")"
fresh; : >"$tmp/moves"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -qE '^(keys t1 (enter|backspace)|send t1 claude)' "$tmp/log" && grep -q 'stopped: a message came in' "$state/restart.log" ||
  fail "a message that comes in while /exit is typed keeps HQ open: $code $(cat "$tmp/log")"
# A message that lands at any moment: if HQ got it, no new one starts from the old
# note, and HQ or Activity hears why. One that lands once the old HQ is hq-old is
# still there for the new one, which reads it first (pickup.md). With LAND="1 2 3" it tries those moments.
for at in ${LAND:-$((RANDOM % 12 + 1)) $((RANDOM % 14 + 13)) $((RANDOM % 14 + 27))}; do
  for tab in 10 20; do
    fresh; echo "$tab" >"$tmp/shell"; echo "$at" >"$tmp/land"; now claude "claude --name hq /hq"
    if grep -A99 'tc.agent=hq-retired' "$tmp/log" | grep -q LANDED; then
      ! grep -A99 LANDED "$tmp/log" | grep -qE '^kill t1|x i t'
    elif grep -q LANDED "$tmp/log"; then
      ! grep -qE '^send t[12] claude' "$tmp/log" && grep -qE '^(send t1 restart|activity)' "$tmp/log"
    else
      grep -qE '^send t[12] claude' "$tmp/log"
    fi && { grep -q '^send t2 claude' "$tmp/log" || [ "$(cat "$tmp/name")" = hq ]; } || fail "a message at call $at, with shell $tab: $code $(grep -vE '^(get|attach)' "$tmp/log")"
  done
done
# HQ answers it and runs restart.sh again while the older helper waits to give it its name back.
for at in 16 17 18 19; do
  fresh; echo 20 >"$tmp/shell"; echo "$at" >"$tmp/land"; : >"$tmp/rerun"; now claude "claude --name hq /hq"
  # Only a message before the last look has it wait.
  grep -q '^send t2 claude' "$tmp/log" || { [ "$code" = 0 ] && [ "$(cat "$state/restarting")" = 7-2 ] && ! grep -qE '^(send t1|activity)|r e n a m e space h q$' "$tmp/log"; } ||
    fail "the older helper leaves all to the newer one, message at call $at: $code $(grep -vE '^(get|attach)' "$tmp/log")"
done
fresh; echo 20 >"$tmp/shell"; : >"$tmp/moves"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^send t2' "$tmp/log" || fail "also where it would be renamed: $code $(cat "$tmp/log")"
fresh; echo 10 >"$tmp/pid"; echo 5 >"$tmp/turn"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^send' "$tmp/log" && grep -q "^activity add wrong HQ didn't restart --more .*claude --resume" "$tmp/log" ||
  fail "one closed by hand after a later message isn't replaced from the old note: $code $(cat "$tmp/log")"
# HQ put that message in its note and ran restart.sh again, so a newer helper has it.
fresh; echo 5 >"$tmp/turn"; echo 7-2 >"$state/restarting"; bash "$tmp/hq/restart.sh" --now 7-1 t1 20 3 claude "claude --name hq /hq" >/dev/null 2>&1; code=$?
[ "$code" = 0 ] && ! grep -qE '^(send|keys|activity)' "$tmp/log" && [ "$(cat "$state/restarting")" = 7-2 ] || fail "an older helper leaves it to the newer one: $code $(cat "$tmp/log")"
fresh; echo half >"$tmp/typed"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -qE '^(send t1 claude|keys)' "$tmp/log" && [ "$(grep -c 'waiting: words' "$state/restart.log")" = 1 ] || fail "words in its input hold it, and the log says so once: $code $(cat "$state/restart.log")"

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

[ "$failed" = 0 ] && echo "restart: all cases pass"
exit "$failed"
