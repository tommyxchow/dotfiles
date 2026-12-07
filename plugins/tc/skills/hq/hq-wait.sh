#!/usr/bin/env bash
# For hq: the one background wait HQ keeps, run with the Bash tool's
# background flag. It returns only for news: what `hc wait --children any`
# prints for a child's news or a message typed to HQ, "reason: watcher" and
# the flags when the transcript watcher, run every two minutes, flags one of
# HQ's workers, "reason: moved" when a child's turn or status changed while
# the wait stayed silent, which a real wait once did for 52 minutes, or the
# wait's own `"reason":"timeout"` after two hours. The checks run in this
# shell, so waiting costs HQ no model calls. Portable to Git Bash and bash 3.2
# on macOS.
#
# The two hours run as a loop of short waits, because on hc 0.1.23 a stopped
# `hc wait` keeps running inside the core until its own --timeout and takes
# the next child's news. Every stop below, and HQ's, leaves such a ghost, and
# a short wait keeps its life short. News a ghost takes is still caught by
# the moved check, and news it took between two runs by the first comparison,
# since each run hands its list of children to the next. A newer hc returns at
# once with an empty list when no child is working, which the loop reads as nothing yet: it asks again at the next
# check rather than spin or wake HQ.
#
# It starts again with HQ's process id as its argument, so the id is on its
# command line: hq-waits.sh counts this script as HQ's wait by that id, since
# on Windows the parent chain from this script up to HQ breaks.
here="$(cd "$(dirname "$0")" && pwd)"
foreground() { hc get "$HC_TERMINAL_ID" --json 2>/dev/null | jq -r '.foreground.pid // empty' 2>/dev/null | tr -d '\r'; }
owner="$1"
if [ -z "$owner" ]; then
  owner=$(foreground)
  [ -n "$owner" ] && exec bash "$0" "$owner"
fi

# Seconds between checks, seconds one hc wait runs, and seconds in all; tests
# set them lower. A restart costs one hc call, so the inner wait is as short
# as that allows without churning.
every="${HQ_WATCH_EVERY:-120}"
inner="${HQ_WAIT_INNER:-300}"
total="${HQ_WAIT_TOTAL:-7200}"
out=$(mktemp)
flags=$(mktemp)
stop=$(mktemp -u)
nap=$(mktemp)
before=$(mktemp)
moved=$(mktemp)
step=$(mktemp) # the pid of the loop's running hc wait or pause
halt=$(mktemp -u)
# The children as the last run left them, kept while HQ's state folder exists.
handoff="$HOME/.local/state/hq/wait-children"

# HQ's children as "<address> <name> <turn> <status>". hc ls marks no news
# seen, unlike hc get on a child, so reading it leaves the wait its news.
children() {
  local listed
  listed=$(hc ls --json 2>/dev/null) && [ -n "$listed" ] || return 1
  printf '%s\n' "$listed" | tr -d '\r' |
    jq -r --arg me "$HC_TERMINAL_ID" '.terminals[] | select(.parent == $me) | "\(.address) \(.name // "-") \(.turn // 0) \(.status // "-")"'
}
# The children whose turn moved, that blocked or hit an error, or that are
# gone, between two lists; a child new since the first counts from turn 0.
changed() {
  awk 'FILENAME == ARGV[1] { turn[$1] = $3; status[$1] = $4; name[$1] = $2; next }
    { seen[$1] = 1; was = ($1 in turn) ? turn[$1] : 0 }
    $3 != was { print $1 " " $2 ": turn " was " to " $3 ", " $4; next }
    ($4 == "blocked" || $4 == "error") && status[$1] != $4 { print $1 " " $2 ": " $4 }
    END { for (a in turn) if (!(a in seen)) print a " " name[a] ": exited" }' "$1" "$2"
}
# Ends the loop from the checker. The loop reads $halt after it records each
# step, so a step it starts while this runs is stopped either here or there.
end_loop() {
  touch "$halt"
  kill "$(cat "$step" 2>/dev/null)" 2>/dev/null
}
# What a finished wait printed: timeout, idle (the empty list a newer hc
# gives when no child is working), none, or news, which covers a message, a
# failure, and anything this doesn't recognize, so nothing unknown loops.
kind() {
  [ -n "$(tr -d ' \r\n' <"$out")" ] || { echo none; return; }
  tr -d '\r' <"$out" | jq -r '
    if .reason == "timeout" then "timeout"
    elif .reason == "children" and .children == [] then "idle"
    else "news" end' 2>/dev/null || echo news
}
news=""
code=0
# The first list takes the last run's entry for each child both have, when
# that run was this HQ's (same terminal and process) and ended within the two
# hours, so a child that moved between runs, while no wait ran or a ghost took
# its news, shows as moved at once. A child the last run didn't list starts
# from now, and one gone since is left out, since HQ may have ended it. A list
# hc couldn't give is taken again at the next check rather than compared, so
# a failed hc ls never reads as every child gone.
if children >"$moved.now"; then
  if read -r last_at last_owner last_time 2>/dev/null <"$handoff" &&
    [ "$last_at" = "$HC_TERMINAL_ID" ] && [ "$last_owner" = "${owner:--}" ] &&
    [ $(($(date +%s) - last_time)) -lt "$total" ] 2>/dev/null; then
    awk 'NR == FNR { if (FNR > 1) last[$1] = $0; next } { print (($1 in last) ? last[$1] : $0) }' \
      "$handoff" "$moved.now" >"$before"
    changed "$before" "$moved.now" >"$moved"
    # News hc still holds for a child that moved comes back from a short
    # wait, which ends on its own and so leaves no ghost, and that child
    # leaves the moved list, or HQ would wake for it twice. A ghost took the
    # news of each child left on it.
    if [ -s "$moved" ]; then
      hc wait --children any --timeout 2 >"$out" 2>&1
      code=$?
      if [ "$(kind)" = news ]; then
        news=1
        tr -d '\r' <"$out" | jq -r '.children[]? | select(.ended != false) | .terminal' >"$moved.told" 2>/dev/null
        awk 'FILENAME == ARGV[1] { named[$1] = 1; next } !($1 in named)' "$moved.told" "$moved" >"$moved.now"
        mv "$moved.now" "$moved"
      fi
      touch "$halt"
    fi
  else
    cp "$moved.now" "$before"
  fi
  touch "$before.ok"
