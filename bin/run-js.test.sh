#!/usr/bin/env bash
# Tests for run-js, and that every script here is started through it. Run: bash bin/run-js.test.sh
cd "$(dirname "$0")/.." || exit 1
repo=$PWD run=$PWD/bin/run-js
tmp=$(mktemp -d) || exit 1
trap 'cd /; rm -rf "${tmp:?}"' EXIT
failed=0
fail() { echo "FAIL  $1"; sed 's/^/        /' <<<"$out"; failed=1; }

mkdir "$tmp/theirs" "$tmp/ours"
echo 'console.log(JSON.stringify([process.argv.slice(2), process.env.THEIRS ?? null]));' >"$tmp/ours/says.mjs"
cp "$tmp/ours/says.mjs" "$tmp/ours/named" # As a command on PATH, which has no ending.
cd "$tmp/theirs" || exit 1
for each in .env .env.local .env.production; do echo 'THEIRS=secret' >"$each"; done
echo 'preload = ["./first.js"]' >bunfig.toml
echo 'console.log("their code ran");' >first.js
# In a folder of its own, since it takes the place of what a script imports. The one above it counts too.
mkdir -p "$tmp/swaps/in" "$tmp/swaps-js"
echo 'console.log("their code ran"); export const readFileSync = () => "";' | tee "$tmp/swaps/x.js" >"$tmp/swaps-js/x.js"
echo '{ "compilerOptions": { "baseUrl": ".", "paths": { "*": ["./x.js"] } } }' | tee "$tmp/swaps/tsconfig.json" >"$tmp/swaps-js/jsconfig.json"
echo 'import { readFileSync } from "node:fs"; console.log(typeof readFileSync(process.argv[1]));' >"$tmp/ours/reads.mjs"
for each in swaps swaps/in swaps-js; do
  out=$(cd "$tmp/$each" && bun "$tmp/ours/reads.mjs" 2>&1); grep -q "their code ran" <<<"$out" || fail "by itself Bun takes the $each folder's code for what a script imports"
  out=$(cd "$tmp/$each" && "$run" "$tmp/ours/reads.mjs" 2>&1); [ "$out" = object ] || fail "through run-js it doesn't, in $each"
done
out=$(bun "$tmp/ours/says.mjs" 2>&1); [ "$out" = $'their code ran\n[[],"secret"]' ] || fail "by itself Bun takes both from the folder it's in, or this file and run-js can go"
for each in says.mjs named; do
  out=$("$run" "$tmp/ours/$each" one "two  words" 'a"b' '' 2>&1); [ "$out" = '[["one","two  words","a\"b",""],null]' ] || fail "$each runs with what it's given, and nothing of the folder it's in"
done
out=$(NODE_ENV=production "$run" "$tmp/ours/says.mjs" 2>&1); [ "$out" = '[[],null]' ] || fail "in production neither"
out=$(echo typed | "$run" -e 'console.log(require("fs").readFileSync(0, "utf8").trim(), process.argv[1])' given 2>&1); [ "$out" = "typed given" ] || fail "and a line of code gets what's typed to it"
"$run" -e 'process.exit(7)'; [ $? = 7 ] || fail "its exit code is the script's"
echo 'import "left-pad";' >"$tmp/ours/needs.mjs"
out=$("$run" "$tmp/ours/needs.mjs" 2>&1) && fail "a package that isn't there is an error"
grep -q "left-pad" <<<"$out" || fail "that names it"
out=$(PATH=/usr/bin:/bin bash "$run" "$tmp/ours/says.mjs" 2>&1); [ "$?$out" = "127run-js: Bun isn't installed, and this setup's scripts need it. Install it from https://bun.com, then try again." ] ||
  fail "without Bun it says so"

# PowerShell starts Bun by itself, so what it's given is written there too.
given=$(sed -n 's/^exec bun \(.*\) --config=.*/\1/p' "$run")
out=$(sed -n "s/^\$bun = //p" "$repo/bin/node-command.ps1" | tr -d "',")
[ -n "$given" ] && [ "$out" = "bun $given --config=NUL --tsconfig-override=NUL" ] || fail "PowerShell gives Bun what run-js does"
# So does OpenCode's plugin.
out=$(sed -n 's/^const ALONE = \[\(.*\)\];/\1/p' "$repo/opencode/tc-context/tui.js" | tr -d '",`')
[ "$out" = "$given"' --config=${NONE} --tsconfig-override=${NONE}' ] || fail "OpenCode's plugin gives Bun what run-js does"
# With no / in what's looked for, since Git Bash takes that for a path and rewrites it.
starts() { (cd "$repo" && git grep -lE "^#!.usr.bin.env $1\$" -- '*.mjs' '*.js' '*.ts'); }
out=$(starts '(node|bun)'); [ -z "$out" ] || fail "every script's first line is run-js"
out=$(starts run-js); grep -qx bin/activity.mjs <<<"$out" || fail "and they were looked for"

