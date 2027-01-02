#!/usr/bin/env bash
# Tests for install-mods.sh. Run: bash herdr-app/install-mods.test.sh
# Each case runs copy_herdr_app_mods against a fake repo and a scratch app
# folder, with a stub herdr-app on PATH, and checks the lines it prints.
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

DOTFILES="$tmp/repo"
HERDR_APP_DIR="$tmp/app"
link() { :; }
. "$here/install-mods.sh"

mod="$DOTFILES/herdr-app/mods/demo"
mkdir -p "$mod" "$DOTFILES/herdr-app/shared" "$DOTFILES/herdr-app/themes" "$HERDR_APP_DIR/layouts"
cp "$here/fresh-engine.mjs" "$DOTFILES/herdr-app/"
printf '{ "name": "demo", "version": "0.1.21" }\n' > "$mod/mod.json"
printf 'export default {};\n' > "$mod/main.js"
printf 'test\n' > "$mod/main.test.mjs"
printf '{}\n' > "$DOTFILES/herdr-app/themes/demo.json"
# The real list, so a serif added to it is one the installer finds.
cp "$here/shared/serifs.js" "$DOTFILES/herdr-app/shared/serifs.js"
cp "$here/shared/look.js" "$DOTFILES/herdr-app/shared/look.js"
serifs="$(node --input-type=module -e 'import { pathToFileURL } from "node:url"; const { SERIFS } = await import(pathToFileURL(process.argv[1])); console.log(SERIFS.map((s) => s.folder).join(" "))' "$here/shared/serifs.js")"
for folder in $serifs; do
  mkdir -p "$DOTFILES/fonts/$folder"
  printf 'font\n' > "$DOTFILES/fonts/$folder/$folder-Regular.ttf"
  printf 'title\n' > "$DOTFILES/fonts/$folder/$folder-Light.ttf"
done
mkdir -p "$DOTFILES/fonts/allo-tt" "$DOTFILES/fonts/departure-mono"
printf 'font\n' | tee "$DOTFILES/fonts/allo-tt/Demo-Regular.ttf" > "$DOTFILES/fonts/departure-mono/Pixels-Regular.ttf"
printf 'license\n' > "$DOTFILES/fonts/allo-tt/OFL.txt"
# What an older Herdr's check left in the repo's mod folder, which git ignores.
printf '// gpui-shell 0.7.0\n' > "$mod/gpui-kit.d.ts"
printf '{ "old": true }\n' > "$mod/jsconfig.json"

# The real check rewrites gpui-kit.d.ts for its own version on every run and
# writes jsconfig.json only when the folder has none.
mkdir -p "$tmp/bin"
cat > "$tmp/bin/herdr-app" <<'EOF'
#!/bin/bash
case "$1" in
  --version) echo "herdr-app 0.1.21" ;;
  check)
    if [ -n "${CHECK_LOG:-}" ]; then
      echo "${2##*/}" >> "$CHECK_LOG"
      case "${CHECK_FAIL:-}" in
        once) [ -e "$CHECK_LOG.once" ] || { touch "$CHECK_LOG.once"; exit 1; } ;;
        always) echo "couldn't load"; exit 1 ;;
        warns) echo "WARN  timer" ;;
      esac
    fi
    # The real one can't read a pattern like this.
    if grep -qs '(?i:' "$2/shared/custom.js"; then exit 1; fi
    printf '// gpui-shell 0.7.1\n' > "$2/gpui-kit.d.ts"
    [ -f "$2/jsconfig.json" ] || printf '{ "new": true }\n' > "$2/jsconfig.json"
    ;;
esac
EOF
chmod +x "$tmp/bin/herdr-app"

run() { (PATH="$tmp/bin:$PATH" copy_herdr_app_mods 2>&1); }

# A Mac runs one check at a time. Even its retry finishes before the next one starts.
(
  export CHECK_LOG="$tmp/checks" PLATFORM=macos HERDR_APP_DIR="$tmp/mac"
  mkdir -p "$DOTFILES/herdr-app/mods/second"
  cp "$mod/"{main.js,mod.json} "$DOTFILES/herdr-app/mods/second/"
  trap 'rm -r "$DOTFILES/herdr-app/mods/second"' EXIT
  out="$(CHECK_FAIL=once run)"
  [ "$(cat "$CHECK_LOG")" = $'demo\ndemo\nsecond' ] && [[ $out == *"CHECK demo"*"CHECK second"* && $out != *"WARN  herdr-app check"* ]] || exit 1
  : > "$CHECK_LOG"
  out="$(CHECK_FAIL=always run)"
  [ "$(cat "$CHECK_LOG")" = $'demo\ndemo\nsecond\nsecond' ] && [[ $out == *"WARN  herdr-app check failed on demo:"*"couldn't load"* ]] || exit 1
) || { echo "FAIL  a Mac names each panel and retries once before warning"; failed=1; }

