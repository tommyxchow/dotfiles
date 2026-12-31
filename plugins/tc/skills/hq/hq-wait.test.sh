#!/usr/bin/env bash
# Tests for hq-wait.sh, with untouched.sh and inbox-check.sh. Run with bash.
parts="one-run stops deadlines between idle cut gaps told last answers calm"
. "$(dirname "$0")/hq-wait.fixture.sh" || exit 1

if [ "$1" = one-run ]; then
# What Herdr says "You can go" by: who this listens for, each with its turn,
# while it listens, HQ's own turn once it has ended, and nothing once HQ stops it.
can_go="$HOME/.local/state/hq/can-go.json"
told() { [ -f "$can_go" ] && jq -c 'del(.at)' "$can_go" | tr -d '\r'; }
tells() { [ "$(told)" = "$1" ]; }
wants() { within 30 tells "$1" || { echo "FAIL  $2: wanted $1, got: $(told)"; failed=1; }; }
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

if [ "$1" = stops ]; then
reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
within 30 started
end_on_purpose t7n
echo '{"terminals":[{"address":"t7g","name":"stuck-watch","parent":"t4r","state":"live","status":"working","turn":1},{"address":"t7n","name":"dotfiles-edits","parent":"t4r","state":"finished","status":"done","turn":1}]}' >"$stub/ls"
still_waits "a child HQ ended on purpose woke the wait as it ended"
children t7g stuck-watch 1 working >"$stub/ls"
still_waits "a child HQ ended on purpose woke the wait once it was gone"
kill "$wrapper" 2>/dev/null; wait "$wrapper" 2>/dev/null

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
end_on_purpose t7n 90000
(within 30 started; children t7g stuck-watch 1 working >"$stub/ls") &
out=$(HQ_WAIT_TOTAL=60 bash "$hq/hq-wait.sh"); code=$?
check "an end recorded over a day ago doesn't hide the same address exiting now" 0 "^t7n dotfiles-edits: exited$" "$code" "$out"

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
end_on_purpose t7n
touch "$stub/news-once"
echo '{"children":[{"ended":true,"exit_code":1,"reason":"exit","signal":null,"terminal":"t7n","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
bash "$hq/hq-wait.sh" >"$stub/ended.out" &
wrapper=$!
within 30 started_at_least 2 || { echo "FAIL  the wait didn't go on after the exit of a child HQ ended"; failed=1; }
alive "$wrapper" || { echo "FAIL  the exit news of a child HQ ended woke the wait: $(cat "$stub/ended.out")"; failed=1; }
kill "$wrapper" 2>/dev/null; wait "$wrapper" 2>/dev/null

# The checker works out who HQ ended while the loop reads such an exit (2026-12-26). Each date the checker asks for takes
# a while, and the loop's jq holds on until the checker is in the middle of one.
reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
end_on_purpose t7n
real_jq=$(command -v jq) real_date=$(command -v date)
printf '#!/bin/bash\n[ ! -e "$STUB/loop-reads" ] || { : >"$STUB/checker-asks"; "$REAL_SLEEP" 1; }\nexec "%s" "$@"\n' "$real_date" >"$stub/bin/date"
cat >"$stub/bin/jq" <<EOF
#!/bin/bash
case "\$*" in *'"ended"'*'"news"'*)
  : >"\$STUB/loop-reads"
  for _ in \$(seq 100); do [ ! -e "\$STUB/checker-asks" ] || break; "\$REAL_SLEEP" 0.1; done
  [ ! -e "\$STUB/checker-asks" ] || : >"\$STUB/met"
  "$real_jq" "\$@"; code=\$?
  rm -f "\$STUB/loop-reads"
  exit \$code ;;
