#!/usr/bin/env bash
# Tests for try.sh: a private core that doesn't start as it should. Run: bash herdr-app/try-starts.test.sh
# try.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/try.fixture.sh" || exit 1

# Without its private space, the window would open on the person's.
opened="$(wc -l < "$tmp/opened")"
touch "$tmp/hc-broken"
out="$(try up "$dir" 2>&1)"
if [ $? -ne 0 ] && printf '%s' "$out" | grep -q 'no core here' && ! printf '%s' "$out" | grep -q 'core.json' && [ "$(wc -l < "$tmp/opened")" = "$opened" ]; then
  pass "up opens no window when its private space can't start"
else
  fail "up without a private space: $out"
fi
touch "$tmp/half-up"
out="$(try up "$dir" 2>&1)"
if [ $? -ne 0 ] && [ "$(ls "$tmp/cores")" = person ] && [ ! -e "$dir/core" ]; then
  pass "up stops a private core that came up without its terminal"
else
  fail "up with a core and no terminal: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
fi
echo 0 > "$tmp/answers"
out="$(try up "$dir" 2>&1)"
if [ $? -ne 0 ] && [ -s "$dir/core" ] && [ -d "$tmp/cores/$(cat "$dir/core")" ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ]; then
  pass "up keeps the name of a core that may be running when it can't tell"
else
  fail "up with a core that doesn't answer: $out, core $(cat "$dir/core" 2>&1)"
fi
rm -f "$tmp/hc-broken" "$tmp/half-up" "$tmp/answers"
if out="$(try down "$dir" 2>&1)" && [ "$(ls "$tmp/cores")" = person ] && [ ! -e "$dir/core" ]; then
  pass "and down ends that core once it answers"
else
  fail "down after an up that couldn't tell: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
fi
# Two looks with no answer right after the terminal started, then one with.
echo -2 > "$tmp/then-silent"
out="$(try up "$dir" 2>&1)"
code=$?
if [ "$code" -ne 0 ] && [ -e "$tmp/cores/$(cat "$dir/core")/t1" ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] &&
  out="$(try down "$dir" 2>&1)" && [ "$(ls "$tmp/cores")" = person ] && [ ! -e "$dir/core" ]; then
  pass "a core that is slow to answer after its start is kept, and down ends it"
else
  fail "up with a slow core: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
fi

# On a Mac, asking whether a core is there starts it, and that one is the private core.
touch "$tmp/asking-starts"
out="$(try up "$dir" 2>&1)"
code=$?
if [ "$code" -eq 0 ] && [ -e "$tmp/cores/$(cat "$dir/core")/t1" ] && [ -s "$dir/core.id" ] &&
  out="$(try down "$dir" 2>&1)" && [ "$(ls "$tmp/cores")" = person ] && [ ! -e "$dir/core" ]; then
  pass "up opens on the core that its own question started, and down ends it"
else
  fail "up where asking starts a core: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
fi
rm -f "$tmp/asking-starts" "$tmp/open"
opened="$(wc -l < "$tmp/opened")"

# A socket set in herdr-core's config sends every name to the person's core.
: > "$tmp/hc.log"
touch "$tmp/socket-in-config"
out="$(try up "$dir" 2>&1)"
code=$?
try down "$dir" >/dev/null 2>&1
if [ "$code" -ne 0 ] && printf '%s' "$out" | grep -q 'shared one' && [ "$(wc -l < "$tmp/opened")" = "$opened" ] &&
  [ -e "$tmp/cores/person/t9" ] && ! grep -Eq 'run|kill|stop' "$tmp/hc.log"; then
  pass "up refuses a private core that turns out to be the person's, and down leaves theirs alone"
else
  fail "up with a socket in the config: $out, hc got $(cat "$tmp/hc.log")"
fi
# The same when that core doesn't answer the first look: only the terminal up
# started there goes.
: > "$tmp/hc.log"
echo -2 > "$tmp/answers"
out="$(try up "$dir" 2>&1)"
code=$?
try down "$dir" >/dev/null 2>&1
if [ "$code" -ne 0 ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] && [ ! -e "$tmp/answers" ] && grep -q kill "$tmp/hc.log" &&
  [ "$(ls "$tmp/cores/person")" = t9 ] && ! grep -q 'stop' "$tmp/hc.log"; then
  pass "up doesn't take the person's core for a new one when its first look fails"
else
  fail "up after a failed first look: $out, hc got $(cat "$tmp/hc.log"), person has $(ls "$tmp/cores/person" 2>&1)"
fi
# And when it doesn't answer after the start either, so up can't tell whose it is.
: > "$tmp/hc.log"
echo -2 > "$tmp/answers"
echo -2 > "$tmp/then-silent"
try up "$dir" >/dev/null 2>&1
if [ -s "$dir/core" ] && ! out="$(try down "$dir" 2>&1)" && [ -e "$tmp/cores/person/t9" ] && ! grep -Eq 'kill|stop' "$tmp/hc.log"; then
  pass "down leaves a core alone when it holds more than up started"
