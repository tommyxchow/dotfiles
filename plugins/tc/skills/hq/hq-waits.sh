#!/usr/bin/env bash
# Usage: hq-waits.sh <pid>
# Prints how many `hc wait ... --children` processes are running under <pid>,
# HQ's foreground process, by walking each one's parents, at most 30 of them.
# A wait the Bash tool runs in the background keeps that chain whole; one a
# bare `&` started loses it when its shell exits. Prints nothing and exits 1
# when the process list can't be read, so a caller can stay quiet rather than
# warn about waits it couldn't see.
here="$(cd "$(dirname "$0")" && pwd)"
[ -n "$1" ] || { echo "usage: hq-waits.sh <pid>" >&2; exit 2; }

table=$(bash "$here/process-table.sh" 2>/dev/null)
[ -n "$table" ] || exit 1

# Only the hc process itself counts, not the shells around it, whose command
# lines carry the same words.
printf '%s\n' "$table" | awk -v root="$1" '
  {
    command = $0
    sub(/^[ \t]*[0-9]+[ \t]+[0-9]+[ \t]*/, "", command)
    parent[$1] = $2
    if (command ~ /^"?([^" ]*[\/\\])?hc(\.exe)?"?[ \t]+wait([ \t]|$)/ && command ~ /[ \t]--children([ \t=]|$)/)
      waits[$1] = 1
  }
  END {
    count = 0
    for (pid in waits) {
      at = pid
      for (step = 0; step < 30 && (at in parent); step++) {
        at = parent[at]
        if (at == root) { count++; break }
      }
    }
    print count
  }'
