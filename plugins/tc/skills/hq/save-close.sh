#!/usr/bin/env bash
# Claude Code end-of-turn hook for hq. Saves a named Herdr desktop agent's last
# message to ~/.local/state/hq/closes/<name>.md, so hq reads the whole close
# instead of a screen that cuts long ones off. A full one, with its Checks: line,
# is also kept in closes/reports/. One hq hasn't read yet is never replaced: what
# comes after it, like "CI passed", goes below it. A note from a worker that only
# waits on its own background work is marked as one, and its full close replaces it.
# One hq has read is copied to closes-archive/ when the worker closes again. On a turn that an API error or
# an interrupt ends, it saves a one-line notice instead. settings.json runs it
# on Stop, StopFailure, and Interrupt; it must stay portable to Git Bash on
# Windows and bash 3.2 on macOS.

dir="$HOME/.local/state/hq"
[ -d "$dir" ] || exit 0 # hq has never run on this machine

input=$(cat)

[ -n "$HC_TERMINAL_ID" ] || exit 0
# A session in a private test window (herdr-app/try.sh) is nobody's worker, whatever its name.
case "${HC_SESSION:-}" in try-*) exit 0 ;; esac

# A worker hq started carries an hc name; a session it picked up only a label.
# hq clears a stale label to an empty string, which counts as no name. A failed
# lookup (hc not answering) just means no name. jq on Windows writes CRLF line
# endings, so every value read from it drops the \r. Every session runs this at
# each turn's end, so one jq reads both the terminal and what Claude Code sent.
# When it can't read that, the name alone is enough to fail out loud below.
me=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null) || me=null
named='(.[0] | [.name, .labels["tc.agent"]] | map(select(. != null and . != ""))[0] // ""), (.[1].hook_event_name // "")'
{ IFS= read -r name; IFS= read -r event; } <<<"$(jq -rs "$named" 2>/dev/null <<<"${me:-null} $input" || jq -rs "$named" 2>/dev/null <<<"$me")"
name=${name%$'\r'} event=${event%$'\r'}

# No dots or slashes, so the name can't point outside closes/.
[[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9_-]*$ ]] || exit 0
[ "$name" = hq ] && exit 0 # hq reads its workers' closes, never its own
# A session started only to try something is named test-<what it tries>, and
# its last message is nobody's close.
case "$name" in test-*) exit 0 ;; esac

# The OpenCode writer and finished-workers share the same lock and pending names.
set -o pipefail
mkdir -p "$dir/closes" || exit 1
file="$dir/closes/$name.md"
lock="$dir/closes/.$name.lock"
native=$$
[ ! -f "/proc/$$/winpid" ] || native=$(<"/proc/$$/winpid")
here=$(cd "$(dirname "$0")" && pwd -P)
owner=""
trap 'if [ -n "$owner" ]; then rm "$lock/$owner" && rmdir "$lock"; fi' EXIT
prepare() {
  local id seconds prior
  seconds=$(date +%s) || exit 1
  printf -v id '%s000-%04x%04x-%04x-4%03x-%04x-%04x%04x%04x' "$seconds" \
    "$RANDOM" "$RANDOM" "$RANDOM" "$((RANDOM & 4095))" "$((32768 | (RANDOM & 16383)))" "$RANDOM" "$RANDOM" "$RANDOM"
  pending="$dir/closes/$name-pending-$id.md"
  # The first complete write must already be visible. A kill between a
  # hidden write and its rename would leave HQ looking at the old reply.
  original=$1
  (umask 077; set -C; printf '%s' "$original" >"$pending") || exit 1
  owner=$(node "$here/../../../../herdr-app/mods/tc-side/owner-lock.mjs" take "$lock" "$native" 1200 --stop-hook) || exit 0
  [ -n "$owner" ] && own_pending && mkdir -p "$dir/closes/seen" || exit 0
  for prior in "$file" "$dir/closes/seen/$name.md"; do
    [ ! -L "$prior" ] && { [ ! -e "$prior" ] || { [ -f "$prior" ] && [ -r "$prior" ]; }; } || exit 0
  done
}

own_pending() {
  [ -f "$pending" ] && [ ! -L "$pending" ] && printf '%s' "$original" | cmp -s - "$pending"
}

# Only the process doing the rename owns a staging file. If the hook dies
# between saves there is no open scratch copy and the pending reply stays.
publish() (
  stage=$(mktemp "${1%/*}/.$name.XXXXXX") || exit 1
  trap 'rm -f "$stage"' EXIT
  printf '%s' "$2" >"$stage" && mv -f "$stage" "$1"
)

finish() {
  if [ "$1" = "$original" ]; then
    # With no text to join, one rename leaves no second copy on a kill.
    own_pending && mv -f "$pending" "$file"
  elif publish "$file" "$1"; then
    # HQ may already have moved the pending reply into seen/.
    own_pending && rm -f "$pending"
  fi
  exit 0
}

