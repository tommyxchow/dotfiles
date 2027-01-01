#!/usr/bin/env bash
# For hq: starts HQ afresh in its own terminal, in one step, so an installed
# update is used and nobody types a name by hand (one came out as hqv,
# 2026-12-22). The workers are children of the terminal, so they stay.
# An HQ that runs straight in its terminal, with no shell to go back to, is
# renamed hq-old instead, and the new one starts in a tab of its own, so two are
# never named hq. The new one ends the old, as step 1 of pickup.md says.
# It must stay portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   restart.sh --why <asked | update | quiet | account>
#                   check that HQ can go, then leave a helper that restarts it
#                   once its turn ends. A restart takes a reason, since a long
#                   chat alone is none: compaction handles it
#   restart.sh --why <reason> [claude | claude2] [model] [effort]
#                   the same, on that account, model or effort, in any order. What
#                   isn't named stays as it is now. A model is a short name like
#                   opus, or a full one like claude-opus-5-6, which is tried first
#   restart.sh --now <its id> <address> <app's pid> <its turn> <program> <what to start> [OpenCode session]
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
# It holds the newest helper's id, so an older one leaves the restart to that,
# then the file of HQ's conversation and when the handoff note was written.
marker="$state/restarting"
# came_in <conversation> <time>: whether a message stands in it after the first thing
# from that time on, which is the saving of the note itself. It goes by place, since
# one sent while HQ writes the note shows up after it with an earlier time. Claude Code
# notes each at once, also one still waiting its turn, so this is certain once HQ has
# closed. News of a background task and a summary of the conversation are no messages.
came_in() {
  [ -f "$1" ] && grep -aE '"type":"(user|queue-operation|attachment)"' "$1" | tail -n 500 | jq -Rse --arg since "$2" '
    def words: if type == "array" then map(select(.type != "tool_result") | .text // "a picture") | join(" ") else . // "" | tostring end;
    def said: if .isMeta == true or .isCompactSummary == true then ""
      elif .type == "user" then .message.content | words
      elif .type == "queue-operation" then if .operation == "enqueue" then .content | words else "" end
      elif .attachment.type == "queued_command" then .attachment.prompt | words else "" end;
    [split("\n")[] | fromjson?] | (map((.timestamp // "")[0:19] >= $since) | index(true)) as $from
    | $from != null and any(.[$from:][]; (try said catch "") | . != "" and (startswith("<task-notification>") | not))' >/dev/null 2>&1
}

if [ "$1" = --now ]; then
  id=$2 address=$3 pid=$4 turn=$5 app=$6 line=$7 session=$8
  shell=$(field "$address" .pid)
  born=$(field "$address" .created_ms)
  { read -r now; read -r talk; read -r since; } <"$marker" 2>/dev/null
  log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $1" >>"$state/restart.log"; }
  # Leaves the restart to a newer helper, when HQ has run this again.
  mine() { [ "$(head -n 1 "$marker" 2>/dev/null)" = "$id" ] || { log "left to a newer restart"; exit 0; }; }
  # Says once in the log what holds it up.
  held=""
  [ "$app" != claude ] || [ -f "$talk" ] || log "HQ's conversation wasn't found, so only its turns are counted"
  hold() { [ "$held" = "$1" ] || log "waiting: $1"; held=$1; }
  next="Start your background wait again, then try once more or tell the user."
  # Tells HQ, or Activity when HQ is gone or a message to it could send words left in its input.
  fail() {
    mine
    log "stopped: $1"
    # An old HQ already renamed is HQ again, unless something runs in the new tab.
    if [ -n "$old" ] && [ -n "$shell" ] && [ "$(field "$address" .foreground.pid)" = "$shell" ]; then
      log "leaving $address open because its shell may have a draft"
      address=$old
      born=$old_born
      mine
      hc label "$address" tc.agent=hq herdr.pinned=1 >/dev/null 2>&1
      # It takes its name back once it has answered what came in.
      for ((i = 0; i < 300; i++)); do
        mine
        case "$(field "$address" .status.state)" in idle | done) break ;; esac
        sleep 1
      done
      mine
      [ "$(QUIT_CREATED="$born" bash "$here/quit.sh" --rename "$address" hq)" = renamed ] || log "it couldn't be named hq again"
    fi
    if [ "$app" = claude ] && [ -n "$born" ] && looked=$(bash "$here/quit.sh" --look "$address" 2>/dev/null) && [ -z "$looked" ] &&
        [ "$(field "$address" 'select(.state == "live" and .status.app == "claude-code") | "\(.created_ms) \(.foreground.pid)"')" = "$born $pid" ]; then
      mine
      rm -f "$marker"
      hc send "$address" "restart.sh stopped, so you're still the old HQ: $1. $next" >/dev/null 2>&1 </dev/null
    else
      mine
      rm -f "$marker"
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
  update="Put that message and what you did about it in the note, run the same restart.sh command again and end the turn. Nobody has to be asked."
  # Whether the note misses something: a message came in after it, or a turn ran
  # after the one that asked for this, or hc won't say. late <address> [turns of its own]
  late() {
    ! came_in "$talk" "$since" || return 0
    for _ in 1 2 3; do
      ran=$(field "$1" .turn)
      [ -z "$ran" ] || break
      sleep 0.4
    done
    [ "${ran:-999999}" -gt $((turn + 1 + ${2:-0})) ]
  }
  while :; do
    mine
    [ "$(date +%s)" -lt "$end" ] || fail "$said"
    now=$(field "$address" .foreground.pid)
    # It closed, whether by this or by hand.
    [ -z "$stays" ] && [ "$now" = "$shell" ] && break
    [ "$now" = "$pid" ] || { sleep 0.4; continue; }
    case "$(field "$address" .status.state)" in idle | done) ;; *) sleep 0.4; continue ;; esac
    # The turn that asked for this counts once it ends. One after it isn't in the handoff.
    if late "$address"; then
      next=$update
      fail "$stale"
    fi
    if [ -n "$stays" ]; then
      # The new tab first, so a failure leaves HQ as it was.
      space=$(field "$address" '.labels["herdr.space"]')
      new=$(env -u HC_TERMINAL_ID hc run --bg --json --no-parent --no-notify --cwd "$(field "$address" .cwd)" ${space:+--label "herdr.space=$space"} \
        2>/dev/null </dev/null | jq -r '.address // empty' 2>/dev/null | tr -d '\r')
      [ -n "$new" ] || fail "hc opened no tab for the new HQ"
      new_born=$(field "$new" .created_ms)
      how=$(QUIT_CREATED="$born" bash "$here/quit.sh" --rename "$address" hq-old)
      if [ "$how" != renamed ]; then
        log "leaving $new open because its shell may have a draft"
        # The next look says why.
        [ "$how" != moved ] || fail "$stale"
        fail "it couldn't be renamed hq-old, so words may wait in its input"
      fi
      hc label "$address" tc.agent=hq-retired herdr.pinned= >/dev/null 2>&1
      old=$address old_born=$born address=$new born=$new_born shell=$(field "$new" .pid) gone="the old HQ is hq-old now"
      # The rename itself counts as a turn (seen 2026-12-27).
      ! late "$old" 1 || { next=$update; fail "$stale"; }
      # Git Bash would turn /hq into a Windows path.
      case "$WINDIR $(field "$new" '.argv[0]')" in ?*" "*bash*) line="${line% /hq} //hq" ;; esac
      break
    fi
    said="it didn't close, so words may wait in its input"
    if [ "$app" = claude ]; then
      how=$(QUIT_CREATED="$born" bash "$here/quit.sh" --to-shell "$address" 20) || sleep 2
      case "$how" in typed) hold "words are in its input" ;; stayed) hold "it didn't close on /exit" ;; esac
      [ "$how" != asked ] || fail "Claude Code asked about background work that still runs, and Escape closed that question. Delete your scheduled checks (CronList, CronDelete) and stop your background tasks"
    else
      # Mini's Ctrl+C can clear the whole draft. Only the user exits OpenCode.
      said="OpenCode didn't return to its shell in ten minutes"
      sleep 1
    fi
  done
  if [ "$app" = opencode ]; then
    sleep 1
    read -r now ran <<<"$(field "$address" 'select(.foreground.pid != null and .turn != null) | "\(.foreground.pid) \(.turn)"')"
    [ "$now" = "$shell" ] || fail "the shell and its turn couldn't be verified, so nothing was typed"
    [ "$ran" -le $((turn + 1)) ] || fail "$stale"
    hc label "$address" tc.session= model= effort= ctx= ctxhigh= >/dev/null 2>&1 ||
      fail "the old OpenCode session labels couldn't be cleared, so nothing was typed"
  elif [ -z "$old" ]; then
    # /exit itself is no turn and no message. Its conversation has what came in, so that one goes on.
    ! late "$address" || fail "$stale, and HQ has closed. Type claude --resume in its tab, or claude2 --resume on the second account, and pick the last one"
  fi
  # As a person would type it, so hc doesn't mark it as another agent's words.
  for try in {1..11}; do
    mine
    prompt=$(hc read "$address" 2>/dev/null </dev/null) || prompt=""
    prompt=${prompt##*$'\n'} prompt=${prompt%$'\r'}
    [[ "$prompt" =~ ^(PS\ [^>]*\>|[$%❯]|[^[:space:]@]+@[^[:space:]@]+\ [^%]+\ %)\ ?$ ]] && break
    [ "$try" != 11 ] || fail "couldn't confirm an empty shell prompt in five seconds, so nothing was typed"
    sleep 0.5
  done
  [ -n "$born" ] && [ -n "$shell" ] && [ "$(field "$address" 'select(.state == "live" and .foreground.pid == .pid) | "\(.created_ms) \(.pid)"')" = "$born $shell" ] ||
    fail "the shell changed or couldn't be identified, so nothing was typed"
  mine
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
    mine
    rm -f "$marker"
    exit 0
  done
  fail "$gone, and \"$line\" didn't start in its tab"
fi
case "$1 $2" in
  "--why asked" | "--why update" | "--why quiet" | "--why account") shift 2 ;;
  *) stop "say why, as --why asked, update, quiet or account. A long chat isn't a reason, since compaction handles it" ;;
