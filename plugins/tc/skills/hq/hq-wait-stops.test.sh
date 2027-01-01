#!/usr/bin/env bash
# More tests for hq-wait.sh, beside hq-wait.test.sh, with untouched.sh and inbox-check.sh: a wait that is stopped, its deadlines,
# and what happens between two waits.
parts="stops deadlines quiet between"
. "$(dirname "$0")/hq-wait.fixture.sh" || exit 1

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

fi

if [ "$1" = quiet ]; then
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

[ "$failed" = 0 ] && echo "hq-wait.sh $1: all passed"
exit "$failed"
