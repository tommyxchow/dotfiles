#!/usr/bin/env bash
# For hq: the background wait HQ runs while a child works, started with the
# Bash tool's background flag. It returns only for news: what
# `hc wait --children any` prints for a child's news or a message typed to HQ,
# "reason: watcher" and the flags when the transcript watcher, run every two
# minutes, flags one of HQ's workers, "reason: moved" when a child's turn or
# status changed while the wait stayed silent, which a real wait once did for
# 52 minutes, "reason: ci" when the CI run of a commit a worker pushed and
# left for HQ finishes, "reason: idle" when no child is working, blocked, or
# starting and no pushed commit waits on CI, or the wait's own
# `"reason":"timeout"` after two hours. Herdr lists a session
# that only holds a background shell under Waiting, so a wait held with
# nothing to hear would show HQ waiting all day; that is why it returns
# idle, at the start after a short grace and at any check after. The checks
# run in this shell, so waiting costs HQ no model calls. Portable to Git Bash
# and bash 3.2 on macOS.
#
# The two hours run as a loop of short waits, because on hc 0.1.23 a stopped
# `hc wait` keeps running inside the core until its own --timeout and takes
# the next child's news. Every stop below, and HQ's, leaves such a ghost, and
# a short wait keeps its life short. News a ghost takes is still caught by
# the moved check, and news it took between two runs by the first comparison,
# since each run hands its list of children to the next. A newer hc returns at
# once with an empty list when no child is working; the loop then reads the
# children itself, returns idle when none works, and otherwise asks again at
# the next check rather than spin or wake HQ.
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
# Seconds a wait started with nothing working looks again before it returns
# idle, since a worker HQ just started or messaged takes a few to report, and
# hc holds a message to a worker someone is typing into for up to 60. And
# seconds a quiet look mid-run waits for a second one, since a worker whose
# background shell ended reads done for a moment before its next turn.
grace="${HQ_IDLE_GRACE:-90}"
confirm="${HQ_IDLE_CONFIRM:-5}"
# Seconds a pushed commit's CI run may take to show up on GitHub before it is
# told as no run, like a push to a branch no workflow runs on.
appear="${HQ_CI_APPEAR:-600}"
# Seconds after which a run that still can't be told, like one queued on an
# approval or a repo gh can't reach, goes to HQ to check by hand, so no entry
# holds the wait, and HQ's row, forever.
give_up="${HQ_CI_GIVE_UP:-10800}"
out=$(mktemp)
flags=$(mktemp)
stop=$(mktemp -u)
nap=$(mktemp)
before=$(mktemp)
moved=$(mktemp)
step=$(mktemp) # the pid of the loop's running hc wait or pause
halt=$(mktemp -u)
idle=$(mktemp -u) # made when no child is working, blocked, or starting
cires=$(mktemp) # CI results the checker found, "<sha>\t<name>\t<verdict>"
gone=$(mktemp) # addresses HQ ended on purpose lately, one a line
cleanup() { rm -f "$cires" "$gone" "$out" "$out.end" "$flags" "$stop" "$nap" "$before" "$before.ok" "$moved" "$moved.now" "$moved.main" "$moved.main.diff" "$moved.told" "$step" "$halt" "$idle"; }
# The children as the last run left them, kept while HQ's state folder exists.
handoff="$HOME/.local/state/hq/wait-children"
# Commits workers pushed and left for HQ to watch, one <full sha>.pending
# each, written by ci-pending.sh from a worker's "CI pending:" close line.
ci="$HOME/.local/state/hq/ci"
# Terminals HQ or finished-workers.sh ended on purpose, one "<address>
# <seconds>" each, written just before hc kill. Their exit is no news, so
# neither a moved line nor a wait entry for one wakes HQ, while a child that
# exits with no entry, like a crash, still does. Entries count for three
# hours, well past any wait, and hc doesn't reuse an address that soon.
ended="$HOME/.local/state/hq/ended"
ended_recently() {
  [ -f "$ended" ] || return 0
  tr -d '\r' <"$ended" | awk -v now="$(date +%s)" '$2 ~ /^[0-9]+$/ && now - $2 < 10800 { print $1 }'
}

