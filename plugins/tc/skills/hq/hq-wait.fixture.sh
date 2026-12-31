# Shared by the hq-wait suites. Each part gets its own home and runs
# alongside the others. Pass a part's name to either suite to run it alone.
# The wrapper runs beside a fake hc that waits for $STUB/news to appear,
# prints it, and exits with $STUB/code. Every wait for
# something to happen has a deadline of its own, well past what an idle
# machine needs, so the suite holds up while other suites run. That nothing
# happens is told by the looks the wrapper took meanwhile, never by the seconds.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
# A watcher that a case kills leaves its own files in Temp, so they go with the rest.
mkdir "$tmp/temp" && export TMPDIR="$tmp/temp" || exit 1
failed=0
export INBOX_CHECK_AGAIN=1 # No second look, which only waits for Docs to share what is new.
if [ $# = 0 ]; then
  # Stopped as hung (run-tests.sh), it still says what each part had, and which check it passed last.
  trap 'for part in $parts; do cat "$tmp/$part"; echo "$part: the last check was \"$(cat "$tmp/$part.last" 2>/dev/null)\""; done; exit 1' TERM
  # At most eight at once, each the next in its own row, since one part is up to ten processes and 36 days filled a computer (2026-12-30).
  for row in $(seq 0 $((${TRY_ROWS:-8} - 1))); do
    at=0
    for part in $parts; do
      [ $((at % ${TRY_ROWS:-8})) != "$row" ] || LAST="$tmp/$part.last" bash "$0" "$part" >"$tmp/$part" 2>&1 || echo "$part" >>"$tmp/failed"
      at=$((at + 1))
    done &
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
# What holds the computer awake only notes it was started.
echo 'echo "$*" >>"$STUB/holds"' >"$hq/hold-awake.sh"
# The sessions I started myself: what $STUB/own says, once, and else that one runs while $STUB/own-runs is there.
echo 'import fs from "node:fs"; const at = process.env.STUB; fs.appendFileSync(`${at}/own-asked`, `${process.argv[2]}\n`);
if (fs.existsSync(`${at}/own`)) { console.log(fs.readFileSync(`${at}/own`, "utf8").trim()); fs.rmSync(`${at}/own`); }
else process.exitCode = fs.existsSync(`${at}/own-fails`) ? 2 : fs.existsSync(`${at}/own-runs`) ? 3 : 1;' >"$hq/own-sessions.mjs"
# What nobody has in hand is what $STUB/loose says, and each look for it is noted.
loose_stub='[ "$1" != loose ] || { echo look >>"$STUB/loose-looks"; [ ! -f "$STUB/loose-hangs" ] || exec "$REAL_SLEEP" 60; [ ! -f "$STUB/loose" ] || cat "$STUB/loose" >>"$2"; exit 0; }'
# As with a window open, whatever this computer's is.
herdr-app() { :; }
export -f herdr-app
real_check() { printf '%s\nexec bash "%s/inbox-check.sh"\n' "$loose_stub" "$here" >"$hq/inbox-check.sh"; }
# Only the board case needs the real Inbox. The others have no board.
printf '%s\nexit 0\n' "$loose_stub" >"$hq/inbox-check.sh"
# hc get answers with HQ's foreground pid from $STUB/fg, 100 by default, and
# hc ls with $STUB/ls, or one working child when there is none, or fails when
# $STUB/ls-fails exists, or as many times as $STUB/ls-fail says. $STUB/on-ls runs first, for what happens just then.
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
if [ "$1" = ls ]; then
  [ -f "$STUB/ls-fails" ] && exit 1
  if [ -f "$STUB/ls-fail" ]; then
    read -r left <"$STUB/ls-fail"
    if [ "$left" -gt 1 ]; then echo $((left - 1)) >"$STUB/ls-fail"; else rm -f "$STUB/ls-fail"; fi
    exit 1
  fi
  [ -f "$STUB/on-ls" ] && . "$STUB/on-ls"
  if [ -f "$STUB/ls" ]; then
    listed=$(<"$STUB/ls")
    [ ! -f "$STUB/keep-last" ] || printf '%s\n' "$listed" >"$STUB/last-ls"
    printf '%s\n' "$listed"
  else echo '{"terminals":[{"address":"t7w","name":"busy","parent":"t4r","state":"live","status":"working","turn":0}]}'; fi
  exit 0
fi
if [ "$1" = get ]; then
  echo look >>"$STUB/checks"
  pid=100
  [ ! -f "$STUB/fg" ] || read -r pid <"$STUB/fg"
  echo "{\"foreground\": {\"pid\": $pid}}"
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
[ "$1" = 5 ] || set -- "${TRY_PAUSE:-0.1}"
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
# What's new on Today since HQ's words is what $STUB/today says.
printf '#!/bin/bash\n[ "$*" = "today --behind" ] && [ -s "$STUB/today" ] && cat "$STUB/today"\n' >"$stub/bin/activity"
chmod +x "$stub/bin/activity"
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
real_path="$PATH" REAL_SLEEP=$(command -v sleep) REAL_SH=$(command -v sh) REAL_CAT=$(command -v cat)
export REAL_SLEEP REAL_SH REAL_CAT
# hq-wait.sh knows how to ask only Windows and a Mac, where Herdr runs. On Linux it's tested as on a Mac.
[ "$(uname -s)" != Linux ] || { printf '#!/bin/bash\necho Darwin\n' >"$stub/bin/uname"; chmod +x "$stub/bin/uname"; }
export STUB="$stub" PATH="$stub/bin:$PATH" HQ_WATCH_EVERY=1 HQ_IDLE_GRACE=1 HQ_IDLE_CONFIRM=1 HC_TERMINAL_ID=t4r HOME="$tmp/home"
[ "$(command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
handoff="$HOME/.local/state/hq/wait-children"
log="$HOME/.local/state/activity"
autopilot="$HOME/.local/state/hq/autopilot"
mkdir -p "${handoff%/*}" "$log" "$HOME/.config/herdr-app"

# Start unrelated cases with recent, empty reports. Otherwise every look
# asks Git about a nonexistent repo and runs the machine's power queries.
part=$1
state=${handoff%/*}
[ "$part" = landed ] || : >"$state/landed-reviewed-told"
[ "$part" = one-run ] || : >"$state/stay-awake"

reset() {
  rm -f "$stub"/holds "$HOME/.local/state/hq/awake" "$stub"/news "$stub"/code "$stub"/hc.pid "$stub"/hc.args "$stub"/starts "$stub"/fg "$stub"/ls "$stub"/ls-fails "$stub"/ls-fail "$stub"/end-at "$stub/bin/cat" "$stub"/on-ls "$stub"/next "$stub"/count "$stub"/idle "$stub"/news-once "$stub"/untouched "$stub"/looks "$stub"/checks "$stub"/pauses "$stub"/on-pause "$stub"/slow-step "$stub"/step-was-slow "$stub"/side "$stub"/side-asked "$stub"/cloud "$stub"/cloud-runs "$stub"/cloud-fails "$stub"/cloud-asked "$stub"/own "$stub"/own-runs "$stub"/own-fails "$stub"/own-asked "$HOME/.local/state/hq"/cloud* "$HOME/.local/state/hq"/own* "$HOME/.local/state/hq/side" "$autopilot" "$HOME/.local/state/hq/session-id" "$handoff" "$HOME/.local/state/hq/ended" "$HOME/.local/state/hq/answers-told" "$log"/*.jsonl "$HOME/.config/herdr-app/shared.json"
  unset HQ_WAIT_INNER HQ_WAIT_TOTAL HQ_AWAY_AFTER CLAUDE_CODE_SESSION_ID
  export HQ_IDLE_GRACE=1 HQ_IDLE_CONFIRM=1
  if [ "$part" != sessions ]; then
    now=$(date +%s)
    echo "1 $now 0" >"$state/own-looked"
    echo "1 $now 0" >"$state/cloud-looked"
  fi
}
# within <seconds> <command...>: true once the command succeeds, false when
# the seconds run out first, which are four times as many on GitHub's slow computers.
within_times=$([ -n "$CI" ] && echo 4 || echo 1)
within() {
  local end=$((SECONDS + $1 * within_times))
  shift
  until "$@"; do
    [ "$SECONDS" -lt "$end" ] || return 1
    "$REAL_SLEEP" 0.1
  done
}
# end_on_purpose <address> [<seconds ago>]: what finished-workers.sh, or HQ
# by hand, writes just before it ends a terminal.
end_on_purpose() { printf '%s %s\n' "$1" "$(($(date +%s) - ${2:-0}))" >>"$HOME/.local/state/hq/ended"; }
# end_at <signal> <words>: the next wait gets that signal as it's about to print something with those words in it.
end_at() {
  printf '%s %s\n' "$1" "$2" >"$stub/end-at"
  cat >"$stub/bin/cat" <<'EOT'
#!/bin/bash
if [ -f "$STUB/end-at" ] && [ -f "$1" ]; then
  # Whole, since a space at the end counts: any colon at all would fit the log of answers, which the checker reads.
  IFS= read -r line <"$STUB/end-at"
  signal=${line%% *} words=${line#* }
  case "$(<"$1")" in *"$words"*) rm -f "$STUB/end-at"; kill -"$signal" "$PPID"; exit ;; esac
fi
exec "$REAL_CAT" "$@"
EOT
  chmod +x "$stub/bin/cat"
}
alive() { kill -0 "$1" 2>/dev/null; }
gone() { ! kill -0 "$1" 2>/dev/null; }
started() { [ -f "$stub/hc.pid" ]; }
# Poll in this shell. A cat | wc | tr pipeline per poll costs more than
# the pause between polls on Git Bash.
count_lines() {
  local line
  count=0
  [ -f "$1" ] || return 0
  while IFS= read -r line; do count=$((count + 1)); done <"$1"
}
started_at_least() { count_lines "$stub/starts"; [ "$count" -ge "$1" ]; }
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
looked_or_gone() { count_lines "$stub/checks"; [ "$count" -ge "$1" ] || gone "$wrapper"; }
still_waits() {
  count_lines "$stub/checks"
  within 60 looked_or_gone "$((count + 3))" || { echo "FAIL  $1: it stopped looking"; failed=1; }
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
