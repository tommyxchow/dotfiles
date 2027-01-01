#!/usr/bin/env bash
# Tests for statusline-command.sh: the labels it writes in the Herdr desktop app, and its place and numbers. Run: bash .claude/statusline-command.test.sh
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
set -u
here=$(cd "$(dirname "$0")" && pwd)
# In the shell's own form, since the colon of a C:/ path would split PATH.
S="$(mktemp -d)" && S="$(cd "$S" && pwd)" || exit 1
trap 'rm -rf "${S:?}"' EXIT
fails=0

# An hc that writes down what it was asked, one argument a line.
mkdir "$S/bin"
printf '#!/bin/bash\nprintf "%%s\\n" "$@" > "%s/part" && mv "%s/part" "%s/said"\n' "$S" "$S" "$S" > "$S/bin/hc"
chmod +x "$S/bin/hc"
[ "$(PATH="$S/bin:$PATH"; command -v hc)" = "$S/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }

# The value of label $2 after a statusline drawn with rate limits $1.
label() {
  rm -f "$S/said"
  printf '{"model":{"display_name":"Opus"},"workspace":{"current_dir":"%s"}%s}' "$S" "$1" |
    HOME="$S" HC_TERMINAL_ID=t1 PATH="$S/bin:$PATH" bash "$here/statusline-command.sh" >/dev/null 2>&1
  # The label goes out in the background.
  for _ in $(seq 100); do [ -f "$S/said" ] && break; sleep 0.1; done
  sed -n "s/^$2=//p" "$S/said"
}
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', wanted '$3'"; fails=1; fi; }

both=',"rate_limits":{"five_hour":{"used_percentage":81.6,"resets_at":1766273400},"seven_day":{"used_percentage":40,"resets_at":1766613600}}'
mkdir -p "$S/.claude" "$S/.claude2"
check "the chat in this terminal" "$(TMPDIR="$S" label ',"session_id":"chat-123"' tc.session)" chat-123
check "a main session replaces the account on a reused terminal" "$(CLAUDE_CONFIG_DIR='' label "$both" tc.account)" claude
check "the second account" "$(CLAUDE_CONFIG_DIR="$S/.claude2/" label "$both" tc.account)" claude2
check "a Windows account path" "$(CLAUDE_CONFIG_DIR="$S\\.claude2" label "$both" tc.account)" claude2
week=',"rate_limits":{"seven_day":{"used_percentage":104,"resets_at":1766613600}}'
check "both windows with their resets" "$(label "$both" limits)" "5h:81:1766273400 7d:40:1766613600"
check "a plan with only a weekly window" "$(label "$week" limits)" "7d:100:1766613600"
check "one with no reset yet" "$(label ',"rate_limits":{"seven_day":{"used_percentage":3}}' limits)" "7d:3:"
check "API pricing has none" "$(label '' limits)" ""

# What a session said is said again only once it changed, when hc didn't take it, by a new session in the same terminal,
# or two minutes on.
mkdir "$S/count"
printf '#!/bin/bash\necho asked >> "%s/asked"; [ ! -f "%s/refuse" ] || { touch "%s/refused"; exit 1; }\n' "$S" "$S" "$S" > "$S/count/hc"
chmod +x "$S/count/hc"
say() { # <session> <used> [clock] [core], prints how many times hc was asked in all
  local clock=${3:-1766000000} core=${4:-try}
  printf '{%s"model":{"display_name":"Opus"},"workspace":{"current_dir":"%s"},"rate_limits":{"seven_day":{"used_percentage":%s}}}' "${1:+\"session_id\":\"$1\",}" "$S" "$2" |
    STATUSLINE_NOW=$clock TMPDIR="$S" HOME="$S" HC_TERMINAL_ID=t2 HC_SESSION=$core PATH="$S/count:$PATH" bash "$here/statusline-command.sh" >/dev/null 2>&1
  # The labels go out in the background, and are written down once hc took them.
  for _ in $(seq 100); do
    if [ -z "$1" ]; then [ "$(grep -c . "$S/asked")" -lt "$5" ] || break
    elif [ -f "$S/refuse" ]; then [ ! -f "$S/refused" ] || break
    else ! grep -qs "^$1 $((clock / 120)) .*limits=7d:$2:" "$S/herdr-labels/$core-t2" || break; fi
    sleep 0.1
  done
  grep -c . "$S/asked"
}
check "a session's first labels" "$(say one 3)" 1
check "the same again aren't sent" "$(say one 3)" 1
check "a change is" "$(say one 4)" 2
check "and the same two minutes on" "$(say one 4 1766000120)" 3
check "a new session says its own" "$(say two 4)" 4
check "so does one on another core with that address" "$(say two 4 '' other)" 5
touch "$S/refuse"
check "one hc refuses" "$(say two 5)" 6
rm -f "$S/refuse"
check "is sent again" "$(say two 5)" 7
check "with no session named" "$(say '' 5 '' '' 8)" 8
check "the same is sent each time" "$(say '' 5 '' '' 9)" 9

# The clock stands still, so a countdown is exact.
export STATUSLINE_NOW=1766000000
# The mods write durations too, and both have to match this table.
while IFS=$'\t' read -r seconds says; do
  spent=",\"rate_limits\":{\"five_hour\":{\"used_percentage\":82,\"resets_at\":$((1766000000 + seconds))}}"
  check "$seconds seconds to a reset" "$(label "$spent" usage)" "5h 82% $says"
done < <(jq -r '.duration[] | @tsv' "$here/../herdr-app/test/formats.json" | tr -d '\r')

# The 5-hour window says when it resets at any use, and the weekly one only when nearly spent.
limits() { printf ',"rate_limits":{"five_hour":{"used_percentage":%s,"resets_at":%s},"seven_day":{"used_percentage":%s,"resets_at":1766374400}}' "$1" "$2" "$3"; }
check "a half-spent 5 hours says when it resets" "$(label "$(limits 50 1766002040 40)" usage)" "5h 50% 34m · 7d 40%"
check "a nearly spent week does too" "$(label "$(limits 0 1766011400 75)" usage)" "5h 0% 3h 10m · 7d 75% 4d 8h"
check "a reset already past is left out" "$(label "$(limits 50 1765999999 40)" usage)" "5h 50% · 7d 40%"

# Context is Claude Code's own percentage, with the tokens after it.
line() { printf '%s' "$1" | env -u HC_TERMINAL_ID HOME="$S" bash "$here/statusline-command.sh" | sed $'s/\\x1b\\[[0-9;]*m//g'; }
of() { line '{"model":{"id":"claude-opus-5-6[1m]","display_name":"Opus 5.6 (1M context)"},"effort":{"level":"xhigh"},"context_window":{"context_window_size":1000000'"$1"'}}'; }
check "context is the percentage and the tokens" "$(of ',"total_input_tokens":188000,"used_percentage":47')" "Opus 5.6 xhigh | 47% 188K"
check "none before the first answer" "$(of ',"total_input_tokens":0,"used_percentage":null')" "Opus 5.6 xhigh"

# HQ goes by when it turns into ctxhigh, and the color goes red under 50K tokens left.
while read -r window tokens percent name tint what; do
  used=",\"context_window\":{\"context_window_size\":$window,\"total_input_tokens\":$tokens,\"used_percentage\":$percent}"
  check "$what: the label" "$(label "$used" "$name")" "$percent% $((tokens / 1000))K"
  drawn=$(printf '{"model":{"display_name":"Opus"}%s}' "$used" | HC_TERMINAL_ID='' HOME="$S" bash "$here/statusline-command.sh")
  case "$drawn" in *$'\033[38;5;208m'"$percent%"*) got=orange ;; *$'\033[38;2;187;106;122m'"$percent%"*) got=red ;; *) got=plain ;; esac
  check "$what: the color" "$got" "$tint"