else
  fail "down on a core up couldn't tell: $out, hc got $(cat "$tmp/hc.log")"
fi
rm -f "$tmp/socket-in-config" "$tmp/cores/person/t1" "$dir/core" "$dir/core.log"

# Addresses repeat across cores, so a t1 on the person's core says nothing about whose
# core it is. up starts its own t1 and gets no answer after it, then a socket set in the
# config sends the name to the person's core, which has just a t1 of theirs, or nothing.
mv "$tmp/cores/person/t9" "$tmp/t9"
for theirs in t1 ""; do
  : > "$tmp/hc.log"
  [ -z "$theirs" ] || touch "$tmp/cores/person/$theirs"
  [ -n "$theirs" ] || touch "$tmp/hc-broken" "$tmp/half-up"
  echo 0 > "$tmp/then-silent"
  [ -n "$theirs" ] || echo 0 > "$tmp/answers"
  try up "$dir" >/dev/null 2>&1
  rm -f "$tmp/answers" "$tmp/then-silent" "$tmp/hc-broken" "$tmp/half-up"
  own="$(cat "$dir/core")"
  touch "$tmp/socket-in-config"
  if ! out="$(try down "$dir" 2>&1)" && ! grep -Eq '[|](kill|rm|server stop)' "$tmp/hc.log" && [ -d "$tmp/cores/person" ] &&
    [ "$(ls "$tmp/cores/person")" = "$theirs" ] && [ -s "$dir/core" ] && [ ! -e "$dir/core.id" ]; then
    pass "down after an up that couldn't tell leaves the person's core alone, holding ${theirs:-nothing}"
  else
    fail "down took the person's core, holding ${theirs:-nothing}, for its own: $out, hc got $(cat "$tmp/hc.log")"
  fi
  mkdir -p "$tmp/cores/person"
  rm -f "$tmp/socket-in-config" "$tmp/cores/person/t1"
  if out="$(try down "$dir" 2>&1)" && [ ! -e "$tmp/cores/$own" ] && [ ! -e "$dir/core" ]; then
    pass "and down ends its own once the name reaches it again"
  else
    fail "down after the socket went: $out, cores $(ls "$tmp/cores" | tr '\n' ' ')"
  fi
done

# The same when the socket is set while up starts its terminal: up's own cleanup must not
# end the t1 of theirs, nor stop their core when it holds nothing else.
for theirs in "t1 t9" t1 ""; do
  : > "$tmp/hc.log"
  for terminal in $theirs; do touch "$tmp/cores/person/$terminal"; done
  touch "$tmp/then-socket"
  opened="$(wc -l < "$tmp/opened")"
  if ! out="$(try up "$dir" 2>&1)" && ! grep -Eq '[|](kill|rm|server stop)' "$tmp/hc.log" && [ -d "$tmp/cores/person" ] &&
    [ "$(ls "$tmp/cores/person" | tr '\n' ' ')" = "${theirs:+$theirs }" ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] && [ -s "$dir/core" ]; then
    pass "up ends nothing on the person's core when a socket sends it there halfway, holding ${theirs:-nothing}"
  else
    fail "up sent to the person's core halfway, holding ${theirs:-nothing}: $out, hc got $(cat "$tmp/hc.log")"
  fi
  mkdir -p "$tmp/cores/person"
  rm -f "$tmp/then-socket" "$tmp/socket-in-config" "$tmp/cores/person/t1" "$tmp/cores/person/t9"
  try down "$dir" >/dev/null 2>&1 || fail "down after that ends its own core"
done

# The person's core empty and not answering the first look: up's terminal is the only one there,
# and that still doesn't make the core up's.
: > "$tmp/hc.log"
touch "$tmp/socket-in-config"
echo -2 > "$tmp/answers"
opened="$(wc -l < "$tmp/opened")"
if ! out="$(try up "$dir" 2>&1)" && ! grep -q 'stop' "$tmp/hc.log" && [ -d "$tmp/cores/person" ] &&
  [ -z "$(ls "$tmp/cores/person")" ] && [ "$(wc -l < "$tmp/opened")" = "$opened" ] && [ ! -e "$dir/core" ]; then
  pass "up doesn't take an empty core of the person's for a new one"
else
  fail "up on the person's empty core: $out, hc got $(cat "$tmp/hc.log")"
fi
mkdir -p "$tmp/cores/person"
rm -f "$tmp/socket-in-config" "$tmp/answers" "$dir/core" "$dir/core.id" "$dir/core.log"
mv "$tmp/t9" "$tmp/cores/person/t9"

exit "$failed"
