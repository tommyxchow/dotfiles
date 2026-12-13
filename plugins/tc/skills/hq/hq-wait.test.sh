#!/usr/bin/env bash
# Tests for hq-wait.sh. Run: bash plugins/tc/skills/hq/hq-wait.test.sh
# The wrapper runs from a temp copy of this folder, where watch.mjs is a
# stand-in that prints $STUB/flags when it exists, and a fake hc waits for
# $STUB/news to appear, prints it, and exits with $STUB/code. Every wait for
# something to happen has a deadline of its own, well past what an idle
# machine needs, so the suite holds up while other suites run.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failed=0

hq="$tmp/hq"
stub="$tmp/stub"
mkdir -p "$hq" "$stub/bin"
cp "$here/hq-wait.sh" "$hq/"
cat >"$hq/watch.mjs" <<'EOF'
import fs from "node:fs";
const flags = `${process.env.STUB}/flags`;
const slow = `${process.env.STUB}/slow`;
// A run that takes a while, so the wait can return while it is under way.
if (fs.existsSync(slow)) {
  fs.writeFileSync(`${process.env.STUB}/watching`, "");
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
}
if (fs.existsSync(flags)) process.stdout.write(fs.readFileSync(flags, "utf8"));
EOF
# hc get answers with HQ's foreground pid from $STUB/fg, 100 by default, and
# hc ls with $STUB/ls, or one working child when there is none, or fails when
# $STUB/ls-fails exists.
cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
if [ "$1" = ls ]; then
  [ -f "$STUB/ls-fails" ] && exit 1
  cat "$STUB/ls" 2>/dev/null || echo '{"terminals":[{"address":"t7w","name":"busy","parent":"t4r","state":"live","status":"working","turn":0}]}'
  exit 0
fi
if [ "$1" = get ]; then
  echo "{\"foreground\": {\"pid\": $(cat "$STUB/fg" 2>/dev/null || echo 100)}}"
  exit 0
