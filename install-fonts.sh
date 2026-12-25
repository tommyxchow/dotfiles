# The fonts this repo sets as defaults, installed for the current user, so no
# admin rights are needed: Figtree, the sans serif, Allo and three serifs, for
# Herdr and the docs read in it, Nordwand Mono, the mono, and Symbols Nerd Font, the icons VS Code
# falls back to. Each family is a folder under fonts/ holding OTF or TTF files
# from its release beside its license, which stays in the repo. They're unmodified
# but for Allo's, which fonts/allo-tt/build-allo-tt.py converts.
# install.sh sources this file and calls install_fonts.

# Where Windows keeps the per-user font list. The test points this at a scratch
# key, so a test run never touches the real one.
FONT_REG_KEY="${FONT_REG_KEY:-HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts}"

# On a Mac the bold cut Literata lost would still be the one a doc's bold words get, since Herdr takes what's nearest to 700. These very
# files came from here, but you can have installed the same ones, so they're set aside rather than deleted. The test adds its own.
SET_ASIDE_FONTS="Literata-Bold.ttf 1988607164
Literata-BoldItalic.ttf 1952097599"

# install_fonts <macos|windows|other>: copy each font into the user's font
# folder when it differs, then do what that platform needs to load it.
install_fonts() {
  local platform=$1 dest aside src name stem ext sum kind target copied=0 file size sums="|" was="|" on_windows known
  local srcs=() targets=() there=()
  case "$platform" in
    macos) dest="$HOME/Library/Fonts" ;;
    windows) dest="$(cygpath -u "$LOCALAPPDATA")/Microsoft/Windows/Fonts" ;;
    *) dest="${XDG_DATA_HOME:-$HOME/.local/share}/fonts/dotfiles" ;;
  esac
  mkdir -p "$dest"
  # Every font's checksum from one program, and what Windows has registered from another: starting four for each font
  # was a quarter of an install on a busy PC.
  for src in "$DOTFILES"/fonts/*/*.otf "$DOTFILES"/fonts/*/*.ttf; do
    if [ -f "$src" ]; then srcs+=("$src"); fi
  done
  [ "${#srcs[@]}" -gt 0 ] || return 0
  while read -r sum size file; do sums="$sums$file $sum $size|"; done < <(cksum "${srcs[@]}")
  for src in "${srcs[@]}"; do
    name="${src##*/}"
    target="$dest/$name"
    # Windows keeps every registered font file open for the whole session, so
    # a new version can't overwrite the old file. Each version gets its own
    # name from its checksum instead, and the registry points at the newest.
    if [ "$platform" = windows ]; then
      sum="${sums#*"|$src "}"
      target="$dest/${name%.*}-${sum%% *}.${name##*.}"
    fi
    targets+=("$target")
    if [ -f "$target" ]; then there+=("$target"); fi
  done
  if [ "${#there[@]}" -gt 0 ]; then
    while read -r sum size file; do was="$was$file $sum $size|"; done < <(cksum "${there[@]}")
  fi
  if [ "$platform" = windows ]; then
    on_windows="$(cygpath -w "$dest")"
    known="$(MSYS_NO_PATHCONV=1 reg query "$FONT_REG_KEY" 2>/dev/null | tr -d '\r')"$'\n' || known=""
  fi
  for src in "${srcs[@]}"; do
    target="${targets[0]}"
    targets=("${targets[@]:1}")
    name="${src##*/}"
    stem="${name%.*}"
    ext="${name##*.}"
    sum="${sums#*"|$src "}"
    if case "$was" in *"|$target ${sum%%|*}|"*) ;; *) false ;; esac; then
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
    # what Windows reads at sign-in. Looked at every run, so a lost entry
    # comes back. MSYS_NO_PATHCONV keeps Git Bash from turning /v and the
    # other switches into paths.
    kind=OpenType
    [ "$ext" = ttf ] && kind=TrueType
    if case "$known" in *"    $stem ($kind)    REG_SZ    $on_windows\\${target##*/}"$'\n'*) false ;; esac &&
      ! MSYS_NO_PATHCONV=1 reg add "$FONT_REG_KEY" /v "$stem ($kind)" /t REG_SZ /d "$on_windows\\${target##*/}" /f >/dev/null 2>&1; then
      printf "  WARN  %s not registered with Windows: reg add failed\n" "$name"
      continue
    fi
    # An older version stays open until the next sign-in, so its delete fails
    # quietly until a run after that.
    for old in "$dest/$stem"-*."$ext"; do
      # Only a name that ends in the file's own checksum is one this script gave.
      [ -f "$old" ] && [ "$old" != "$target" ] || continue
      sum="$(cksum < "$old")"
      [ "$old" = "$dest/$stem-${sum%% *}.$ext" ] || continue
      rm -f "$old" 2>/dev/null || true
    done
  done
  # The serifs and the cuts of them dropped in December 2026. Only a name that ends in the file's
  # own checksum is one this script gave. macOS and Linux keep theirs, since a
  # copy there can be your own, but for SET_ASIDE_FONTS.
  if [ "$platform" = windows ]; then
    for old in "$dest"/Libron_H-*-[0-9]*.ttf "$dest"/Platypi-*-[0-9]*.ttf \
      "$dest"/Literata-Bold{,Italic}-[0-9]*.ttf "$dest"/SourceSerif4-{Regular,Italic,BoldItalic}-[0-9]*.ttf; do
      [ -f "$old" ] || continue
      stem="$(basename "$old" .ttf)"
      sum="$(cksum < "$old")"
      [ "${stem##*-}" = "${sum%% *}" ] || continue
      MSYS_NO_PATHCONV=1 reg delete "$FONT_REG_KEY" /v "${stem%-*} (TrueType)" /f >/dev/null 2>&1 || true
      rm -f "$old" 2>/dev/null || true
    done
  fi
  if [ "$platform" = macos ]; then
    aside="$HOME/.local/state/dotfiles/fonts"
    while read -r name sum; do
      target="$dest/$name"
      [ -f "$target" ] && [ "$(cksum < "$target" | cut -d' ' -f1)" = "$sum" ] || continue
      if mkdir -p "$aside" && mv "$target" "$aside/$name"; then
        printf "  BAK   %s -> %s\n" "$target" "$aside/$name"
      else
        printf "  WARN  %s not set aside, so bold words in docs stay heavier\n" "$target"
      fi
    done <<< "$SET_ASIDE_FONTS"
  fi
  if [ "$copied" = 1 ]; then
    case "$platform" in
      windows) printf "  NOTE  apps may not list a new font until the next sign-in\n" ;;
      other) if command -v fc-cache >/dev/null 2>&1; then fc-cache -f "$dest" >/dev/null 2>&1 || true; fi ;;
    esac
  fi
}
