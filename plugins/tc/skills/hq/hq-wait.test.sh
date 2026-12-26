#!/usr/bin/env bash
# Tests for hq-wait.sh. Run: bash plugins/tc/skills/hq/hq-wait.test.sh
# It runs its four parts at once, each in a folder of its own, since nearly all
# of it is waiting. With a part's name, like `answers`, it runs only that one.
# The wrapper runs beside a fake hc that waits for $STUB/news to appear,
# prints it, and exits with $STUB/code. Every wait for
# something to happen has a deadline of its own, well past what an idle
# machine needs, so the suite holds up while other suites run. That nothing
# happens is told by the looks the wrapper took meanwhile, never by the seconds.
here="$(cd "$(dirname "$0")" && pwd)"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
# A watcher that a case kills leaves its own files in Temp, so they go with the rest.
mkdir "$tmp/temp" && export TMPDIR="$tmp/temp" || exit 1
failed=0
export INBOX_CHECK_AGAIN=1 # No second look, which only waits for Docs to share what is new.
parts="answers away one-run between"
if [ $# = 0 ]; then
  # Stopped as hung (run-tests.sh), it still says what each part had, and which check it passed last.
  trap 'for part in $parts; do cat "$tmp/$part"; echo "$part: the last check was \"$(cat "$tmp/$part.last" 2>/dev/null)\""; done; exit 1' TERM
  for part in $parts; do
    LAST="$tmp/$part.last" bash "$0" "$part" >"$tmp/$part" 2>&1 || echo "$part" >>"$tmp/failed" &
  done
  wait
  for part in $parts; do cat "$tmp/$part"; done
  [ ! -e "$tmp/failed" ]
  exit
fi
case " $parts " in *" $1 "*) ;; *) echo "hq-wait.test.sh: no part named $1, only $parts" >&2; exit 64 ;; esac

# As deep in its repo as it really is, since it looks at that repo's main.
hq="$tmp/repo/plugins/tc/skills/hq"
stub="$tmp/stub"
mkdir -p "$hq" "$stub/bin"
cp "$here/hq-wait.sh" "$here/untouched.sh" "$hq/"
# What puts a worker beside HQ only notes it was asked, and says one is open while $STUB/side is there.
echo 'import fs from "node:fs"; const at = process.env.STUB; fs.appendFileSync(`${at}/side-asked`, `${process.argv[2]}\n`);
if (fs.existsSync(`${at}/side`)) { console.log("Open at the right of HQ: busy (t7w)"); }' >"$hq/side.mjs"
# The sessions I started myself: what $STUB/own says, once, and else that one runs while $STUB/own-runs is there.
echo 'import fs from "node:fs"; const at = process.env.STUB; fs.appendFileSync(`${at}/own-asked`, `${process.argv[2]}\n`);
if (fs.existsSync(`${at}/own`)) { console.log(fs.readFileSync(`${at}/own`, "utf8").trim()); fs.rmSync(`${at}/own`); }
else process.exitCode = fs.existsSync(`${at}/own-fails`) ? 2 : fs.existsSync(`${at}/own-runs`) ? 3 : 1;' >"$hq/own-sessions.mjs"
# What nobody has in hand is what $STUB/loose says, and each look for it is noted.
loose_stub='[ "$1" != loose ] || { echo look >>"$STUB/loose-looks"; [ ! -f "$STUB/loose-hangs" ] || exec "$REAL_SLEEP" 60; [ ! -f "$STUB/loose" ] || cat "$STUB/loose" >>"$2"; exit 0; }'
real_check() { printf '%s\nexec bash "%s/inbox-check.sh"\n' "$loose_stub" "$here" >"$hq/inbox-check.sh"; }
real_check
# hc get answers with HQ's foreground pid from $STUB/fg, 100 by default, and
# hc ls with $STUB/ls, or one working child when there is none, or fails when
# $STUB/ls-fails exists. $STUB/on-ls runs first, for what happens just then.
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
if [ "$1" = ls ]; then
  [ -f "$STUB/ls-fails" ] && exit 1
  [ -f "$STUB/on-ls" ] && . "$STUB/on-ls"
  cat "$STUB/ls" 2>/dev/null || echo '{"terminals":[{"address":"t7w","name":"busy","parent":"t4r","state":"live","status":"working","turn":0}]}'
  exit 0
fi
if [ "$1" = get ]; then
  echo look >>"$STUB/checks"
  echo "{\"foreground\": {\"pid\": $(cat "$STUB/fg" 2>/dev/null || echo 100)}}"
  exit 0