done <<'ROWS'
1000000 316000 79 ctx plain under 80% of a 400K limit
1000000 320000 80 ctxhigh orange at 80% of it
1000000 348000 87 ctxhigh orange with 52K left of it
1000000 352000 88 ctxhigh red with 48K left of it
1000000 200000 80 ctxhigh red at 80% of a 250K limit
1000000 490000 49 ctx plain under half of a whole 1M window
1000000 500000 50 ctxhigh orange at half of it
200000 148000 74 ctx plain under 75% of a whole 200K window
200000 164000 82 ctx red past 80% of it
200000 250000 100 ctx red a window smaller than what's in it
ROWS

# Outside Herdr the line starts with where it is, and a long branch keeps its end.
mkdir "$S/repo"
git -C "$S/repo" init -q -b tommyxchow/number-formats-and-dates
git -C "$S/repo" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m first
place() {
  printf '{"model":{"display_name":"Opus"},"workspace":{"current_dir":"%s"}}' "$S/repo" |
    HOME="$S" HC_TERMINAL_ID='' bash "$here/statusline-command.sh" | sed $'s/\033\\[[0-9;]*m//g'
}
check "a long branch is cut at its start" "$(place)" "repo …umber-formats-and-dates | Opus"
git -C "$S/repo" branch -m topic
check "a short one is whole" "$(place)" "repo topic | Opus"
exit "$fails"
