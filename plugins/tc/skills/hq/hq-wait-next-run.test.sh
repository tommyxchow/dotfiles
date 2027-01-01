#!/usr/bin/env bash
# Tests for hq-wait.sh: what one run leaves for the next, which news is told, and once. Run with bash.
# The last of them are in hq-wait-answers.test.sh.
parts="${parts:-cut gaps}" # hq-wait-next-run-told.test.sh runs the rest.
. "$(dirname "$0")/hq-wait-next-run.fixture.sh" || exit 1

if [ "$1" = cut ]; then
# Ended outright, or stopped, just before it says something: nobody heard it.
for signal in KILL TERM; do
  reset
  children_now t7g nav 1 working
  quiet_run
  end_at "$signal" '"children":['
  (within 30 started; children_now t7g nav 2 done; hc_says "$(row t7g done 2)") &
  # The checker would tell of it first, and in other words.
  out=$(HQ_WATCH_EVERY=60 next_run)
  [ ! -e "$stub/end-at" ] && ! grep -q t7g <<<"$out" || { echo "FAIL  $signal never cut the news short: $out"; failed=1; }
  out=$(next_run); code=$?
  check "a finish a run ended by $signal had from hc" 0 "^t7g nav: turn 1 to 2, done$" "$code" "$out"

  reset
  children_now t7g nav 1 working
  quiet_run
  end_at "$signal" ": turn "
  (within 30 started; children_now t7g nav 2 done) &
  out=$(next_run)
  [ ! -e "$stub/end-at" ] && ! grep -q nav <<<"$out" || { echo "FAIL  $signal never cut the move short: $out"; failed=1; }
  out=$(next_run); code=$?
  check "a finish a run ended by $signal saw itself" 0 "^t7g nav: turn 1 to 2, done$" "$code" "$out"

  reset
  children_now t7g nav 1 working
  quiet_run
  # By the line HQ reads, since the log of answers holds the title too, and the checker reading that isn't a run ended as it tells it.
  end_at "$signal" "12b: Which one?"
  (within 30 started; answer t7g "Which one?") &
  out=$(next_run)
  [ ! -e "$stub/end-at" ] && ! grep -q "Which one" <<<"$out" || { echo "FAIL  $signal never cut the answer short: $out"; failed=1; }
  out=$(next_run); code=$?
  check "my answer, in a run ended by $signal" 0 "^  12b: Which one\?$" "$code" "$out"
done
# The same for what waits in a file of its own.
reset
echo "The build takes longer" >"$state/slow"
end_at KILL "The build takes"
out=$(next_run)
[ -e "$stub/end-at" ] && { echo "FAIL  the slow step was never cut short: $out"; failed=1; }
out=$(next_run); code=$?
check "a slow step, in a run ended outright" 0 "^The build takes longer$" "$code" "$out"
rm -f "$state"/slow*
fi

if [ "$1" = gaps ]; then
# hc can't list the children as a run starts.
for case in "a wait that goes on" "nothing left at work"; do
  reset
  children_now t7g nav 1 working t7c third 1 working
  quiet_run
  if [ "$case" = "a wait that goes on" ]; then children_now t7g nav 2 done t7c third 1 working; else children_now t7g nav 2 done t7c third 1 done; touch "$stub/idle"; fi
  echo 2 >"$stub/ls-fail"
  out=$(next_run); code=$?
  check "a finish from before a run that couldn't list the workers at first, with $case" 0 "^t7g nav: turn 1 to 2, done$" "$code" "$out"
done

# However old what the last run left is.
reset
children_now t7g nav 2 working
printf 't4r 100 %s\nt7g nav 1 working\n' "$(($(date +%s) - 90000))" >"$handoff"
out=$(next_run); code=$?
check "a finish since a run a day ago" 0 "^t7g nav: turn 1 to 2, working$" "$code" "$out"
reset
children_now t7g nav 1 working
answer t7g "Which one?" 200000 2026-01-01
for day in 02 03; do answer t9 "Not mine" 0 "2026-01-$day"; done
printf 't4r %s %s\n' "$(($(date +%s) - 260000))" "$(jq -nr 'now - 260000 | floor | todate | sub("Z$"; ".000Z")')" >"$state/answers-told"
touch -t 202001010000 "$state/answers-told"
out=$(next_run); code=$?
check "an answer since a run three days ago" 0 "^  12b: Which one\?$" "$code" "$out"

