#!/usr/bin/env bash
# Tests for quit.sh --look, and a quit of a screen that may hold typed words.
# Run: bash plugins/tc/skills/hq/restart-quit-look.test.sh
# restart.fixture.sh has what the suites share.
. "$(dirname "$0")/restart.fixture.sh" || exit 1

# A screen that animates never stops painting, and its first picture has the box.
fresh; mv "$tmp/bin/hc" "$tmp/hc.off"
fake "$tmp/bin/hc" <<'EOF'
#!/bin/bash
[ "$1" = attach ] || exec "$FAKE/hc.off" "$@"
for ((i = 0; i < 400; i++)); do echo painted; read -r -t 0.05 <> <(:); done
EOF
: >"$tmp/looks"; sleep() { echo x >>"$FAKE/looks"; command sleep "$1"; }; export -f sleep
bash "$tmp/hq/quit.sh" --look t1 || fail "an input on a screen that never rests is read"
[ "$(wc -l <"$tmp/looks")" -le 3 ] || fail "and at its first picture: $(wc -l <"$tmp/looks") looks"
mv "$tmp/hc.off" "$tmp/bin/hc"
closing_by_hand

# OpenCode never gets /exit from quit.sh, so even those words belong to its user.
fresh; echo opencode >"$tmp/app"; echo /exit >"$tmp/typed"
[ "$(bash "$tmp/hq/quit.sh" --unless-moved 3 t1)" = typed ] && ! grep -q '^kill' "$tmp/log" ||
  fail "an unsent OpenCode /exit stays in the box"
fresh; echo opencode >"$tmp/app"; : >"$tmp/unreadable"
[ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log" ||
  fail "an unreadable OpenCode box stays open"
rm "$tmp/unreadable"
# Herdr can name no agent while an editor OpenCode opened is in front, with an empty prompt left behind it.
for argv in '["C:\\bin\\opencode.exe", "mini"]' '["C:\\Git\\env.exe", "OPENCODE_CLI_CONFIG_CONTENT={}", "opencode", "mini"]' '["/bin/opencode"]' '["opencode", "web"]'; do
  echo "$argv" >"$tmp/editor"
  { [ "$(bash "$tmp/hq/quit.sh" --look t1)" = typed ] && [ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log"; } ||
    fail "OpenCode with its editor in front stays open: $argv"
done
# A server's command line doesn't establish that the editor in front is safe to close.
for argv in '["opencode", "serve"]' '["node", "serve.mjs", "/work/opencode"]'; do
  echo "$argv" >"$tmp/editor"
  [ "$(bash "$tmp/hq/quit.sh" --look t1)" = typed ] && [ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log" ||
    fail "an editor over a server stays open: $argv"
done
rm "$tmp/editor"
# When hc fails, nothing says whether words wait there. One failure is asked again.
: >"$tmp/down"
{ [ "$(bash "$tmp/hq/quit.sh" --look t1)" = typed ] && [ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log"; } ||
  fail "a session hc can't look at stays open"
rm "$tmp/down"; : >"$tmp/gone"
bash "$tmp/hq/quit.sh" --look t1 >/dev/null || fail "a terminal that's gone has no words"
rm "$tmp/gone"; : >"$tmp/unreadable"; : >"$tmp/blink"
{ [ "$(bash "$tmp/hq/quit.sh" t1)" = typed ] && ! grep -q '^kill' "$tmp/log"; } || fail "one failed look isn't taken for an empty tab"
rm "$tmp/unreadable"; : >"$tmp/blink"
bash "$tmp/hq/quit.sh" --look t1 >/dev/null || fail "one failed look is asked again"
echo pwsh >"$tmp/app"; : >"$tmp/blink"
[ "$(bash "$tmp/hq/quit.sh" --look t1)" = typed ] && ! grep -q '^kill' "$tmp/log" || fail "a retry that finds a shell still leaves it alone"

[ "$failed" = 0 ] && echo "restart-quit-look: all cases pass"
exit "$failed"
