#!/usr/bin/env bash
# Tests for restart.sh --now, which closes HQ through quit.sh and starts it again, also when a message
# comes in on the way (pickup.md).
# Run: bash plugins/tc/skills/hq/restart-turns.test.sh
# restart.fixture.sh has what the suites share.
. "$(dirname "$0")/restart.fixture.sh" || exit 1

fresh; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -qx 'send t1 claude --name hq /hq' "$tmp/log" && grep -q 'restarted with: claude --name hq /hq' "$state/restart.log" || fail "HQ closes and starts again: $code $(cat "$tmp/log" "$state/restart.log")"
grep -q '^kill' "$tmp/log" && fail "nothing is killed"
[ -f "$state/restarting" ] && fail "and the stop hook hears it's over"

fresh; echo 10 >"$tmp/pid"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -q '^send t1 claude' "$tmp/log" && ! grep -q '^keys' "$tmp/log" || fail "an HQ that has closed by itself is started: $(cat "$tmp/log")"
fresh; echo 10 >"$tmp/pid"; echo 'unfinished' >"$tmp/draft"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^send t1' "$tmp/log" || fail "the shell's draft stays unsent"
rm "$tmp/draft"
fresh; echo 10 >"$tmp/pid"; touch "$tmp/mac"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -q '^send t1 claude' "$tmp/log" || fail "a trimmed Mac prompt starts HQ"
rm "$tmp/mac"
fresh; echo 10 >"$tmp/pid"; touch "$tmp/late-prompt"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && grep -q '^send t1 claude' "$tmp/log" || fail "the prompt appears after the first read"
fresh; echo 10 >"$tmp/pid"; : >"$tmp/newer"; now claude "claude --name hq /hq"
[ "$code" = 0 ] && ! grep -q '^send' "$tmp/log" && [ "$(cat "$state/restarting")" = 7-2 ] ||
  fail "a newer helper takes over while the old one reads the prompt"
rm "$tmp/newer"

fresh; echo 5 >"$tmp/turn"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^keys' "$tmp/log" && grep -q '^send t1 .*message came in after.*same restart.sh command again' "$tmp/log" || fail "a turn after the handoff keeps HQ, and it hears how to go on: $(cat "$tmp/log")"
fresh; : >"$tmp/moves"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -qE '^(keys t1 (enter|backspace)|send t1 claude)' "$tmp/log" && grep -q 'stopped: a message came in' "$state/restart.log" ||
  fail "a message that comes in while /exit is typed keeps HQ open: $code $(cat "$tmp/log")"
# A message that lands at any moment: if HQ got it, no new one starts from the old
# note, and HQ or Activity hears why. One that lands once the old HQ is hq-old is
# still there for the new one, which reads it first (pickup.md). With LAND="1 2 3" it tries those moments.
for at in ${LAND:-$((RANDOM % 12 + 1)) $((RANDOM % 14 + 13)) $((RANDOM % 14 + 27))}; do
  for tab in 10 20; do
    fresh; echo "$tab" >"$tmp/shell"; echo "$at" >"$tmp/land"; now claude "claude --name hq /hq"
    if grep -A99 'tc.agent=hq-retired' "$tmp/log" | grep -q LANDED; then
      ! grep -A99 LANDED "$tmp/log" | grep -qE '^kill t1|x i t'
    elif grep -q LANDED "$tmp/log"; then
      ! grep -qE '^send t[12] claude' "$tmp/log" && grep -qE '^(send t1 restart|activity)' "$tmp/log"
    else
      grep -qE '^send t[12] claude' "$tmp/log"
    fi && { grep -q '^send t2 claude' "$tmp/log" || [ "$(cat "$tmp/name")" = hq ]; } || fail "a message at call $at, with shell $tab: $code $(grep -vE '^(get|attach)' "$tmp/log")"
  done
done
# HQ answers it and runs restart.sh again while the older helper waits to give it its name back.
for at in 16 17 18 19; do
  fresh; echo 20 >"$tmp/shell"; echo "$at" >"$tmp/land"; : >"$tmp/rerun"; now claude "claude --name hq /hq"
  # Only a message before the last look has it wait.
  grep -q '^send t2 claude' "$tmp/log" || { [ "$code" = 0 ] && [ "$(cat "$state/restarting")" = 7-2 ] && ! grep -qE '^(send t1|activity)|r e n a m e space h q$' "$tmp/log"; } ||
    fail "the older helper leaves all to the newer one, message at call $at: $code $(grep -vE '^(get|attach)' "$tmp/log")"
done
fresh; echo 20 >"$tmp/shell"; : >"$tmp/moves"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^send t2' "$tmp/log" || fail "also where it would be renamed: $code $(cat "$tmp/log")"
fresh; echo 10 >"$tmp/pid"; echo 5 >"$tmp/turn"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -q '^send' "$tmp/log" && grep -q "^activity add wrong HQ didn't restart --more .*claude --resume" "$tmp/log" ||
  fail "one closed by hand after a later message isn't replaced from the old note: $code $(cat "$tmp/log")"
# HQ put that message in its note and ran restart.sh again, so a newer helper has it.
fresh; echo 5 >"$tmp/turn"; echo 7-2 >"$state/restarting"; bash "$tmp/hq/restart.sh" --now 7-1 t1 20 3 claude "claude --name hq /hq" >/dev/null 2>&1; code=$?
[ "$code" = 0 ] && ! grep -qE '^(send|keys|activity)' "$tmp/log" && [ "$(cat "$state/restarting")" = 7-2 ] || fail "an older helper leaves it to the newer one: $code $(cat "$tmp/log")"
fresh; echo half >"$tmp/typed"; now claude "claude --name hq /hq"
[ "$code" = 1 ] && ! grep -qE '^(send t1 claude|keys)' "$tmp/log" && [ "$(grep -c 'waiting: words' "$state/restart.log")" = 1 ] || fail "words in its input hold it, and the log says so once: $code $(cat "$state/restart.log")"

[ "$failed" = 0 ] && echo "restart-turns: all cases pass"
exit "$failed"
