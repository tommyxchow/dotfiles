#!/usr/bin/env bash
# Runs the tests on GitHub's own computers and stops if they can't take them.
#   .github/linux-tests.sh changed     changed, node or shell
#   .github/linux-tests.sh here changed    locally, in the test Linux on Windows when available
#   .github/linux-tests.sh shell 1/2   a single part is always local
#   .github/linux-tests.sh setup       makes that Linux, once per PC
#   .github/linux-tests.sh update      updates it now; a run does that first when a week has gone by
# GitHub gets one commit, and github-tests.mjs says when it gets none, like with edits that aren't committed. That Linux gets
# the checkout as it is, edits and new files too, and only what the tests print comes out. Where there is no such Linux,
# like on a Mac, this is run-tests.sh. The half that runs in there is linux-tests-inside.sh.
here=$(cd "$(dirname "$0")" && pwd)
name=dotfiles-tests
image=Ubuntu-26.04 # What GitHub's ubuntu-latest is.
export WSL_UTF8=1
# Holds `ready` once setup is through, `setting-up` while it runs, and `updated` and `tried`, whose times say when.
state="$HOME/.local/state/linux-tests"
updated="$state/updated"

there() { [ -e "$state/ready" ] && listed; }
listed() { command -v wsl.exe >/dev/null && wsl.exe -l -q 2>/dev/null | tr -d '\r' | grep -qx "$name"; }
inside() { { printf 'set --'; printf ' %q' "$@"; echo; cat "$here/linux-tests-inside.sh"; } | MSYS_NO_PATHCONV=1 wsl.exe -d "$name" -u root --cd / -e bash -s; }
# WSL and Ubuntu have their own background processes. Only tests and private windows use these accounts.
alone() {
  local jobs
  jobs=$(MSYS_NO_PATHCONV=1 wsl.exe -d "$name" -u root --cd / -e ps -eo user=) || return 1
  [ -n "$jobs" ] && ! grep -Eq '^[[:space:]]*(tests|windows)[[:space:]]*$' <<<"$jobs"
}
update() {
  mkdir -p "$state"
  # Before it starts, so other sessions don't start it too, and one that fails or is cut off is tried again a day later.
  touch "$state/tried"
  inside update
  case $? in
    0) ;;
    75) rm -f "$state/tried"; return 75 ;;
    *) echo "linux-tests: the update failed, so it's tried again tomorrow" >&2; return 1 ;;
  esac
  touch "$updated"
  # WSL itself asks for an admin, so a person has to be there for it.
  local has newest
  has=$(wsl.exe --version | tr -d '\r' | sed -n '1s/.* \([0-9]*\.[0-9]*\.[0-9]*\).*/\1/p')
  newest=$(curl -fsS -m 10 https://api.github.com/repos/microsoft/WSL/releases/latest | sed -n 's/^ *"tag_name": "\(.*\)".*/\1/p')
  [ -z "$newest" ] || [ "$(printf '%s\n' "$newest" "$has" | sort -V | tail -n 1)" = "$has" ] ||
    echo "linux-tests: WSL $newest is out and this PC has $has. Tell the user: \`wsl --update\` raises an admin prompt."
}

# Whether the random presses are over, after at most this many half seconds.
pressed_out() {
  local left=$1
  while kill -0 "$pressing" 2>/dev/null; do
    [ "$left" -gt 0 ] || return 1
    left=$((left - 1))
    sleep 0.5
  done
}

# The type check of Herdr's pages, on this computer: it takes a second, and Herdr's types are those of the Herdr that's here. That
# Linux has none, and GitHub's log of a run that passed is never seen, so neither could say that it couldn't check.
types_fit() {
  [ "$1" = changed ] && [ -f herdr-app/tsconfig.json ] || return 0
  local said
  said=$(bash "$here/type-check.sh" 2>&1)
  case $? in 0) ;; 75) echo "$said" ;; *) echo "$said"; return 1 ;; esac
}

