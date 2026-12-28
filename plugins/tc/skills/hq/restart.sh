#!/usr/bin/env bash
# For hq: starts HQ afresh in its own terminal, in one step, so an installed
# update is used and nobody types a name by hand (one came out as hqv,
# 2026-12-22). The workers are children of the terminal, so they stay.
# An HQ that runs straight in its terminal, with no shell to go back to, is
# renamed hq-old instead, and the new one starts in a tab of its own, so two are
# never named hq. The new one ends the old, as step 1 of pickup.md says.
# It must stay portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   restart.sh      check that HQ can go, then leave a helper that restarts it
#                   once its turn ends
#   restart.sh claude | claude2
#                   the same, on that account, like when this one's usage runs out
#   restart.sh --now <address> <app's pid> <its turn> <program> <what to start> [OpenCode session]
#                   the helper
#
# Exit 1 means nothing was started, with why. What the helper did is in
# ~/.local/state/hq/restart.log, and when it stops it tells HQ or Activity why.
[ -z "$MSYSTEM$WINDIR" ] || PATH="/usr/bin:$PATH"
here="$(cd "$(dirname "$0")" && pwd -P)"
state="$HOME/.local/state/hq"
stop() { echo "restart: $1" >&2; exit 1; }
# field <address> <jq path>: one fact about a terminal, empty when it can't be read.
field() { hc get "$1" --json 2>/dev/null </dev/null | jq -r "$2 // empty" 2>/dev/null | tr -d '\r'; }

# While it's here, wait-guard.sh doesn't ask HQ to start the wait it just stopped.
marker="$state/restarting"

