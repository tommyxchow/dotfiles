#!/usr/bin/env bash
# Tests for what hq-wait.sh tells HQ beside a worker's news: my answers, and a wait stopped as it notes what it told. Run with bash.
# It runs inbox-check.sh too.
parts="answers notes"
. "$(dirname "$0")/hq-wait-notices.fixture.sh"