esac
# What isn't named stays: the account, the model and the effort.
claude=claude account="" model="" effort=""
case "${CLAUDE_CONFIG_DIR%[/\\]}" in *[/\\].claude2) claude=claude2 ;; esac
[ "$#" = 0 ] || [ -z "$OPENCODE_SESSION_ID" ] || stop "OpenCode has its own account and models, so there's none to name"
# once <what was named before> <what kind>
once() { [ -z "$1" ] || stop "two $2 are named, so say which one"; }
for word in "$@"; do
  case "$word" in
    claude | claude2) once "$account" accounts; account=$word claude=$word ;;
    low | medium | high | xhigh | max) once "$effort" efforts; effort=$word ;;
    *)
      # The short names of code.claude.com/docs/en/model-config.
      case "$word" in *[!][A-Za-z0-9.-]*) stop "that is no account, model or effort" ;; esac
      printf '%s\n' "$word" | grep -qE '^((fable|opus|sonnet|haiku|best|opusplan|default)|claude-(fable|opus|sonnet|haiku)-[a-z0-9.-]+)(\[1m\])?$' ||
        stop "$word is no account, model or effort. It takes claude or claude2, a model like fable, opus, sonnet, haiku or claude-opus-5-6, and low, medium, high, xhigh or max"
      once "$model" models
      model=$word ;;
  esac
