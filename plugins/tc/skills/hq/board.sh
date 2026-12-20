#!/usr/bin/env bash
# Sourced by finished-workers.sh and wait-guard.sh: reads hq's board, whose
# path the caller sets as $board. Portable to Git Bash and bash 3.2 on macOS.

# The lines of stdin that name $1 as a whole word, so nav-flicker doesn't match
# nav-flicker-test. index() matches literally, whatever the name holds.
lines_naming() {
  awk -v name="$1" '{
    start = 1
    while ((i = index(substr($0, start), name)) > 0) {
      at = start + i - 1
      before = at > 1 ? substr($0, at - 1, 1) : ""
      after = substr($0, at + length(name), 1)
      if (before !~ /[A-Za-z0-9_-]/ && after !~ /[A-Za-z0-9_-]/) { print; next }
      start = at + 1
    }
  }'
}

# One section of the board, from its header to the next one.
section() { [ -f "$board" ] && tr -d '\r' <"$board" | awk -v want="## $1" '/^## / { on = ($0 == want) } on'; }
