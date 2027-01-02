#!/usr/bin/env bash
# For hq: lists its done or idle workers, one line each, with a hint on whether
# the worker can end. On its own it only reads. With --apply it then ends each
# worker marked end or pause whose status and turn haven't moved since the
# listing: it stops the worker's own identified child terminals, then what it
# started outside hc there (orphans.sh --end-shared), ends it
# with quit.sh (/exit, with hc kill as the fallback) and hc rm, and moves its
# close to closes-archive/, with a copy as report-<name>.md in its ticket's docs
# folder when it finished and no doc there holds its result. Its asks on Home
# that still say working are marked too, when judge_asks can prove where they
# stand. When another live session works in the worker's own
# worktree, like the one it handed off to, only the session ends and everything
# in the folder stays. --apply also writes why it left each other worker open to
# ~/.local/state/hq/kept, which wait-guard.sh reads. Either run ends by listing
# what workers left running outside hc (orphans.sh), which it never stops. It
# never deletes a worktree or branch, edits the board, or fetches. It must stay
# portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   end    finished, hq has read its close (it sits in closes/seen/), no PR of
#          its is open, the board's Needs you doesn't name it, its close asks
#          nothing and leaves nothing running for Tommy, and nothing of its
#          own is unpushed, or the session landing several branches together
#          noted in ~/.local/state/hq/joined that it took its last commit
#   keep   its close is unread, a PR of its is open, Needs you names it, its
#          close asks something or leaves a still-running server up to try,
#          it last showed a version of a quick change, its full close still to come,
#          or its board line says a message is queued, or that it is a
#          repo's standing edit worker
#   pause  would be end but for an open PR: its close is read, its board
#          line's last " · <who>" waits on someone other than the worker,
#          nobody, or HQ, Needs you names neither it
#          nor its line's ticket or PR, and nothing is uncommitted, even in a
#          shared checkout. --apply ends it like end, and hq restarts it from
#          its archived close when the wait ends.
#   check  anything this script can't judge, like a worker that hasn't
#          finished a turn, background work still running, no close or one
#          older than its last turn, a failed lookup, or unpushed work. With
#          another live session in its worktree, loose work there is that
#          session's, but a board line that waits on me, or something the
#          worker started that still runs, is a check
#
# Finished means hc shows it done with no background work still running.
# OpenCode reports idle and never done, so an idle OpenCode worker with a
# close counts as finished too. A close hq hasn't read yet is closes/<name>.md;
# once read, hq moves it to closes/seen/<name>.md.
#
# hq ends a worker marked end without asking, so every doubt comes out as check.
# A worker's PRs are the ones on its checkout's branch, on any GitHub host, and
# for a worker in a shared checkout, on the branch of a worktree its close names.
# Any other open PR its close links doesn't hold it when someone else opened it,
# since a later round starts a fresh worker from the close, and is yours to check
# when you did.

apply=""
case "$1" in
  --apply) apply=1 ;;
  "") ;;
  *) echo "usage: finished-workers.sh [--apply]" >&2; exit 2 ;;
esac

if [ -z "$HC_TERMINAL_ID" ]; then
  echo "finished-workers: HC_TERMINAL_ID is not set, so there is no hq to list workers for" >&2
  exit 1
fi

# A folder a close names can be laid out like a Git folder with a program in its settings, which git would run just by looking
# there. So git takes a bare repo only where it's told to, and this script never tells it to.
n=${GIT_CONFIG_COUNT:-0}
export "GIT_CONFIG_KEY_$n=safe.bareRepository" "GIT_CONFIG_VALUE_$n=explicit" GIT_CONFIG_COUNT=$((n + 1))

# Without this, a failed gh lookup would hide behind the jq that reads it.
set -o pipefail

self=${0//\\//}
case "$self" in */*) here=$(cd "${self%/*}" && pwd -P) ;; *) here=$PWD ;; esac
locker="$here/../../../../herdr-app/mods/tc-side/owner-lock.mjs"
# Asked once for every script this one runs, which all need it.
export HQ_OS="${HQ_OS:-$(uname -s)}"
state="$HOME/.local/state/hq"
closes="$state/closes"
[ ! -d "$closes" ] || node "$here/tool-health.mjs" closes "$state"
board="$state/board.md"
kept="$state/kept"
. "$here/board.sh"
# Whether a terminal works in the folder $c or below it, in jq. hc gives one
# terminal's folder as C:\Users\... and another's as C:/Users/... (seen
# 2026-12-20), so both sides compare with forward slashes, no trailing one, and
# a Windows drive path in lower case, as Windows itself compares them.
inside='def norm: gsub("\\\\"; "/") | sub("/+$"; "") | if test("^[A-Za-z]:/") then ascii_downcase else . end;
  def inside($c): (.cwd // "" | norm) as $at | ($c | norm) as $d | $at == $d or ($at | startswith($d + "/"));'
# An agent and one at work, in jq. An agent has no status for its first seconds,
# as a server never has, and hc 0.1.23 names a server's program, like node or
# pnpm, as its agent, so a starting one is told by name, as in busy.jq. It counts
# as at work.
agents='def is_agent: .status != null
    or ((.state // "live") == "live" and (.turn // 0) == 0 and (.agent // "" | test("^(claude|opencode|codex)")));
  def at_work: is_agent and .status != "done" and .status != "idle";'

nl=$'\n' cr=$'\r' tab=$'\t'

# On Windows each $(...), pipe and outside command starts one to three programs, and a run
# looks at every worker, so the helpers here use bash alone and leave their answer in a
# variable. Until 2026-12-24 one run started about 900 programs.

# slurp <file>: its text into $text, with no carriage returns.
slurp() {
  text=""
  [ -f "$1" ] || return
  # Fails at the end of a file with no zero byte, which is every one.
  IFS= read -r -d '' text <"$1"
  text=${text//$cr/}
}
# split <text>: its lines into $lines, the empty ones left out.
split() {
  local IFS=$nl
  set -f
  lines=($1)
  set +f
}
# any_line <regex>: whether one of $lines fits it.
any_line() {
  local l
  for l in "${lines[@]}"; do [[ $l =~ $1 ]] && return 0; done
  return 1
}
# found <regex> <group>: what that group matched in $lines into $REPLY, each once, a line each.
found() {
  local l whole before past had=""
  for l in "${lines[@]}"; do
    while [[ $l =~ $1 ]]; do
      whole=${BASH_REMATCH[0]} REPLY=${BASH_REMATCH[$2]}
      case "$nl$had" in *"$nl$REPLY$nl"*) ;; *) had=$had$REPLY$nl ;; esac
      # On from the end of that group, since what follows it can open the next.
      before=${l%%"$whole"*} past=${whole##*"$REPLY"}
      l=${l:$((${#before} + ${#whole} - ${#past}))}
    done
  done
  REPLY=${had%"$nl"}
}
# sorted: $REPLY's lines in order.
sorted() { case "$REPLY" in *"$nl"*) REPLY=$(sort -u <<<"$REPLY") ;; esac; }
# indented <text>: its lines, each moved under the worker they are about.
indented() {
  local l
  [ -z "$1" ] || while IFS= read -r l; do printf '        %s\n' "$l"; done <<<"$1"
}
# saved_at <file>: when it was last written, in seconds, into $REPLY.
saved_at() { REPLY=$(stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null); }
time_now() { REPLY=${EPOCHSECONDS:-$(date +%s)}; }

# A worker is a child of this terminal that runs an agent, which leaves out the
# dev servers a worker or hq started. hc gives a server its program's name as
# its agent, like pnpm, and no status, so status is what tells them apart.
release_list() {
  [ -n "$apply" ] && [ -f "$kept.lock/$owner" ] && rm "$kept.lock/$owner" && rmdir "$kept.lock"
}
if [ -n "$apply" ]; then
  native=$$
  [ ! -f "/proc/$$/winpid" ] || native=$(<"/proc/$$/winpid")
  mkdir -p "$state" && owner=$(node "$locker" take "$kept.lock" "$native") && [ -n "$owner" ] ||
    { echo "Another sweep may be working. Check $kept.lock. All workers stay."; exit 1; }
  trap 'release_list' EXIT
  for old in "$kept".[0-9]*; do
    [[ ${old##*.} =~ ^[0-9]+$ ]] && [ -f "$old" ] && [ ! -L "$old" ] || continue
    # wait-guard.sh also writes a temporary list under its own pid.
    if kill -0 "${old##*.}" 2>/dev/null; then continue; fi
    rm "$old" || echo "Couldn't remove the interrupted list $old."
  done
fi
terminals=$(hc ls --json) || exit 1
# If a sweep stopped between quit and rm, the next one may see a finished
# terminal with no agent status. Only finish removal for the same lifetime and turn.
# Its close stays in seen; the receipt itself holds the exact reviewed text.
remove_finished() {
  hc get "$1" --json 2>/dev/null | jq -e --arg born "$2" --arg t "$1" --arg turn "$3" '
    .address == $t and .state == "finished" and (.created_ms | tostring) == $born and (.turn | tostring) == $turn' >/dev/null &&
    hc rm "$1" >/dev/null 2>&1
}
starting_end() {
  [[ $1 =~ ^t[0-9a-z]+$ && $2 =~ ^[1-9][0-9]*$ && $3 =~ ^[A-Za-z0-9_-]+$ && $4 =~ ^[0-9]+$ ]] || return 1
  receipt="$state/.finishing-$1-$2-$3.$4"
  if [ -f "$receipt" ] && [ ! -L "$receipt" ]; then
    [ "$(cat "$receipt" && printf .)" = "$5." ] && return 0
    rm "$receipt" || return 1
  fi
  (set -C; printf '%s' "$5" >"$receipt")
}
if [ -n "$apply" ]; then
  for receipt in "$state"/.finishing-*; do
    [[ ${receipt##*/} =~ ^\.finishing-(t[0-9a-z]+)-([1-9][0-9]*)-([A-Za-z0-9_-]+)\.([0-9]+)$ ]] || continue
    t=${BASH_REMATCH[1]} born=${BASH_REMATCH[2]} name=${BASH_REMATCH[3]} saved_turn=${BASH_REMATCH[4]}
    [ -f "$receipt" ] && [ ! -L "$receipt" ] || continue
    if ! info=$(hc get "$t" --json 2>&1); then
      if jq -e '.error.kind == "not_found"' <<<"$info" >/dev/null 2>&1; then rm "$receipt"; else echo "Can't check $t, so its end waits."; fi
      continue
    fi
    if jq -e --arg born "$born" --arg t "$t" --arg turn "$saved_turn" 'select(.address == $t and .created_ms > 0) |
      (.created_ms|tostring) != $born or (.turn | numbers | tostring) != $turn' <<<"$info" >/dev/null; then
      echo "$t changed lifetime or turn, so its old receipt no longer applies."
      rm "$receipt"
    elif jq -e --arg born "$born" --arg t "$t" '.address == $t and .state == "live" and (.created_ms|tostring) == $born' <<<"$info" >/dev/null; then
      # The box may still contain the /exit this sweep typed. Keep the receipt until the next attempt.
      continue
    elif remove_finished "$t" "$born" "$saved_turn"; then
      if [ -s "$receipt" ]; then
        archive="$state/closes-archive/$name-$(date +%Y-%m-%d-%H%M%S)-$$-$RANDOM.md"
        mkdir -p "$state/closes-archive" && ln "$receipt" "$archive" || { echo "Check the report at $receipt."; continue; }
      fi
      rm "$receipt"
      echo "Finished removing $t after an interrupted sweep."
    else
      echo "Couldn't confirm the end of $t, so it stays."
    fi
  done
