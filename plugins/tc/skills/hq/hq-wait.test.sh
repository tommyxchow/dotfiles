#!/usr/bin/env bash
# Tests for hq-wait.sh. Run: bash plugins/tc/skills/hq/hq-wait.test.sh
# The wrapper runs from a temp copy of this folder, where watch.mjs is a
# stand-in that prints $STUB/flags when it exists, and a fake hc waits for
# $STUB/news to appear, prints it, and exits with $STUB/code.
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
# hc ls with $STUB/ls, or fails when $STUB/ls-fails exists.
cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
if [ "$1" = ls ]; then
  [ -f "$STUB/ls-fails" ] && exit 1
  cat "$STUB/ls" 2>/dev/null || echo '{"terminals":[]}'
  exit 0
fi
if [ "$1" = get ]; then
  echo "{\"foreground\": {\"pid\": $(cat "$STUB/fg" 2>/dev/null || echo 100)}}"
  exit 0
fi
echo "$$" >"$STUB/hc.pid"
echo "$*" >"$STUB/hc.args"
for _ in $(seq 1 300); do
  if [ -f "$STUB/news" ]; then
    cat "$STUB/news"
    exit "$(cat "$STUB/code" 2>/dev/null || echo 0)"
  fi
  sleep 0.1
done
echo "reason: timeout"
EOF
chmod +x "$stub/bin/hc"
export STUB="$stub" PATH="$stub/bin:$PATH" HQ_WATCH_EVERY=1 HC_TERMINAL_ID=t4r

reset() { rm -f "$stub"/news "$stub"/code "$stub"/flags "$stub"/hc.pid "$stub"/hc.args "$stub"/fg "$stub"/slow "$stub"/watching "$stub"/ls "$stub"/ls-fails; }
check() { # <what the case shows> <expected exit> <expected output pattern> <exit> <output>
  [ "$4" = "$2" ] || { echo "FAIL  $1: exited $4, wanted $2"; failed=1; }
  printf '%s\n' "$5" | grep -qE "$3" || { echo "FAIL  $1: wanted output matching $3, got: $5"; failed=1; }
}

reset
(sleep 1; printf 'reason: done\nt3 nav-flicker\n' >"$stub/news") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a worker's news returns the wait's own output" 0 "^t3 nav-flicker$" "$code" "$out"
grep -q -- "wait --children any --timeout 7200" "$stub/hc.args" ||
  { echo "FAIL  it should run the one children wait, ran: hc $(cat "$stub/hc.args")"; failed=1; }
printf '%s\n' "$out" | grep -q watcher && { echo "FAIL  news alone shouldn't mention the watcher: $out"; failed=1; }

reset
echo "changes-wide 3:40pm: past its budget: 31 of 30 minutes" >"$stub/flags"
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a flag from the watcher ends the wait" 0 "^reason: watcher$" "$code" "$out"
check "the flag is printed under it" 0 "^changes-wide 3:40pm: past its budget" "$code" "$out"
[ $(($(date +%s) - start)) -lt 10 ] || { echo "FAIL  the watcher's flag took $(($(date +%s) - start))s to end the wait"; failed=1; }
sleep 0.5
kill -0 "$(cat "$stub/hc.pid")" 2>/dev/null && { echo "FAIL  the stopped wait is still running"; failed=1; }

reset
touch "$stub/slow"
echo "nav-flicker 3:40pm: ran the same command with the same result 3 times: pnpm test" >"$stub/flags"
(for _ in $(seq 1 100); do [ -f "$stub/watching" ] && break; sleep 0.05; done; echo "t3 nav-flicker" >"$stub/news") &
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
(sleep 1.5; children t7g stuck-watch 2 done t7n dotfiles-edits 1 done >"$stub/ls") &
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that ends a turn while the wait stays silent ends it" 0 "^reason: moved$" "$code" "$out"
check "the child is named with its turn and status" 0 "^t7g stuck-watch: turn 1 to 2, done$" "$code" "$out"
printf '%s
' "$out" | grep -q dotfiles-edits && { echo "FAIL  a child that didn't move shouldn't be listed: $out"; failed=1; }
[ $(($(date +%s) - start)) -lt 10 ] || { echo "FAIL  the moved child took $(($(date +%s) - start))s to end the wait"; failed=1; }
sleep 0.5
kill -0 "$(cat "$stub/hc.pid")" 2>/dev/null && { echo "FAIL  the silent wait is still running"; failed=1; }

reset
children t7g stuck-watch 1 working >"$stub/ls"
(sleep 1.5; children t7g stuck-watch 1 blocked >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that blocks mid-turn ends it" 0 "^t7g stuck-watch: blocked$" "$code" "$out"

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
(sleep 1.5; children t7g stuck-watch 1 working >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child that exits ends it" 0 "^t7n dotfiles-edits: exited$" "$code" "$out"

reset
children t7g stuck-watch 1 working >"$stub/ls"
(sleep 1.5; children t7g stuck-watch 1 working t8a sidebar-tidy 1 done >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a child started after the wait that already finished a turn ends it" 0 "^t8a sidebar-tidy: turn 0 to 1, done$" "$code" "$out"

reset
children t7g stuck-watch 1 working >"$stub/ls"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
for _ in $(seq 1 50); do [ -f "$stub/hc.pid" ] && break; sleep 0.1; done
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
children t7g stuck-watch 3 done >"$stub/ls"
touch "$stub/ls-fails"
bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
wrapper=$!
for _ in $(seq 1 50); do [ -f "$stub/hc.pid" ] && break; sleep 0.1; done
rm -f "$stub/ls-fails"
sleep 3.5
kill -0 "$wrapper" 2>/dev/null || { echo "FAIL  children hc couldn't list at the start read as new: $(cat "$stub/quiet.out")"; failed=1; }
kill "$wrapper" 2>/dev/null
wait "$wrapper" 2>/dev/null

reset
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
for _ in $(seq 1 50); do [ -f "$stub/hc.pid" ] && break; sleep 0.1; done
echo 200 >"$stub/fg"
for _ in $(seq 1 50); do kill -0 "$wrapper" 2>/dev/null || break; sleep 0.1; done
kill -0 "$wrapper" 2>/dev/null && { echo "FAIL  the wrapper outlived the HQ that started it"; failed=1; kill "$wrapper"; }
kill -0 "$(cat "$stub/hc.pid")" 2>/dev/null && { echo "FAIL  the wait outlived the HQ that started it"; failed=1; }

reset
echo '""' >"$stub/fg" # hc can't name HQ's process at the start
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
for _ in $(seq 1 50); do [ -f "$stub/hc.pid" ] && break; sleep 0.1; done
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
for _ in $(seq 1 50); do [ -f "$stub/hc.pid" ] && break; sleep 0.1; done
kill "$wrapper"
wait "$wrapper" 2>/dev/null
sleep 0.5
kill -0 "$(cat "$stub/hc.pid")" 2>/dev/null && { echo "FAIL  stopping the wrapper left its wait running"; failed=1; }

reset
bash "$hq/hq-wait.sh" >/dev/null &
wrapper=$!
for _ in $(seq 1 50); do [ -f "$stub/hc.pid" ] && break; sleep 0.1; done
kill -9 "$wrapper"
wait "$wrapper" 2>/dev/null
sleep 2.5
kill -0 "$(cat "$stub/hc.pid")" 2>/dev/null && { echo "FAIL  killing the wrapper outright left its wait running"; failed=1; }

[ "$failed" = 0 ] && echo "hq-wait.sh: all passed"
exit "$failed"
