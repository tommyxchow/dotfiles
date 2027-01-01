# What the finished-workers*.test.sh suites share: the fakes, the helpers that make a
# worker, and the checks every part ends with. It's split so the parts can run side by
# side, since each worker costs the script a few seconds on Windows.
#   finished-workers.test.sh         what a look says, and all --apply does to one it ends
#   finished-workers-asks.test.sh    the asks on Home it marks, and words left unsent
#   finished-workers-prs.test.sh     whose an open PR is
#   finished-workers-prs-pause.test.sh  pausing on one
#   finished-workers-shared.test.sh  worktrees two sessions share, and unpushed work
#   finished-workers-closes.test.sh  whether a close asks, and what a board line says
#   finished-workers-closes-running.test.sh  what a close leaves running, and a turn cut short
# A case goes in the part it fits, with the worker in $gone or $kept.
# Fake hc and gh commands answer from files in a temp folder, and each worker
# gets a real git checkout there, so the hints come from real git state.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
script="$(cd "$(dirname "$0")" && pwd)/finished-workers.sh"
# The stubs sit on PATH in the shell's own form, since the colon of a
# C:/ path would split it. Folders use a C:/ path on
# Windows, so none sits under /tmp, which the orphan sweep's stubbed Mac
# counts as a temp folder.
base="$(mktemp -d)" && base="$(cd "$base" && pwd)" || exit 1
trap 'rm -rf "$base"' EXIT
tmp=$base
command -v cygpath >/dev/null && tmp=$(cygpath -m "$base")
failed=0
# The workers a case adds that --apply leaves alone, and the ones it removes.
kept="" gone=""

export HOME="$tmp/home" HC_TERMINAL_ID=t1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
# git/.gitconfig turns core.fsmonitor on, which would leave a daemon running
# for every scratch repo this test makes.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=false
stub="$base/stub"
state="$HOME/.local/state/hq"
mkdir -p "$stub/bin" "$state/closes"