(
  export CHECK_LOG="$tmp/checked" HERDR_APP_DIR="$tmp/repeat" PATH="$tmp/bin:$PATH"
  mkdir -p "$DOTFILES/herdr-app/mods/second"
  cp "$mod/"{main.js,mod.json} "$DOTFILES/herdr-app/mods/second/"
  trap 'rm -r "$DOTFILES/herdr-app/mods/second"' EXIT
  check() {
    : > "$CHECK_LOG"
    begin_panel_checks && copy_herdr_app_mods >/dev/null 2>&1 && finish_panel_checks || exit 1
    got="$(sort "$CHECK_LOG" | tr '\n' ' ')"
    [ "$got" = "$1" ] || { echo "FAIL  expected checks '$1', got '$got'"; exit 1; }
  }
  check "demo second "
  check ""
  printf '// edited\n' >> "$DOTFILES/herdr-app/mods/second/main.js"
  CHECK_FAIL=warns check "second "
  check "second "
  printf '<svg/>\n' > "$DOTFILES/herdr-app/mods/second/icon.svg"
  check "second "
  touch -t 202001010000 "$tmp/bin/herdr-app"
  check "demo second "
  begin_panel_checks && copy_herdr_app_mods >/dev/null 2>&1 || exit 1 # interrupted before the installer finished
  check "demo second "
) || { echo "FAIL  reuse only clean checks with the same panel and Herdr after a finished install"; failed=1; }

# What a mod is made of is worked out in the background, and one that failed would leave the last mod's list in its place.
list="another mod's"
if read_into list "$tmp/never-made" 2>/dev/null; then echo "FAIL  a list that was never made stops the install"; failed=1; fi

mkdir -p "$HERDR_APP_DIR/fonts"
# One an earlier install put there, and a Platypi of your own.
printf 'font\n' | tee "$HERDR_APP_DIR/fonts/Dropped-Bold.ttf" "$HERDR_APP_DIR/fonts/Platypi-Bold.ttf" >/dev/null
mkdir -p "$HERDR_APP_DIR/themes"
printf 'theme\n' | tee "$HERDR_APP_DIR/themes/dropped.json" "$HERDR_APP_DIR/themes/flexoki-dark.json" >/dev/null
DROPPED_FILES="$DROPPED_FILES
fonts/Dropped-Bold.ttf $(printf 'font\n' | cksum | cut -d' ' -f1)
themes/dropped.json 1 $(printf 'theme\n' | cksum | cut -d' ' -f1)"
# Keep the shell tools on PATH but hide Node even on runners with it in /usr/bin.
bare="$tmp/no-node"
mkdir -p "$bare/layouts" "$bare/themes"
printf '{}\n' > "$bare/layouts/main.json"
printf 'theme\n' > "$bare/themes/dropped.json"
without_node="$(
  command() { if [ "$1 $2" = "-v node" ]; then return 1; fi; builtin command "$@"; }
  node() { return 127; }
  HERDR_APP_DIR="$bare" run
)"
if [ ! -f "$bare/themes/demo.json" ] || [ ! -f "$bare/fonts/Demo-Regular.ttf" ] ||
   [ -e "$bare/themes/dropped.json" ] || [[ $without_node != *"layout not written: node is not on PATH"*"shortcuts not set"* ]]; then
  echo "FAIL  without Node, themes, fonts, dropped files, layout and shortcuts still run: $without_node"
  failed=1
fi
for folder in $serifs; do
  if [ ! -f "$bare/fonts/$folder-Regular.ttf" ]; then echo "FAIL  missing $folder without Node"; failed=1; fi
  if ! cmp -s "$DOTFILES/fonts/$folder/$folder-Light.ttf" "$bare/fonts/$folder-Light.ttf"; then
    echo "FAIL  missing title for $folder without Node"
    failed=1
  fi
done
# An empty trial list stops installing the files even while their folders remain.
printf 'export const SERIFS = [];\n' > "$DOTFILES/herdr-app/shared/serifs.js"
mkdir -p "$tmp/sans/layouts"
HERDR_APP_DIR="$tmp/sans" run > "$tmp/sans.log"
if [ ! -f "$tmp/sans/fonts/Demo-Regular.ttf" ] || [ "$(find "$tmp/sans/fonts" -name '*.ttf' | wc -l)" -ne 2 ]; then
  echo "FAIL  only the interface and pixel fonts are installed with the last serif removed"
  failed=1
