# Shared by the installer tests. The caller sets tmp, home and repo.
: > "$tmp/plain.gitconfig"
# The real one reads every font this machine has, about a second each time. install-fonts.test.sh covers when it's run.
mkdir "$tmp/stubs" && printf '#!/bin/sh\n' > "$tmp/stubs/fc-cache" && chmod +x "$tmp/stubs/fc-cache"
# A pnpm that keeps its wait in the fake home. The real one would take a second each time.
cat > "$tmp/stubs/pnpm" <<'STUB'
#!/bin/sh
case "$1 $2" in
  "config get") cat "$HOME/pnpm-wait" 2>/dev/null || echo undefined ;;
  "config set") echo "$5" > "$HOME/pnpm-wait" ;;
  "--version ") cat "$HOME/pnpm-version" 2>/dev/null || echo 11.29.1 ;;
esac
STUB
chmod +x "$tmp/stubs/pnpm"
PATH="$tmp/stubs:$PATH"

# install <git's machine-wide config file> [what install.sh takes]: a whole run, as this fake home's user.
# Node looks for the home folder in USERPROFILE on Windows.
install() {
  HOME="$home" USERPROFILE="$(cygpath -w "$home" 2>/dev/null || printf '%s' "$home")" \
    APPDATA="$home/AppData/Roaming" LOCALAPPDATA="$home/AppData/Local" \
    HERDR_APP_HOME="$home/herdr-app" FONT_REG_KEY='HKCU\Software\dotfiles-install-test' \
    GIT_CONFIG_SYSTEM="$1" GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig" \
    bash "$repo/install.sh" "${@:2}" 2>&1
}
