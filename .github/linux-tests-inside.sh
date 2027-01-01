# The half of linux-tests.sh that runs in the test Linux, as root, with its arguments set on a line above this one.
# Nothing of the PC is in reach in there: no drives, no Windows programs, no windows or clipboard. A run has no network
# either, and is gone with all it wrote and started once it ends.
tools=/opt/linux-tests
# A run holds this shared and an update alone, so no program changes under a test.
exec 8>/run/linux-tests

# One of two turns, held until the run ends, however it does. A run takes up to 4.5 of the 8 GB. Two at once fit, and four put each
# other's memory on disk until that Linux answered nobody (2026-12-24). They go in as they came, since whoever is next holds the door.
turn() {
  local said= slot
  exec 7>/run/linux-tests-door
  flock 7
  while :; do
    for slot in 1 2; do
      exec 6>"/run/linux-tests-turn-$slot"
      ! flock -n 6 || { exec 7>&-; return; }
    done
    [ -n "$said" ] || echo "linux-tests: other runs fill that Linux, so this one starts when one of them ends" >&2
    said=1
    sleep 0.5
  done
}

fetch() { curl -fsSL --connect-timeout 10 --retry 2 "$@"; }
# tool <name-version> <its folder's address> <file> <the list of checksums there>: unpacked under $tools, once its checksum fits.
tool() (
  [ ! -d "$tools/$1" ] || exit 0
  mkdir -p "$tools" && stage=$(mktemp -d "$tools/new-XXXXXX") || exit 1
  trap 'cd "$tools" && rm -rf -- "${stage:?}"' EXIT
  new="$stage/unpacked"
  mkdir "$new" "$stage/download" && cd "$stage/download" || exit 1
  fetch -O "$2/$3" && fetch "$2/$4" | grep " $3\$" >sum && sha256sum -c --quiet sum || exit 1
  case "$3" in
    *.zip) python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$3" "$new" && chmod 755 "$new"/*/* ;;
    *) tar -xf "$3" -C "$new" --no-same-owner ;;
  esac && mv -T "$new"/* "$tools/$1"
)

case "$1" in
  setup)
    cat >/etc/wsl.conf <<'CONF'
[automount]
enabled=false
mountFsTab=false
[interop]
enabled=false
appendWindowsPath=false
[general]
guiApplications=false
[gpu]
enabled=false
[boot]
systemd=false
[user]
default=tests
CONF
    # A password that fits nothing, and in no group that may use sudo.
    { getent passwd tests >/dev/null || useradd --create-home --shell /bin/bash tests; } && passwd --quiet --lock tests &&
      runuser -u tests -- git init -q --bare /home/tests/repo.git &&
      # Most of what would be updated every week, and no test needs it.
      DEBIAN_FRONTEND=noninteractive apt-get -q -y purge --autoremove snapd mesa-vulkan-drivers mesa-libgallium >/dev/null </dev/null &&
      # Chrome from Google's own packages, which it would otherwise list here a second time.
      fetch https://dl.google.com/linux/linux_signing_key.pub -o /etc/apt/keyrings/google.asc &&
      echo 'repo_add_once="false"' >/etc/default/google-chrome &&
      printf '%s\n' 'Types: deb' 'URIs: https://dl.google.com/linux/chrome/deb/' 'Suites: stable' 'Components: main' \
        'Architectures: amd64' 'Signed-By: /etc/apt/keyrings/google.asc' >/etc/apt/sources.list.d/google-chrome.sources
    ;;
  update)
    set -e
    busy() { echo "linux-tests: dotfiles-tests is busy. Skipping the update until next time." >&2; exit 75; }
    flock -n 8 || busy
    # Private Herdr windows in here use the same programs, and hold their folder while they do (herdr-app/in-linux-inside.sh).
    mkdir -p "$tools"
    exec 5<"$tools"
    flock -n 5 || busy
    export DEBIAN_FRONTEND=noninteractive
    # The tests of pictures and PDFs draw them in Chrome. jq is Ubuntu's own, so its fixes come with the rest.
    {
      dpkg --configure -a # One that was cut off is finished first.
      apt-get -q -o Acquire::Retries=2 update
      apt-get -q -y -o Dpkg::Options::=--force-confold --with-new-pkgs upgrade
      apt-get -q -y --no-install-recommends install jq google-chrome-stable
      apt-get -q -y autoremove
      apt-get clean
    } >/var/log/linux-tests-update 2>&1 </dev/null || { tail -n 5 /var/log/linux-tests-update >&2; exit 1; }
    # CI's Node: the newest 24.
    node=$(fetch https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt | sed -n 's/.* node-\(v24[0-9.]*\)-linux-x64\.tar\.xz$/\1/p')
    [ -n "$node" ]
    tool "node-$node" "https://nodejs.org/dist/$node" "node-$node-linux-x64.tar.xz" SHASUMS256.txt
    ln -sfn "$tools/node-$node/bin/node" /usr/local/bin/node
    # A Bun is fetched again by the next run that asks for it.
    find "$tools" -mindepth 1 -maxdepth 1 ! -name "node-$node" -exec rm -r {} +
    # What a run left after losing its shared lock. The exclusive lock above
    # proves that none of these runs or their children are using a box now.
    records=/var/lib/linux-tests-runs
    for record in "$records"/run-*; do
      branch=${record##*/}
      [[ $branch =~ ^run-[0-9]+-[0-9]+$ ]] && [ -f "$record" ] && [ ! -L "$record" ] || continue
      if ! read -r tip base name identity extra <"$record" ||
        ! [[ $tip =~ ^[a-f0-9]{40}$ && $base =~ ^[a-f0-9]{40}$ && $name =~ ^$branch-[a-zA-Z0-9]{6}$ && $identity =~ ^[1-9][0-9]*:[1-9][0-9]*$ && -z $extra ]]; then
        echo "linux-tests: keeping unverified $record" >&2
        continue
      fi
      box="/home/tests/$name"
      if [ -L "$box" ] || { [ -e "$box" ] && { [ ! -d "$box" ] || [ "$(stat -c '%i:%W' "$box")" != "$identity" ]; }; }; then
        echo "linux-tests: keeping replaced $box" >&2
        continue
      fi
      rm -rf -- "${box:?}" &&
        runuser -u tests -- git -C /home/tests/repo.git update-ref --no-deref -d "refs/heads/$branch" "$tip" &&
        runuser -u tests -- git -C /home/tests/repo.git update-ref --no-deref -d "refs/heads/$branch-main" "$base" &&
        rm "$record" || echo "linux-tests: check leftovers for $branch" >&2
    done
    for old in /home/tests/run-*; do
      [ ! -e "$old" ] && [ ! -L "$old" ] || echo "linux-tests: keeping unverified $old" >&2
    done
    # A transfer can stop before a box is made. The run name carries the time
    # of that transfer, even when it sent a much older commit.
    cutoff=$(($(date +%s) - 86400))
    refs=$(runuser -u tests -- git -C /home/tests/repo.git for-each-ref --format='%(refname) %(objectname) %(symref)' 'refs/heads/run-*')
    while read -r ref tip symbolic; do
      [ -n "$ref" ] || continue
      if [[ -z $symbolic && $tip =~ ^[a-f0-9]{40}$ && $ref =~ ^refs/heads/(run-([1-9][0-9]{9})-[1-9][0-9]*)(-main)?$ ]]; then
        record="$records/${BASH_REMATCH[1]}"
        if [ "${BASH_REMATCH[2]}" -lt "$cutoff" ] && [ ! -e "$record" ] && [ ! -L "$record" ]; then
          runuser -u tests -- git -C /home/tests/repo.git update-ref --no-deref -d "$ref" "$tip" && continue
        fi
      fi
      echo "linux-tests: keeping unverified $ref" >&2
    done <<<"$refs"
    cd /home/tests/repo.git
    runuser -u tests -- git gc -q
    . /etc/os-release
    echo "linux-tests: updated. $PRETTY_NAME, Linux $(uname -r | cut -d- -f1), Node $node, $(jq --version), $(google-chrome --version)"
    ;;
  run)
    branch=$2 bun=$tools/bun-$3 tip=$4 base=$5
    [[ $branch =~ ^run-[0-9]+-[0-9]+$ && $tip =~ ^[a-f0-9]{40}$ && $base =~ ^[a-f0-9]{40}$ ]] || exit 1
    turn # Before the lock below, so an update waits for the runs that go on and not for the ones in line.
    flock -s -n 8 || { echo "linux-tests: waiting for this week's update of that Linux" >&2; flock -s 8; }
    # The one this checkout's .bun-version names. Two runs that fetch it at once are both fine.
    tool "bun-$3" "https://github.com/oven-sh/bun/releases/download/bun-v$3" bun-linux-x64.zip SHASUMS256.txt || [ -d "$bun" ] ||
      echo "linux-tests: Bun $3 couldn't be fetched" >&2
    shift 5
    repo() { runuser -u tests -- git -C /home/tests/repo.git "$@"; }
    [ "$(repo rev-parse --verify "refs/heads/$branch")" = "$tip" ] &&
      [ "$(repo rev-parse --verify "refs/heads/$branch-main")" = "$base" ] ||
      { echo "linux-tests: run refs changed, so they stay." >&2; exit 1; }
    box=$(runuser -u tests -- mktemp -d "/home/tests/$branch-XXXXXX") || exit 1
    # WSL may assign the same disk a different device number after a restart.
    identity=$(stat -c '%i:%W' "$box") && [[ $identity =~ ^[1-9][0-9]*:[1-9][0-9]*$ ]] ||
      { echo "linux-tests: couldn't verify the creation time of $box, so it stays." >&2; exit 1; }
    record="/var/lib/linux-tests-runs/$branch"
    mkdir -p /var/lib/linux-tests-runs &&
      (set -C; echo "$tip $base ${box##*/} $identity" >"$record") ||
      { echo "linux-tests: couldn't record $box, so it stays." >&2; exit 1; }
    finish_run() {
      if [ -d "$box" ] && [ ! -L "$box" ] && [ "$(stat -c '%i:%W' "$box")" = "$identity" ]; then
        rm -rf -- "${box:?}" &&
          repo update-ref --no-deref -d "refs/heads/$branch" "$tip" &&
          repo update-ref --no-deref -d "refs/heads/$branch-main" "$base" &&
          rm "$record" || echo "linux-tests: check leftovers for $branch" >&2
      else
        echo "linux-tests: keeping unverified $box" >&2
      fi
    }
    trap finish_run EXIT
    # So the next push knows what is here already.
    repo update-ref --no-deref refs/heads/main "$base" || exit 1
    export box branch bun
    # Its own programs and network, and only its own folder to write in, so nothing is left behind and two runs never meet.
    unshare --mount --net --pid --fork --kill-child --mount-proc bash -c '
      ip link set lo up
      mkdir "$box/tmp" "$box/var-tmp" "$box/home" && chown tests: "$box"/* && mount --bind "$box" "$box" &&
        mount --bind "$box/tmp" /tmp && mount --bind "$box/var-tmp" /var/tmp && mount -o remount,bind,ro / || exit 1
      # /mnt/wsl is one folder for every Linux in WSL.
      for each in /dev/shm /run/lock /mnt/wsl; do mount -t tmpfs tmpfs "$each" || exit 1; done
      exec setpriv --reuid=tests --regid=tests --init-groups --no-new-privs env -i HOME="$box/home" USER=tests LANG=C.UTF-8 AT_ONCE=8 TYPES_ELSEWHERE=1 \
        PATH="$bun":/usr/local/bin:/usr/bin:/bin bash -c '\''
          git clone -q --shared --branch "$1" /home/tests/repo.git "$2/repo" && cd "$2/repo" &&
            git update-ref refs/remotes/origin/main "origin/$1-main" && shift 2 && exec .github/run-tests.sh "$@"
        '\'' _ "$branch" "$box" "$@"' _ "$@" </dev/null
    ;;
esac