fi
cp "$here/shared/serifs.js" "$DOTFILES/herdr-app/shared/serifs.js"
# Herdr docks a mod folder it finds without its mod.json, so a new one mustn't be there while its files are put aside.
bare_mods() { for folder in "$HERDR_APP_DIR"/mods/*/; do [ ! -d "$folder" ] || [ -f "$folder/mod.json" ] || echo "$folder"; done; }
first="$(cp() { bare_mods >> "$tmp/bare"; command cp "$@"; }; run)"
if [ ! -e "$tmp/bare" ] || [ -s "$tmp/bare" ]; then
  echo "FAIL  a new mod's folder comes with its mod.json; without it: $(sort -u "$tmp/bare")"
  failed=1
fi
# Stopped halfway, as by a full disk. install.sh's own trap removes what `aside` names.
halfway="$(set -e; HERDR_APP_DIR="$tmp/half"; trap 'rm -rf ${aside:+"$aside"}' EXIT; cp() { return 1; }; PATH="$tmp/bin:$PATH"; copy_herdr_app_mods 2>&1)"
if [ -n "$(find "$tmp/half" -name '.install.*')" ] || ! grep -qF '${aside:+"$aside"}' "$here/../install.sh"; then
  echo "FAIL  an install that stops halfway leaves nothing put aside; got: $halfway"
  failed=1
fi
second="$(run)"

# An installed file goes once the repo has dropped or renamed it in that mod, and nothing else does. The repo here has had
# every file below but mine.js, and still has back.js, which it dropped once.
side="$DOTFILES/herdr-app/mods/tc-side" cloned="$DOTFILES/herdr-app/mods/cloned"
installed="$HERDR_APP_DIR/mods/tc-side"
mkdir -p "$side" "$cloned" "$installed" "$HERDR_APP_DIR/mods/cloned"
cp "$mod"/mod.json "$mod"/main.js "$side/"
for file in old.js was.js back.js gpui-kit.d.ts jsconfig.json badge.mjs; do printf '%s\n' "$file" > "$side/$file"; done
printf 'old\n' > "$cloned/old.js"
# Fails like a repo with no history, as a downloaded copy of it has none.
printf 'old\n' > "$installed/old.js"
bare="$(set -e; run)"
if [ $? != 0 ] || [ ! -e "$installed/old.js" ]; then
  echo "FAIL  with no Git history the install finishes and removes nothing; got:"
  printf '%s\n' "$bare" | sed 's/^/        /'
  failed=1
fi
# Without this machine's own Git settings, since a signing key or a hook it lacks would stop the commits.
repo_git() { GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 git -C "$DOTFILES" -c user.name=x -c user.email=x@example.test -c core.autocrlf=false "$@" >/dev/null 2>&1; }
repo_git init && repo_git add -A && repo_git commit -m one
cp "$side"/* "$installed/"
cp "$cloned"/* "$HERDR_APP_DIR/mods/cloned/"
printf 'mine\n' > "$installed/mine.js"
# A mod whose name would match the other's as a pattern, with a file of the same name that is not the repo's.
mkdir -p "$DOTFILES/herdr-app/mods/tc.side" "$HERDR_APP_DIR/mods/tc.side"
cp "$mod"/mod.json "$mod"/main.js "$DOTFILES/herdr-app/mods/tc.side/"
printf 'mine\n' > "$HERDR_APP_DIR/mods/tc.side/old.js"
mv "$side/was.js" "$side/now.js"
rm -r "$cloned"
for file in old.js back.js gpui-kit.d.ts jsconfig.json badge.mjs; do rm "$side/$file"; done
repo_git add -A && repo_git commit -m two
printf 'new\n' > "$side/back.js"
repo_git add -A && repo_git commit -m three
dropped="$(run)"
(
  export HERDR_APP_DIR="$tmp/says-which" PATH="$tmp/bin:$PATH"
  mkdir -p "$tmp/snapshot"
  snapshot_herdr_app "$tmp/snapshot" && copy_herdr_app_mods
  [ "$(cat "$HERDR_APP_DIR/commit.txt")" = "$(git -C "$DOTFILES" rev-parse HEAD)" ] || exit 1
  # Where the window has to be opened again first, no panel goes in, so it's still the one from before.
  echo before > "$HERDR_APP_DIR/commit.txt"
  echo old > "$HERDR_APP_DIR/mods/tc-side/main.js"
  node() { case "$*" in *--room*) return 3 ;; *) command node "$@" ;; esac; }
  mkdir -p "$tmp/snapshot-later"
  snapshot_herdr_app "$tmp/snapshot-later" && copy_herdr_app_mods
  [ "$(cat "$HERDR_APP_DIR/commit.txt")" = before ] && [ "$(cat "$HERDR_APP_DIR/mods/tc-side/main.js")" = old ]
) > "$tmp/which.log" 2>&1 || { echo "FAIL  Herdr's folder says which commit the panels are from: $(cat "$tmp/which.log")"; failed=1; }
for file in old.js was.js; do
  if [ -e "$installed/$file" ] || ! printf '%s\n' "$dropped" | grep -qF "PRUNE $installed/$file "; then
    echo "FAIL  $file is removed, and said so, once the repo drops it; got:"
    printf '%s\n' "$dropped" | sed 's/^/        /'
    failed=1
  fi
done
for file in tc-side/mine.js tc-side/back.js tc-side/main.js tc-side/gpui-kit.d.ts tc-side/jsconfig.json tc-side/badge.mjs tc.side/old.js cloned/old.js; do
  if [ ! -e "$HERDR_APP_DIR/mods/$file" ]; then
    echo "FAIL  $file stays: it isn't the repo's, or is still in use"
    failed=1
  fi
done
# Asked of the output, since the check writes its typings back.
if printf '%s\n' "$dropped" | grep -E 'PRUNE .*(gpui-kit\.d\.ts|jsconfig\.json)'; then
  echo "FAIL  Herdr's own typings are left alone"
  failed=1
fi
# A panel held back for a newer app still uses its old files. Its name can even look like two ready names.
(
  HERDR_APP_DIR="$tmp/partly-ready"
  for name in left right later 'left right'; do
    mkdir -p "$HERDR_APP_DIR/mods/$name"
    echo old > "$HERDR_APP_DIR/mods/$name/old.js"
  done
  prune_herdr_mod_files " left right" "herdr-app/mods/left/old.js
herdr-app/mods/right/old.js
herdr-app/mods/later/old.js
herdr-app/mods/left right/old.js" >/dev/null
  [ ! -e "$HERDR_APP_DIR/mods/left/old.js" ] && [ ! -e "$HERDR_APP_DIR/mods/right/old.js" ] &&
    [ -f "$HERDR_APP_DIR/mods/later/old.js" ] && [ -f "$HERDR_APP_DIR/mods/left right/old.js" ]
) || { echo "FAIL  only panels that went in lose obsolete files"; failed=1; }

# A Node helper can be the only user of a shared parser when installing without a bundle.
printf 'export const parse = () => true;\n' > "$DOTFILES/herdr-app/shared/parse.js"
printf 'import { parse } from "./shared/parse.js";\n' > "$side/check.mjs"
run >/dev/null
if [ ! -f "$installed/shared/parse.js" ]; then
  echo "FAIL  a Node helper needs its shared parser too"
  exit 1
fi
rm "$side/check.mjs"

# A shared file goes only once the main.js that asked for it has been replaced, since Herdr reloads on either.
printf 'export const one = 1;\n' > "$DOTFILES/herdr-app/shared/one.js"
printf 'import { one } from "./shared/one.js";\nexport default class { a = one; }\n' > "$side/main.js"
run >/dev/null
printf 'export default class {}\n' > "$side/main.js"
unshared="$(run | grep -E "tc-side/(main\.js|shared/one\.js)" | awk '{ print $1 }' | tr '\n' ' ')"
if [ "$unshared" != "COPY PRUNE " ] || [ -e "$installed/shared/one.js" ]; then
  echo "FAIL  a shared file a mod stopped using goes after its main.js is copied; got: $unshared"
  failed=1
fi

# Herdr can reload between any two copies, so a file is copied after what it imports: here a new one that sorts after
# its importer, a new export in one that was there, and the same two among the shared files.
side_repo() { printf '%s\n' "$2" > "$DOTFILES/herdr-app/$1"; }
side_repo shared/a-top.js 'export const top = 1;'
side_repo mods/tc-side/about.js 'export const about = 1;'
side_repo mods/tc-side/store.js 'export const store = 1;'
side_repo mods/tc-side/main.js 'import "./shared/a-top.js"; import "./about.js"; import "./store.js";'
run >/dev/null
side_repo shared/z-new.js 'export const fresh = 1;'
side_repo shared/a-top.js 'import { fresh } from "./z-new.js"; export const top = 2;'
side_repo mods/tc-side/tldr.js 'export const tldr = 1;'
side_repo mods/tc-side/store.js 'export const store = 2, more = 3;'
side_repo mods/tc-side/about.js 'import { tldr } from "./tldr.js"; import { more } from "./store.js"; export const about = 2;'
side_repo mods/tc-side/main.js 'import "./shared/a-top.js"; import "./about.js"; import "./store.js"; // 2'
# Every file that changes in a mod's folder reloads it, so they go in together, whatever the order they're put aside in.
# A move can still fail partway, as on a file some program holds open, so one file at a time it never leaves an import
# with no file. A move that stopped is this one cut short.
into_mod() {
  for last in "$@"; do :; done
  case "$last" in "$HERDR_APP_DIR"/mods/tc-side/*) echo "$tool" >> "$tmp/into" ;; *) command "$tool" "$@"; return ;; esac
  for each in "$@"; do
    case "$each" in -* | "$last") continue ;; esac
    command "$tool" -f "$each" "$last"
    (cd "$installed" && for want in $(grep -ohE '"\./[^"]+\.js"' ./*.js | tr -d '"' | sort -u); do [ -e "$want" ] || echo "$want after ${each##*/}"; done) >> "$tmp/missing"
  done
}
upgrade="$(cp() { tool=cp into_mod "$@"; }; mv() { tool=mv into_mod "$@"; }; run | sed -n 's|^  COPY  .*/mods/tc-side/\([^ ]*\) .*|\1|p' | tr '\n' ' ')"
into="$(tr '\n' ' ' < "$tmp/into")"
if [ "$into" != "mv mv mv " ] || ! cmp -s "$side/about.js" "$installed/about.js" || ! cmp -s "$DOTFILES/herdr-app/shared/z-new.js" "$installed/shared/z-new.js"; then
  echo "FAIL  a mod's changed files go in together: its shared ones, its own, then main.js; got: $into"
  failed=1
