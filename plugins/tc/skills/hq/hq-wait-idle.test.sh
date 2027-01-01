#!/usr/bin/env bash
# More tests for hq-wait.sh, whose cases are in hq-wait.test.sh: a wait with no child at work. It runs untouched.sh and inbox-check.sh too.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
parts="idle crashed"
. "$(dirname "$0")/hq-wait.test.sh"
