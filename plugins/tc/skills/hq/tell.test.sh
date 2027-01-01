#!/usr/bin/env bash
# Tests for tell.sh: who gets a message, that it arrives as written, and that one that didn't arrive is never called sent.
# Run: bash plugins/tc/skills/hq/tell.test.sh
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
mkdir -p "$tmp/bin" "$tmp/home/.local/state/hq"
cat >"$tmp/bin/hc" <<'E'
#!/bin/bash
[ "$1" = get ] && [ -z "$HC_TERMINAL_ID" ] && cat "$STUB/$2.json" 2>/dev/null
E
# Notes each request and answers with $STUB/answer, or fails with it while $STUB/refuses is there.
cat >"$tmp/bin/opencode" <<'E'
#!/bin/bash
echo "$1 $2 $3 $4 $5" >>"$STUB/calls"
printf '%s' "$6" >"$STUB/body"
[ ! -e "$STUB/warns" ] || echo "A new version is out" >&2
cat "$STUB/answer"
[ ! -e "$STUB/refuses" ]
E
chmod +x "$tmp/bin/hc" "$tmp/bin/opencode"
export HC_TERMINAL_ID=t1 STUB="$tmp" HOME="$tmp/home" PATH="$tmp/bin:$PATH"
[ "$(command -v opencode)" = "$tmp/bin/opencode" ] || { echo "FAIL  the fake opencode isn't the one found, so nothing ran" >&2; exit 1; }

echo '{"state":"live","status":{"app":"opencode"},"identity":"ghostty 1.3.2-dev","labels":{"tc.session":"ses_Nav1"}}' >"$tmp/nav.json"
echo '{"state":"live","status":null,"identity":"ghostty 1.3.2-dev","labels":{"tc.session":"ses_Now"}}' >"$tmp/quiet.json"
echo '{"state":"live","status":null,"identity":"ghostty 1.3.2-dev","labels":{}}' >"$tmp/two.json"
echo '{"state":"live","status":null,"labels":{}}' >"$tmp/fresh.json"
echo '{"state":"live","status":null,"labels":{}}' >"$tmp/lost.json"
echo '{"state":"live","status":{"app":"claude-code"},"labels":{}}' >"$tmp/docs.json"
echo '{"state":"exited","status":null,"labels":{"tc.session":"ses_Old"}}' >"$tmp/old.json"
printf -- '- fresh-look: ses_Wrong\n- fresh: shop, Astra, ses_Fresh2, the nav · worker\n- quiet: replaces ses_Older\n- two (t7g): ses_A, replaces ses_B\n' >"$HOME/.local/state/hq/board.md"

reset() { rm -f "$tmp/calls" "$tmp/body" "$tmp/refuses"; echo '{"data":{"id":"msg_1"}}' >"$tmp/answer"; }
ok() { if [ "$1" = 0 ]; then echo "ok   - $2"; else echo "FAIL - $2: exit $code, $out"; failed=1; fi; }
# sent <case> <session> <text>: it went to that session once, as HQ's, with exactly that text.
sent() {
  [ "$code" = 0 ] && [ "$(grep -c . "$tmp/calls")" = 1 ] && grep -q "session.prompt --param sessionID=$2 -d" "$tmp/calls" &&
    [ "$(jq -r .text <"$tmp/body" | tr -d '\r')" = $'<hc from="hq">\n'"$3"$'\n</hc>' ]
  ok $? "$1"
}
# kept <case> <why>: nothing was sent, and it says so.
kept() { [ "$code" = 1 ] && [ ! -e "$tmp/calls" ] && grep -q "^NOT sent: .*$2" <<<"$out"; ok $? "$1"; }

words='Say "no" to $HOME, `date` and it'"'"'s 100% \n done.

Second part: ünïcode.'
reset; out=$(bash "$here/tell.sh" nav <<<"$words" 2>&1); code=$?
sent "words from stdin arrive as written" ses_Nav1 "$words"
printf '%s\r\n' "$words" >"$tmp/a file.txt"
reset; out=$(bash "$here/tell.sh" nav "$tmp/a file.txt" 2>&1); code=$?
[ "$code" = 0 ] && jq -r .text <"$tmp/body" | grep -q 'ünïcode'; ok $? "words from a file arrive"
reset; out=$(bash "$here/tell.sh" nav <<<$'<hc from="hq">Go.</hc>' 2>&1); code=$?
[ "$code" = 0 ] && [ "$(jq -r .text <"$tmp/body" | tr -d '\r')" = '<hc from="hq">Go.</hc>' ]; ok $? "one marked as HQ's already isn't marked twice"
reset; out=$(bash "$here/tell.sh" fresh <<<"Go." 2>&1); code=$?
sent "one just started is found by its own board line" ses_Fresh2 "Go."

reset; out=$(bash "$here/tell.sh" quiet <<<"Go." 2>&1); code=$?
sent "its own label wins over an older session on the board" ses_Now "Go."
reset; out=$(bash "$here/tell.sh" two <<<"Go." 2>&1); code=$?; kept "two sessions on its board line are a doubt" "more than one session"
reset; touch "$tmp/warns"; out=$(bash "$here/tell.sh" nav <<<"Go." 2>&1); code=$?; rm "$tmp/warns"
sent "a warning beside a good answer changes nothing" ses_Nav1 "Go."

reset; out=$(bash "$here/tell.sh" docs <<<"Go." 2>&1); code=$?; kept "a Claude worker gets none" SendMessage
reset; out=$(bash "$here/tell.sh" old <<<"Go." 2>&1); code=$?; kept "one that ended gets none" "has ended"
reset; out=$(bash "$here/tell.sh" nobody <<<"Go." 2>&1); code=$?; kept "a name nobody has gets none" "no session is named"
reset; out=$(bash "$here/tell.sh" lost <<<"Go." 2>&1); code=$?; kept "one with no session id gets none" "no OpenCode session id"
reset; out=$(bash "$here/tell.sh" nav <<<$' \n\n' 2>&1); code=$?; kept "an empty one isn't sent" "is empty"
reset; out=$(bash "$here/tell.sh" nav "$tmp/missing" 2>&1); code=$?; kept "a missing file isn't sent" "can't be read"
reset; out=$(head -c 21000 /dev/zero | tr '\0' a | bash "$here/tell.sh" nav 2>&1); code=$?; kept "one too long isn't cut" "too long"

reset; touch "$tmp/refuses"; echo '{"_tag":"SessionNotFoundError"}HTTP 404 Not Found' >"$tmp/answer"
out=$(bash "$here/tell.sh" nav <<<"Go." 2>&1); code=$?
[ "$code" = 1 ] && grep -q '^NOT sent: .*404' <<<"$out" && [ "$(grep -c . "$tmp/calls")" = 1 ]; ok $? "a refused one isn't called sent, nor sent again"
reset; : >"$tmp/answer"; out=$(bash "$here/tell.sh" nav <<<"Go." 2>&1); code=$?
[ "$code" = 1 ] && grep -q '^MAY NOT have arrived: the server said nothing' <<<"$out"; ok $? "no answer isn't called sent"
exit "$failed"
