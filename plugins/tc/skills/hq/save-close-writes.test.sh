#!/usr/bin/env bash
# Tests for save-close.sh, hq's end-of-turn hook: how it writes, when interrupted, slow, locked or at the same time.
# Run: bash plugins/tc/skills/hq/save-close-writes.test.sh
# save-close.fixture.sh has the fake hc and the helpers.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/save-close.fixture.sh"

reset; started missing
mkdir "$stub/offline"
printf '#!/bin/bash\nexit 1\n' >"$stub/offline/node"
chmod +x "$stub/offline/node"
PATH="$stub/offline:$PATH" stop "No Node."
pending_name='^missing-pending-[0-9]{13}-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.md$'
for saved in "$closes"/missing-pending-*.md; do
  [ "$code" = 0 ] && [[ ${saved##*/} =~ $pending_name ]] && grep -qx 'No Node.' "$saved" ||
    fail "without Node the reply must be visible to HQ"
done

# The publication cases need to reach the rename even on a cold Windows
# runner. The slow and concurrent cases below use the real lock.
mkdir "$stub/cuts"
cat >"$stub/cuts/node" <<'EOF'
#!/bin/bash
[ "$2" = take ] && mkdir "$3" && : >"$3/test" && printf test
EOF
chmod +x "$stub/cuts/node"

# A reader can move the pending copy away while the combined close is
# published. Even another file at exactly the old path must survive.
reset; started replaced
mkdir -p "$closes" "$stub/replace"
echo "Earlier." >"$closes/replaced.md"
cat >"$stub/replace/mv" <<'EOF'
#!/bin/bash
dir="$HOME/.local/state/hq/closes"
command -p mv "$@" || exit 1
for file in "$dir"/replaced-pending-*.md; do
  [ -f "$file" ] || exit 1
  command -p mv "$file" "$dir/seen/" && echo "Other words." >"$file" || exit 1
done
EOF
chmod +x "$stub/replace/mv"
PATH="$stub/replace:$stub/cuts:$PATH" stop "New words."
grep -qx 'New words.' "$closes"/seen/replaced-pending-*.md ||
  fail "the reader never moved the pending reply during publication: $(cat "$tmp/err")"
grep -qx 'New words.' "$closes/replaced.md" && grep -qx 'Other words.' "$closes"/replaced-pending-*.md ||
  fail "publishing a close must not remove a replacement pending file"
if [ "$1" = replaced ]; then exit "$failed"; fi

# Stop this hook only, before each command after the first complete write.
# Look directly at the unread files before anything can retry or recover.
started cut
payload='{"hook_event_name":"Stop","last_assistant_message":"Last words.\n\nChecks: done."}'
cuts=0
left=0
for point in {1..100}; do
  reset
  mkdir -p "$closes"
  echo "Earlier words." >"$closes/cut.md"
  PATH="$stub/cuts:$PATH" CUT=$point bash -c '
    set -T
    step() {
      [ "$BASH_SUBSHELL" = 0 ] || return
      if [ -z "$written" ]; then
        for path in "$HOME"/.local/state/hq/closes/{.cut.*,cut-pending-*.md,cut.md}; do
          [ -f "$path" ] && [ -s "$path" ] || continue
          IFS= read -r line <"$path"
          if [ "$line" = "Last words." ]; then written=1; break; fi
        done
      fi
      if [ -n "$written" ]; then
        count=$((count+1))
        if [ "$count" = "$CUT" ]; then kill -KILL "$$"; fi
      fi
    }
    trap step DEBUG
    source "$0"
  ' "$here/save-close.sh" <<<"$payload" >"$stub/hook-out" 2>"$stub/hook-err"
  code=$?
  grep -qx 'Earlier words.' "$closes"/*.md && grep -qx 'Last words.' "$closes"/*.md &&
    grep -qx 'Checks: done.' "$closes"/*.md || fail "missing visible words at step $point"
  for path in "$closes"/.cut.* "$closes"/reports/.cut.*; do
    [ ! -f "$path" ] || left=$((left+1))
  done
  if [ "$code" = 0 ]; then break; fi
  [ "$code" = 137 ] || { fail "unexpected interruption status $code"; break; }
  cuts=$((cuts+1))
done 2>"$stub/interrupts"
[ "$cuts" -gt 0 ] && [ "$code" = 0 ] && grep -qx 'Last words.' "$closes/cut.md" ||
  fail "the interrupted writes never reached a normal close"
echo "Interrupted the hook at $cuts steps."
[ "$left" = 0 ] || fail "$left hidden files left by interruptions"
if [ "$1" = cuts ]; then exit "$failed"; fi
reset

# This shell holds the lock. On a busy PC each start time takes 4.7 seconds.
# Check the disk at the first lookup as well as after the ten-second Stop hook.
started slow
holder=$$
[ ! -f "/proc/$$/winpid" ] || holder=$(<"/proc/$$/winpid")
marker="$closes/.slow.lock/$holder-1000-01234567-89ab-4cde-8123-456789abcdef"
mkdir -p "$closes/.slow.lock"
touch "$marker"
cat >"$stub/slow.cjs" <<'EOF'
const child = require("node:child_process"), fs = require("node:fs"), path = require("node:path");
const run = child.execFileSync;
child.execFileSync = (command, args, options) => {
  const dir = path.dirname(process.argv[3]);
  const saved = fs.readdirSync(dir).some(name => {
    const file = path.join(dir, name);
    return /^slow-pending-\d{13}-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.md$/.test(name) &&
      fs.lstatSync(file).isFile() && fs.readFileSync(file, "utf8") === "Slow reply.";
  });
  fs.appendFileSync("lookups", `${saved} ${options.timeout}\n`);
  const answer = process.platform === "win32" ? "1000" : new Date(1000).toUTCString();
  return run(process.execPath, ["-e", `setTimeout(() => console.log(${JSON.stringify(answer)}), 4700)`],
    {...options, env: {...options.env, NODE_OPTIONS: ""}});
};
require("node:module").syncBuiltinESMExports();
EOF
(
  cd "$stub" || exit 1
  export NODE_OPTIONS=--require=./slow.cjs
  # macOS ships Perl but not GNU timeout.
  if ! command -v timeout >/dev/null; then timeout() { perl -e 'alarm shift; exec @ARGV' "$@"; }; fi
  timeout 10 bash "$here/save-close.sh" <<<'{"hook_event_name":"Stop","last_assistant_message":"Slow reply."}'
) 2>"$tmp/slow-err"
code=$?
[ "$code" = 0 ] && [ -f "$marker" ] && grep -qx 'Slow reply.' "$closes"/slow-pending-*.md &&
  [ "$(head -1 "$stub/lookups")" = 'true 2000' ] ||
  fail "slow live lock: hook exit $code, reply on disk and timeout at lookup: $(cat "$stub/lookups" 2>/dev/null)"
if [ "$1" = slow ]; then exit "$failed"; fi

# Keep the real owner check and takeover. Control the process start time:
# a slow PowerShell launch can time out before the old lock is even checked.
cat >"$stub/starts.cjs" <<'EOF'
const child = require("node:child_process");
child.execFileSync = () => {
  if (process.env.START_TIMEOUT) throw Object.assign(Error("timeout"), { code: "ETIMEDOUT" });
  return process.platform === "win32" ? "1000" : new Date(1000).toUTCString();
};
require("node:module").syncBuiltinESMExports();
EOF
export NODE_OPTIONS="--require \"$(cygpath -m "$stub/starts.cjs" 2>/dev/null || echo "$stub/starts.cjs")\""
reset; started recovered
mkdir -p "$closes/.recovered.lock"
dead="$closes/.recovered.lock/2147483646-1-01234567-89ab-4cde-8123-456789abcdef"
touch "$dead"
stop "After a crash."
expect "a dead writer cannot block the next report" recovered "After a crash."
[ ! -e "$dead" ] || fail "the dead writer's marker stayed"

reset; started recovered
mkdir -p "$closes/.recovered.lock"
touch "$dead"
START_TIMEOUT=1 stop "After a crash."
[ "$code" = 0 ] && [ -f "$dead" ] && [ ! -e "$closes/recovered.md" ] &&
  grep -Fxq 'After a crash.' "$closes"/recovered-pending-*.md ||
  fail "a timed-out lookup after a crash must leave the reply pending and the lock alone"

reset; started recovered
mkdir -p "$closes/.recovered.lock"
echo "After a crash." >"$closes/recovered.md"
touch "$closes/.recovered.lock/unknown"
SECONDS=0
stop "While busy."
[ "$code" = 0 ] && [ "$SECONDS" -lt 8 ] && grep -Fxq 'While busy.' "$closes"/recovered-pending-*.md &&
  grep -Fxq 'After a crash.' "$closes/recovered.md" && [ -e "$closes/.recovered.lock/unknown" ] ||
  fail "an unknown owner keeps its lock and the reply arrives under a pending name before the hook timeout"
if [ "$1" = locks ]; then exit "$failed"; fi
# Race both writers, then force one to wait through the whole lock budget:
# start it inside the other's rename, which can't finish until it returns.
mkdir "$stub/contended"
cat >"$stub/contended/mv" <<'EOF'
#!/bin/bash
printf '%s\n' '{"hook_event_name":"Stop","last_assistant_message":"Second words."}' |
  PATH="${PATH#*:}" bash "$HOOK" || exit 1
command -p mv "$@"
EOF
chmod +x "$stub/contended/mv"
for race in simultaneous contended; do
  reset; started together
  stop "First words."
  if [ "$race" = simultaneous ]; then
    stop "Second words." & writer=$!
    stop "Third words."
    wait "$writer"
  else
    HOOK="$here/save-close.sh" PATH="$stub/contended:$PATH" stop "Third words."
    grep -qx 'Second words.' "$closes"/together-pending-*.md || fail "the blocked reply stays pending"
  fi
  # A reply can arrive on its own. Read the same files HQ does after the
  # joining period, and check for duplicates as well as missing words.
  node --input-type=module -e '
    import assert from "node:assert/strict";
    import { pathToFileURL } from "node:url";
    const [, here, closes] = process.argv;
    const { readCloses } = await import(pathToFileURL(`${here}/news.mjs`));
    let news = "";
    await readCloses(closes, async text => { news += text; }, Date.now() + 20_000);
    assert.deepEqual(news.split("\n").filter(line => line.endsWith(" words.")).sort(),
      ["First words.", "Second words.", "Third words."]);
  ' "$here" "$closes" || fail "$race closes must each reach HQ once"
done
reset; started together
mkdir -p "$closes/seen"
echo "First words." >"$closes/seen/together.md"
mkdir "$closes/together.md"
stop "Fourth words."
[ "$code" = 0 ] && [ -z "$(ls -A "$closes/together.md")" ] && grep -qx 'Fourth words.' "$closes"/together-pending-*.md || fail "an unreadable close stays untouched and the next one is saved"
rmdir "$closes/together.md"
mkdir "$stub/failed"
printf '#!/bin/bash\nexit 1\n' >"$stub/failed/cp"
chmod +x "$stub/failed/cp"
PATH="$stub/failed:$PATH" stop "Fifth words."
[ "$code" = 0 ] && [ ! -e "$closes/together.md" ] && grep -q 'First words' "$closes/seen/together.md" && grep -qx 'Fifth words.' "$closes"/together-pending-*.md ||
  fail "a failed archive copy leaves the seen close intact"
echo 'Unread.' >"$closes/together.md"
cp "$stub/failed/cp" "$stub/failed/mv"
PATH="$stub/failed:$PATH" stop "Sixth words."
[ "$code" = 0 ] && grep -qx 'Unread.' "$closes/together.md" && grep -qx 'Sixth words.' "$closes"/together-pending-*.md ||
  fail "a busy destination preserves both replies"

[ "$failed" = 0 ] && echo "all save-close writing cases passed"
exit "$failed"
