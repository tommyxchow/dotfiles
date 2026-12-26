#!/usr/bin/env bash
# Tests for try.sh: ending the core and the app, and hc. Run: bash herdr-app/try-ends.test.sh
# try.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/try.fixture.sh" || exit 1

# The same with the socket set right after any of down's looks, before what it does next.
for looks in 1 2 3; do
  try up "$dir" >/dev/null 2>&1
  touch "$tmp/cores/person/t1"
  echo "$looks" > "$tmp/looks-then-socket"
  out="$(try down "$dir" 2>&1)"
  if [ "$(ls "$tmp/cores/person" 2>/dev/null | tr '\n' ' ')" = "t1 t9 " ] && [ ! -e "$tmp/looks-then-socket" ]; then
    pass "down touches nothing on the person's core when a socket is set after look $looks"
  else
    fail "down with a socket set after look $looks: $out, hc got $(cat "$tmp/hc.log"), person has $(ls "$tmp/cores/person" 2>&1 | tr '\n' ' ')"
  fi
  rm -f "$tmp/looks-then-socket" "$tmp/socket-in-config" "$tmp/cores/person/t1"
  mkdir -p "$tmp/cores/person"
  touch "$tmp/cores/person/t9"
  try down "$dir" >/dev/null 2>&1
done
# And right after the look a command sent through hc takes.
try up "$dir" >/dev/null 2>&1
touch "$tmp/cores/person/t1"
echo 1 > "$tmp/looks-then-socket"
try hc "$dir" kill t1 >/dev/null 2>&1
if [ -e "$tmp/cores/person/t1" ] && [ ! -e "$tmp/cores/$(cat "$dir/core")/t1" ]; then
  pass "a kill sent through hc stays on the private core when a socket is set after its look"
else
  fail "hc kill with a socket set after its look: person has $(ls "$tmp/cores/person" | tr '\n' ' ')"
fi
rm -f "$tmp/looks-then-socket" "$tmp/socket-in-config" "$tmp/cores/person/t1"
try down "$dir" >/dev/null 2>&1 || fail "down after that ends its own core"

# A socket set while down is ending terminals: the next kill would go to the person's core.
try up "$dir" >/dev/null 2>&1
try hc "$dir" run >/dev/null 2>&1
touch "$tmp/cores/person/t11" "$tmp/kill-then-socket"
: > "$tmp/hc.log"
if ! out="$(try down "$dir" 2>&1)" && [ "$(ls "$tmp/cores/person" | tr '\n' ' ')" = "t11 t9 " ] && ! grep -q 'stop' "$tmp/hc.log"; then
  pass "down ends no more terminals once the name reaches another core"
else
  fail "down with a socket set halfway: $out, hc got $(cat "$tmp/hc.log"), person has $(ls "$tmp/cores/person" | tr '\n' ' ')"
fi
rm -f "$tmp/kill-then-socket" "$tmp/socket-in-config" "$tmp/cores/person/t11"
try down "$dir" >/dev/null 2>&1 || fail "down after that ends its own core"

# A socket set in the config after up sends down's calls to the person's core,
# so down checks the core is the one up started before it ends anything.
try up "$dir" >/dev/null 2>&1
touch "$tmp/socket-in-config"
: > "$tmp/hc.log"
out="$(try down "$dir" 2>&1)"
code=$?
rm -f "$tmp/socket-in-config"
if [ "$code" -ne 0 ] && [ -e "$tmp/cores/person/t9" ] && [ -d "$tmp/cores/person" ] &&
  ! grep -Eq 'kill|stop' "$tmp/hc.log" && printf '%s' "$out" | grep -q 'not the one up started'; then
  pass "down leaves a core alone that isn't the one up started, and says so"
else
  fail "down with a socket set after up: $out, hc got $(cat "$tmp/hc.log"), person has $(ls "$tmp/cores/person" 2>&1)"
fi
[ -d "$tmp/cores/person" ] || mkdir -p "$tmp/cores/person"
[ -e "$tmp/cores/person/t9" ] || touch "$tmp/cores/person/t9"

