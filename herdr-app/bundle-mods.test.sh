#!/usr/bin/env bash
# Tests for bundle-mods.mjs and what install-mods.sh does with it. Run: bash herdr-app/bundle-mods.test.sh
# Each case installs a fake repo's panels into a scratch folder, with a stub herdr-app on PATH and the real Bun.
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
fail() { echo "FAIL  $1"; failed=1; }

DOTFILES="$tmp/repo"
HERDR_APP_DIR="$tmp/app"
link() { :; }
. "$here/install-mods.sh"

from="$DOTFILES/herdr-app" to="$HERDR_APP_DIR/mods"
mkdir -p "$DOTFILES/.github" "$from/shared" "$from/mods/tc-one" "$from/mods/tc-two" "$from/themes" "$tmp/bin"
cp "$here/../.github/bun.sh" "$DOTFILES/.github/" && cp "$here/../.bun-version" "$DOTFILES/"
cp "$here/bundle-mods.mjs" "$here/pieces.mjs" "$here/fresh-engine.mjs" "$here/shared/serifs.js" "$from/" && mv "$from/serifs.js" "$from/shared/"
cp "$here/shared/look.js" "$from/shared/"
for name in tc-one tc-two; do printf '{ "name": "%s", "version": "0.1.21" }\n' "$name" > "$from/mods/$name/mod.json"; done
printf '#!/bin/bash\n[ "$1" != --version ] || echo "herdr-app 0.1.21"\n' > "$tmp/bin/herdr-app"
chmod +x "$tmp/bin/herdr-app"
run() { (PATH="$tmp/bin:$PATH" copy_herdr_app_mods 2>&1); }

# tc-one has a file for a press in a terminal, a script of its own that uses a shared file, and one that uses tc-two's.
printf 'export const used = "used by both";\nexport const spare = "used by one";\n' > "$from/shared/both.js"
printf 'export const told = 1;\n' > "$from/shared/told.js"
printf 'import { told } from "./told.js";\nexport const asks = told;\n' > "$from/shared/asks.js"
printf 'export const inside = "inside";\n' > "$from/mods/tc-one/inside.js"
printf 'import { View } from "gpui-kit";\nimport { used, spare } from "./shared/both.js";\nimport { inside } from "./inside.js";\nexport default class extends View { a = [used, spare, inside]; }\n' > "$from/mods/tc-one/main.js"
printf 'import { used } from "./shared/both.js";\nexport const handleLink = () => used;\n' > "$from/mods/tc-one/link.js"
printf 'import { asks } from "./shared/asks.js";\nimport { day } from "../tc-two/days.js";\nconsole.log(asks, day);\n' > "$from/mods/tc-one/script.mjs"
printf '<svg/>\n' > "$from/mods/tc-one/icon.svg"
printf 'export const day = "Monday";\n' > "$from/mods/tc-two/days.js"
printf 'import { used } from "./shared/both.js";\nexport default class { a = used; }\n' > "$from/mods/tc-two/main.js"
printf 'test\n' > "$from/mods/tc-two/main.test.mjs"

installed() { (cd "$to" && find . -type f | sort | tr '\n' ' '); }
all="./tc-one/icon.svg ./tc-one/link.js ./tc-one/main.js ./tc-one/mod.json ./tc-one/script.mjs ./tc-one/shared/asks.js ./tc-one/shared/told.js ./tc-two/days.js ./tc-two/main.js ./tc-two/mod.json "

# A computer that had them as many files, with one of its own among them.
without="$(bundle_herdr_mods() { :; }; run)"
[ -f "$to/tc-one/inside.js" ] && [ -f "$to/tc-one/shared/both.js" ] || fail "with no Bun the panels go in as the files they are; got: $without"
printf 'mine\n' > "$to/tc-one/mine.js"
first="$(run)"
[ "$(installed)" = "${all/.\/tc-one\/mod.json/./tc-one/mine.js ./tc-one/mod.json}" ] || fail "each panel's code is in one file, with only what's still read by name beside it, and a file of yours stays; got: $(installed) $first"
rm -f "$to/tc-one/mine.js"
grep -q 'from "gpui-kit"' "$to/tc-one/main.js" && grep -q '"inside"' "$to/tc-one/main.js" && ! grep -q '"\./' "$to/tc-one/main.js" "$to/tc-one/link.js" ||
  fail "a panel's file holds all it uses, and Herdr's own parts are still asked of Herdr; got: $(cat "$to/tc-one/main.js")"