done
[ -n "$OPENCODE_SESSION_ID" ] || command -v "$claude" >/dev/null 2>&1 || stop "$claude isn't on PATH, so run ./install.sh in the dotfiles repo"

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
talk=$(find "$HOME/.claude/projects/" -maxdepth 2 -name "${CLAUDE_CODE_SESSION_ID:-none}.jsonl" 2>/dev/null | head -n 1)
since=$(jq -rn --argjson at "$(stat -c %Y "$state/board.md" 2>/dev/null || stat -f %m "$state/board.md")" '$at | todate[0:19]' | tr -d '\r')
[ -n "$OPENCODE_SESSION_ID" ] || ! came_in "$talk" "$since" || stop "a message came in after the handoff note. Put it and what you did about it in the note, then run this again"
# A wait that was just stopped leaves programs that end by themselves within seconds.
for _ in 1 2 3 4 5 6 7; do
  waits=$(bash "$here/hq-waits.sh" "$pid" 2>/dev/null)
  [ "${waits:-0}" != 0 ] || break
  sleep 2
done
[ "${waits:-0}" = 0 ] || stop "your background wait still runs. Stop it first, since closing would ask about it"

# Claude Code starts on a full name that doesn't exist, and only its first answer
# fails, so one is tried on that account. It takes about ten seconds.
case "$model" in claude-*)
  # Plain claude stays on the account HQ is leaving while its folder is set.
  said=$(cd "$HOME" && { [ "$account" != claude ] || unset CLAUDE_CONFIG_DIR; } && "$claude" -p --model "$model" --effort low --tools "" --strict-mcp-config --no-session-persistence --settings '{"disableAllHooks":true}' "Reply with ok" 2>&1 </dev/null) ||
    stop "$model didn't answer on $claude, so nothing changed: $(printf '%s\n' "$said" | tail -n 1)" ;;