if [ "$1" = --now ]; then
  address=$2 pid=$3 turn=$4 app=$5 line=$6 session=$7
  shell=$(field "$address" .pid)
  log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $1" >>"$state/restart.log"; }
  # Tells HQ, or Activity when HQ is gone or a message to it could send words left in its input.
  fail() {
    log "stopped: $1"
    # An old HQ already renamed is HQ again, unless something runs in the new tab.
    if [ -n "$old" ] && [ -n "$shell" ] && [ "$(field "$address" .foreground.pid)" = "$shell" ]; then
      hc kill "$address" >/dev/null 2>&1
      hc rm "$address" >/dev/null 2>&1
      address=$old
      hc label "$address" tc.agent=hq herdr.pinned=1 >/dev/null 2>&1
      [ "$(bash "$here/quit.sh" --rename "$address" hq)" = renamed ] || log "it couldn't be named hq again"
    fi
    rm -f "$marker"
    if [ "$app" = claude ] && [ "$(field "$address" .foreground.pid)" = "$pid" ] && bash "$here/quit.sh" --look "$address" >/dev/null 2>&1; then
      hc send "$address" "restart.sh stopped, so you're still the old HQ: $1. Start your background wait again, then try once more or tell the user." >/dev/null 2>&1 </dev/null
    else
      activity add wrong "HQ didn't restart" --more "$1" >/dev/null 2>&1 </dev/null
    fi
    exit 1
  }
  [ -n "$shell" ] || fail "hc didn't answer"
  # With no shell under it, HQ can't close and come back here.
  stays="" old="" gone="HQ closed"
  [ "$shell" != "$pid" ] || stays=1
  # Words waiting in its input, or a turn that goes on, hold it for ten minutes.
  end=$(($(date +%s) + 600)) said="its turn didn't end in ten minutes"
  stale="a message came in after the handoff note, so the note is out of date"
  while :; do
    [ "$(date +%s)" -lt "$end" ] || fail "$said"
    now=$(field "$address" .foreground.pid)
    # It closed, whether by this or by hand.
    [ -z "$stays" ] && [ "$now" = "$shell" ] && break
    [ "$now" = "$pid" ] || { sleep 1; continue; }
    case "$(field "$address" .status.state)" in idle | done) ;; *) sleep 1; continue ;; esac
    # The turn that asked for this counts once it ends. One after it isn't in the handoff.
    ran=$(field "$address" .turn)
    [ "${ran:-0}" -le $((turn + 1)) ] || fail "$stale"
    if [ -n "$stays" ]; then
      # The new tab first, so a failure leaves HQ as it was.
      space=$(field "$address" '.labels["herdr.space"]')
      new=$(env -u HC_TERMINAL_ID hc run --bg --json --no-parent --no-notify --cwd "$(field "$address" .cwd)" ${space:+--label "herdr.space=$space"} \
        2>/dev/null </dev/null | jq -r '.address // empty' 2>/dev/null | tr -d '\r')
      [ -n "$new" ] || fail "hc opened no tab for the new HQ"
      if [ "$(bash "$here/quit.sh" --rename "$address" hq-old)" != renamed ]; then
        hc kill "$new" >/dev/null 2>&1
        hc rm "$new" >/dev/null 2>&1
        fail "it couldn't be renamed hq-old, so words may wait in its input"
      fi
      hc label "$address" tc.agent=hq-retired herdr.pinned= >/dev/null 2>&1
      old=$address address=$new shell=$(field "$new" .pid) gone="the old HQ is hq-old now"
      # Git Bash would turn /hq into a Windows path.
      case "$WINDIR $(field "$new" '.argv[0]')" in ?*" "*bash*) line="${line% /hq} //hq" ;; esac
      break
    fi
    said="it didn't close, so words may wait in its input"
    if [ "$app" = claude ]; then
      how=$(bash "$here/quit.sh" --to-shell "$address" 20) || sleep 5
      [ "$how" != asked ] || fail "Claude Code asked about background work that still runs, and Escape closed that question. Delete your scheduled checks (CronList, CronDelete) and stop your background tasks"
    else
      # Mini's Ctrl+C can clear the whole draft. Only the user exits OpenCode.
      said="OpenCode didn't return to its shell in ten minutes"
      sleep 1
    fi
  done
  sleep 1
  if [ "$app" = opencode ]; then
    read -r now ran <<<"$(field "$address" 'select(.foreground.pid != null and .turn != null) | "\(.foreground.pid) \(.turn)"')"
    [ "$now" = "$shell" ] || fail "the shell and its turn couldn't be verified, so nothing was typed"
    [ "$ran" -le $((turn + 1)) ] || fail "$stale"
  fi
  # As a person would type it, so hc doesn't mark it as another agent's words.
  env -u HC_TERMINAL_ID hc send "$address" "$line" >/dev/null 2>&1 </dev/null || fail "$gone, but \"$line\" couldn't be typed in its tab"
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30; do
    sleep 1
    now=$(field "$address" .foreground.pid)
    [ -n "$now" ] && [ "$now" != "$shell" ] || continue
    if [ -n "$session" ]; then
      opencode api session.prompt --param "sessionID=$session" -d "$(jq -n --arg t "I want HQ mode on. The board is at $state/board.md." '{text: $t, skills: [{id: "hq"}]}')" >/dev/null 2>&1 </dev/null ||
        fail "HQ restarted, but its first message didn't go, so type /hq in its tab"
    fi
    log "restarted with: $line"
    rm -f "$marker"
    exit 0
  done
  fail "$gone, and \"$line\" didn't start in its tab"
fi
# The account it's on stays, unless another is named.
claude=claude
case "${CLAUDE_CONFIG_DIR%[/\\]}" in *[/\\].claude2) claude=claude2 ;; esac
case "$#$1" in
  0) ;;
  1claude | 1claude2) [ -z "$OPENCODE_SESSION_ID" ] || stop "OpenCode has its own account, so there's none to name"; claude=$1 ;;
  *) stop "it takes nothing, claude or claude2" ;;
esac
command -v "$claude" >/dev/null 2>&1 || stop "$claude isn't on PATH, so run ./install.sh in the dotfiles repo"

me=$HC_TERMINAL_ID
[ -n "$me" ] && [ "$(field "$me" '.labels["tc.agent"]')" = hq ] || stop "this terminal isn't HQ's"
pid=$(field "$me" .foreground.pid)
[ -n "$pid" ] || stop "hc didn't say what runs here"
where="in this tab"
if [ "$pid" = "$(field "$me" .pid)" ]; then
  [ -z "$OPENCODE_SESSION_ID" ] || stop "no shell runs under HQ here, so nothing would be left to start it in. Use the successor session in pickup.md"
  where="in a new tab, and this session becomes hq-old,"
