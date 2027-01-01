#!/usr/bin/env bash
# Tests for start-worker.sh: how full the computer is (holding.mjs, start-cloud.sh), and starts close together.
# Run: bash plugins/tc/skills/hq/start-worker-load.test.sh
# start-worker.fixture.sh has what the suites share.
. "$(dirname "$0")/start-worker.fixture.sh" || exit 1

echo "80 60" >"$tmp/load"
refused 3 "80% busy" "a busy processor" new "$tmp/brief.md" high g
# A Mac has no such limit.
if [ -n "$WINDIR" ]; then
  echo "20 60" >"$tmp/load"; echo 9999 >"$tmp/reservable"
  refused 3 "still reserve 9 GB" "nearly all memory reserved, though much of it is free" new "$tmp/brief.md" high g
  echo 10000 >"$tmp/reservable"
fi
echo "20 24" >"$tmp/load"
refused 3 "24% of the memory" "little memory" new "$tmp/brief.md" high g
echo "" >"$tmp/load"
refused 3 "couldn't read how busy" "a load it can't read" new "$tmp/brief.md" high g
if [ -n "$WINDIR" ]; then
  for partial in " 60" " 60 32000 30000"; do
    echo "$partial" >"$tmp/partial"
    refused 3 "couldn't read how busy" "a missing processor reading can't shift memory into its place" --in "$tmp/app" low "$tmp/brief.md" high g
  done
  rm "$tmp/partial"
fi
echo "99 1" >"$tmp/load"
start --anyway pushy "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -n "$ran" ] || fail "--anyway starts on a full computer: $said"
# Nine started in nine minutes on 12/24, each on a computer that looked fine, since
# the ones before it had opened nothing yet, and 30 minutes later its memory was full.
# began <name>=<minutes ago>...: the live sessions
began() {
  local one
  for one in "$@"; do printf '{"pid": 7, "name": "%s", "cwd": "/x", "startedAt": %s000}\n' "${one%=*}" "$(($(date +%s) - ${one#*=} * 60))"; done | jq -s . >"$tmp/sessions"
}
loads() { said=$(bash "$script" --load 2>&1); code=$?; }
echo "20 43" >"$tmp/load"
began list-a=1 list-b=4 list-c=12 list-d=19 hq=2 test-quit=3 older=25
refused 3 "43% of the memory is free, 23% once room is left for what started in the last 20 minutes (list-a, list-b, list-c, list-d)" "room is left for each worker that just started" new "$tmp/brief.md" high g
loads
[ "$code" = 0 ] && case "$said" in "the computer is full: "*"23% once room"*"(list-a, list-b, list-c, list-d)"*) ;; *) false ;; esac || fail "--load judges the same way: $code $said"
case "$said" in *"holding stand-in for "*".local/state/hq"*) ;; *) fail "a full computer is told what holds it: $said" ;; esac
start --anyway pushy-two "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -n "$ran" ] || fail "--anyway starts one whatever just started: $said"
# A Mac laptop of 16 GB, where each worker's room is 10%, and macOS's own word that memory is short, which its level says late.
if [ -z "$WINDIR" ]; then
  echo 16384 >"$tmp/memory"; echo "20 60" >"$tmp/load"
  began list-a=1 list-b=4 list-c=12
  loads
  case "$said" in "there is room for a worker: "*"30% once room"*) ;; *) fail "a small Mac takes a fourth: $said" ;; esac
  began list-a=1 list-b=4 list-c=12 list-d=19
  refused 3 "20% once room" "and no fifth right after" new "$tmp/brief.md" high g
  began hq=2
  for level in 2 4; do
    echo "$level" >"$tmp/pressure"
    refused 3 "macOS says memory is short" "a Mac at pressure $level" new "$tmp/brief.md" high g
  done
  rm "$tmp/memory" "$tmp/pressure"; echo "20 43" >"$tmp/load"