[ "$(node "$to/tc-one/script.mjs")" = "1 Monday" ] || fail "a script still finds what it imports, another panel's too"
printf 'require("fs").appendFileSync("%s", process.argv[2] + "\\n");\n' "$(cygpath -m "$tmp/asked" 2>/dev/null || echo "$tmp/asked")" > "$from/fresh-engine.mjs"
sed -i.bak 's/require("fs")/(await import("node:fs"))/' "$from/fresh-engine.mjs" && rm "$from/fresh-engine.mjs.bak"
printf 'old\n' > "$to/tc-one/shared/gone.js"
again="$(run)"
case "$again" in *COPY*mods/*) fail "with nothing new, nothing is copied; got: $again" ;; esac
[ ! -f "$tmp/asked" ] || fail "and nobody waits for an answer on its way; got: $(cat "$tmp/asked")"
case "$again" in *"PRUNE $to/tc-one/shared/gone.js (no longer imported)"*) ;; *) fail "a file the repo no longer has is named as it goes; got: $again" ;; esac

# Herdr reloads a panel for an icon or manifest change too. A refusal must keep the old file.
printf 'if (process.argv[2] === process.env.REFUSE) process.exit(3);\n' >> "$from/fresh-engine.mjs"
for file in icon.svg mod.json; do
  cp "$to/tc-one/$file" "$tmp/original"
  printf '\n' >> "$from/mods/tc-one/$file"
  for flag in --room --sent; do
    : > "$tmp/asked"
    REFUSE="$flag" run >/dev/null
    grep -qx -- "$flag" "$tmp/asked" && cmp -s "$tmp/original" "$to/tc-one/$file" ||
      fail "$flag must be able to hold a change to $file alone"
  done
  run >/dev/null
  cmp -s "$from/mods/tc-one/$file" "$to/tc-one/$file" || fail "$file goes in once both checks pass"
done

# What a panel doesn't use doesn't load it again.
printf '// Says more.\nexport const used = "used by both";\nexport const spare = "changed";\n' > "$from/shared/both.js"
changed="$(run | awk '/COPY/ && /main\.js/ { print $4 }')"
[ "$changed" = herdr-app/mods/tc-one/main.js ] || fail "only the panel whose code came out different is copied; got: $changed"

# A fork's own custom.js takes the place of ours for a shared file that asks for it too, wherever each install has it.
fork="$tmp/fork" && cp -r "$from" "$fork"
printf 'export const CUSTOM = "ours";\n' > "$fork/shared/custom.js"
printf 'import { CUSTOM } from "./custom.js";\nexport const asks = CUSTOM;\n' > "$fork/shared/asks.js"
printf 'import { asks } from "./shared/asks.js";\nexport default asks;\n' > "$fork/mods/tc-two/main.js"
for at in a "b c"; do
  mkdir -p "$tmp/$at" && printf 'export const CUSTOM = "a fork'"'"'s";\n' > "$tmp/$at/custom.js"
  "$DOTFILES/.github/bun.sh" "$from/bundle-mods.mjs" "$fork" "$tmp/$at/out" "$tmp/$at/custom.js" || fail "a fork's panels are bundled"
done
grep -q "a fork's" "$tmp/a/out/tc-two/main.js" || fail "a fork's settings reach a shared file; got: $(cat "$tmp/a/out/tc-two/main.js")"
cmp -s "$tmp/a/out/tc-two/main.js" "$tmp/b c/out/tc-two/main.js" || fail "and the panel is the same from any folder"

# What a panel hands on to its next copy goes by the code that made it, and a change to the file that keeps it counts.
mkdir -p "$fork/mods/tc-docs" && printf '{}\n' > "$fork/mods/tc-docs/mod.json"
printf 'export default [globalThis.TC_CARRIES_ON, globalThis.TC_STORE_CODE];\n' > "$fork/mods/tc-docs/main.js"
for kept in one one two; do
  printf 'export const keeps = "%s";\n' "$kept" > "$fork/mods/tc-docs/store.js"
  "$DOTFILES/.github/bun.sh" "$from/bundle-mods.mjs" "$fork" "$tmp/kept" || fail "the Docs panel is bundled"
  cat "$tmp/kept/tc-docs/main.js" >> "$tmp/codes"
done
[ "$(grep -c '\[true, "[a-z0-9]*"\]' "$tmp/codes") $(grep '\[true, ' "$tmp/codes" | sort -u | grep -c .)" = "3 2" ] ||
  fail "two builds of the same code share a name, and one that keeps something else has its own; got: $(cat "$tmp/codes")"

# A file that has no say in what's handed on, like one that draws, changes the panel and not that name, and one that reads does change it.
printf 'export const READERS = ["read.js"];\nexport const APART = ["shared/looks.js"];\n' > "$fork/mods/tc-docs/own-code.js"
printf 'import { color } from "./shared/looks.js";\nexport const reads = (doc) => [doc, color];\n' > "$fork/mods/tc-docs/read.js"
printf 'import { reads } from "./read.js";\nexport default [globalThis.TC_CARRIES_ON, globalThis.TC_DOCS_CODE, reads];\n' > "$fork/mods/tc-docs/main.js"
code() { # code <color>: the name with a file of that color
  printf 'export const color = "%s";\n' "$1" > "$fork/shared/looks.js"
  "$DOTFILES/.github/bun.sh" "$from/bundle-mods.mjs" "$fork" "$tmp/kept" && grep -q "\"$1\"" "$tmp/kept/tc-docs/main.js" || fail "the Docs panel has the new color"
  grep -o '"[a-z0-9]*", reads' "$tmp/kept/tc-docs/main.js"
}
red="$(code red)" blue="$(code blue)"
[ -n "$red" ] && [ "$red" = "$blue" ] || fail "a new color leaves what was read of the docs as it is; got: $red and $blue"
printf 'import { color } from "./shared/looks.js";\nexport const reads = (doc) => [color, doc];\n' > "$fork/mods/tc-docs/read.js"
[ "$(code blue)" != "$blue" ] || fail "code that reads a doc another way has another name; got: $blue"

# The widths of Activity titles are worked out by each panel. Only a change to the reader needs a fresh log.
printf 'import { title } from "./shared/gist.js";\nexport default [globalThis.TC_LOG_CODE, title];\n' > "$fork/mods/tc-docs/main.js"
printf 'import { size } from "./look.js";\nexport const title = () => size;\n' > "$fork/shared/gist.js"
log_code() {
  printf 'export const size = %s;\n' "$1" > "$fork/shared/look.js"
  "$DOTFILES/.github/bun.sh" "$from/bundle-mods.mjs" "$fork" "$tmp/kept" || return 1
  grep -o '"[a-z0-9]*", title' "$tmp/kept/tc-docs/main.js"
}
small="$(log_code 12)" large="$(log_code 16)"
[ -n "$small" ] && [ "$small" = "$large" ] || fail "a new text size made Activity read the log again"
printf 'export const title = () => "updated";\n' > "$fork/shared/gist.js"
[ "$(log_code 16)" != "$large" ] || fail "a new headline reader needs a new log"

# Widths live in the drawing panel. The words a story keeps still count.
printf 'import { fit } from "./short-title.js";\nimport { shippedAs } from "./shipped.js";\nexport const title = () => fit(shippedAs());\n' > "$fork/shared/gist.js"
printf 'export const shippedAs = () => "one";\n' > "$fork/shared/shipped.js"
printf 'export const fit = word => word.slice(0, 7);\n' > "$fork/shared/short-title.js"
first="$(log_code 16)"
printf 'export const fit = word => word.slice(0, 8);\n' > "$fork/shared/short-title.js"
[ -n "$first" ] && [ "$(log_code 16)" = "$first" ] || fail "a new headline width made Activity read the log again"
printf 'export const shippedAs = () => "two";\n' > "$fork/shared/shipped.js"
[ "$(log_code 16)" != "$first" ] || fail "a change to the words kept in a story needs a new log"

# A size change shouldn't make the engine keep another copy of a large reader.
printf 'import { size } from "./look.js";\nexport const title = () => [size, "%s"];\n' "$(head -c 70000 /dev/zero | tr '\0' x)" > "$fork/shared/gist.js"
printf 'import { title } from "./shared/gist.js";\nexport default [title(), "%s"];\n' "$(head -c 70000 /dev/zero | tr '\0' y)" > "$fork/mods/tc-docs/main.js"
# The sidebar reads its code a piece at a time at the start, so none of them is a long one.
side="$fork/mods/tc-side"
mkdir -p "$side"
printf '{}\n' > "$side/mod.json"
for part in top lists foot; do
  printf 'export const %s = "%s";\n' "$part" "$(head -c 90000 /dev/zero | tr '\0' z)" > "$side/$part.js"
  printf 'import { %s } from "./%s.js";\n' "$part" "$part" >> "$side/main.js"
done
printf 'import { title } from "./shared/gist.js";\nexport default [title(), top, lists, foot];\n' >> "$side/main.js"
for size in 13 16; do
  printf 'export const size = %s;\n' "$size" > "$fork/shared/look.js"
  "$DOTFILES/.github/bun.sh" "$from/bundle-mods.mjs" "$fork" "$tmp/style-$size" || fail "style $size"
done
set -- "$tmp/style-16/tc-side/.pieces/"*.js
[ "$#" = 5 ] || fail "the sidebar has $# pieces for four files of 70 to 90 KB and its sizes"
for piece in "$@"; do
  [ -f "$tmp/style-13/tc-side/.pieces/${piece##*/}" ] || [ "$(wc -c < "$piece")" -lt 1000 ] || fail "the sidebar read its lists again for a size change"
