#!/usr/bin/env bash
# Tests for save-close.sh, hq's Stop hook: what it saves, and when it asks a
# worker to resend its close with a Checks: line.
# Run: bash plugins/tc/skills/hq/save-close.test.sh
# A fake hc answers `hc get` from a file, so each case sets whether the
# terminal has an hc name (a worker hq started) or only a tc.agent label.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failed=0

stub="$tmp/stub"
mkdir -p "$stub/bin" "$tmp/home/.local/state/hq"
cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
[ "$1" = get ] && cat "$STUB/me.json"
EOF
chmod +x "$stub/bin/hc"
export STUB="$stub" PATH="$stub/bin:$PATH" HOME="$tmp/home" HC_TERMINAL_ID=t2
closes="$HOME/.local/state/hq/closes"

# started <name>: a worker hq started, which carries an hc name.
started() { jq -n --arg n "$1" '{address: "t2", name: $n, labels: {}}' >"$stub/me.json"; }
# picked_up <label>: a session hq picked up, with only a tc.agent label.
picked_up() { jq -n --arg l "$1" '{address: "t2", name: null, labels: {"tc.agent": $l}}' >"$stub/me.json"; }

# stop <stop_hook_active> <message>: runs the hook on that Stop payload and
# leaves its stdout in $out.
stop() {
  out=$(jq -n --argjson a "$1" --arg m "$2" '{stop_hook_active: $a, last_assistant_message: $m}' |
    bash "$here/save-close.sh" 2>"$tmp/err")
  code=$?
}

pass() { echo "ok   - $1"; }
fail() {
  echo "FAIL - $1"
  failed=1
}
# expect <case> <"block" or "quiet"> <file> <expected file text, or "none">
expect() {
  local what="$1" want="$2" file="$closes/$3.md" text="$4"
  if [ "$code" != 0 ]; then
    fail "$what: exit $code ($(cat "$tmp/err"))"
    return
  fi
  if [ "$want" = block ]; then
    if ! printf '%s' "$out" | jq -e '.decision == "block" and (.reason | test("Checks:") and test("interim"))' >/dev/null 2>&1; then
      fail "$what: wanted a block naming Checks: and interim, got '$out'"
      return
    fi
  elif [ -n "$out" ]; then
    fail "$what: wanted no output, got '$out'"
    return
  fi
  if [ "$text" = none ]; then
    [ -e "$file" ] && { fail "$what: wanted no close saved, found $(cat "$file")"; return; }
  elif [ "$(cat "$file" 2>/dev/null)" != "$text" ]; then
    fail "$what: saved close is '$(cat "$file" 2>/dev/null)', wanted '$text'"
    return
  fi
  pass "$what"
}
reset() { rm -rf "$closes"; }

close_plain=$'Built the settings page.\n\nChecks: local check ran, pass ran.'
close_bold=$'Built the settings page.\n\n**Checks:** local check ran.'
close_bold_label=$'Built the settings page.\n\n**Checks**: local check ran.'
close_bullet=$'Built the settings page.\n\n- Checks: local check ran.'
close_code=$'Built the settings page.\n\n`Checks:` local check ran.'
no_checks=$'Here is the research summary.\n\nThree sources agree on the limit.'
mid_line=$'Here is the summary. The Checks: line comes in the next message.'

reset; started nav-flicker; stop false "$close_plain"
expect "a started worker's close with a Checks: line is saved quietly" quiet nav-flicker "$close_plain"
reset; started nav-flicker; stop false "$close_bold"
expect "a bold **Checks:** line counts" quiet nav-flicker "$close_bold"
reset; started nav-flicker; stop false "$close_bold_label"
expect "a **Checks**: line counts" quiet nav-flicker "$close_bold_label"
reset; started nav-flicker; stop false "$close_bullet"
expect "a '- Checks:' line counts" quiet nav-flicker "$close_bullet"
reset; started nav-flicker; stop false "$close_code"
expect "a backticked Checks: line counts" quiet nav-flicker "$close_code"

reset; started research; stop false "$no_checks"
expect "a close with no Checks: line is saved and the worker is asked to resend" block research "$no_checks"
reset; started research; stop false "$mid_line"
expect "Checks: in the middle of a sentence doesn't count" block research "$mid_line"
reset; started research; stop true "$no_checks"
expect "the resent turn never blocks again" quiet research "$no_checks"

reset; started research; stop false "$close_plain"
for reply in "interim" "**interim**" '`interim`' "Interim: waiting on the test run to finish."; do
  stop true "$reply"
  expect "an interim reply ($reply) leaves the saved close alone" quiet research "$close_plain"
done
interim_close=$'Interim flag removed from the settings page.\n\nChecks: local check ran, pass ran.'
reset; started research; stop false "$interim_close"
expect "a short close that starts with Interim but has a Checks: line is saved" quiet research "$interim_close"
long_interim="Interim results look good. $(printf 'More detail on the run. %.0s' $(seq 1 20))"
reset; started research; stop false "$long_interim"
expect "a long message that starts with Interim is a close, not a pause" block research "$long_interim"

reset; picked_up talk; stop false "$no_checks"
expect "a picked-up session is saved but never asked" quiet talk "$no_checks"
reset; started hq; stop false "$no_checks"
expect "hq's own message is never saved or asked about" quiet hq none
reset; started research; stop false ""
expect "an empty message saves nothing and asks nothing" quiet research none
reset; started research; HC_TERMINAL_ID= stop false "$no_checks"
expect "outside the desktop app nothing happens" quiet research none

# Windows jq ends each line with CRLF; a stop_hook_active of "true\r" must
# still read as true, or the reminder would loop forever.
real_jq=$(command -v jq)
mkdir -p "$stub/crlf"
cat >"$stub/crlf/jq" <<EOF
#!/usr/bin/env bash
"$real_jq" "\$@" | awk '{ printf "%s\r\n", \$0 }'
EOF
chmod +x "$stub/crlf/jq"
reset; started research
PATH="$stub/crlf:$PATH" stop true "$no_checks"
expect "with CRLF jq the resent turn still never blocks" quiet research "$no_checks"
reset; started research
PATH="$stub/crlf:$PATH" stop false "$no_checks"
expect "with CRLF jq a missing Checks: line still blocks" block research "$no_checks"

[ "$failed" = 0 ] && echo "all save-close cases passed"
exit "$failed"
