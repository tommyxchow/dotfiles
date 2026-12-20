#!/usr/bin/env bash
# Tests for install-mods.sh. Run: bash herdr-app/install-mods.test.sh
# Each case runs copy_herdr_app_mods against a fake repo and a scratch app
# folder, with a stub herdr-app on PATH, and checks the lines it prints.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failed=0

DOTFILES="$tmp/repo"
HERDR_APP_DIR="$tmp/app"
link() { :; }
. "$here/install-mods.sh"

mod="$DOTFILES/herdr-app/mods/demo"
mkdir -p "$mod" "$DOTFILES/herdr-app/shared" "$DOTFILES/herdr-app/themes" "$HERDR_APP_DIR/layouts"
printf '{ "name": "demo", "version": "0.1.21" }\n' > "$mod/mod.json"
printf 'export default {};\n' > "$mod/main.js"
printf 'test\n' > "$mod/main.test.mjs"
printf '{}\n' > "$DOTFILES/herdr-app/themes/demo.json"
mkdir -p "$DOTFILES/fonts/figtree"
printf 'font\n' > "$DOTFILES/fonts/figtree/Demo-Regular.ttf"
printf 'license\n' > "$DOTFILES/fonts/figtree/OFL.txt"
mkdir -p "$DOTFILES/fonts/libron"
printf 'font\n' > "$DOTFILES/fonts/libron/Reading-Regular.ttf"
mkdir -p "$DOTFILES/fonts/allo-tt"
printf 'font\n' > "$DOTFILES/fonts/allo-tt/Sans-Regular.ttf"
# What an older Herdr's check left in the repo's mod folder, which git ignores.
printf '// gpui-shell 0.7.0\n' > "$mod/gpui-kit.d.ts"
printf '{ "old": true }\n' > "$mod/jsconfig.json"

# The real check rewrites gpui-kit.d.ts for its own version on every run and
# writes jsconfig.json only when the folder has none.
mkdir -p "$tmp/bin"
cat > "$tmp/bin/herdr-app" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  --version) echo "herdr-app 0.1.21" ;;
  check)
    printf '// gpui-shell 0.7.1\n' > "$2/gpui-kit.d.ts"
    [ -f "$2/jsconfig.json" ] || printf '{ "new": true }\n' > "$2/jsconfig.json"
    ;;
esac
EOF
chmod +x "$tmp/bin/herdr-app"

run() { (PATH="$tmp/bin:$PATH" copy_herdr_app_mods 2>&1); }

first="$(run)"
second="$(run)"

# A file that moved from a mod to shared/ leaves no old copy installed.
mkdir -p "$DOTFILES/herdr-app/mods/tc-side" "$HERDR_APP_DIR/mods/tc-side"
cp "$mod"/mod.json "$mod"/main.js "$DOTFILES/herdr-app/mods/tc-side/"
printf 'old\n' > "$HERDR_APP_DIR/mods/tc-side/lines.js"
moved="$(run)"
if [ -e "$HERDR_APP_DIR/mods/tc-side/lines.js" ]; then
  echo "FAIL  the sidebar's old lines.js is removed once it lives in shared/; got:"
  printf '%s\n' "$moved" | sed 's/^/        /'
  failed=1
fi

if ! printf '%s\n' "$first" | grep -qF "COPY  $HERDR_APP_DIR/mods/demo/main.js"; then
  echo "FAIL  the first run copies the mod's own files; got:"
  printf '%s\n' "$first" | sed 's/^/        /'
  failed=1
fi
# Herdr docks a folder it meets without its mod.json at the side of the layout.
order="$(printf '%s\n' "$first" | sed -n 's|^  COPY  .*/mods/demo/\([^ ]*\) .*|\1|p' | tr '\n' ' ')"
case "$order" in
  "mod.json "*"main.js ") ;;
  *)
    echo "FAIL  mod.json is copied first and main.js last; got: $order"
    failed=1
    ;;
esac
if printf '%s\n' "$first" | grep -E 'COPY .*(gpui-kit\.d\.ts|jsconfig\.json)'; then
  echo "FAIL  the repo's stale Herdr typings are copied into the installed mod"
  failed=1
fi
if [ "$(cat "$HERDR_APP_DIR/mods/demo/gpui-kit.d.ts")" != "// gpui-shell 0.7.1" ]; then
  echo "FAIL  the installed mod keeps the typings its own Herdr wrote"
  failed=1
fi
if printf '%s\n' "$second" | grep -E 'COPY .*/mods/'; then
  echo "FAIL  a second run with nothing changed copies mod files again"
  failed=1
fi
if [ -e "$HERDR_APP_DIR/mods/demo/main.test.mjs" ]; then
  echo "FAIL  a mod's Node tests stay in the repo"
  failed=1
fi
if ! printf '%s\n' "$first" | grep -qF "COPY  $HERDR_APP_DIR/fonts/Demo-Regular.ttf"; then
  echo "FAIL  the first run copies the UI font into the app's fonts/ folder"
  failed=1
fi
for font in Reading Sans; do
  if ! printf '%s\n' "$first" | grep -qF "COPY  $HERDR_APP_DIR/fonts/$font-Regular.ttf"; then
    echo "FAIL  the first run copies the Docs reading fonts into the app's fonts/ folder ($font)"
    failed=1
  fi
done
if [ -e "$HERDR_APP_DIR/fonts/OFL.txt" ]; then
  echo "FAIL  only font files go into the app's fonts/ folder"
  failed=1
fi
if printf '%s\n' "$second" | grep -E 'COPY .*/fonts/'; then
  echo "FAIL  a second run with nothing changed copies the fonts again"
  failed=1
fi

[ "$failed" = 0 ] && echo "ok"
exit "$failed"