done
changed=0
for piece in "$tmp/style-16/tc-docs/.pieces/"*.js; do
  [ -f "$tmp/style-13/tc-docs/.pieces/${piece##*/}" ] || changed=$((changed + $(wc -c < "$piece")))
done
[ "$changed" -gt 0 ] && [ "$changed" -lt 1000 ] || fail "the style change reloaded $changed bytes"

# A long panel goes in as pieces, before its main.js, and the panels on screen are asked to read those of a panel that changed.
printf 'export const used = "used by both";\nexport const spare = "changed";\n' > "$from/shared/both.js"
long() { # long <name> <word>: a file of 70KB that says the word
  printf 'import { used } from "./shared/both.js";\nexport const %s = () => [used, "%s"];\nexport const %sText = "%s";\n' "$1" "$2" "$1" "$(head -c 70000 /dev/zero | tr '\0' x)" > "$from/mods/tc-two/$1.js"
}
long left one && long right one
printf 'import { left, leftText } from "./left.js";\nimport { right, rightText } from "./right.js";\nimport { aside, asideText } from "./shared/aside.js";\nexport default class { a = [left(), right(), aside, leftText.length + rightText.length + asideText.length]; }\n' > "$from/mods/tc-two/main.js"
printf 'export const aside = "aside";\nexport const asideText = "%s";\n' "$(head -c 70000 /dev/zero | tr '\0' y)" > "$from/shared/aside.js"
printf 'import { appendFileSync } from "node:fs";\nimport { existsSync, readdirSync } from "node:fs";\nconst its = process.argv.at(-1).split("=");\nappendFileSync("%s", [its[0], readdirSync(its[1]).length, readdirSync(process.argv[2] + "/mods/tc-two/.pieces").length].join(" ") + "\\n");\n' "$(cygpath -m "$tmp/ahead" 2>/dev/null || echo "$tmp/ahead")" > "$from/read-ahead.mjs"
cut="$(run)"
pieces() { ls "$to/tc-two/.pieces" 2>/dev/null | wc -l | tr -d ' '; }
[ "$(pieces)" = 3 ] || fail "a long panel is in pieces; got: $(pieces) $cut"
[ "$(cat "$tmp/ahead")" = "tc-two 3 3" ] || fail "they're there when the panels are asked to read them, and only for the one that changed; got: $(cat "$tmp/ahead")"
shows() { (cd "$to/tc-two" && cp main.js main.mjs && node -e 'import("./main.mjs").then(({ default: One }) => console.log(JSON.stringify(new One().a)))'; rm -f main.mjs); }
[ "$(shows)" = '[["used by both","one"],["used by both","one"],"aside",210000]' ] || fail "and it does what it did in one; got: $(shows)"
before="$(ls "$to/tc-two/.pieces")"
long right two
(
  # A memory refusal has to happen before even the hidden pieces or a font refresh reach Herdr.
  mkdir -p "$HERDR_APP_DIR/layouts" "$HERDR_APP_DIR/.font-refresh"
  echo original > "$HERDR_APP_DIR/layouts/tc.json"
  cp "$to/tc-two/main.js" "$tmp/entry"
  echo old > "$HERDR_APP_DIR/commit.txt"
  node() {
    case "$2" in
      --room)
        [ -s "$4/tc-two/main.js" ] && [ -d "$4/.one/tc-two/.pieces" ] || return 1
        echo "  NOTE  try later"
        return 4 ;;
    esac
    command node "$@"
  }
  PATH="$tmp/bin:$PATH" copy_herdr_app_mods > "$tmp/held.log" 2>&1 || exit 1
  [ "$(grep -c 'NOTE  try later' "$tmp/held.log")" = 1 ] &&
    [ "$(cat "$tmp/ahead")" = "tc-two 3 3" ] &&
    [ "$(ls "$to/tc-two/.pieces")" = "$before" ] && cmp -s "$tmp/entry" "$to/tc-two/main.js" &&
    [ "$(cat "$HERDR_APP_DIR/commit.txt")" = old ] &&
    [ "$(wc -l < "$HERDR_APP_DIR/layouts/tc.json")" -eq 1 ]
) || fail "a deferred update changed the running panels, or read ahead: $(cat "$tmp/held.log")"
run > /dev/null
[ "$(pieces)" = 3 ] && [ "$(ls "$to/tc-two/.pieces")" != "$before" ] || fail "a change takes the old piece out; got: $(ls "$to/tc-two/.pieces")"
rm "$tmp/ahead"
one="$to/tc-two/.pieces/$(ls "$to/tc-two/.pieces" | head -n 1)"
good="$(cat "$one")"
: > "$one"
other="$to/tc-two/.pieces/$(ls "$to/tc-two/.pieces" | tail -n 1)"
cp "$other" "$tmp/original"
LC_ALL=C tr '[:alpha:]' '_' < "$tmp/original" > "$other"
run > /dev/null
[ "$(cat "$one")" = "$good" ] || fail "a damaged piece is put right"
cmp -s "$other" "$tmp/original" || fail "a piece of the right name and size but wrong contents is put right"
[ ! -f "$tmp/ahead" ] || fail "with nothing new nobody is asked; got: $(cat "$tmp/ahead")"
# An old piece that another program has open stays till the next install, and doesn't end this one.
(
  set -e
  aside="$tmp/held"
  mkdir -p "$aside"
  echo none.js > "$aside/tc-two.pieces"
  rm() { return 1; }
  drop_herdr_pieces tc-two
  echo on > "$aside/went"
)
[ -f "$tmp/held/went" ] && [ "$(pieces)" = 3 ] || fail "a piece that's held open doesn't end the install"
# With a disk that takes no more, the panel stays the one it was, whole.
long right three
was="$(cat "$to/tc-two/main.js")"
if (
  cp() { case "$*" in *.pieces*) return 1 ;; *) command cp "$@" ;; esac; }
  run
) > /dev/null 2>&1; then fail "an install that couldn't put a piece in says so"; fi
[ "$(cat "$to/tc-two/main.js")" = "$was" ] && [ "$(shows)" = '[["used by both","one"],["used by both","two"],"aside",210000]' ] || fail "and leaves the panel as it was; got: $(shows)"
# One that's new here isn't a folder of pieces alone while the others are read, which Herdr would lay out beside the panes.
rm -rf "$to/tc-two"
printf 'import { existsSync } from "node:fs";\nif (existsSync(process.argv[2] + "/mods/tc-two")) console.error("too soon");\n' > "$from/read-ahead.mjs"
long left four
cp -R "$from/mods/tc-one" "$tmp/one.kept"
printf '\nexport const more = "%s";\n' "$(date)" >> "$from/mods/tc-one/main.js"
said="$(run 2>&1)"
case "$said" in *"too soon"*) fail "a new panel's folder comes with all that's in it; got: $said" ;; esac
[ "$(shows)" = '[["used by both","four"],["used by both","three"],"aside",210000]' ] || fail "and it's whole; got: $(shows)"
rm -rf "$from/mods/tc-one" && mv "$tmp/one.kept" "$from/mods/tc-one"
printf 'export default class { a = 1; }\n' > "$from/mods/tc-two/main.js"
run > /dev/null
[ ! -d "$to/tc-two/.pieces" ] || fail "a panel that got short has no pieces left; got: $(ls -a "$to/tc-two")"