# HQ's first run, ended outright: the next one goes on from what that one started with.
reset
children_now t7g nav 1 working
bash "$hq/hq-wait.sh" >/dev/null 2>&1 & wrapper=$!
within 30 started
kill -9 "$wrapper"; wait "$wrapper" 2>/dev/null
children_now t7g nav 2 done
answer t7g "Which one?"
out=$(next_run); code=$?
check "a finish after a first run that was ended outright" 0 "^t7g nav: turn 1 to 2, done$" "$code" "$out"
check "and an answer" 0 "^  12b: Which one\?$" "$code" "$out"

# One started while a run waited, that's gone before the next run lists anyone.
reset
children_now t7g nav 1 working
bash "$hq/hq-wait.sh" >"$stub/quiet.out" 2>&1 & wrapper=$!
within 30 started
children_now t7g nav 1 working t7n new 0 working
still_waits "a new worker at work ended the wait"
kill -9 "$wrapper"; wait "$wrapper" 2>/dev/null
children_now t7g nav 1 working
out=$(next_run); code=$?
check "a new worker that crashed after a run ended outright" 0 "^t7n new: exited$" "$code" "$out"
fi

if [ "$1" = told ]; then
# One started since the last run listed the workers, that stops before this one does.
for case in "0 blocked" "0 error" "1 done"; do
  reset
  children_now t7g nav 1 working
  quiet_run
  children_now t7g nav 1 working t7n new $case
  out=$(next_run); code=$?
  check "a new worker that is \"$case\" at once" 0 "^t7n new: (turn 0 to 1, )?${case#* }$" "$code" "$out"
  quiet_for "a new worker that was told as \"$case\""
done

# One HQ answered stops the same way within the turn, and a stopped wait took hc's news of it.
reset
children_now t7g nav 1 working
(within 30 started; children_now t7g nav 1 error) &
out=$(next_run); code=$?
check "an error is told" 0 "^t7g nav: error$" "$code" "$out"
rm -f "$stub/hc.pid"
children_now t7g nav 1 working
(within 30 started; children_now t7g nav 1 error) &
out=$(next_run); code=$?
check "and the next one in that turn" 0 "^t7g nav: error$" "$code" "$out"
children_now t7g nav 1 error t7c third 0 working
quiet_for "an error told once"

# HQ starts no new wait once nothing works, so what happened to the others as a run ends is told by that run.
reset
children_now t7g nav 1 working t7c third 1 working
(within 30 started; children_now t7g nav 2 done t7c third 2 error; hc_says "$(row t7g done 2)") &
out=$(HQ_WATCH_EVERY=60 next_run); code=$?
check "one worker's news" 0 '"terminal":"t7g"' "$code" "$out"
check "and what the last other one did meanwhile" 0 "^t7c third: turn 1 to 2, error$" "$code" "$out"
grep -q "^t7g nav: turn" <<<"$out" && { echo "FAIL  hc's own news was told twice: $out"; failed=1; }
reset
children_now t7g nav 1 done
(within 30 test -s "$stub/pauses"; children_now t7g nav 2 done) &
out=$(HQ_IDLE_GRACE=6 next_run); code=$?
check "a whole turn within the moment an idle start waits" 0 "^t7g nav: turn 1 to 2, done$" "$code" "$out"
# The first news of a turn, when the worker has ended another since.
reset
children_now t7g nav 1 working
quiet_run
children_now t7g nav 3 done
hc_says "$(row t7g done 2)"
out=$(next_run); code=$?
check "a turn after the one hc tells of" 0 "^t7g nav: turn 1 to 3, done$" "$code" "$out"

# My answer comes as hc can't list the workers.
reset
children_now t7g nav 1 working
(within 30 started; touch "$stub/ls-fails"; answer t7g "Which one?") &
out=$(next_run); code=$?
check "an answer while hc can't list the workers" 0 "^t7g nav$" "$code" "$out"
fi

[ "$failed" = 0 ] && echo "hq-wait.sh $1: all passed"
exit "$failed"
