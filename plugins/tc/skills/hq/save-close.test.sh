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

# stop <stop_hook_active> <message> [background_tasks JSON]: runs the hook on
# that Stop payload and leaves its stdout in $out.
stop() {
  out=$(jq -n --argjson a "$1" --arg m "$2" --argjson bg "${3:-null}" \
    '{stop_hook_active: $a, last_assistant_message: $m} + (if $bg == null then {} else {background_tasks: $bg} end)' |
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

# The three pauses waiting-state sent on 2026-12-09 (transcript lines 938,
# 1011, and 1294), each a status paragraph then interim alone; the hook asked
# for a close after every one.
pause_938=$'The critic and the final review are still running, so I\'m pausing here until they report. Nothing is committed yet. I\'ll apply their findings, commit, and then send the full close.\n\ninterim'
pause_1011=$'The clock in the brighter grey shows its hands clearly at real size and no longer matches the grey of the age and percent readouts, so I\'m keeping it. That covers the critic\'s two findings about the clock. The final review is still running.\n\ninterim'
pause_1294=$'HQ\'s own row now shows the clock, with "Wait on both workers" (its background wait\'s description) on its second line, while ci-handoff and this session, both mid-turn, spin. HQ sits under Working because its two helpers are working, and "Working 2" counts those two, not HQ. The CI run is still going.\n\ninterim'
for pause in "$pause_938" "$pause_1011" "$pause_1294"; do
  reset; started waiting-state; stop false "$close_plain"; stop false "$pause"
  expect "a status paragraph ending in interim (${pause:0:30}...) is a pause" quiet waiting-state "$close_plain"
done
for last in "**interim**" '`interim`' "interim." "Interim  "; do
  reset; started research; stop false "$close_plain"; stop false $'Still waiting on the review.\n\n'"$last"$'\n\n'
  expect "a last line of $last is a pause" quiet research "$close_plain"
done
ends_in_word=$'Here is the summary.\n\ninterim results are in the doc.'
reset; started research; stop false "$ends_in_word"
expect "a last line that only starts with interim is a close" block research "$ends_in_word"
mid_interim=$'interim\n\nHere is the full summary of what changed.'
reset; started research; stop false "$(printf 'Long first line of detail. %.0s' $(seq 1 15))"$'\n'"$mid_interim"
expect "interim alone on a middle line of a long message is a close" block research "$(printf 'Long first line of detail. %.0s' $(seq 1 15))"$'\n'"$mid_interim"
checks_then_interim=$'Built the settings page.\n\nChecks: local check ran.\n\ninterim'
reset; started research; stop false "$checks_then_interim"
expect "a message with a Checks: line is a close even when it ends in interim" quiet research "$checks_then_interim"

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

# A worker hq started that closes at its push with a CI pending: line leaves
# the commit in ci/<full sha>.pending, so hq's wait watches the run.
ci="$HOME/.local/state/hq/ci"
repo="$tmp/repo"
git init -q "$repo"
git -C "$repo" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m one
first=$(git -C "$repo" rev-parse HEAD)
git -C "$repo" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m two
second=$(git -C "$repo" rev-parse HEAD)
# in_repo <name>: a worker hq started, working in $repo.
in_repo() { jq -n --arg n "$1" --arg c "$repo" '{address: "t2", name: $n, cwd: $c, labels: {}}' >"$stub/me.json"; }
# The folder as hc reports it, which on Windows is the drive path Git Bash
# hands jq for $repo.
cwd=$(jq -rn --arg c "$repo" '$c' | tr -d '\r')
# pending_line <file>: the name and folder an entry records, tab-separated.
pending_line() { cut -f1,2 "$1" 2>/dev/null; }
pushed() { printf 'Pushed the fix to main.\n\n**CI pending:** `%s` on main.\n\nChecks: local check ran.' "$1"; }

rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$(pushed "${first:0:7}")"
if [ "$(pending_line "$ci/$first.pending")" = "nav-flicker	$cwd" ]; then
  pass "a started worker's CI pending line records its commit by full sha"
else
  fail "a started worker's CI pending line: wanted ci/$first.pending naming nav-flicker, found $(ls "$ci" 2>&1)"
fi

rm -rf "$ci"; reset; picked_up talk
jq --arg c "$repo" '.cwd = $c' "$stub/me.json" >"$stub/me.tmp" && mv "$stub/me.tmp" "$stub/me.json"
stop false "$(pushed "${first:0:7}")"
if [ -z "$(ls "$ci" 2>/dev/null)" ]; then
  pass "a session hq didn't start watches its own push, so nothing is recorded"
else
  fail "a picked-up session's push was recorded: $(ls "$ci")"
fi

rm -rf "$ci"; reset; in_repo carryover; stop false "$(pushed "$first")"
mv "$ci/$first.pending" "$ci/$first.red"
in_repo nav-flicker; stop false "$(pushed "$second")"
in_repo carryover; stop false "$(pushed "$second")"
if [ ! -e "$ci/$first.red" ] && [ "$(pending_line "$ci/$second.pending")" = "carryover	$cwd" ]; then
  pass "a worker's newer push replaces its older entry, a red one included"
else
  fail "a newer push: wanted only ci/$second.pending for carryover, found $(ls "$ci")"
fi

rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$(pushed "$first")"
in_repo carryover; stop false "$(pushed "$second")"
if [ -f "$ci/$first.pending" ] && [ -f "$ci/$second.pending" ]; then
  pass "two workers' pending commits are kept side by side"
else
  fail "two pending commits: found $(ls "$ci")"
fi

rm -rf "$ci"; reset; in_repo nav-flicker
stop false "$(printf 'Pushed to main.\n\nChecks: local check ran, pass ran, CI pending: %s.' "${first:0:7}")"
if [ -f "$ci/$first.pending" ] && [ -z "$out" ]; then
  pass "CI pending folded into the Checks line still records the commit"
else
  fail "CI pending in the Checks line: found '$(ls "$ci" 2>&1)', output '$out'"
fi

# A close that says CI is pending but names no commit hq can find in the
# worker's folder would leave the run unwatched, so the worker is asked once.
rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$(pushed 1234567)"
if [ -z "$(ls "$ci" 2>/dev/null)" ] &&
  printf '%s' "$out" | jq -e '.decision == "block" and (.reason | test("CI pending") and test("watch"))' >/dev/null 2>&1; then
  pass "a CI pending sha that isn't in the worker's folder records nothing and asks the worker"
else
  fail "an unknown sha: found '$(ls "$ci" 2>&1)', output '$out'"
fi
rm -rf "$ci"; reset; in_repo nav-flicker; stop true "$(pushed 1234567)"
expect "the resent turn with an unrecordable CI pending line never blocks again" quiet nav-flicker "$(pushed 1234567)"
none_close=$'Wrote the notes.\n\nChecks: local check ran, CI pending: none.'
rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$none_close"
expect "a close that says nothing is CI pending isn't asked about it" quiet nav-flicker "$none_close"
watched_close=$'Pushed from the app repo and watched it myself; nothing is CI pending now.\n\nChecks: ran.'
rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$watched_close"
expect "a close saying nothing is CI pending, in passing, isn't asked about it" quiet nav-flicker "$watched_close"
quoted_close=$'Reworded the rule: its close at the push says `CI pending: <sha>`, and `hq` watches.\n\nChecks: ran.'
rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$quoted_close"
expect "a close quoting the rule's CI pending: <sha> placeholder isn't asked about it" quiet nav-flicker "$quoted_close"
rm -rf "$ci"; reset; in_repo nav-flicker; stop false $'Pushed it. CI pending on main.'
if printf '%s' "$out" | jq -e '.reason | test("Checks:") and test("CI pending")' >/dev/null 2>&1; then
  pass "a close missing both the Checks: line and a recordable commit gets one ask naming both"
else
  fail "missing both: output '$out'"
fi

rm -rf "$ci"; reset; in_repo nav-flicker
PATH="$stub/crlf:$PATH" stop false "$(pushed "$first")"
if [ "$(pending_line "$ci/$first.pending")" = "nav-flicker	$cwd" ]; then
  pass "with CRLF jq the pending commit is recorded with a clean folder"
else
  fail "with CRLF jq: wanted ci/$first.pending naming nav-flicker and $repo, got '$(pending_line "$ci/$first.pending" | od -c | head -3)'"
fi

# A close's CI pending line written with bold or backticks around the colon
# still says nothing is pending.
for none_form in '**CI pending:** none' '`CI pending:` none' '**CI pending**: n/a'; do
  none_text=$(printf 'Wrote the notes.\n\n%s\n\nChecks: ran.' "$none_form")
  rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$none_text"
  expect "'$none_form' isn't asked about" quiet nav-flicker "$none_text"
done
# A sha named only on a line that says nothing is pending isn't recorded.
rm -rf "$ci"; reset; in_repo nav-flicker
stop false "$(printf 'Nothing is CI pending, since I watched %s go green myself.\n\nChecks: ran.' "${first:0:7}")"
if [ -z "$(ls "$ci" 2>/dev/null)" ] && [ -z "$out" ]; then
  pass "a sha on a line saying nothing is CI pending records nothing"
else
  fail "a sha on a nothing-pending line: found '$(ls "$ci" 2>&1)', output '$out'"
fi
# A fix close that names the red commit it fixes records only the fix, since
# the fix descends from it, so the old red doesn't come back.
rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$(pushed "$first")"
mv "$ci/$first.pending" "$ci/$first.red"
stop false "$(printf 'Fixed it.\n\nCI pending: %s, the fix for the red run on %s.\n\nChecks: ran.' "${second:0:7}" "${first:0:7}")"
if [ "$(ls "$ci")" = "$second.pending" ]; then
  pass "a fix close naming the old red commit records only the fix"
else
  fail "a fix close naming the old red: found $(ls "$ci")"
fi

# A turn that ends while the session's own background commands or subagents
# still run is a wait, not a close: it is saved as before but never asked.
in_flight='[{"id": "a1b2", "type": "subagent", "status": "running", "description": "Review hq hooks"}]'
rm -rf "$ci"; reset; started reviewer; stop false "$no_checks" "$in_flight"
expect "a turn ending with its own background work still running isn't asked" quiet reviewer "$no_checks"
rm -rf "$ci"; reset; started reviewer; stop false "$no_checks" '[]'
expect "an empty background_tasks list still asks" block reviewer "$no_checks"
# A close can leave a server running, so an unrecordable CI pending line is
# still asked about.
rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$(pushed 1234567)" "$in_flight"
if printf '%s' "$out" | jq -e '.reason | test("CI pending") and (test("Checks:") | not)' >/dev/null 2>&1; then
  pass "with background work running, an unrecordable CI pending line is still asked about"
else
  fail "background work and an unknown sha: output '$out'"
fi
# A dash used as the colon still names the commit.
rm -rf "$ci"; reset; in_repo nav-flicker
stop false "$(printf 'Pushed.\n\nChecks: local check ran, CI pending - %s on main.' "${first:0:7}")"
if [ -f "$ci/$first.pending" ] && [ -z "$out" ]; then
  pass "'CI pending - <sha>' records the commit"
else
  fail "'CI pending - <sha>': found '$(ls "$ci" 2>&1)', output '$out'"
fi
dash_none=$'Wrote the notes.\n\nChecks: ran, CI pending: -.'
rm -rf "$ci"; reset; in_repo nav-flicker; stop false "$dash_none"
expect "a bare dash after CI pending still means none" quiet nav-flicker "$dash_none"

# The retro reads these Checks: forms too, so both count them alike.
for form in '> Checks: ran.' '### Checks: ran.' '__Checks__: ran.'; do
  form_text=$(printf 'Built it.\n\n%s' "$form")
  reset; started nav-flicker; stop false "$form_text"
  expect "'$form' counts as a Checks: line" quiet nav-flicker "$form_text"
done

# A turn an API error or an interrupt ends runs StopFailure or Interrupt
# instead of Stop. These payloads are the shapes Claude Code 2.1.346 sent in a
# live run, trimmed to the fields the hook reads.
# ended <payload JSON>: runs the hook on that payload, like stop does.
ended() {
  out=$(printf '%s' "$1" | bash "$here/save-close.sh" 2>"$tmp/err")
  code=$?
}
rate_limit='{"hook_event_name": "StopFailure", "error": "rate_limit", "error_details": "429 Too Many Requests", "last_assistant_message": "API Error: Rate limit reached"}'
no_model='{"hook_event_name": "StopFailure", "error": "model_not_found", "last_assistant_message": "There'"'"'s an issue with the selected model (claude-nonexistent-9). It may not exist or you may not have access to it."}'
esc='{"hook_event_name": "Interrupt", "source": "user", "reason": "stop", "via": "terminal"}'

reset; started nav-flicker; ended "$rate_limit"
expect "a usage limit saves a notice with the error type and text" quiet nav-flicker \
  'Turn stopped on rate_limit, with no close: API Error: Rate limit reached (429 Too Many Requests)'
reset; started nav-flicker; ended "$no_model"
expect "an error with no details saves the text alone" quiet nav-flicker \
  "Turn stopped on model_not_found, with no close: There's an issue with the selected model (claude-nonexistent-9). It may not exist or you may not have access to it."
reset; started nav-flicker; ended '{"hook_event_name": "StopFailure", "error": "quota-exceeded!", "last_assistant_message": "API Error: 500\nInternal error"}'
expect "an error type outside the known shape reads unknown, on one line" quiet nav-flicker \
  'Turn stopped on unknown, with no close: API Error: 500 Internal error'
reset; started nav-flicker; ended "$esc"
expect "an Esc saves a notice that says it isn't a crash" quiet nav-flicker \
  "Turn interrupted (user, stop), with no close. An Esc or another stop request ends a turn this way, like hq's own to redirect a worker, so it isn't a crash."
reset; started nav-flicker; ended '{"hook_event_name": "Interrupt", "source": "system", "reason": "permission_denied", "via": "terminal"}'
expect "a permission denial's notice says the worker may be blocked" quiet nav-flicker \
  "Turn interrupted (system, permission_denied), with no close. A permission denial, a hook, or a service stopped it, so it may be blocked: read its screen."
reset; started nav-flicker; ended '{"hook_event_name": "StopFailure", "error": "server_error", "error_details": "529 [overloaded]*", "last_assistant_message": "API Error: 529 [overloaded]* from the API"}'
expect "details already in the error text, glob characters and all, aren't repeated" quiet nav-flicker \
  'Turn stopped on server_error, with no close: API Error: 529 [overloaded]* from the API'
# finished-workers.sh keeps a worker whose close is a notice by matching its
# first line, so every notice shape must match that script's pattern.
pattern=$(grep -o "grep -qE '[^']*'" "$here/finished-workers.sh" | grep 'with no close' | sed "s/^grep -qE '//; s/'\$//")
unmatched=""
for payload in "$rate_limit" "$esc" '{"hook_event_name": "Interrupt", "source": "system", "reason": "other"}' '{"hook_event_name": "StopFailure"}'; do
  reset; started nav-flicker; ended "$payload"
  head -n 1 "$closes/nav-flicker.md" | grep -qE "$pattern" || unmatched="$unmatched $(head -n 1 "$closes/nav-flicker.md")"
done
if [ -n "$pattern" ] && [ -z "$unmatched" ]; then
  pass "every notice shape matches finished-workers.sh's notice pattern"
else
  fail "notices finished-workers.sh wouldn't recognize (pattern '$pattern'):$unmatched"
fi
reset; started nav-flicker; ended '{"hook_event_name": "Interrupt", "source": "user", "reason": "rewind", "via": "terminal"}'
expect "a rewind saves nothing, since the next turn starts at once" quiet nav-flicker none
reset; picked_up nav-flicker; ended "$rate_limit"
expect "a picked-up session's notice is saved under its label" quiet nav-flicker \
  'Turn stopped on rate_limit, with no close: API Error: Rate limit reached (429 Too Many Requests)'
reset; jq -n '{address: "t2", name: null, labels: {}}' >"$stub/me.json"; ended "$rate_limit"
if [ "$code" = 0 ] && [ ! -e "$closes" ]; then
  pass "a terminal with no name saves no notice"
else
  fail "no name: exit $code, closes holds '$(ls "$closes" 2>&1)'"
fi
reset; started hq; ended "$rate_limit"
expect "hq's own stop saves no notice" quiet hq none
H=$(mktemp -d)
started nav-flicker
printf '%s' "$rate_limit" | HOME="$H" bash "$here/save-close.sh" 2>"$tmp/err"
if [ $? = 0 ] && [ ! -e "$H/.local" ]; then
  pass "with no hq state folder, a stop writes nothing"
else
  fail "no state folder: wrote $(find "$H" -type f 2>&1)"
fi
rm -rf "$H"

# An unread close stays below the notice, so the notice never costs hq a
# real close, and a second stop replaces the first notice rather than piling
# up. A real close afterwards replaces the notice as usual.
reset; started nav-flicker; stop false "$close_plain"; ended "$rate_limit"
expect "an unread close is kept below the notice" quiet nav-flicker \
  "$(printf 'Turn stopped on rate_limit, with no close: API Error: Rate limit reached (429 Too Many Requests)\n\nThe close before it, still unread:\n%s' "$close_plain")"
ended "$esc"
expect "a second stop replaces the notice and keeps the unread close" quiet nav-flicker \
  "$(printf "Turn interrupted (user, stop), with no close. An Esc or another stop request ends a turn this way, like hq's own to redirect a worker, so it isn't a crash.\n\nThe close before it, still unread:\n%s" "$close_plain")"
reset; started nav-flicker; ended "$rate_limit"; stop false "$close_plain"
expect "a real close after a stop replaces the notice" quiet nav-flicker "$close_plain"

[ "$failed" = 0 ] && echo "all save-close cases passed"
exit "$failed"