printf 'import { used } from "./shared/both.js";\nexport default class { a = used; }\n' > "$from/mods/tc-two/main.js"

# Code that's hard to cut says the same afterwards, in pieces or as the one file it was.
mkdir -p "$tmp/odd/herdr-app/shared"
cp "$here/bundle-mods.mjs" "$here/pieces.mjs" "$tmp/odd/herdr-app/"
cp "$here/shared/serifs.js" "$tmp/odd/herdr-app/shared/"
cp "$here/shared/look.js" "$tmp/odd/herdr-app/shared/"
odd="$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")"
node "$here/test/odd-panels.mjs" write "$odd/odd"
(cd "$tmp/odd" && "$here/../.github/bun.sh" herdr-app/bundle-mods.mjs herdr-app "$odd/odd-out") > /dev/null 2>&1 || fail "odd panels go in too"
said="$(node "$here/test/odd-panels.mjs" check "$odd/odd" "$odd/odd-out" 2>&1)" || fail "odd panels say the same once they're in; got: $(printf '%s' "$said" | grep -m 3 -E 'Error|^[+-]')"

# Each of ours is whole once it's cut, and its next copy reads nothing again.
said="$(cd "$here/.." && .github/bun.sh herdr-app/bundle-mods.mjs herdr-app "$tmp/ours" 2>&1)" && [ -z "$said" ] || fail "all our panels can be cut; got: $said"
check=
if command -v herdr-app >/dev/null; then check="$odd/slow"; fi
said="$(node "$here/test/cut-panels.mjs" "$odd/ours" "$check" 2>&1)" || fail "all our panels are whole; got: $(printf '%s' "$said" | head -n 12)"

