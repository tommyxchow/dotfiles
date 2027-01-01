# The half of linux.sh that runs in the Linux, with its arguments set on a line above this one. As root but for `dotfiles`.
set -eu
export DEBIAN_FRONTEND=noninteractive
mark=/etc/dotfiles-linux # Says this Linux is linux.sh's, and holds its user.
fetch() { curl -fsSL --connect-timeout 10 --retry 2 "$@"; }
# apt-get with its words only when it fails.
apt() { apt-get -q -y -o DPkg::Lock::Timeout=120 -o Dpkg::Options::=--force-confold "$@" >/var/log/dotfiles-apt 2>&1 </dev/null || { tail -n 8 /var/log/dotfiles-apt >&2; return 1; }; }

# Out of reach in there: the Windows drives and programs, so nothing a session runs can touch what's in Windows or start something
# there. Only root could undo it, and its user can't become root: `wsl -d <name> -u root` in Windows can.
# systemd keeps terminals running when Herdr's window closes, also with nobody signed in, and puts Ubuntu's own security fixes in.
settings() {
  local new
  mkdir -p /var/lib/systemd/linger && touch "/var/lib/systemd/linger/$1" # What `loginctl enable-linger` does.
  new="[automount]
enabled=false
mountFsTab=false
[interop]
enabled=false
appendWindowsPath=false
[general]
guiApplications=false
[boot]
systemd=true
[user]
default=$1"
  [ "$(cat /etc/wsl.conf 2>/dev/null)" = "$new" ] || { printf '%s\n' "$new" >/etc/wsl.conf; echo "linux: its new settings hold from its next start: wsl --terminate ${WSL_DISTRO_NAME:-<its name>} stops it, and whatever runs in there"; }
  # Ubuntu asks a question at the first start, and until it's answered nothing else can use this Linux.
  [ ! -e /etc/wsl-distribution.conf ] || sed -i '/^command *= *\/usr\/lib\/wsl\/wsl-setup/d' /etc/wsl-distribution.conf
}

