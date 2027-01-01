# The half of in-linux.mjs that runs in the test Linux, with its arguments set on a line above this one. Each turn has a folder of its own
# with a checkout, a screen and a window, so two never share a pointer. Nothing of the PC is in reach in there.
turn=${2:-} box="$HOME/${2:-none}"
window="$box/line/bed-1"
export XDG_STATE_HOME="$box/state" TRY_LINE="$box/line" PATH="$HOME/.local/bin:$PATH"
is_open() {
  local started
  { read -r app_pid started <"$window/app.pid"; } 2>/dev/null &&
    [[ "$app_pid" =~ ^[1-9][0-9]*$ && "$started" =~ ^[0-9]+$ ]] &&
    kill -0 "$app_pid" 2>/dev/null &&
    # Field 22, counted after the name like try.sh, since the name can contain spaces.
    [ "$(awk '{sub(/^.*\) /,""); print $20}' "/proc/$app_pid/stat" 2>/dev/null)" = "$started" ]
}
# What a program that was stopped on Windows left running in here. It closes its own window as it goes.
started_at() { awk '{sub(/^.*\) /,""); print $20}' "/proc/$1/stat" 2>/dev/null; }
stop_it() {
  local pid started
  { read -r pid started <"$box/running"; } 2>/dev/null || return 0
  if [[ "$pid" =~ ^[1-9][0-9]*$ ]] && [ "$(readlink "/proc/$pid/cwd")" = "$box/repo" ]; then
    if [[ "$started" =~ ^[0-9]+$ ]] && [ "$(started_at "$pid")" = "$started" ]; then
      kill "$pid" 2>/dev/null || true
    else
      echo "in-linux: can't verify process $pid, so it stays." >&2
    fi
  else
    rm -f "$box/running"
  fi
}
# Under this turn's lock. Every screen that logs in this turn's folder, and not only the one named there: a second one that starts, or
# a start that's cut off, leaves an older one no file names, which kept this Linux up for 30 hours (2026-12-30).
stop_screen() {
  local state="$XDG_STATE_HOME/herdr-cloud" pid started
  for pid in $(pgrep -x Xvfb); do
    started=$(started_at "$pid") || started=""
    [ "$(readlink "/proc/$pid/fd/1")" = "$state/xvfb.log" ] || continue
    if [[ "$started" =~ ^[0-9]+$ ]]; then
      kill "$pid" 2>/dev/null
    else
      echo "in-linux: can't verify screen $pid, so it stays." >&2
    fi
  done
  rm -f "$state/display"
}
close_it() {
  # Don't pass on the locks, which a screen that starts here would keep.
  [ ! -e "$window" ] || "$box/repo/herdr-app/cloud.sh" "$box/repo/herdr-app/try.sh" down "$window" >/dev/null 2>&1 </dev/null 4>&- 5>&-
  # A broken checkout can stop cloud.sh before it ever reaches try.sh down.
  if is_open; then
    kill "$app_pid" 2>/dev/null || return 1
    local start=$SECONDS
    while is_open; do
      [ "$((SECONDS - start))" -lt 5 ] || return 1
      sleep 0.1
    done
  fi
  rm -rf "$box/line"
  stop_screen
}

# The Bun that .bun-version names: the one the tests in here have, or else from its own release with its checksum. One call at a time gets it.
get_bun() {
  local pin to at file=bun-linux-x64
  pin=$(cat .bun-version) || return
  for to in "/opt/linux-tests/bun-$pin" "$HOME/bun-$pin"; do
    [ ! -x "$to/bun" ] || { PATH="$to:$PATH"; return; }
  done
  at="https://github.com/oven-sh/bun/releases/download/bun-v$pin"
  (
    flock 6
    [ ! -x "$to/bun" ] || exit 0
    new=$(mktemp -d) && trap 'rm -rf "$new"' EXIT && cd "$new" || exit 1
    curl -fsSL --connect-timeout 10 --retry 2 -O "$at/$file.zip" && curl -fsSL --connect-timeout 10 --retry 2 "$at/SHASUMS256.txt" | grep " $file.zip\$" >sum && sha256sum -c --quiet sum &&
      python3 -m zipfile -e "$file.zip" . && chmod 755 "$file/bun" && mkdir -p "$to" && mv "$file/bun" "$to/bun"
  ) 6>"$HOME/bun-lock" && PATH="$to:$PATH"
}

