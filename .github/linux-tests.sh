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
# WSL gives a new distribution a new id even when somebody reuses the name.
installed_id() {
  MSYS_NO_PATHCONV=1 reg.exe query 'HKCU\Software\Microsoft\Windows\CurrentVersion\Lxss' /s /v DistributionName 2>/dev/null | tr -d '\r' |
    awk -v name="$name" '/^HKEY/ { n = split($0, at, "\\"); id = at[n] } $1 == "DistributionName" && $3 == name { print id }'
}
ours() { [ -n "$id" ] && [ "$(installed_id)" = "$id" ] && [ "$(cat "$marker")" = "$$" ]; }
# Only our two job accounts can run tests or private windows during setup.
alone() {
  local jobs
  jobs=$(MSYS_NO_PATHCONV=1 wsl.exe -d "$name" -u root --cd / -e ps -eo user=) || return 1
  [ -n "$jobs" ] && awk 'NF != 1 || $1 == "tests" || $1 == "windows" {exit 1}' <<<"${jobs//$'\r'/}"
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
    names=$(wsl.exe -l -q) || { echo "linux-tests: couldn't check installed names. Skipping setup." >&2; exit 1; }
    if grep -iqx "$name" <<<"${names//$'\r'/}"; then
      id=$(cat "$state/unfinished" 2>/dev/null)
      if [ -e "$state/ready" ] || ! ours || ! alone; then
        echo "linux-tests: $name already exists. Leaving it in place. To run locally: .github/linux-tests.sh here changed" >&2
        exit 1
      fi
    else
      rm -f "$state/ready" "$state/unfinished"
      wsl.exe --install "$image" --name "$name" --no-launch || exit 1
      id=$(installed_id)
      [[ $id =~ ^\{[a-fA-F0-9-]+\}$ ]] && ours && (set -C; echo "$id" >"$state/unfinished") ||
        { echo "linux-tests: couldn't identify the new installation. Leaving it in place." >&2; exit 1; }
    fi
    ours && inside setup
    made=$?
    alone || { echo "linux-tests: $name may be busy. Leaving setup unfinished." >&2; exit 1; }
    if [ "$made" = 0 ] && ours && wsl.exe --terminate "$name" >/dev/null && ours && update && ours; then
      touch "$state/ready" && rm -f "$state/unfinished"
      # For every Linux in WSL, from its next start, so the PC stays usable while tests run. One that's there is left as it is.
      [ -e "$HOME/.wslconfig" ] || printf '[wsl2]\nmemory=8GB\nprocessors=8\n' >"$HOME/.wslconfig"
    elif [ "$?" = 75 ]; then
      exit 75
    else
      echo "linux-tests: setup failed. Leaving $name in place." >&2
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
      pressed= more= tested=$(git rev-parse --short HEAD 2>/dev/null)
      if [ "$1" = changed ] && pressed=$(mktemp); then
        trap 'rm -f "$pressed" "$pressed".{stop,tested,code}' EXIT
        PRESSES_BESIDE=$(cygpath -m "$pressed" 2>/dev/null || echo "$pressed") node "$here/../herdr-app/presses.mjs" --push >"$pressed" 2>&1 &
        pressing=$!
        # A stop here closes its window too. By a file, since a kill from Git Bash ends it before it can.
        trap ': >"$pressed.stop"; pressed_out 60; exit 130' INT TERM
      fi
      node "$here/github-tests.mjs" "$1"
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
        [ ! -s "$pressed" ] || more=1
        [ "$presses" != 1 ] || code=1
      fi
      [ "$1$code" != changed0 ] || ! command -v slow-steps >/dev/null || slow-steps note tests "$SECONDS"
      case "$code" in 0 | 1)
        types=$(types_fit "$1") || code=1
        [ -z "$types" ] || { printf '%s\n' "$types"; more=1; }
        # The last line is always the verdict, and GitHub's stands above all this.
        [ -z "$more" ] || echo "linux-tests: $tested $([ "$code" = 0 ] && echo passed || echo "FAILED, see above")" ;;
      esac
      case "$code" in
        126 | 127) echo "linux-tests: Node couldn't start. To run locally: .github/linux-tests.sh here $1" >&2 ;;
      esac
      exit "$code"
    fi ;;
esac
there || exec bash "$here/run-tests.sh" "$@"

[ -n "$(find "$updated" -mtime -7 2>/dev/null; find "$state/tried" -mtime -1 2>/dev/null)" ] || update
start=$SECONDS

# The checkout as one commit on top of HEAD, made beside the real index so nothing here changes.
index=$(mktemp) || exit 1
trap 'rm -f "$index"' EXIT
cp "$(git rev-parse --git-path index)" "$index"
now=$(GIT_INDEX_FILE=$index bash -c 'git add -A && git write-tree') &&
  now=$(git -c user.name=tests -c user.email=tests@localhost commit-tree -p HEAD -m "the checkout as it is" "$now") || exit 1
run=run-$(date +%s)-$$
base=$(git rev-parse --verify origin/main) || exit 1
# Git sends only what that Linux doesn't have yet, over a program it starts, whose spaces are written as "% ". No hook,
# since nothing leaves this PC. Share the tools lock during the transfer too, in case an update started just before it.
receive='exec 8</opt/linux-tests || exit 1; flock -n -s 8 || { echo "linux-tests: waiting for the update before sending the checkout" >&2; flock -s 8 || exit 1; }; git "$@"'
sent=$(MSYS_NO_PATHCONV=1 git -c protocol.ext.allow=always -c core.hooksPath=/dev/null push --porcelain --atomic --no-follow-tags \
  "--force-with-lease=refs/heads/$run:" "--force-with-lease=refs/heads/$run-main:" \
  "ext::bash -c exec% wsl.exe% \"\$@\" _ -d $name -u tests --cd / -e bash -c ${receive// /% } _ %s /home/tests/repo.git" "$now:refs/heads/$run" "$base:refs/heads/$run-main") || exit 1
[ "$(grep -c '^[*]' <<<"$sent")" = 2 ] || { echo "linux-tests: couldn't confirm both new refs, so they stay." >&2; exit 1; }
inside run "$run" "$(cat .bun-version)" "$now" "$base" "$@"
code=$?
types_fit "$1" || code=1
[ "$code" = 0 ] || exit "$code"
# As run-tests.sh does for a run on this side.
[ "$1" != changed ] || ! command -v slow-steps >/dev/null || slow-steps note tests "$((SECONDS - start))"
