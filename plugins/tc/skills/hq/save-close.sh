#!/usr/bin/env bash
# Claude Code Stop hook for hq. Saves a named Herdr desktop agent's last message to
# ~/.local/state/hq/closes/<name>.md, so hq reads the whole close instead of a
# screen that cuts long ones off. When a worker hq started ends a turn without
# a Checks: line, it asks once for the close again, since a close missing that
# line otherwise goes unnoticed until the retro. settings.json runs it; it must
# stay portable to Git Bash on Windows and bash 3.2 on macOS.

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

# A Checks: line starts a line, maybe after a bullet, bold, or a backtick.
has_checks=false
grep -qE '^[[:space:]]*([-*][[:space:]]+)?(\*\*|`)?Checks(\*\*|`)?:' "$tmp" && has_checks=true

# A short reply whose first word is "interim", plain, bold, or in backticks,
# says the worker is only pausing, so the close saved before it stays. A
# message with a Checks: line is a close, whatever its first word.
if [ "$has_checks" = false ] && [ "$(wc -c <"$tmp")" -le 300 ] &&
  sed '/^[[:space:]]*$/d' "$tmp" | head -n 1 | grep -qiE '^[[:space:]*_`]*interim([^[:alpha:]]|$)'; then
  exit 0
fi

mv -f "$tmp" "$dir/closes/$name.md" || exit 1

# Only a worker hq started is asked: a picked-up session is one Tommy talks to
# directly.
[ -n "$hc_name" ] || exit 0
# stop_hook_active is true on the turn this hook already kept going, so the
# ask happens once and never loops.
active=$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null | tr -d '\r')
[ "$active" = true ] && exit 0
[ "$has_checks" = true ] && exit 0

printf '%s\n' '{"decision":"block","reason":"Your last message has no `Checks:` line, and hq reads it as your close. If it is your close, send it again in full with the `Checks:` line at the end, as the global Session flow rules say. If you are only pausing and not done, reply with just `interim`."}'
