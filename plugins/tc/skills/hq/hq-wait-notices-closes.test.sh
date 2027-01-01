#!/usr/bin/env bash
# Tests for what hq-wait.sh tells HQ beside a worker's news: code that landed, other sessions, and closed workers. Run with bash.
parts="landed sessions closes"
. "$(dirname "$0")/hq-wait-notices.fixture.sh"