fi
echo "$$" >"$STUB/hc.pid"
echo "$*" >"$STUB/hc.args"
echo "$*" >>"$STUB/starts"
timeout=180
while [ $# -gt 0 ]; do [ "$1" = --timeout ] && timeout=$2; shift; done
# A newer hc: nothing working and nothing unseen returns at once, empty.
if [ -f "$STUB/idle" ]; then
  echo '{"children":[],"ended":true,"reason":"children","terminal":"t4r","turn":0}'
  exit 0
fi
while [ "$SECONDS" -lt "$timeout" ]; do
  if [ -f "$STUB/news" ]; then
    cat "$STUB/news"
    # Real hc hands each piece of news out once.
    [ -f "$STUB/news-once" ] && rm -f "$STUB/news" "$STUB/news-once"
    exit "$(cat "$STUB/code" 2>/dev/null || echo 0)"
  fi
  sleep 0.1
done
echo '{"children":[{"status":"done","terminal":"t7g","turn":1}],"ended":false,"reason":"timeout","terminal":"t4r","turn":0}'
EOF
chmod +x "$stub/bin/hc"
export STUB="$stub" PATH="$stub/bin:$PATH" HQ_WATCH_EVERY=1 HQ_IDLE_GRACE=1 HQ_IDLE_CONFIRM=1 HC_TERMINAL_ID=t4r HOME="$tmp/home"
handoff="$HOME/.local/state/hq/wait-children"
mkdir -p "${handoff%/*}"

reset() {
  rm -f "$stub"/news "$stub"/code "$stub"/flags "$stub"/hc.pid "$stub"/hc.args "$stub"/starts "$stub"/fg "$stub"/slow "$stub"/watching "$stub"/ls "$stub"/ls-fails "$stub"/idle "$stub"/news-once "$handoff" "$HOME/.local/state/hq/ended"
  unset HQ_WAIT_INNER HQ_WAIT_TOTAL
  export HQ_IDLE_GRACE=1 HQ_IDLE_CONFIRM=1
}
# within <seconds> <command...>: true once the command succeeds, false when
# the seconds run out first.
within() {
  local end=$((SECONDS + $1))
  shift
  until "$@"; do
    [ "$SECONDS" -lt "$end" ] || return 1
    sleep 0.1
  done
}
alive() { kill -0 "$1" 2>/dev/null; }
gone() { ! kill -0 "$1" 2>/dev/null; }
started() { [ -f "$stub/hc.pid" ]; }
starts() { cat "$stub/starts" 2>/dev/null | wc -l | tr -d ' '; }
started_at_least() { [ "$(starts)" -ge "$1" ]; }
check() { # <what the case shows> <expected exit> <expected output pattern> <exit> <output>
  [ "$4" = "$2" ] || { echo "FAIL  $1: exited $4, wanted $2"; failed=1; }
  printf '%s\n' "$5" | grep -qE "$3" || { echo "FAIL  $1: wanted output matching $3, got: $5"; failed=1; }
}

reset
(sleep 1; printf 'reason: done\nt3 nav-flicker\n' >"$stub/news") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a worker's news returns the wait's own output" 0 "^t3 nav-flicker$" "$code" "$out"
grep -q -- "wait --children any --timeout 300" "$stub/hc.args" ||
  { echo "FAIL  it should run one short children wait at a time, ran: hc $(cat "$stub/hc.args")"; failed=1; }
printf '%s\n' "$out" | grep -q watcher && { echo "FAIL  news alone shouldn't mention the watcher: $out"; failed=1; }
printf '%s\n' "$out" | grep -q "^reason: idle$" && { echo "FAIL  news shouldn't also say idle: $out"; failed=1; }

reset
echo "changes-wide 3:40pm: past its budget: 31 of 30 minutes" >"$stub/flags"
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a flag from the watcher ends the wait" 0 "^reason: watcher$" "$code" "$out"
check "the flag is printed under it" 0 "^changes-wide 3:40pm: past its budget" "$code" "$out"
printf '%s\n' "$out" | grep -q "^reason: idle$" && { echo "FAIL  a watcher flag shouldn't also say idle: $out"; failed=1; }
[ $(($(date +%s) - start)) -lt 60 ] || { echo "FAIL  the watcher's flag took $(($(date +%s) - start))s to end the wait"; failed=1; }
within 30 gone "$(cat "$stub/hc.pid")" || { echo "FAIL  the stopped wait is still running"; failed=1; }

reset
touch "$stub/slow"
echo "nav-flicker 3:40pm: ran the same command with the same result 3 times: pnpm test" >"$stub/flags"
(within 30 test -f "$stub/watching"; echo "t3 nav-flicker" >"$stub/news") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "news that arrives while the watcher runs is printed" 0 "^t3 nav-flicker$" "$code" "$out"
check "and so is the flag that run finds, since it is marked shown" 0 "^nav-flicker 3:40pm: ran the same command" "$code" "$out"

# HQ's children as hc ls lists them: <address> <name> <turn> <status>, with
# HQ itself and another HQ's worker beside them.
children() {
  printf '{"terminals":[{"address":"t4r","state":"live","status":"done","turn":168}'
  printf ',{"address":"t9x","name":"other","parent":"t2a","state":"live","status":"done","turn":%s}' "${OTHER_TURN:-1}"
  while [ $# -gt 0 ]; do
    printf ',{"address":"%s","name":"%s","parent":"t4r","state":"live","status":"%s","turn":%s}' "$1" "$2" "$4" "$3"
    shift 4
  done
  echo ']}'
}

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

# end_on_purpose <address> [<seconds ago>]: what finished-workers.sh, or HQ
# by hand, writes just before it ends a terminal.
end_on_purpose() { printf '%s %s\n' "$1" "$(($(date +%s) - ${2:-0}))" >>"$HOME/.local/state/hq/ended"; }

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
bash "$hq/hq-wait.sh" >"$stub/ended.out" &
wrapper=$!
within 30 started
end_on_purpose t7n
echo '{"terminals":[{"address":"t7g","name":"stuck-watch","parent":"t4r","state":"live","status":"working","turn":1},{"address":"t7n","name":"dotfiles-edits","parent":"t4r","state":"finished","status":"done","turn":1}]}' >"$stub/ls"
sleep 2
children t7g stuck-watch 1 working >"$stub/ls"
sleep 2
alive "$wrapper" || { echo "FAIL  a child HQ ended on purpose woke the wait: $(cat "$stub/ended.out")"; failed=1; }
kill "$wrapper" 2>/dev/null; wait "$wrapper" 2>/dev/null

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
end_on_purpose t7n 20000
(within 30 started; children t7g stuck-watch 1 working >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an end recorded hours ago doesn't hide the same address exiting now" 0 "^t7n dotfiles-edits: exited$" "$code" "$out"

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
sleep 1.5
touch "$stub/ls-fails"
sleep 1.5
rm -f "$stub/ls-fails"
sleep 1.5
kill -0 "$wrapper" 2>/dev/null || { echo "FAIL  a quiet cycle ended the wait: $(cat "$stub/quiet.out")"; failed=1; }
kill "$wrapper" 2>/dev/null
wait "$wrapper" 2>/dev/null

reset
children t7g stuck-watch 3 working >"$stub/ls"
touch "$stub/ls-fails"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
within 30 started
rm -f "$stub/ls-fails"
sleep 3.5
kill -0 "$wrapper" 2>/dev/null || { echo "FAIL  children hc couldn't list at the start read as new: $(cat "$stub/quiet.out")"; failed=1; }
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
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 started
echo 100 >"$stub/fg"
sleep 2.5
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
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a message typed to HQ ends it" 0 '"reason":"message"' "$code" "$out"

# A newer hc returns at once, empty, while no child works and nothing is
# unseen, which is how HQ's workers sit between tasks.
reset
touch "$stub/idle"
bash "$hq/hq-wait.sh" >"$stub/idle.out" &
wrapper=$!
within 30 started
sleep 3
alive "$wrapper" || { echo "FAIL  an empty return reached HQ: $(cat "$stub/idle.out")"; failed=1; }
[ "$(starts)" -le 6 ] || { echo "FAIL  an empty return started $(starts) waits in about 3s, wanted one per check"; failed=1; }
rm -f "$stub/idle"
echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
within 30 gone "$wrapper" || { echo "FAIL  news after a quiet spell didn't end the wait"; failed=1; kill "$wrapper"; }
wait "$wrapper" 2>/dev/null
grep -q '"terminal":"t3"' "$stub/idle.out" || { echo "FAIL  news after a quiet spell wasn't printed: $(cat "$stub/idle.out")"; failed=1; }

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
within 30 started
sleep 0.5
kill "$wrapper"
within 30 gone "$wrapper" || { echo "FAIL  stopping the wrapper in a quiet spell didn't end it"; failed=1; }

# Each run hands its list of children to the next, so a child that moves
# while no wait runs, or while a ghost takes its news, is still reported.
# quiet_for <seconds> <what the case shows>: the wrapper is still waiting.
quiet_for() {
  bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
  wrapper=$!
  within 30 started
  sleep "$1"
  alive "$wrapper" || { echo "FAIL  $2: $(cat "$stub/quiet.out")"; failed=1; }
  kill "$wrapper" 2>/dev/null
  wait "$wrapper" 2>/dev/null
}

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
quiet_for 2 "a child the last run reported moved came back as news"

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
echo '{"ended":true,"reason":"message","children":[]}' >"$stub/news"
bash "$hq/hq-wait.sh" >/dev/null
children t7g stuck-watch 2 done t7n dotfiles-edits 1 done >"$stub/ls"
echo '{"children":[{"ended":true,"status":"done","terminal":"t7g","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "news hc still holds for a move between runs comes back as the news" 0 '"terminal":"t7g"' "$code" "$out"
printf '%s\n' "$out" | grep -q "stuck-watch: turn" && { echo "FAIL  a move between runs with its news still held was also listed as moved: $out"; failed=1; }

reset
children t7g stuck-watch 1 working >"$stub/ls"
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
within 30 started
kill "$wrapper"
wait "$wrapper" 2>/dev/null
children t7g stuck-watch 2 done >"$stub/ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that moved after HQ stopped a run is reported by the next" 0 "^t7g stuck-watch: turn 1 to 2, done$" "$code" "$out"

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 3 done >"$stub/ls"
echo '{"ended":true,"reason":"message","children":[]}' >"$stub/news"
bash "$hq/hq-wait.sh" >/dev/null
rm -f "$stub/news"
children t7g stuck-watch 1 working >"$stub/ls"
quiet_for 2 "a worker HQ ended between runs came back as exited"

reset
children t7g stuck-watch 1 working >"$stub/ls"
printf 't9z 555 %s\nt7g stuck-watch 0 working\n' "$(date +%s)" >"$handoff"
quiet_for 2 "another HQ's list read as moves"
printf 't4r 100 %s\nt7g stuck-watch 0 working\n' "$(($(date +%s) - 9000))" >"$handoff"
quiet_for 2 "a list older than two hours read as moves"
printf 't4r 999 %s\nt7g stuck-watch 0 working\n' "$(date +%s)" >"$handoff"
quiet_for 2 "a list from an earlier HQ process in this terminal read as moves"
rm -f "$handoff"
children t7g stuck-watch 5 working t8a sidebar-tidy 2 done >"$stub/ls"
quiet_for 2 "the first run of an HQ read its workers as moves"

# With no child working or blocked, nothing can bring news, so the wait
# returns rather than keep HQ's row busy for two hours.
reset
children t7g stuck-watch 3 done t7n dotfiles-edits 1 idle >"$stub/ls"
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a wait started with no child working returns at once" 0 "^reason: idle$" "$code" "$out"
[ $(($(date +%s) - start)) -lt 15 ] || { echo "FAIL  the idle return took $(($(date +%s) - start))s"; failed=1; }
started && { echo "FAIL  an idle start shouldn't run hc wait, ran: hc $(cat "$stub/hc.args")"; failed=1; }

reset
children >"$stub/ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a wait started with no children returns at once" 0 "^reason: idle$" "$code" "$out"

reset
export HQ_IDLE_GRACE=20
children >"$stub/ls"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
sleep 1
children t8a fresh 0 working >"$stub/ls"
within 30 started || { echo "FAIL  a worker that starts working just after the wait never got a wait: $(cat "$stub/quiet.out")"; failed=1; }
sleep 2.5
alive "$wrapper" || { echo "FAIL  a worker started just after the wait read as moved or idle: $(cat "$stub/quiet.out")"; failed=1; }
kill "$wrapper" 2>/dev/null
wait "$wrapper" 2>/dev/null

reset
echo '{"terminals":[{"address":"t8a","name":"fresh","parent":"t4r","agent":"claude-code","state":"live","status":null,"turn":0}]}' >"$stub/ls"
quiet_for 2 "a worker still starting up, with no status yet, read as idle"
echo '{"terminals":[{"address":"t8s","name":"server","parent":"t4r","state":"live","status":null}]}' >"$stub/ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a server child alone doesn't hold the wait" 0 "^reason: idle$" "$code" "$out"
echo '{"terminals":[{"address":"t8d","name":"dead","parent":"t4r","agent":"claude-code","state":"finished","status":null,"turn":0}]}' >"$stub/ls"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a launch that died before reporting doesn't hold the wait" 0 "^reason: idle$" "$code" "$out"

# A worker whose background shell ends reads done for a moment before Claude
# wakes it into a new turn, so one quiet look isn't enough to call it idle.
reset
export HQ_IDLE_CONFIRM=3
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; children t7g stuck-watch 1 done >"$stub/ls"; sleep 1.5; children t7g stuck-watch 1 working >"$stub/ls") &
quiet_for 5 "a worker that read done for a moment ended the wait as idle"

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

# CI runs a worker pushed and left for HQ to watch: an entry in ci/ per
# commit, which save-close.sh writes from the worker's CI pending line. A fake
# gh answers `gh run list --commit <sha>` from $STUB/runs-<sha>, or with no
# runs, or fails when $STUB/gh-fails exists. Each case leaves every child
# done and hc returning empty at once, so only the CI run can hold the wait.
cat >"$stub/bin/gh" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$STUB/gh.calls"
[ -f "$STUB/gh-fails" ] && { echo "error connecting to api.github.com" >&2; exit 1; }
sha=""
while [ $# -gt 0 ]; do [ "$1" = --commit ] && sha=$2; shift; done
cat "$STUB/runs-$sha" 2>/dev/null || echo '[]'
EOF
chmod +x "$stub/bin/gh"
ci="$HOME/.local/state/hq/ci"
commit_in() { # <repo> <message> [<workflow file>]: prints the new commit
  [ -n "$3" ] && mkdir -p "$1/.github/workflows" && echo "on: push" >"$1/.github/workflows/$3" && git -C "$1" -c core.autocrlf=false add -A
  git -C "$1" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m "$2"
  git -C "$1" rev-parse HEAD
}
repo="$tmp/repo"; git init -q "$repo"
first=$(commit_in "$repo" one check.yml)
second=$(commit_in "$repo" two)
bare="$tmp/no-ci"; git init -q "$bare"
plain=$(commit_in "$bare" one)
pend() { # <sha> <name> <folder> [<seconds since the push>]
  mkdir -p "$ci"
  printf '%s\t%s\t%s\n' "$2" "$3" "$(($(date +%s) - ${4:-0}))" >"$ci/$1.pending"
}
ci_reset() {
  reset
  rm -rf "$ci" "$stub"/runs-* "$stub/gh-fails" "$stub/gh.calls"
  unset HQ_CI_APPEAR HQ_CI_GIVE_UP
  children t7g nav-flicker 1 done >"$stub/ls"
  touch "$stub/idle"
}
green='[{"status":"completed","conclusion":"success","url":"https://github.com/o/r/actions/runs/1"}]'
red='[{"status":"completed","conclusion":"success","url":"https://github.com/o/r/actions/runs/2"},{"status":"completed","conclusion":"failure","url":"https://github.com/o/r/actions/runs/3"}]'
going='[{"status":"in_progress","conclusion":"","url":"https://github.com/o/r/actions/runs/4"}]'

ci_reset
pend "$first" nav-flicker "$repo"
echo "$green" >"$stub/runs-$first"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a pushed commit's green run ends the wait" 0 "^reason: ci$" "$code" "$out"
check "naming the commit, the worker, and green" 0 "^${first:0:7} nav-flicker: green$" "$code" "$out"
printf '%s\n' "$out" | grep -q "^reason: idle$" && { echo "FAIL  a CI result shouldn't also say idle: $out"; failed=1; }
[ -e "$ci/$first.pending" ] && { echo "FAIL  a green commit should leave the pending list"; failed=1; }

ci_reset
pend "$first" nav-flicker "$repo"
echo "$red" >"$stub/runs-$first"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a failed run returns red with the failed run's link" 0 "^${first:0:7} nav-flicker: red https://github.com/o/r/actions/runs/3$" "$code" "$out"
[ -f "$ci/$first.red" ] && [ ! -e "$ci/$first.pending" ] ||
  { echo "FAIL  a red commit should stay listed as red, found: $(ls "$ci")"; failed=1; }

ci_reset
pend "$first" nav-flicker "$repo"
bash "$hq/hq-wait.sh" >"$stub/ci.out" &
wrapper=$!
asked_twice() { [ "$(cat "$stub/gh.calls" 2>/dev/null | wc -l | tr -d ' ')" -ge 2 ]; }
within 30 asked_twice || { echo "FAIL  the wait never asked GitHub about the pending commit"; failed=1; }
alive "$wrapper" || { echo "FAIL  a run that hasn't appeared yet ended the wait: $(cat "$stub/ci.out")"; failed=1; }
echo "$green" >"$stub/runs-$first"
within 30 gone "$wrapper" || { echo "FAIL  the run that appeared and went green didn't end the wait"; kill "$wrapper"; failed=1; }
grep -q "^${first:0:7} nav-flicker: green$" "$stub/ci.out" || { echo "FAIL  the late run's green wasn't told: $(cat "$stub/ci.out")"; failed=1; }

ci_reset
export HQ_CI_APPEAR=60
pend "$first" nav-flicker "$repo" 120
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a commit whose run never started is told as no run" 0 "^${first:0:7} nav-flicker: no run$" "$code" "$out"
[ -e "$ci/$first.pending" ] && { echo "FAIL  a commit with no run should leave the pending list"; failed=1; }

ci_reset
pend "$plain" notes "$bare"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a repo with no workflows is told as no CI" 0 "^${plain:0:7} notes: no CI$" "$code" "$out"
[ -e "$stub/gh.calls" ] && { echo "FAIL  a repo with no CI shouldn't ask GitHub: $(cat "$stub/gh.calls")"; failed=1; }
[ -e "$ci/$plain.pending" ] && { echo "FAIL  a commit in a repo with no CI should leave the pending list"; failed=1; }

ci_reset
pend "$first" nav-flicker "$repo"
pend "$second" carryover "$repo"
echo "$green" >"$stub/runs-$first"
echo "$going" >"$stub/runs-$second"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "of two pending commits, the finished one is told" 0 "^${first:0:7} nav-flicker: green$" "$code" "$out"
printf '%s\n' "$out" | grep -q carryover && { echo "FAIL  the run still going shouldn't be told: $out"; failed=1; }
[ -f "$ci/$second.pending" ] || { echo "FAIL  the commit still running should stay pending"; failed=1; }

ci_reset
export HQ_WAIT_TOTAL=3
pend "$first" nav-flicker "$repo"
echo "$going" >"$stub/runs-$first"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a run still going at the deadline returns the timeout" 0 '^\{.*"reason":"timeout"' "$code" "$out"
printf '%s\n' "$out" | grep -q "^reason: idle$" && { echo "FAIL  a pending run shouldn't read idle: $out"; failed=1; }
[ -f "$ci/$first.pending" ] || { echo "FAIL  the run still going at the deadline should stay pending for the next wait"; failed=1; }

ci_reset
export HQ_WAIT_TOTAL=3
pend "$first" nav-flicker "$repo"
touch "$stub/gh-fails"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a GitHub lookup that fails tells nothing and keeps waiting" 0 '^\{.*"reason":"timeout"' "$code" "$out"
[ -f "$ci/$first.pending" ] || { echo "FAIL  a failed lookup dropped the pending commit"; failed=1; }

ci_reset
pend "$first" nav-flicker "$repo"
echo '[{"status":"completed","conclusion":"success","url":"https://github.com/o/r/actions/runs/5"},{"status":"completed","conclusion":"cancelled","url":"https://github.com/o/r/actions/runs/6"}]' >"$stub/runs-$first"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a cancelled run is told as cancelled, not red" 0 "^${first:0:7} nav-flicker: cancelled https://github.com/o/r/actions/runs/6$" "$code" "$out"
[ -e "$ci/$first.pending" ] || [ -e "$ci/$first.red" ] && { echo "FAIL  a cancelled run should leave the list, found: $(ls "$ci")"; failed=1; }

ci_reset
pend "$first" nav-flicker "$tmp/removed-worktree"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a commit whose folder is gone is told so instead of waiting forever" 0 "^${first:0:7} nav-flicker: unknown, its folder is gone, so check its run by hand$" "$code" "$out"
[ -e "$ci/$first.pending" ] && { echo "FAIL  a commit whose folder is gone should leave the list"; failed=1; }

ci_reset
export HQ_CI_GIVE_UP=60
pend "$first" nav-flicker "$repo" 120
touch "$stub/gh-fails"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a run that can't be told past the cap is handed to HQ" 0 "^${first:0:7} nav-flicker: unknown after 2 minutes, so check its run by hand$" "$code" "$out"
[ -e "$ci/$first.pending" ] && { echo "FAIL  a commit past the cap should leave the list"; failed=1; }

ci_reset
mkdir -p "$ci" && printf 'nav-flicker\t%s\t1\n' "$repo" >"$ci/$first.red"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a red commit HQ was already told about doesn't hold the wait" 0 "^reason: idle$" "$code" "$out"

ci_reset
rm -f "$stub/idle"
children t7g nav-flicker 1 working >"$stub/ls"
mkdir -p "$ci" && printf 'nav-flicker\t%s\t%s\n' "$repo" "$(($(date +%s) - 600))" >"$ci/$first.red"
echo "$red" >"$stub/runs-$first"
bash "$hq/hq-wait.sh" >"$stub/ci.out" &
wrapper=$!
within 30 asked_twice || { echo "FAIL  the wait never asked GitHub about a red commit's rerun"; failed=1; }
alive "$wrapper" || { echo "FAIL  a red commit that is still red was told again: $(cat "$stub/ci.out")"; failed=1; }
echo "$green" >"$stub/runs-$first"
within 30 gone "$wrapper" || { echo "FAIL  a rerun that went green didn't end the wait"; kill "$wrapper"; failed=1; }
grep -q "^${first:0:7} nav-flicker: green on rerun$" "$stub/ci.out" || { echo "FAIL  the green rerun wasn't told: $(cat "$stub/ci.out")"; failed=1; }
[ -e "$ci/$first.red" ] && { echo "FAIL  a red commit that passed on rerun should leave the list"; failed=1; }

# Windows jq ends each line with CRLF, which must not reach a verdict or a
# file name.
real_jq=$(command -v jq)
mkdir -p "$stub/crlf"
printf '#!/usr/bin/env bash\n"%s" "$@" | awk '"'"'{ printf "%%s\\r\\n", $0 }'"'"'\n' "$real_jq" >"$stub/crlf/jq"
chmod +x "$stub/crlf/jq"
ci_reset
pend "$first" nav-flicker "$repo"
echo "$red" >"$stub/runs-$first"
out=$(PATH="$stub/crlf:$PATH" bash "$hq/hq-wait.sh"); code=$?
check "with CRLF jq a red run still reads red" 0 "^${first:0:7} nav-flicker: red https://github.com/o/r/actions/runs/3$" "$code" "$out"
[ -f "$ci/$first.red" ] || { echo "FAIL  with CRLF jq the red entry is named wrong: $(ls "$ci" | od -c | head -2)"; failed=1; }

[ "$failed" = 0 ] && echo "hq-wait.sh: all passed"
exit "$failed"
