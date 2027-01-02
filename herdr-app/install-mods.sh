# The Herdr desktop app's sidebar mods, sourced by install.sh, which sets
# DOTFILES, HERDR_APP_DIR and link() first. Its test is install-mods.test.sh.
# The repo the mods are copied from: this one, or the snapshot install.sh takes of it.
MODS_FROM="$DOTFILES"
# Points MODS_FROM at a copy of the last commit's herdr-app and fonts, in the empty folder $1. Another
# session's pull can land while the mods are copied, and would leave a main.js importing a file that
# was never listed. A commit can't change, so there is nothing to lock or wait for. With autocrlf on,
# as Git for Windows sets it, archive would write Windows line endings. A copy of the repo with no Git
# history is installed from the folder itself.
HERDR_COMMIT="" # Which commit that is, while it's a commit.
snapshot_herdr_app() {
  local why commit
  command -v herdr-app >/dev/null 2>&1 && [ -e "$DOTFILES/.git" ] || return 0
  commit="$(git -C "$DOTFILES" rev-parse HEAD 2>/dev/null)" || commit=HEAD
  if ! why="$( (git -C "$DOTFILES" -c core.autocrlf=false archive -o "$1/repo.tar" "$commit" herdr-app fonts && cd "$1" && tar -xf repo.tar) 2>&1)"; then
    printf "  WARN  the panels were copied from the folder itself, since the last commit couldn't be read (%s); a pull that landed meanwhile can leave one half updated, so run this again\n" "$why"
    return 0
  fi
  MODS_FROM="$1"
  HERDR_COMMIT="$commit"
  if [ -n "$(git -C "$DOTFILES" --no-optional-locks status --porcelain -- herdr-app fonts 2>/dev/null)" ]; then
    printf "  WARN  herdr-app or fonts has edits that aren't committed, so the panels were installed without them; commit them and run this again\n"
  fi
}
# Only tc-side runs the badge script; install.sh's sweep prunes links an older run
# left in the other mod folders.
link_herdr_badge() {
  if [ "$1" = tc-side ]; then
    link "herdr-app/badge.mjs" "$HERDR_APP_DIR/mods/$1/badge.mjs"
  fi
}
# Puts what the repo's own herdr-app/custom.js says in folder $1, to go where shared/custom.js would, and sets CUSTOM_FROM to
# that. This repo has none: it's what a copy of the repo changed about the panels (docs/mods.md, "Customizing").
CUSTOM_FROM=""
use_herdr_custom() {
  local from="$MODS_FROM/herdr-app/custom.js" problems line
  CUSTOM_FROM=""
  [ -f "$from" ] || return 0
  if ! command -v node >/dev/null 2>&1; then
    printf "  WARN  herdr-app/custom.js isn't used: node is not on PATH\n"
    return 0
  fi
  if problems="$(node "$MODS_FROM/herdr-app/custom.mjs" "$from" 2>&1 >"$1/custom.js")"; then CUSTOM_FROM="$1/custom.js"; fi
  # Node reads patterns Herdr can't, like /(?i:one)/, and one of those would stop every panel. So Herdr loads it once by itself.
  if [ -n "$CUSTOM_FROM" ]; then
    mkdir -p "$1/custom-check/shared" && cp "$CUSTOM_FROM" "$1/custom-check/shared/"
    printf '{ "place": "none" }\n' > "$1/custom-check/mod.json"
    printf 'import { View, div } from "gpui-kit";\nimport "./shared/custom.js";\nexport default class Check extends View { render() { return div(); } }\n' > "$1/custom-check/main.js"
    if ! herdr-app check "$1/custom-check" >/dev/null 2>&1; then
      CUSTOM_FROM=""
      printf "  WARN  herdr-app/custom.js: Herdr can't read a pattern in it, so write each when more simply, like /runbook/i. None of it is used until that's fixed\n"
    fi
  fi
  [ -z "$problems" ] || printf '%s\n' "$problems" | tr -d '\r' | while IFS= read -r line; do printf "  WARN  herdr-app/custom.js: %s\n" "$line"; done
}
# Sets SHARED_FROM to where the shared file $1 is copied from.
SHARED_FROM=""
find_shared_file() {
  SHARED_FROM="$MODS_FROM/herdr-app/shared/$1"
  if [ "$1" = custom.js ] && [ -n "$CUSTOM_FROM" ]; then SHARED_FROM="$CUSTOM_FROM"; fi
}
# Puts each panel's code in one file, in folder $1, and sets BUNDLED_FROM to that (bundle-mods.mjs says why). With no Bun here, or a
# panel it can't do, that stays empty and the panels go in as the files they are, which only makes them slower to open.
BUNDLED_FROM=""
bundle_herdr_mods() {
  local bun="$DOTFILES/.github/bun.sh" to="$1" problems
  BUNDLED_FROM=""
  [ -f "$bun" ] && [ -f "$MODS_FROM/herdr-app/bundle-mods.mjs" ] || return 0
  # One try, since with no network Bun would go on for over a minute.
  if ! BUN_CONFIG_HTTP_RETRY_COUNT=0 bash "$bun" --version >/dev/null 2>&1; then
    printf "  NOTE  the panels go in as many files, so each opens slower the first time: no Bun here, or it couldn't fetch the version this repo uses\n"
    return 0
  fi
  mkdir -p "$to"
  # From that folder, since each file is named in there by its way from here, and a panel that came out the same isn't loaded again.
  if problems="$(cd "$MODS_FROM" && bash "$bun" herdr-app/bundle-mods.mjs herdr-app "$to" ${CUSTOM_FROM:+"$CUSTOM_FROM"} 2>&1)"; then
    BUNDLED_FROM="$to"
  else
    printf "  WARN  the panels go in as many files, so each opens slower the first time: Bun couldn't put them in one\n"
    printf '%s\n' "$problems" | tr -d '\r' | head -n 5 | sed 's/^/          /'
  fi
}
# Sets MOD_FILE_FROM to where the file $2 of mod $1 is copied from.
MOD_FILE_FROM=""
find_mod_file() {
  MOD_FILE_FROM="$MODS_FROM/herdr-app/mods/$1/$2"
  if [ -n "$BUNDLED_FROM" ] && [ -f "$BUNDLED_FROM/$1/$2" ]; then MOD_FILE_FROM="$BUNDLED_FROM/$1/$2"; fi
}
# Reads pairs of files on stdin, as from|to, and prints the second of each pair that are the same, as |one|another|.
same_files() {
  printf '|'
  perl -MFile::Compare -ne 'chomp; ($from, $to) = split /\|/; print "$to|" if -f $to && compare($from, $to) == 0' || true
}
# Reads the file $2 into the variable $1, without the cat that a program for each would cost. With no such file it fails,
# which stops the install.
read_into() { [ -f "$2" ] || return 1; IFS= read -r -d '' "$1" < "$2" || true; }
# Prints which files of mod $1 are already in folder $2 as they should be, as |one|another|, going by the caller's
# $shared and $files. One perl for the whole mod, since a cmp for each file was half of an install on Windows. With no
# perl none is listed, so every file is copied again.
same_herdr_files() {
  local file
  {
    for file in $shared; do find_shared_file "$file" && printf '%s|%s\n' "$SHARED_FROM" "$2/shared/$file"; done
    for file in $files; do find_mod_file "$1" "$file" && printf '%s|%s\n' "$MOD_FILE_FROM" "$2/$file"; done
  } | same_files
}
# Copies one mod file to where the app reads it, unless the caller's $same lists it; $3 names its source in the COPY
# line. With $4 it's put there for now, for move_herdr_files.
copy_herdr_file() {
  # A link from an earlier run would make cp write through it into the repo. A move takes its place.
  if [ ! -L "$2" ] && case "$same" in *"|$2|"*) ;; *) false ;; esac; then
    printf "  OK    %s\n" "$2"
  else
    [ -L "$2" ] && [ -z "${4:-}" ] && rm -f "$2"
    cp "$1" "${4:-$2}"
    # One put aside isn't where Herdr reads it yet, and may not get there. Its line is said once it has (copied).
    if [ -n "${copied:-}" ]; then printf "  COPY  %s -> %s\n" "$2" "$3" >> "$copied"
    else printf "  COPY  %s -> %s\n" "$2" "$3"
    fi
  fi
}
# Moves the files put aside in folder $1 into the mod folder $2, together. Herdr reloads a mod as soon as a file in it
# changes, so copying them there one by one was up to seven reloads an install, and each starts its text boxes over.
# mod.json leads, as in herdr_mod_files, and a new folder is made only now, so that it's never without one for long.
# The rest go in the order of the caller's $shared and $files, and main.js only once they're all in. A move can stop
# partway, or go on past a file some program holds open, and a new main.js would then ask for a file that isn't there.
move_herdr_files() {
  local from="$1" to="$2" file
  [ -d "$to" ] || mkdir -p "$to"
  if [ -f "$from/mod.json" ]; then mv -f "$from/mod.json" "$to/"; fi
  set --
  for file in $shared; do if [ -f "$from/shared/$file" ]; then set -- "$@" "$from/shared/$file"; fi; done
  if [ $# -gt 0 ]; then mkdir -p "$to/shared" && mv -f "$@" "$to/shared/" || return; fi
  set --
  for file in $files; do if [ "$file" != main.js ] && [ -f "$from/$file" ]; then set -- "$@" "$from/$file"; fi; done
  if [ $# -gt 0 ]; then mv -f "$@" "$to/" || return; fi
  if [ -d "$from/.pieces" ]; then { rm -rf "$to/.pieces" && mv "$from/.pieces" "$to/"; } || return; fi
  if [ -f "$from/main.js" ]; then mv -f "$from/main.js" "$to/"; fi
}
# Puts the new pieces of the panels $2... in, each at once, and has the panels on screen read those of the ones whose code is new, which are in $1.
# One that can't be put in fails, or the panel would ask for it in vain.
# Sets PIECES_READ to the panels that have, as " one another ".
PIECES_READ=""
put_herdr_pieces() {
  local new="$1" name piece same target
  PIECES_READ=""
  shift
  [ -n "$BUNDLED_FROM" ] || return 0
  # Compare all panels byte for byte in one pass. Starting a cmp for each piece took seconds on Git Bash.
  same="$({
    for name in "$@"; do
      for piece in "$BUNDLED_FROM/$name/.pieces"/*.js; do
        [ -f "$piece" ] || continue
        printf '%s|%s\n' "$piece" "$HERDR_APP_DIR/mods/$name/.pieces/${piece##*/}"
      done
    done
  } | same_files)"
  set -- "$@" --
  while [ "$1" != -- ]; do
    name="$1" && shift
    [ -d "$BUNDLED_FROM/$name/.pieces" ] || continue
    ls "$BUNDLED_FROM/$name/.pieces" > "$new/$name.pieces" || return
    # Herdr puts a folder with no mod.json yet beside the panes, so a panel that's new here gets its pieces right before its main.js.
    if [ ! -f "$HERDR_APP_DIR/mods/$name/main.js" ]; then
      cp -R "$BUNDLED_FROM/$name/.pieces" "$new/$name/" || return
      continue
    fi
    mkdir -p "$HERDR_APP_DIR/mods/$name/.pieces" || return
    [ ! -f "$new/$name/main.js" ] || set -- "$@" "$name=$BUNDLED_FROM/$name/.pieces"
    for piece in "$BUNDLED_FROM/$name/.pieces"/*.js; do
      target="$HERDR_APP_DIR/mods/$name/.pieces/${piece##*/}"
      case "$same" in
        *"|$target|"*) continue ;;
        '|') cmp -s "$piece" "$target" && continue ;; # No matches, including when Perl isn't available.
      esac
      cp "$piece" "$new/piece" || return
      mv -f "$new/piece" "$target" || return
    done
  done
  shift
  [ $# -gt 0 ] && command -v node >/dev/null 2>&1 || return 0
  PIECES_READ=" $(node "$DOTFILES/herdr-app/read-ahead.mjs" "$HERDR_APP_DIR" "$@" | tr -d '\r' | tr '\n' ' ')" || PIECES_READ=""
}
# Takes out the pieces of panel $1 that its main.js no longer names. One that's all in one file again has none.
drop_herdr_pieces() {
  local folder="$HERDR_APP_DIR/mods/$1/.pieces" kept="" piece
  [ -d "$folder" ] || return 0
  if [ -f "$aside/$1.pieces" ]; then read_into kept "$aside/$1.pieces"; fi
  kept="${kept//$'\n'/ }"
  for piece in "$folder"/*.js; do
    [ -f "$piece" ] || continue
    case " $kept " in *" ${piece##*/} "*) ;; *) rm -f "$piece" 2>/dev/null || true ;; esac
  done
  [ -n "$kept" ] || rmdir "$folder" 2>/dev/null || true
}
# The files named after folder $1, one per line, each after those of them it imports, since
# Herdr can reload between two copies and would miss a file or an export not there yet. In a
# loop of files that import each other one still comes too soon.
herdr_imports_first() {
  local dir="$1"
  shift
  (cd "$dir" && {
    printf '%s\n' "$@" | sed 's/.*/& &/'
    grep -HoE '"\./[^"/]+\.m?js"' "$@" | sed 's|^\([^:]*\):"\./\(.*\)"$|\2 \1|'
  } | tsort 2>/dev/null | grep -Fx "$(printf '%s\n' "$@")")
}
# The herdr-app/shared files the mod folder $1 imports, directly or through
# another shared file, one name per line, in the order to copy them. One grep per round
# rather than one per file, since starting a process is slow on Windows: that took 3s a mod.
herdr_shared_imports() {
  local dir="$MODS_FROM/herdr-app/shared" file found new wanted=""
  local mod="$1"
  set -- "$mod"/*.js
  for file in "$mod"/*.mjs; do
    case "$file" in *.test.mjs) continue ;; esac
    [ ! -f "$file" ] || set -- "$@" "$file"
  done
  new="$(grep -ohE '"\./shared/[^"/]+\.js"' "$@")"
  while [ -n "$new" ]; do
    found=""
    for file in $new; do
      file="${file##*/}"
      file="${file%\"}"
      case " $wanted " in *" $file "*) continue ;; esac
      [ -f "$dir/$file" ] || continue
      wanted="$wanted $file"
      found="$found $file"
    done
    [ -n "$found" ] || break
    new="$(cd "$dir" && grep -ohE '"\./[^"/]+\.js"' $found)"
  done
  [ -z "$wanted" ] || herdr_imports_first "$dir" $wanted
}
# The files of the mod folder $1 that get installed, one name per line: its Node tests
# stay in the repo, and the editor typings are left to the check, which writes them
# for the installed Herdr. mod.json leads, since Herdr docks a folder it meets without
# one at the side of the shown layout, and main.js comes last, after what it imports.
herdr_mod_files() {
  local src file files=""
  echo mod.json
  for src in "${1%/}"/*; do
    file="${src##*/}"
    [ -f "$src" ] || continue
    case "$file" in mod.json | main.js | *.test.* | gpui-kit.d.ts | jsconfig.json) continue ;; esac
    files="$files $file"
  done
  [ -z "$files" ] || herdr_imports_first "$1" $files
  [ -f "${1%/}/main.js" ] && echo main.js
  return 0
}
# Removes the installed files of the mods in $1 that the repo once had there and dropped or renamed, given every path Git
# ever saw deleted in $2. Going by that history leaves alone what the repo never had: a file someone added there, or
# one Herdr made. Its typings and tc-side's linked badge are kept by name too, in case the repo ever tracked them.
prune_herdr_mod_files() {
  local file target name
  # One walk of the history. A pipeline for each panel started two more processes on Git Bash each time.
  while IFS= read -r file; do
    case "$file" in herdr-app/mods/*/*) file="${file#herdr-app/mods/}" ;; *) continue ;; esac
    name="${file%%/*}" file="${file#*/}"
    case "$name" in "" | *" "*) continue ;; esac
    case " $1 " in *" $name "*) ;; *) continue ;; esac
    case "$file" in "" | */* | gpui-kit.d.ts | jsconfig.json | badge.mjs) continue ;; esac
    target="$HERDR_APP_DIR/mods/$name/$file"
    if [ -f "$target" ] && [ ! -e "$MODS_FROM/herdr-app/mods/$name/$file" ]; then
      rm -f "$target" 2>/dev/null || true
      printf "  PRUNE %s (no longer in the repo)\n" "$target"
    fi
  done <<< "$2"
}
# Take the previous results out of use under the install lock. Only the very end of install.sh puts them back:
# even an interruption after all the panels went in makes the next install check them all.
begin_panel_checks() {
  local file="$HERDR_APP_DIR/.panel-checks"
  previous_checks="" passed_checks=""
  if [ -f "$file" ]; then
    read_into previous_checks "$file"
    rm -f "$file"
  fi
}
finish_panel_checks() {
  local tmp
  [ -n "$passed_checks" ] || return 0
  tmp="$(mktemp "$HERDR_APP_DIR/.checks.XXXXXX")"
  printf '%s' "$passed_checks" > "$tmp"
  mv -f "$tmp" "$HERDR_APP_DIR/.panel-checks"
}
# One pass over what Herdr loads, after moves and pruning, including shared code and bundled pieces. A new
# Herdr can reject the same code. Without Node, a readable executable or all the inputs, check everything.
panel_inputs() {
  local exe
  exe="$(command -v herdr-app)" || return 1
  if [ -f "$exe.exe" ]; then exe="$exe.exe"; fi
  node -e '
    const fs = require("node:fs"), { join } = require("node:path"), { createHash } = require("node:crypto");
    const [exe, version, root, ...names] = process.argv.slice(1);
    const app = fs.statSync(exe, { bigint: true });
    for (const name of names) {
      const hash = createHash("sha256").update(`${exe}:${version}:${app.mtimeNs}:${app.size}`);
      const dir = join(root, name);
      for (const sub of ["", "shared", ".pieces"]) {
        const at = join(dir, sub);
        if (sub && !fs.existsSync(at)) continue;
        for (const file of fs.readdirSync(at).sort()) {
          if (file !== "mod.json" && !/\.(m?js|jscript|ps1|svg|png)$/.test(file)) continue;
          const data = fs.readFileSync(join(at, file));
          hash.update(`\0${sub}/${file}:${data.length}:`).update(data);
        }
      }
      console.log(`${name} ${hash.digest("hex")}`);
    }
  ' "$exe" "$app_version" "$HERDR_APP_DIR/mods" "$@"
}
# Herdr's own check on the installed mod $1: a load or render error, or any
# warning it prints, like a timer it reports as stranded, is a WARN here.
check_herdr_mod() {
  local out line
  if ! out="$(herdr-app check "$HERDR_APP_DIR/mods/$1" 2>&1)" &&
    { [ "$mac" != yes ] || ! out="$(herdr-app check "$HERDR_APP_DIR/mods/$1" 2>&1)"; }; then
    printf "  WARN  herdr-app check failed on %s:\n" "$1"
    printf '%s\n' "$out" | tr -d '\r' | grep -v '^$' | sed 's/^/          /'
    return
  fi
  if [[ $out != *WARN* ]]; then
    : > "$aside/$1.passed"
    return
  fi
  printf '%s\n' "$out" | tr -d '\r' | grep 'WARN' | while IFS= read -r line; do
    printf "  WARN  herdr-app check on %s: %s\n" "$1" "${line#WARN  }"
  done
}
herdr_app_version() { herdr-app --version 2>/dev/null | tr -d '\r' | awk '{print $NF}'; }
# True when version $1 sorts before $2. An unknown version is never older.
version_older() {
  [ -n "$1" ] && [ -n "$2" ] && [ "$1" != "$2" ] &&
    [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -n 1)" = "$1" ]
}
# Files an earlier install put in Herdr's folder, each with the checksum of every version it had: fonts we no longer
# use and the Flexoki themes, taken out in December 2026. The test adds its own.
DROPPED_FILES="fonts/Libron_H-Regular.ttf 991601392
fonts/Libron_H-Italic.ttf 2821519466
fonts/Libron_H-Bold.ttf 949023861
fonts/Libron_H-BoldItalic.ttf 3022332401
fonts/Platypi-Regular.ttf 3101093710
fonts/Platypi-Italic.ttf 2064103906
fonts/Platypi-Bold.ttf 3539905133
fonts/Platypi-BoldItalic.ttf 3969292851
fonts/Literata-Bold.ttf 1988607164
fonts/Literata-BoldItalic.ttf 1952097599
fonts/SourceSerif4-Regular.ttf 950780771
fonts/SourceSerif4-Italic.ttf 368025399
fonts/SourceSerif4-BoldItalic.ttf 2589954389
fonts/IBMPlexSerif-Bold.ttf 3280605427
fonts/IBMPlexSerif-BoldItalic.ttf 2397523788
fonts/IBMPlexSerif-Italic.ttf 2500338572
fonts/IBMPlexSerif-Regular.ttf 3543646369
fonts/SourceSerif4-Bold.ttf 3239694439
fonts/SourceSerif4SmText-Italic.ttf 654940969
fonts/SourceSerif4SmText-Regular.ttf 1528205771
fonts/SourceSerif4SmText-SemiBold.ttf 3091554820
fonts/SourceSerif4SmText-SemiBoldItalic.ttf 1618621744
fonts/SourceSerif4Subhead-Bold.ttf 1221631760
themes/flexoki-dark.json 4081657417 1916941499 2289847291 377687208 1579376970 923435329 1149315919
themes/flexoki-light.json 1569632043 3919537162 1107047421 2618492813 213507001 278398452 4227824129 3520637226"
# The checksums of Atom One Dark as Herdr writes it, without Windows line endings: 0.1.21's.
HERDRS_ATOM="748029086"
# Takes Herdr's Atom One Dark off every list of themes, since our panels don't support it (2026-12-25). Herdr writes the file back at each start
# but leaves one that isn't its own alone, so what's put there stays, and holds no theme. One you edited stays yours. So does one that a layout or
# your settings name: Herdr doesn't open a layout whose theme can't be read. It can go once Herdr brings no such file, or can leave a theme out itself.
hide_herdr_atom_theme() {
  local name=atom-one-dark file found
  local target="$HERDR_APP_DIR/themes/$name.json"
  [ -f "$target" ] || return 0
  case " $HERDRS_ATOM " in *" $(tr -d '\r' < "$target" | cksum | cut -d' ' -f1) "*) ;; *) return 0 ;; esac
  for file in "$HERDR_APP_DIR"/settings.json "$HERDR_APP_DIR"/layouts/*.json "$HERDR_APP_DIR"/layouts/.state/*.json; do
    [ -f "$file" ] || continue
    # 1 is a file without it. One that can't be read may have it.
    found=0
    grep -qF "\"$name\"" "$file" 2>/dev/null || found=$?
    if [ "$found" != 1 ]; then
      printf "  NOTE  Herdr's Atom One Dark is still offered, since %s has it on or can't be read; pick another theme and run this again\n" "$file"
      return 0
    fi
  done
  # Whole at once, since an open window reads a theme the moment it changes.
  printf '{ "hidden": "herdr-app/install-mods.sh in the dotfiles repo put this here. Delete it, and Herdr brings its theme back when it next starts." }\n' > "$aside/$name.json"
  mv -f "$aside/$name.json" "$target"
  printf "  HIDE  %s (Herdr's own, which our panels don't support)\n" "$target"
}
copy_herdr_fonts() {
  local folders folder src name target same layout="$HERDR_APP_DIR/layouts/tc.json" pending="$HERDR_APP_DIR/.font-refresh"
  local sources=()
  mkdir -p "$HERDR_APP_DIR/fonts"
  # These copies work before Node is installed. Follow UI_FOLDER's naming rule in look.js.
  folders=$(awk -F'"' '
    /^export const (UI|PIXEL)_FONT = "/ { font = tolower($2); gsub(/ /, "-", font); print font }
    /folder: "/ { sub(/^.*folder: "/, ""); print $1 }
    END { if (!font) exit 1 }
  ' "$MODS_FROM/herdr-app/shared/look.js" "$MODS_FROM/herdr-app/shared/serifs.js") ||
    echo "  WARN  could not read Herdr font folders"
  for folder in $folders; do
    for src in "$MODS_FROM/fonts/$folder"/*.ttf; do
      if [ -f "$src" ]; then sources+=("$src"); fi
    done
  done
  same="$({
    for src in "${sources[@]}"; do printf '%s|%s\n' "$src" "$HERDR_APP_DIR/fonts/${src##*/}"; done
  } | same_files)"
  for src in "${sources[@]}"; do
    name="${src##*/}"
    target="$HERDR_APP_DIR/fonts/$name"
    if case "$same" in *"|$target|"*) ;; *) false ;; esac; then
      printf "  OK    %s\n" "$target"
    else
      # A stop after the copy leaves matching files on the next run, so remember the refresh first.
      if [ -f "$layout" ] && [ ! -L "$layout" ] && [ ! -d "$pending" ]; then
        mkdir "$pending" || return 1
      fi
      cp "$src" "$target" || return 1
      printf "  COPY  %s -> %s\n" "$target" "${src#"$MODS_FROM"/}"
    fi
  done
  # Herdr rescans fonts on a change to the layout's contents. Saving identical bytes does nothing.
  # A trailing newline keeps the current layout and its panels intact. The normal layout write below
  # removes it once the panels it names are all in place.
  if [ -d "$pending" ] && [ -f "$layout" ] && [ ! -L "$layout" ]; then
    printf '\n' >> "$layout" && rmdir "$pending"
  fi
}

