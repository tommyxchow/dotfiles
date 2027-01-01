#!/usr/bin/env bash
# More tests for hq-wait.sh, whose cases are in hq-wait-next-run.test.sh: what one run tells the next.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
parts="told"
. "$(dirname "$0")/hq-wait-next-run.test.sh"
