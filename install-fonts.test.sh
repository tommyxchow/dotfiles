#!/usr/bin/env bash
# Tests for install-fonts.sh. Run: bash install-fonts.test.sh
# Each case runs install_fonts against a fake repo and a scratch home, with a
# stub fc-cache on PATH, and checks the lines it prints and the files it
# leaves. On Windows the registry case writes to a scratch key and deletes it.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
test_key='HKCU\Software\dotfiles-install-fonts-test'
cleanup() {
  rm -rf "$tmp"
  if [ "$platform" = windows ]; then
    MSYS_NO_PATHCONV=1 reg delete "$test_key" /f >/dev/null 2>&1
  fi
}
trap cleanup EXIT
failed=0

case "$(uname -s)" in
  Darwin) platform=macos ;;
  MINGW*|MSYS*|CYGWIN*) platform=windows ;;
  *) platform=other ;;
esac

DOTFILES="$tmp/repo"
mkdir -p "$DOTFILES/fonts/sans" "$DOTFILES/fonts/mono" "$DOTFILES/fonts/icons" "$tmp/bin"
printf 'sans\n' > "$DOTFILES/fonts/sans/Demo-Regular.otf"
printf 'license\n' > "$DOTFILES/fonts/sans/OFL.txt"
printf 'mono\n' > "$DOTFILES/fonts/mono/DemoMono-Regular.otf"
printf 'icons\n' > "$DOTFILES/fonts/icons/DemoIcons-Regular.ttf"
printf '#!/bin/sh\necho "$@" >> "%s"\n' "$tmp/fc-cache.log" > "$tmp/bin/fc-cache"
chmod +x "$tmp/bin/fc-cache"

FONT_REG_KEY="$test_key\\Fonts"
. "$here/install-fonts.sh"

# run <platform>: one install into the scratch home, printing its lines.
run() {
  (
    HOME="$tmp/home"
    unset XDG_DATA_HOME
    LOCALAPPDATA="$tmp/local"
    [ "$platform" = windows ] && LOCALAPPDATA="$(cygpath -w "$tmp/local")"
    PATH="$tmp/bin:$PATH"
    install_fonts "$1"
  )
}

# check <condition result> <what the case shows> <output>
check() {
  if [ "$1" != 0 ]; then
    echo "FAIL  $2; got:"
    printf '%s\n' "$3" | sed 's/^/        /'
    failed=1
  fi
}

(
  tmp="$tmp/serif-test"
  mkdir -p "$tmp/bin"
  printf '#!/bin/sh\nexit 0\n' > "$tmp/bin/fc-cache"
  chmod +x "$tmp/bin/fc-cache"
  DOTFILES="$tmp/serif-repo"
  mkdir -p "$DOTFILES/herdr-app/shared" "$DOTFILES/fonts/old" "$DOTFILES/fonts/next" "$DOTFILES/fonts/allo-tt"
  printf 'gone\n' > "$DOTFILES/fonts/old/Old.ttf"
  printf 'kept\n' > "$DOTFILES/fonts/next/Next.ttf"
  printf 'ui\n' > "$DOTFILES/fonts/allo-tt/Ui.ttf"
  printf 'export const SERIFS = [{ folder: "next" }];\n' > "$DOTFILES/herdr-app/shared/serifs.js"
  copied="$(run other)"
  case "$copied" in *Old.ttf*) exit 1 ;; esac
  printf '%s' "$copied" | grep -q 'Next.ttf' || exit 1
  printf 'export const SERIFS = [];\n' > "$DOTFILES/herdr-app/shared/serifs.js"
  case "$(run other)" in *Next.ttf*|*Old.ttf*) exit 1 ;; *Ui.ttf*) exit 0 ;; *) exit 1 ;; esac
)
check $? "the same list controls new serif installs, down to none" ""
linux_dir="$tmp/home/.local/share/fonts/dotfiles"
first="$(run other)"
printf '%s\n' "$first" | grep -qF "COPY  $linux_dir/Demo-Regular.otf -> fonts/sans/Demo-Regular.otf"
check $? "the first run copies each font into the user's font folder" "$first"
[ -f "$linux_dir/DemoMono-Regular.otf" ]
check $? "every family folder under fonts/ is installed" "$first"
printf '%s\n' "$first" | grep -qF "COPY  $linux_dir/DemoIcons-Regular.ttf -> fonts/icons/DemoIcons-Regular.ttf"
check $? "a TrueType font is installed like an OpenType one" "$first"
[ ! -e "$linux_dir/OFL.txt" ]
check $? "only font files are copied, not the license beside them" "$first"
[ "$(grep -c . "$tmp/fc-cache.log" 2>/dev/null)" = 1 ]
check $? "a run that copied a font refreshes the font cache once" "$first"

