#!/usr/bin/env bash
# Runs the tests on GitHub's own computers, so this one stays free, or where that can't be, in a Linux of their own on a
# Windows PC, where they take a fraction of the time:
#   .github/linux-tests.sh changed     what run-tests.sh takes: changed, or node or shell with an optional part
#   .github/linux-tests.sh here changed    the same with nothing sent to GitHub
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
update() {
  mkdir -p "$state"
  # Before it starts, so other sessions don't start it too, and one that fails or is cut off is tried again a day later.
  touch "$state/tried"
  inside update || { echo "linux-tests: the update failed, so it's tried again tomorrow" >&2; return 1; }
  touch "$updated"
  # WSL itself asks for an admin, so a person has to be there for it.
  local has newest
  has=$(wsl.exe --version | tr -d '\r' | sed -n '1s/.* \([0-9]*\.[0-9]*\.[0-9]*\).*/\1/p')
  newest=$(curl -fsS -m 10 https://api.github.com/repos/microsoft/WSL/releases/latest | sed -n 's/^ *"tag_name": "\(.*\)".*/\1/p')
  [ -z "$newest" ] || [ "$(printf '%s\n' "$newest" "$has" | sort -V | tail -n 1)" = "$has" ] ||
    echo "linux-tests: WSL $newest is out and this PC has $has. Tell the user: \`wsl --update\` raises an admin prompt."
}

# The checkout this belongs to, wherever it was started from.
cd "$here/.." || exit 1
case "$1" in
  setup)
    command -v wsl.exe >/dev/null || { echo "linux-tests: this is only for Windows with WSL" >&2; exit 1; }
    ! there || { echo "linux-tests: $name is already here" >&2; exit 1; }
    mkdir -p "$state"
    if listed; then
      [ -z "$(find "$state/setting-up" -mmin -30 2>/dev/null)" ] || { echo "linux-tests: another setup is making $name" >&2; exit 1; }
      # One that was cut off left it half made.
      wsl.exe --unregister "$name" >/dev/null || exit 1
    fi
    rm -f "$state/ready"
    touch "$state/setting-up"
    wsl.exe --install "$image" --name "$name" --no-launch || exit 1
    if inside setup && wsl.exe --terminate "$name" >/dev/null && update; then
      touch "$state/ready"
      # For every Linux in WSL, from its next start, so the PC stays usable while tests run. One that's there is left as it is.
      [ -e "$HOME/.wslconfig" ] || printf '[wsl2]\nmemory=8GB\nprocessors=8\n' >"$HOME/.wslconfig"
    else
      echo "linux-tests: setup failed, so the half-made $name is taken away again" >&2
      wsl.exe --unregister "$name" >/dev/null
    fi
    rm -f "$state/setting-up"
    [ -e "$state/ready" ]
    exit ;;
  update) there && update; exit ;;
  here) shift ;;
  changed | node | shell)
    # A part is what a person asks for by hand.
    if [ "$#" = 1 ]; then
      node "$here/github-tests.mjs" "$1"
      code=$?
      [ "$1$code" != changed0 ] || ! command -v slow-steps >/dev/null || slow-steps note tests "$SECONDS"
      # 75 is no answer from GitHub, and the others are no Node to ask with.
      case "$code" in 75 | 126 | 127) ;; *) exit "$code" ;; esac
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
# Git sends only what that Linux doesn't have yet, over a program it starts, whose spaces are written as "% ". No hook,
# since nothing leaves this PC.
MSYS_NO_PATHCONV=1 git -c protocol.ext.allow=always -c core.hooksPath=/dev/null push -q --force \
  "ext::bash -c exec% wsl.exe% -d% $name% -u% tests% --cd% /% -e% git% %s% /home/tests/repo.git" "$now:refs/heads/$run" "origin/main:refs/heads/$run-main" || exit 1
inside run "$run" "$(cat .bun-version)" "$@" || exit
# As run-tests.sh does for a run on this side.
[ "$1" != changed ] || ! command -v slow-steps >/dev/null || slow-steps note tests "$((SECONDS - start))"
