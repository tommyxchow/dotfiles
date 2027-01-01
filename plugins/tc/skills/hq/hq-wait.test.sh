#!/usr/bin/env bash
# Tests for hq-wait.sh, with untouched.sh and inbox-check.sh. Run with bash. The rest of them are in hq-wait-stops.test.sh.
parts="${parts:-one-run holds}" # hq-wait-idle.test.sh runs the rest.
. "$(dirname "$0")/hq-wait.fixture.sh" || exit 1

can_go="$HOME/.local/state/hq/can-go.json"
told() { [ -f "$can_go" ] && jq -c 'del(.at)' "$can_go" | tr -d '\r'; }
tells() { [ "$(told)" = "$1" ]; }
wants() { within 30 tells "$1" || { echo "FAIL  $2: wanted $1, got: $(told)"; failed=1; }; }

if [ "$1" = one-run ]; then
# What Herdr says "You can go" by: who this listens for, each with its turn,
# while it listens, HQ's own turn once it has ended, and nothing once HQ stops it.
reset
children t7g nav 0 working t7n menu 3 done t7p docs 2 blocked >"$stub/ls"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":true}' "only a child at work is listened for"
[ $(($(date +%s) - $(jq .at "$can_go" | tr -d '\r'))) -lt 30 ] || { echo "FAIL  the time in can-go.json isn't now"; failed=1; }
written=$(($(date +%s) - 300))
until_at=$((written + 1800))
printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$written" t4r t7g 'nav links' 'around noon' 'Review is next.' "$until_at" >"${can_go%/*}/next"
touch "$HOME/.local/state/hq/stay-awake"
wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":false,"next":{"at":'"$written"',"address":"t7g","what":"nav links","when":"around noon","why":"Review is next.","until":'"$until_at"'}}' "a note keeps the time HQ wrote it and when the estimate runs out"
printf '%s\tt4r\tt7g\tnav links\taround noon\tReview is next.\n' "$(($(date +%s) - 3601))" >"${can_go%/*}/next"
rm -f "$HOME/.local/state/hq/stay-awake"
wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":true}' "another wait cannot refresh a stale note"
printf '%s\tt4r\tt7g\tunfinished' "$written" >"${can_go%/*}/next"
touch "$HOME/.local/state/hq/stay-awake"
wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":false}' "a partial note leaves the facts alone"
printf '%s\tt4r\tgone\told work\tsoon\tReview is next.\n' "$written" >"${can_go%/*}/next"
rm -f "$HOME/.local/state/hq/stay-awake"
wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":true}' "a closed worker has no note"
rm -f "${can_go%/*}/next"
touch "$HOME/.local/state/hq/stay-awake"
wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":false}' "clearing the note keeps the other facts"
rm -f "$HOME/.local/state/hq/stay-awake"
touch "$stub/battery"
wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":"early"}' "a battery that sleeps before HQ sees I left is told"
rm -f "$stub/battery"
within 30 started
kill "$wrapper"
wait "$wrapper" 2>/dev/null
[ ! -e "$can_go" ] || { echo "FAIL  a wait HQ stopped left can-go.json: $(told)"; failed=1; }
reset
echo 0000 >"$stub/sleep"
children t7g nav 0 working >"$stub/ls"
(within 30 started; children t7g nav 1 done >"$stub/ls"; echo '{"children":[{"ended":true,"status":"done","terminal":"t7g","turn":1}],"ended":true,"reason":"children"}' >"$stub/news") &
bash "$hq/hq-wait.sh" >/dev/null
tells '{"hq":"t4r","after":168,"busy":{},"sleeps":null}' || { echo "FAIL  a wait that ended should leave HQ's turn, and nothing on sleep where that's never, got: $(told)"; failed=1; }
# It ended while HQ was still at work on something else, so the end of that turn says nothing of this news.
reset
HQ_STATUS=working children t7g nav 1 done >"$stub/ls"
echo '{"children":[{"ended":true,"status":"done","terminal":"t7g","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
bash "$hq/hq-wait.sh" >/dev/null
[ "$(jq .after "$can_go" | tr -d '\r')" = 169 ] || { echo "FAIL  a wait that ends in the middle of HQ's turn should ask for the one after it, got: $(told)"; failed=1; }
rm -f "$stub/sleep" "$can_go"

# news.mjs reads what each wait said, also of several that ended before HQ looked, so all they print is there once, in order.
reset
rm -f "$state"/wait-said-*
children t7g nav 1 done >"$stub/ls"
echo '{"children":[{"ended":true,"status":"done","terminal":"t7g","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
first=$(bash "$hq/hq-wait.sh")
rm -f "$stub/news"
children t7g nav 2 blocked >"$stub/ls"
second=$(bash "$hq/hq-wait.sh")
[ -n "$first" ] && [ -n "$second" ] && [ "$(ls "$state" | grep -c "^wait-said-")" = 2 ] && [ "$(cat $(ls -tr "$state"/wait-said-*))" = "$first"$'\n'"$second" ] || { echo "FAIL  news.mjs should find what both waits said, got: $(cat "$state"/wait-said-*)"; failed=1; }
rm -f "$state"/wait-said-*

# A wait HQ stops takes only its own hold with it, not one a later wait has taken over.
reset
children t7g nav 0 working >"$stub/ls"
HQ_WATCH_EVERY=100 bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 grep -q work "$state/awake" && within 30 started
echo "1 work" >"$state/awake"
kill "$wrapper"
wait "$wrapper" 2>/dev/null
[ "$(cat "$state/awake" 2>/dev/null)" = "1 work" ] || { echo "FAIL  a stopped wait removed a later wait's hold"; failed=1; }


fi

if [ "$1" = holds ]; then
# While a child works the computer is held awake, and for the gap after. hold-awake.test.sh tries the holder itself.
reset
hold="$state/awake"
holds() { [ "$(cut -d' ' -f2 "$hold" 2>/dev/null)" = "$1" ]; }
children t7g nav 0 working >"$stub/ls"
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 holds work || { echo "FAIL  a child at work should hold the computer awake, got: $(cat "$hold" 2>/dev/null)"; failed=1; }
within 30 test -s "$stub/holds" || { echo "FAIL  nothing was started to hold it"; failed=1; }
within 30 started
kill "$wrapper"
wait "$wrapper" 2>/dev/null
[ ! -e "$hold" ] || { echo "FAIL  a wait HQ stopped left its hold: $(cat "$hold")"; failed=1; }
reset
children t7g nav 0 working >"$stub/ls"
(within 30 started; children t7g nav 1 done >"$stub/ls"; echo '{"children":[{"ended":true,"status":"done","terminal":"t7g","turn":1}],"ended":true,"reason":"children"}' >"$stub/news") &
bash "$hq/hq-wait.sh" >/dev/null
holds rest || { echo "FAIL  a wait that ends with news should leave the hold resting, for the gap, got: $(cat "$hold" 2>/dev/null)"; failed=1; }
within 30 test -s "$stub/holds" # It starts beside the wait, so its note can come after the news.
[ "$(wc -l <"$stub/holds" | tr -d ' ')" = 1 ] || { echo "FAIL  one wait should start one holder: $(cat "$stub/holds")"; failed=1; }
reset
children t7n menu 3 done t7p docs 2 blocked >"$stub/ls"
(within 30 started; echo 'reason: done' >"$stub/news") &
bash "$hq/hq-wait.sh" >/dev/null
[ ! -e "$stub/holds" ] && [ ! -e "$hold" ] || { echo "FAIL  with no child at work nothing should hold the computer"; failed=1; }
# `hold` is HQ's to pause others by, so what the holder left there under that name goes, and nothing else does.
for left in "1763038 rest" ""; do
  reset
  echo "$left" >"$state/hold"
  children t7g nav 0 working >"$stub/ls"
  bash "$hq/hq-wait.sh" >/dev/null &
  wrapper=$!
  within 30 holds work && within 30 started || { echo "FAIL  the wait never held the computer awake"; failed=1; }
  if [ -n "$left" ]; then
    [ ! -e "$state/hold" ] || { echo "FAIL  the old holder's file is still there: $(cat "$state/hold")"; failed=1; }
  else
    [ -e "$state/hold" ] || { echo "FAIL  the wait removed HQ's own pause"; failed=1; }
  fi
  kill "$wrapper"
  wait "$wrapper" 2>/dev/null
done
rm -f "$state/hold"
# With no battery it can't sleep before the work ends, since the wait holds it.
reset
echo 0258 >"$stub/sleep"
children t7g nav 0 working >"$stub/ls"
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
if case "$(uname -s)" in MINGW* | MSYS*) true ;; *) false ;; esac; then
  wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":true}' "a computer with no battery is held, so it doesn't sleep early"
fi
within 30 started
kill "$wrapper"
wait "$wrapper" 2>/dev/null
rm -f "$stub/sleep" "$can_go"


reset
(within 30 started; printf 'reason: done\nt3 nav-flicker\n' >"$stub/news") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a worker's news returns the wait's own output" 0 "^t3 nav-flicker$" "$code" "$out"
grep -q -- "wait --children any --timeout 300" "$stub/hc.args" ||
  { echo "FAIL  it should run one short children wait at a time, ran: hc $(cat "$stub/hc.args")"; failed=1; }
printf '%s\n' "$out" | grep -q "^reason: idle$" && { echo "FAIL  news shouldn't also say idle: $out"; failed=1; }


reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
(within 30 started; children t7g stuck-watch 2 done t7n dotfiles-edits 1 done >"$stub/ls") &
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that ends a turn while the wait stays silent ends it" 0 "^reason: moved$" "$code" "$out"
check "the child is named with its turn and status" 0 "^t7g stuck-watch: turn 1 to 2, done$" "$code" "$out"
printf '%s\n' "$out" | grep -q "^reason: idle$" && { echo "FAIL  the last worker moving to done should say moved, not also idle: $out"; failed=1; }
printf '%s\n' "$out" | grep -q dotfiles-edits && { echo "FAIL  a child that didn't move shouldn't be listed: $out"; failed=1; }
[ $(($(date +%s) - start)) -lt 60 ] || { echo "FAIL  the moved child took $(($(date +%s) - start))s to end the wait"; failed=1; }
within 30 gone "$(cat "$stub/hc.pid")" || { echo "FAIL  the silent wait is still running"; failed=1; }

# The checker can fire while a wait is still starting, with no pid of it to stop yet.
reset
children t7g stuck-watch 1 working >"$stub/ls"
children t7g stuck-watch 2 done >"$stub/next"
touch "$stub/slow-step"
echo '[ -f "$STUB/slow-step" ] || [ ! -f "$STUB/next" ] || mv "$STUB/next" "$STUB/ls"' >"$stub/on-ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that moves while the wait is still starting ends it" 0 "^reason: moved$" "$code" "$out"
[ -e "$stub/step-was-slow" ] || { echo "FAIL  the checker never fired during the start"; failed=1; }
[ ! -e "$stub/hc.pid" ] || { echo "FAIL  a wait the checker had ended started all the same"; failed=1; }

reset
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; children t7g stuck-watch 1 blocked >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that blocks mid-turn ends it" 0 "^t7g stuck-watch: blocked$" "$code" "$out"

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
(within 30 started; children t7g stuck-watch 1 working >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that exits ends it" 0 "^t7n dotfiles-edits: exited$" "$code" "$out"
fi

if [ "$1" = idle ]; then
reset
children t7g stuck-watch 1 working >"$stub/ls"
printf 't9z 555 %s\nt7g stuck-watch 0 working\n' "$(date +%s)" >"$handoff"
quiet_for "another HQ's list read as moves"
printf 't4r 999 %s\nt7g stuck-watch 0 working\n' "$(date +%s)" >"$handoff"
quiet_for "a list from an earlier HQ process in this terminal read as moves"
rm -f "$handoff"
children t7g stuck-watch 5 working t8a sidebar-tidy 2 done >"$stub/ls"
quiet_for "the first run of an HQ read its workers as moves"

# It says what the Inbox can't offer while it goes on waiting.
real_check
reset
board="$HOME/.local/state/hq/board.md"
mkdir -p "$HOME/docs"
printf '# Hold\nVerdict: good, nothing for you: with HQ\n' >"$HOME/docs/hold.md"
printf '## Needs you\n- **9.** hold: go live? a (pick) yes / b no. See ~/docs/hold.md\n' >"$board"
echo '{ "tc.docs.needs": [], "tc.docs.questions": [] }' >"$HOME/.config/herdr-app/shared.json"
named() { grep -q "^Question 9 on the board names ~/docs/hold.md, which has no heading" "$stub/quiet.out"; }
quiet_for "a question its doc doesn't have ended the wait" within 30 named
named || { echo "FAIL  a question its doc doesn't have should be named: $(cat "$stub/quiet.out")"; failed=1; }
rm -f "$board"
# A slow look at the Inbox doesn't hold up the wait's start, and what it finds is still told once news ends it.
# This one ends only after hc has given the news.
reset
cat >"$hq/inbox-check.sh" <<'EOF'
[ "$1" != loose ] || exit 0
for _ in {1..300}; do [ ! -e "$STUB/news" ] && echo "found late" && break; "$REAL_SLEEP" 0.1; done
EOF
touch "$stub/news-once"
echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a slow look at the Inbox doesn't hold up the wait, and is still told" 0 "^found late$" "$code" "$out"
check "beside the news" 0 '"terminal":"t3"' "$code" "$out"
real_check

# With no child working or blocked, nothing can bring news, so the wait
# returns rather than keep HQ's row busy for two hours.
reset
children t7g stuck-watch 3 done t7n dotfiles-edits 1 idle >"$stub/ls"
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a wait started with no child working returns at once" 0 "^reason: idle$" "$code" "$out"
[ $(($(date +%s) - start)) -lt 60 ] || { echo "FAIL  the idle return took $(($(date +%s) - start))s"; failed=1; }

fi

if [ "$1" = crashed ]; then
# The last worker crashed before this run, so hc ls no longer lists it, and
# only hc still has the news.
reset
children >"$stub/ls"
echo '{"children":[{"ended":true,"exit_code":1,"reason":"exit","signal":null,"terminal":"t7g","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
touch "$stub/news-once"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a crash hc still holds the news of is told, not idle" 0 '"terminal":"t7g"' "$code" "$out"
printf '%s\n' "$out" | grep -q "^reason: idle$" && { echo "FAIL  a crash from before the run also said idle: $out"; failed=1; }
echo "hc: can't reach the core" >"$stub/news"; echo 1 >"$stub/code"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a failed look for held news still reads as idle" 0 "^reason: idle$" "$code" "$out"

reset
children >"$stub/ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a wait started with no children returns at once" 0 "^reason: idle$" "$code" "$out"

reset
export HQ_IDLE_GRACE=20
children >"$stub/ls"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
within 30 paused "$wrapper"
children t8a fresh 0 working >"$stub/ls"
within 30 started || { echo "FAIL  a worker that starts working just after the wait never got a wait: $(cat "$stub/quiet.out")"; failed=1; }
still_waits "a worker started just after the wait read as moved or idle"
kill "$wrapper" 2>/dev/null
wait "$wrapper" 2>/dev/null

reset
echo '{"terminals":[{"address":"t8a","name":"fresh","parent":"t4r","agent":"claude-code","state":"live","status":null,"turn":0}]}' >"$stub/ls"
quiet_for "a worker still starting up, with no status yet, read as idle"
rm -f "$handoff"
echo '{"terminals":[{"address":"t8s","name":"server","parent":"t4r","agent":"pnpm","state":"live","status":null,"turn":0}]}' >"$stub/ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a server child alone doesn't hold the wait" 0 "^reason: idle$" "$code" "$out"
echo '{"terminals":[{"address":"t8d","name":"dead","parent":"t4r","agent":"claude-code","state":"finished","status":null,"turn":0}]}' >"$stub/ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a launch that died before reporting is told, and doesn't hold the wait" 0 "^t8d dead: ended$" "$code" "$out"
grep -q t8s <<<"$out" && { echo "FAIL  a server gone since is no news: $out"; failed=1; }

# A worker whose background shell ends reads done for a moment before Claude
# wakes it into a new turn, so one quiet look isn't enough to call it idle.
reset
export HQ_IDLE_CONFIRM=3
children t7g stuck-watch 1 working >"$stub/ls"
children t7g stuck-watch 1 working >"$stub/next"
# It's at work again during the three seconds before the second look, which no other pause here takes.
echo '[ "$1" != 3 ] || [ ! -f "$STUB/next" ] || mv "$STUB/next" "$STUB/ls"' >"$stub/on-pause"
reads_done() { children t7g stuck-watch 1 done >"$stub/ls"; within 30 [ ! -e "$stub/next" ] || { echo "FAIL  no second look came after a quiet one"; failed=1; }; }
quiet_for "a worker that read done for a moment ended the wait as idle" reads_done

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
(within 30 started; children t7g stuck-watch 1 done t7n dotfiles-edits 1 done >"$stub/ls") &
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "the last working child going quiet with no news ends it" 0 "^reason: idle$" "$code" "$out"
[ $(($(date +%s) - start)) -lt 60 ] || { echo "FAIL  the idle check took $(($(date +%s) - start))s to end the wait"; failed=1; }
within 30 gone "$(cat "$stub/hc.pid")" || { echo "FAIL  the wait outlived the idle return"; failed=1; }

reset
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; children t7g stuck-watch 1 done >"$stub/ls"; touch "$stub/idle") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "hc's empty return with nothing working ends it" 0 "^reason: idle$" "$code" "$out"
printf '%s\n' "$out" | grep -q '"reason"' && { echo "FAIL  the empty return was printed with the idle reason: $out"; failed=1; }
fi

[ "$failed" = 0 ] && echo "hq-wait.sh $1: all passed"
exit "$failed"