second="$(run other)"
! printf '%s\n' "$second" | grep -q 'COPY'
check $? "a second run with nothing changed copies nothing" "$second"
printf '%s\n' "$second" | grep -qxF "  OK    $linux_dir/Demo-Regular.otf"
check $? "a font already in place prints OK" "$second"
[ "$(grep -c . "$tmp/fc-cache.log")" = 1 ]
check $? "a run that copied nothing leaves the font cache alone" "$second"

printf 'sans v2\n' > "$DOTFILES/fonts/sans/Demo-Regular.otf"
third="$(run other)"
printf '%s\n' "$third" | grep -qF "COPY  $linux_dir/Demo-Regular.otf"
check $? "a font that changed in the repo is copied again" "$third"
cmp -s "$DOTFILES/fonts/sans/Demo-Regular.otf" "$linux_dir/Demo-Regular.otf"
check $? "the copy matches the repo's new file" "$third"

printf 'sans v3\n' > "$DOTFILES/fonts/sans/Demo-Regular.otf"
locked="$(cp() { return 1; }; run other)"
printf '%s\n' "$locked" | grep -qxF "  WARN  $linux_dir/Demo-Regular.otf not copied: the copy failed, so the old version stays"
check $? "a font that can't be copied gives a WARN" "$locked"
printf '%s\n' "$locked" | grep -qxF "  OK    $linux_dir/DemoMono-Regular.otf"
check $? "a failed copy doesn't stop the fonts after it" "$locked"

mac="$(run macos)"
printf '%s\n' "$mac" | grep -qF "COPY  $tmp/home/Library/Fonts/Demo-Regular.otf"
check $? "macOS installs into the user's Library/Fonts" "$mac"

fonts="$tmp/home/Library/Fonts" aside="$tmp/home/.local/state/dotfiles/fonts"
printf 'ours\n' > "$fonts/Left-Bold.ttf"
printf 'your own\n' > "$fonts/Left-BoldItalic.ttf"
ours="$(cksum < "$fonts/Left-Bold.ttf" | cut -d' ' -f1)"
for name in IBMPlexSerif-Regular.ttf SourceSerif4-Bold.ttf; do
  printf 'ours\n' > "$fonts/$name"
done
mac="$(
  SET_ASIDE_FONTS="$(printf '%s\n' "$SET_ASIDE_FONTS" | sed "s/ [0-9]*$/ $ours/")"
  WINDOWS_ONLY_FONTS="$(printf '%s\n' "$WINDOWS_ONLY_FONTS" | sed "s/ [0-9]*$/ $ours/")"
  run macos
)"
[ -f "$fonts/IBMPlexSerif-Regular.ttf" ] && [ -f "$fonts/SourceSerif4-Bold.ttf" ]
check $? "even matching Plex and Source files can be the user's own on a Mac" "$mac"
mac="$(SET_ASIDE_FONTS="Left-Bold.ttf $ours"$'\n'"Left-BoldItalic.ttf $ours"$'\n'"Left-Gone.ttf $ours"; run macos)"
[ ! -e "$fonts/Left-Bold.ttf" ] && [ "$(cat "$aside/Left-Bold.ttf")" = ours ] && [ -f "$fonts/Left-BoldItalic.ttf" ]
check $? "a cut that left is set aside on a Mac when it's the very file from here, and one of your own stays" "$mac"
printf '%s\n' "$mac" | grep -qxF "  BAK   $fonts/Left-Bold.ttf -> $aside/Left-Bold.ttf"
check $? "and the install says where it went" "$mac"

