#!/usr/bin/env bash
# More tests for hq's hooks, whose cases are in hooks.test.sh. They run wait-guard.sh, session-start.sh, process-table.sh and
# finished-workers.sh, the last two as stand-ins.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
parts="kept startup reminders"
. "$(dirname "$0")/hooks.test.sh"