fi
# hand_off <file of addresses this run reported>: leaves the next run this
# run's first list, with each child it reported moved on to where it is now.
hand_off() {
  [ -d "${handoff%/*}" ] && [ -e "$before.ok" ] || return 0
  children >"$moved.now" || : >"$moved.now"
  {
    printf '%s %s %s\n' "$HC_TERMINAL_ID" "${owner:--}" "$(date +%s)"
    awk 'FILENAME == ARGV[1] { told[$1] = 1; next }
      FILENAME == ARGV[2] { now[$1] = $0; next }
      ($1 in told) { if ($1 in now) print now[$1]; next }
      { print }' "$1" "$moved.now" "$before"
  } >"$handoff.$$" && mv "$handoff.$$" "$handoff"
}

# The checker's output goes nowhere, so a sleep it leaves behind can't hold
# the background task's output open after this script ends. It stops the loop
# itself and ends when HQ is gone, since this script can be killed outright
# with no chance to run its trap.
# It naps five seconds at a time, so once this script is gone it stops the
# wait within seconds, and hq-waits.sh stops counting it.
(
  while :; do
    waited=0
    while [ "$waited" -lt "$every" ]; do
      chunk=$((every - waited))
      [ "$chunk" -gt 5 ] && chunk=5
      sleep "$chunk" &
      echo $! >"$nap"
      [ -e "$stop" ] && kill $! 2>/dev/null
      wait $!
      [ -e "$stop" ] && exit 0
      kill -0 $$ 2>/dev/null || { end_loop; exit 0; }
      waited=$((waited + chunk))
    done
    now=$(foreground)
    if [ -n "$owner" ] && [ -n "$now" ] && [ "$now" != "$owner" ]; then
      end_loop
      exit 0
    fi
    if children >"$moved.now"; then
      if [ -e "$before.ok" ]; then
        changed "$before" "$moved.now" >"$moved"
        if [ -s "$moved" ]; then
          end_loop
          exit 0
        fi
      else
        mv "$moved.now" "$before" && touch "$before.ok"
      fi
    fi
    found=$(node "$here/watch.mjs" --stuck 2>/dev/null)
    if [ -n "$found" ]; then
      printf '%s\n' "$found" >"$flags"
      end_loop
      exit 0
    fi
  done
) >/dev/null 2>&1 &
watch_pid=$!

# When HQ stops this task, stop the wait too, though hc 0.1.23 keeps it
# running in the core until its inner timeout.
cleanup() { rm -f "$out" "$flags" "$stop" "$nap" "$before" "$before.ok" "$moved" "$moved.now" "$moved.told" "$step" "$halt"; }
trap 'kill "$(cat "$step" 2>/dev/null)" "$watch_pid" 2>/dev/null; hand_off /dev/null; cleanup; exit 143' TERM INT HUP

# run <file> <command...>: one step of the loop, in the background so the
# checker can stop it and HQ's stop reaches this shell at once.
run() {
  local to="$1" pid
  shift
  "$@" >"$to" 2>&1 &
  pid=$!
  echo "$pid" >"$step"
  [ -e "$halt" ] && kill "$pid" 2>/dev/null
  wait "$pid"
}
deadline=$((SECONDS + total))
while [ ! -e "$halt" ]; do
  left=$((deadline - SECONDS))
  if [ "$left" -le 0 ]; then
    # The deadline fell in a pause after an idle return, so it is reported
    # the way a wait that timed out reports it.
    jq -c '.reason = "timeout" | .ended = false' <"$out" >"$out.end" 2>/dev/null && mv "$out.end" "$out"
    news=1
    break
  fi
  [ "$left" -lt "$inner" ] && this=$left || this=$inner
  run "$out" hc wait --children any --timeout "$this"
  code=$?
  what=$(kind)
  # News that lands as the checker fires was marked seen, so it is kept.
  if [ -e "$halt" ]; then
    [ "$code" = 0 ] && [ "$what" = news ] && news=1
    break
  fi
  case "$what" in
    timeout) [ "$SECONDS" -ge "$deadline" ] && { news=1; break; } ;;
    idle)
      [ "$left" -lt "$every" ] && pause=$left || pause=$every
      run /dev/null sleep "$pause"
      ;;
    *) news=1; break ;;
  esac
done
rm -f "$out.end"

# The watcher marks a flag as shown when it prints it, so a run already under
# way is let finish rather than killed: only the checker's sleep is cut short.
touch "$stop"
kill "$(cat "$nap")" 2>/dev/null
wait "$watch_pid"

# What HQ is told about, by address, so the next run doesn't tell it again.
{
  [ -n "$news" ] && tr -d '\r' <"$out" | jq -r 'select(.reason != "timeout") | .children[]? | select(.ended != false) | .terminal' 2>/dev/null
  awk '{ print $1 }' "$moved"
} >"$moved.told"
hand_off "$moved.told"

[ -n "$news" ] && cat "$out"
if [ -s "$moved" ]; then
  echo "reason: moved"
  cat "$moved"
  code=0
fi
if [ -s "$flags" ]; then
  echo "reason: watcher"
  cat "$flags"
  code=0
fi
cleanup
exit "$code"
