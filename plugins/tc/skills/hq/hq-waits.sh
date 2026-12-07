#!/usr/bin/env bash
# Usage: hq-waits.sh <pid>
# Prints how many background children waits are running for HQ: each
# hq-wait.sh whose last argument is <pid>, HQ's foreground process, plus each
# bare `hc wait ... --children` under <pid> and outside those, found by
# walking its parents, at most 30 of them. A wait the Bash tool runs in the
# background keeps that chain whole; one a bare `&` started loses it when its
# shell exits. On Windows hq-wait.sh loses it too, since the shell that starts
# a script hands over to it and exits, which is why the wrapper carries HQ's
# pid. The wrapper counts by itself, since between its short hc waits, or in
# a pause, it runs none. One that couldn't learn HQ's pid carries none, and
# counts when its parent chain reaches <pid>, like a bare wait. Prints nothing
# and exits 1 when the process list can't be read, so a caller can stay quiet
# rather than warn about waits it couldn't see.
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
    else if (command ~ /hq-wait\.sh/ && $NF == root)
      wrapper[$1] = 1
    else if ($NF ~ /hq-wait\.sh"?$/)
      unowned[$1] = 1
  }
  END {
    count = 0
    # A subshell of the wrapper shows the same command line, so only the
    # outermost one counts.
    for (pid in wrapper)
      if (!(parent[pid] in wrapper)) count++
    for (pid in unowned)
      if (!(parent[pid] in unowned) && under_root(pid)) count++
    for (pid in waits)
      if (under_root(pid)) count++
    print count
  }
  # Whether a process sits under <pid> with no wrapper between, which counts
  # on its own.
  function under_root(pid,  at, step) {
    at = pid
    for (step = 0; step < 30 && (at in parent); step++) {
      at = parent[at]
      if ((at in wrapper) || (at in unowned)) return 0
      if (at == root) return 1
    }
    return 0
  }'
