#!/usr/bin/env bash
# Claude Code Stop hook for hq. Saves a named Herdr desktop agent's last message to
# ~/.local/state/hq/closes/<name>.md, so hq reads the whole close instead of a
# screen that cuts long ones off. When a worker hq started ends a turn without
# a Checks: line, it asks once for the close again, since a close missing that
# line otherwise goes unnoticed until the retro. It also records the commits
# such a worker names after "CI pending", so hq's wait watches the run, and
# asks once when the close says CI is pending but names no commit it can
# find, since that run would go unwatched. A turn that ends with background
# work still running is saved but never asked for a Checks: line.
# settings.json runs it; it must stay portable to Git Bash on Windows and
# bash 3.2 on macOS.

dir="$HOME/.local/state/hq"
[ -d "$dir" ] || exit 0 # hq has never run on this machine

input=$(cat)

[ -n "$HC_TERMINAL_ID" ] || exit 0

# A worker hq started carries an hc name; a session it picked up only a label.
# hq clears a stale label to an empty string, which counts as no name. A failed
# lookup (hc not answering) just means no name. jq on Windows writes CRLF line
# endings, so every value read from it drops the \r.
me=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null)
hc_name=$(printf '%s' "$me" | jq -r '.name // empty' 2>/dev/null | tr -d '\r')
name=$hc_name
[ -n "$name" ] || name=$(printf '%s' "$me" | jq -r '.labels["tc.agent"] // empty' 2>/dev/null | tr -d '\r')

# No dots or slashes, so the name can't point outside closes/.
[[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9_-]*$ ]] || exit 0
[ "$name" = hq ] && exit 0 # hq reads its workers' closes, never its own

# A Stop hook that exits 2 keeps Claude working, and jq can exit 2, so every
# failure from here exits 1, which Claude Code shows as a hook error.
set -o pipefail
mkdir -p "$dir/closes" || exit 1
# The temp file sits in the same folder so the rename below is atomic.
tmp=$(mktemp "$dir/closes/.$name.XXXXXX") || exit 1
trap 'rm -f "$tmp"' EXIT
printf '%s' "$input" | jq -j '.last_assistant_message // empty' | tr -d '\r' >"$tmp" || exit 1
[ -s "$tmp" ] || exit 0 # an empty message would overwrite a real close with nothing

# A Checks: line starts a line, maybe after a bullet, quote, heading, bold, or
# a backtick, the same forms the retro digest counts.
has_checks=false
grep -qE '^[^[:alnum:]]*Checks[*_`]*:' "$tmp" && has_checks=true

# The worker is only pausing, so the close saved before it stays, when a
# short reply's first word is "interim" or, at any length, its last line is
# "interim" alone, since workers often say what they're waiting on first.
# Either may be bold or in backticks. A message with a Checks: line is a
# close, whatever its first or last line.
if [ "$has_checks" = false ]; then
  lines=$(sed '/^[[:space:]]*$/d' "$tmp")
  if [ "$(wc -c <"$tmp")" -le 300 ] &&
    printf '%s\n' "$lines" | head -n 1 | grep -qiE '^[[:space:]*_`]*interim([^[:alpha:]]|$)'; then
    exit 0
  fi
  printf '%s\n' "$lines" | tail -n 1 | grep -qiE '^[[:space:]*_`]*interim[[:space:]*_`.]*$' && exit 0
fi

mv -f "$tmp" "$dir/closes/$name.md" || exit 1

# Only a worker hq started is asked, or has its push watched for it: a
# picked-up session is one Tommy talks to directly, and it watches its own.
[ -n "$hc_name" ] || exit 0
cwd=$(printf '%s' "$me" | jq -r '.cwd // empty' 2>/dev/null | tr -d '\r')
unwatched=false
bash "$(dirname "$0")/ci-pending.sh" "$name" "$dir/closes/$name.md" "$cwd"
[ $? = 3 ] && unwatched=true
# stop_hook_active is true on the turn this hook already kept going, so the
# ask happens once and never loops.
active=$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null | tr -d '\r')
[ "$active" = true ] && exit 0
# A turn that ends while the session's own background commands or subagents
# still run is usually a wait, not a close, and Claude Code wakes it when they
# finish, so it isn't asked for a Checks: line; Claude Code lists them in
# background_tasks for this. A CI pending line it names is still asked about,
# since a close can leave a server running.
ask_checks=false
[ "$has_checks" = false ] && ask_checks=true
in_flight=$(printf '%s' "$input" | jq -r '.background_tasks // [] | length' 2>/dev/null | tr -d '\r')
[ "${in_flight:-0}" -gt 0 ] 2>/dev/null && ask_checks=false
[ "$ask_checks" = false ] && [ "$unwatched" = false ] && exit 0

reason=""
[ "$ask_checks" = true ] &&
  reason="Your last message has no \`Checks:\` line, and hq reads it as your close. If it is your close, send it again in full with the \`Checks:\` line at the end, as the global Session flow rules say. If you are only pausing and not done, reply with just \`interim\`."
[ "$unwatched" = true ] &&
  reason="${reason:+$reason }Your close says CI pending, but names no commit hq can find in ${cwd:-your folder}, so nobody would watch that run. Send the close again with the pushed commit's sha right after \`CI pending:\`, or, if you pushed from another folder, watch that run yourself in the background and close once it is green."
jq -n --arg r "$reason" '{decision: "block", reason: $r}' | tr -d '\r'