fi
# Two mods that changed: nothing of either goes in before both are ready, or the window would stop once for each.
side_repo mods/tc-side/about.js 'export const about = 21;'
printf 'export default { n: 21 };\n' > "$mod/main.js"
: > "$tmp/turns"
(cp() { echo cp >> "$tmp/turns"; command cp "$@"; }; mv() { echo mv >> "$tmp/turns"; command mv "$@"; }; run) >/dev/null
if [ "$(uniq "$tmp/turns" | tr '\n' ' ')" != "cp mv " ] || ! grep -q 21 "$HERDR_APP_DIR/mods/demo/main.js" || ! grep -q 21 "$installed/about.js"; then
  echo "FAIL  mods that changed go in together, once all are ready; got: $(tr '\n' ' ' < "$tmp/turns")"
  failed=1
fi
# A file some program holds open: mv says so, moves the others and fails.
side_repo mods/tc-side/about.js 'export const about = 3;'
side_repo mods/tc-side/main.js 'import "./about.js"; // 3'
(set -e; trap 'rm -rf ${aside:+"$aside"}' EXIT; mv() { for each in "$@"; do case "$each" in */tc-side/about.js) return 1 ;; esac; done; command mv "$@"; }; PATH="$tmp/bin:$PATH"; copy_herdr_app_mods) >/dev/null 2>&1
if grep -q '// 3' "$installed/main.js"; then
  echo "FAIL  the new main.js stays out when a file it imports couldn't be put in"
  failed=1
