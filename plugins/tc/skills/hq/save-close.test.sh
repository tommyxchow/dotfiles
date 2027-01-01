#!/usr/bin/env bash
# Tests for save-close.sh, hq's end-of-turn hook: what it saves, and for whom.
# Run: bash plugins/tc/skills/hq/save-close.test.sh
# A fake hc answers `hc get` from a file, so each case sets whether the
# terminal has an hc name (a worker hq started) or only a tc.agent label.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

stub="$tmp/stub"
mkdir -p "$stub/bin" "$tmp/home/.local/state/hq"
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
[ "$1" = get ] && cat "$STUB/me.json"
EOF
chmod +x "$stub/bin/hc"
export STUB="$stub" PATH="$stub/bin:$PATH" HOME="$tmp/home" HC_TERMINAL_ID=t2
[ "$(command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
closes="$HOME/.local/state/hq/closes"

# started <name>: a worker hq started, which carries an hc name.
started() { jq -n --arg n "$1" '{address: "t2", name: $n, labels: {}}' >"$stub/me.json"; }
# picked_up <label>: a session hq picked up, with only a tc.agent label.
picked_up() { jq -n --arg l "$1" '{address: "t2", name: null, labels: {"tc.agent": $l}}' >"$stub/me.json"; }

# stop <message>: runs the hook on that Stop payload and leaves its stdout in $out.
stop() {
  out=$(jq -n --arg m "$1" '{hook_event_name: "Stop", last_assistant_message: $m}' | bash "$here/save-close.sh" 2>"$tmp/err")
  code=$?
}

pass() { echo "ok   - $1"; }
fail() {
  echo "FAIL - $1"
  failed=1
}
# expect <case> <file> <expected file text, or "none">: the hook exited 0 and
# printed nothing, since any output from a Stop hook reaches the worker.
expect() {
  local what="$1" file="$closes/$2.md" text="$3"
  if [ "$code" != 0 ]; then
    fail "$what: exit $code ($(cat "$tmp/err"))"
  elif [ -n "$out" ]; then
    fail "$what: wanted no output, got '$out'"
  elif [ "$text" = none ]; then
    [ -e "$file" ] && fail "$what: wanted no close saved, found $(cat "$file")" || pass "$what"
  elif [ ! -f "$file" ]; then
    fail "$what: missing $2.md ($(cat "$tmp/err"))"
    for pending in "$closes/$2"-pending-*.md; do
      [ -f "$pending" ] && echo "pending ${pending##*/}: '$(cat "$pending")'"
    done
  elif [ "$(cat "$file" 2>/dev/null)" != "$text" ]; then
    fail "$what: saved close is '$(cat "$file" 2>/dev/null)', wanted '$text'"
  else
    pass "$what"
  fi
}
reset() { rm -rf "$closes"; }

close_plain=$'Built the settings page.\n\nChecks: local check ran, pass ran.'
no_checks=$'Here is the research summary.\n\nThree sources agree on the limit.'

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

reset; started nav-flicker; stop "$close_plain"
expect "a started worker's last message is saved whole" nav-flicker "$close_plain"
[ -d "$closes/seen" ] && pass "seen/ is there for hq to move the close into" || fail "no closes/seen/ beside the saved close"
second=$'Built the other page too.\n\nChecks: local check ran.'
stop "$second"
expect "a second full one goes below the first" nav-flicker "$close_plain"$'\n\n## After that\n\n'"$second"
reset; stop "$no_checks"
expect "a message with no Checks: line is saved" nav-flicker "$no_checks"
stop ""
expect "an empty message leaves the saved close alone" nav-flicker "$no_checks"
reset; picked_up talk; stop "$close_plain"
expect "a picked-up session is saved under its label" talk "$close_plain"

# A session started only to try something is named test-<what it tries>, and
# on 2026-12-16 one wrote test-oc-build.md into hq's closes.
reset; started test-oc-build; stop "$close_plain"
expect "a test-… session saves no close" test-oc-build none
reset; picked_up test-quit; stop "$close_plain"
expect "a test-… label saves no close either" test-quit none
# On 2026-12-20 one in a private test window, named like a worker, wrote nav-flicker.md there.
reset; started nav-flicker; HC_SESSION=try-1-2 stop "$close_plain"
expect "a session in a private test window saves no close" nav-flicker none
reset; started hq; stop "$close_plain"
expect "hq's own message is never saved" hq none
reset; started research; HC_TERMINAL_ID= stop "$close_plain"
expect "outside the desktop app nothing happens" research none

# Windows jq ends each line with CRLF, which must not reach the file's name.
real_jq=$(command -v jq)
mkdir -p "$stub/crlf"
cat >"$stub/crlf/jq" <<EOF
#!/bin/bash
"$real_jq" "\$@" | awk '{ printf "%s\r\n", \$0 }'
EOF
chmod +x "$stub/crlf/jq"
reset; started research
PATH="$stub/crlf:$PATH" stop "$close_plain"
expect "with CRLF jq the close is saved under a clean name" research "$close_plain"

# A turn an API error or an interrupt ends runs StopFailure or Interrupt
# instead of Stop. These payloads are the shapes Claude Code 2.1.346 sent in a
# live run, trimmed to the fields the hook reads.
# ended <payload JSON>: runs the hook on that payload, like stop does.
ended() {
  out=$(printf '%s' "$1" | bash "$here/save-close.sh" 2>"$tmp/err")
  code=$?
}
rate_limit='{"hook_event_name": "StopFailure", "error": "rate_limit", "error_details": "429 Too Many Requests", "last_assistant_message": "API Error: Rate limit reached"}'
no_model='{"hook_event_name": "StopFailure", "error": "model_not_found", "last_assistant_message": "There'"'"'s an issue with the selected model (claude-nonexistent-9). It may not exist or you may not have access to it."}'
esc='{"hook_event_name": "Interrupt", "source": "user", "reason": "stop", "via": "terminal"}'

reset; started together
stop "One." & one=$!
ended "$esc" & notice=$!
stop "Two."
wait "$one"
wait "$notice"
for words in One Two; do
  grep -q "^$words\\.$" "$closes/together.md" || fail "an interrupt keeps $words"
done

reset; started nav-flicker; ended "$rate_limit"
expect "a usage limit saves a notice with the error type and text" nav-flicker \
  'Turn stopped on rate_limit, with no close: API Error: Rate limit reached (429 Too Many Requests)'
reset; started nav-flicker; ended "$no_model"
expect "an error with no details saves the text alone" nav-flicker \
  "Turn stopped on model_not_found, with no close: There's an issue with the selected model (claude-nonexistent-9). It may not exist or you may not have access to it."
reset; started nav-flicker; ended '{"hook_event_name": "StopFailure", "error": "quota-exceeded!", "last_assistant_message": "API Error: 500\nInternal error"}'
expect "an error type outside the known shape reads unknown, on one line" nav-flicker \
  'Turn stopped on unknown, with no close: API Error: 500 Internal error'
reset; started nav-flicker; ended "$esc"
expect "an Esc saves a notice that says it isn't a crash" nav-flicker \
  "Turn interrupted (user, stop), with no close. An Esc or another stop request ends a turn this way, so it isn't a crash."
reset; started nav-flicker; ended '{"hook_event_name": "Interrupt", "source": "system", "reason": "permission_denied", "via": "terminal"}'
expect "a permission denial's notice says the worker may be blocked" nav-flicker \
  "Turn interrupted (system, permission_denied), with no close. A permission denial, a hook, or a service stopped it, so it may be blocked: read its screen."
reset; started nav-flicker; ended '{"hook_event_name": "StopFailure", "error": "server_error", "error_details": "529 [overloaded]*", "last_assistant_message": "API Error: 529 [overloaded]* from the API"}'
expect "details already in the error text, glob characters and all, aren't repeated" nav-flicker \
  'Turn stopped on server_error, with no close: API Error: 529 [overloaded]* from the API'
# finished-workers.sh keeps a worker whose close is a notice by matching its
# first line, so every notice shape must match that script's pattern.
pattern=$(sed -n "s/^stop_notice='\(.*\)'\$/\1/p" "$here/finished-workers.sh")
unmatched=""
for payload in "$rate_limit" "$esc" '{"hook_event_name": "Interrupt", "source": "system", "reason": "other"}' '{"hook_event_name": "StopFailure"}'; do
  reset; started nav-flicker; ended "$payload"
  head -n 1 "$closes/nav-flicker.md" | grep -qE "$pattern" || unmatched="$unmatched $(head -n 1 "$closes/nav-flicker.md")"
done
if [ -n "$pattern" ] && [ -z "$unmatched" ]; then
  pass "every notice shape matches finished-workers.sh's notice pattern"
else
  fail "notices finished-workers.sh wouldn't recognize (pattern '$pattern'):$unmatched"
fi
reset; started nav-flicker; ended '{"hook_event_name": "Interrupt", "source": "user", "reason": "rewind", "via": "terminal"}'
expect "a rewind saves nothing, since the next turn starts at once" nav-flicker none
reset; picked_up nav-flicker; ended "$rate_limit"
expect "a picked-up session's notice is saved under its label" nav-flicker \
  'Turn stopped on rate_limit, with no close: API Error: Rate limit reached (429 Too Many Requests)'
reset; jq -n '{address: "t2", name: null, labels: {}}' >"$stub/me.json"; ended "$rate_limit"
if [ "$code" = 0 ] && [ ! -e "$closes" ]; then
  pass "a terminal with no name saves no notice"
else
  fail "no name: exit $code, closes holds '$(ls "$closes" 2>&1)'"
fi
reset; started hq; ended "$rate_limit"
expect "hq's own stop saves no notice" hq none
H=$(mktemp -d) || exit 1
started nav-flicker
printf '%s' "$rate_limit" | HOME="$H" bash "$here/save-close.sh" 2>"$tmp/err"
if [ $? = 0 ] && [ ! -e "$H/.local" ]; then
  pass "with no hq state folder, a stop writes nothing"
else
  fail "no state folder: wrote $(find "$H" -type f 2>&1)"
fi
rm -rf "$H"

# An unread close stays below the notice, so the notice never costs hq a
# real close, and a second stop replaces the first notice rather than piling
# up. A real close afterwards replaces the notice as usual.
reset; started nav-flicker; stop "$close_plain"; ended "$rate_limit"
expect "an unread close is kept below the notice" nav-flicker \
  "$(printf 'Turn stopped on rate_limit, with no close: API Error: Rate limit reached (429 Too Many Requests)\n\nThe close before it, still unread:\n%s' "$close_plain")"
ended "$esc"
expect "a second stop replaces the notice and keeps the unread close" nav-flicker \
  "$(printf "Turn interrupted (user, stop), with no close. An Esc or another stop request ends a turn this way, so it isn't a crash.\n\nThe close before it, still unread:\n%s" "$close_plain")"
reset; started nav-flicker; ended "$rate_limit"; stop "$close_plain"
expect "a real close after a stop replaces the notice" nav-flicker "$close_plain"

# HQ was told "CI passed" on 2026-12-21 where the worker's whole close, with its
# questions, had been. An unread full close stays, and what comes after goes below.
full=$'It works.\n\n## After that\n\nPick a color?\n\n**Checks:** all ran.'
reset; started nav-flicker; stop "$full"; stop "CI is still running."; stop "CI passed."
ask="Which color, red or blue?"
reset; stop "$ask"; stop "CI passed."
expect "and below a question with no Checks: line" nav-flicker "$ask"$'\n\n## After that\n\nCI passed.'
reset; stop "$ask"; ended "$rate_limit"; stop "Carried on."
expect "and below one a stop came after" nav-flicker "$ask"$'\n\n## After that\n\nCarried on.'
reset; stop "$full"; stop "CI is still running."; stop "CI passed."
noted="$full"$'\n\n## After that\n\nCI is still running.\n\n## After that\n\nCI passed.'
expect "notes after an unread full close go below it" nav-flicker "$noted"
if [ "$(cat "$closes"/reports/nav-flicker-*.md 2>/dev/null)" = "$full" ]; then
  pass "the full close alone is kept for the report"
else
  fail "the full close wasn't kept: $(ls "$closes/reports" 2>&1)"
fi
ended "$rate_limit"; stop "Carried on, and CI passed."
expect "so does one after a stop in between" nav-flicker "$noted"$'\n\n## After that\n\nCarried on, and CI passed.'
rm -rf "$closes/reports"; stop "Done."
expect "and one with no copy kept for the report, as another session of the name has none" nav-flicker "$noted"$'\n\n## After that\n\nCarried on, and CI passed.\n\n## After that\n\nDone.'
mv "$closes/nav-flicker.md" "$closes/seen/"; stop "CI passed again."
expect "a note after a close hq has read stands alone" nav-flicker "CI passed again."

# A worker that ends a turn to wait on its own background work, like a review, says
# so in a message that isn't its close.
# waits <n>: it has that many background jobs at work.
waits() { jq -n --argjson n "$1" '{address: "t2", name: "nav-flicker", labels: {}, records: ([range($n) | {key: "b\(.)", value: {state: "working"}}] + [{key: "old", value: {state: "done"}}] | from_entries)}' >"$stub/me.json"; }
top="Turn waits on background work, with no close. It said:"
reset; rm -rf "$HOME/.local/state/hq/closes-archive"; waits 1; stop "The review still runs."
expect "a note while background work runs is marked as one" nav-flicker "$top"$'\n\nThe review still runs.'
stop "So does CI."
expect "a second one goes below it, under the same mark" nav-flicker "$top"$'\n\nThe review still runs.\n\n## After that\n\nSo does CI.'
stop "$close_plain"
expect "and the full close takes their place, whatever still runs" nav-flicker "$close_plain"
[ "$(cat "$HOME/.local/state/hq/closes-archive"/nav-flicker-*_earlier.md 2>/dev/null)" = "$top"$'\n\nThe review still runs.\n\n## After that\n\nSo does CI.' ] && pass "with a copy of them in the archive" || fail "the replaced notes weren't kept"
reset; waits 2; stop "The review still runs."; waits 0; stop "$no_checks"
expect "a message with no Checks: line after it leaves both, with no mark" nav-flicker $'The review still runs.\n\n## After that\n\n'"$no_checks"
# A quick change is shown while its CI still runs, so that message is news at once.
for version in "First version is live: the cards are closer." "**Next version is live**, with your gap."; do
  reset; waits 1; stop "$version"
  expect "a version to look at is never held back for background work" nav-flicker "$version"
  [ "$(cat "$closes/reports/nav-flicker-t2.md" 2>/dev/null)" = "$version" ] && pass "and is kept beside a later note" || fail "no copy of the version was kept"
done
reset; waits 1; stop "The review still runs."; ended "$rate_limit"; stop "$close_plain"
expect "a stop in between doesn't bring the note back" nav-flicker "$close_plain"
reset; waits 1; stop "$close_plain"; stop "CI still runs."
expect "a note never marks a full close above it" nav-flicker "$close_plain"$'\n\n## After that\n\nCI still runs.'
reset; waits 1; stop "The review still runs."
head -n 1 "$closes/nav-flicker.md" | grep -qE "$pattern" && pass "finished-workers.sh knows the mark" || fail "finished-workers.sh doesn't know the mark"

# HQ moves a close it has read into seen/, where the next one takes its place.
reset; rm -rf "$HOME/.local/state/hq/closes-archive"; waits 0; stop "$close_plain"; mv "$closes/nav-flicker.md" "$closes/seen/"; touch -t 202612010900 "$closes/seen/nav-flicker.md"; stop "$second"; stop "CI passed."
[ -n "$(find "$HOME/.local/state/hq/closes-archive" -name '*_earlier.md' ! -newer "$closes/seen/nav-flicker.md")" ] && pass "a kept close keeps its time" || fail "a kept close got today's time"
if [ "$(cat "$HOME/.local/state/hq/closes-archive"/nav-flicker-*_earlier.md 2>/dev/null)" = "$close_plain" ] && [ "$(cat "$closes/seen/nav-flicker.md")" = "$close_plain" ]; then
  pass "a close that was read is kept once when the worker closes again"
else
  fail "the read close wasn't kept once: $(ls "$HOME/.local/state/hq/closes-archive" 2>&1)"
fi

rm -rf "$HOME/.local/state/hq/closes-archive" "$closes/nav-flicker.md"; ended "$rate_limit"
[ "$(cat "$HOME/.local/state/hq/closes-archive"/nav-flicker-*_earlier.md 2>/dev/null)" = "$close_plain" ] && pass "and when a stop comes after it" || fail "a stop after a read close lost it"

# A close jq can't read, like one cut inside an emoji, can't be saved, and Claude Code shows a hook that fails.
reset; started nav-flicker
printf '%s' '{"hook_event_name": "Stop", "last_assistant_message": "Done \ud83d' | bash "$here/save-close.sh" >/dev/null 2>&1
code=$?
if [ "$code" = 1 ]; then pass "a close that can't be read fails out loud"; else fail "a close that can't be read: exit $code"; fi

[ "$failed" = 0 ] && echo "all save-close cases passed"
exit "$failed"