fi
began list-a=1 list-b=4 list-c=12 list-d=21 hq=2 test-quit=3
loads
[ "$code" = 0 ] && case "$said" in "there is room for a worker: "*"28% once room"*"(list-a, list-b, list-c)"*) ;; *) false ;; esac || fail "after 20 minutes a worker's use shows by itself: $code $said"
start fits "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -n "$ran" ] || fail "one more starts while the room lasts: $said"
began hq=2 test-quit=3 older=25
loads
[ "$said" = "there is room for a worker: the processor is 20% busy and 43% of the memory is free" ] || fail "HQ, a throwaway session and an older worker need no room: $said"
rm "$tmp/sessions"
touch "$tmp/claude.down"
loads
case "$said" in *"didn't say which workers just started"*) ;; *) fail "--load says when it can't tell what started: $said" ;; esac
rm "$tmp/claude.down"
echo "20 60" >"$tmp/load"
# Simulate a slow fetch and checkout, then another launch taking over while hc answers.
turn="$HOME/.local/state/hq/starting"
touch "$tmp/slow-start"
touch -t 202101010000 "$tmp/before"
git() {
  case "$*" in
    *"fetch -q origin"*) touch -t 202001010000 "$HOME/.local/state/hq/starting" ;;
    *"worktree add "*)
      [ "$HOME/.local/state/hq/starting" -nt "$FAKE/before" ] || echo "after fetch" >>"$FAKE/stale"
      touch -t 202001010000 "$HOME/.local/state/hq/starting" ;;
  esac
  command git "$@"
}
export -f git
start --branch me/slow slow "$tmp/brief.md" high g
unset -f git
[ "$code" = 0 ] && [ ! -s "$tmp/stale" ] || fail "the start refreshes its reservation: $(cat "$tmp/stale" 2>/dev/null) $said"
[ -d "$turn" ] || fail "the older launch leaves its successor's reservation alone"
rmdir "$turn" 2>/dev/null
rm "$tmp/slow-start"
burst=1
rm -f "$tmp/reserved"
start --anyway --in "$tmp/app" forced "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -f "$tmp/reserved" ] && [ ! -d "$HOME/.local/state/hq/starting" ] || fail "a forced start reserves its turn through launch and releases it"
mkdir "$HOME/.local/state/hq/starting"
start --anyway --in "$tmp/app" forced-again "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -d "$HOME/.local/state/hq/starting" ] || fail "a forced start leaves another launch's reservation alone"
NOW=$((NOW + 20))
refused 3 "try again" "another launch is still being prepared" --in "$tmp/app" overlap "$tmp/brief.md" high g
touch "$turn/owner-123"
touch -t 202001010000 "$HOME/.local/state/hq/starting"
loads
[[ $said = "there is room"* ]] && [ ! -d "$HOME/.local/state/hq/starting" ] || fail "--load frees a killed launch: $said"
mkdir -p "$HOME/.local/state/hq/starting"
touch -t 202001010000 "$HOME/.local/state/hq/starting"
start --in "$tmp/app" first "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "the first start fits: $said"
NOW=$((NOW + 2))
refused 3 "a worker is just starting; try again in 18 seconds" "a second start before the first is listed" --in "$tmp/app" second "$tmp/brief.md" high g
loads
[ "$said" = "a worker is just starting; try again in 18 seconds" ] || fail "--load sees the same wait: $said"
refused 3 "try again in 18 seconds" "a third start before registration" --in "$tmp/app" third "$tmp/brief.md" high g
began first=0
loads
[[ $said = "there is room"*"(first)"* ]] || fail "a listed worker counts toward memory immediately: $said"
start --in "$tmp/app" listed "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "the next worker starts once the first is listed: $said"
start --anyway --in "$tmp/app" override "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "--anyway skips the wait: $said"
NOW=$((NOW + 19))
refused 3 "try again in 1 second" "a forced start counts too" --in "$tmp/app" fourth "$tmp/brief.md" high g
NOW=$((NOW + 1))
start --reserve-opencode menu-colors
[ "$code" = 0 ] || fail "OpenCode can claim the next start: $said"
start --reserve-opencode --anyway menu-colors
[ "$code" = 0 ] || fail "OpenCode accepts --anyway last: $said"
start --anyway --reserve-opencode menu-colors
[ "$code" = 0 ] || fail "OpenCode accepts --anyway first: $said"
NOW=$((NOW + 19))
refused 3 "try again in 1 second" "OpenCode keeps all 20 seconds" --in "$tmp/app" fifth "$tmp/brief.md" high g
NOW=$((NOW + 1))
rm "$tmp/sessions"
burst=
start --in "$tmp/app" ready "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "a worker fits again after 20 seconds: $said"

[ "$failed" = 0 ] && echo "start-worker-load: all cases pass"
exit "$failed"
