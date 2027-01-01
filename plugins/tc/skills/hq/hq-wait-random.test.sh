#!/usr/bin/env bash
# Random days for hq-wait.sh: made-up workers finish, stop at a prompt, fail, crash and go on, and Tommy answers them, while waits
# return, are stopped, are ended outright, can't list the workers or learn who HQ is, and find an old list. It fails when one of those goes unsaid,
# or when a wait ends as idle with a worker at work or something of one unsaid. Run with bash. SEEDS="7 8" runs other days, STEPS a
# longer one, and each prints what happened when it fails. A third of the days are here, and the rest in hq-wait-random-2 and -3.test.sh, for the time they take.
parts="${SEEDS:-1 2}"
. "$(dirname "$0")/hq-wait-random.fixture.sh"
