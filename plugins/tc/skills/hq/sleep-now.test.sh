#!/usr/bin/env bash
# Tests for sleep-now.sh, with fakes in place of what would put this computer to sleep.
# Run: bash plugins/tc/skills/hq/sleep-now.test.sh
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
state="$tmp/home/.local/state/hq"
hq="$tmp/hq"
mkdir -p "$tmp/bin" "$state" "$hq"
cp "$here/sleep-now.sh" "$here/untouched.sh" "$hq/"
# The sessions started outside Herdr that are at work, one a line in $STUB/outside, and with no such file it can't tell.
echo 'import fs from "node:fs"; try { if (process.argv[2] === "outside") process.stdout.write(fs.readFileSync(`${process.env.STUB}/outside`, "utf8")); }
catch { process.exitCode = 2; }' >"$hq/own-sessions.mjs"

# uname answers from $STUB/system, and the last key or mouse is $STUB/untouched seconds ago.
cat >"$tmp/bin/uname" <<'EOS'
#!/bin/bash
cat "$STUB/system"
EOS
cat >"$tmp/bin/ioreg" <<'EOS'
#!/bin/bash
[ ! -s "$STUB/untouched" ] || echo "  \"HIDIdleTime\" = $(cat "$STUB/untouched")000000000"
EOS
cat >"$tmp/bin/pmset" <<'EOS'
#!/bin/bash
echo "pmset $*" >>"$STUB/slept"
EOS
cat >"$tmp/bin/powershell.exe" <<'EOS'
#!/bin/bash
case "$*" in *SetSuspendState*) echo windows >>"$STUB/slept" ;; *) cat "$STUB/untouched" ;; esac
EOS
cat >"$tmp/bin/hc" <<'EOS'
#!/bin/bash
[ "$*" = "ls --json" ] && cat "$STUB/ls.json"
EOS
# What changes during the minute is in $STUB/meanwhile.
cat >"$tmp/bin/sleep" <<'EOS'
#!/bin/bash
echo "$1" >>"$STUB/waited"
. "$STUB/meanwhile"
EOS
chmod +x "$tmp"/bin/*
[ "$(PATH="$tmp/bin:$PATH"; command -v pmset; command -v powershell.exe)" = "$tmp/bin/pmset
$tmp/bin/powershell.exe" ] || { echo "FAIL  the fakes aren't the ones found, so nothing ran" >&2; exit 1; }

# HQ itself reads as working while this runs under it, and a server has no status.
idle='{"address":"t1","status":"working","turn":4},{"address":"t2","status":"done","turn":2,"parent":"t1"},{"address":"t3","agent":"pnpm","status":null,"turn":0},{"address":"t4","status":"working","turn":1,"state":"finished"}'
# after <what happens during the minute> <what it says> [<what it slept with>]
after() {
  echo "${system:=Darwin}" >"$tmp/system"
  date +%s >"$state/autopilot"
  rm -f "$state/stay-awake" "$tmp/slept" "$tmp/waited"
  echo 900 >"$tmp/untouched"
  : >"$tmp/outside"
  echo "{\"terminals\":[$idle]}" >"$tmp/ls.json"
  echo "$1" >"$tmp/meanwhile"
  local said
  said=$(HOME="$tmp/home" STUB="$tmp" HC_TERMINAL_ID=t1 PATH="$tmp/bin:$PATH" bash "$hq/sleep-now.sh" 2>&1)
  [ "$said" = "$2" ] && [ "$(cat "$tmp/slept" 2>/dev/null)" = "$3" ] && [ "$(cat "$tmp/waited")" = 60 ] ||
    { echo "FAIL  on $system, after: ${1:-nothing}: wanted '$2' and '$3', got '$said' and '$(cat "$tmp/slept" 2>/dev/null)'"; failed=1; }
}
also() { echo "echo '{\"terminals\":[$idle,$1]}' >\"\$STUB/ls.json\""; }
echo "1 work" >"$state/awake"
after 'touch "$HOME/.local/state/hq/stay-awake"' "Stayed awake: stay-awake is there."
[ -e "$state/awake" ] || { echo "FAIL  staying awake should leave the wait's hold"; failed=1; }
after "" "Going to sleep." "pmset sleepnow"
[ ! -e "$state/awake" ] || { echo "FAIL  going to sleep should end the wait's hold"; failed=1; }
after 'rm "$HOME/.local/state/hq/autopilot"' "Stayed awake: autopilot is off."
after 'touch "$HOME/.local/state/hq/stay-awake"' "Stayed awake: stay-awake is there."
after 'echo 599 >"$STUB/untouched"' "Stayed awake: a key or the mouse was used in the last ten minutes, or that can't be read."
after ': >"$STUB/untouched"' "Stayed awake: a key or the mouse was used in the last ten minutes, or that can't be read."
after "$(also '{"address":"t7","name":"nav","status":"working","turn":2}')" "Stayed awake: nav is at work."
after "$(also '{"address":"t7","name":null,"agent":"claude","status":null,"turn":0}')" "Stayed awake: t7 is at work."
after ': >"$STUB/ls.json"' "Stayed awake: hc didn't say what is at work."
outside_too() {
  after 'echo shop >"$STUB/outside"' "Stayed awake: shop is at work."
  after 'printf "shop\nsite\n" >"$STUB/outside"' "Stayed awake: shop, site is at work."
  after 'rm "$STUB/outside"' "Stayed awake: what is at work outside Herdr can't be read."
}
outside_too
system=MINGW64_NT-10.0
after "" "Going to sleep." windows
outside_too
after 'echo 3 >"$STUB/untouched"' "Stayed awake: a key or the mouse was used in the last ten minutes, or that can't be read."

[ "$failed" = 0 ] && echo "All sleep-now tests pass."
exit "$failed"
