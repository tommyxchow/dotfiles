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
# hc get answers with HQ's foreground pid from $STUB/fg, 100 by default.
cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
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
export STUB="$stub" PATH="$stub/bin:$PATH" HQ_WATCH_EVERY=1

reset() { rm -f "$stub"/news "$stub"/code "$stub"/flags "$stub"/hc.pid "$stub"/hc.args "$stub"/fg "$stub"/slow "$stub"/watching; }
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
