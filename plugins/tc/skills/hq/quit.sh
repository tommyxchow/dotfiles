#!/usr/bin/env bash
# For hq: ends a terminal the way that lets a Claude Code session archive
# itself. A Claude Code session that quits on /exit closes its Remote Control
# session, so it leaves the claude.ai session list; one ended with hc kill, or
# that crashed, stays there under its name (tried 2026-12-22). So for an idle or
# done Claude Code session this types /exit and waits for its process to exit,
# and checks again before falling back to hc kill. Only an idle agent with a
# readable prompt or a verified direct dev server can be stopped.
# A Claude Code session it killed is then taken off the list with --unlist, by a
# helper this doesn't wait for.
# It never runs hc rm or notes the address in ended; the caller does both,
# noting it first so hq's wait doesn't take the exit for news.
# It must stay portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   quit.sh [--unless-moved <turn>] <address> [seconds, default 15]
#   quit.sh --look <address>
#   quit.sh --to-shell <address> [seconds]
#   quit.sh --rename <address> <new name>
#   quit.sh --unlist <session id>
#   quit.sh --old-hqs
#
# Prints "exited" when the session quit on /exit, else "killed", or "stayed" with 3
# for one that's still there with an empty input after /exit, which is left open.
#
# Words someone left unsent in a Claude Code or OpenCode session's input would go
# out with /exit, or be lost to hc kill, so a session with any is left open: this
# prints "typed" and exits 3. Such a session ends only once its input was seen
# empty. One that can't be read is left as "typed" too, however this is run,
# since a menu, a prompt or an editor it opened can hide a draft. A draft put away
# with Ctrl+S in Claude Code counts too, though its box is empty. --look only
# says so, and exits 0 for an empty agent prompt or a terminal known to be gone.
#
# --to-shell is for restart.sh: the session quits and the shell it was started
# from stays, so nothing is ever killed. It prints "exited" once the session is
# gone, or "stayed" and exits 3. When Claude Code asks about background work in
# place of quitting, Escape closes that and this prints "asked" and exits 3.
#
# --rename types /rename the same careful way, and never ends anything. It prints
# "renamed" once Claude Code lists the new name, else "typed" or "stayed" with 3.
# Both print "moved", with 3, when a message starts a turn before Enter.
#
# --unlist takes a session that was killed or crashed off the claude.ai list: it
# resumes it, which connects it to the same entry there, and quits it on /exit.
# It goes by ended-<its name> from then on, so no message meant for its old name
# reaches it and /resume still finds it. A job that died with it can start a turn as
# it opens, so it has no tools to act with. It prints "unlisted", or why not with
# exit 1, and notes that in ~/.local/state/hq/unlist.log, since the helper has no reader.
#
# --old-hqs does that, one at a time, for every session of the last week that has ended, was on the list
# and is still called hq, so only the live HQ has the name. pickup.sh starts it, for those a restart
# didn't rename: ones closed with the PC, left at a usage limit, or killed.
#
# finished-workers.sh passes --unless-moved, since it ends workers without
# asking and spends seconds stopping their leftovers first, when a message can
# start one on a new turn. Then an agent that is at work, at a turn other than
# <turn>, or can't be read is left alone: this prints "moved" and exits 3. It
# checks again right before any hc kill, since a message can reach the session
# while /exit waits.
# hc starts the --unlist helper with no login shell, so Git Bash's own tools aren't on its path.
command -v dirname >/dev/null 2>&1 || PATH="/usr/bin:$PATH"
here="$(cd "$(dirname "$0")" && pwd -P)"
turn="" look="" pid="" shell="" claude="" command=/exit
cr=$'\r'
pid_now() {
  local now
  now=$(hc get "$address" --json 2>/dev/null | jq -r '.foreground.pid // empty')
  printf '%s\n' "${now%$cr}"
}
# Check both lists before resuming a chat. If either lookup fails, don't risk opening it twice.
agents() (
  unset CLAUDE_CONFIG_DIR
  local main second
  main=$(claude agents --json </dev/null) && [ -n "$main" ] || return 1
  if [ -d "$HOME/.claude2/sessions" ] && ! [ "$HOME/.claude2/sessions" -ef "$HOME/.claude/sessions" ]; then
    export CLAUDE_CONFIG_DIR="$HOME/.claude2"
    [ -z "$WINDIR" ] || CLAUDE_CONFIG_DIR=$(cygpath -w "$CLAUDE_CONFIG_DIR")
    second=$(claude agents --json </dev/null) && [ -n "$second" ] || return 1
  fi
  printf '%s\n' "$main" "$second" | jq -s 'select(all(.[]; type == "array")) | add'
)
# The id of the live Claude Code session whose process is $1.
session_of() { agents 2>/dev/null | jq -r --arg p "$1" '[.[] | select((.pid | tostring) == $p) | .sessionId] | unique | select(length == 1) | .[0] // empty' 2>/dev/null | tr -d '\r'; }
name_of() { claude agents --json 2>/dev/null </dev/null | jq -r --arg p "$1" '.[] | select((.pid | tostring) == $p) | .name // empty' 2>/dev/null | tr -d '\r'; }