fi
run >/dev/null
grep -q '// 3' "$installed/main.js" || { echo "FAIL  and the next install puts both in"; failed=1; }
if [ -s "$tmp/missing" ]; then
  echo "FAIL  each file goes in after the ones it imports; not there yet: $(tr '\n' ',' < "$tmp/missing")"
  failed=1
fi
if [ -n "$(find "$HERDR_APP_DIR" -maxdepth 1 -name '.install.*')" ]; then
  echo "FAIL  nothing is left of what was put aside"
  failed=1
fi
for pair in "shared/z-new.js shared/a-top.js" "shared/a-top.js main.js" "tldr.js about.js" "store.js about.js" "about.js main.js"; do
  case " ${upgrade// /  }" in
    *" ${pair% *} "*" ${pair#* } "*) ;;
    *) echo "FAIL  an upgrade copies ${pair% *} before ${pair#* }, which imports it; got: $upgrade"; failed=1 ;;
  esac
done
# Two files that import each other can't both come first, and neither is left out or said twice.
side_repo mods/tc-side/tldr.js 'import { about } from "./about.js"; export const tldr = 2;'
loop="$(herdr_mod_files "$side" 2>&1 | sort | tr '\n' ' ')"
if [ "$loop" != "about.js back.js main.js mod.json now.js store.js tldr.js " ]; then
  echo "FAIL  files that import each other are listed once each; got: $loop"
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
for folder in $serifs; do
  printf '%s\n' "$first" | grep -qF "COPY  $HERDR_APP_DIR/fonts/$folder-Regular.ttf" && continue
  echo "FAIL  the first run copies the serif $folder into the app's fonts/ folder"
  failed=1
done
if [ -e "$HERDR_APP_DIR/fonts/Dropped-Bold.ttf" ] || [ ! -e "$HERDR_APP_DIR/fonts/Platypi-Bold.ttf" ]; then
  echo "FAIL  a dropped font leaves the app's fonts/ folder, and one of your own under such a name stays"
  failed=1
fi
if [ -e "$HERDR_APP_DIR/themes/dropped.json" ] || [ ! -e "$HERDR_APP_DIR/themes/flexoki-dark.json" ]; then
  echo "FAIL  a dropped theme leaves the app's themes/ folder, and one of your own under such a name stays"
  failed=1
fi
if [ -e "$HERDR_APP_DIR/fonts/OFL.txt" ]; then
  echo "FAIL  only font files go into the app's fonts/ folder"
  failed=1
fi
if printf '%s\n' "$second" | grep -E 'COPY .*/fonts/'; then
  echo "FAIL  a second run with nothing changed copies the fonts again"
  failed=1
fi

# The shortcuts: only once the mods are in, only the ones that are ours, and only once.
cp "$here/set-keys.mjs" "$DOTFILES/herdr-app/" && cp "$here/shared/search.js" "$here/shared/own-keys.js" "$DOTFILES/herdr-app/shared/"
keys="$HERDR_APP_DIR/keys.json"
missing="$(rm -f "$keys"; write_herdr_app_keys "")"
printf '{ "global": { "ctrl-shift-p": "app.palette", "ctrl-shift-l": "layout.switch", "f2": "tab.rename", "alt-1": "space.select:1" } }\n' > "$keys"
held="$(write_herdr_app_keys " tc-search")"
grep -q '"app.palette"' "$keys" || held="changed: $held"
set_once="$(write_herdr_app_keys "")"
twice="$(write_herdr_app_keys "")"
case "$missing|$held|$set_once|$twice" in
  "  WARN  "*"|  SKIP  "*"|  WRITE "*"|  OK    "*) ;;
  *)
    printf 'FAIL  the shortcut waits for the mods, is written once, and warns with no keys.json; got:\n%s\n%s\n%s\n%s\n' "$missing" "$held" "$set_once" "$twice"
    failed=1
    ;;
esac
if [ "$(tr -d ' \r\n' < "$keys")" != '{"global":{"ctrl-shift-p":"mod.open:tc-search","f2":"tab.rename","alt-1":"space.select:1"},"layout:tc":{"f2":"tc-tabs.rename-tab"}}' ]; then
  echo "FAIL  only the shortcuts for Herdr's list, for the next layout and for renaming change; got: $(cat "$keys")"
  failed=1
