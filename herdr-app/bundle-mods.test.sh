#!/usr/bin/env bash
# Tests for bundle-mods.mjs and what install-mods.sh does with it. Run: bash herdr-app/bundle-mods.test.sh
# Each case installs a fake repo's panels into a scratch folder, with a stub herdr-app on PATH and the real Bun.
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
cp "$here/bundle-mods.mjs" "$here/shared/serifs.js" "$from/" && mv "$from/serifs.js" "$from/shared/"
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

# One that Bun can't read leaves no panel half done.
printf 'export const used = ;\n' > "$from/shared/both.js"
broken="$(run)"
case "$broken" in *"WARN  the panels go in as many files"*"both.js:1:"*) ;; *) fail "code Bun can't read is a warning that names the file; got: $broken" ;; esac
[ -f "$to/tc-two/shared/both.js" ] || fail "and the panels go in as the files they are; got: $(installed)"

[ "$failed" = 1 ] || echo ok
exit "$failed"
