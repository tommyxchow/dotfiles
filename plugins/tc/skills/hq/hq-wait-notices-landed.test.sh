#!/usr/bin/env bash
# Tests for what hq-wait.sh tells HQ beside a worker's news: code that landed, and other sessions.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
parts="landed sessions"
. "$(dirname "$0")/hq-wait-notices.fixture.sh"
