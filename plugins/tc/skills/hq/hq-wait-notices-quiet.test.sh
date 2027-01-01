#!/usr/bin/env bash
# Tests for what hq-wait.sh tells HQ beside a worker's news: when all goes quiet. It runs untouched.sh too.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
parts="quiet"
. "$(dirname "$0")/hq-wait-notices.fixture.sh"
