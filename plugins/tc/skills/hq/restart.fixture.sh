# Shared by the restart suites, which test restart.sh and quit.sh. Each sources this and gets a home of its own.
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

# The turn that asked has ended by now, which is the fourth.
now() { [ "$(<"$tmp/turn")" != 3 ] || echo 4 >"$tmp/turn"; printf '%s\n' 7-1 "$tmp/talk.jsonl" 2026-06-01T00:00:00 >"$state/restarting"; bash "$tmp/hq/restart.sh" --now 7-1 t1 20 3 "$@" >/dev/null 2>&1; code=$?; }

# The sleep of the OpenCode cases, during which someone closes it by hand or another program takes the shell.
closing_by_hand() {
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
}