fi
printf 'not json\n' > "$keys"
broken="$(write_herdr_app_keys "" 2>/dev/null)"
case "$broken" in "  WARN  "*) ;; *) echo "FAIL  a keys.json that can't be read warns; got: $broken"; failed=1 ;; esac
if [ "$(cat "$keys")" != "not json" ] || [ -e "$keys.new" ]; then
  echo "FAIL  and is left as it was"
  failed=1
fi

# A copy's own custom.js goes where the shared one would, and one that can't be read leaves the panels as they were.
cp "$here/custom.mjs" "$here/make-layout.mjs" "$DOTFILES/herdr-app/" && cp "$here/shared/custom.js" "$here/shared/folded.js" "$DOTFILES/herdr-app/shared/"
printf '{ "id": "root", "children": [] }\n' > "$HERDR_APP_DIR/layouts/main.json"
printf 'import { CUSTOM } from "./shared/custom.js";\nexport default class { a = CUSTOM; }\n' > "$mod/main.js"
custom="$DOTFILES/herdr-app/custom.js" put="$HERDR_APP_DIR/mods/demo/shared/custom.js"
is_plain() { cmp -s "$put" "$here/shared/custom.js"; }
none="$(run)"
if ! is_plain || printf '%s\n' "$none" | grep -q 'custom\.js: '; then
  echo "FAIL  with no custom.js the panels get the plain one, and nothing is said"
  failed=1
fi
printf 'export default { kinds: [{ name: "Runbook", when: /runbook/i }], hide: { home: ["nope"] } };\n' > "$custom"
own="$(run)"
if ! grep -q '/runbook/i' "$put" || ! printf '%s\n' "$own" | grep -qF '  WARN  herdr-app/custom.js: hide.home has no "nope"'; then
  echo "FAIL  what custom.js says reaches the panels, and what it gets wrong is a WARN; got:"
  printf '%s\n' "$own" | sed 's/^/        /'
  failed=1
fi
if run | grep -q 'COPY .*/shared/custom\.js'; then
  echo "FAIL  a second run with the same custom.js copies it again"
  failed=1
fi
printf 'export default {\n  kinds: [\n};\n' > "$custom"
own="$(set -e; run)"
if [ $? != 0 ] || ! is_plain || ! printf '%s\n' "$own" | grep -q '  WARN  herdr-app/custom\.js: line 3: '; then
  echo "FAIL  a custom.js that can't be read leaves the plain one, and says which line; got:"
  printf '%s\n' "$own" | sed 's/^/        /'
  failed=1
fi
printf 'export default { kinds: [{ name: "Runbook", when: /(?i:runbook)/ }] };\n' > "$custom"
own="$(set -e; run)"
if [ $? != 0 ] || ! is_plain || ! printf '%s\n' "$own" | grep -q "  WARN  herdr-app/custom\.js: Herdr can't read a pattern"; then
  echo "FAIL  a pattern only Node can read leaves the plain one, and says so; got:"
  printf '%s\n' "$own" | sed 's/^/        /'
  failed=1
fi
rm -f "$custom"

# The font: ours on a new computer, and after that whatever was picked in Herdr, its "Default" too, which leaves no font there.
settings="$HERDR_APP_DIR/settings.json" tc="$HERDR_APP_DIR/layouts/tc.json"
(cd "$here" && node --input-type=module -e 'import { main } from "./test/herdr-layout.mjs"; console.log(JSON.stringify(main()))') > "$HERDR_APP_DIR/layouts/main.json"
# A running panel draws as soon as main.js changes. Its new fonts must already be in the window.
(
  set -e
  export HERDR_APP_DIR="$tmp/open"
  mkdir -p "$HERDR_APP_DIR/layouts"
  cp "$tmp/app/layouts/main.json" "$HERDR_APP_DIR/layouts/"
  run > "$tmp/open.log"
  cp "$HERDR_APP_DIR/layouts/tc.json" "$tmp/before-font" || exit 1
  printf 'a new section face\n' > "$DOTFILES/fonts/roboto-serif/TCSectionRS-Regular.ttf"
  printf 'export default { heading: "TC Section RS" };\n' > "$mod/main.js"
  mv() {
    if [[ "$*" == *"/demo/main.js "* && "${!#}" == "$HERDR_APP_DIR/mods/demo/" ]]; then
      if [ -f "$HERDR_APP_DIR/fonts/TCSectionRS-Regular.ttf" ] &&
        ! cmp -s "$tmp/before-font" "$HERDR_APP_DIR/layouts/tc.json"; then
        echo ready > "$tmp/font-at-reload"
      fi
    fi
    command mv "$@"
  }
  run >> "$tmp/open.log"
  test -s "$tmp/font-at-reload" || exit 1
  # With no changed fonts the same layout needn't reload.
  run > "$tmp/repeat.log"
  ! grep -q 'WRITE .*layouts/tc.json' "$tmp/repeat.log"
) || { echo "FAIL  a changed panel can ask for its new heading before the font arrives"; failed=1; }

