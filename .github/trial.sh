#!/usr/bin/env bash
# trial.sh <config>...   each config is <C|D><at once>[n for no runaway watch]
suites="plugins/tc/skills/hq/hq-wait-notices.test.sh plugins/tc/skills/hq/start-worker.test.sh install.test.sh bin/push-watch-others.test.sh"
export GIT_TEMPLATE_DIR=
one() { local s=$SECONDS e=ok; bash "$1" >"$LOGS/${1//\//_}" 2>&1 || e=FAILED; echo "TRIAL $CONFIG $((SECONDS - s))s $e $1"; [ $e = ok ] || tail -n 5 "$LOGS/${1//\//_}"; }
export -f one
for CONFIG in "$@"; do
  export CONFIG
  case $CONFIG in C*) base=/tmp ;; D*) base=$(cygpath "$RUNNER_TEMP") ;; esac
  at=${CONFIG:1:1}
  export RUNAWAY_WATCHED=; case $CONFIG in *n) RUNAWAY_WATCHED=1 ;; esac
  export LOGS; LOGS=$(mktemp -d "$base/logs-XXXX"); mkdir "$LOGS/tmp"; export TMPDIR="$LOGS/tmp" TEMP="$LOGS/tmp" TMP="$LOGS/tmp"
  s=$SECONDS; printf '%s\n' $suites | xargs -P "$at" -n 1 bash -c 'one "$1"' _; echo "TRIAL $CONFIG all $((SECONDS - s))s"
done