esac
exec "$real_jq" "\$@"
EOF
chmod +x "$stub/bin/date" "$stub/bin/jq"
touch "$stub/news-once"
echo '{"children":[{"ended":true,"exit_code":1,"reason":"exit","signal":null,"terminal":"t7n","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
bash "$hq/hq-wait.sh" >"$stub/ended.out" &
wrapper=$!
within 30 started_at_least 2 || { echo "FAIL  the checker at work beside it hid from the loop who HQ ended: $(cat "$stub/ended.out")"; failed=1; }
[ -e "$stub/met" ] || { echo "FAIL  the checker never worked out who HQ ended while the loop read an exit"; failed=1; }
kill "$wrapper" 2>/dev/null; wait "$wrapper" 2>/dev/null
rm -f "$stub/bin/date" "$stub/bin/jq" "$stub/loop-reads" "$stub/checker-asks" "$stub/met"
hash -r

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
end_on_purpose t7g
echo '{"children":[{"ended":true,"exit_code":1,"reason":"exit","signal":null,"terminal":"t7n","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "the exit of a child nobody ended still comes back as news" 0 '"terminal":"t7n"' "$code" "$out"

reset
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; echo '{"terminals":[{"address":"t7g","name":"stuck-watch","parent":"t4r","agent":"claude-code","state":"finished","status":"working","turn":1}]}' >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that dies mid-turn is told as ended, not idle" 0 "^t7g stuck-watch: ended$" "$code" "$out"
printf '%s\n' "$out" | grep -q "^reason: idle$" && { echo "FAIL  a child that died mid-turn also said idle: $out"; failed=1; }

reset
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; children t7g stuck-watch 1 working t8a sidebar-tidy 1 done >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child started after the wait that already finished a turn ends it" 0 "^t8a sidebar-tidy: turn 0 to 1, done$" "$code" "$out"

reset
children t7g stuck-watch 1 working >"$stub/ls"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
within 30 started
OTHER_TURN=2 children t7g stuck-watch 1 working t8b panel-fades 0 working >"$stub/ls"
still_waits "another HQ's worker or a new one at work ended the wait"
touch "$stub/ls-fails"
still_waits "a list hc couldn't give ended the wait"
rm -f "$stub/ls-fails"
still_waits "the list coming back ended the wait"
kill "$wrapper" 2>/dev/null
wait "$wrapper" 2>/dev/null

reset
children t7g stuck-watch 3 working >"$stub/ls"
touch "$stub/ls-fails"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
within 30 started
rm -f "$stub/ls-fails"
still_waits "children hc couldn't list at the start read as new"
kill "$wrapper" 2>/dev/null
wait "$wrapper" 2>/dev/null

reset
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 started
echo 200 >"$stub/fg"
within 30 gone "$wrapper" || { echo "FAIL  the wrapper outlived the HQ that started it"; failed=1; kill "$wrapper"; }
within 30 gone "$(cat "$stub/hc.pid")" || { echo "FAIL  the wait outlived the HQ that started it"; failed=1; }

reset
echo '""' >"$stub/fg" # hc can't name HQ's process at the start
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
within 30 started
echo 100 >"$stub/fg"
still_waits "a wrapper that never learned HQ's pid ended"
kill -0 "$(cat "$stub/hc.pid")" 2>/dev/null || { echo "FAIL  a wrapper that never learned HQ's pid stopped its own wait"; failed=1; }
kill "$wrapper"
wait "$wrapper" 2>/dev/null

reset
echo 1 >"$stub/code"
echo "hc: core not running" >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a failed wait passes on its exit code" 1 "core not running" "$code" "$out"

reset
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 started
kill "$wrapper"
wait "$wrapper" 2>/dev/null
within 30 gone "$(cat "$stub/hc.pid")" || { echo "FAIL  stopping the wrapper left its wait running"; failed=1; }

reset
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 started
kill -9 "$wrapper"
wait "$wrapper" 2>/dev/null
within 30 gone "$(cat "$stub/hc.pid")" || { echo "FAIL  killing the wrapper outright left its wait running"; failed=1; }

