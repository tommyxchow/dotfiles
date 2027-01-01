# What the run-tests*.test.sh suites share: a small repo of its own and the helpers. It's split so the parts can run side by side.
#   run-tests.test.sh          the parts and the order after a push
#   run-tests-red.test.sh      red and hung suites
#   run-tests-node.test.sh     the Node tests, what hangs or dies there, and the hook check
#   run-tests-changed.test.sh  what changed and touched run, and the limit of each Node file
run="$(cd "$(dirname "$0")" && pwd)/run-tests.sh"
tmp=$(mktemp -d) || exit 1
trap 'cd /; rm -rf "${tmp:?}"' EXIT
failed=0
fail() { echo "FAIL  $1"; sed 's/^/        /' <<<"$out"; failed=1; }
# What a suite looks at before the small repo is set up.
[ "$(type -t first_checks)" != function ] || first_checks
export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
unset BEFORE CI AT_ONCE TYPES_ELSEWHERE RUNNER_OS
export TEST_ROOM="$tmp/room" # Its small runs never wait for this computer's other tests.
mkdir "$tmp/bin"; printf '#!/bin/bash\necho "$*" >>"%s/noted"\n' "$tmp" >"$tmp/bin/slow-steps"; chmod +x "$tmp/bin/slow-steps"; export PATH="$tmp/bin:$PATH"
git config --global core.autocrlf input
mkdir -p "$tmp/repo/a" "$tmp/repo/.b" && cd "$tmp/repo" && git init -q || exit 1
for each in a/one a/one-more a/two .b/three .b/four five six; do echo 'echo fine' >"$each.test.sh"; done
echo '# It runs shared.sh.' >>.b/four.test.sh; echo '# It reads references/how.md.' >>five.test.sh; echo '# It reads skills/*/SKILL.md.' >>.b/three.test.sh; echo '# It reads words.md.' >>a/two.test.sh
mkdir -p b/skills/x/references; touch b/skills/x/{SKILL,words}.md b/skills/x/references/{how,other}.md
touch a/one.sh a/shared.sh notes.md
git add . && git commit -qm base && base=$(git rev-parse HEAD) && git update-ref refs/remotes/origin/main HEAD
every=$(git ls-files '*.test.sh' | sort)
# ran: the suites the output says ran, in order.
ran() { sed -n 's/^::group::\(.*\) [a-z]* in [0-9]*s$/\1/p' <<<"$out"; }
# split <shell or changed> <what it shows> [<suites>]: three parts run each of them once between them, every suite unless told.
split() {
  local part all=
  for part in 1/3 2/3 3/3; do
    out=$(bash "$run" "$1" "$part") || fail "$2: part $part passes"
    part_output[${part%/*}]=$out
    all="$all$(ran)"$'\n'
  done
  [ "$(grep . <<<"$all" | sort)" = "$(tr ' ' '\n' <<<"${3:-$every}")" ] || { out=$all; fail "$2: every suite runs in exactly one part"; }
}

# What a case leaves running makes the file `alive` over and over, for as long as `running` is there, so a leak ends with its case.
# ends: whether it began, and stopped with the run. Never by when it would have been through: a busy Mac stops a suite seconds
# late (2026-12-26), and that's no leak.
beats='while [ -e running ]; do : >alive; sleep 0.2; done'
begins() { rm -f alive; : >running; }
ends() {
  local left=5 ended=
  if [ -e alive ]; then
    until rm -f alive; sleep 2; [ ! -e alive ] && ended=1; do left=$((left - 1)); [ "$left" -gt 0 ] || break; done
  fi
  rm -f running
  [ -n "$ended" ]
}

# held "<files>" <command...>: runs it with run-tests.sh's time limit held until those files are there, so a busy Mac can't stop
# what has to hang before it's up. `limited` in no-runaway.sh keeps its time with `sleep 2`, and "$tmp/held" shows it still does.
held() (
  export until_there=$1
  shift
  rm -f "$tmp/held"
  sleep() {
    if [ "$1" = 2 ]; then
      : >"$tmp/held"
      local each left=600
      for each in $until_there; do
        until [ -e "$each" ] || [ "$left" = 0 ]; do command sleep 0.2; left=$((left - 1)); done
      done
    fi
    command sleep "$@"
  }
  export tmp
  export -f sleep
  "$@"
)
