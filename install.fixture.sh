# What install.test.sh, install-backups.test.sh and install-panels.test.sh share: a small copy of this repo
# and a throwaway home. It's split so the parts can run side by side.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
unset XDG_CONFIG_HOME # GitHub's Linux has one set, and it would lead out of the home made here.
failed=0
fail() { echo "FAIL  $1"; printf '%s\n' "$2" | sed 's/^/        /'; failed=1; }

repo="$tmp/repo"
home="$tmp/home"
mkdir -p "$repo/chrome-devtools" "$repo/herdr-app/shared" "$repo/herdr-app/themes" "$repo/git" "$repo/bin" "$repo/opencode" "$home/AppData/Roaming" "$home/AppData/Local"
cp "$here"/install*.sh "$here/install-turn.pl" "$here/machine-tools.sh" "$here/outside-tools.txt" "$repo/"
cp "$here/chrome-devtools/config.json" "$repo/chrome-devtools/"
cp "$here/herdr-app/install-mods.sh" "$here/herdr-app/fresh-engine.mjs" "$repo/herdr-app/"
cp "$here/herdr-app/shared/serifs.js" "$here/herdr-app/shared/look.js" "$repo/herdr-app/shared/"
printf '{}\n' > "$repo/herdr-app/themes/demo.json"
cp -R "$here/git/hooks" "$repo/git/"
printf 'from the repo\n' > "$repo/opencode/cli.json"
git init -q "$repo" && git -C "$repo" remote add origin https://github.com/tommyxchow/dotfiles.git

. "$here/install-test-home.sh"


finished() { [ "$(printf '%s\n' "$1" | tail -n 1)" = "Done." ]; }