# Asks fresh-engine.mjs and ends as it does. It can wait on purpose, for a pause in your typing or for a fresh engine, so install.sh takes
# these seconds off how long an install took.
# `panels_kept` is why Herdr goes on with the panels it has, for the last line of the install.
panels_waited=0
panels_kept=""
until_safe() {
  local from=$SECONDS status=0 said
  said="$(node "$DOTFILES/herdr-app/fresh-engine.mjs" "$@")" || status=$?
  [ -z "$said" ] || printf "%s\n" "$said"
  if [ "$status" != 0 ]; then
    panels_kept="$(printf "%s\n" "$said" | sed -n '1{s/^ *[A-Z]\{1,\}  *//;s/^The panel update is left for later: //;p;}')"
    [ -n "$panels_kept" ] || panels_kept="the check of Herdr's memory failed"
  fi
  panels_waited=$((panels_waited + SECONDS - from))
  return "$status"
}

copy_herdr_app_mods() {
  local mac=no inputs="" key
  # The Mac window workflow also calls this without install.sh.
  if [ "${PLATFORM:-}" = macos ] || [ "$(uname -s)" = Darwin ]; then mac=yes; fi
  local dir name file files from to src target shared same app_version mod_version dropped held="" ready="" first="" copied=""
  local inside=0 json version='"version": *"([^"]*)"'
  if ! command -v herdr-app >/dev/null 2>&1; then
    printf "  SKIP  herdr-app mods (herdr-app not on PATH)\n"
    # Still repoint the badge link in tc-side's folder if an earlier run made it, so
    # an old link into a deleted path gets fixed and install.sh's sweep keeps it.
    for dir in "$MODS_FROM"/herdr-app/mods/*/; do
      [ -f "${dir}mod.json" ] || continue
      name="${dir%/}" name="${name##*/}"
      [ -d "$HERDR_APP_DIR/mods/$name" ] || continue
      link_herdr_badge "$name"
    done
    return
  fi
  app_version="$(herdr_app_version)"
  # Empty in a copy with no Git history, where nothing is removed.
  dropped="$(git -C "$DOTFILES" log --no-renames --diff-filter=D --format= --name-only -- herdr-app/mods 2>/dev/null)" || dropped=""
  # Next to the mods, since a move is at once only within one disk. Not local, so install.sh removes it if this stops halfway.
  mkdir -p "$HERDR_APP_DIR"
  aside="$(mktemp -d "$HERDR_APP_DIR/.install.XXXXXX")"
  if [ "$mac" = yes ]; then
    printf "  NOTE  Wait until the install ends to reopen Herdr. macOS can mistake a panel check for the app.\n"
  fi
  use_herdr_custom "$aside"
  bundle_herdr_mods "$aside/.one"
  # What each mod is made of, all worked out at once and read below, and at the end every mod's check: one after the
  # other, both took half of an install on Windows.
  from="$MODS_FROM/herdr-app"
  for dir in "$from"/mods/*/; do
    [ -f "${dir}mod.json" ] || continue
    name="${dir%/}" name="${name##*/}"
    (
      if [ -n "$BUNDLED_FROM" ]; then
        read_into shared "$BUNDLED_FROM/$name.shared"
        read_into files "$BUNDLED_FROM/$name.files"
      else
        shared="$(herdr_shared_imports "$from/mods/$name")"
        files="$(herdr_mod_files "$dir")"
      fi
      printf '%s\n' "$shared" > "$aside/$name.shared"
      printf '%s\n' "$files" > "$aside/$name.files"
      same_herdr_files "$name" "$HERDR_APP_DIR/mods/$name" > "$aside/$name.same"
    ) &
  done
  wait
  for dir in "$MODS_FROM"/herdr-app/mods/*/; do
    # A mod deleted from the repo can leave its gitignored typings behind.
    [ -f "${dir}mod.json" ] || continue
    name="${dir%/}" name="${name##*/}"
    read_into json "${dir}mod.json"
    mod_version=""
    if [[ $json =~ $version ]]; then mod_version="${BASH_REMATCH[1]}"; fi
    # A copy uses what Herdr added up to the version it was ported from, so an
    # older app can't load it. What is installed stays until Herdr updates,
    # and a mod that was never installed gets no folder, which the app would
    # report as a mod without a main.js.
    if version_older "$app_version" "$mod_version"; then
      if [ -f "$HERDR_APP_DIR/mods/$name/main.js" ]; then
        printf "  WARN  %s is ported from Herdr %s and this app is %s; update Herdr and re-run (kept the installed copy)\n" "$name" "$mod_version" "$app_version"
        link_herdr_badge "$name"
      else
        printf "  WARN  %s is ported from Herdr %s and this app is %s; update Herdr and re-run (not installed)\n" "$name" "$mod_version" "$app_version"
      fi
      held="$held $name"
      panels_kept="Herdr $app_version is too old for them"
      continue
    fi
    to="$HERDR_APP_DIR/mods/$name"
    # The helpers the mods share go into each one's shared/ folder, since the app
    # refuses a mod's import from outside its own folder. Only the ones it imports,
    # since the app reloads a mod when any file in its folder changes, and before
    # the mod's own files, so a new import never loads ahead of its file.
    read_into shared "$aside/$name.shared"
    read_into files "$aside/$name.files"
    read_into same "$aside/$name.same"
    mkdir -p "$aside/$name/shared"
    copied="$aside/$name.copied"
    copy_herdr_file "$from/mods/$name/mod.json" "$to/mod.json" "herdr-app/mods/$name/mod.json" "$aside/$name/mod.json"
    if version_older "$mod_version" "$app_version"; then
      printf "  NOTE  %s is ported from Herdr %s and this app is %s; docs/resync.md says how to port\n" "$name" "$mod_version" "$app_version"
    fi
    for file in $shared; do
      find_shared_file "$file"
      copy_herdr_file "$SHARED_FROM" "$to/shared/$file" "herdr-app/shared/$file" "$aside/$name/shared/$file"
    done
    for file in $files; do
      [ "$file" != mod.json ] || continue
      find_mod_file "$name" "$file"
      copy_herdr_file "$MOD_FILE_FROM" "$to/$file" "herdr-app/mods/$name/$file" "$aside/$name/$file"
    done
    ready="$ready $name"
  done
  copied=
  # Herdr reloads on any changed file, even an icon. Ignore the bundler's copy of every panel in .one.
  local pending
  pending="$(find "$aside" -mindepth 2 -type f ! -path "$aside/.one/*" -print)"
  if [ -n "$pending" ] && command -v node >/dev/null 2>&1; then
    until_safe --room "$HERDR_APP_DIR" "$aside" || {
      local status=$?
      # Its link counts as made, or the sweep would take it away and load the sidebar again.
      for name in $ready; do link_herdr_badge "$name"; done
      # The warning names the missing panel. Finish the other checks before reporting failure.
      if [ "$status" = 5 ]; then
        panels_failed=yes
        rm -rf "$aside"
        return 0
      fi
      if [ "$status" != 3 ]; then
        # To be tried again (4), no room in a window that's open (7), or the check itself failed. Leave the layout and fonts alone too.
        case "$status" in 4 | 7) ;; *) printf "  WARN  Herdr's memory check failed. The panel update will wait.\n" ;; esac
        if [ "$status" != 7 ]; then panels_deferred=yes; fi
        rm -rf "$aside"
        return 0
      fi
      held="$held$ready" ready=""
    }
  fi
  # The first draw of a changed panel can already ask for a new family.
  copy_herdr_fonts || return 1
  # The pieces of their code go in first, which loads nothing again, and the panels on screen read them ahead (read-ahead.mjs).
  put_herdr_pieces "$aside" $ready || return
  # Their code loads again now, which stops Herdr's window for a moment. An answer on its way from Docs or the Inbox gets there first, and so
  # does the word you're typing. If the panels still aren't safe after half a minute, the next install tries again.
  if [ -n "$ready" ] && [ -n "$pending" ] && command -v node >/dev/null 2>&1; then
    until_safe --sent ${PANELS_NOW:+--now} "$HERDR_APP_DIR" || {
      if [ "$?" = 4 ]; then panels_deferred=yes; fi
      for name in $ready; do link_herdr_badge "$name"; done
      held="$held$ready" ready=""
    }
  fi
  # Only now. Those that read theirs ahead go in one after another, since each stops the window for a moment, and all of them at once for
  # three times as long (2026-12-25). The others go in together, or the window would stop for each in turn.
  for name in $ready; do
    to="$HERDR_APP_DIR/mods/$name"
    case "$PIECES_READ" in *" $name "*) [ -z "$first" ] || sleep 0.9; first=no ;; esac
    read_into shared "$aside/$name.shared"
    read_into files "$aside/$name.files"
    move_herdr_files "$aside/$name" "$to"
    [ ! -f "$aside/$name.copied" ] || cat "$aside/$name.copied"
  done
  # For a still of the window, which says what it's of (mods/tc-tabs/still.mjs). While a panel is held back the window isn't that commit yet.
  if [ -n "$ready" ] && [ -z "$held" ]; then printf '%s\n' "$HERDR_COMMIT" > "$HERDR_APP_DIR/commit.txt"; fi
  for name in $ready; do
    to="$HERDR_APP_DIR/mods/$name"
    drop_herdr_pieces "$name"
    # Last, once main.js no longer asks for them.
    read_into shared "$aside/$name.shared"
    shared=" ${shared//$'\n'/ } "
    for target in "$to/shared"/*.js; do
      [ -f "$target" ] || continue
      case "$shared" in *" ${target##*/} "*) continue ;; esac
      rm -f "$target" 2>/dev/null || true
      if [ -n "$BUNDLED_FROM" ] && [ -f "$from/shared/${target##*/}" ]; then inside=$((inside + 1)); else printf "  PRUNE %s (no longer imported)\n" "$target"; fi
    done
    # The same for its own files, of which only those that are the repo's go.
    if [ -n "$BUNDLED_FROM" ]; then
      read_into files "$aside/$name.files"
      files=" ${files//$'\n'/ } "
      for target in "$to"/*.js; do
        file="${target##*/}"
        [ -f "$target" ] && [ -f "$from/mods/$name/$file" ] || continue
        case "$files" in *" $file "*) continue ;; esac
        rm -f "$target" 2>/dev/null || true
        inside=$((inside + 1))
      done
    fi
    link_herdr_badge "$name"
  done
  prune_herdr_mod_files "$ready" "$dropped"
  if [ -n "$app_version" ] && [ -n "$ready" ] && command -v node >/dev/null 2>&1; then
    inputs="$(panel_inputs $ready 2>/dev/null)" || inputs=""
  fi
  while read -r name key; do
    [ -n "$key" ] || continue
    printf '%s' "$name $key" > "$aside/$name.key"
  done <<< "${inputs//$'\r'/}"
  for name in $ready; do
    to="$HERDR_APP_DIR/mods/$name"
    if read_into key "$aside/$name.key" && [ -f "$to/gpui-kit.d.ts" ] && [ -f "$to/jsconfig.json" ] &&
      [[ $'\n'${previous_checks:-}$'\n' == *$'\n'"$key"$'\n'* ]]; then
      passed_checks+="$key"$'\n'
      continue
    fi
    if [ "$mac" = yes ]; then
      printf '  CHECK %s\n' "$name"
      check_herdr_mod "$name" > "$aside/$name.check"
    else
      check_herdr_mod "$name" > "$aside/$name.check" &
    fi
  done
  wait
  for name in $ready; do
    if [ -s "$aside/$name.check" ]; then
      cat "$aside/$name.check"
    elif [ -f "$aside/$name.passed" ]; then
      if read_into key "$aside/$name.key"; then passed_checks+="$key"$'\n'; fi
    elif [ -f "$aside/$name.check" ]; then
      printf '  WARN  herdr-app check stopped on %s\n' "$name"
    fi
  done
  [ "$inside" = 0 ] || printf "  PRUNE %s files of the panels, whose code is in each one's main.js now\n" "$inside"
  # Themes are copied like the mods; a linked theme reloading is untested.
  mkdir -p "$HERDR_APP_DIR/themes"
  same="$({
    for src in "$MODS_FROM"/herdr-app/themes/*.json; do printf '%s|%s\n' "$src" "$HERDR_APP_DIR/themes/${src##*/}"; done
  } | same_files)"
  for src in "$MODS_FROM"/herdr-app/themes/*.json; do
    name="${src##*/}"
    target="$HERDR_APP_DIR/themes/$name"
    if case "$same" in *"|$target|"*) ;; *) false ;; esac; then
      printf "  OK    %s\n" "$target"
    else
      cp "$src" "$target"
      printf "  COPY  %s -> herdr-app/themes/%s\n" "$target" "$name"
    fi
  done
  # The fonts and themes taken out leave too, but only the very files put there from here: one you added yourself can have the same name.
  printf '%s\n' "$DROPPED_FILES" | while read -r name sums; do
    target="$HERDR_APP_DIR/$name"
    [ -f "$target" ] || continue
    case " $sums " in *" $(cksum < "$target" | cut -d' ' -f1) "*) rm -f "$target" 2>/dev/null || true ;; esac
  done
  hide_herdr_atom_theme
  # The Bearded themes are made here, since their license keeps them out of the repo (bearded.mjs).
  # Under set -e an unguarded node failure would end the whole install here.
  if [ -f "$MODS_FROM/herdr-app/bearded.mjs" ] && command -v node >/dev/null 2>&1 && ! node "$MODS_FROM/herdr-app/bearded.mjs" "$HERDR_APP_DIR/themes"; then
    printf "  WARN  the Bearded themes weren't made: bearded.mjs failed\n"
  fi
  if command -v node >/dev/null 2>&1 && ! node "$MODS_FROM/herdr-app/check-themes.mjs" "$HERDR_APP_DIR" "$app_version" --summary "$MODS_FROM"/herdr-app/themes/*.json; then
    printf "  WARN  herdr-app themes not checked: check-themes.mjs failed\n"
  fi
  write_herdr_app_layout "$app_version" "$held"
  write_herdr_app_keys "$held"
  rm -rf "$aside"
}
# The shortcut for Herdr's command list opens our search, and the ones that close or rename something ask in our own box. It waits for the mods as the layout does,
# or it would open a mod that isn't there.
write_herdr_app_keys() {
  local held="$1" target="$HERDR_APP_DIR/keys.json"
  if [ -n "$held" ]; then
    printf "  SKIP  herdr-app shortcuts (waits for%s, see the WARN above)\n" "$held"
    return
  fi
  if [ ! -f "$target" ]; then
    printf "  WARN  herdr-app shortcuts not set: %s is missing; open Herdr once and re-run\n" "$target"
    return
  fi
  # The layout's step has said so already when there's no node.
  command -v node >/dev/null 2>&1 || return 0
  if ! node "$MODS_FROM/herdr-app/set-keys.mjs" "$target" > "$target.new"; then
    rm -f "$target.new"
    printf "  WARN  herdr-app shortcuts not set: set-keys.mjs failed on %s\n" "$target"
  elif [ -s "$target.new" ]; then
    mv "$target.new" "$target"
    printf "  WRITE %s (our search's shortcut, the ones that close or rename, and none for the next layout)\n" "$target"
  else
    rm -f "$target.new"
    printf "  OK    %s\n" "$target"
  fi
}
# Seed only a fresh install or a font the old layout used to own. Settings > Look
# removes a key on reset. Leave that choice alone on every later install.
# Carry over Pane gaps in the same write. It was off, 4, 8 or 12 until
# 2026-12-24 and is a switch now. Retry if Herdr saved during the edit.
carry_herdr_app_settings() {
  local settings="$HERDR_APP_DIR/settings.json"
  rm -f "$settings.new" # From an install that stopped halfway.
  node -e '
    const fs = require("node:fs"), [file, layout] = process.argv.slice(1);
    const read = path => {
      try { return fs.readFileSync(path, "utf8"); }
      catch (err) { if (err.code !== "ENOENT") throw err; }
    };
    const parse = raw => JSON.parse(raw.replace(/^\uFEFF/, ""));
    const temp = file + "." + process.pid + ".new";
    function carry(before) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const raw = read(file), settings = parse(raw ?? "{}"), tc = settings.layouts?.tc;
        let changed = false;
        for (const key of ["font", "ui_font"]) {
          if (key in settings || typeof before[key] !== "string" || !before[key]) continue;
          settings[key] = before[key];
          changed = true;
        }
        if (typeof tc?.pane_gaps === "string") {
          tc.pane_gaps = Number(tc.pane_gaps) > 0;
          changed = true;
        }
        if (!changed) return;
        fs.writeFileSync(temp, JSON.stringify(settings, null, 2) + "\n");
        if (read(file) !== raw) continue;
        fs.renameSync(temp, file);
        console.log(`  WRITE ${file} (carried over Settings > Look)`);
        return;
      }
      throw Error("Settings kept changing");
    }
    let keepLayout = true;
    try {
      const old = read(layout);
      const before = old === undefined ? { font: "JetBrains Mono", ui_font: "Allo TT" } : parse(old);
      keepLayout = old !== undefined && Boolean(before.font || before.ui_font);
      carry(before);
    } catch {
      console.log(`  WARN  herdr-app fonts not set: check ${file} and ${layout}, then retry`);
      if (keepLayout) process.exitCode = 1;
    } finally {
      fs.rmSync(temp, { force: true });
    }
  ' "$settings" "$1"
}
# The tc layout is the app's own main layout with our mods in its places, built
# fresh each run so Herdr's layout changes arrive with its updates. It names
# every mod above, so it waits while one is held back. The mods it replaced go
# only after the layout stops naming them, and only by name, since a mod
# duplicated in Herdr, like tc-side-copy, is the person's own.
write_herdr_app_layout() {
  local app_version="$1" held="$2" dir name
  local main="$HERDR_APP_DIR/layouts/main.json" target="$HERDR_APP_DIR/layouts/tc.json"
  if [ -n "$held" ]; then
    printf "  SKIP  herdr-app tc layout (waits for%s, see the WARN above)\n" "$held"
    return
  fi
  if [ ! -f "$main" ]; then
    printf "  WARN  herdr-app tc layout not written: %s is missing; open Herdr once and re-run\n" "$main"
    return
  fi
  if ! command -v node >/dev/null 2>&1; then
    printf "  WARN  herdr-app tc layout not written: node is not on PATH\n"
    return
  fi
  if ! node "$MODS_FROM/herdr-app/make-layout.mjs" "$main" "$app_version" ${CUSTOM_FROM:+"$CUSTOM_FROM"} > "$target.new"; then
    rm -f "$target.new"
    printf "  WARN  herdr-app tc layout not written: make-layout.mjs failed on %s\n" "$main"
    return
  fi
  if ! carry_herdr_app_settings "$target"; then
    rm -f "$target.new"
    printf "  WARN  herdr-app tc layout kept for the next install\n"
    return
  fi
  if cmp -s "$target.new" "$target"; then
    rm -f "$target.new"
    printf "  OK    %s\n" "$target"
  else
    mv "$target.new" "$target"
    printf "  WRITE %s (from main.json, Herdr %s)\n" "$target" "$app_version"
  fi
  for name in tc-agents tc-spaces; do
    dir="$HERDR_APP_DIR/mods/$name"
    [ -d "$dir" ] || continue
    rm -rf "$dir"
    printf "  PRUNE %s (replaced by tc-side)\n" "$dir"
  done
  # Home is a page of tc-docs.
  dir="$HERDR_APP_DIR/mods/tc-home"
  if [ -d "$dir" ]; then
    rm -rf "$dir"
    printf "  PRUNE %s (part of tc-docs now)\n" "$dir"
  fi
}