# Stop after the only changed file reaches disk. The next install has nothing to copy.
(
  HERDR_APP_DIR="$tmp/open"
  layout="$HERDR_APP_DIR/layouts/tc.json"
  cp "$layout" "$tmp/original-layout" || exit 1
  printf 'another cut\n' > "$DOTFILES/fonts/literata/New.ttf"
  (
    cp() { command cp "$@" || exit 1; exit 42; }
    copy_herdr_fonts
  ) > "$tmp/interrupted.log"
  [ "$?" = 42 ] && cmp -s "$layout" "$tmp/original-layout" || exit 1
  copy_herdr_fonts > "$tmp/retry.log" || exit 1
  if grep -q 'COPY' "$tmp/retry.log" || cmp -s "$layout" "$tmp/original-layout"; then exit 1; fi
  cp "$layout" "$tmp/refreshed" || exit 1
  copy_herdr_fonts > "$tmp/settled.log" && cmp -s "$layout" "$tmp/refreshed"
) || { echo "FAIL  the first install after an interrupted font copy must refresh the layout exactly once"; failed=1; }
# $1 is what's in settings.json and $2 what's in tc.json, with - for no such file; $3 is what settings.json holds after an install.
font_after() {
  rm -f "$settings" "$tc"
  [ "$1" = - ] || printf '%s\n' "$1" > "$settings"
  [ "$2" = - ] || printf '%s\n' "$2" > "$tc"
  said="$(set -e; MODS_FROM="$here/.."; write_herdr_app_layout 0.1.21 "" 2>&1)"
  now="$(tr -d ' \r\n' < "$settings")"
  if [ "$now" != "$3" ] || [ -e "$settings.new" ] || ! grep -q '"tc-side"' "$tc" || grep -q '"font"' "$tc"; then
    printf 'FAIL  %s; settings.json: %s; it said:\n%s\n' "$4" "$now" "$said"
    failed=1
  fi
}
old='{
  "font": "Nordwand Mono",
  "id": "root"
}'
font_after '{ "zoom": 1 }' - '{"zoom":1,"font":"JetBrainsMono","ui_font":"AlloTT"}' "a new computer starts in our fonts and keeps its other settings"
font_after - - '{"font":"JetBrainsMono","ui_font":"AlloTT"}' "so does one with no settings yet"
font_after '{ "ui_font": "Segoe UI", "font": "Mono Two" }' - '{"ui_font":"SegoeUI","font":"MonoTwo"}' "both personal choices stay"
font_after '{ "font": "Mono Two" }' '{"ui_font":"Allo TT"}' '{"font":"MonoTwo","ui_font":"AlloTT"}' "the old layout gives up only its interface font"
font_after '{ "ui_font": "Geist" }' '{"ui_font":"Allo TT"}' '{"ui_font":"Geist"}' "an old override cannot undo a personal choice or reset"
font_after '{ "zoom": 1 }' "$old" '{"zoom":1,"font":"NordwandMono"}' "one whose layout named the font keeps it"
font_after '{ "font": "OpenMono" }' - '{"font":"OpenMono","ui_font":"AlloTT"}' "a font that's there stays on a new computer"
font_after '{ "font": "OpenMono" }' "$old" '{"font":"OpenMono"}' "and where the layout named another"
font_after '{ "zoom": 1 }' '{ "id": "root" }' '{"zoom":1}' "Herdr's own default, once picked, stays"
printf '{ "font": "Nordwand Mono" }\n' > "$settings.new"
font_after '{ "font": "OpenMono" }' "$old" '{"font":"OpenMono"}' "what an install that stopped halfway left never replaces the settings"
font_after 'not json' - 'notjson' "settings that can't be read are left as they were"
case "$said" in *"  WARN  herdr-app fonts not set"*) ;; *) echo "FAIL  and it warns; got: $said"; failed=1 ;; esac

# Make a real Settings edit between the installer preparing a replacement and putting it in place.
cat > "$tmp/edit.cjs" <<'JS'
const fs = require("node:fs"), write = fs.writeFileSync;
fs.writeFileSync = (path, ...args) => {
  write(path, ...args);
  if (!/settings\.json(?:\.\d+)?\.new$/.test(path)) return;
  const file = path.replace(/(?:\.\d+)?\.new$/, "");
  const settings = JSON.parse(fs.readFileSync(file, "utf8"));
  if (settings.font !== "Geist Mono") write(file, JSON.stringify({ ...settings, font: "Geist Mono" }));
};
JS
node() { command node -r "$tmp/edit.cjs" "$@"; }
font_after '{"font":"Cascadia Code"}' '{"ui_font":"Allo TT"}' '{"font":"GeistMono","ui_font":"AlloTT"}' "a concurrent edit wins while seeding a font"
font_after '{"font":"Cascadia Code","layouts":{"tc":{"pane_gaps":"4"}}}' '{}' '{"font":"GeistMono","layouts":{"tc":{"pane_gaps":true}}}' "a concurrent edit wins while switching Pane gaps"
unset -f node