# HQ's children as "<address> <name> <turn> <status>". hc ls marks no news
# seen, unlike hc get on a child, so reading it leaves the wait its news. An
# agent with no status on its first turn is starting, a server has neither and
# shows "-", and a terminal that is no longer live shows "ended", so a launch
# that died before it reported never reads as starting.
children() {
  local listed
  listed=$(hc ls --json 2>/dev/null) && [ -n "$listed" ] || return 1
  # jq on Windows can end lines with CRLF, which Git Bash drops only inside
  # $(...), so output bound for a file is stripped too. pipefail keeps jq's
  # failure as the function's.
  (
    set -o pipefail
    printf '%s\n' "$listed" | tr -d '\r' |
      jq -r --arg me "$HC_TERMINAL_ID" '.terminals[] | select(.parent == $me) |
        "\(.address) \(.name // "-") \(.turn // 0) \(
          if (.state // "live") != "live" then "ended"
          elif .status != null then .status
          elif .agent != null and (.turn // 0) == 0 then "starting"
          else "-" end)"' | tr -d '\r'
  )
}
# busy <list>: whether any child in a children list can still bring news.
# busy.jq holds the same rule for the hooks.
busy() { awk '$4 == "working" || $4 == "blocked" || $4 == "starting" { found = 1 } END { exit !found }' "$1"; }
# quiet_twice <list>: whether no child in the list is busy, and none still is
# when the children are listed again a few seconds later, into the same file.
quiet_twice() {
  busy "$1" && return 1
  # In the background, so HQ's stop runs the trap at once, as run() does, and
  # with its output nowhere, so a sleep left behind can't hold the task open.
  sleep "$confirm" >/dev/null 2>&1 &
  wait $!
  children >"$1" && ! busy "$1"
}
# The children whose turn moved, that blocked, hit an error, or ended, or that
# are gone, between two lists; a child new since the first counts from turn 0.
# One HQ ended on purpose is left out once it has ended or gone.
changed() {
  ended_recently >"$gone"
  awk 'FILENAME == ARGV[1] { turn[$1] = $3; status[$1] = $4; name[$1] = $2; next }
    { seen[$1] = 1; was = ($1 in turn) ? turn[$1] : 0 }
    $3 != was { print $1 " " $2 ": turn " was " to " $3 ", " $4; next }
    ($4 == "blocked" || $4 == "error" || $4 == "ended") && status[$1] != $4 { print $1 " " $2 ": " $4 }
    END { for (a in turn) if (!(a in seen)) print a " " name[a] ": exited" }' "$1" "$2" |
    awk 'FILENAME == ARGV[1] { gone[$1] = 1; next } !(($1 in gone) && / (ended|exited)$/)' "$gone" -
}
# Whether a pushed commit still waits on its CI run. While one does, the wait
# never returns idle, since the run's result is news HQ has to act on.
ci_pending() {
  local entry
  for entry in "$ci"/*.pending; do [ -f "$entry" ] && return 0; done
  return 1
}
# ci_verdict <sha> <folder> <seconds since the push>: prints "green",
# "red <failed run's link>", "cancelled <link>" for a run stopped before it
# failed, like one a newer push replaced, "no CI" for a commit with no
# workflow files, "no run" when none started in time, or "unknown ..." when
# it can't be told at all. It prints nothing while the run goes on or GitHub
# can't be asked, so a failed lookup only means asking again, until the cap.
ci_verdict() {
  local runs verdict=""
  if [ ! -d "$2" ]; then
    echo "unknown, its folder is gone, so check its run by hand"
    return
  fi
  if git -C "$2" cat-file -e "$1^{commit}" 2>/dev/null &&
    [ -z "$(git -C "$2" ls-tree --full-tree --name-only "$1" .github/workflows/ 2>/dev/null)" ]; then
    echo "no CI"
    return
  fi
  if runs=$(cd "$2" && gh run list --commit "$1" --json status,conclusion,url 2>/dev/null); then
    verdict=$(printf '%s' "$runs" | tr -d '\r' | jq -r --argjson age "$3" --argjson appear "$appear" '
      def passed: .conclusion == "success" or .conclusion == "skipped" or .conclusion == "neutral";
      def failed: (passed or .conclusion == "cancelled") | not;
      if length == 0 then (if $age >= $appear then "no run" else empty end)
      elif any(.[]; .status != "completed") then empty
      elif any(.[]; failed) then "red " + ([.[] | select(failed)][0].url // "")
      elif any(.[]; .conclusion == "cancelled") then "cancelled " + ([.[] | select(.conclusion == "cancelled")][0].url // "")
      else "green" end' 2>/dev/null | tr -d '\r')
  fi
  if [ -z "$verdict" ] && [ "$3" -ge "$give_up" ]; then
    verdict="unknown after $(($3 / 60)) minutes, so check its run by hand"
  fi
  [ -n "$verdict" ] && echo "$verdict"
}
# Asks about each pending commit and leaves each finished one in $cires. The
# entries change only once HQ is told, at the end, so a wait stopped first
# leaves them for the next one.
ci_check() {
  local entry sha name cwd since verdict age
  for entry in "$ci"/*.pending; do
    [ -f "$entry" ] || continue
    sha=$(basename "$entry" .pending)
    IFS=$'\t' read -r name cwd since <"$entry" || continue
    since=$(printf '%s' "$since" | tr -dc '0-9')
    verdict=$(ci_verdict "$sha" "$cwd" $(($(date +%s) - ${since:-0})))
    [ -n "$verdict" ] && printf '%s\t%s\t%s\n' "$sha" "$name" "$verdict" >>"$cires"
  done
  # A red commit HQ was told about stays red until its worker pushes again, so
  # a rerun of that same commit that passes is asked about here, until the
  # cap, without holding the wait the way a pending one does.
  for entry in "$ci"/*.red; do
    [ -f "$entry" ] || continue
    sha=$(basename "$entry" .red)
    IFS=$'\t' read -r name cwd since <"$entry" || continue
    since=$(printf '%s' "$since" | tr -dc '0-9')
    age=$(($(date +%s) - ${since:-0}))
    [ "$age" -lt "$give_up" ] || continue
    verdict=$(ci_verdict "$sha" "$cwd" "$age")
    [ "$verdict" = green ] && printf '%s\t%s\t%s\n' "$sha" "$name" "green on rerun" >>"$cires"
  done
}
# Ends the loop from the checker. The loop reads $halt after it records each
# step, so a step it starts while this runs is stopped either here or there.
end_loop() {
  touch "$halt"
  kill "$(cat "$step" 2>/dev/null)" 2>/dev/null
}
# What a finished wait printed: timeout, idle (the empty list a newer hc
# gives when no child is working), ended (only the exits of children HQ
# ended on purpose), none, or news, which covers a message, a failure, and
# anything this doesn't recognize, so nothing unknown loops.
kind() {
  [ -n "$(tr -d ' \r\n' <"$out")" ] || { echo none; return; }
  ended_recently >"$gone"
  { tr -d '\r' <"$out" | jq -r --rawfile gone "$gone" '
    ($gone | split("\n") | map(select(. != ""))) as $gone
    | if .reason == "timeout" then "timeout"
    elif .reason == "children" and .children == [] then "idle"
    elif .reason == "children" and all(.children[];
      (.terminal as $t | $gone | index([$t]) != null)
      and (.reason == "exit" or .exit_code != null or .signal != null)) then "ended"
    else "news" end' 2>/dev/null || echo news; } | tr -d '\r'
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
        tr -d '\r' <"$out" | jq -r '.children[]? | select(.ended != false) | .terminal' 2>/dev/null | tr -d '\r' >"$moved.told"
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

# When HQ stops this task, stop the wait too, though hc 0.1.23 keeps it
# running in the core until its inner timeout. Before the checker starts,
# $watch_pid is empty, and the kill skips it.
trap 'kill "$(cat "$step" 2>/dev/null)" "$watch_pid" 2>/dev/null; hand_off /dev/null; cleanup; exit 143' TERM INT HUP

# A wait started with nothing working looks again for a while, then returns
# idle. A child that moved between runs, or news hc still held for one, is
# reported instead, so a start that already has either skips this.
if [ ! -e "$halt" ] && [ ! -s "$moved" ] && [ -e "$before.ok" ] && ! busy "$moved.now" && ! ci_pending; then
  quiet_until=$((SECONDS + grace))
  touch "$idle"
  while [ "$SECONDS" -lt "$quiet_until" ]; do
    sleep 2 >/dev/null 2>&1 &
    wait $!
    if children >"$moved.now" && busy "$moved.now"; then
      rm -f "$idle"
      break
    fi
  done
  if [ -e "$idle" ]; then
    hand_off /dev/null
    echo "reason: idle"
    cleanup
    exit 0
  fi
fi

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
    ci_check
    if [ -s "$cires" ]; then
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
        cp "$moved.now" "$before" && touch "$before.ok"
      fi
      # The last working child went quiet without news, like one whose
      # background shell ended, so nothing is left to hear. A child that
      # moved during the second look is told as moved instead, and a pushed
      # commit still waiting on CI keeps the wait.
      if ! ci_pending && quiet_twice "$moved.now"; then
        [ -e "$stop" ] && exit 0
        [ -e "$before.ok" ] && changed "$before" "$moved.now" >"$moved"
        [ -s "$moved" ] || touch "$idle"
        end_loop
        exit 0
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
    ended) ;;
    idle)
      # hc says nothing works; a child that moved is still told as moved,
      # and with none working the wait returns idle.
      if children >"$moved.main"; then
        : >"$moved.main.diff"
        [ -e "$before.ok" ] && changed "$before" "$moved.main" >"$moved.main.diff"
        if [ ! -s "$moved.main.diff" ] && ! ci_pending && quiet_twice "$moved.main"; then
          [ -e "$before.ok" ] && changed "$before" "$moved.main" >"$moved.main.diff"
          [ -s "$moved.main.diff" ] || touch "$idle"
        fi
        if [ -s "$moved.main.diff" ]; then
          mv "$moved.main.diff" "$moved"
          break
        fi
        [ -e "$idle" ] && break
      fi
      [ "$left" -lt "$every" ] && pause=$left || pause=$every
      run /dev/null sleep "$pause"
      ;;
    *) news=1; break ;;
  esac
done
rm -f "$out.end" "$moved.main.diff"

# The watcher marks a flag as shown when it prints it, so a run already under
# way is let finish rather than killed: only the checker's sleep is cut short.
touch "$stop"
kill "$(cat "$nap")" 2>/dev/null
wait "$watch_pid"

# What HQ is told about, by address, so the next run doesn't tell it again.
{
  [ -n "$news" ] && tr -d '\r' <"$out" | jq -r 'select(.reason != "timeout") | .children[]? | select(.ended != false) | .terminal' 2>/dev/null | tr -d '\r'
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
# Each CI result once: every result but red leaves the list, and a red commit
# stays as .red, which keeps its worker from being ended until its fix is
# pushed or a rerun of the same commit passes.
if [ -s "$cires" ]; then
  echo "reason: ci"
  while IFS=$'\t' read -r sha name verdict; do
    case "$verdict" in
      red*) mv -f "$ci/$sha.pending" "$ci/$sha.red" ;;
      *) rm -f "$ci/$sha.pending" "$ci/$sha.red" ;;
    esac
    echo "$(printf '%s' "$sha" | cut -c1-7) $name: $verdict"
  done <"$cires"
  code=0
fi
if [ -e "$idle" ] && [ -z "$news" ] && [ ! -s "$moved" ] && [ ! -s "$flags" ] && [ ! -s "$cires" ]; then
  echo "reason: idle"
  code=0
fi
cleanup
exit "$code"