fi
# The folder turns to forward slashes before @tsv, which would double each
# backslash. After the worker's own fields, what the rules below need of the
# other terminals, each a list with "-" for none, since read would join two
# empty fields:
#   how many other agents are at work in its folder, like the session it handed off to
#   its terminals that run no agent
#   those, and the ones $HC_TERMINAL_ID started in its folder
#   its live terminals
#   the agents it started
#   the names of the other agents in its folder
workers=$(jq -r --arg me "$HC_TERMINAL_ID" "$inside$agents"'
  def list($by): map(.address) | join($by) | if . == "" then "-" else . end;
  .terminals as $all | $all[]
  | select(.parent == $me and .agent != null and (.status == "done" or .status == "idle"))
  | .address as $w | .cwd as $cwd
  | [$all[] | select(.parent == $w)] as $own
  | [$all[] | select(.address != $w and inside($cwd))] as $there
  | [$w, (.name // $w), ($cwd | gsub("\\\\"; "/")), .agent, .status, (.turn | tostring),
     ($there | map(select(at_work)) | length | tostring),
     ($own | map(select(is_agent | not)) | list(" ")),
     ([$all[] | select((is_agent | not) and (.parent == $w or (.parent == $me and inside($cwd))))] | list(" ")),
     ($own | map(select((.state // "live") == "live")) | list(", ")),
     ($own | map(select(is_agent)) | list(" ")),
     ($there | map(select(.status != null and .name != null) | .name) | join(" ") | if . == "" then "-" else . end)]
  | @tsv' <<<"$terminals") || exit 1
workers=${workers//$cr/}

if [ -z "$workers" ] && { [ -z "$apply" ] || [ ! -s "$kept" ]; }; then
  echo "No done or idle workers."
  bash "$here/orphans.sh"
  exit 0
fi

# The bullet in the given lines that $1 opens, like "- nav-flicker: ..." or
# "- nav-flicker (t4): ...", into $line, so another worker's line that mentions
# it doesn't count as its own.
own_line() {
  local l after
  line=""
  for l in "${@:2}"; do
    case "$l" in "- $1"*) ;; *) continue ;; esac
    after=${l#"- $1"}
    case "$after" in [A-Za-z0-9_-]*) continue ;; esac
    line=$l
    return
  done
}

# The board's lines under $1, its header with them, into $under.
board_part() {
  local l on=""
  under=()
  for l in "${lines[@]}"; do
    case "$l" in "## $1") on=1 ;; "## "*) on="" ;; esac
    [ -z "$on" ] || under[${#under[@]}]=$l
  done
}
slurp "$board"
split "$text"
all_board_lines=("${lines[@]}")
board_part "Needs you"
needs_you=""
for l in "${under[@]}"; do
  # One marked (live now) right before its first colon is live with HQ's pick, so it waits on nobody (LIVE in Herdr's tc-side/asks.js).
  case "${l%%:*}" in *"(live now)") l= ;; esac
  needs_you=$needs_you$l$nl
done
board_part Workers
board_lines=("${under[@]}")

# Whether a close asks me something: a Next block anywhere, an option a marked
# recommended, which is how a worker gives a choice without a number or a Next
# header, a pick it gives as "my pick" or "I'd take b", or a question or an ask
# in its last paragraph, or in the one before a note save-close.sh put below it.
# A lettered list of picks to veto marks none, so it asks nothing, and neither
# does a status report that only names another worker as blocked.
next_block='^[*_ ]*Next[*_]*( \(|:|[*_ ]*$)'
marked_pick='(^|[[:space:]])[*_`]*a[.)][*_`]*[[:space:]].*recommended'
my_pick="(^|[^[:alnum:]])(my pick|I('|’)d (pick|take|go with))([^[:alnum:]]|\$)"
an_ask="\\?([[:space:]\"')*_]|\$)|(^|[^[:alnum:]])(tell me|let me know|still open|want me to|should I|do you want|shall I)([^[:alnum:]]|\$)"
# last_paragraph <text>: adds it to $last.
last_paragraph() {
  local all=$1
  while [ "${all%"$nl"}" != "$all" ]; do all=${all%"$nl"}; done
  last=$last${all##*"$nl$nl"}$nl
}
# close_asks: of the close in $close_text.
close_asks() {
  local lines last="" rest="$nl$nl$close_text$nl$nl" mark="$nl$nl## After that$nl$nl" before said=0
  split "$close_text"
  any_line "$next_block" && return 0
  shopt -s nocasematch
  if ! any_line "$marked_pick" && ! any_line "$my_pick"; then
    while :; do
      before=${rest%%"$mark"*}
      last_paragraph "$before"
      [ "$before" != "$rest" ] || break
      rest=$nl$nl${rest:$((${#before} + ${#mark}))}
    done
    split "$last"
    any_line "$an_ask" || said=1
  fi
  shopt -u nocasematch
  return "$said"
}

# Whether file $1 is newer than $2. find settles a tie, since a Mac's bash 3.2
# calls two files from the same second equally old.
newer() {
  [ "$1" -nt "$2" ] && return 0
  [ -f "$1" ] && [ ! "$1" -ot "$2" ] && [ -n "$(find "$1" -newer "$2" 2>/dev/null)" ]
}
# Whether what its close asks is settled though the worker got no new turn:
# Needs you named it at this turn, as --apply or wait-guard.sh noted, and the
# caller has found it no longer does, or hq has read a later close from another
# session in its worktree. Never while its board line waits on me.
question_settled() {
  local other
  waits_on_me && return 1
  # With no Needs you section, its silence says nothing.
  [ "$was_named" = 1 ] && [ -n "$needs_you" ] && return 0
  [ -n "$own" ] || return 1
  for other in $neighbors; do
    newer "$closes/seen/$other.md" "$close" && ! is_stop_notice "$closes/seen/$other.md" && return 0
  done
  return 1
}
close_still_asks() { close_asks && ! question_settled; }

# Whether a close leaves something running for me, like a dev server to try or
# an upload, which the global rules keep up past the close: it gives an address
# with a port, or one on this machine or its network, or names one of
# $server_list, or says in words that something still runs, which
# still-running.mjs reads. Anything but its "nothing" counts as a yes, since a wrong
# keep only leaves a terminal open. The worker's last full close counts beside a
# later note, like "CI passed".
an_address='localhost:[0-9]+|https?://(localhost|[0-9]+(\.[0-9]+){3}|[^/[:space:]]+:[0-9]+)|[0-9]+(\.[0-9]+){3}:[0-9]+|(^|[^[:alpha:]])ports? [0-9]+'
close_leaves_running() {
  local file t text lines said
  for file in "$1" "$closes/reports/$name-$address.md"; do
    [ -f "$file" ] || continue
    slurp "$file"
    split "$text"
    shopt -s nocasematch
    any_line "$an_address"
    said=$?
    shopt -u nocasematch
    [ "$said" != 0 ] || return 0
    for t in $server_list; do names_it "$text" "$t" && return 0; done
    said=$(node "$here/still-running.mjs" <"$file" 2>/dev/null)
    [ "${said%$cr}" = nothing ] || return 0
  done
  return 1
}
# Whether the last thing this worker closed with is a version to look at, which
# it stays up for: its full close takes that file's place.
shows_version() {
  local file text
  for file in "$closes/reports/$name-$address.md" "$close"; do
    [ -f "$file" ] || continue
    slurp "$file"
    [[ $text =~ ^[*_\ ]*(First|Next)\ version\ is\ live ]]
    return
  done
  return 1
}
# The same of this worker's close, read once.
leaves_running() {
  [ -n "$leaves" ] || { close_leaves_running "$close" && leaves=yes || leaves=no; }
  [ "$leaves" = yes ]
}

# The first of $address and the agents it started whose input holds words
# someone left unsent, or can't be read, which their end would send or lose.
unsent_words() {
  local t seen resume
  for t in "$address" $own_agents; do
    seen=""
    [ "$t" != "$address" ] || seen=$look_app
    resume=""
    [ "$t" != "$address" ] || resume=$resuming
    QUIT_RESUME="$resume" QUIT_LOOK_APP="$seen" bash "$here/quit.sh" --look "$t" >/dev/null || { echo "$t"; return; }
  done
}

# Whether the worker's board line, past its name, says a message waits for its
# next run, as a whole word so a task or worker named queued-jobs doesn't count.
queued_word='(^|[^[:alnum:]_])queued([^[:alnum:]_]|$)'
standing_word='(^|[ ,])standing([[:space:].,;]|$)'
waits_word='^[[:space:]]*(me|tommy)([^[:alnum:]]|$)'
# fits <text> <regex>: whether it does, in any case.
fits() {
  local said
  shopt -s nocasematch
  [[ $1 =~ $2 ]]
  said=$?
  shopt -u nocasematch
  return "$said"
}
board_says_waiting() {
  # A review can wait anywhere on the board. Only borrow its
  # queue status, never a PR, a standing role or who it waits on.
  local line=$line
  [ -n "$line" ] || own_line "$name" "${all_board_lines[@]}"
  fits "${line#*:}" "$queued_word"
}

# Whether the board line marks the worker as a repo's standing edit worker,
# which stays up between one-line instruction edits even when finished.
# The word must start after a space or comma, so a task like "long-standing
# bug" doesn't count.
board_says_standing() { fits "${line#*:}" "$standing_word"; }

# Sets $who to whom the worker's board line says it waits on, from its last
# " · <who>", and succeeds when that is someone other than the worker, nobody,
# or hq, like me, CI, or a reviewer.
waits_on_someone_else() {
  case "$line" in *" · "*) ;; *) return 1 ;; esac
  who=${line##* · }
  while [[ $who == [[:space:]]* ]]; do who=${who#?}; done
  while [[ $who == *[[:space:].] ]]; do who=${who%?}; done
  fits "$who" '^(nobody|none|worker|the worker|hq)?$' && return 1
  local itself
  shopt -s nocasematch
  [[ $who == "$name" ]]
  itself=$?
  shopt -u nocasematch
  [ "$itself" != 0 ]
}

# Whether the board line's last " · <who>" is me.
waits_on_me() {
  case "$line" in *" · "*) ;; *) return 1 ;; esac
  fits "${line##* · }" "$waits_word"
}

# What the worker started that still runs in the worktree it shares with a
# live session, as a few words, or nothing. On Windows a session's end stops
# its programs, detached ones too, so it can't end by itself then. Only what
# it had Windows itself start goes on, like the shared Chrome helper (tried
# 2026-12-24). One thing is missed: a server whose parent has ended and that isn't a
# dev tool orphans.sh knows, since that could be anyone's daemon. A lookup
# that fails counts as something running.
still_holds() {
  local saved out
  [ -n "$own_live" ] && { echo "its terminal $own_live"; return; }
  saved_at "$close" && saved=$REPLY
  time_now
  out=$(bash "$here/orphans.sh" --started "$cwd" "${pid:-0}" $((REPLY - ${saved:-0})) 2>/dev/null) ||
    { echo "something this script couldn't look up"; return; }
  split "$out"
  for out in "${lines[@]}"; do
    case "$out" in "would stop "*) ;; *) continue ;; esac
    out=${out#would stop }
    printf '%s\n' "${out%% in *}"
    return
  done
}

# Whether Needs you names the worker, or a ticket or PR that its board line or
# its open PRs name, like ABC-123, #41, or a PR link.
a_reference='[A-Z][A-Z0-9]+-[0-9]+|#[0-9]+|https://[^[:space:])]+/pull/[0-9]+'
needs_you_names_its_work() {
  local ref lines l
  names_it "$needs_you" "$name" && return 0
  split "$prs"
  for l in "${lines[@]}"; do
    case "$l" in "OPEN "*) ;; *) continue ;; esac
    l=${l#OPEN }
    names_it "$needs_you" "#${l%% *}" || names_it "$needs_you" "${l#* }" && return 0
  done
  split "${line#*:}"
  found "$a_reference" 0
  for ref in $REPLY; do names_it "$needs_you" "$ref" && return 0; done
  return 1
}

# Whether the checkout at $1 has uncommitted changes. --no-optional-locks keeps
# status from taking the index lock, which could fail a commit another session
# is making. Finder's .DS_Store isn't work.
has_uncommitted() {
  local lines l found
  found=$(git --no-optional-locks -C "$1" status --porcelain 2>/dev/null) || return 0
  split "$found"
  for l in "${lines[@]}"; do
    case "$l" in "?? .DS_Store" | "?? "*/.DS_Store) ;; *) return 0 ;; esac
  done
  return 1
}

# Whether a finished worker that only an open PR keeps can end for now, as the
# pause hint above says. The loop has already kept one whose close is unread.
can_pause() {
  waits_on_someone_else || return 1
  needs_you_names_its_work && return 1
  close_still_asks && return 1
  [ "${servers:-0}" != 0 ] && leaves_running && return 1
  [ "${sharers:-0}" = 0 ] && [ -z "$lookup_failed" ] && [ -z "$unpushed$joined" ] || return 1
  ! has_uncommitted "$cwd"
}

# The numbers of this worker's PRs in each state, like "#41, #44", into $open,
# $merged and $unplaced.
number_prs() {
  local lines l n
  open="" merged="" unplaced=""
  split "$prs"
  for l in "${lines[@]}"; do
    n=${l#* } n="#${n%% *}"
    case "$l" in
      "OPEN "*) open=$open${open:+, }$n ;;
      "MERGED "*) merged=$merged${merged:+, }$n ;;
      "UNPLACED "*) unplaced=$unplaced${unplaced:+, }$n ;;
    esac
  done
}

# look_at <folder>: what one git call says of its checkout: its $git_dir, the
# $common_dir its worktrees share, and the $on_branch it has out. Fails when it
# can't be read as one. A run asks once for each folder.
looked=() looked_facts=()
look_at() {
  local i facts
  for ((i = 0; i < ${#looked[@]}; i++)); do [ "${looked[i]}" != "$1" ] || break; done
  if [ "$i" = "${#looked[@]}" ]; then
    facts=$(git -C "$1" rev-parse --path-format=absolute --git-dir --git-common-dir --symbolic-full-name HEAD 2>/dev/null)
    facts=${facts//$cr/}
    case "$facts" in
      "" | *"$nl"*"$nl"refs/heads/*) ;;
      # No branch is out, or it has no commit yet.
      *"$nl"*)
        [[ $facts != *"$nl"*"$nl"* ]] || facts=${facts%"$nl"*}
        facts=$facts$nl"refs/heads/$(git -C "$1" branch --show-current 2>/dev/null)" ;;
      *) facts="" ;;
    esac
    looked[i]=$1 looked_facts[i]=${facts//$cr/}
  fi
  facts=${looked_facts[i]}
  git_dir=${facts%%"$nl"*} on_branch=${facts##*"$nl"refs/heads/}
  common_dir=${facts#*"$nl"} common_dir=${common_dir%%"$nl"*}
  [ -n "$facts" ]
}

# default_ref <folder>: its checkout's remote default branch, like origin/main,
# into $into, or nothing when it can't be told. Asked once for each repo.
defaults=""
default_ref() {
  into=""
  look_at "$1" || return 0
  case "$defaults" in
    *"$nl$common_dir$tab"*)
      into=${defaults#*"$nl$common_dir$tab"} into=${into%%"$nl"*}
      return ;;
  esac
  into=$(git -C "$1" symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null)
  into=${into%$cr}
  if [ -n "$into" ]; then
    :
  elif git -C "$1" rev-parse --verify --quiet origin/main >/dev/null 2>&1; then
    into=origin/main
  elif git -C "$1" rev-parse --verify --quiet origin/master >/dev/null 2>&1; then
    into=origin/master
  fi
  defaults=$defaults$nl$common_dir$tab$into$nl
}

# A linked worktree belongs to one worker. A main checkout may be shared with
# me and other sessions, so its loose changes can't be pinned on this worker.
is_own_worktree() { look_at "$1" && [ "$git_dir" != "$common_dir" ]; }

# head_log <folder>: what its HEAD went through, "<commit> <what happened>" a
# line, into $log. past_branches: the branches it left, into $REPLY.
logged=""
head_log() {
  [ "$1" != "$logged" ] || return 0
  logged=$1
  log=$(git -C "$1" reflog show HEAD --format='%H %gs' 2>/dev/null)
  log=${log//$cr/}
}
past_branches() {
  local lines
  head_log "$1"
  split "$log"
  found '^[^ ]+ checkout: moving from ([^ ]*) to ' 1
}

# joined_into <checkout>: sets $joined to the branch that took its last commit, from
# the "<full sha> <branch> <destination sha>" line the session landing it adds to
# ~/.local/state/hq/joined. Comparing patches can't tell, since a conflict
# changes them. A commit made after the one it took, or a branch that is gone,
# finds nothing, so the worker is left open.
joined_into() {
  local head into="" sha branch lines l text taken destination
  joined=""
  slurp "$state/joined"
  [ -n "$text" ] || return 0
  head=$(git -C "$1" rev-parse --verify --quiet HEAD)
  head=${head%$cr}
  [ -n "$head" ] || return 0
  split "$text"
  for l in "${lines[@]}"; do
    read -r sha branch taken _ <<<"$l"
    [ "$sha" != "$head" ] || { into=$branch; destination=${taken:-$sha}; }
  done
  look_at "$1"
  [ -n "$into" ] && [ "$into" != "$on_branch" ] && [[ $destination =~ ^[a-f0-9]{40}$ ]] &&
    git check-ref-format "refs/heads/$into" &&
    git -C "$1" merge-base --is-ancestor "$destination" "refs/heads/$into" 2>/dev/null && joined=$into
  return 0
}

# Sets $unpushed when the checkout at $1 holds work of this worker's that no
# remote has, or $joined when that work waits in another session's branch. $2 is
# set for a path only the close names.
unpushed_in() {
  local path="$1" sha
  if ! look_at "$path"; then
    # Nothing was inspected, so it can't pass as clean: a path from the close
    # may be a real worktree that was parsed wrong, and a worker whose own
    # folder isn't a checkout did its work somewhere this script can't see.
    if [ -n "$2" ]; then
      unpushed="its close names $path, which can't be read as a checkout"
    else
      unpushed="its folder $path isn't a checkout, so unpushed work can't be ruled out"
    fi
    return
  fi
  if is_own_worktree "$path"; then
    if has_uncommitted "$path"; then
      unpushed="uncommitted changes in $path"
    elif ! sha=$(git -C "$path" rev-list -1 HEAD --not --remotes 2>/dev/null); then
      unpushed="couldn't check the commits in $path"
    elif [ -n "$sha" ]; then
      joined_into "$path"
      [ -n "$joined" ] || unpushed="commits in $path that no remote has"
    fi
    return
  fi
  # A shared checkout is judged only by the commits the close names.
  [ -f "$close" ] || return
  named_commits "$path"
  [ -n "$commits" ] || return
  # One call for them all, since most closes name only pushed ones.
  sha=$(git -C "$path" rev-list -n 1 $commits --not --remotes 2>/dev/null) && [ -z "$sha" ] && return
  REPLY=${commits// /$nl}
  sorted
  for sha in $REPLY; do
    if [ -z "$(git -C "$path" branch -r --contains "$sha" 2>/dev/null)" ]; then
      unpushed="commit $sha in $path, which its close names, is on no remote"
      return
    fi
  done
}

# named_commits <checkout>: the commits there that the close in $close_text
# names, as it writes them, into $commits, with a space between.
named_commits() {
  local lines had sha i=0
  commits=""
  split "$close_text"
  found '(^|[^[:alnum:]_])([0-9a-f]{7,40})([^[:alnum:]_]|$)' 2
  [ -n "$REPLY" ] || return 0
  had=($REPLY)
  split "$(printf '%s^{commit}\n' "${had[@]}" | git -C "$1" cat-file --batch-check 2>/dev/null)"
  # One line comes back for each, in order. Otherwise nothing is known of any, so all of them count.
  [ "${#lines[@]}" = "${#had[@]}" ] || { commits=${had[*]}; return; }
  for sha in "${had[@]}"; do
    [[ ${lines[i]} != *" commit "* ]] || commits=$commits${commits:+ }$sha
    i=$((i + 1))
  done
}

# rule_changes: the lines a worker's commits added to or took from a rule or a skill, told to
# HQ as the worker ends, since a rule nobody asked for would otherwise stay
# unread. Its own worktree's commits are what its reflog says it made, and a
# shared checkout's are the ones its close names.
rule_changes() {
  local shas
  if is_own_worktree "$cwd"; then
    shas=$(git -C "$cwd" log -g --format='%H %gs' HEAD 2>/dev/null | awk '$2 ~ /^commit/ { print $1 }')
  else
    slurp "$archive" && close_text=$text
    named_commits "$cwd"
    shas=$commits
  fi
  [ -n "$shas" ] || return 0
  # An amended commit is in the reflog beside what replaced it, so a line is told once, and only if the file ends that way.
  local sign file line now="" of="" names="" lines="" n=0
  while IFS=$'\t' read -r sign file line; do
    [ "$file" = "$of" ] || { of=$file now=$'\n'$(git -C "$cwd" show "HEAD:$file" 2>/dev/null)$'\n'; now=${now//$cr/}; }
    case "$now" in *$'\n'"$line"$'\n'*) [ "$sign" = + ] || continue ;; *) [ "$sign" = - ] || continue ;; esac
    case ", $names, " in *", $file, "*) ;; *) names=$names${names:+, }$file ;; esac
    [ $((n += 1)) -gt 8 ] || lines=$lines$'\n'"          $sign ${line:0:200}"
  done < <(git -C "$cwd" show --no-color --format= -U0 $shas -- \
    ':(glob)**/CLAUDE*.md' ':(glob)**/AGENTS.md' ':(glob).claude/references/**' \
    ':(glob)herdr-app/guide/**' ':(glob)**/skills/**/*.md' 2>/dev/null |
    awk '/^diff --git / { head = 1; file = $0; sub(/^.* b\//, "", file); next }
      /^@@/ { head = 0; next }
      !head && /^[+-]/ { sign = substr($0, 1, 1); line = substr($0, 2); sub(/\r$/, "", line)
        if (line ~ /[^ \t]/ && !seen[sign file line]++) { signs[++n] = sign; files[n] = file; said[n] = line } }
      # What it both added and took out, it either took back or only moved.
      END { for (i = 1; i <= n; i++) if (!((signs[i] == "+" ? "-" : "+") files[i] said[i] in seen)) print signs[i] "\t" files[i] "\t" said[i] }' |
    sort -t $'\t' -k2,2 -s)
  [ "$n" = 0 ] || printf '        it changed a rule or a skill, so read what changed: %s%s%s\n' "$names" "$lines" "$([ "$n" -le 8 ] || printf '\n          and %s more' $((n - 8)))"
}

# forget <address...>: notes terminals as ended on purpose just before hc kill,
# so hq-wait.sh doesn't wake HQ for their exit. Entries past a day are dropped
# here, so the file stays short, but for one still in the list its last run left.
forgot=""
forget() {
  local t l at text lines keep="" known=""
  time_now
  if [ -z "$forgot" ] && [ -f "$state/ended" ]; then
    [ ! -f "$state/wait-children" ] || { slurp "$state/wait-children"; known=$nl$text; }
    slurp "$state/ended"
    split "$text"
    for l in "${lines[@]}"; do
      at=${l##* }
      case "$at" in "" | *[!0-9]*) continue ;; esac
      [ $((REPLY - 10#$at)) -lt 86400 ] || case "$known" in *"$nl${l%% *} "*) ;; *) continue ;; esac
      keep=$keep$l$nl
    done
    [ "$keep" = "$text" ] || { printf '%s' "$keep" >"$state/ended.$$" && mv -f "$state/ended.$$" "$state/ended"; }
  fi
  forgot=1
  for t in "$@"; do printf '%s %s\n' "$t" "$REPLY" >>"$state/ended"; done
}

# remember <address>: takes that note back for one left running after all, so
# its own exit later still reaches HQ.
remember() {
  [ -f "$state/ended" ] || return 0
  awk -v a="$1" '$1 != a' "$state/ended" >"$state/ended.$$" && mv -f "$state/ended.$$" "$state/ended"
}

# look_closer: what the loop below needs of a worker from hc get, in one read:
# its background jobs, its agent's pid, and its last status change.
look_closer() {
  # hc ls has neither pid nor creation time. Pin both on the first detail read.
  read -r busy pid created changed look_app <<<"$(hc get "$address" --json | jq -r --arg w "$address" --arg p "$HC_TERMINAL_ID" --arg n "$name" --arg cwd "$cwd" '
    select(.address == $w and .parent == $p and (.name // .address) == $n and (.cwd | gsub("\\\\"; "/")) == $cwd
      and .state == "live" and .pid > 0 and .created_ms > 0)
    | "\([(.records // {})[] | select(.state == "working")] | length) \(.pid // "-") \(.created_ms // "-") \(.status_ms // "-") \(.status.app // "")"')"
  look_app=${look_app%$cr}
  pid=${pid#-} changed=${changed#-}
}
# just_pid: the pid alone, for a worker the loop had no other reason to ask about.
just_pid() { [ -n "$pid" ] || pid=$(hc get "$address" --json | jq -r '.pid // empty') pid=${pid%$cr}; }

# close_predates_turn: whether the close is more than a minute older than the
# worker's last status change, which hc get gives as status_ms. A turn that
# ends on a usage limit or another API error runs no Stop hook, so the close
# left in place is from an earlier turn and can't say the work is finished.
close_predates_turn() {
  [ -n "$changed" ] || return 1
  saved_at "$close" || return 1
  [ $((changed / 1000 - REPLY)) -gt 60 ]
}

# is_stop_notice <file>: whether a close is the one-line notice save-close.sh,
# or tc-context for OpenCode, writes for such a turn, matching its notice_line,
# so it says what stopped the worker and never that the work is finished. A note
# from a worker that waits on its own background work says so the same way.
stop_notice='^Turn (stopped on [a-z_]+|interrupted \([a-z_]+, [a-z_]+\)|waits on background work), with no close'
is_stop_notice() {
  local text
  slurp "$1"
  [[ ${text%%"$nl"*} =~ $stop_notice ]]
}

# The folder in ~/docs that holds the worker's task, from its tc.plan label
# ($1), however the label writes the home folder, else its branch's short
# phrase. Nothing when it has neither, like a worker on the default branch
# with no plan.
task_folder() {
  local docs plan base rest into
  docs="$HOME/docs"
  command -v cygpath >/dev/null && docs=$(cygpath -m "$docs")
  plan=${1//\\//}
  for base in "$docs" "$HOME/docs" '~/docs'; do
    rest=${plan#"$base"/}
    [ "$rest" != "$plan" ] && [ "$rest" != "${rest#*/}" ] || continue
    # A folder named only with dots, like the .. in ~/docs/../other/plan.md, or
    # not at all is no task's, and would put the report outside ~/docs/<task>.
    case "${rest%%/*}" in *[!.\ ]*) ;; *) continue ;; esac
    printf '%s\n' "$docs/${rest%%/*}"
    return
  done
  default_ref "$cwd"
  if [ -n "$branch" ] && [ "origin/$branch" != "$into" ]; then
    printf '%s\n' "$docs/${branch##*/}"
  fi
}

# Whether a close has a Checks: line, as a full one does.
has_checks() {
  local text lines said
  slurp "$1"
  split "$text"
  shopt -s nocasematch
  any_line '^[*_ ]*checks:'
  said=$?
  shopt -u nocasematch
  return "$said"
}

# Copies the archived close ($2) into a ticket's folder ($1) as a doc with a
# title, unless a doc is there, since the worker puts its result in that one. A
# task with neither gets no doc: Activity has a copy of its own of any close with
# a Checks: line, and closes-archive/ has the rest. When that close is only a note after the real one, like "CI passed",
# the last full one save-close.sh kept leads, with the note under it. A copy
# that fails says so, and leaves both the archived close and any report already there.
file_report() (
  local doc part="$1/.report-$name.$$" full="$closes/reports/$name-$address.md" lock="$closes/.$name.lock"
  [[ ${1##*/} =~ ^[A-Z][A-Z0-9]*-[0-9]+$ ]] || return
  node "$locker" take "$lock" "$owner" >/dev/null || { echo "        a close is being saved, so the report stays"; return; }
  trap 'rm "$lock/$owner" && rmdir "$lock"' EXIT
  if unread_reply || [ -e "$close" ]; then
    echo "        another close arrived, so the report stays"
    return
  fi
  for doc in "$1"/*.md; do
    # One start-worker.sh made that its worker never wrote in says nothing.
    case "${doc##*/}" in report-*) ;; *) [ ! -f "$doc" ] || grep -qx 'Verdict: good, nothing for you: with HQ, just started' "$doc" || return ;; esac
  done
  if has_checks "$2" || [ ! -s "$full" ]; then full=""; fi
  if mkdir -p "$1" 2>/dev/null &&
    { printf '# Report: %s\n\n' "$name" && { [ -z "$full" ] || { cat "$full" && printf '\n\n## After that\n\n'; }; } && cat "$2"; } 2>/dev/null >"$part" &&
    mv -f "$part" "$1/report-$name.md" 2>/dev/null; then
    echo "        its report is $1/report-$name.md"
  else
    rm -f "$part" 2>/dev/null
    echo "        its report couldn't be saved in $1"
    return
  fi
  rm -f "$closes/reports/$name-$address.md"
)

# Whether the commit $2 of the checkout at $1 holds work that isn't on the
# default branch, by commit or, for one rebased on its way, by what it changes.
# What can't be read counts as waiting.
waits_at() {
  local into new merges
  default_ref "$1"
  # cherry omits merges, including their conflict resolutions.
  [ -n "$into" ] && merges=$(git -C "$1" rev-list --merges -1 "$into..$2" 2>/dev/null) && [ -z "$merges" ] || return 0
  [ -n "$into" ] && new=$(git -C "$1" cherry "$into" "$2" 2>/dev/null) || return 0
  [[ $nl$new == *"$nl+"* ]]
}

# Whether the worktree at $1 has work waiting, on what it has now or on a branch
# it was on before. $2 is set when a merged PR took what it has now.
worktree_waits() {
  local on into now
  default_ref "$1"
  now=$on_branch
  [ -n "$2" ] || ! waits_at "$1" HEAD || return 0
  past_branches "$1"
  while IFS= read -r on; do
    case "$on" in "" | "$now" | "${into#origin/}") continue ;; esac
    waits_at "$1" "$on" && return 0
  done <<<"$REPLY"
  return 1
}

# Whether the merged PR whose last commit is $1 took all of the work in $cwd,
# which a squash merge leaves on the default branch under another commit.
took_all() {
  [ -n "$1" ] && is_own_worktree "$cwd" && git -C "$cwd" merge-base --is-ancestor HEAD "$1" 2>/dev/null
}

# logins_on <host>: every account gh knows there, since work and home can each
# have one, into $REPLY. Asked once for each host, with the gh in $ask.
logins=""
logins_on() {
  local lines
  case "$logins" in
    *"$nl$1$tab"*)
      REPLY=${logins#*"$nl$1$tab"} REPLY=${REPLY%%"$nl"*}
      return ;;
  esac
  REPLY=$("${ask[@]}" auth status --hostname "$1" 2>&1)
  split "${REPLY//$cr/}"
  found '.* account ([^ ]*)' 1
  REPLY=${REPLY//$nl/ }
  logins=$logins$nl$1$tab$REPLY$nl
}

# A worktree's path in a close, in the forward slash style.
a_worktree="[^[:space:]\`'\"()]*\.herdr/worktrees/[^[:space:]\`'\"()/]+/[^[:space:]\`'\"()/]+"

# Sets $asks_stand to where an ended worker's asks stand now: live once all its
# work is on the default branch or in its own merged PR, unsure when its own
# worktree never got a commit, since its result can be what was asked for or a
# handoff (of five marked done on 12/24 and 12/25, four weren't). It stays empty while work
# waits somewhere, like in the branch of a session that lands several, which
# marks them itself. In a shared checkout only commits its close names, all on
# the default branch, prove anything, since who did the rest can't be told. Read
# before the end moves $close.
judge_asks() {
  local path sha into lines commits
  asks_stand=""
  [ "$hint" = end ] && [ -z "$joined" ] && [ "${sharers:-0}" = 0 ] || return 0
  while IFS= read -r path; do
    [ -n "$path" ] && [ ! "$path" -ef "$cwd" ] || continue
    is_own_worktree "$path" && ! worktree_waits "$path" || return 0
  done <<<"$named"
  if [ -n "$own" ]; then
    worktree_waits "$cwd" "$own_merged" && return 0
    asks_stand=unsure
    head_log "$cwd"
    split "$log"
    any_line '^[^ ]+ (commit|cherry-pick|revert)' && asks_stand=live
    return 0
  fi
  named_commits "$cwd"
  [ -n "$commits" ] || return 0
  default_ref "$cwd"
  # Nothing comes back when all of them are on it.
  sha=$(git -C "$cwd" rev-list -n 1 $commits --not "$into" 2>/dev/null) && [ -z "$sha" ] && asks_stand=live
  return 0
}

# Takes its line off HQ's schedule, where it has one, so what waited for it can start.
off_schedule() {
  [ -f "$state/schedule.json" ] || return 0
  node "$here/schedule.mjs" done "$name" --if-there </dev/null >/dev/null 2>&1 || echo "        its line in the schedule couldn't be marked done"
}

# Marks the live ones on Home, by the closing message at $1, and says which, and
# which are for hq to look at. The last
# full close save-close.sh kept says more than a later note, like "CI passed".
mark_asks() {
  local from=$1 full="$closes/reports/$name-$address.md" said
  [ -n "$asks_stand" ] && command -v activity >/dev/null || return 0
  if ! has_checks "$1" && [ -s "$full" ]; then from=$full; fi
  if said=$(activity ended "$name" "$asks_stand" --close "$from" ${began:+--since "$began"} 2>&1); then
    indented "$said"
  else
    echo "        its asks on Home couldn't be marked"
  fi
}

# What runs on this machine, read once into $table for every worker the listing
# looks at, since reading it takes a second or two on Windows. Nothing is
# stopped by it: orphans.sh --end reads its own. One that couldn't be read is
# never kept, since it would say no worker has a server up.
table=""
trap 'forget_table; [ -z "$writing_list" ] || rm -f "$kept.$$"; release_list' EXIT
read_table() {
  [ -z "$table" ] || return
  table=$(mktemp) && bash "$here/process-table.sh" --full >"$table" 2>/dev/null
  [ -s "$table" ] || forget_table
}
forget_table() {
  [ -z "$table" ] || rm -f "$table"
  table=""
}

# Listing every process takes up to two seconds on Windows. A worker with
# no children in this sweep has no tree to clean up. If it had any, inspect
# them afresh: a cached parent is never permission to stop a process.
parents=""
may_have_children() {
  if [ -z "$parents" ]; then
    read_table
    [ -s "$table" ] || return 0
    parents=$(awk -F'\t' 'NF < 7 || $2 !~ /^[0-9]+$/ {exit 1} !seen[$2]++ {print $2}' "$table") ||
      { parents=""; return 0; }
    parents=${parents//$cr/}
  fi
  case "$nl$parents$nl" in *"$nl$1$nl"*) return 0 ;; esac
  [ -z "$parents" ]
}

# How long quit.sh waits for a session to exit on /exit, which took a second
# or two when tried. The startup hook runs --apply under a 60-second limit, so
# a stuck session can't hold it for quit.sh's own 15.
quit_seconds=5
chats="" # The Claude Code chats it ended.

unread_reply() {
  local pending
  reply="$closes/$name.md"
  [ ! -e "$reply" ] && [ ! -L "$reply" ] || return 0
  for pending in "$closes/$name"-pending-*.md; do
    [[ ${pending#"$closes/$name"} =~ $pending_suffix ]] || continue
    reply=$pending
    return 0
  done
  return 1
}
latest_seen() {
  local pending
  reply="$closes/seen/$name.md"
  for pending in "$closes/seen/$name"-pending-*.md; do
    [[ ${pending#"$closes/seen/$name"} =~ $pending_suffix ]] || continue
    if [ -L "$pending" ] || [ ! -f "$pending" ]; then reply=""; return; fi
    ! newer "$pending" "$reply" || reply=$pending
  done
}
still_checked() {
  local head before=$joined joined="" unpushed=""
  [ -f "$kept.lock/$owner" ] || return 1
  if unread_reply; then return 1; fi
  latest_seen
  [ "$reply" = "$close" ] || return 1
  if [ -e "$closes/.$name.lock" ]; then node "$locker" check "$closes/.$name.lock" || return 1; fi
  [ -f "$close" ] && [ ! -L "$close" ] || return 1
  local saved
  saved=$(cat "$close" && printf .) && [ "${saved//$cr/}" = "$close_text." ] || return 1
  local path
  if [ "${sharers:-0}" = 0 ]; then
    if [ -n "$own" ]; then
      head=$(git -C "$cwd" rev-parse --verify HEAD) && [ "${head%$cr}" = "$listed_head" ] || return 1
    fi
    unpushed_in "$cwd"
  fi
  while IFS= read -r path; do
    [ -n "$path" ] && [ ! "$path" -ef "$cwd" ] || continue
    unpushed_in "$path" named
  done <<<"$named"
  [ -z "$unpushed" ] && [ "$joined" = "$before" ]
}
not_ended() {
  reason=${1//$tab/ }
  reason=${reason//$nl/ }
  echo "      not ended: $reason"
}
end_worker() {
  local listed_pid=$pid fresh now others jobs pid began extra="" stopping="" t child busy archive how plan chat asks_stand ended="" swept=""
  # The listing's PR lookups take seconds, so everything the end depends on is
  # read again here, together, before anything stops. hc ls first, so a worker
  # that moved keeps its news for hq's wait.
  # In one row: its status and turn, how many agents are at work in its folder
  # now, then two lists with "-" for none: the agents under it, itself or through
  # another, that are at work, since its end would take them along, and what it
  # would stop, each as <address>:<turn>, with no turn for a server.
  fresh=$(hc ls --json) || fresh=""
  IFS=$tab read -r now others busy extra <<<"$(jq -r --arg w "$address" --arg me "$HC_TERMINAL_ID" --arg cwd "$cwd" --arg own "$own" "$inside$agents"'
    .terminals as $all
    | def under($p): $all[] | select(.parent == $p) | ., under(.address);
    [([$all[] | select(.address == $w) | "\(.status // "") \(.turn)"][0] // "-"),
    ([$all[] | select(at_work and .address != $w and inside($cwd))] | length | tostring),
    ([under($w) | select(at_work) | .name // .address] | join(", ") | if . == "" then "-" else . end),
    ([$all[]
      | select(.parent == $w)
      | "\(.address):\(if is_agent then .turn else "" end)"] | join(" ") | if . == "" then "-" else . end)]
    | join("\t")' <<<"$fresh" 2>/dev/null)"
  extra=${extra%$cr} now=${now#-}
  if [ "$now" != "$status $turn" ]; then
    not_ended "$name is ${now%% *} at turn ${now##* } now, not $status at turn $turn"
    return
  fi
  if [ -n "$own" ] && [ "${sharers:-0}" = 0 ] && [ "$others" != 0 ]; then
    not_ended "another agent started in $name's worktree since the listing"
    return
  fi
  if [ "$busy" != - ]; then
    not_ended "${busy:-something}, which it started, is at work"
    return
  fi
  # Once more from hc get, which can't take news now, since the sweep below
  # adds a second or so before hc kill.
  IFS=$tab read -r now jobs pid began chat plan <<<"$(hc get "$address" --json | jq -r '
    ["\(.status.state // "") \(.turn)", ([(.records // {})[] | select(.state == "working")] | length | tostring),
     (.pid // "-" | tostring), (.created_ms // "-" | tostring), (.labels["tc.session"] // "" | if . == "" then "-" else . end),
     .labels["tc.plan"] // ""] | join("\t")' 2>/dev/null)"
  plan=${plan%$cr} pid=${pid#-} began=${began#-}
  if [ -z "$pid" ] || [ "$pid" != "$listed_pid" ] || [ -z "$began" ] || [ "$began" != "$created" ] ||
     ! saved_at "$close" || [ "$((began / 1000))" -gt "$REPLY" ]; then
    not_ended "$name's terminal changed or couldn't be identified"
    return
  fi
  if ! still_checked; then
    not_ended "$name's reply or checkout changed or couldn't be checked"
    return
  fi
  if [ "$now" != "$status $turn" ]; then
    not_ended "$name is ${now%% *} at turn ${now##* } now, not $status at turn $turn"
    return
  fi
  if [ "$jobs" != 0 ]; then
    not_ended "$name started background work since the listing"
    return
  fi
  # What it would stop is its children, like a dev server it started, and any
  # server still running in its own worktree. A shared checkout's servers may be
  # someone else's. With another session at work there, all of it stays.
  [ "$extra" != - ] && [ "${sharers:-0}" = 0 ] || extra=""
  for child in $extra; do
    t=${child%%:*} child=${child#*:} stopping="$stopping $t"
    forget "$t"
    local parent="" born child_pid child_turn
    [ -n "$child" ] || parent=$address
    born="" child_pid=""
    if jq -e --arg t "$t" --arg p "$address" --arg turn "$child" 'any(.terminals[];
      .address == $t and .parent == $p and ($turn == "" or (.turn|tostring) == $turn))' <<<"$terminals" >/dev/null; then
      read -r born child_pid child_turn <<<"$(hc get "$t" --json | jq -r --arg t "$t" --arg p "$address" --arg turn "$child" '
        select(.address == $t and .parent == $p and .created_ms > 0 and .pid > 0 and ($turn == "" or (.turn|tostring) == $turn))
        | "\(.created_ms) \(.pid) \(.turn)"')"
      child_turn=${child_turn%$cr}
    fi
    if [ -z "$born" ] || ! starting_end "$t" "$born" child "$child_turn" ||
       ! QUIT_PARENT="$parent" QUIT_CREATED="$born" QUIT_PID="${child_pid%$cr}" bash "$here/quit.sh" ${child:+--unless-moved "$child"} "$t" "$quit_seconds" >/dev/null; then
      remember "$t"
      if [ -n "$parent" ]; then
        not_ended "couldn't verify or stop $name's server $t${ended:+; stopped its terminals$ended}"
      else
        not_ended "$t, which it started, took a new turn, has words unsent in its input, or didn't quit on /exit${ended:+; stopped its terminals$ended}"
      fi
      return
    fi
    remove_finished "$t" "$born" "$child_turn" || { not_ended "couldn't verify $t had finished"; return; }
    rm "$receipt"
    ended="$ended $t"
  done
  # Those take seconds, and what a turn begun meanwhile runs isn't left over.
  if [ -n "$extra" ] && ! QUIT_RESUME="$resuming" QUIT_CREATED="$began" QUIT_PID="$pid" bash "$here/quit.sh" --look-turn "$turn" "$address" >/dev/null; then
    not_ended "$name took a new turn, or couldn't be read, while its terminals were being stopped${ended:+; stopped$ended}"
    return
  fi
  # What it started outside hc, like a dev server, a test run holding a lock,
  # or a headless browser from a background shell, while its agent process is
  # still there to trace them to. In a shared checkout only what its agent
  # started counts, since other sessions run there too. orphans.sh says what
  # it stopped.
  if [ "${sharers:-0}" = 0 ] && may_have_children "$pid"; then
    # A checkout alone never identifies who launched a process, even in a dedicated worktree.
    swept=$(bash "$here/orphans.sh" --end-shared "$cwd" "${pid:-0}" "$address" $stopping)
  fi
  if ! still_checked; then
    not_ended "$name's reply or checkout changed or couldn't be checked"
    return
  fi
  starting_end "$address" "$began" "$name" "$turn" "$close_text" || { not_ended "couldn't record $name's identity"; return; }
  forget "$address"
  # /exit first, so a Claude Code worker archives its Remote Control session.
  if ! how=$(QUIT_RESUME="$resuming" QUIT_CREATED="$began" QUIT_PID="$pid" bash "$here/quit.sh" --unless-moved "$turn" "$address" "$quit_seconds"); then
    remember "$address"
    case "$how" in
      typed) how="has words unsent in its input" ;;
      stayed) how="didn't quit on /exit, and stays open," ;;
      *) how="took a new turn, or couldn't be read," ;;
    esac
    not_ended "$name $how while its leftovers were being stopped${ended:+; stopped its terminals$ended too}"
    indented "$swept"
    return
  fi
  if ! remove_finished "$address" "$began" "$turn"; then
    not_ended "hc rm $address failed, so $name may still be running"
    indented "$swept"
    return
  fi
  removed=1
  rm "$receipt"
  [ "$agent" != claude-code ] || [ "$chat" = - ] || chats="$chats $chat"
  judge_asks
  archive="$state/closes-archive/$name-$(date +%Y-%m-%d-%H%M%S)-$$-$RANDOM.md"
  if ! (
    lock="$closes/.$name.lock"
    node "$locker" take "$lock" "$owner" >/dev/null || exit 1
    trap 'rm "$lock/$owner" && rmdir "$lock"' EXIT
    if unread_reply; then exit 1; fi
    [ -f "$close" ] && [ ! -L "$close" ] && current=$(cat "$close" && printf .) && [ "${current//$cr/}" = "$close_text." ] &&
      mkdir -p "$state/closes-archive" && (set -C; : >"$archive") &&
      cp -p "$close" "$archive" && cmp -s "$close" "$archive" && rm "$close"
  ); then
    echo "      ended $name ($address), but couldn't archive its close safely. Check $close."
    return
  fi
  if [ "$hint" = pause ]; then
    echo "      paused $name ($address)${ended:+, and its terminals$ended}; keep its board line, and when the wait on $who ends, start it fresh from its close at $archive"
  else
    echo "      ended $name ($address)${ended:+, and its terminals$ended}; its close is in closes-archive/"
  fi
  indented "$swept"
  if [ -f "$state/job-times.jsonl" ]; then
    node "$here/job-times.mjs" "$state" "$hint" "$name" "$address" "$changed" "$chat" "$began" </dev/null 2>/dev/null ||
      echo "        couldn't record this timing"
  fi
  [ "$hint" = pause ] || off_schedule
  mark_asks "$archive"
  [ "$hint" = pause ] || file_report "$(task_folder "$plan")" "$archive"
  rule_changes
  if [ "$agent" = claude-code ] && [ "$how" = killed ]; then
    echo "        it didn't quit on /exit, so it was killed; if it was on the claude.ai session list, a helper tries to take it off, and unlist.log says how that went"
  fi
}

# What --apply last wrote on each worker, for question_settled.
text=""
if [ -e "$kept" ] || [ -L "$kept" ]; then
  [ -f "$kept" ] && [ ! -L "$kept" ] && text=$(cat "$kept") ||
    { echo "Can't read $kept, so all workers stay."; exit 1; }
  text=${text//$cr/}
fi
split "$text"
last_kept=("${lines[@]}")
# The new list takes its place once it's whole, since the sidebar's Close
# finished reads this one meanwhile, and would close a worker missing from it.
if [ -n "$apply" ]; then
  # Keep the holds of other HQs and workers not inspected in this listing.
  (set -C; : >"$kept.$$") || exit 1
  writing_list=1
  present=$(jq -er '.terminals | select(type == "array" and all(.[]; .address | type == "string" and length > 0)) |
    map(select(.state != "finished") | .address) | join("\n")' <<<"$terminals") ||
    { echo "Can't confirm the terminal list, so existing holds stay."; exit 1; }
  present=${present//$cr/}
  for l in "${last_kept[@]}"; do
    case "$nl$present$nl" in *"$nl${l%%$tab*}$nl"*) ;; *) continue ;; esac
    case "$nl$workers" in *"$nl${l%%$tab*}$tab"*) ;; *) printf '%s\n' "$l" >>"$kept.$$" || exit 1 ;; esac
  done
fi
if [ -n "$apply" ] && [ -d "$closes/reports" ] && [ ! -L "$closes" ] && [ ! -L "$closes/reports" ]; then
  # Full closes that weren't filed in a ticket's folder.
  find "$closes/reports" -name '*.md' -mtime +30 -exec rm -f {} + 2>/dev/null
  # save-close.sh stages a second copy here. A kill can leave it behind.
  # A hidden file in closes itself could be the only copy of an older reply.
  time_now
  now=$REPLY
  for copy in "$closes/reports"/.*.??????; do
    [[ ${copy##*/} =~ ^\.[A-Za-z0-9][A-Za-z0-9_-]*\.[A-Za-z0-9]{6}$ ]] || continue
    [ -f "$copy" ] && [ ! -L "$copy" ] || continue
    if ! saved_at "$copy" || ! [[ $REPLY =~ ^[0-9]+$ && $now =~ ^[0-9]+$ ]]; then
      echo "Couldn't verify the age of $copy, so it stays."
      continue
    fi
    (( now - REPLY > 86400 )) || continue
    rm "$copy" || echo "Couldn't remove the interrupted report copy $copy."
  done
fi

# OpenCode saves a separate reply if the normal name is busy. A longer worker name can start the same way.
pending_suffix='^-pending-[0-9]{13}-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.md$'
# The list comes in on its own descriptor so no command in the loop can read it.
while IFS=$tab read -r address name cwd agent status turn others child_servers own_servers own_live own_agents neighbors <&3; do
  [ -n "$address" ] || continue
  if [ -n "$apply" ] && [ "$SECONDS" -ge 40 ]; then
    prior=""
    for l in "${last_kept[@]}"; do
      case "$l" in "$address$tab$turn$tab"*) prior=$l ;; esac
    done
    echo "keep  $name ($address): 40 seconds have passed, so this worker waits for the next sweep"
    if [ -n "$prior" ]; then printf '%s\n' "$prior"
    else printf '%s\t%s\t0\t1\twaiting for the next sweep\n' "$address" "$turn"; fi >>"$kept.$$" || exit 1
    continue
  fi
  # The lists the listing gave each worker, "-" for none.
  [ "$child_servers" != - ] || child_servers=""
  [ "$own_servers" != - ] || own_servers=""
  [ "$own_live" != - ] || own_live=""
  [ "$own_agents" != - ] || own_agents=""
  [ "$neighbors" != - ] || neighbors=""
  # An unread close wins over a seen one, since it is from a newer turn.
  unread=""
  if unread_reply; then unread=1; else latest_seen; fi
  close=$reply
  slurp "$close"
  close_text=$text
  prs=""
  named=""
  leaves=""
  lookup_failed=""
  own_merged=""
  own_line "$name" "${board_lines[@]}"
  named_now=""
  names_it "$needs_you" "$name" && named_now=1
  was_named=""
  for l in "${last_kept[@]}"; do
    case "$l" in "$address$tab$turn$tab"*) l=${l#"$address$tab$turn$tab"} was_named=${l%%"$tab"*} ;; esac
  done

  finished=""
  busy=""
  unseen=""
  pid="" created="" look_app=""
  stale=""
  if [ "$status" = done ] && { [ -n "$unread" ] || [ ! -f "$close" ]; }; then
    # Its news hasn't reached hq, so it isn't read through hc get.
    unseen=1
  elif [ "$status" = done ]; then
    look_closer
    if close_predates_turn; then
      stale=1
    elif is_stop_notice "$close"; then
      stale=notice
    elif [ "$busy" = 0 ]; then
      finished=1
    fi
  elif [ "$agent" = opencode ] && [ -f "$close" ] && ! board_says_waiting; then
    finished=1
    # A failed or interrupted turn reads idle too, and leaves a notice, or with
    # an older tc-context the close of an earlier turn. One hq hasn't read isn't
    # read through hc get, as above.
    if [ -z "$unread" ]; then
      look_closer
      if close_predates_turn; then finished="" stale=1; fi
      if is_stop_notice "$close"; then finished="" stale=notice; fi
    fi
  fi

  # The default branch is skipped, since a fork's PR can also come from a
  # branch called main and would be counted as this worker's.
  # Asked only of a finished one, since nothing else here needs it.
  branch="" into=""
  if [ -n "$finished" ]; then
    default_ref "$cwd"
    branch=$on_branch
  fi
  # A repo with no remote has no PRs, and gh fails on one. A look for remotes that fails says nothing about them.
  remotes=""
  if [ -n "$branch" ] && [ "origin/$branch" != "$into" ]; then
    remotes=$(git -C "$cwd" remote 2>/dev/null) || lookup_failed=1
  fi
  if [ -n "$remotes" ]; then
    said=$(cd "$cwd" && gh pr list --head "$branch" --state all \
      --json number,state,url,headRefOid) || lookup_failed=1
    case "$said" in
      "" | "[]" | "[]$cr") found="" ;;
      *) found=$(jq -r '.[] | "\(.state) \(.number) \(.url) \(.headRefOid // "")"' <<<"$said") || lookup_failed=1 ;;
    esac
    split "${found//$cr/}"
    for l in "${lines[@]}"; do
      oid=${l##* }
      prs=$prs${l% *}$nl
      case "$l" in "MERGED "*) took_all "$oid" && own_merged=1 ;; esac
    done
  fi

  if [ -n "$finished" ] && [ -f "$close" ]; then
    # Worktree paths the close names, in either slash style, with the markup
    # and punctuation around them trimmed off.
    split "${close_text//\\//}"
    found "$a_worktree" 0
    split "$REPLY"
    for l in "${lines[@]}"; do
      while [[ $l == [^A-Za-z~/]* ]]; do l=${l#?}; done
      case "$l" in "~"*) l=$HOME${l#?} ;; esac
      while [[ $l == *[^A-Za-z0-9_-] ]]; do l=${l%?}; done
      [ -n "$l" ] || continue
      case "$nl$named" in *"$nl$l$nl"*) ;; *) named=$named$l$nl ;; esac
    done
    REPLY=${named%"$nl"}
    sorted
    named=$REPLY
    split "$close_text"
    found 'https://[A-Za-z0-9.-]+/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/pull/[0-9]+' 0
    urls=$REPLY
    branches=$branch
    if [ -n "$urls" ]; then
      # A branch it was on before the one it has now is its own too, where the checkout is.
      if is_own_worktree "$cwd"; then
        past_branches "$cwd"
        branches="$branches ${REPLY//$nl/ }"
      fi
      split "$named"
      for path in "${lines[@]}"; do look_at "$path" && branches="$branches $on_branch"; done
    fi
    # gh gives a token set for one company's server to any server but github.com, so one this repo has no remote on isn't
    # asked with it.
    remotes=$(git -C "$cwd" config --get-regexp '^remote\..*\.url$' 2>/dev/null)
    for url in $urls; do
      host=${url#https://} host=${host%%/*} ask=(gh)
      [[ $remotes == *[@/]"$host"[:/]* ]] || ask=(env -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN gh)
      said=$("${ask[@]}" pr view "$url" --json number,state,url,headRefName,headRefOid,author) || lookup_failed=1
      [ -n "$said" ] || continue
      found=$(jq -r '[.state, (.number | tostring), .url, .headRefName // "", .headRefOid // "", .author.login // ""]
        | map(if . == "" then "-" else . end) | join(" ")' <<<"$said") || { lookup_failed=1; continue; }
      read -r now number link head oid author <<<"${found%$cr}"
      [ "$oid" != - ] || oid=""
      whose=OPEN
      case " $branches " in *" $head "*) ;; *) [ "$head" = - ] || whose=OTHER ;; esac
      # Pushed under another name, like `git push origin HEAD:ABC-123`, it's still its own when its last
      # commit was made here. A worktree made to review that PR holds the commit too, but only fetched it.
      if [ $whose = OTHER ] && [ -n "$oid" ] && is_own_worktree "$cwd"; then
        head_log "$cwd"
        split "$log"
        any_line "^$oid (commit|cherry-pick|revert|am|rebase|merge .*: Merge made|pull .*(pick|finish|Merge made))" && whose=OPEN
      fi
      [ $whose = OPEN ] && [ "$now" = MERGED ] && took_all "$oid" && own_merged=1
      # One you opened may still be this worker's, from a worktree since removed or another repo, so only
      # someone else's PR is surely one it reviewed.
      if [ $whose = OTHER ]; then
        logins_on "$host"
        [ -n "$REPLY" ] && [ "$author" != - ] || whose=UNPLACED
        case " $REPLY " in *" $author "*) whose=UNPLACED ;; esac
      fi
      [ "$now" != OPEN ] || now=$whose
      prs=$prs"$now $number $link"$nl
    done
  fi
  REPLY=${prs%"$nl"}
  sorted
  prs=$REPLY

  unpushed=""
  joined=""
  own=""
  listed_head=""
  sharers=0
  holds=""
  if [ -n "$finished" ]; then
    is_own_worktree "$cwd" && own=1
    # Another agent still at work in its worktree, like the session it
    # handed off to, owns the loose work there and may use what runs there.
    [ -n "$own" ] && sharers=$others
    if [ -n "$apply" ] && [ -n "$own" ]; then
      listed_head=$(git -C "$cwd" rev-parse --verify HEAD 2>/dev/null) || listed_head=""
      listed_head=${listed_head%$cr}
    fi
    [ "${sharers:-0}" = 0 ] && unpushed_in "$cwd"
    # Servers --apply would stop with it: its children, and in its own
    # worktree any server hq started there.
    server_list=$child_servers
    [ -z "$own" ] || server_list=$own_servers
    servers=0
    for l in $server_list; do servers=$((servers + 1)); done
    # And what it started outside hc, which matters only when its close leaves
    # something running. That is all its agent runs, whatever program and
    # wherever, like an upload, since on Windows the end takes it along, and in
    # its own worktree a dev tool whose parent has ended. A failed look counts,
    # and one server is enough to know of.
    if [ "$servers" = 0 ] && [ -z "$unread" ] && [ -f "$close" ] && leaves_running; then
      just_pid
      up_for=0
      [ -n "$own" ] || up_for=9999999999
      read_table
      if outside=$(ORPHANS_TABLE=$table ORPHANS_ANYWHERE=1 bash "$here/orphans.sh" --started "$cwd" "${pid:-0}" "$up_for" 2>/dev/null); then
        split "$outside"
        for l in "${lines[@]}"; do case "$l" in "would stop "*) servers=1 ;; esac; done
      else
        servers=1
      fi
    fi
    while IFS= read -r path; do
      [ -z "$unpushed" ] || break
      [ "${sharers:-0}" != 0 ] && [ "$path" -ef "$cwd" ] && continue
      [ -z "$path" ] || unpushed_in "$path" named
    done <<EOF
$named
EOF
    if [ "${sharers:-0}" != 0 ] && [ -z "$unread" ]; then
      just_pid
      holds=$(still_holds)
    fi
  fi

  number_prs

  # $quiet is 1 for a reason that is no cause for wait-guard.sh to speak up,
  # since the worker isn't finished or what it waits on shows elsewhere. It is
  # "until" for one the guard can see has passed: a close since read, or a
  # Needs you line since removed.
  quiet=1
  if board_says_standing; then
    hint=keep why="its board line says it is the standing edit worker"
  elif [ -z "$finished" ] && board_says_waiting; then
    hint=keep why="its board line says a message waits for its next run"
  elif [ -n "$unseen" ] && [ -n "$unread" ]; then
    quiet=until hint=keep why="its close is unread: run news.mjs"
  elif [ -n "$unseen" ]; then
    hint=check why="no close file, so its result can't be judged"
  elif [ "$stale" = notice ]; then
    hint=check why="its last turn left a notice, not a close: ${close_text%%, with no close*}"
  elif [ -n "$stale" ]; then
    hint=check why="its last turn left no close, like one that failed or a usage limit stopped, so its close is from an earlier turn"
  elif [ -z "$finished" ] && [ "$status" = done ]; then
    hint=check why="its turn is over, but ${busy:-some} background job(s) still run"
  elif [ -z "$finished" ] && [ "$agent" = opencode ]; then
    quiet=0 hint=check why="idle with no close, so it may not have finished"
  elif [ -z "$finished" ]; then
    quiet=0 hint=check why="idle without finishing a turn"
  elif [ ! -f "$close" ]; then
    hint=check why="no close file, so its result can't be judged"
  elif [ -n "$unread" ]; then
    quiet=until hint=keep why="its close is unread: run news.mjs"
  elif [ -n "$open" ] && can_pause; then
    hint=pause why="done and waiting on $who with PR $open open, and nothing is uncommitted or unpushed"
  elif [ -n "$open" ]; then
    hint=keep why="PR $open is still open"
  elif [ -n "$named_now" ]; then
    quiet=until hint=keep why="Needs you on the board still names it"
  elif close_still_asks; then
    quiet=0 hint=keep why="its close asks you something"
  elif shows_version; then
    hint=keep why="it showed a version and waits for your next words"
  elif [ "${servers:-0}" != 0 ] && leaves_running; then
    quiet=0 hint=keep why="its close leaves a server up for you to try"
  elif [ "${sharers:-0}" != 0 ] && waits_on_me; then
    quiet=0 hint=check why="its board line waits on you"
  elif [ -n "$holds" ]; then
    quiet=0 hint=check why="another agent works in its worktree, and ending this one could stop $holds there"
  elif [ -n "$lookup_failed" ]; then
    quiet=0 hint=check why="a PR lookup failed, so its PRs are unknown"
  elif [ -n "$unplaced" ]; then
    quiet=0 hint=check why="its close links PR $unplaced, still open, and nothing says whether it's its own"
  elif [ -n "$unpushed" ]; then
    quiet=0 hint=check why="$unpushed"
  elif [ "${sharers:-0}" != 0 ]; then
    hint=end why="done with its close read; another agent works in its worktree, so only the session ends and what runs there stays"
  elif [ -n "$joined" ]; then
    hint=end why="done with its close read and its commits joined in $joined, so its worktree and branch stay until that is on the default branch"
  else
    hint=end why="done with its close read, no open PR of its own, and nothing unpushed${merged:+ (PR $merged merged)}"
  fi

  # Only --apply looks, since it takes a second and only matters to an end.
  case "$apply$hint" in
    1end | 1pause)
      resuming=""
      receipt="$state/.finishing-$address-$created-$name.$turn"
      if [ -f "$receipt" ] && [ ! -L "$receipt" ] && [ "$(cat "$receipt" && printf .)" = "$close_text." ]; then resuming=1; fi
      if [ "$SECONDS" -lt 40 ]; then
        words=$(unsent_words)
        [ -z "$words" ] || quiet=0 hint=keep why="words wait unsent in the input of $words, or it can't be read"
      fi
      if [ "$hint" != keep ] && [ "$SECONDS" -ge 40 ]; then
        quiet=1 hint=keep why="40 seconds have passed, so this ending waits for the next sweep"
      fi ;;
  esac
  printf '%-5s %s (%s): %s\n' "$hint" "$name" "$address" "$why"
  [ -n "$apply" ] || continue
  case "$hint" in
    end | pause)
      removed="" reason="could not confirm a safe end"
      end_worker
      forget_table
      [ -n "$removed" ] || printf '%s\t%s\t%s\t0\t%s\n' "$address" "$turn" "${was_named:-0}" "$reason" >>"$kept.$$" || exit 1 ;;
    *)
      [ -n "$named_now" ] && was_named=1
      printf '%s\t%s\t%s\t%s\t%s\n' "$address" "$turn" "${was_named:-0}" "$quiet" "$why" >>"$kept.$$" || exit 1 ;;
  esac
done 3<<EOF
$workers
EOF
if [ -n "$apply" ]; then
  [ -f "$kept.lock/$owner" ] && mv -f "$kept.$$" "$kept" || exit 1
  writing_list=""
fi
# What each ended one ran on, cost and came to, for the model table. Beside the rest, since a long chat takes seconds to read.
[ -z "$chats" ] || ! command -v token-spend >/dev/null || (token-spend jobs add $chats </dev/null >/dev/null 2>&1 &)

# What workers started outside hc and left running, across every worktree
# and the temp folder. It only lists; --apply stopped an ended worker's own.
ORPHANS_TABLE=$table bash "$here/orphans.sh"