# keep_read: hq moves a close it has read into seen/, over the one before, so that
# one is copied to the archive right before the next one is saved. It keeps its time, which the retro finds its day by.
keep() {
  local dest suffix=${pending##*-}
  mkdir -p "$dir/closes-archive" || return 1
  dest="$dir/closes-archive/$name-$(date +%Y-%m-%d-%H%M%S)-${suffix%.md}_earlier.md"
  (set -C; : >"$dest") && cp -p "$1" "$dest" && cmp -s "$1" "$dest"
}
keep_read() { [ -s "$dir/closes/$name.md" ] || [ ! -s "$dir/closes/seen/$name.md" ] || keep "$dir/closes/seen/$name.md"; }

# A turn that ends on an API error, like a usage limit, runs StopFailure
# instead of Stop, and one an interrupt ends runs Interrupt, so neither leaves
# a close. A one-line notice becomes the unread close instead, so hq hears why
# the worker went quiet. finished-workers.sh reads that first line, in the
# shape notice_line matches, to keep such a worker from being ended.
notice_line='^Turn (stopped on [a-z_]+|interrupted \([a-z_]+, [a-z_]+\)), with no close'
if [ "$event" = StopFailure ] || [ "$event" = Interrupt ]; then
  # Claude Code ignores these events' exit codes, so nothing here can keep the
  # worker going; a failure only loses the notice.
  field() { printf '%s' "$input" | jq -r --arg k "$1" '.[$k] // empty | tostring' 2>/dev/null | tr -d '\r'; }
  word() { case "$1" in *[!a-z_]* | '') echo unknown ;; *) echo "$1" ;; esac; }
  if [ "$event" = StopFailure ]; then
    # last_assistant_message holds the error text here, not Claude's words.
    text=$(field last_assistant_message)
    details=$(field error_details)
    case "$text" in *"$details"*) ;; *) text="${text:+$text }($details)" ;; esac
    text=$(printf '%s' "$text" | tr -s '\r\n\t ' ' ' | cut -c1-300)
    notice="Turn stopped on $(word "$(field error)"), with no close: ${text:-no error text}"
  else
    reason=$(word "$(field reason)")
    source=$(word "$(field source)")
    # A rewind or an edited prompt starts the next turn at once.
    [ "$reason" = rewind ] && exit 0
    notice="Turn interrupted ($source, $reason), with no close."
    # Only a person's or another session's stop request is an Esc. A denial or a system stop leaves it blocked.
    if [ "$reason" = stop ] && [ "$source" != system ]; then
      notice="$notice An Esc or another stop request ends a turn this way, so it isn't a crash."
    else
      notice="$notice A permission denial, a hook, or a service stopped it, so it may be blocked: read its screen."
    fi
  fi
  prepare "$notice"$'\n'
  # A close hq hasn't read yet stays below the notice, so the notice never
  # costs hq a real close. An earlier notice is replaced by the new one.
  earlier=""
  if [ -s "$file" ]; then
    if head -n 1 "$file" | grep -qE "$notice_line"; then
      earlier=$(sed -n '/^The close before it, still unread:$/,$p' "$file" | sed 1d) || exit 0
    else
      earlier=$(cat "$file") || exit 0
    fi
  fi
  keep_read || exit 0
  [ -z "$earlier" ] || notice="$notice"$'\n\nThe close before it, still unread:\n'"$earlier"
  finish "$notice"$'\n'
fi

# Exit 1 for a failed first save. Exit 2 would keep Claude working. Once
# the reply is visible, a failed join just leaves the pending copy for HQ.
# Buffer the whole reply before creating its pending file. Keep trailing newlines.
message=$(printf '%s' "$input" | jq -j '.last_assistant_message // empty' | tr -d '\r' && printf .) || exit 1
message=${message%.}
[ -n "$message" ] || exit 0
prepare "$message"

# finished-workers.sh reads this one beside a later note, and files it as the
# report of a ticket with no doc. The address keeps a
# later worker of the same name from getting it. Losing the copy loses no close.
# The first or next version of a quick change is news like a full close, or HQ would hear of it only once CI ends.
full="" note="" unread=""
if grep -qiE '^[*_ ]*checks:' "$pending" || head -n 1 "$pending" | grep -qE '^[*_ ]*(First|Next) version is live'; then
  full=1
  mkdir -p "$dir/closes/reports" && publish "$dir/closes/reports/$name-$HC_TERMINAL_ID.md" "$message" || exit 0
fi
# A note while its own background work runs isn't news: the worker comes back once that work ends. The first line
# is in the shape finished-workers.sh reads as no close.
waiting="Turn waits on background work, with no close. It said:"
[ -n "$full" ] || note=$(jq -r 'select(any((.records // {})[]; .state == "working")) | "1"' <<<"$me" 2>/dev/null | tr -d '\r')
# What hq hasn't read stays whole, whichever session wrote it, and this goes
# below it. Only a stop notice on top comes off, since the worker has carried
# on. The heading is the one finished-workers.sh puts over a note in a report,
# and its close_asks reads what is above and below it.
if [ -s "$file" ]; then
  if head -n 1 "$file" | grep -qE "$notice_line"; then
    unread=$(sed -n '/^The close before it, still unread:$/,$p' "$file" | sed 1d) || exit 0
  else
    unread=$(cat "$file") || exit 0
  fi
  # Below its mark, a note goes once the full close is in, which says all of it again. A copy stays, for a question only it has.
  if [ "${unread%%$'\n'*}" = "$waiting" ]; then
    unread=${unread#"$waiting"$'\n\n'}
    [ -z "$full" ] || { keep "$file" || exit 0; unread=""; }
  else
    [ -z "$unread" ] || note=""
  fi
fi
keep_read || exit 0
[ -z "$unread" ] || message="$unread"$'\n\n## After that\n\n'"$message"
[ -z "$note" ] || message="$waiting"$'\n\n'"$message"
finish "$message"