esac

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
  # The model it was started with, unless the status line's label shows another,
  # as after /model. One that fits what it was started with stays as it was
  # written, so a short name goes on to the newest of its family. With none
  # written, that's the short name of what it runs on.
  if [ -z "$model" ]; then
    model=$(field "$me" '.foreground.argv // [] | (index("--model") // empty) as $i | .[$i + 1] | strings | select(test("^[][A-Za-z0-9._:/-]+$"))')
    now=$(field "$me" .labels.model | tr 'A-Z.' 'a-z-' | grep -E '^(fable|opus|sonnet|haiku) [0-9-]+$')
    family=${now% *} full="claude-${now% *}-${now#* }"
    if [ -n "$now" ]; then
      case "${model%"[1m]"}" in
        "" | default) model=$family ;;
        "$family" | "$full" | "$full"-20[0-9][0-9][0-9][0-9][0-9][0-9]) ;;
        best | opusplan) case "$model $family" in *" opus" | "opusplan"*" sonnet") ;; *) model=$full ;; esac ;;
        *) model=$full ;;
      esac
    fi
  fi
  case "$model" in *[[]*) model="'$model'" ;; esac
  # HQ runs on high. The status line's label says what it runs on now, so an
  # effort Tommy picked by hand stays. Medium counts as picked only where HQ was
  # started on an effort, since with none it's only the saved default.
  given=$(field "$me" '.foreground.argv // [] | (index("--effort") // empty) as $i | .[$i + 1] | strings | select(test("^[a-z]+$"))')
  if [ -z "$effort" ]; then
    effort=$(field "$me" .labels.effort)
    case "$effort" in low | medium | high | xhigh | max) ;; *) effort=$given ;; esac
    [ -n "$effort" ] && [ "$effort$given" != medium ] || effort=high
  fi
  # Git Bash would turn /hq into a Windows path.
  first=/hq
  case "$(field "$me" '.argv[0]')" in *bash* | sh | */sh) [ -z "$WINDIR" ] || first=//hq ;; esac
  line="$claude --name hq${model:+ --model $model} --effort $effort $first"
  # The variable can be set in the tab's own shell, where plain claude would stay on the account it's leaving.
  if [ "$account" = claude ] && [ -n "$CLAUDE_CONFIG_DIR" ]; then
    case "$(field "$me" '.argv[0]')" in
      *pwsh* | *powershell*) line="\$env:CLAUDE_CONFIG_DIR = \$null; $line" ;;
      *) line="unset CLAUDE_CONFIG_DIR; $line" ;;
    esac
  fi
fi

turn=$(field "$me" .turn)
turn=${turn:-0}
id="$$-$(date +%s)"
printf '%s\n' "$id" "$talk" "$since" >"$marker.new" && mv -f "$marker.new" "$marker"
bash=$BASH script="$here/restart.sh"
[ -z "$WINDIR" ] || { bash=$(cygpath -m "$BASH") script=$(cygpath -m "$script"); }
MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' hc run --bg --json --no-parent --no-notify --rm --name hq-restart \
  "$bash" "$script" --now "$id" "$me" "$pid" "$turn" "$app" "$line" ${session:+"$session"} >/dev/null 2>&1 </dev/null || { rm -f "$marker"; stop "hc didn't start the helper, so nothing changed"; }
if [ "$app" = opencode ]; then
  echo "After this turn ends, type /exit in HQ within ten minutes when its input is empty. The helper then starts: $line. Start no wait before then."
else
  echo "HQ restarts $where as soon as this turn ends, with: $line. Start no wait before then."
fi