case "$1" in
  whose) if [ -s "$mark" ]; then echo "user $(cat "$mark")"; else echo nobody; fi ;;
  first)
    user=$2
    # Linux has users and groups of its own, like `admin` or `backup`.
    ! getent passwd "$user" >/dev/null && ! getent group "$user" >/dev/null || user=${user}1
    useradd --create-home --shell /bin/bash "$user"
    passwd --quiet --lock "$user"
    runuser -u "$user" -- touch "/home/$user/.hushlogin"
    # Programs for Linux's own windows and app store, which nothing here uses.
    apt purge --autoremove snapd mesa-vulkan-drivers mesa-libgallium || true
    settings "$user" >/dev/null
    echo "$user" >"$mark"
    ;;
  tools)
    bun=$2
    settings "$(cat "$mark")"
    # Each from its maker's own signed list of packages.
    install -d -m 755 /etc/apt/keyrings
    if [ ! -s /etc/apt/sources.list.d/claude-code.list ]; then
      fetch https://downloads.claude.ai/keys/claude-code.asc -o /etc/apt/keyrings/claude-code.asc
      gpg --show-keys --with-colons /etc/apt/keyrings/claude-code.asc 2>/dev/null | grep -q '^fpr:*31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE:' || {
        rm -f /etc/apt/keyrings/claude-code.asc
        echo "linux: the key for Claude Code's packages isn't the one Anthropic names" >&2
        exit 1
      }
      echo "deb [signed-by=/etc/apt/keyrings/claude-code.asc] https://downloads.claude.ai/claude-code/apt/stable stable main" >/etc/apt/sources.list.d/claude-code.list
    fi
    if [ ! -s /etc/apt/sources.list.d/github-cli.list ]; then
      fetch https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /etc/apt/keyrings/github-cli.gpg
      echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/github-cli.gpg] https://cli.github.com/packages stable main" >/etc/apt/sources.list.d/github-cli.list
    fi
    dpkg --configure -a >/dev/null 2>&1 || true # One that was cut off is finished first. If it can't be, the next lines say so.
    # Ubuntu's own daily look for updates can be at the same list.
    apt -o Acquire::Retries=2 update || { sleep 20; apt -o Acquire::Retries=2 update; }
    apt --with-new-pkgs upgrade
    apt --no-install-recommends install git openssh-client curl jq unzip zsh ripgrep perl python3 build-essential bubblewrap socat gh claude-code
    apt clean
    case "$(uname -m)" in x86_64) node_for=x64 bun_for=x64 ;; *) node_for=arm64 bun_for=aarch64 ;; esac
    work=$(mktemp -d)
    trap 'rm -rf "${work:?}"' EXIT
    cd "$work"
    # The newest Node 24, as CI has, by the checksums beside it.
    fetch https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt >sums
    file=$(sed -n "s/.* \(node-v24[0-9.]*-linux-$node_for\.tar\.xz\)\$/\1/p" sums)
    version=${file#node-} version=${version%%-*}
    if [ "$(/usr/local/bin/node --version 2>/dev/null)" != "$version" ]; then
      fetch -O "https://nodejs.org/dist/$version/$file"
      grep " $file\$" sums | sha256sum -c --quiet
      mkdir node && tar -xf "$file" -C node --strip-components=1 --no-same-owner
      rm -rf /opt/node.new && mv node /opt/node.new && rm -rf /opt/node && mv /opt/node.new /opt/node
      ln -sf /opt/node/bin/node /opt/node/bin/npm /opt/node/bin/npx /usr/local/bin/
    fi
    # The Bun this repo names.
    if [ "$(/usr/local/bin/bun --version 2>/dev/null)" != "$bun" ]; then
      fetch -O "https://github.com/oven-sh/bun/releases/download/bun-v$bun/bun-linux-$bun_for.zip"
      fetch "https://github.com/oven-sh/bun/releases/download/bun-v$bun/SHASUMS256.txt" | grep " bun-linux-$bun_for.zip\$" | sha256sum -c --quiet
      unzip -q "bun-linux-$bun_for.zip"
      install -m 755 "bun-linux-$bun_for/bun" /usr/local/bin/bun
      ln -sf bun /usr/local/bin/bunx
    fi
    # Three days old at least, and none of their own scripts run.
    npm install --global --prefix /usr/local --min-release-age=3 --ignore-scripts --no-fund --no-audit --loglevel=error --no-update-notifier typescript typescript-language-server >/dev/null
    # git asks gh for GitHub's sign-in, so signing in there needn't write into the git settings that are linked from this repo.
    hub=https://github.com
    git config --system "credential.$hub.helper" '!gh auth git-credential'
    . /etc/os-release
    echo "linux: $PRETTY_NAME, Node $(node --version), Bun $(bun --version), Claude Code $(claude --version | cut -d' ' -f1)"
    ;;
  dotfiles)
    bundle=$2 from=$3
    core=$(mktemp)
    trap 'rm -f "$bundle" "$core"' EXIT
    cd
    export PATH="$HOME/.local/bin:$PATH"
    # herdr-core, by its maker's installer, which checks what it fetched. One that's there is brought up to date with its terminals kept.
    fetch https://releases.herdr.dev/core/install.sh -o "$core" # Whole before any of it runs.
    sh "$core" >/dev/null
    grep -q '\.local/bin:' ~/.profile 2>/dev/null || printf '\nPATH="$HOME/.local/bin:$PATH"\n' >>~/.profile
    repo=$HOME/Developer/dotfiles
    sent=refs/linux/sent # What this last put in there.
    next=$(git bundle list-heads "$bundle" HEAD)
    next=${next% HEAD}
    [[ $next =~ ^[0-9a-f]{40}$ ]] || exit 1
    [ ! -L "$repo" ] || { echo "linux: the checkout is a link, so it stays as it is"; exit 1; }
    mkdir -p "$HOME/Developer"
    exec 8<"$HOME/Developer"
    flock 8
    stage="$HOME/Developer/.dotfiles-stage"
    if [ -e "$stage" ] || [ -L "$stage" ]; then
      if [ -f "$stage" ] && [ ! -L "$stage" ] && read -r name identity <"$stage" &&
        [[ $name =~ ^\.dotfiles-new\.[a-zA-Z0-9]{6}$ && $identity =~ ^[1-9][0-9]*:[1-9][0-9]*$ ]]; then
        old="$HOME/Developer/$name"
        if [ -d "$old" ] && [ ! -L "$old" ] && [ "$(stat -c '%i:%W' "$old")" = "$identity" ]; then
          rm -rf -- "${old:?}" && rm "$stage"
        elif [ -d "$repo" ] && [ "$(stat -c '%i:%W' "$repo")" = "$identity" ]; then
          rm "$stage"
        fi
      fi
      if [ -e "$stage" ] || [ -L "$stage" ]; then echo "linux: can't verify $stage, so it stays" >&2; exit 1; fi
    fi
    for old in "$HOME/Developer"/.dotfiles-new.*; do
      [ ! -e "$old" ] && [ ! -L "$old" ] || echo "linux: keeping unverified $old" >&2
    done
    if [ ! -e "$repo" ]; then
      # Put in place whole, so a run that's cut off leaves no half of it.
      new=$(mktemp -d "$HOME/Developer/.dotfiles-new.XXXXXX")
      identity=$(stat -c '%i:%W' "$new")
      [[ $identity =~ ^[1-9][0-9]*:[1-9][0-9]*$ ]] || { echo "linux: can't verify $new, so it stays" >&2; exit 1; }
      (set -C; echo "${new##*/} $identity" >"$stage")
      git init -q -b main "$new"
      [ -z "$from" ] || git -C "$new" remote add origin "$from"
      git -C "$new" fetch -q "$bundle" HEAD
      git -C "$new" reset -q --hard "$next"
      git -C "$new" update-ref "$sent" HEAD
      mv -Tn "$new" "$repo"
      [ ! -e "$new" ] || { echo "linux: a checkout appeared, so the staged copy stays at $new"; exit 1; }
      rm "$stage"
    fi
    exec 8>&-
    git -C "$repo" fetch -q "$bundle" HEAD
    now=$(git -C "$repo" rev-parse HEAD)
    status=$(git -C "$repo" status --porcelain)
    # Work of someone's in there is never written over.
    if [ "$next" = "$now" ]; then
      git -C "$repo" update-ref "$sent" "$next"
    elif [ -n "$status" ]; then
      echo "linux: the dotfiles in there have edits that aren't committed, so they stay as they are"
    elif [ "$(git -C "$repo" symbolic-ref -q --short HEAD)" != main ]; then
      echo "linux: the dotfiles in there are on another branch than main, so they stay as they are"
    elif git -C "$repo" merge-base --is-ancestor "$next" "$now"; then
      : # What's in there is newer.
    # Commits that weren't pushed yet can be folded together since, so what this put in there needn't be before the next.
    elif [ "$now" = "$(git -C "$repo" rev-parse -q --verify "$sent")" ] || git -C "$repo" merge-base --is-ancestor "$now" "$next"; then
      # Git would write over a file it ignores without a word.
      git -C "$repo" diff -z --name-only --no-renames --diff-filter=A "$now" "$next" >"$core"
      there=""
      while IFS= read -r -d '' one; do
        if [ -e "$repo/$one" ] || [ -L "$repo/$one" ]; then there=$one; break; fi
      done <"$core"
      if [ -n "$there" ]; then
        echo "linux: ${there%%$'\n'*} is in there already and isn't the dotfiles' own, so they stay as they are"
      elif [ "$(git -C "$repo" rev-parse HEAD)" != "$now" ] || [ "$(git -C "$repo" symbolic-ref -q --short HEAD)" != main ]; then
        echo "linux: the checkout moved, so it stays as it is"
      else
        git -C "$repo" reset -q --keep "$next"
        git -C "$repo" update-ref "$sent" "$next"
      fi
    else
      echo "linux: the dotfiles in there have commits of their own, so they stay as they are"
    fi
    # So Git can tell what's pushed. A private repo says no until someone has signed in, and that's fine.
    [ -z "$from" ] || GIT_TERMINAL_PROMPT=0 git -C "$repo" -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 fetch -q origin 2>/dev/null || true
    said=$("$repo/install.sh" 2>&1) || { printf '%s\n' "$said" | tail -n 15 >&2; exit 1; }
    # Before anyone has signed in, one of these says to start Claude Code once.
    printf '%s\n' "$said" | grep '^ *WARN' || true
    ;;
esac