# hc: ls and get answer from files, kill and rm are logged, and so is each
# get, since get marks a worker's news seen. A terminal listed in $stub/moved
# shows a later turn from the second ls of a run on, as if it got new work
# after the listing, and one listed in $stub/busy has a background job still
# working. A terminal's agent pid is 1000 plus its number. keys are logged
# too. A terminal that got /exit and enter shows as finished in hc get's
# state, which quit.sh waits for, unless $stub/stuck lists it. Terminals in
# $stub/arrived.json show from the second ls of a run on, like a session
# started after the listing. "<worker> <terminal>" in $stub/resumes puts the
# worker at work on its next turn once that terminal is killed, as if a message
# reached it while --apply was stopping its leftovers. attach draws a terminal's
# input box with the words in $stub/box-<terminal>, which keys change, and enter
# moves to sent-<terminal>. $stub/joins-<terminal> holds words someone types
# just before the next keys, $stub/menu-<terminal> hides the box, with
# $stub/vim-<terminal> an editor Claude Code opened is in front, and with
# $stub/half-<terminal> only the first part of the picture comes. What shows once
# it got /exit is $stub/after-<terminal>: vim, asks, shell, or again for a
# shell with a new session in it, whose input has words. An OpenCode
# terminal, marked by $stub/opencode-<terminal>, draws its own kind of box.
# It uses bash alone where it can, since a run asks it many times over.
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
nl=$'\n'
# has <file> <line>: whether the file holds that line. read_all <file>: its text into $REPLY.
read_all() { REPLY=""; [ ! -f "$1" ] || IFS= read -r -d '' REPLY <"$1"; }
has() { read_all "$1"; case "$nl$REPLY" in *"$nl$2$nl"*) return 0 ;; esac; return 1; }
case "$1" in
  ls)
    read_all "$STUB/ls-calls"
    calls=${REPLY%"$nl"} calls=${calls:-0}
    echo $((calls + 1)) >"$STUB/ls-calls"
    moved=/dev/null arrived=/dev/null
    [ "$calls" -gt 0 ] && [ -s "$STUB/moved" ] && moved="$STUB/moved"
    [ "$calls" -gt 0 ] && [ -s "$STUB/arrived.json" ] && arrived="$STUB/arrived.json"
    # hc ls omits the process and creation time. Only hc get knows those.
    if [ "$calls" = 1 ] && [ -f "$STUB/new-reply" ]; then
      echo "More." >"$HOME/.local/state/hq/closes/late-pending-1798761600000-01234567-89ab-4cde-8123-456789abcdef.md"
    fi
    if [ "$moved$arrived" = /dev/null/dev/null ]; then exec jq 'del(.terminals[] | .created_ms, .argv)' "$STUB/ls.json"; fi
    exec jq --rawfile moved "$moved" --slurpfile arrived "$arrived" '.terminals |= (map(
      .address as $a | if ($moved | split("\n") | any(. == $a)) then .turn += 1 else . end) + ($arrived[0] // [])) | del(.terminals[] | .created_ms, .argv)' "$STUB/ls.json" ;;
  get)
    echo "$2" >>"$STUB/gets"
    if [ -s "$STUB/interrupt-$2" ]; then
      remaining=$(<"$STUB/interrupt-$2")
      [ "$remaining" -gt 1 ] || exit 1
      echo $((remaining - 1)) >"$STUB/interrupt-$2"
    fi
    busy=false quit=false resumed=false front=0
    [ ! -f "$STUB/wrapper-$2" ] || front=5000
    has "$STUB/after-$2" again && has "$STUB/log" "keys $2 enter" && front=7000
    has "$STUB/busy" "$2" && busy=true
    has "$STUB/log" "keys $2 enter" && ! has "$STUB/stuck" "$2" && quit=true
    has "$STUB/log" "kill $2" && quit=true
    if [ -f "$STUB/resumes" ]; then
      while read -r worker child; do
        [ "$worker" = "$2" ] && has "$STUB/log" "kill $child" && resumed=true
      done <"$STUB/resumes"
    fi
    exec jq --arg t "$2" --argjson busy "$busy" --argjson quit "$quit" --argjson resumed "$resumed" --argjson front "$front" '.terminals[] | select(.address == $t)
      | if $resumed then .status = "working" | .turn += 1 else . end
      | {address, name, cwd, status: (if $quit then null else {state: .status, app: .agent} end), turn, status_ms, pid: (1000 + (.address[1:] | tonumber)), foreground: {pid: (1000 + $front + (.address[1:] | tonumber))},
         created_ms: (.created_ms // 1000), argv, parent, state: (if $quit then "finished" else "live" end),
         labels: (.labels // {}), records: (if $busy then {job1: {state: "working", title: "Watch CI"}} else {} end)}' "$STUB/ls.json" ;;
  kill | rm) echo "$1 $2" >>"$STUB/log"
    if [ "$1" = kill ] && [ -f "$STUB/on-kill-$2" ]; then echo new >"$(<"$STUB/on-kill-$2")"; fi ;;
  run) echo "$*" >>"$STUB/log" ;;
  keys)
    shift
    echo "keys $*" >>"$STUB/log"
    t=$1
    shift
    read_all "$STUB/joins-$t"
    words=$REPLY
    read_all "$STUB/box-$t"
    words=$words$REPLY
    [ ! -f "$STUB/joins-$t" ] || rm -f "$STUB/joins-$t"
    for key in "$@"; do
      case $key in
        enter) echo "$words" >"$STUB/sent-$t"; words=""
          read_all "$STUB/after-$t"
          case "$REPLY" in vim* | asks*) : >"$STUB/${REPLY%"$nl"}-$t" ;; shell* | again*)
            [ "${REPLY%"$nl"}" = again ] && words="half a thought" || : >"$STUB/shell-$t"
            rm -f "$HOME/.claude/sessions/$((1000 + ${t#t})).json" ;; esac ;;
        backspace) words=${words%?} ;;
        escape) : >"$STUB/shut-$t" ;;
        *) words=$words$key ;;
      esac
    done
    [ ! -f "$STUB/aways-$t" ] || mv "$STUB/aways-$t" "$STUB/away-$t"
    printf '%s' "$words" >"$STUB/box-$t" ;;
  attach) # --observe <terminal>
    rule=──────────────────────────────
    read_all "$STUB/box-$3"
    if [ "$REPLY" = /exit ] && [ -e "$STUB/shut-$3" ] && [ -f "$STUB/before-enter-$3" ]; then
      printf '/exit later' >"$STUB/box-$3"
      rm "$STUB/before-enter-$3"
    fi
    if [ -f "$STUB/half-$3" ]; then printf '\033[?2031h\033[H%s\r\n❯ \r\n%s' "$rule" "$rule"
    elif [ -f "$STUB/asks-$3" ]; then printf '\033[?2031h\033[H▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔\r\n  Background work is running\r\n  The following will stop when you exit:\033[8;3H\033]7501;state=working\033\\'
    elif [ -f "$STUB/shell-$3" ]; then printf '\033[?2031l\033[HC:\\>\033[1;5H\033]7501;state=idle\033\\'
    elif [ -f "$STUB/vim-$3" ]; then printf '\033[?2031l\033[HResume this session with:\r\nclaude --resume 1\033[?1049h\033[H%s\r\n❯ \r\n%s\033]7501;state=idle\033\\' "$rule" "$rule"
    elif [ -f "$STUB/menu-$3" ]; then printf '\033[?2031h\033[HPick a model\033[?25l\033[1;1H\033]7501;state=idle\033\\'
    elif [ -f "$STUB/opencode-$3" ]; then printf '\033[?2031hOpenCode\r\n  ┃\r\n  ┃  %s\r\n  ┃\r\n  ┃  Build · a model\r\n  ╹%s\r\n\033[3;6H\033]7501;state=idle\033\\' "$REPLY" "${rule//─/▀}"
    else over=""; [ ! -f "$STUB/away-$3" ] || over="  · draft stashed"
      # The menu of commands covers that row, until Esc closes it.
      [ -f "$STUB/shut-$3" ] || case "$REPLY" in *" "*) ;; /*) over="  ❯ /exit   Exit the CLI" ;; esac
      printf '\033[?2031h\033[H%s\r\n%s\r\n❯ %s\r\n%s\033[3;%dH\033]7501;state=idle\033\\' "$over" "$rule" "$REPLY" "$rule" $((3 + ${#REPLY})); fi
    : >"$STUB/painted-$$"
    exec sleep 30 ;;
esac
EOF
# A stubbed Mac process table for the orphan sweep: ps and lsof answer from
# $stub/table (pid|ppid|etime|comm|folder|args), and kill logs what it stops.
cat >"$stub/bin/uname" <<'EOF'
#!/bin/bash
echo Darwin
EOF
cat >"$stub/bin/ps" <<'EOF'
#!/bin/bash
case "$*" in
  *lstart=*) awk -F'|' '{ printf "%5s Wed Jan  1 10:00:00 2025\n", $1 }' "$STUB/table" ;;
  *comm=*) [ ! -f "$STUB/table-fails" ] || { rm "$STUB/table-fails"; exit 1; }
    awk -F'|' '{ printf "%5s %5s %11s %s\n", $1, $2, $3, $4 }' "$STUB/table" ;;
  *) awk -F'|' '{ printf "%5s %s\n", $1, $6 }' "$STUB/table" ;;
esac
EOF
cat >"$stub/bin/lsof" <<'EOF'
#!/bin/bash
awk -F'|' '{ printf "p%s\nfcwd\nn%s\n", $1, $5 }' "$STUB/table"
EOF
cat >"$stub/bin/kill" <<'EOF'
#!/bin/bash
[ "$1" = -0 ] && exit 1
shift
printf '%s\n' "$@" >>"$STUB/killed"
EOF
chmod +x "$stub/bin/uname" "$stub/bin/ps" "$stub/bin/lsof" "$stub/bin/kill"
# The Claude Code sessions of t10 and t91, by their process.
cat >"$stub/bin/claude" <<'EOF'
#!/bin/bash
[ "$1" = agents ] || exit 1
case "$CLAUDE_CONFIG_DIR" in
  *.claude2) echo '[{"pid": 1091, "sessionId": "aa-91"}]' ;;
  *) echo '[{"pid": 1010, "sessionId": "aa-10"}]' ;;
esac
EOF
chmod +x "$stub/bin/claude"
# gh: pr view answers from $stub/prs ("<url> <state> <number> [<branch> [<commit>
# [<author>]]]", by me unless it says); pr list finds nothing.
cat >"$stub/bin/gh" <<'EOF'
#!/bin/bash
# What Close finished would read just now.
cat "$HOME/.local/state/hq/kept" >"$STUB/kept-meanwhile" 2>/dev/null
case "$1 $2" in
  "auth status")
    who=me; [ "$4" = github.com ] || who=me-at-work
    printf '%s\n  \342\234\223 Logged in to %s account %s (keyring)\n' "$4" "$4" "$who" ;;
  "pr list")
    [ -n "$(git remote)" ] || { echo "no git remotes found" >&2; exit 1; }
    echo '[]' ;;
  "pr view")
    echo "$3${GH_ENTERPRISE_TOKEN+ with a token}" >>"$STUB/viewed"
    line=$(grep -F "$3 " "$STUB/prs") || exit 1
    set -- $line
    jq -n --arg url "$1" --arg state "$2" --argjson number "$3" --arg head "$4" --arg oid "$5" --arg by "${6:-me}" '{author: {login: $by}, url: $url, state: $state, number: $number, headRefName: $head, headRefOid: $oid}' ;;
esac
EOF
# activity: logs what it's told, and that the close it's given is there.
cat >"$stub/bin/activity" <<'EOF'
#!/bin/bash
[ -s "$5" ] || exit 1
echo "$1 $2 $3 $(head -n 1 "$5")" >>"$STUB/asks"
[ "$3" = live ] && echo "ask 5 is live now: Fix it" || echo "ask 5 still says working: say where this stands: Fix it"
EOF
chmod +x "$stub/bin/hc" "$stub/bin/gh" "$stub/bin/activity"
# No time passes in quit.sh. Its short sleep, which gives hc attach time to draw, takes until that has drawn: attach is
# the last thing the shell that sleeps here started. A function, so the scripts under this suite have it too.
sleep() {
  [ "$1" = 0.2 ] || return 0
  local tries=600
  until [ -e "$STUB/painted-$!" ] || [ "$tries" = 0 ]; do tries=$((tries - 1)) && command sleep 0.05; done
}
export -f sleep
export STUB="$stub" PATH="$stub/bin:$PATH"
[ "$(command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
: >"$stub/prs"

# One remote and its main checkout, which counts as shared.
git init -q --bare "$tmp/remote.git"
git clone -q "$tmp/remote.git" "$tmp/main" 2>/dev/null
git -C "$tmp/main" commit -q --allow-empty -m init
git -C "$tmp/main" push -q origin HEAD:main 2>/dev/null
git -C "$tmp/main" remote set-head origin main 2>/dev/null

# worktree <name>: a linked worktree on its own branch, committed and pushed. A
# push leaves this ref behind, which is all the script reads, and costs ten
# times what writing the ref does.
worktree() {
  git -C "$tmp/main" worktree add -q -b "$1" "$tmp/wt/$1" 2>/dev/null
  git -C "$tmp/wt/$1" commit -q --allow-empty -m "$1 work"
  git -C "$tmp/wt/$1" update-ref "refs/remotes/origin/$1" HEAD
}

terminals="[]"
add() { if [ "$terminals" = "[]" ]; then terminals="[$1]"; else terminals="${terminals%]*},$1]"; fi; }
# worker <address> <name> <cwd> <agent> <status>
worker() {
  local cwd=${3//\\/\\\\} # One is in the C:\ form.
  [ "$4" != opencode ] || : >"$stub/opencode-$1"
  add "{\"address\":\"$1\",\"created_ms\":1000,\"name\":\"$2\",\"cwd\":\"$cwd\",\"agent\":\"$4\",\"status\":\"$5\",\"turn\":3,\"parent\":\"t1\"}"
}
# server <address> <parent> <cwd>: a terminal running no agent. hc names its
# program, like pnpm, as its agent and gives it no status.
server() {
  add "{\"address\":\"$1\",\"created_ms\":1000,\"name\":null,\"cwd\":\"$3\",\"agent\":\"pnpm\",\"argv\":[\"pnpm\",\"dev\"],\"status\":null,\"turn\":0,\"parent\":\"$2\"}"
}
# close <name> <text>: a close hq has read; unread_close: one it hasn't.
mkdir -p "$state/closes/seen"
close() { printf '%s\n' "$2" >"$state/closes/seen/$1.md"; }
unread_close() { printf '%s\n' "$2" >"$state/closes/$1.md"; }
# old_close <name> <text>: a read close saved long ago.
old_close() { close "$1" "$2"; touch -t 202001010000 "$state/closes/seen/$1.md"; }
# open_pr <worker> <number>: its close links an open PR.
open_pr() {
  echo "https://github.com/me/app/pull/$2 OPEN $2" >>"$stub/prs"
  printf 'Draft is up at https://github.com/me/app/pull/%s.\n' "$2"
}

# handoff <address> <name> <close>: such a worker, done, and its successor, at
# ten times its address.
handoff() {
  worktree "$2"
  worker "$1" "$2" "$tmp/wt/$2" claude-code done
  old_close "$2" "$3"
  worker "${1}0" "$2-next" "$tmp/wt/$2" claude-code working
}
# turn_ended <address> <seconds since the epoch>: when hc saw its last status
# change, which hc get gives as status_ms.
turn_ended() {
  terminals=$(jq -c --arg a "$1" --argjson ms "$(($2 * 1000))" 'map(if .address == $a then .status_ms = $ms else . end)' <<<"$terminals")
}

# What runs outside hc, from stdin, one process a line.
TMPDIR="$tmp/temp/"
mkdir -p "$TMPDIR"
export TMPDIR
echo "1|0|30-00:00:00|/sbin/launchd|/|/sbin/launchd" >"$stub/table"
procs() { cat >>"$stub/table"; }

listing() { jq -n --argjson t "$terminals" '{terminals: $t}' >"$stub/ls.json"; }
# apply: runs --apply on what the listing holds.
apply() {
  rm -f "$stub/ls-calls"
  # The behavior suites mix more workers than one startup can finish.
  # Keep their clock before the cutoff. The budget and twelve cases exercise it.
  if [ -n "$real_clock" ]; then out=$(bash "$script" --apply)
  else out=$(bash -c 'SECONDS=-3600; source "$0" --apply' "$script"); fi
  log=$(cat "$stub/log")
}

# expect <hint> <name> <what the case shows>
expect() {
  local row="$nl$1 *$2 \\("
  if ! [[ $nl$out =~ $row ]]; then
    echo "FAIL  $3: wanted $1 for $2, got: $(printf '%s\n' "$out" | grep -E " $2 \(" || echo nothing)"
    failed=1
  fi
}

# stopped <pid...>: the processes --apply stopped, and no other.
stopped() {
  local killed
  killed=$(sort -n "$stub/killed" 2>/dev/null | tr '\n' ' ')
  [ "$killed" = "$*${1:+ }" ] ||
    { echo "FAIL  --apply stops only the ended workers' own leftovers, a shared-checkout worker's included, wanted $*, got: $killed"; failed=1; }
}
# unasked <address...>: hc get marks a worker's news seen, so it never reaches one
# whose close is unread or missing.
unasked() {
  local t
  for t in "$@"; do
    grep -qx "$t" "$stub/gets" && { echo "FAIL  hc get leaves $t's news for hq's wait"; failed=1; }
  done
}
# finish: checks $gone and $kept, and ends the suite.
finish() {
  local t
  for t in $gone; do
    case "$nl$log$nl" in *"${nl}rm $t$nl"*) ;; *) false ;; esac || { echo "FAIL  --apply removes $t"; failed=1; }
  done
  for t in $kept; do
    case "$log$nl" in *" $t$nl"*) ;; *) false ;; esac && { echo "FAIL  --apply leaves $t alone"; failed=1; }
  done
  if [ "$failed" = 0 ]; then
    echo "All $(basename "$0" .test.sh) tests pass."
  else
    printf '\nOutput of the last run:\n%s\n' "$out"
  fi
  exit "$failed"
}
tab=$(printf '\t')
nl=$'\n'