fi
[ -n "$(find "$state/board.md" -mmin -15 2>/dev/null)" ] && grep -q '^## Handoff' "$state/board.md" || stop "the board has no handoff note, or hasn't changed in 15 minutes. Write the note first"
# A wait that was just stopped leaves programs that end by themselves within seconds.
for _ in 1 2 3 4 5 6 7; do
  waits=$(bash "$here/hq-waits.sh" "$pid" 2>/dev/null)
  [ "${waits:-0}" != 0 ] || break
  sleep 2
done
[ "${waits:-0}" = 0 ] || stop "your background wait still runs. Stop it first, since closing would ask about it"

session=""
if [ -n "$OPENCODE_SESSION_ID" ]; then
  app=opencode
  # A new session on the same model, in the same folder.
  body=$(opencode api session.get --param "sessionID=$OPENCODE_SESSION_ID" 2>/dev/null </dev/null | jq -c '.data | {model, location: {directory: .location.directory}} | select(.model.id != null and .location.directory != null)' 2>/dev/null | tr -d '\r')
  [ -n "$body" ] || stop "OpenCode didn't say which model this session is on"
  session=$(opencode api session.create -d "$body" 2>/dev/null </dev/null | jq -r '.data.id // empty' 2>/dev/null | tr -d '\r')
  [ -n "$session" ] || stop "OpenCode made no new session"
  line="opencode mini -s $session"
else
  app=claude
  # The model it was started with. One picked since is saved as the default,
  # unless this is there.
  flags=$(hc get "$me" --json 2>/dev/null </dev/null | jq -r '.foreground.argv // [] | . as $a
    | [range(0; length) | select($a[.] == "--model") | "\($a[.]) \($a[. + 1] // "")" | select(test("^--[a-z]+ [][A-Za-z0-9._:/-]+$")) | sub(" (?<v>.*[[].*)$"; " \u0027\(.v)\u0027")] | join(" ")' | tr -d '\r')
  # HQ runs on high. The status line's label says what it runs on now, so an
  # effort Tommy picked by hand stays. Medium counts as picked only where HQ was
  # started on an effort, since with none it's only the saved default.
  given=$(field "$me" '.foreground.argv // [] | (index("--effort") // empty) as $i | .[$i + 1] | strings | select(test("^[a-z]+$"))')
  effort=$(field "$me" .labels.effort)
  case "$effort" in low | medium | high | xhigh | max) ;; *) effort=$given ;; esac
  [ -n "$effort" ] && [ "$effort$given" != medium ] || effort=high
  # Git Bash would turn /hq into a Windows path.
  first=/hq
  case "$(field "$me" '.argv[0]')" in *bash* | sh | */sh) [ -z "$WINDIR" ] || first=//hq ;; esac
  line="$claude --name hq${flags:+ $flags} --effort $effort $first"
  # The variable can be set in the tab's own shell, where plain claude would stay on the account it's leaving.
  if [ "$1" = claude ] && [ -n "$CLAUDE_CONFIG_DIR" ]; then
    case "$(field "$me" '.argv[0]')" in
      *pwsh* | *powershell*) line="\$env:CLAUDE_CONFIG_DIR = \$null; $line" ;;
      *) line="unset CLAUDE_CONFIG_DIR; $line" ;;
    esac
  fi
fi

turn=$(field "$me" .turn)
turn=${turn:-0}
: >"$marker"
bash=$BASH script="$here/restart.sh"
[ -z "$WINDIR" ] || { bash=$(cygpath -m "$BASH") script=$(cygpath -m "$script"); }
MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' hc run --bg --json --no-parent --no-notify --rm --name hq-restart \
  "$bash" "$script" --now "$me" "$pid" "$turn" "$app" "$line" ${session:+"$session"} >/dev/null 2>&1 </dev/null || { rm -f "$marker"; stop "hc didn't start the helper, so nothing changed"; }
if [ "$app" = opencode ]; then
  echo "After this turn ends, type /exit in HQ within ten minutes when its input is empty. The helper then starts: $line. Start no wait before then."
else
  echo "HQ restarts $where as soon as this turn ends, with: $line. Start no wait before then."
fi