if [ "$platform" = windows ]; then
  win_dir="$tmp/local/Microsoft/Windows/Fonts"
  # The file name Windows gets for the repo's current version of a font.
  versioned() { printf '%s/%s-%s.%s' "$win_dir" "$1" "$(cksum < "$DOTFILES/fonts/$2/$1.${3:-otf}" | cut -d' ' -f1)" "${3:-otf}"; }
  registered() { MSYS_NO_PATHCONV=1 reg query "$FONT_REG_KEY" /v "$1 (${2:-OpenType})" 2>&1; }

  win="$(run windows)"
  v1="$(versioned Demo-Regular sans)"
  printf '%s\n' "$win" | grep -qF "COPY  $v1 -> fonts/sans/Demo-Regular.otf"
  check $? "Windows installs into the per-user Fonts folder under a name for this version" "$win"
  value="$(registered Demo-Regular)"
  printf '%s\n' "$value" | grep -qF "$(cygpath -w "$v1")"
  check $? "each font is registered with its Windows path" "$value"
  value="$(registered DemoIcons-Regular TrueType)"
  printf '%s\n' "$value" | grep -qF "$(cygpath -w "$(versioned DemoIcons-Regular icons ttf)")"
  check $? "a TrueType font is registered as TrueType, keeping its extension" "$value"
  t1="$(versioned DemoIcons-Regular icons ttf)"
  printf '%s\n' "$win" | grep -qxF "  NOTE  apps may not list a new font until the next sign-in"
  check $? "a Windows run that copied a font says when apps see it" "$win"
  ! printf '%s\n' "$win" | grep -q 'WARN'
  check $? "a Windows run with nothing failing has no WARN" "$win"

  # Windows can lose an entry, or have one that names another file, with every font file still there.
  MSYS_NO_PATHCONV=1 reg delete "$FONT_REG_KEY" /v "Demo-Regular (OpenType)" /f >/dev/null
  MSYS_NO_PATHCONV=1 reg add "$FONT_REG_KEY" /v "DemoMono-Regular (OpenType)" /t REG_SZ /d 'C:\old.otf' /f >/dev/null
  again="$(run windows)"
  [ "$(printf '%s\n' "$again" | grep -c '^  OK    ')" = 3 ] && ! printf '%s\n' "$again" | grep -q 'COPY'
  check $? "a second Windows run copies nothing" "$again"
  registered Demo-Regular | grep -qF "$(cygpath -w "$v1")" && registered DemoMono-Regular | grep -qF "$(cygpath -w "$(versioned DemoMono-Regular mono)")"
  check $? "and puts back a registration that's gone or names another file" "$(registered Demo-Regular) $(registered DemoMono-Regular)"

  printf 'sans v4\n' > "$DOTFILES/fonts/sans/Demo-Regular.otf"
  printf 'icons v2\n' > "$DOTFILES/fonts/icons/DemoIcons-Regular.ttf"
  # A dropped serif as an earlier install left it, and two of the same family installed by hand.
  sum="$(printf 'font\n' | cksum | cut -d' ' -f1)"
  printf 'font\n' | tee "$win_dir/Libron_H-Bold-$sum.ttf" "$win_dir/Platypi-BoldItalic-$sum.ttf" "$win_dir/Platypi-Bold.ttf" "$win_dir/Platypi-Medium-500.ttf" >/dev/null
  MSYS_NO_PATHCONV=1 reg add "$FONT_REG_KEY" /v "Platypi-BoldItalic (TrueType)" /t REG_SZ /d x /f >/dev/null
  for stem in Left-Regular Left-Italic; do
    printf 'font\n' > "$win_dir/$stem-$sum.ttf"
    SET_ASIDE_FONTS="$SET_ASIDE_FONTS"$'\n'"$stem.ttf $sum"
  done
  MSYS_NO_PATHCONV=1 reg add "$FONT_REG_KEY" /v "Left-Regular (TrueType)" /t REG_SZ /d "$(cygpath -w "$win_dir/Left-Regular-$sum.ttf")" /f >/dev/null
  MSYS_NO_PATHCONV=1 reg add "$FONT_REG_KEY" /v "Left-Italic (TrueType)" /t REG_SZ /d 'C:\other.ttf' /f >/dev/null
  printf 'mine\n' >"$win_dir/Demo-Regular-mine.otf"
  win2="$(run windows)"
  v2="$(versioned Demo-Regular sans)"
  [ "$v1" != "$v2" ] && [ -f "$v2" ]
  check $? "a new version of a font gets a new file, since Windows keeps the old one open" "$win2"
  value="$(registered Demo-Regular)"
  printf '%s\n' "$value" | grep -qF "$(cygpath -w "$v2")"
  check $? "the registry points at the newest version" "$value"
  [ ! -e "$v1" ]
  check $? "the old version is removed once nothing holds it open" "$win2"
  [ -f "$win_dir/Demo-Regular-mine.otf" ]
  check $? "a font of your own whose name starts the same stays" "$(ls "$win_dir")"
  [ ! -e "$win_dir/Libron_H-Bold-$sum.ttf" ] && [ ! -e "$win_dir/Platypi-BoldItalic-$sum.ttf" ] && [ -f "$win_dir/Platypi-Bold.ttf" ] && [ -f "$win_dir/Platypi-Medium-500.ttf" ] && ! registered Platypi-BoldItalic TrueType >/dev/null
  check $? "a dropped serif goes with its registration, and your own copies of it stay" "$(ls "$win_dir")"
  [ ! -e "$win_dir/Left-Regular-$sum.ttf" ] && [ -f "$aside/Left-Regular-$sum.ttf" ] && ! registered Left-Regular TrueType >/dev/null
  check $? "Windows sets aside a retired font and removes its own registration" "$win2"
  registered Left-Italic TrueType | grep -qF 'C:\other.ttf'
  check $? "a registration pointing at a different file survives" "$win2"
  t2="$(versioned DemoIcons-Regular icons ttf)"
  value="$(registered DemoIcons-Regular TrueType)"
  [ ! -e "$t1" ] && [ -f "$t2" ] && printf '%s\n' "$value" | grep -qF "$(cygpath -w "$t2")"
  check $? "a new TrueType version replaces the old one too" "$win2 $value"
fi

[ "$failed" = 0 ] && echo "install-fonts: all cases pass"
exit "$failed"