# Windows can end the wrapper with all it started at once, checker included. That reaches a real program like hc only while
# each process on the way down to it is still there, so here hc is one: node under its name.
if command -v taskkill >/dev/null; then
  reset
  mkdir -p "$stub/native"
  cp "$(cygpath "$(node -p process.execPath)")" "$stub/native/hc.exe"
  cat >"$stub/native/hc.cjs" <<'EOF'
const { appendFileSync } = require("node:fs"), { basename } = require("node:path");
if (basename(process.execPath) === "hc.exe") {
  const asked = basename(process.argv[1]);
  if (asked === "ls") console.log('{"terminals":[{"address":"t7w","name":"busy","parent":"t4r","state":"live","status":"working","turn":0}]}');
  if (asked === "get") console.log('{"foreground":{"pid":100}}');
  if (asked !== "wait") process.exit();
  appendFileSync(`${process.env.STUB}/hc.pid`, String(process.pid));
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 180_000);
}
EOF
  ended() { ! tasklist //FI "PID eq $1" //NH | grep -q '^hc\.exe'; }
  NODE_OPTIONS="--require \"$(cygpath -m "$stub/native/hc.cjs")\"" PATH="$stub/native:$PATH" bash "$hq/hq-wait.sh" >/dev/null &
  wrapper=$!
  within 60 started
  ended "$(cat "$stub/hc.pid")" && { echo "FAIL  the real program that stands in for hc never ran"; failed=1; }
  taskkill //T //F //PID "$(cat "/proc/$wrapper/winpid")" >/dev/null
  wait "$wrapper" 2>/dev/null
  within 30 ended "$(cat "$stub/hc.pid")" || { echo "FAIL  ending the wrapper with all it started left its wait running"; failed=1; taskkill //F //PID "$(cat "$stub/hc.pid")" >/dev/null; }
fi
fi

if [ "$1" = deadlines ]; then
reset
export HQ_WAIT_INNER=1
(within 30 started_at_least 3
  echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "short waits that time out start again and stay quiet until news" 0 '"reason":"children"' "$code" "$out"
printf '%s\n' "$out" | grep -q timeout && { echo "FAIL  an inner timeout reached HQ: $out"; failed=1; }

reset
export HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=3
out=$(bash "$hq/hq-wait.sh"); code=$?
check "the two-hour deadline returns the wait's own timeout" 0 '^\{.*"reason":"timeout"' "$code" "$out"
[ "$(printf '%s\n' "$out" | wc -l | tr -d ' ')" = 1 ] || { echo "FAIL  the deadline should print only the timeout: $out"; failed=1; }

reset
echo '{"children":[],"ended":true,"reason":"message"}' >"$stub/news"
quiet_for "a message typed to HQ, which reaches it by itself, ended the wait"
(within 30 started_at_least 2
  echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and a child's news after one still does" 0 '"reason":"children"' "$code" "$out"
printf '%s\n' "$out" | grep -q '"message"' && { echo "FAIL  the message reached HQ beside the news: $out"; failed=1; }

reset
export HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=2
echo '{"children":[],"ended":true,"reason":"message"}' >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and the two-hour deadline still ends a wait with one in it" 0 '^\{.*"reason":"timeout"' "$code" "$out"

# A newer hc returns at once, empty, while no child works and nothing is
# unseen, which is how HQ's workers sit between tasks.
reset
touch "$stub/idle"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
within 30 started_at_least 3
still_waits "an empty return reached HQ"
# Counted before the pauses, since it goes on meanwhile.
count_lines "$stub/starts"
started=$count
pauses=$(grep -c "^$wrapper " "$stub/pauses")
[ "$started" -le $((pauses + 1)) ] || { echo "FAIL  an empty return started $started waits with $pauses pauses between, wanted one after each"; failed=1; }
rm -f "$stub/idle"
echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
within 30 gone "$wrapper" || { echo "FAIL  news after a quiet spell didn't end the wait"; failed=1; kill "$wrapper"; }
wait "$wrapper" 2>/dev/null
grep -q '"terminal":"t3"' "$stub/quiet.out" || { echo "FAIL  news after a quiet spell wasn't printed: $(cat "$stub/quiet.out")"; failed=1; }

reset
touch "$stub/idle"
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; children t7g stuck-watch 2 done >"$stub/ls") &
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that moves during a quiet spell ends it" 0 "^t7g stuck-watch: turn 1 to 2, done$" "$code" "$out"
printf '%s\n' "$out" | grep -q '"reason"' && { echo "FAIL  the empty return was printed with the moved child: $out"; failed=1; }

reset
touch "$stub/idle"
export HQ_WAIT_TOTAL=2
out=$(bash "$hq/hq-wait.sh"); code=$?
check "the deadline during a quiet spell returns as a timeout" 0 '^\{.*"reason":"timeout"' "$code" "$out"

reset
touch "$stub/idle"
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 paused "$wrapper"
kill "$wrapper"
within 30 gone "$wrapper" || { echo "FAIL  stopping the wrapper in a quiet spell didn't end it"; failed=1; }


# A child stopped at a prompt opens beside HQ as the wait ends on it, and with one open the wait looks again every few seconds.
reset
children t7w busy 1 blocked >"$stub/ls"
touch "$stub/side"
echo '{"children":[{"status":"blocked","terminal":"t7w","turn":1}],"ended":false,"reason":"children"}' >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child stopped at a prompt opens, and HQ is told" 0 "^Open at the right of HQ: busy" "$code" "$out"
reset
children t7w busy 1 working >"$stub/ls"
echo '{"open":{"address":"t7w"}}' >"$HOME/.local/state/hq/side"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
looked_twice() { [ "$(cat "$stub/side-asked" 2>/dev/null | wc -l)" -ge 2 ]; }
within 30 looked_twice || { echo "FAIL  the wait should look whether the open one is answered"; failed=1; }
kill "$wrapper"
wait "$wrapper" 2>/dev/null
fi

if [ "$1" = between ]; then
# Each run hands its list of children to the next, so a child that moves
# while no wait runs, or while a ghost takes its news, is still reported.

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
echo '{"children":[{"ended":true,"status":"done","terminal":"t7n","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
bash "$hq/hq-wait.sh" >/dev/null
rm -f "$stub/news" "$stub/starts"
children t7g stuck-watch 2 done t7n dotfiles-edits 1 done >"$stub/ls"
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that moved between two runs is reported by the next one" 0 "^t7g stuck-watch: turn 1 to 2, done$" "$code" "$out"
check "under reason: moved" 0 "^reason: moved$" "$code" "$out"
[ $(($(date +%s) - start)) -lt 60 ] || { echo "FAIL  the move between runs took $(($(date +%s) - start))s"; failed=1; }
grep -q -- "--timeout 2$" "$stub/hc.args" || { echo "FAIL  a move between runs should first ask hc briefly for its news, ran: hc $(cat "$stub/hc.args")"; failed=1; }
children t7g stuck-watch 2 working t7n dotfiles-edits 1 done >"$stub/ls"
quiet_for "a child the last run reported moved came back as news"

# A turn that ends after the one a run saw is told with it, since no run may come after this one.
reset
children t7g stuck-watch 1 working >"$stub/ls"
children t7g stuck-watch 3 done >"$stub/next"
cat >"$stub/on-ls" <<'EOF'
# Only once the run has seen turn 2, which ends its wait. It looks at the list for can-go.json too, which on a slow Mac came first.
if grep -q '"turn":2' "$STUB/ls" && [ -f "$STUB/next" ] && ! kill -0 "$(cat "$STUB/hc.pid")" 2>/dev/null; then mv "$STUB/next" "$STUB/ls"; fi
EOF
(within 30 started; children t7g stuck-watch 2 working >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a move is told as it was seen" 0 "^t7g stuck-watch: turn 1 to 2, working$" "$code" "$out"
check "and one right after it" 0 "^t7g stuck-watch: turn 2 to 3, done$" "$code" "$out"

# The same for one hc's own news told of, when another wait takes the news of the second.
reset
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; children t7g stuck-watch 3 done >"$stub/ls"; touch "$stub/news-once"; echo '{"children":[{"ended":true,"status":"done","terminal":"t7g","turn":2}],"ended":true,"reason":"children"}' >"$stub/news") &
out=$(HQ_WATCH_EVERY=60 bash "$hq/hq-wait.sh"); code=$?
check "a turn hc told of is told" 0 '"turn":2' "$code" "$out"
check "and one that ended right after it" 0 "^t7g stuck-watch: turn 2 to 3, done$" "$code" "$out"

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done t7b prompt 1 working t7e build 1 working \
  t7c crash 1 working t7x gone 1 working t7d late 1 working >"$stub/ls"
HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=1 bash "$hq/hq-wait.sh" >/dev/null
children t7g stuck-watch 2 done t7n dotfiles-edits 2 done t7b prompt 2 done t7e build 2 done \
  t7c crash 2 done t7d late 2 done >"$stub/ls"
echo '{"children":[{"ended":true,"status":"done","terminal":"t7g","turn":2},
  {"ended":true,"status":"done","terminal":"t7b","turn":2},
  {"ended":true,"status":"done","terminal":"t7e","turn":2},
  {"ended":true,"status":"done","terminal":"t7c","turn":2},
  {"ended":true,"status":"done","terminal":"t7d","turn":2},
  {"ended":true,"reason":"exit","terminal":"t7x","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
# Three changes reach the checker. Another block and two crashes happen
# after its comparison, just as the script takes its last look.
children t7g stuck-watch 2 done t7n dotfiles-edits 2 done t7b prompt 2 blocked t7e build 2 error t7d late 2 done >"$stub/next"
children t7g stuck-watch 2 blocked t7b prompt 2 blocked t7e build 2 error >"$stub/after"
cat >"$stub/on-ls" <<'EOF'
if { read -r first && read -r second; } <"$STUB/checks"; then
  if [ -f "$STUB/next" ]; then mv "$STUB/next" "$STUB/ls"
  elif [ -f "$STUB/after" ]; then mv "$STUB/after" "$STUB/ls"; fi
fi
EOF
# Let the checker get past its stop check before the loop finishes, as on a busy Mac.
# The first hc get starts the script. The second starts the checker's comparison.
: >"$stub/checks"
export REAL_RM=$(command -v rm)
cat >"$stub/bin/rm" <<'EOF'
#!/bin/bash
case "$3" in
  *.main.diff)
    while [ "$SECONDS" -lt 30 ]; do
      { read -r first && read -r second; } <"$STUB/checks" && break
      "$REAL_SLEEP" 0.1
    done ;;
esac
exec "$REAL_RM" "$@"
EOF
chmod +x "$stub/bin/rm"
out=$(bash "$hq/hq-wait.sh"); code=$?
"$REAL_RM" "$stub/bin/rm"
{ read -r first && read -r second; } <"$stub/checks" || { echo "FAIL  the checker never compared the turns"; failed=1; }
check "news hc still holds for a move between runs comes back as the news" 0 '"terminal":"t7g"' "$code" "$out"
check "a second move without news is still reported" 0 "^t7n dotfiles-edits: turn 1 to 2, done$" "$code" "$out"
printf '%s\n' "$out" | grep -q "stuck-watch: turn" && { echo "FAIL  a move between runs with its news still held was also listed as moved: $out"; failed=1; }
check "a block after the news reaches HQ" 0 "^t7b prompt: turn 1 to 2, blocked$" "$code" "$out"
check "an error after the news reaches HQ" 0 "^t7e build: turn 1 to 2, error$" "$code" "$out"
check "a crash after the news reaches HQ" 0 "^t7c crash: exited$" "$code" "$out"
printf '%s\n' "$out" | grep -q "^t7x gone:" && { echo "FAIL  hc's own exit news was also listed as moved: $out"; failed=1; }
rm -f "$stub/on-ls"
check "a block at the last look is told" 0 "^t7g stuck-watch: blocked$" "$code" "$out"
check "a crash there after news is told" 0 "^t7d late: exited$" "$code" "$out"
check "a crash there after a moved line is told" 0 "^t7n dotfiles-edits: exited$" "$code" "$out"
# None of it comes back beside unrelated news.
touch "$stub/news-once"
echo '{"children":[{"ended":true,"status":"done","terminal":"t7w","turn":1}],"ended":true,"reason":"children"}' >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and that news is told" 0 '"terminal":"t7w"' "$code" "$out"
printf '%s\n' "$out" | grep -Eq '^t7' && { echo "FAIL  an outcome already reported came back: $out"; failed=1; }
children t7g stuck-watch 2 working t7b prompt 2 working t7e build 2 working >"$stub/ls"
quiet_for "a crash at the last look was told twice"

reset
children t7g stuck-watch 1 working >"$stub/ls"
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 started
kill "$wrapper"
wait "$wrapper" 2>/dev/null
within 30 gone "$(cat "$stub/hc.pid")" || { echo "FAIL  a wait outlived HQ's stop just as it started, to take later news"; failed=1; }
children t7g stuck-watch 2 done >"$stub/ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that moved after HQ stopped a run is reported by the next" 0 "^t7g stuck-watch: turn 1 to 2, done$" "$code" "$out"

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 3 done >"$stub/ls"
HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=1 bash "$hq/hq-wait.sh" >/dev/null
cp "$handoff" "$stub/handoff"
end_on_purpose t7n
children t7g stuck-watch 1 working >"$stub/ls"
quiet_for "a worker HQ ended between runs came back as exited"
# One nobody ended crashed, and the next run is told once.
cp "$stub/handoff" "$handoff"
rm -f "$HOME/.local/state/hq/ended"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that crashed between runs, its news taken, is told as exited" 0 "^t7n dotfiles-edits: exited$" "$code" "$out"
quiet_for "a crash between runs was told twice"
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

case "$1" in cut | gaps | told | last | answers | calm)
# What a run leaves the next is what HQ was told, so all the rest is still news, however a run ended.
children_now() { children "$@" >"$stub/ls.new"; mv -f "$stub/ls.new" "$stub/ls"; }
row() { echo "{\"ended\":true,\"reason\":\"status\",\"status\":\"$2\",\"terminal\":\"$1\",\"turn\":$3}"; }
hc_says() { local IFS=,; touch "$stub/news-once"; echo "{\"children\":[$*],\"ended\":true,\"reason\":\"children\"}" >"$stub/news.new"; mv "$stub/news.new" "$stub/news"; }
# One that has nothing to say ends by itself, so a case that fails does too.
next_run() { rm -f "$stub/hc.pid"; HQ_WAIT_INNER=5 HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh" 2>/dev/null; }
# A run that sees nothing, up to its time.
quiet_run() { HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=1 bash "$hq/hq-wait.sh" >/dev/null; rm -f "$stub/hc.pid"; }
answer() { jq -nc --arg to "$1" --arg title "$2" --argjson ago "${3:-0}" '(now - $ago) as $at | {id: "x", kind: "decided", title: "Said", answers: [{id: "12", pick: "b", $title, $to}], at: "\($at | floor | todate | rtrimstr("Z")).\("00\([$at * 1000 % 1000 | floor, 1] | max)"[-3:])Z"}' >>"$log/${4:-$(date +%Y-%m-%d)}.jsonl"; }
esac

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
