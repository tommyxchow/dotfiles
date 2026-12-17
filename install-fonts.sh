# The fonts this repo sets as defaults, installed for the current user, so no
# admin rights are needed: Allo, the sans serif, and Nordwand Mono, the mono.
# Each family is a folder under fonts/ holding unmodified OTFs from its release
# beside its license, which stays in the repo. install.sh sources this file and
# calls install_fonts.

# Where Windows keeps the per-user font list. The test points this at a scratch
# key, so a test run never touches the real one.
FONT_REG_KEY="${FONT_REG_KEY:-HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts}"

# install_fonts <macos|windows|other>: copy each font into the user's font
# folder when it differs, then do what that platform needs to load it.
install_fonts() {
  local platform=$1 dest src name target copied=0
  case "$platform" in
    macos) dest="$HOME/Library/Fonts" ;;
    windows) dest="$(cygpath -u "$LOCALAPPDATA")/Microsoft/Windows/Fonts" ;;
    *) dest="${XDG_DATA_HOME:-$HOME/.local/share}/fonts/dotfiles" ;;
  esac
  mkdir -p "$dest"
  for src in "$DOTFILES"/fonts/*/*.otf; do
    [ -f "$src" ] || continue
    name="$(basename "$src")"
    target="$dest/$name"
    # Windows keeps every registered font file open for the whole session, so
    # a new version can't overwrite the old file. Each version gets its own
    # name from its checksum instead, and the registry points at the newest.
    if [ "$platform" = windows ]; then
      target="$dest/${name%.otf}-$(cksum < "$src" | cut -d' ' -f1).otf"
    fi
    if cmp -s "$src" "$target"; then
      printf "  OK    %s\n" "$target"
    elif cp "$src" "$target" 2>/dev/null; then
      printf "  COPY  %s -> %s\n" "$target" "${src#"$DOTFILES"/}"
      copied=1
    else
      printf "  WARN  %s not copied: the copy failed, so the old version stays\n" "$target"
      continue
    fi
    [ "$platform" = windows ] || continue
    # A file in the Windows folder alone isn't loaded; the per-user list is
    # what Windows reads at sign-in. Registered every run, so a lost entry
    # comes back. MSYS_NO_PATHCONV keeps Git Bash from turning /v and the
    # other switches into paths.
    if ! MSYS_NO_PATHCONV=1 reg add "$FONT_REG_KEY" /v "${name%.otf} (OpenType)" /t REG_SZ /d "$(cygpath -w "$target")" /f >/dev/null 2>&1; then
      printf "  WARN  %s not registered with Windows: reg add failed\n" "$name"
      continue
    fi
    # An older version stays open until the next sign-in, so its delete fails
    # quietly until a run after that.
    for old in "$dest/${name%.otf}"-*.otf; do
      [ "$old" = "$target" ] || rm -f "$old" 2>/dev/null || true
    done
  done
  if [ "$copied" = 1 ]; then
    case "$platform" in
      windows) printf "  NOTE  apps may not list a new font until the next sign-in\n" ;;
      other) if command -v fc-cache >/dev/null 2>&1; then fc-cache -f "$dest" >/dev/null 2>&1 || true; fi ;;
    esac
  fi
}