# The same for a command sent through hc, and with no id to tell the core by.
: > "$tmp/hc.log"
touch "$tmp/socket-in-config"
moved="$(try hc "$dir" kill t9 2>&1)" && fail "hc into another core exits 1"
rm -f "$tmp/socket-in-config"
mv "$dir/core.id" "$tmp/core.id"
unknown="$(try hc "$dir" kill t1 2>&1)" && fail "hc with no saved id exits 1"
mv "$tmp/core.id" "$dir/core.id"
if ! grep -q 'kill' "$tmp/hc.log" && [ -e "$tmp/cores/person/t9" ] && [ -e "$tmp/cores/$(cat "$dir/core")/t1" ] &&
  printf '%s' "$moved" | grep -q 'not the one up started' && printf '%s' "$unknown" | grep -q 'not the one up started'; then
  pass "hc sends nothing to a core that isn't the one up started"
else
  fail "hc after a socket was set: $moved, $unknown, hc got $(cat "$tmp/hc.log")"
fi

# A core that stops answering can still be running, so down keeps what a retry needs.
session="$(cat "$dir/core")"
mkdir -p "$tmp/state/herdr-core/$session"
for left in 0 1; do
  echo "$left" > "$tmp/answers"
  if out="$(try down "$dir" 2>&1)" || [ ! -d "$tmp/cores/$session" ] || [ ! -s "$dir/core" ] || [ ! -s "$dir/core.id" ] ||
    [ ! -d "$tmp/state/herdr-core/$session" ] || printf '%s' "$out" | grep -q 'space ended'; then
    fail "down after $left looks that got an answer: $out"
  else
    pass "down keeps the core's files when it gets an answer to $left looks and no more"
  fi
done
rm -f "$tmp/answers"
touch "$tmp/no-stop"
if out="$(try down "$dir" 2>&1)" || [ ! -s "$dir/core.id" ] || ! printf '%s' "$out" | grep -q 'still running'; then
  fail "down when the stop fails: $out"
else
  pass "down keeps them when the stop fails too"
fi
rm -f "$tmp/no-stop"
if out="$(try down "$dir" 2>&1)" && [ ! -e "$tmp/cores/$session" ] && [ ! -e "$dir/core" ] && [ ! -e "$dir/core.id" ] &&
  [ ! -e "$tmp/state/herdr-core/$session" ]; then
  pass "down again ends the core and clears them"
else
  fail "down again: $out"
fi
try up "$dir" >/dev/null 2>&1
rm -rf "$tmp/cores/$(cat "$dir/core")"
if out="$(try down "$dir" 2>&1)" && [ ! -e "$dir/core" ]; then
  pass "down clears the files of a core that is gone"
else
  fail "down with its core gone: $out"
fi
opened="$(wc -l < "$tmp/opened")"

: > "$tmp/hc.log"
mkdir "$dir/core"
out="$(try up "$dir" 2>&1)"
if [ $? -ne 0 ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] && ! grep -q 'run' "$tmp/hc.log"; then
  pass "up starts nothing when it can't record the private core"
else
  fail "up with an unwritable core file: $out, hc got $(cat "$tmp/hc.log")"
fi
rmdir "$dir/core"
out="$(TRY_FOLDER="$tmp/missing" try up "$dir" 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'is not a folder' && [ "$(wc -l < "$tmp/opened")" = "$opened" ]; then
  pass "up refuses a TRY_FOLDER that isn't there"
else
  fail "up with a missing TRY_FOLDER: $out"
fi

# The real app keeps running after its last window closes, so down ends it too.
dir2="$tmp/try2"
touch "$tmp/linger"
try up "$dir2" >/dev/null 2>&1
try wait "$dir2" 30 >/dev/null 2>&1
read -r pid _ < "$dir2/app.pid"
out="$(try down "$dir2" 2>&1)"
if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null && printf '%s' "$out" | grep -q 'app stopped' && [ ! -e "$dir2/app.pid" ]; then
  pass "down stops the app process up started"
else
  fail "down leaves the app running (pid ${pid:-none}): $out"
fi

# A window closed by hand leaves the app running, so the next up stops it first.
try up "$dir2" >/dev/null 2>&1
try wait "$dir2" 30 >/dev/null 2>&1
read -r old _ < "$dir2/app.pid"
old_core="$(cat "$dir2/core")"
rm -f "$tmp/open"
out="$(try up "$dir2" 2>&1)"
if [ -n "$old" ] && ! kill -0 "$old" 2>/dev/null && printf '%s' "$out" | grep -q 'app stopped'; then
  pass "up stops an app a window closed by hand left running"