fi
echo "$$" >"$STUB/hc.pid"
echo "$*" >"$STUB/hc.args"
echo "$*" >>"$STUB/starts"
timeout=180
while [ $# -gt 0 ]; do [ "$1" = --timeout ] && timeout=$2; shift; done
# Asked for two seconds, it's to say what news it still holds, which this one knows at once.
[ "$timeout" != 2 ] || timeout=0
# A newer hc: nothing working and nothing unseen returns at once, empty.
if [ -f "$STUB/idle" ]; then
  echo '{"children":[],"ended":true,"reason":"children","terminal":"t4r","turn":0}'
  exit 0
fi
# News that's there is told however late this got to look, as the real one does. A file still empty is about to be written.
while :; do
  if [ -s "$STUB/news" ] && news=$(<"$STUB/news") && [ -n "$news" ]; then
    printf '%s\n' "$news"
    # Real hc hands each piece of news out once.
    [ -f "$STUB/news-once" ] && rm -f "$STUB/news" "$STUB/news-once"
    exit "$(cat "$STUB/code" 2>/dev/null || echo 0)"
  fi
  [ "$SECONDS" -lt "$timeout" ] || break
  "$REAL_SLEEP" 0.1
done
echo '{"children":[{"status":"done","terminal":"t7g","turn":1}],"ended":false,"reason":"timeout","terminal":"t4r","turn":0}'
EOF
# The wrapper's pauses, each a tenth of a second unless it's five, with the shell that asked for it noted.
# $STUB/on-pause runs first, for what happens during one.
cat >"$stub/bin/sleep" <<'EOF'
#!/bin/bash
echo "$PPID $1" >>"$STUB/pauses"
[ -f "$STUB/on-pause" ] && . "$STUB/on-pause"
[ "$1" = 5 ] || set -- 0.1
exec "$REAL_SLEEP" "$1"
EOF
# The shell a step starts in. While $STUB/slow-step is there it gets going only once the checker has fired.
cat >"$stub/bin/sh" <<'EOF'
#!/bin/bash
if [ -f "$STUB/slow-step" ] && [ "$1" = -c ]; then
  rm -f "$STUB/slow-step"
  for _ in $(seq 300); do [ ! -e "$4" ] || break; "$REAL_SLEEP" 0.1; done
  [ -e "$4" ] && : >"$STUB/step-was-slow"
fi
exec "$REAL_SH" "$@"
EOF
# How long the computer has gone untouched, on either system: $STUB/untouched
# seconds, or none when that file is missing. Each look is counted.
cat >"$stub/bin/powershell.exe" <<'EOF'
#!/bin/bash
echo look >>"$STUB/looks"
cat "$STUB/untouched" 2>/dev/null
EOF
cat >"$stub/bin/ioreg" <<'EOF'
#!/bin/bash
echo look >>"$STUB/looks"
[ -f "$STUB/untouched" ] && echo "    | | |   \"HIDIdleTime\" = $(cat "$STUB/untouched")000000000"
EOF
printf '#!/bin/bash\necho look >>"$STUB/slow-looks"\ncat "$STUB/slow" 2>/dev/null\n' >"$stub/bin/slow-steps"
# The cloud's sessions: what $STUB/cloud says, once, and else that one runs while $STUB/cloud-runs is there.
cat >"$stub/bin/cloud-sessions" <<'EOF'
#!/bin/bash
echo "$*" >>"$STUB/cloud-asked"
if [ -s "$STUB/cloud" ]; then cat "$STUB/cloud"; rm -f "$STUB/cloud"; exit 0; fi
[ -f "$STUB/cloud-fails" ] && exit 2
[ -f "$STUB/cloud-runs" ] && exit 3
exit 1
EOF
chmod +x "$stub/bin/cloud-sessions"
# When the computer sleeps by itself: after $STUB/sleep, 0 for never. It has a
# battery while $STUB/battery is there.
cat >"$stub/bin/powercfg.exe" <<'EOF'
#!/bin/bash
echo "    Minimum Possible Setting: 0x00000000"
echo "    Current AC Power Setting Index: 0x0000$(cat "$STUB/sleep" 2>/dev/null || echo 1c20)"
echo "    Current DC Power Setting Index: 0x00000258"
EOF
printf '#!/bin/bash\n[ -f "$STUB/battery" ]\n' >"$stub/bin/reg.exe"
cat >"$stub/bin/pmset" <<'EOF'
#!/bin/bash
[ -f "$STUB/battery" ] && echo " sleep                10" && exit
echo " sleep                $(cat "$STUB/sleep" 2>/dev/null || echo 1 "(sleep prevented by powerd, caffeinate)")"
EOF
chmod +x "$stub/bin/sh" "$stub/bin/slow-steps" "$stub/bin/sleep" "$stub/bin/hc" "$stub/bin/powershell.exe" "$stub/bin/ioreg" "$stub/bin/powercfg.exe" "$stub/bin/reg.exe" "$stub/bin/pmset"
real_path="$PATH" REAL_SLEEP=$(command -v sleep) REAL_SH=$(command -v sh)
export REAL_SLEEP REAL_SH
# hq-wait.sh knows how to ask only Windows and a Mac, where Herdr runs. On Linux it's tested as on a Mac.
[ "$(uname -s)" != Linux ] || { printf '#!/bin/bash\necho Darwin\n' >"$stub/bin/uname"; chmod +x "$stub/bin/uname"; }
export STUB="$stub" PATH="$stub/bin:$PATH" HQ_WATCH_EVERY=1 HQ_IDLE_GRACE=1 HQ_IDLE_CONFIRM=1 HC_TERMINAL_ID=t4r HOME="$tmp/home"
[ "$(command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
handoff="$HOME/.local/state/hq/wait-children"
log="$HOME/.local/state/activity"
autopilot="$HOME/.local/state/hq/autopilot"
mkdir -p "${handoff%/*}" "$log" "$HOME/.config/herdr-app"

reset() {
  rm -f "$stub"/news "$stub"/code "$stub"/hc.pid "$stub"/hc.args "$stub"/starts "$stub"/fg "$stub"/ls "$stub"/ls-fails "$stub"/on-ls "$stub"/next "$stub"/count "$stub"/idle "$stub"/news-once "$stub"/untouched "$stub"/looks "$stub"/checks "$stub"/pauses "$stub"/on-pause "$stub"/slow-step "$stub"/step-was-slow "$stub"/side "$stub"/side-asked "$stub"/cloud "$stub"/cloud-runs "$stub"/cloud-fails "$stub"/cloud-asked "$stub"/own "$stub"/own-runs "$stub"/own-fails "$stub"/own-asked "$HOME/.local/state/hq"/cloud* "$HOME/.local/state/hq"/own* "$HOME/.local/state/hq/side" "$autopilot" "$HOME/.local/state/hq/session-id" "$handoff" "$HOME/.local/state/hq/ended" "$HOME/.local/state/hq/answers-told" "$log"/*.jsonl "$HOME/.config/herdr-app/shared.json"
  unset HQ_WAIT_INNER HQ_WAIT_TOTAL HQ_AWAY_AFTER CLAUDE_CODE_SESSION_ID
  export HQ_IDLE_GRACE=1 HQ_IDLE_CONFIRM=1
}
# within <seconds> <command...>: true once the command succeeds, false when
# the seconds run out first.
within() {
  local end=$((SECONDS + $1))
  shift
  until "$@"; do
    [ "$SECONDS" -lt "$end" ] || return 1
    "$REAL_SLEEP" 0.1
  done
}
# end_on_purpose <address> [<seconds ago>]: what finished-workers.sh, or HQ
# by hand, writes just before it ends a terminal.
end_on_purpose() { printf '%s %s\n' "$1" "$(($(date +%s) - ${2:-0}))" >>"$HOME/.local/state/hq/ended"; }
alive() { kill -0 "$1" 2>/dev/null; }
gone() { ! kill -0 "$1" 2>/dev/null; }
started() { [ -f "$stub/hc.pid" ]; }
starts() { cat "$stub/starts" 2>/dev/null | wc -l | tr -d ' '; }
started_at_least() { [ "$(starts)" -ge "$1" ]; }
check() { # <what the case shows> <expected exit> <expected output pattern> <exit> <output>
  [ -z "$LAST" ] || printf '%s' "$1" >"$LAST"
  [ "$4" = "$2" ] || { echo "FAIL  $1: exited $4, wanted $2"; failed=1; }
  printf '%s\n' "$5" | grep -qE "$3" || { echo "FAIL  $1: wanted output matching $3, got: $5"; failed=1; }
}

# HQ's children as hc ls lists them: <address> <name> <turn> <status>, with
# HQ itself and another HQ's worker beside them.
children() {
  printf '{"terminals":[{"address":"t4r","state":"live","status":"%s","turn":168}' "${HQ_STATUS:-done}"
  printf ',{"address":"t9x","name":"other","parent":"t2a","state":"live","status":"done","turn":%s}' "${OTHER_TURN:-1}"
  while [ $# -gt 0 ]; do
    printf ',{"address":"%s","name":"%s","parent":"t4r","state":"live","status":"%s","turn":%s}' "$1" "$2" "$4" "$3"
    shift 4
  done
  echo ']}'
}

# paused <pid>: that shell of the wrapper's has paused.
paused() { grep -q "^$1 " "$stub/pauses" 2>/dev/null; }
# still_waits <what the case shows>: the wrapper goes on waiting while it looks at
# everything twice over from here on. A look starts by asking hc for HQ's process,
# so the third one from now ends the second.
checks() { cat "$stub/checks" 2>/dev/null | wc -l | tr -d ' '; }
looked_or_gone() { [ "$(checks)" -ge "$1" ] || gone "$wrapper"; }
still_waits() {
  within 60 looked_or_gone "$(($(checks) + 3))" || { echo "FAIL  $1: it stopped looking"; failed=1; }
  alive "$wrapper" || { echo "FAIL  $1: $(cat "$stub/quiet.out")"; failed=1; }
}
# quiet_for <what the case shows> [<command...>]: starts the wrapper, runs the
# command once it waits, and sees that it goes on waiting after that.
quiet_for() {
  local shows=$1
  shift
  rm -f "$stub/hc.pid"
  bash "$hq/hq-wait.sh" >"$stub/quiet.out" &
  wrapper=$!
  within 30 started
  "$@"
  still_waits "$shows"
  kill "$wrapper" 2>/dev/null
  wait "$wrapper" 2>/dev/null
}

# asks <address>: that worker has a question open in Docs.
asks() { jq -nc --arg to "$1" '{"tc.docs.questions": [{path: "/d/a.md", needs: true, to: {address: $to}}]}' >"$HOME/.config/herdr-app/shared.json"; }
if [ "$1" = answers ]; then
# answer <to> <answer's other fields as JSON> [typed]: a line as activity.mjs
# writes it, given now, to the millisecond, since two can come within a second.
answer() {
  jq -nc --arg to "$1" --argjson more "$2" --arg typed "${3:-}" \
    'now as $now | "\($now | floor | todate | rtrimstr("Z")).\("00\([$now * 1000 % 1000 | floor, 1] | max)"[-3:])Z" as $at | {id: "x", kind: "decided", title: "Said", answers: [$more + {to: $to} + (if $typed == "" then {} else {typed: $typed} end)], at: $at}' >>"$log/$(date +%Y-%m-%d).jsonl"
}

# My answer to a worker reaches HQ in my words, though the worker still works.
reset
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; answer t7g '{"id":"12","pick":"b","title":"Which one?","note":"the\nsecond","doc":"/d/a.md"}') &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer to a child ends the wait" 0 "^reason: answered$" "$code" "$out"
check "with whose it is" 0 "^t7g stuck-watch$" "$code" "$out"
check "with the number, the pick and the question" 0 "^  12b: Which one\?$" "$code" "$out"
check "with the note, line for line" 0 "^      second$" "$code" "$out"
check "with its doc" 0 "^    in /d/a.md$" "$code" "$out"
quiet_for "an answer HQ was told of came back again"
answer t7g '{"id":"13","title":"And this?","note":"why","back":true}'
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer given between two runs comes back at the next" 0 "^  13 sent back with a note, no pick: And this" "$code" "$out"

answer t7g '{"id":"14","pick":"a","title":"Merge it?","marked":true}' t7g
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer the worker marked itself says so" 0 "^  14a \(the worker marked this itself, .*\): Merge it" "$code" "$out"
answer t7g '{"id":"15","pick":"a","title":"Merge it?"}' t7g
out=$(bash "$hq/hq-wait.sh"); code=$?
check "one I typed to the worker doesn't" 0 "^  15a: Merge it" "$code" "$out"

reset
children t7g stuck-watch 1 working >"$stub/ls"
not_for_hq() { answer t9 '{"id":"1","pick":"a"}'; answer t7g '{"id":"2","pick":"a"}' t4r; echo 'not json' >>"$log/$(date +%Y-%m-%d).jsonl"; }
quiet_for "an answer to someone else's agent, or one typed to HQ, ended the wait" not_for_hq

# A worker that asked and stopped has nothing running, and my answer is still
# to come.
reset
children t7g stuck-watch 1 done >"$stub/ls"
asks t7g
export HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=2
# Its fourth wait of a second starts past the two in all.
quiet_for "a wait on a worker's open question ended as idle or timed out" within 30 started_at_least 4
unset HQ_WAIT_INNER HQ_WAIT_TOTAL
asks t9
out=$(bash "$hq/hq-wait.sh"); code=$?
check "someone else's open question doesn't hold the wait" 0 "^reason: idle$" "$code" "$out"

# A worker whose turn ends as my answer comes in is news of its own.
reset
children t7g stuck-watch 7 working >"$stub/ls"
children t7g stuck-watch 8 done >"$stub/next"
echo 'ls "$HOME/.local/state/activity"/*.jsonl >/dev/null 2>&1 && [ -f "$STUB/next" ] && mv "$STUB/next" "$STUB/ls"' >"$stub/on-ls"
# It comes during a pause, after which the wrapper looks for one first. At any other time it can list the children before
# it finds the answer, and then it rightly tells both at once.
export -f answer
echo '[ ! -f "$STUB/hc.pid" ] || [ ! -f "$STUB/next" ] || log="$HOME/.local/state/activity" answer t7g "{\"id\":\"12\",\"pick\":\"b\",\"title\":\"Which one?\"}"' >"$stub/on-pause"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "the answer ends the wait" 0 "^reason: answered$" "$code" "$out"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and the turn that ended beside it is told next" 0 "^t7g stuck-watch: turn 7 to 8, done$" "$code" "$out"

# Docs drops its question as it writes my answer, here just after a look at the
# log: the count-th time the children are listed once an hc wait has started. A
# worker with a $STUB/next goes on to it the first of those times.
answer_at_ls() {
  cat >"$stub/on-ls" <<'EOF'
[ -f "$STUB/hc.pid" ] || return 0
[ -f "$STUB/next" ] && mv "$STUB/next" "$STUB/ls"
if [ -f "$STUB/count" ]; then
  count=$(cat "$STUB/count")
  if [ "$count" -gt 1 ]; then echo $((count - 1)) >"$STUB/count"; else
    rm -f "$STUB/count" "$HOME/.config/herdr-app/shared.json"
    printf '{"id":"x","kind":"decided","title":"Said","answers":[{"id":"12","pick":"b","title":"Which one?","to":"t7g"}],"at":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%S.999Z)" >>"$HOME/.local/state/activity/$(date +%Y-%m-%d).jsonl"
  fi
fi
EOF
  echo "$1" >"$stub/count"
}
reset
children t7g stuck-watch 1 done >"$stub/ls"
asks t7g
answer_at_ls 1
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer that comes in as the last question closes is told, not idle" 0 "^reason: answered$" "$code" "$out"
reset
children t7g stuck-watch 1 done >"$stub/ls"
answer_at_ls 1
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and so is one at the very end of a start with nothing working" 0 "^reason: answered$" "$code" "$out"
# The check that finds it quiet lists the children twice, and the end once more.
reset
children t7g stuck-watch 1 working >"$stub/ls"
children t7g stuck-watch 1 done >"$stub/next"
answer_at_ls 3
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and one at the very end of a wait whose last worker went quiet" 0 "^reason: answered$" "$code" "$out"
reset
children t7g stuck-watch 1 working >"$stub/ls"
answer_at_ls 1
(within 30 started; echo '{"children":[{"terminal":"t7g","turn":1}],"reason":"children"}' >"$stub/news") &
out=$(HQ_WATCH_EVERY=60 bash "$hq/hq-wait.sh"); code=$?
check "and one that lands as a worker's news ends the wait" 0 "^reason: answered$" "$code" "$out"
check "beside that news" 0 '"terminal":"t7g"' "$code" "$out"
fi
if [ "$1" = away ]; then
# typed <seconds ago>: HQ's transcript, with something I typed to it then and a
# worker's message and a tool's output since.
typed() {
  local at now
  now=$(date +%s)
  at=$(jq -nr --argjson t "$((now - $1))" '$t | todate | sub("Z$"; ".123Z")')
  echo 1234 >"$HOME/.local/state/hq/session-id"
  mkdir -p "$HOME/.claude/projects/C--repo"
  {
    jq -nc --arg at "$at" '{type: "user", origin: {kind: "human"}, message: {content: "hi"}, timestamp: $at}'
    jq -nc '{type: "user", origin: {kind: "peer"}, message: {content: "done, {\"kind\":\"human\"}"}, timestamp: (now | todate)}'
  } >"$HOME/.claude/projects/C--repo/1234.jsonl"
}
# A worker that works all along and says nothing.
reset
export HQ_AWAY_AFTER=1200
echo 1300 >"$stub/untouched"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "nobody at the computer for 20 minutes ends the wait" 0 "^reason: away$" "$code" "$out"
[ "$(tail -n 1 "$autopilot")" = "by itself" ] || { echo "FAIL  it should say that nobody asked for it"; failed=1; }
[ $(($(date +%s) - $(head -n 1 "$autopilot"))) -lt 60 ] || { echo "FAIL  autopilot should be on from now"; failed=1; }
quiet_for "autopilot already on was told again"
typed 1300
printf '%s\nby itself\n' $(($(date +%s) - 1200)) >"$autopilot"
quiet_for "one that came on by itself after I typed was told again"
echo $(($(date +%s) - 1400)) >"$autopilot"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "one I typed after is over, so leaving again is told" 0 "^reason: away$" "$code" "$out"

reset
export HQ_AWAY_AFTER=1200
echo 1300 >"$stub/untouched"
typed 100
quiet_for "typing to HQ from my phone counted as being away"
# A new HQ, with the one before it still recorded.
echo 0000 >"$HOME/.local/state/hq/session-id"
export CLAUDE_CODE_SESSION_ID=1234
quiet_for "typing to a new HQ from my phone counted as being away"
unset CLAUDE_CODE_SESSION_ID
echo 100 >"$stub/untouched"
rm -f "$HOME/.local/state/hq/session-id" "$stub/looks"
looked() { [ -s "$stub/looks" ]; }
quiet_for "someone at the computer counted as away" within 30 looked
[ "$(wc -l <"$stub/looks" | tr -d ' ')" = 1 ] || { echo "FAIL  it should look once until I could be gone, looked: $(wc -l <"$stub/looks")"; failed=1; }
rm -f "$stub/untouched"
quiet_for "a computer that can't say counted as away"
reset
export HQ_AWAY_AFTER=4
echo 2 >"$stub/untouched"
(within 30 test -s "$stub/looks"; echo 5 >"$stub/untouched") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "it looks again when I could be gone" 0 "^reason: away$" "$code" "$out"
unset HQ_AWAY_AFTER

reset
rm -f "$HOME/.local/state/hq/slow-looked" "$stub/slow-looks"
echo "The installer: 2 min now" >"$stub/slow"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a step that got slower ends the wait" 0 "^The installer: 2 min now$" "$code" "$out"
grep -qx "reason: slow" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
quiet_for "a slow step was told twice"
[ "$(wc -l <"$stub/slow-looks" | tr -d ' ')" = 1 ] || { echo "FAIL  it should look once an hour"; failed=1; }

# What nobody has in hand ends the wait once, and it's looked for once an hour, beside it.
reset
rm -f "$HOME/.local/state/hq/loose-looked" "$stub/loose-looks"
echo "Request 7 has nobody" >"$stub/loose"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "something nobody has in hand ends the wait" 0 "^Request 7 has nobody$" "$code" "$out"
grep -qx "reason: loose" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
quiet_for "a loose end was told twice"
[ "$(wc -l <"$stub/loose-looks" | tr -d ' ')" = 1 ] || { echo "FAIL  it should look for loose ends once an hour"; failed=1; }
rm -f "$HOME/.local/state/hq/loose-looked" "$stub/loose"
touch "$stub/loose-hangs"
echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a look for loose ends that hangs doesn't hold up the news" 0 '"terminal":"t3"' "$code" "$out"
[ $(($(date +%s) - start)) -lt 50 ] || { echo "FAIL  the wait ended only with the look"; failed=1; }
rm -f "$stub/loose-hangs"

# Code that went live with no review yet ends the wait, three hours after the last review or the last time it was told.
reset
reviewed="$HOME/.local/state/hq/landed-reviewed"
repo() { git -C "$tmp/repo" -c user.name=me -c user.email=me@example.com "$@"; }
land() { # <file>: lands a commit with it, as a push from here leaves origin/main
  echo "$RANDOM" >>"$tmp/repo/$1"
  repo add "$1" && repo commit -qm "$1" && repo update-ref refs/remotes/origin/main HEAD
}
long_ago() { touch -t 202001010000 "$reviewed" "$reviewed-told"; }
main_now() { repo rev-parse HEAD; }
repo init -q
land panel.js
land plugins/tc/skills/hq/landed-review.txt
first=$(main_now)
quiet_for "what was live before these reviews began was told"
land panel.js
out=$(bash "$hq/hq-wait.sh"); code=$?
check "with no review noted, all since they began is told" 0 "^1 commit with code .*: $first\.\.$(main_now)$" "$code" "$out"
first=$(main_now)
echo "$first" >"$reviewed"
long_ago
land notes.md
quiet_for "a change of words alone was told"
land panel.js
touch "$reviewed"
quiet_for "what landed was told within three hours of a review"
long_ago
out=$(bash "$hq/hq-wait.sh"); code=$?
check "code nobody reviewed ends the wait, with its range" 0 "^1 commit with code .*: $first\.\.$(main_now)$" "$code" "$out"
grep -qx "reason: landed" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
[ "$(cat "$reviewed")" = "$first" ] || { echo "FAIL  only a review that reported moves the last reviewed commit"; failed=1; }
quiet_for "what landed was told twice"
# Three hours on with no report, and with nothing at work, so no wait is left to say it later.
long_ago
children t7g busy 1 done >"$stub/ls"
touch "$stub/idle"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a review that never reported is asked for again, as a wait ends idle too" 0 "^reason: landed$" "$code" "$out"
rm -f "$stub/ls" "$stub/idle"
# What a failed echo leaves, a word git knows, and a commit that isn't here.
repo checkout -q --detach
for bad in "" HEAD 1234567890; do
  echo "$bad" >"$reviewed"
  long_ago
  out=$(bash "$hq/hq-wait.sh"); code=$?
  check "\"$bad\" as the last reviewed commit is told, never taken for none landed" 0 "^No commit .*$reviewed" "$code" "$out"
done
rm -rf "$tmp/repo/.git" "$reviewed" "$reviewed-told"

# A session in the cloud that waits on me, which no child's news says.
reset
echo "lists: waits on the person" >"$stub/cloud"
export CLAUDE_CODE_SESSION_ID=nobody
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a cloud session that waits on me ends the wait" 0 "^lists: waits on the person$" "$code" "$out"
grep -qx "reason: cloud" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
grep -qx "wait --looks" "$stub/cloud-asked" || { echo "FAIL  Claude Code can look, so it's asked for looks"; failed=1; }
quiet_for "a cloud session was told twice"
# With no child at work, one in the cloud still keeps the wait, and the last one's end lets it go.
reset
children t7g busy 1 done >"$stub/ls"
touch "$stub/idle" "$stub/cloud-runs"
quiet_for "a wait with only the cloud at work ended"
grep -qx "wait" "$stub/cloud-asked" || { echo "FAIL  only Claude Code has the tool that looks"; failed=1; }
grep -qE '^3 [0-9]+ 0$' "$HOME/.local/state/hq/cloud-looked" || { echo "FAIL  what it heard and when is kept"; failed=1; }
# One look that failed says nothing, so what was known stays.
touch "$stub/cloud-fails"
echo "3 1" >"$HOME/.local/state/hq/cloud-looked"
quiet_for "a wait whose look at the cloud failed ended"
rm -f "$stub/cloud-fails" "$stub/cloud-asked"
# The checker and the loop never ask at once, or both would hear the same news.
mkdir "$HOME/.local/state/hq/cloud-asking"
echo "3 1" >"$HOME/.local/state/hq/cloud-looked"
quiet_for "a wait ended while its other half asked"
[ ! -f "$stub/cloud-asked" ] || { echo "FAIL  the cloud was asked twice at once"; failed=1; }
rmdir "$HOME/.local/state/hq/cloud-asking"
rm -f "$stub/cloud-runs" "$HOME/.local/state/hq/cloud-looked"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "with none there it's idle" 0 "^reason: idle$" "$code" "$out"

# One I started myself is nobody's child, so only this says it finished. While it works, it keeps the wait as the cloud does.
reset
echo '"nav" in ~/Developer/shop: finished' >"$stub/own"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a session of my own that finished ends the wait" 0 '^"nav" in ~/Developer/shop: finished$' "$code" "$out"
grep -qx "reason: own" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
grep -qvx "wait" "$stub/own-asked" && { echo "FAIL  the wait asks for news alone, got: $(cat "$stub/own-asked")"; failed=1; }
quiet_for "a session of my own was told twice"
reset
children t7g busy 1 done >"$stub/ls"
touch "$stub/idle" "$stub/own-runs"
quiet_for "a wait with only a session of my own at work ended"
# A look that failed doesn't say there's none, whatever the last one said, but one that always fails doesn't hold the wait for good.
rm -f "$stub/own-runs"
touch "$stub/own-fails"
echo "1 1 0" >"$HOME/.local/state/hq/own-looked"
quiet_for "a look at my own that failed was taken for none"
echo "3 1 9" >"$HOME/.local/state/hq/own-looked"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "after ten failed looks it's idle" 0 "^reason: idle$" "$code" "$out"
rm -f "$stub/own-fails" "$HOME/.local/state/hq/own-looked"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "with none of mine at work it's idle" 0 "^reason: idle$" "$code" "$out"

# A panel of ours that couldn't draw. The same one is told once a day, and another at once.
panel_error() { # <what it says> <day>
  printf '{"key":"tc-docs | %s","first":"2026-12-01T01:00:00.000Z","last":"%sT01:00:00.000Z","count":3,"panel":"tc-docs","drawing":"needs","says":"%s","trace":["card (mods/tc-docs/home-needs.js:251)"]}\n' "$1" "$2" "$1"
}
reset
rm -f "$HOME/.local/state/hq/errors-told"
panel_error "stopped at the limit" 2026-12-23 >"$HOME/.local/state/herdr-errors.jsonl"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a panel that couldn't draw ends the wait" 0 "^tc-docs: stopped at the limit, drawing needs, 3 in all, last 2026-12-23T01:00:00.000Z. At card \(mods/tc-docs/home-needs.js:251\)$" "$code" "$out"
grep -qx "reason: error" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
# With no pause: one logged in the second the last was told is told too.
{ panel_error "stopped at the limit" 2026-12-23; panel_error "no title" 2026-12-23; } >"$HOME/.local/state/herdr-errors.jsonl"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "another one ends the next" 0 "^tc-docs: no title" "$code" "$out"
grep -q "stopped at the limit" <<<"$out" && { echo "FAIL  the first was told again: $out"; failed=1; }
{ panel_error "stopped at the limit" 2026-12-23; panel_error "no title" 2026-12-23; } >"$HOME/.local/state/herdr-errors.jsonl"
quiet_for "an error told today was told again"
panel_error "no title" 2026-12-24 >"$HOME/.local/state/herdr-errors.jsonl"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and one that's back another day is told again" 0 "^tc-docs: no title" "$code" "$out"
rm -f "$HOME/.local/state/herdr-errors.jsonl"

# last_said <minutes ago> <what>: how the transcript of the worker `busy` ends, with nothing after it.
last_said() {
  mkdir -p "$HOME/.claude/sessions" "$HOME/.claude/projects/C--w/77"
  echo '{"sessionId":"77","name":"busy"}' >"$HOME/.claude/sessions/10.json"
  {
    jq -nc --arg text "$2" '{type: "assistant", message: {stop_reason: "end_turn", content: [{type: "text", text: $text}]}}'
    echo '{"type":"system","subtype":"turn_duration"}'
  } >>"$HOME/.claude/projects/C--w/77.jsonl"
  aged "$1" "$HOME/.claude/projects/C--w/77.jsonl"
}
aged() { node -e 'const at = Date.now() / 1000 - process.argv[1] * 60; require("node:fs").utimesSync(process.argv[2], at, at)' "$1" "$2"; }
# Two real ones, whose sessions read as working all along (2026-12-24 at 5:37pm and 12-25 at 7:07am).
reset
last_said 46 'The timing is waiting in line for a private window: `main` and this branch take turns, twice each.'
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a worker whose job never came back ends the wait" 0 "^t7w busy: " "$code" "$out"
grep -qx "reason: quiet" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
quiet_for "the same silence was told twice"
last_said 117 'The tests are running. If both come back clean, I push and install right away.'
out=$(bash "$hq/hq-wait.sh"); code=$?
check "its next silence is told too" 0 "^t7w busy: " "$code" "$out"
last_said 40 'The tests are running.'
quiet_for "40 minutes was told as a silence"
last_said 50 'The final review is running.'
echo '{}' >"$HOME/.claude/projects/C--w/77/agent.jsonl"
quiet_for "a worker whose own helper is at work was told as silent"
aged 50 "$HOME/.claude/projects/C--w/77/agent.jsonl"
asks t7w
quiet_for "a worker that waits for my answer was told as silent"
rm -f "$HOME/.config/herdr-app/shared.json"
last_said 50 "$(printf 'It is live.\n\n`Checks:` all ran.')"
quiet_for "a worker that finished, with a server still running, was told as silent"
last_said 50 'CI passed on that push.'
quiet_for "a worker that added a line under its close was told as silent"
echo '{"type":"user","origin":{"kind":"peer"},"message":{"content":"One more thing."}}' >>"$HOME/.claude/projects/C--w/77.jsonl"
last_said 50 'The tests are running.'
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a silence in what it was given after its close is told" 0 "^t7w busy: " "$code" "$out"
rm -rf "$HOME/.claude/sessions" "$HOME/.claude/projects/C--w"

# The real command, on the machine this runs on.
real=$(PATH="$real_path" bash "$here/untouched.sh")
case "$(PATH="$real_path" uname -s)" in
  MINGW* | MSYS* | CYGWIN* | Darwin)
    case "$real" in "" | *[!0-9]*) echo "FAIL  this computer should say how long it has gone untouched, said: $real"; failed=1 ;; esac ;;
esac
fi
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
touch "$HOME/.local/state/hq/stay-awake"
wants '{"hq":"t4r","after":null,"busy":{"t7g":0},"sleeps":false}' "HQ keeping the computer awake is told at the next look"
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
rm -f "$stub/starts"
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
started=$(starts)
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

# A turn that ends between what a run saw and its list for the next is still to tell.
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
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and one right after it at the next run" 0 "^t7g stuck-watch: turn 2 to 3, done$" "$code" "$out"

# The same for one hc's own news told of, when another wait takes the news of the second.
reset
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; children t7g stuck-watch 3 done >"$stub/ls"; touch "$stub/news-once"; echo '{"children":[{"ended":true,"status":"done","terminal":"t7g","turn":2}],"ended":true,"reason":"children"}' >"$stub/news") &
out=$(HQ_WATCH_EVERY=60 bash "$hq/hq-wait.sh"); code=$?
check "a turn hc told of is told" 0 '"turn":2' "$code" "$out"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and one that ended right after it at the next run" 0 "^t7g stuck-watch: turn 2 to 3, done$" "$code" "$out"

reset
children t7g stuck-watch 1 working t7n dotfiles-edits 1 done >"$stub/ls"
HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=1 bash "$hq/hq-wait.sh" >/dev/null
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

reset
children t7g stuck-watch 1 working >"$stub/ls"
printf 't9z 555 %s\nt7g stuck-watch 0 working\n' "$(date +%s)" >"$handoff"
quiet_for "another HQ's list read as moves"
printf 't4r 100 %s\nt7g stuck-watch 0 working\n' "$(($(date +%s) - 9000))" >"$handoff"
quiet_for "a list older than two hours read as moves"
printf 't4r 999 %s\nt7g stuck-watch 0 working\n' "$(date +%s)" >"$handoff"
quiet_for "a list from an earlier HQ process in this terminal read as moves"
rm -f "$handoff"
children t7g stuck-watch 5 working t8a sidebar-tidy 2 done >"$stub/ls"
quiet_for "the first run of an HQ read its workers as moves"

# It says what the Inbox can't offer while it goes on waiting.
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
# This one ends only after the wait has noted for the next run what it told HQ, the last it does before it prints.
reset
cat >"$hq/inbox-check.sh" <<'EOF'
[ "$1" != loose ] || exit 0
for _ in {1..300}; do [ -e "$HOME/.local/state/hq/answers-told" ] && echo "found late" && break; "$REAL_SLEEP" 0.1; done
EOF
echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a slow look at the Inbox doesn't hold up the wait, and is still told" 0 "^found late$" "$code" "$out"
check "beside the news" 0 '"terminal":"t3"' "$code" "$out"
real_check

# What a cut left of an answer is finished before the Inbox is looked at.
reset
mkdir -p "$HOME/.local/state/hq/events"
echo 'console.log(process.argv[2] === "finish" ? "the rest is done" : "asked wrongly");' >"$hq/record.mjs"
printf '%s\n' '[ "$1" = loose ] || echo "then the check"' >"$hq/inbox-check.sh"
echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer that was cut off is finished, and then the Inbox is checked" 0 "^the rest is done then the check " "$code" "$(printf '%s' "$out" | tr '\n' ' ')"
rm -rf "$HOME/.local/state/hq/events" "$hq/record.mjs"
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
check "a launch that died before reporting doesn't hold the wait, and a server gone since is no news" 0 "^reason: idle$" "$code" "$out"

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