# The checkout this belongs to, wherever it was started from.
cd "$here/.." || exit 1
case "$1" in
  setup)
    command -v wsl.exe >/dev/null || { echo "linux-tests: this is only for Windows with WSL" >&2; exit 1; }
    mkdir -p "$state"
    marker="$state/setting-up"
    # Claim the download before WSL lists it. Only the setup that claimed it can release it.
    [ ! -e "$marker" ] || find "$marker" -mmin +29 -exec rm -f {} \;
    (set -C; echo "$$" >"$marker") 2>/dev/null || { echo "linux-tests: another setup is making $name" >&2; exit 1; }
    trap '[ "$(cat "$marker" 2>/dev/null)" != "$$" ] || rm -f "$marker"' EXIT
    if listed; then
      [ ! -e "$state/ready" ] || { echo "linux-tests: $name is already here" >&2; exit 1; }
      alone || { echo "linux-tests: $name may be busy. Skipping setup." >&2; exit 1; }
      # One that was cut off left it half made.
      wsl.exe --unregister "$name" >/dev/null || exit 1
    fi
    rm -f "$state/ready"
    wsl.exe --install "$image" --name "$name" --no-launch || exit 1
    inside setup
    made=$?
    alone || { echo "linux-tests: $name may be busy. Leaving setup unfinished." >&2; exit 1; }
    if [ "$made" = 0 ] && wsl.exe --terminate "$name" >/dev/null && update; then
      touch "$state/ready"
      # For every Linux in WSL, from its next start, so the PC stays usable while tests run. One that's there is left as it is.
      [ -e "$HOME/.wslconfig" ] || printf '[wsl2]\nmemory=8GB\nprocessors=8\n' >"$HOME/.wslconfig"
    elif [ "$?" = 75 ]; then
      exit 75
    else
      alone || { echo "linux-tests: setup failed and $name may be busy. Leaving it in place." >&2; exit 1; }
      echo "linux-tests: setup failed, so the half-made $name is taken away again" >&2
      wsl.exe --unregister "$name" >/dev/null
    fi
    [ -e "$state/ready" ]
    exit ;;
  update) there && update; exit ;;
  here) shift ;;
  changed | node | shell)
    # A part is what a person asks for by hand.
    if [ "$#" = 1 ]; then
      if ! command -v node >/dev/null; then
        echo "linux-tests: Node is missing, so GitHub couldn't be asked. To run locally: .github/linux-tests.sh here $1" >&2
        exit 127
      fi
      # Random presses in a private window, for a committed change to a panel, while GitHub has the tests. It says nothing for any other.
      pressed=
      if [ "$1" = changed ] && pressed=$(mktemp); then
        trap 'rm -f "$pressed" "$pressed".* "$index"' EXIT
        PRESSES_BESIDE=$(cygpath -m "$pressed" 2>/dev/null || echo "$pressed") "$here/../bin/run-js" "$here/../herdr-app/presses.mjs" --push >"$pressed" 2>&1 &
        pressing=$!
        # A stop here closes its window too. By a file, since a kill from Git Bash ends it before it can.
        trap ': >"$pressed.stop"; pressed_out 60; exit 130' INT TERM
      fi
      "$here/../bin/run-js" "$here/github-tests.mjs" "$1"
      code=$?
      if [ -n "$pressed" ]; then
        case "$code" in
          0 | 1) : >"$pressed.tested" ;; # From here it has 40 seconds, and five to close.
          *) : >"$pressed.stop" ;;
        esac
        if pressed_out 90; then
          wait "$pressing"
          presses=$?
        else
          presses=$(cat "$pressed.code" 2>/dev/null)
          [ -n "$presses" ] || echo "presses: SKIPPED, it was still closing its window after 45 seconds, so say so in the commit."
        fi
        trap - INT TERM
        cat "$pressed"
        [ "$presses" != 1 ] || code=1
      fi
      [ "$1$code" != changed0 ] || ! command -v slow-steps >/dev/null || slow-steps note tests "$SECONDS"
      case "$code" in 0 | 1) types_fit "$1" || code=1 ;; esac
      case "$code" in
        126 | 127) echo "linux-tests: Bun couldn't start. To run locally: .github/linux-tests.sh here $1" >&2 ;;
      esac
      exit "$code"
    fi ;;
esac
there || exec bash "$here/run-tests.sh" "$@"

[ -n "$(find "$updated" -mtime -7 2>/dev/null; find "$state/tried" -mtime -1 2>/dev/null)" ] || update
start=$SECONDS

# The checkout as one commit on top of HEAD, made beside the real index so nothing here changes.
index=$(mktemp) || exit 1
trap 'rm -f "$index" "$pressed"' EXIT
cp "$(git rev-parse --git-path index)" "$index"
now=$(GIT_INDEX_FILE=$index bash -c 'git add -A && git write-tree') &&
  now=$(git -c user.name=tests -c user.email=tests@localhost commit-tree -p HEAD -m "the checkout as it is" "$now") || exit 1
run=run-$(date +%s)-$$
# Git sends only what that Linux doesn't have yet, over a program it starts, whose spaces are written as "% ". No hook,
# since nothing leaves this PC. Share the tools lock during the transfer too, in case an update started just before it.
receive='exec 8</opt/linux-tests || exit 1; flock -n -s 8 || { echo "linux-tests: waiting for the update before sending the checkout" >&2; flock -s 8 || exit 1; }; git "$@"'
MSYS_NO_PATHCONV=1 git -c protocol.ext.allow=always -c core.hooksPath=/dev/null push -q --force \
  "ext::bash -c exec% wsl.exe% \"\$@\" _ -d $name -u tests --cd / -e bash -c ${receive// /% } _ %s /home/tests/repo.git" "$now:refs/heads/$run" "origin/main:refs/heads/$run-main" || exit 1
inside run "$run" "$(cat .bun-version)" "$@"
code=$?
types_fit "$1" || code=1
[ "$code" = 0 ] || exit "$code"
# As run-tests.sh does for a run on this side.
[ "$1" != changed ] || ! command -v slow-steps >/dev/null || slow-steps note tests "$((SECONDS - start))"
