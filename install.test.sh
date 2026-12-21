#!/usr/bin/env bash
# Tests for install.sh itself. Run: bash install.test.sh
# Runs the real installer from a small copy of this repo into a throwaway home,
# with no fonts or mods to install, so no case touches this machine's setup.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
fail() { echo "FAIL  $1"; printf '%s\n' "$2" | sed 's/^/        /'; failed=1; }

repo="$tmp/repo"
home="$tmp/home"
mkdir -p "$repo/herdr-app/shared" "$repo/herdr-app/themes" "$repo/git" "$repo/bin" "$repo/opencode" "$home/AppData/Roaming" "$home/AppData/Local"
cp "$here"/install*.sh "$here/install-turn.pl" "$here/machine-tools.sh" "$repo/"
cp "$here/herdr-app/install-mods.sh" "$repo/herdr-app/"
cp "$here/herdr-app/shared/serifs.js" "$repo/herdr-app/shared/"
printf '{}\n' > "$repo/herdr-app/themes/demo.json"
cp -R "$here/git/hooks" "$repo/git/"
printf 'from the repo\n' > "$repo/opencode/cli.json"
git init -q "$repo"

: > "$tmp/plain.gitconfig"

# install <git's machine-wide config file>: a whole run, as this fake home's user.
# Node looks for the home folder in USERPROFILE on Windows.
install() {
  HOME="$home" USERPROFILE="$(cygpath -w "$home" 2>/dev/null || printf '%s' "$home")" \
    APPDATA="$home/AppData/Roaming" LOCALAPPDATA="$home/AppData/Local" \
    HERDR_APP_HOME="$home/herdr-app" FONT_REG_KEY='HKCU\Software\dotfiles-install-test' \
    GIT_CONFIG_SYSTEM="$1" GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig" \
    bash "$repo/install.sh" 2>&1
}
finished() { [ "$(printf '%s\n' "$1" | tail -n 1)" = "Done." ]; }

# An ordinary machine.
out="$(install "$tmp/plain.gitconfig")" || fail "an install succeeds" "$out"
finished "$out" || fail "an install reaches its last line" "$out"
[ -L "$repo/.git/hooks/pre-push" ] || fail "this repo's hooks are linked where Git looks for them" "$out"

[ "$failed" = 0 ] && echo "all install tests passed"
exit "$failed"
