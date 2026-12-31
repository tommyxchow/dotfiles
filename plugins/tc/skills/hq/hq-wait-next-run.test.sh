#!/usr/bin/env bash
# Tests for hq-wait.sh: what one run leaves for the next, which news is told, and once. Run with bash.
parts="cut gaps told last answers calm"
. "$(dirname "$0")/hq-wait.fixture.sh" || exit 1

# What a run leaves the next is what HQ was told, so all the rest is still news, however a run ended.
children_now() { children "$@" >"$stub/ls.new"; mv -f "$stub/ls.new" "$stub/ls"; }
row() { echo "{\"ended\":true,\"reason\":\"status\",\"status\":\"$2\",\"terminal\":\"$1\",\"turn\":$3}"; }
hc_says() { local IFS=,; touch "$stub/news-once"; echo "{\"children\":[$*],\"ended\":true,\"reason\":\"children\"}" >"$stub/news.new"; mv "$stub/news.new" "$stub/news"; }
# One that has nothing to say ends by itself, so a case that fails does too.
next_run() { rm -f "$stub/hc.pid"; HQ_WAIT_INNER=5 HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh" 2>/dev/null; }
# A run that sees nothing, up to its time.
quiet_run() { HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=1 bash "$hq/hq-wait.sh" >/dev/null; rm -f "$stub/hc.pid"; }
answer() { jq -nc --arg to "$1" --arg title "$2" --argjson ago "${3:-0}" '(now - $ago) as $at | {id: "x", kind: "decided", title: "Said", answers: [{id: "12", pick: "b", $title, $to}], at: "\($at | floor | todate | rtrimstr("Z")).\("00\([$at * 1000 % 1000 | floor, 1] | max)"[-3:])Z"}' >>"$log/${4:-$(date +%Y-%m-%d)}.jsonl"; }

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

if [ "$1" = last ]; then
# hc can't name HQ's process as a run starts, or as the one after it does.
reset
children_now t7g nav 1 working t7c third 1 working
quiet_run
children_now t7g nav 2 done t7c third 1 working
echo '""' >"$stub/fg"
(within 30 started; rm -f "$stub/fg") &
out=$(next_run); code=$?
check "a finish from before a run that couldn't learn HQ's process" 0 "^t7g nav: turn 1 to 2, done$" "$code" "$out"
grep -q "^t4r 100$" "$handoff" || { echo "FAIL  the list no longer says whose it is: $(cat "$handoff")"; failed=1; }

# One HQ ended over a day ago, when the last run still listed it.
reset
children_now t7g nav 1 working t7n old 3 done
quiet_run
end_on_purpose t7n 90000
children_now t7g nav 1 working
quiet_for "one HQ ended over a day ago came back as exited"

# hc tells of one turn, and by the end its worker stands at another stop. No run may come after this one.
reset
children_now t7g nav 1 working
(within 30 started; children_now t7g nav 3 error; hc_says "$(row t7g done 2)") &
out=$(HQ_WATCH_EVERY=60 next_run); code=$?
check "how a worker stands after the turn hc told of" 0 "^t7g nav: turn 2 to 3, error$" "$code" "$out"
children_now t7g nav 3 error t7c third 0 working
quiet_for "both of those were told again"

# Stopped as it prints a later part, or notes what it told.
reset
children_now t7g nav 1 working
quiet_run
rm -f "$state"/today*
echo '"mine" in x: finished' >"$state/own"
# Put there by hand, since the stub that finds it would be the one ended.
echo "The day goes on" >"$state/today"
: >"$state/today-looked"
end_at TERM "The day goes on"
out=$(next_run)
[ ! -e "$stub/end-at" ] || { echo "FAIL  it was never stopped as it said the day: $out"; failed=1; }
rm -f "$state/today"
out=$(next_run); code=$?
check "a session of mine, in a run stopped after it printed that" 0 '^"mine" in x: finished$' "$code" "$out"
reset
children_now t7g nav 1 working
quiet_run
# The list of what was told, as it's saved.
end_at TERM "nav 2 done"
(within 30 started; children_now t7g nav 2 done; answer t7g "Which one?") &
next_run >/dev/null
[ ! -e "$stub/end-at" ] || { echo "FAIL  it was never stopped as it noted what it told"; failed=1; }
out=$(next_run); code=$?
check "a finish, in a run stopped as it noted that" 0 "^t7g nav: turn 1 to 2, done$" "$code" "$out"
fi

if [ "$1" = answers ]; then
# A second answer, once the first has ended the wait.
reset
children_now t7g nav 1 done t7c third 1 done
asks t7g
export -f answer
export log
# The end lists the children a few times after can-go.json says the wait is over.
echo '[ -f "$STUB/did" ] || ! grep -q "\"after\":[0-9]" "$HOME/.local/state/hq/can-go.json" 2>/dev/null || { : >"$STUB/did"; answer t7c "Second?"; }' >"$stub/on-ls"
rm -f "$state/can-go.json" "$stub/did"
(within 30 started; answer t7g "First?") &
out=$(HQ_WATCH_EVERY=60 next_run); code=$?
[ -e "$stub/did" ] || { echo "FAIL  the second answer never came"; failed=1; }
check "the answer that ended the wait" 0 "^  12b: First\?$" "$code" "$out"
check "and one that came as it ended" 0 "^  12b: Second\?$" "$code" "$out"
quiet_for "both answers were told again"

# hc can't list a new worker, as answers to it and to a known one come.
reset
children_now t7g nav 1 working
bash "$hq/hq-wait.sh" >"$stub/quiet.out" 2>/dev/null & wrapper=$!
within 30 started
touch "$stub/ls-fails"
answer t7y "For the new one?"
answer t7g "For the known one?"
children_now t7g nav 1 working t7y young 0 working
still_waits "it told one answer and left out the other"
rm -f "$stub/ls-fails"
within 30 gone "$wrapper" || { echo "FAIL  the answers never came"; failed=1; kill "$wrapper"; }
wait "$wrapper" 2>/dev/null
for title in "For the new one?" "For the known one?"; do grep -qF "$title" "$stub/quiet.out" || { echo "FAIL  an answer was left out: $title"; failed=1; }; done

# Nothing works, a turn went by in the start's moment, and hc fails at the last look: once, or for good.
for case in once always; do
  reset
  children_now t7g nav 1 done
  quiet_run
  rm -f "$state/can-go.json" "$stub/pauses" "$stub/once"
  echo 'if grep -q "\"after\":[0-9]" "$HOME/.local/state/hq/can-go.json" 2>/dev/null && { [ ! -f "$STUB/once" ] || [ -f "$STUB/always" ]; }; then : >"$STUB/once"; exit 1; fi' >"$stub/on-ls"
  rm -f "$stub/always"
  [ "$case" = once ] || : >"$stub/always"
  (within 30 test -s "$stub/pauses"; children_now t7g nav 2 done) &
  out=$(HQ_IDLE_GRACE=6 next_run); code=$?
  [ -e "$stub/once" ] || { echo "FAIL  the last look never failed"; failed=1; }
  if [ "$case" = once ]; then check "a turn hc couldn't list at the last look" 0 "^t7g nav: turn 1 to 2, done$" "$code" "$out"
  else
    check "a last look that never works asks for another wait" 0 "Start the next wait" "$code" "$out"
    grep -q "^reason: idle$" <<<"$out" && { echo "FAIL  and it said idle: $out"; failed=1; }
  fi
  rm -f "$stub/on-ls" "$stub/always"
done

# hc lists a new worker before it knows that an agent runs in it, and that one crashes with no wait running.
reset
plain() { echo "{\"terminals\":[{\"address\":\"t4r\",\"state\":\"live\",\"status\":\"done\",\"turn\":9},{\"address\":\"t7g\",\"name\":\"nav\",\"parent\":\"t4r\",\"state\":\"live\",\"status\":\"working\",\"turn\":1}$1]}" >"$stub/ls.new"; mv -f "$stub/ls.new" "$stub/ls"; }
plain
bash "$hq/hq-wait.sh" >"$stub/quiet.out" 2>/dev/null & wrapper=$!
within 30 started
plain ',{"address":"t7n","name":"new","parent":"t4r","state":"live","agent":null,"status":null,"turn":0}'
still_waits "a new terminal with nothing in it yet ended the wait"
plain ',{"address":"t7n","name":"new","parent":"t4r","state":"live","agent":"claude-code","status":"working","turn":0}'
still_waits "a new worker at work ended the wait"
kill -9 "$wrapper"; wait "$wrapper" 2>/dev/null
plain
out=$(next_run); code=$?
check "the crash of a worker first listed as a plain terminal" 0 "^t7n new: exited$" "$code" "$out"
fi

# False news, and wakes for nothing.
if [ "$1" = calm ]; then
# A turn count that went back, like after the agent started over.
reset
children_now t7g nav 5 done t7c third 1 working
quiet_run
children_now t7g nav 1 working t7c third 1 working
out=$(next_run); code=$?
check "a turn count that went back is told" 0 "^t7g nav: turn 5 to 1, working$" "$code" "$out"
[ "$(grep -c "^t7g " <<<"$out")" = 1 ] || { echo "FAIL  it was told more than once in one return: $out"; failed=1; }
quiet_for "a turn count that went back was told again"

# hc still holds the exit of one HQ ended over a day ago.
reset
children_now t7g nav 1 working t7n old 3 done
quiet_run
end_on_purpose t7n 90000
children_now t7g nav 1 working
hc_says '{"ended":true,"reason":"exit","terminal":"t7n","turn":3}'
quiet_for "hc's word of one HQ ended over a day ago"

# A plain program HQ runs for a moment, seen by one check and over by the next.
reset
at_work='{"address":"t7g","name":"nav","parent":"t4r","agent":"claude-code","state":"live","status":"working","turn":1}'
echo "{\"terminals\":[$at_work]}" >"$stub/ls"
quiet_run
program_ran() {
  echo "{\"terminals\":[$at_work,{\"address\":\"t7s\",\"name\":\"build\",\"parent\":\"t4r\",\"agent\":null,\"state\":\"live\",\"status\":null,\"turn\":0}]}" >"$stub/ls.new"
  mv -f "$stub/ls.new" "$stub/ls"
  count_lines "$stub/checks"
  within 60 looked_or_gone "$((count + 3))"
  echo "{\"terminals\":[$at_work]}" >"$stub/ls.new"
  mv -f "$stub/ls.new" "$stub/ls"
}
quiet_for "a plain program that ended came back as exited" program_ran

# One goes back to work after both quiet looks.
reset
children_now t7g nav 1 working
quiet_run
rm -f "$state/can-go.json"
children_now t7g nav 1 done
children t7g nav 1 working >"$stub/next"
echo 'if [ -f "$STUB/next" ] && grep -q "\"after\":[0-9]" "$HOME/.local/state/hq/can-go.json" 2>/dev/null; then mv "$STUB/next" "$STUB/ls"; fi' >"$stub/on-ls"
out=$(next_run); code=$?
[ ! -e "$stub/next" ] || { echo "FAIL  it never went back to work"; failed=1; }
check "one that works again as a quiet wait ends asks for another wait" 0 "Start the next wait" "$code" "$out"
grep -q "^reason: idle$" <<<"$out" && { echo "FAIL  and it said idle: $out"; failed=1; }
rm -f "$stub/on-ls"

# hc is down for longer: HQ isn't woken every few seconds for it.
reset
children_now t7g nav 1 working
quiet_run
mv "$stub/bin/hc" "$stub/bin/hc.real"
printf '#!/bin/bash\n[ "$1" != ls ] || echo look >>"$STUB/looks"\necho "hc: no core" >&2\nexit 1\n' >"$stub/bin/hc"
chmod +x "$stub/bin/hc"
rm -f "$stub/looks"
out=$(HQ_WATCH_EVERY=14 next_run); code=$?
mv -f "$stub/bin/hc.real" "$stub/bin/hc"
# One a second here, since that's the pause between two.
count_lines "$stub/looks"
[ "$count" -ge 14 ] || { echo "FAIL  with hc down it was back after $count looks"; failed=1; }
grep -q "Start the next wait" <<<"$out" || { echo "FAIL  with hc down it says to wait again: $out"; failed=1; }
fi

[ "$failed" = 0 ] && echo "hq-wait.sh $1: all passed"
exit "$failed"