printf '{"ui_font":"Allo TT","font":"Mono Two"}\n' > "$tc"
printf '{"zoom":' > "$settings"
said="$(MODS_FROM="$here/.."; write_herdr_app_layout 0.1.21 "" 2>&1)"
if ! grep -q '"ui_font":"Allo TT"' "$tc" || [ -e "$tc.new" ]; then
  echo "FAIL  the previous layout keeps both fonts while Settings is unreadable"; failed=1
fi
printf '{"zoom":1}\n' > "$settings"
said="$(MODS_FROM="$here/.."; write_herdr_app_layout 0.1.21 "" 2>&1)"
if [ "$(tr -d ' \r\n' < "$settings")" != '{"zoom":1,"font":"MonoTwo","ui_font":"AlloTT"}' ]; then
  echo "FAIL  the next install retries both fonts"; failed=1
fi

# Pane gaps, which was a size and is a yes or no.
gaps='{ "id": "root" }'
font_after '{ "layouts": { "main": { "pane_gaps": "4" }, "tc": { "pane_gaps": "4", "helpers": "show" } } }' "$gaps" \
  '{"layouts":{"main":{"pane_gaps":"4"},"tc":{"pane_gaps":true,"helpers":"show"}}}' "a size saved before is on, and Herdr's own layout keeps its own"
font_after '{ "layouts": { "tc": { "pane_gaps": "off" } } }' "$gaps" '{"layouts":{"tc":{"pane_gaps":false}}}' "off stays off"
font_after '{ "layouts": { "tc": { "pane_gaps": true } } }' "$gaps" '{"layouts":{"tc":{"pane_gaps":true}}}' "a yes is left alone"
case "$said" in *"Pane gaps"*) echo "FAIL  and nothing is said of it; got: $said"; failed=1 ;; esac

# The Bearded themes, which are made on the computer. This stand-in for bearded.mjs only says where it was sent.
stand_in="$DOTFILES/herdr-app/bearded.mjs"
printf 'console.log(`  WRITE to ${process.argv[2]}`);\n' > "$stand_in"
said="$(run)"
case "$said" in *"  WRITE to "*"/app/themes"*) ;; *) echo "FAIL  the Bearded themes are made in Herdr's themes; got: $said"; failed=1 ;; esac
printf 'process.exit(1);\n' > "$stand_in"
said="$(set -e; run)" && case "$said" in *"  WARN  the Bearded themes weren't made"*) ;; *) false ;; esac || { echo "FAIL  an install goes on without them, and warns; got: $said"; failed=1; }

# Herdr's Atom One Dark, which it writes back at each start unless the file is somebody else's.
atom="$HERDR_APP_DIR/themes/atom-one-dark.json" picks="$HERDR_APP_DIR/layouts/.state/tc.json"
mkdir -p "$HERDR_APP_DIR/layouts/.state"
herdrs_atom() {
  cat <<'EOF'
{
  "background": "#21252b",
  "foreground": "#abb2bf",
  "selection": "#323844",
  "cursor": "#abb2bf",
  "ansi": [
    "#454c59", "#e06c75", "#98c379", "#e5c07b", "#61afef", "#c678dd", "#56b6c2", "#abb2bf",
    "#767676", "#e06c75", "#98c379", "#e5c07b", "#61afef", "#c678dd", "#56b6c2", "#abb2bf"
  ]
}
EOF
}
# $1 is what the file is, $2 what Herdr has on, $3 whether it's hidden after an install, and $4 what that means.
atom_after() {
  local was hidden=no
  "$1" > "$atom"
  was="$(cksum < "$atom")"
  printf '{ "theme": { "light": "tidy-light", "dark": "%s" } }\n' "$2" > "$picks"
  said="$(set -e; run)" || said="the install stopped: $said"
  ! grep -q '"background"' "$atom" && hidden=yes
  if [ "$hidden" != "$3" ] || { [ "$3" = no ] && [ "$(cksum < "$atom")" != "$was" ]; }; then
    echo "FAIL  $4; got: $(cat "$atom") $said"
    failed=1
  fi
}
windows_atom() { herdrs_atom | sed "s/\$/$(printf '\r')/"; }
edited_atom() { herdrs_atom | sed 's/#21252b/#000000/'; }
atom_after herdrs_atom tidy-dark yes "Herdr's own Atom One Dark is hidden"
case "$said" in *"  HIDE  $atom"*) ;; *) echo "FAIL  and the install says so; got: $said"; failed=1 ;; esac
said="$(run)"
case "$said" in *"  HIDE  "*) echo "FAIL  once is enough; got: $said"; failed=1 ;; esac
atom_after windows_atom tidy-dark yes "one with Windows line endings is Herdr's too"
atom_after edited_atom tidy-dark no "one you edited stays as it is"
atom_after herdrs_atom atom-one-dark no "one that's on stays, or Herdr wouldn't open the layout"
case "$said" in *"  NOTE  Herdr's Atom One Dark is still offered"*) ;; *) echo "FAIL  and the install says why; got: $said"; failed=1 ;; esac
rm -f "$atom"
run >/dev/null
if [ -e "$atom" ]; then echo "FAIL  with no such file none is made"; failed=1; fi

[ "$failed" = 0 ] && echo "ok"
exit "$failed"