# Whether process $1 is connected to an entry on the claude.ai list, as Claude Code
# notes in a file of its own.
listed() {
  local file
  case "$1" in "" | *[!0-9]*) return 1 ;; esac
  for file in "$HOME"/.claude{,2}/sessions/"$1.json"; do
    [ -f "$file" ] && jq -e --arg id "$2" '.sessionId == $id and ((.bridgeSessionId // "") != "")' "$file" >/dev/null 2>&1 && return 0
  done
  return 1
}

# Reads the words waiting in the input of a Claude Code or OpenCode session into $words, as the
# sidebar does. Fails when nothing proves what they are, with 4 for Claude Code's
# question before it quits and 5 for an editor it opened. With 6 a draft is put away
# besides those words, and with 7 that can't be told.
read_words() {
  local paint watch size part status=1 LC_ALL=C
  words=""
  [ "$app" != hidden ] || return 1
  paint=$(mktemp) || return 1
  hc attach --observe "$address" >"$paint" 2>/dev/null </dev/null &
  watch=$!
  # It paints the whole screen at once and then watches on, so the first picture
  # tells it. Until all of that is there, 3, it's looked at for about five seconds.
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16; do
    sleep 0.2
    # One that ended by itself has nothing more to show.
    kill -0 "$watch" 2>/dev/null || watch=""
    size=0
    # A zero byte would end a read early.
    while IFS= read -r -d '' part || [ -n "$part" ]; do size=$((size + ${#part} + 1)); done <"$paint"
    if [ "$size" -gt 0 ]; then
      words=$(node "$here/../../../../herdr-app/mods/tc-side/finish.mjs" typed "$app" "$command" <"$paint" 2>/dev/null)
      status=$?
      [ "$status" = 3 ] || break
    fi
    [ -n "$watch" ] || break
  done
  [ -z "$watch" ] || { kill "$watch" 2>/dev/null; wait "$watch" 2>/dev/null; }
  rm -f "$paint"
  return "$status"
}

if [ "$1" = --unlist ]; then
  id=$2
  end() {
    mkdir -p "$HOME/.local/state/hq" && echo "$(date '+%Y-%m-%d %H:%M:%S') $id $1" >>"$HOME/.local/state/hq/unlist.log"
    echo "$1"
    [ "$1" = unlisted ]
    exit
  }
  case "$id" in "" | *[!0-9a-f-]*) echo "usage: quit.sh --unlist <session id>" >&2; exit 2 ;; esac
  # A session open twice would write one transcript from both. One just killed
  # can take a moment to be gone.
  for _ in 1 2 3 4 5; do
    live=$(agents 2>/dev/null | jq -r --arg s "$id" 'any(.[]; .sessionId == $s)' 2>/dev/null | tr -d '\r')
    [ "$live" = true ] || break
    sleep 1
  done
  [ "$live" = false ] || end "not unlisted: it still runs, or Claude Code didn't say"
  # From this repo, whose folder is trusted; the session's own may be gone.
  folder="$(cd "$here/../../../.." && { pwd -W 2>/dev/null || pwd; })"
  # On the account it was on, not HQ's. Both keep their conversations in one place
  # (docs/accounts.md), and each notes there which account it's on, the last one last.
  org=$(cat "$HOME"/.claude/projects/*/"$id".jsonl 2>/dev/null | grep '"type":"credential_org"' | tail -1 | jq -r '.attachment.organizationUuid // empty' 2>/dev/null | tr -d '\r')
  unset CLAUDE_CONFIG_DIR
  if [ -n "$org" ] && [ "$org" = "$(jq -r '.oauthAccount.organizationUuid // empty' "$HOME/.claude2/.claude.json" 2>/dev/null | tr -d '\r')" ]; then
    export CLAUDE_CONFIG_DIR="$HOME/.claude2"
    [ -z "$WINDIR" ] || CLAUDE_CONFIG_DIR=$(cygpath -w "$CLAUDE_CONFIG_DIR")
  fi
  # hc run alone drops the account, as run-as.mjs says.
  hc_run() {
    if [ -z "$CLAUDE_CONFIG_DIR" ]; then hc run "$@"; return; fi
    local script="$here/run-as.mjs"
    [ -z "$WINDIR" ] || script=$(cygpath -m "$script")
    node "$script" "$@"
  }
  name=$(cat "$HOME"/.claude/projects/*/"$id".jsonl 2>/dev/null | grep '^{"type":"agent-name"' | tail -1 | jq -r '.agentName // empty' 2>/dev/null | tr -d '\r')
  name=${name#ended-}
  address=$(hc_run --bg --json --no-parent --no-notify --cwd "$folder" claude --resume "$id" --name "ended-${name:-${id%%-*}}" --tools "" --strict-mcp-config --no-chrome --settings '{"autoContinueAtUsageLimit":false,"remoteControlAtStartup":true}' 2>/dev/null </dev/null | jq -r '.address // empty' 2>/dev/null | tr -d '\r')
  [ -n "$address" ] || end "not unlisted: hc didn't start it"
  # Quitting before it has connected would leave the entry.
  born=$(hc get "$address" --json | jq -er 'select(.created_ms > 0) | .created_ms' | tr -d '\r')
  [ -n "$born" ] || end "not unlisted: couldn't identify $address, so it stays"
  tries=60 connected=""
  while [ "$tries" -gt 0 ]; do
    sleep 0.5
    tries=$((tries - 1))
    pid=$(pid_now)
    listed "$pid" "$id" || continue
    [ "$(hc get "$address" --json 2>/dev/null | jq -r '.status.state // empty' | tr -d '\r')" = idle ] || continue
    sleep 2
    connected=1
    break
  done
  how=$(QUIT_CREATED="$born" QUIT_NO_UNLIST=exit-only bash "$here/quit.sh" "$address")
  [ "$how" = exited ] && hc get "$address" --json 2>/dev/null | jq -e --arg born "$born" '.state == "finished" and (.created_ms|tostring)==$born' >/dev/null ||
    end "not unlisted: couldn't confirm a clean exit, so $address stays"
  hc rm "$address" >/dev/null 2>&1 || end "not unlisted: couldn't remove $address"
  [ -n "$connected" ] || end "not unlisted: $address never connected and has exited"
  end unlisted
elif [ "$1" = --old-hqs ]; then
  # The live one is among them, so an empty answer is no answer.
  live=$(agents 2>/dev/null | jq -r '.[].sessionId' 2>/dev/null | tr -d '\r')
  [ -n "$live" ] || exit 1
  find "$HOME/.claude/projects" -maxdepth 2 -name '*.jsonl' -mtime -7 -exec grep -l '^{"type":"agent-name","agentName":"hq"' {} + 2>/dev/null |
    while IFS= read -r file; do
      id=${file##*/}
      id=${id%.jsonl}
      case "$live" in *"$id"*) continue ;; esac
      # Its last name is the one it has, and only one that was connected is on the list.
      [ "$(grep '^{"type":"agent-name"' "$file" | tail -1 | jq -r '.agentName // empty' | tr -d '\r')" = hq ] || continue
      # An entry given up is noted with an empty id, as /clear does.
      [ -n "$(grep '^{"type":"bridge-session"' "$file" | tail -1 | jq -r '.bridgeSessionId // empty' | tr -d '\r')" ] || continue
      bash "$here/quit.sh" --unlist "$id" </dev/null
    done
  exit 0
elif [ "$1" = --rename ]; then
  address=$2 new=$3
  case "$new" in "" | *[!a-z0-9-]*) echo "usage: quit.sh --rename <address> <new name, a lowercase slug>" >&2; exit 2 ;; esac
  pid=$(pid_now)
  [ -n "$pid" ] || { echo stayed; exit 3; }
  command="/rename $new"
  set -- "$address"
elif [ "$1" = --look ]; then
  look=1
  shift
elif [ "$1" = --look-turn ]; then
  look=turn turn=$2
  shift 2
elif [ "$1" = --to-shell ]; then
  shift
  address=$1
  pid=$(pid_now)
  shell=$(hc get "$address" --json 2>/dev/null | jq -r '.pid // empty' | tr -d '\r')
  [ -n "$pid" ] && [ -n "$shell" ] || { echo stayed; exit 3; }
elif [ "$1" = --unless-moved ]; then
  turn=$2
  [ -n "$turn" ] || { echo "usage: quit.sh --unless-moved <turn> <address> [seconds]" >&2; exit 2; }
  shift 2
fi
address=$1
deadline=${2:-15}
[ -n "$address" ] || { echo "usage: quit.sh [--look | --unless-moved <turn>] <address> [seconds]" >&2; exit 2; }

# Reads the terminal once into $app and $state, empty when it can't be. With
# --unless-moved it stops the script when the agent moved or can't be read.
# Herdr can name no agent for a live OpenCode, like while an editor it opened is
# in front, and a draft can be behind that. Its app is then "hidden".
identity=""
read_it() {
  local live now json again seen
  for again in 1 0; do
    json=$(hc get "$address" --json 2>&1) && break
    # One that's gone has nothing to lose. Any other failure says nothing about its words.
    if jq -se 'length == 1 and .[0].error.kind == "not_found"' <<<"$json" >/dev/null 2>&1; then
      echo exited
      exit 0
    fi
    [ -z "$turn" ] || leave_typed
    [ "$again" = 1 ] || leave_typed
    sleep 0.3
  done
  read -r state live now app <<<"$(printf '%s' "$json" |
    jq -r '[.status.state, .state, .turn, (.status.app // if (.state // "live") == "live" and
      ([.argv, .foreground.argv | arrays | map(strings | select(test("(^|[\\\\/])env([.]exe)?$|^[A-Za-z0-9_]+="; "i") | not))] |
        any((.[0] // "" | test("(^|[\\\\/])opencode([.]exe)?$"; "i")) and (.[1] | IN("serve", "run", "api") | not))) then "hidden" else null end)
      ] | map(. // "-") | join(" ")' 2>/dev/null)"
  app=${app%$cr} app=${app#-} state=${state#-}
  # It may have quit since the last look, and a terminal that has shows no status.
  case "$live" in live) ;; finished) echo exited; exit 0 ;; *) leave_typed ;; esac
  if [ "$look" = 1 ]; then has_input || leave_typed; return 0; fi
  seen=$(jq -cer --arg born "$QUIT_CREATED" --arg root "$QUIT_PID" --arg shell "$shell" '
    select(.state == "live" and (.pid > 0) and (.created_ms > 0) and (.foreground.pid > 0)
      and ($born == "" or (.created_ms|tostring) == $born) and ($root == "" or (.pid|tostring) == $root)
      and (.turn != null) and ($shell != "" or ([(.records // {})[] | select(.state == "working")] | length) == 0))
    | [.pid,.created_ms,.foreground.pid,.turn,.status.app,.labels["tc.session"],.parent,.argv]' <<<"$json" 2>/dev/null) || leave_typed
  if [ -n "$turn" ] && [ "$turn" != "$now" ]; then echo moved; exit 3; fi
  [ -n "$identity" ] || identity=$seen
  [ "$identity" = "$seen" ] || leave_typed
  if [ -n "$QUIT_PARENT" ]; then
    jq -e --arg parent "$QUIT_PARENT" '
      .parent == $parent and .status.state == null and
      (.argv[0] | strings | length > 0) and
      ([.argv[0], .foreground.argv[0]] | all(. == null or
        (test("(^|[\\\\/])(ba|da|z|k|fi|tc|c|nu)?sh(\\.exe)?$|(^|[\\\\/])(pwsh|powershell|cmd|wsl|env|vi|vim|nvim|emacs|nano|pico|hx|less|code|claude|opencode|codex)(\\.exe)?$";"i") | not)))' <<<"$json" >/dev/null || leave_typed
    return 0
  fi
  has_input || leave_typed
  [ -n "$turn" ] || turn=$now
  [ "$now" = "$turn" ] && { [ "$state" = idle ] || [ "$state" = done ]; } && return 0
  echo moved
  exit 3
}

# Its turn, and whether it's at work on one.
turn_now() { hc get "$address" --json 2>/dev/null | jq -r '"\(.turn) \(.status.state | if . == "idle" or . == "done" then "rests" else . end)"' 2>/dev/null | tr -d '\r'; }

has_input() { case "$app" in claude-code | opencode | hidden) ;; *) return 1 ;; esac; }

leave_typed() {
  echo typed
  exit 3
}

# Whether the Claude Code that got /exit has quit to the shell its terminal runs. It takes its own file away as it goes, and only that shell
# in front says that nobody started another one there.
has_file() { [ -f "$HOME/.claude/sessions/$1.json" ] || [ -f "$HOME/.claude2/sessions/$1.json" ]; }
is_gone() { case "$claude" in "" | none) return 1 ;; *) ! has_file "$claude" && [ "$(hc get "$address" --json 2>/dev/null | jq -r '.pid != null and .pid == .foreground.pid' | tr -d '\r')" = true ] ;; esac; }

kill_it() {
  [ "$QUIT_NO_UNLIST" != exit-only ] || { echo stayed; exit 3; }
  [ -z "$pid" ] || { echo stayed; exit 3; }
  local id="" current
  if [ "$app" = claude-code ] && [ -z "$QUIT_NO_UNLIST" ]; then
    current=$(pid_now)
    if has_file "$current"; then
      id=$(session_of "$current")
      listed "$current" "$id" || id=""
    fi
  fi
  # The look comes last, since the lookup above takes a second in which someone can type.
  if [ "$app" = opencode ] || [ "$app" = hidden ]; then
    read_words && [ -z "$words" ] || leave_typed
  elif [ "$app" = claude-code ]; then
    # Only Claude Code gets /exit from this script. After that its own question
    # can stand where its input was, which was empty then.
    if is_gone; then
      leave_typed
    else
      read_words
      case "$?$claude" in
        0) [ -z "$words" ] || leave_typed ;;
        # Still there without a question, it never got /exit: words typed right before Enter made it another command.
        0*)
          [ -z "$words" ] || [ "$words" = /exit ] || leave_typed
          echo stayed
          exit 3 ;;
        4?*) ;;
        *) leave_typed ;;
      esac
    fi
  fi
  read_it
  hc kill "$address" >/dev/null 2>&1 || { echo stayed; exit 3; }
  if [ -n "$id" ]; then
    local bash=$BASH script="$here/quit.sh"
    [ -z "$WINDIR" ] || { bash=$(cygpath -m "$BASH") script=$(cygpath -m "$script"); }
    MSYS_NO_PATHCONV=1 hc run --bg --json --no-parent --no-notify --rm "$bash" "$script" --unlist "$id" >/dev/null 2>&1 </dev/null
  fi
  echo killed
  exit 0
}

clear_input() {
  read_words
  local status=$?
  [ "$status" = 0 ] && [ -z "$words" ] && return 0
  [ "$QUIT_RESUME" = 1 ] && [ "$app" = claude-code ] && [ "$words" = /exit ] &&
    { [ "$status" = 0 ] || [ "$status" = 7 ]; }
}
[ -z "$pid" ] || began=$(turn_now)
if [ "$look" = 1 ] && [ -n "$QUIT_LOOK_APP" ]; then
  app=$QUIT_LOOK_APP
  has_input && clear_input || leave_typed
  exit 0
fi
read_it
if [ -n "$look" ]; then
  ! has_input || clear_input || leave_typed
  exit 0
fi
# Typed into a session mid-turn, /exit would wait in its queue or reach the
# turn as a message, so only an idle or done one gets it.
[ "$app" = claude-code ] || kill_it
[ "$state" = idle ] || [ "$state" = done ] || kill_it

# With --unless-moved nobody asked for this end, so a menu someone has open stays.
# One key per letter. Git Bash rewrites a lone / into a Windows path without MSYS_NO_PATHCONV.
keys="" rest=$command
while [ -n "$rest" ]; do
  key=${rest%"${rest#?}"} rest=${rest#?}
  [ "$key" != " " ] || key=space
  keys="$keys $key"
done
clear_input || leave_typed
if [ -z "$words" ]; then
  MSYS_NO_PATHCONV=1 hc keys "$address" $keys >/dev/null 2>&1 || kill_it
fi
# Enter sends whatever is in the box, so it's read once more, a few times over
# since the command is drawn a moment after it's typed. Esc closes the menu of
# commands, which covers what says that a draft is put away, and that can be done
# while the keys wait to go in. Not a space: with words typed after that it still
# quits. Esc would stop a turn that began meanwhile.
shut=""
for _ in 1 2 3 4 5 6 7 8; do
  read_words
  got=$?
  case "$got$command" in
    7"$words")
      [ -z "$shut" ] || continue
      read_it
      hc keys "$address" escape >/dev/null 2>&1
      shut=1 ;;
    ?"$words") break ;;
    ?"$words"*) ;;
    *) break ;;
  esac