else
  fail "up leaves the earlier app running (pid ${old:-none}): $out"
fi
if [ -n "$old_core" ] && [ ! -e "$tmp/cores/$old_core" ] && [ -d "$tmp/cores/$(cat "$dir2/core")" ]; then
  pass "up ends the private core that window left, and starts a new one"
else
  fail "up after a window closed by hand: cores $(ls "$tmp/cores" | tr '\n' ' '), was ${old_core:-none}"
fi
try down "$dir2" >/dev/null 2>&1
rm -f "$tmp/linger"

# A pid file whose pid now belongs to another process is left alone.
mkdir -p "$dir2" && printf '%s Mon Jan  1 00:00:00 2024\n' "$$" > "$dir2/app.pid"
out="$(try down "$dir2" 2>&1)"
if kill -0 "$$" 2>/dev/null && ! printf '%s' "$out" | grep -q 'app stopped'; then
  pass "down leaves a pid that isn't the app alone"
else
  fail "down with a reused pid: $out"
fi

# The quiet Windows start needs a real .exe, so these use ones that never open a window.
if command -v cygpath >/dev/null 2>&1; then
  dir3="$tmp/try3"
  quiet() { HERDR_APP="$1" TRY_HC="$hc_stub" TRY_SOURCE_HOME="$src" TRY_POLL=0 bash "$here/try.sh" up "$dir3" 2>&1; }
  printf 'not a program\n' > "$tmp/bad.exe" && chmod +x "$tmp/bad.exe"
  out="$(quiet "$tmp/bad.exe")"
  if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'did not start' && [ ! -e "$dir3/app.pid" ] &&
    [ "$(ls "$tmp/cores")" = person ]; then
    pass "up fails when Windows can't run the app, and leaves no private core"
  else
    fail "up with a broken exe: $out"
  fi

  # One that takes a while to quit, as any program does on a busy machine. Given a command, like status, it fails.
  BRIEF="$(cygpath -w "$tmp/brief.exe")" powershell.exe -NoProfile -Command 'Add-Type -OutputType ConsoleApplication -OutputAssembly $env:BRIEF -TypeDefinition "class P { static int Main(string[] given) { if (given.Length > 0) return 1; System.Console.WriteLine(1); System.Threading.Thread.Sleep(1500); return 0; } }"' </dev/null
  out="$(quiet "$tmp/brief.exe")"
  if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'exited right away' && [ ! -e "$dir3/app.pid" ] && [ -s "$dir3/app.log" ]; then
    pass "up fails when the app exits at once, and keeps what it printed"
  else
    fail "up with an app that exits: $out, log: $(cat "$dir3/app.log" 2>&1)"
  fi

  # This shell's own Windows pid, with a start time that isn't its own.
  printf 'win %s 123\n' "$(cat /proc/$$/winpid)" > "$dir3/app.pid"
  out="$(try down "$dir3" 2>&1)"
  if ! printf '%s' "$out" | grep -q 'app stopped'; then
    pass "down leaves a Windows pid that isn't the app alone"
  else
    fail "down with a reused Windows pid: $out"
  fi

  # Windows keeps a dump of a program that crashed, by its pid. One from before this window is another's.
  dumps="$dir3/local/CrashDumps" && mkdir -p "$dumps"
  touch -d '1 hour ago' "$dumps/herdr-app.exe.999999.dmp"
  printf 'win 999999 123\n' > "$dir3/app.pid"
  out="$(LOCALAPPDATA="$(cygpath -w "$dir3/local")" try down "$dir3" 2>&1)"
  printf 'win 999999 123\n' > "$dir3/app.pid" && touch -d '1 minute ago' "$dir3/app.pid"
  touch "$dumps/herdr-app.exe.999999.dmp"
  crashed="$(LOCALAPPDATA="$(cygpath -w "$dir3/local")" try down "$dir3" 2>&1)"
  if ! printf '%s' "$out" | grep -q CRASHED && printf '%s' "$crashed" | grep -q 'THIS WINDOW CRASHED' && [ -s "$dir3/crashed" ]; then
    pass "down says loudly that a window crashed as it closed"
  else
    fail "down with a crashed window: $crashed, and with another's dump: $out"
  fi
fi

exit "$failed"
