#!/usr/bin/env bash
# Makes a Linux on this Windows PC with everything our sessions need, and runs our installer in it:
#   ./linux.sh           makes the one named `linux`, or brings it up to date when it's there
#   ./linux.sh <name>    the same for one with another name, like a trial
# Run it again whenever: it never makes a second one, and leaves what's in there, sign-ins included. It copies no sign-in
# in and asks for none, so `gh auth login` and `claude` in there are left to the person. The half that runs in there is
# linux-inside.sh. In Git Bash; on a Mac or in Linux there's nothing to do.
set -o pipefail
here=$(cd "$(dirname "$0")" && pwd -P)
name=${1:-linux}
image=Ubuntu-26.04
# WSL fetches the image from Ubuntu's own site by Microsoft's list, and takes it only when its checksum is the one in there.
export WSL_UTF8=1
state="$HOME/.local/state/linux/$name"
making="$state/making" # Holds the id of a Linux this made that hasn't got its first settings yet.

# Without Git Bash turning a Linux path into one of Windows.
wsl() { MSYS_NO_PATHCONV=1 wsl.exe "$@"; }
say() { echo "linux: $*"; }
stop() { echo "linux: $*" >&2; exit 1; }
# WSL's own id for the Linux of this name, or nothing. Read where WSL keeps it, since `wsl -l` fails in the same way when it's busy as
# when there is none.
id_of() {
  MSYS_NO_PATHCONV=1 reg.exe query 'HKCU\Software\Microsoft\Windows\CurrentVersion\Lxss' /s /v DistributionName 2>/dev/null | tr -d '\r' |
    awk -v name="$name" '/^HKEY/ { n = split($0, at, "\\"); id = at[n] } $1 == "DistributionName" && $3 == name { print id }'
}
# as <user> <part> <arguments>: that part of the inner half.
as() {
  local user=$1
  shift
  { printf 'set --'; printf ' %q' "$@"; echo; cat "$here/linux-inside.sh"; } | wsl -d "$name" -u "$user" --cd / -e bash -s
}

case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) ;; *) say "this isn't Windows, so ./install.sh is all it needs"; exit 0 ;; esac
[[ $name =~ ^[a-z][a-z0-9-]*$ ]] || stop "a name is small letters, numbers and dashes, not $name"
[ "$name" != dotfiles-tests ] || stop "dotfiles-tests belongs to .github/linux-tests.sh"
command -v wsl.exe >/dev/null && wsl.exe --version >/dev/null 2>&1 ||
  stop "WSL isn't on this PC. \`wsl --install --no-distribution\` puts it there: it raises an admin prompt and needs a restart, so it's yours to run"

# The same name in there as here, in letters Linux takes.
user=$(printf '%s' "${USERNAME:-${USER:-me}}" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-' | sed 's/^[^a-z_]*//')
user=${user:-me}

# One run at a time for each, and the next waits its turn.
if [ -z "${LINUX_TURN:-}" ]; then
  LINUX_TURN=taken exec /usr/bin/perl "$here/install-turn.pl" "$state/turn" 600 bash "$here/linux.sh" "$name"
fi

id=$(id_of)
if [ -n "$id" ]; then
  said=$(as root whose)
  case "$said" in "user "* | nobody) ;; *) stop "WSL didn't answer, so nothing was changed. Run this again" ;; esac
  if [ "$said" = nobody ]; then
    # Only the very one a run of this made and was cut off in goes. Any other can hold somebody's work.
    [ "$id" = "$(cat "$making" 2>/dev/null)" ] ||
      stop "there's a Linux named $name already that this didn't make or finish, so it was left alone. Give another name, like ./linux.sh ${name}-2, or delete that one with all that's in it: wsl --unregister $name"
    [ "$(id_of)" = "$id" ] || stop "the Linux changed during setup, so it stays"
    say "the last try was cut off, so its half-made Linux goes first"
    wsl --unregister "$name" >/dev/null || exit 1
    id=
  elif [ -e "$making" ]; then
    [ "$id" = "$(cat "$making")" ] || stop "the setup record belongs to another Linux, so $name stays running"
    say "leaving $name running. Its settings take effect on its next start"
  fi
fi
rm -f "$making"
if [ -z "$id" ]; then
  say "fetching Ubuntu, about 400 MB"
  wsl --install "$image" --name "$name" --no-launch >"$state/log" 2>&1 || { tail -n 5 "$state/log" >&2; stop "WSL couldn't make it"; }
  id_of >"$making"
  [ -s "$making" ] || stop "WSL made it but doesn't list it"
  as root first "$user" || stop "the first step failed. Run this again and it starts over"
  wsl --terminate "$name" >/dev/null # Its settings hold from the next start.
  rm -f "$making"
  said=$(as root whose)
fi
user=${said#user } # Linux can have one of the name given already, and then it's a little different.

say "its programs"
as root tools "$(cat "$here/.bun-version")" || stop "its programs didn't all go in. Run this again to go on"
# This repo as one file, so a private copy of it needs no sign-in in there. Its address goes along without a sign-in that's written in it.
say "this repo and its installer"
from=$(git -C "$here" remote get-url origin 2>/dev/null | sed -E 's#^(https?://)[^/@]*@#\1#')
bundle=$(mktemp) || exit 1
trap 'rm -f "$bundle"' EXIT
git -C "$here" bundle create -q - HEAD >"$bundle" 2>/dev/null || stop "this repo couldn't be packed"
to=/tmp/dotfiles-$$.bundle
wsl -d "$name" -u "$user" --cd / -e sh -c 'umask 077; cat >"$0"' "$to" <"$bundle" && as "$user" dotfiles "$to" "$from" || stop "the installer in there failed, as it says above"
say "$name is ready. \`wsl -d $name\` opens it, and two sign-ins are yours to do in there: \`gh auth login\`, then \`claude\`"