done
if [ "$words" != "$command" ] || [ "$got" != 0 ]; then
  leave_typed
fi
# A message that came in meanwhile has HQ at work again, on what no handoff note has yet.
if [ -n "$pid" ] && [ "$(turn_now)" != "$began" ]; then
  echo moved
  exit 3
fi
read_words && [ "$words" = "$command" ] || leave_typed
read_it
now=none
if [ -z "$pid" ]; then
  now=$(jq -r '.[2]' <<<"$identity")
  now=${now%$cr}
  has_file "$now" || now=none
fi
hc keys "$address" enter >/dev/null 2>&1 || kill_it
# Set once it has been told to quit, as the program whose file `is_gone` looks for.
claude=$now

if [ "$command" != /exit ]; then
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    [ "$(name_of "$pid")" != "$new" ] || { echo renamed; exit 0; }
    sleep 0.5
  done
  echo stayed
  exit 3
fi

# The same words can stand in the chat, and then its input shows too. While it closes there's none either, so it's looked at twice.
asks() { [ "$(pid_now)" = "$pid" ] && hc read "$address" 2>/dev/null </dev/null | grep -q "Background work is running" && { read_words; case $? in 0 | 6 | 7) false ;; esac; }; }

# The terminal's state leaves live once its process exits, about a second
# after /exit when tried on 2026-12-13.
tries=$((deadline * 2))
while [ "$tries" -gt 0 ]; do
  if [ -n "$pid" ]; then
    [ "$(pid_now)" != "$shell" ] || { echo exited; exit 0; }
    if asks && sleep 1.5 && asks; then
      read_it
      hc keys "$address" escape >/dev/null 2>&1
      echo asked
      exit 3
    fi
  fi
  live=$(hc get "$address" --json 2>/dev/null | jq -r '.state // empty')
  live=${live%$cr}
  if [ -n "$live" ] && [ "$live" != live ]; then
    echo exited
    exit 0
  fi
  sleep 0.5
  tries=$((tries - 1))
done
kill_it
