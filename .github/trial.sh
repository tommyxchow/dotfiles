#!/usr/bin/env bash
# trial.sh "<pause>/<rows> ...": five suites two at a time, as a shell part has them, once per setting.
one() { local s=$SECONDS; bash "$1" >"$RUNNER_TEMP/${1##*/}.log" 2>&1 && e=ok || e=BAD; echo "TRIAL $TRY_PAUSE/$TRY_ROWS $((SECONDS - s))s $e ${1##*/}"; [ $e = ok ] || grep -m 3 ^FAIL "$RUNNER_TEMP/${1##*/}.log"; }
export -f one
for set in $1; do
  export TRY_PAUSE=${set%/*} TRY_ROWS=${set#*/}; s=$SECONDS
  printf '%s\n' plugins/tc/skills/hq/hq-wait.test.sh bin/push-watch.test.sh bin/push-watch-others.test.sh plugins/tc/skills/hq/finished-workers.test.sh herdr-app/try.test.sh | xargs -P 2 -n 1 bash -c 'one "$1"' _
  echo "TRIAL $set all $((SECONDS - s))s"
done
