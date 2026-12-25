#!/usr/bin/env bash
# Tests for photos.sh: two runs at once, and a window that doesn't close. Run: bash herdr-app/photos-runs.test.sh
# photos.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/photos.fixture.sh" || exit 1

mkdir -p "$work"; : > "$work/theirs"; : > "$work.run-$$"
out="$(photos after files)" && fail "a second run at once exits 1"
[ -f "$work/theirs" ] && [ -f "$work.run-$$" ] && [ ! -s "$LOG" ] && case "$out" in *"another run"*"process $$"*) true ;; *) false ;; esac &&
  pass "a second run at once stops, and leaves the first one's folder and window alone" || fail "a second run at once: $out"
rm "$work.run-$$"; : > "$work.run-999999"
photos after files >/dev/null && [ ! -e "$work.run-999999" ] && pass "what a run that was killed left is cleared" || fail "a killed run's folder blocks the next one"

# Started together, neither can see the other's window yet.
: > "$LOG"
for run in a b; do
  { PATH="$bad:$PATH" RUN="$run" bash "$repo/herdr-app/photos.sh" after files > "$tmp/$run.out" 2>&1; : > "$LOG.over-$run"; } &
done
wait
# One that broke off in the other's way would look the same as one that waited, so each says it's done or that it's the second.
if [ ! -e "$LOG.crossed" ] && grep -q '^4 photos' "$tmp/a.out" "$tmp/b.out" &&
  [ "$(grep -l -e '^4 photos' -e 'another run is taking' "$tmp/a.out" "$tmp/b.out" | wc -l)" -eq 2 ]; then
  pass "of two runs started together, neither touches the other's window"
else
  fail "two runs at once: $(cat "$LOG.crossed" "$tmp/a.out" "$tmp/b.out" 2>&1 | head -n 6 | tr '\n' ' ')"
fi
rm -f "$LOG.crossed"

# What down needs to end a window is in the folder.
touch "$LOG.no-down"
if out="$(photos after files)"; then fail "a window that doesn't close exits 1"; fi
case "$out" in *"the core is still running"*) [ -d "$work/home/try" ] ;; *) false ;; esac &&
  pass "a window that doesn't close is said, and its folder stays" || fail "a window that doesn't close: $out, $(ls "$work" 2>&1)"
if out="$(photos after files)"; then fail "a run after one that didn't close exits 1"; fi
[ -d "$work/home/try" ] && ! grep -q '^up' "$LOG" && pass "the next run opens nothing while it still doesn't" || fail "the next run: $out"
rm "$LOG.no-down"
photos after files >/dev/null && [ ! -e "$work" ] && [ -z "$(ls "$work".run-* 2>/dev/null)" ] && pass "and clears it once it does" || fail "the folder is left after it closes"

touch "$LOG.slow-down"
out="$(photos after files)" && pass "a window that was only slow to close stops nothing" || fail "a slow close: $out"
rm "$LOG.slow-down"

exit "$failed"