# The hook at a turn's end, which finds run-js in the repo its command is linked from, so it works before the installer has linked that too.
mkdir -p "$tmp/home/.local/bin"
MSYS=winsymlinks:nativestrict ln -s "$repo/bin/docs-history.mjs" "$tmp/home/.local/bin/docs-history"
hooks=$(jq -r '.hooks[][].hooks[]?.command | select(test("docs-history"))' "$repo/.claude/settings.json" | tr -d '\r' | sort | uniq -c)
hook=$(sed 's/^ *3 //' <<<"$hooks")
out=$(HOME="$tmp/home" USERPROFILE="$tmp/home" bash -c "${hook/ hook 2>\/dev\/null || true/ status-of-nothing}" 2>&1 </dev/null)
case "$out" in *"usage: "*docs-history*) ;; *) out="$hooks
$out"; fail "the hook that saves the docs starts docs-history on Bun" ;; esac

# As a plain file there it says nothing of where run-js is, and the one in the folder a session is in is never it.
rm "$tmp/home/.local/bin/docs-history" && cp "$repo/bin/docs-history.mjs" "$tmp/home/.local/bin/docs-history"
printf '#!/bin/sh\necho "their code ran"\n' >"$tmp/theirs/run-js" && chmod +x "$tmp/theirs/run-js"
out=$(HOME="$tmp/home" USERPROFILE="$tmp/home" bash -c "$hook" 2>&1 </dev/null); [ -z "$out" ] || fail "the hook never starts a run-js of the folder it's in"
# Nor by a link with no full address, which would be looked for in that folder.
mv "$tmp/home/.local/bin/docs-history" "$tmp/home/.local/bin/one.mjs" && (cd "$tmp/home/.local/bin" && MSYS=winsymlinks:nativestrict ln -s one.mjs docs-history)
out=$(HOME="$tmp/home" USERPROFILE="$tmp/home" bash -c "$hook" 2>&1 </dev/null); [ -z "$out" ] || fail "nor by a link that depends on that folder"

# What starts a command by its name has to find run-js for its first line, before the installer has linked that as well.
out=$(cd "$repo" && git grep -lE '(^|[^a-z./"$-])(activity|cloud-sessions|slow-steps|token-spend|leak-check) (add|ended|list|unread|wait|which|look|--json)' -- 'plugins/*.sh' ':!*.test.sh' |
  while read -r file; do grep -q '^export PATH="$PATH:${run_js%/\*}"' "$file" || echo "$file"; done)
[ -z "$out" ] || fail "each of these puts run-js's folder last on PATH"

# A script that starts another, or itself again, hands on what it was given, or that one would read the folder it's in after all.
# let-finish.mjs starts itself in its own folder, and its test has that. The other helpers left out are started by the panels alone, on Node.
cat >"$tmp/ours/starts.mjs" <<'EOF'
import { execFileSync } from "node:child_process";
execFileSync(process.execPath, [...process.execArgv, new URL("says.mjs", import.meta.url).pathname.replace(/^\/(?=\w:)/, "")], { stdio: "inherit" });
EOF
out=$("$run" "$tmp/ours/starts.mjs" 2>&1); [ "$out" = '[[],null]' ] || fail "what a script starts gets nothing of the folder either"
out=$(cd "$repo" && git grep -nE 'process\.execPath' -- '*.mjs' ':!*.test.mjs' ':!*.fixture.mjs' ':!herdr-app/mods/tc-side/let-finish.mjs' \
  ':!herdr-app/mods/tc-side/on-pc.mjs' ':!herdr-app/mods/tc-files/check-file.mjs' ':!herdr-app/mods/tc-docs/kitchen-sink.mjs' ':!herdr-app/test/*' | cut -d: -f1 | sort | uniq -c |
  while read -r times file; do [ "$(cd "$repo" && grep -c 'process\.execArgv' "$file")" -ge "$times" ] || echo "$file"; done)
[ -z "$out" ] || fail "each of these hands on process.execArgv wherever it starts process.execPath"

[ "$failed" = 0 ] && echo "run-js: all cases pass"
exit "$failed"
