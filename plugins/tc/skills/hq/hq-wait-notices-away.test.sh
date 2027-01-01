#!/usr/bin/env bash
# Tests for what hq-wait.sh tells HQ beside a worker's news: while I'm away, and when all goes quiet. Run with bash.
# It runs untouched.sh too.
parts="away quiet"
. "$(dirname "$0")/hq-wait-notices.fixture.sh"