# The timing window wraps Herdr's imports, in shared code too. Its panels must still reuse pieces on a reload.
timed="$tmp/timed/tc-two"
mkdir -p "$timed/shared"
printf 'export * from "node:path";\nexport const join = () => "counted";\n' > "$timed/stress-herdr.js"
printf 'export * from "node:path";\nexport const sep = "kit";\n' > "$timed/stress-kit.js"
printf 'import { join, basename } from "../stress-herdr.js";\nexport const called = basename(join());\nexport const text = "%s";\n' "$(head -c 70000 /dev/zero | tr '\0' x)" > "$timed/shared/look.js"
printf 'import { sep, dirname } from "./stress-kit.js";\nimport { called, text } from "./shared/look.js";\nexport default [called, dirname(sep + "/a"), text.length, "%s".length];\n' "$(head -c 70000 /dev/zero | tr '\0' y)" > "$timed/own.js"
(cd "$tmp/timed" && "$here/../.github/bun.sh" "$here/bundle-mods.mjs" --here tc-two/own.js) || fail "the timing window bundles its panel"
said="$(cd "$timed" && node -e 'import("./own.js").then(m => console.log(m.default.join(" "), globalThis.tcPieces?.made.size))')"
[ "$said" = "counted kit 70000 70000 2" ] || fail "the timing window counts calls and loads the same two pieces as a real panel; got: $said"

# One that Bun can't read leaves no panel half done.
printf 'export const used = ;\n' > "$from/shared/both.js"
broken="$(run)"
case "$broken" in *"WARN  the panels go in as many files"*"both.js:1:"*) ;; *) fail "code Bun can't read is a warning that names the file; got: $broken" ;; esac
[ -f "$to/tc-two/shared/both.js" ] || fail "and the panels go in as the files they are; got: $(installed)"

[ "$failed" = 1 ] || echo ok
exit "$failed"