case "$1" in
  setup) # As root.
    set -e
    id windows >/dev/null 2>&1 || { useradd --create-home --shell /bin/bash windows; passwd --quiet --lock windows; }
    [ -d /home/windows/repo.git ] || runuser -u windows -- git init -q --bare /home/windows/repo.git
    # Where screens have their sockets. This Linux runs no systemd, which would give everyone the right to it.
    mkdir -p /tmp/.X11-unix
    chmod 1777 /tmp/.X11-unix
    export DEBIAN_FRONTEND=noninteractive
    # What cloud.sh asks for, which it then finds in place.
    {
      apt-get -q -o Acquire::Retries=2 -o DPkg::Lock::Timeout=120 update
      apt-get -q -y -o DPkg::Lock::Timeout=120 --no-install-recommends install mesa-vulkan-drivers libxkbcommon-x11-0 xvfb xdotool jq
    } >/var/log/in-linux-setup 2>&1 </dev/null || { tail -n 5 /var/log/in-linux-setup >&2; exit 1; }
    ;;
  run)
    version=$3 fresh=$4 size=$5
    shift 5
    mkdir -p "$box/out"
    [ -z "$fresh" ] || stop_it
    exec 5>"$box/lock"
    flock 5
    [ -z "$fresh" ] || close_it || exit 1
    rm -f "$box"/out/*
    [ -d "$box/repo" ] || git init -q "$box/repo"
    cd "$box/repo" || exit 1
    # A panel's age says whether it's loaded again, and Git writes only the files that differ.
    git fetch -q "$HOME/repo.git" "+$turn:refs/remotes/origin/this" "+$turn-main:refs/remotes/origin/main" && git checkout -q -f --detach origin/this && git clean -q -f -d || exit 1
    # The week's update of this Linux changes Node and Bun, so the two wait for each other (.github/linux-tests-inside.sh).
    exec 8</opt/linux-tests
    flock -s -w 300 8
    get_bun || echo "in-linux: Bun couldn't be fetched" >&2
    # The panels are checked against the Herdr that's in use here, so it's the PC's own.
    # Its installer has only the newest, so it's asked once for each of the PC's.
    if [ -n "$version" ] && command -v herdr-app >/dev/null && [ "$(herdr-app --version)" != "$version" ] && [ "$(cat "$HOME/asked-for" 2>/dev/null)" != "$version" ]; then
      printf '%s\n' "$version" >"$HOME/asked-for"
      rm -f "$HOME/.local/bin/herdr-app"
    fi
    [ -z "$size" ] || export TRY_SIZE="$size"
    # All windows in here share four processors, the last ones, so the PC stays the person's. Each draws with two at most.
    all=$(nproc --all)
    export LP_NUM_THREADS=2 HC_TERMINAL_ID="$turn"
    echo "in-linux: watch"
    taskset -c "$((all > 4 ? all - 4 : 0))-$((all - 1))" herdr-app/cloud.sh bash -c 'echo "in-linux: started"; exec "$@"' _ "$@" </dev/null 5>&- 8>&- &
    pid=$!
    started=$(started_at "$pid") && printf '%s %s\n' "$pid" "$started" >"$box/running"
    wait "$pid"
    code=$?
    rm -f "$box/running"
    touch "$box/used"
    is_open || stop_screen
    exit "$code"
    ;;
  close)
    stop_it
    exec 5>"$box/lock"
    flock 5
    close_it
    ;;
  mind)
    exec 4>"$box/minded"
    flock -n 4 || exit 0 # One does.
    exec 5>"$box/lock"
    while flock 5; do
      # The command has finished or died. Check again under the lock after every use.
      if ! is_open; then
        stop_it
        stop_screen && break
      elif [ -z "$(find "$box/used" -newermt '-2 minutes' 2>/dev/null)" ]; then
        close_it && break
      fi
      flock -u 5
      sleep 5
    done
    exec 4>&- # Let the next watcher start before releasing the turn.
    ;;
esac
