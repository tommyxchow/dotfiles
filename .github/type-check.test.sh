#!/usr/bin/env bash
# Tests for type-check.sh, on a small repo of its own with a stand-in for Bun and for Herdr. Run: bash .github/type-check.test.sh
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d) || exit 1
trap 'cd /; rm -rf "${tmp:?}"' EXIT
failed=0
fail() { echo "FAIL  $1"; sed 's/^/        /' <<<"$out"; failed=1; }
unset HERDR_APP HERDR_RELEASES HERDR_APP_HOME
mkdir -p "$tmp/repo/herdr-app" "$tmp/bin" "$tmp/net/herdr-app" && cd "$tmp/repo" && git init -q || exit 1
real=$(command -v bun) # For all but the check, which is what the stand-in is of.
export PATH="$tmp/bin:$PATH"
types=herdr-app/types/gpui-kit.d.ts
# app <file> <version>: a Herdr that fails the check of an empty mod, as the real one does, after writing its types.
app() {
  printf '#!/bin/bash\n[ "$1" = --version ] && echo "herdr-app %s" && exit\n[ "$1" = check ] && [ -d "$HERDR_APP_HOME" ] && echo "types of %s" >"$2/gpui-kit.d.ts"\nexit 1\n' "$2" "$2" >"$1"
  chmod +x "$1"
}
printf '#!/bin/bash\n[ "$1" = --version ] && cat "%s" && exit\n[ "$1" = check ] || exec "%s" "$@"\necho "bun $*"; cat broken 2>/dev/null && exit 1 || exit 0\n' "$here/../.bun-version" "$real" >"$tmp/bin/bun"; chmod +x "$tmp/bin/bun"
run() { out=$(bash "$here/type-check.sh" "$@" 2>&1); }

app "$tmp/bin/herdr-app" 1.0
run || fail "code with no type error passes"
[ "$(cat $types)" = "types of 1.0" ] && grep -qx 'bun check -p herdr-app/tsconfig.json --no-pretty --all' <<<"$out" || fail "against the types of the Herdr that's installed"
grep -q 'types of herdr-app 1.0' <<<"$out" || fail "and says which that was"
app "$tmp/bin/herdr-app" 1.1
run; [ "$(cat $types)" = "types of 1.1" ] || fail "an update of Herdr brings its own types"
echo 'a.js(1,2): error TS1: no' >broken
run; end=$?; [ "$end" = 1 ] && grep -q '^a.js(1,2)' <<<"$out" && ! grep -q '^No type errors' <<<"$out" || fail "a type error fails it, and is shown"
rm broken; mkdir -p deep/er
out=$(cd deep/er && bash "$here/type-check.sh" 2>&1) && [ ! -e deep/er/herdr-app ] || fail "it does the same from a folder further down"
rm $types
run types && [ -s $types ] && ! grep -q 'bun check' <<<"$out" || fail "types only gets those"

# With no Herdr installed, as on GitHub.
printf '#!/bin/bash\n[ "$1" = -m ] && echo x86_64 || echo Linux\n' >"$tmp/bin/uname"; chmod +x "$tmp/bin/uname"
app "$tmp/net/herdr-app/herdr-app" 2.0
(cd "$tmp/net" && tar -czf app.tar.gz herdr-app)
net=$(cygpath -m "$tmp/net" 2>/dev/null || echo "$tmp/net"); net=file:///${net#/}
sum() { node -p 'crypto.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex")' "$1"; }
# release <checksum>: what the newest release says it is.
release() { printf '{ "targets": { "linux-x86_64": { "url": "%s/app.tar.gz", "sha256": "%s" } } }' "$net" "$1" >"$tmp/net/latest.json"; }
export HERDR_APP=no-herdr HERDR_RELEASES=$net/latest.json
release "$(sum "$tmp/net/app.tar.gz")"
run && [ "$(cat $types)" = "types of 2.0" ] && grep -q 'herdr-app 2.0' <<<"$out" || fail "with no Herdr it's the newest release's types"
# A newer Herdr than the panels are made for, which has errors of its own.
mkdir -p herdr-app/mods/tc-a herdr-app/mods/tc-b "$tmp/net/1.9"
echo '{ "cloned_from": { "version": "1.9" } }' >herdr-app/mods/tc-a/mod.json; echo '{ "place": "none" }' >herdr-app/mods/tc-b/mod.json
app "$tmp/old-app" 1.9; mkdir "$tmp/old" && mv "$tmp/old-app" "$tmp/old/herdr-app" && (cd "$tmp/old" && tar -czf "$tmp/net/1.9/app.tar.gz" herdr-app)
printf '{ "targets": { "linux-x86_64": { "url": "%s/1.9/app.tar.gz", "sha256": "%s" } } }' "$net" "$(sum "$tmp/net/1.9/app.tar.gz")" >"$tmp/net/1.9/manifest.json"
printf '#!/bin/bash\n[ "$1" = --version ] && cat "%s" && exit\n[ "$1" = check ] || exec "%s" "$@"\ngrep -q "$(cat bad-with 2>/dev/null || echo none)" %s && echo "a.js(1,2): error with $(cat %s)" && exit 1\nexit 0\n' \
  "$here/../.bun-version" "$real" $types $types >"$tmp/bin/bun"
echo 'types of 2.0' >bad-with
run || fail "errors that only the newest release has don't fail it"
grep -q '^::warning::.*new with herdr-app 2.0.*made for 1.9' <<<"$out" && grep -q '^a.js.*types of 2.0' <<<"$out" || fail "but it warns, names both and shows them"
echo 'types of' >bad-with
run && fail "an error with the one the panels are made for too fails it"
grep -q '^a.js.*types of 1.9' <<<"$out" && ! grep -q '::warning::' <<<"$out" || fail "and is shown"
mv "$tmp/net/app.tar.gz" "$tmp/net/good.tar.gz"; mkdir "$tmp/bad"; printf '#!/bin/bash\nexit 1\n' >"$tmp/bad/herdr-app"; chmod +x "$tmp/bad/herdr-app"
(cd "$tmp/bad" && tar -czf "$tmp/net/app.tar.gz" herdr-app); release "$(sum "$tmp/net/app.tar.gz")"
run; [ $? = 1 ] && grep -q '^a.js.*types of 1.9' <<<"$out" || fail "a newest release that can't write its types leaves the check to the one the panels are made for"
mv "$tmp/net/good.tar.gz" "$tmp/net/app.tar.gz"; release "$(sum "$tmp/net/app.tar.gz")"
mv "$tmp/net/1.9" "$tmp/net/away"
run; [ $? = 75 ] && grep -q '^a.js' <<<"$out" || fail "with that one not to be had it can't say whose they are"
echo '{ "cloned_from": { "version": "2.0" } }' >herdr-app/mods/tc-b/mod.json
run; [ $? = 1 ] || fail "made for the newest one, its errors are ours"
app "$tmp/bin/herdr-app" 2.1; echo '{}' >herdr-app/mods/tc-b/mod.json
out=$(HERDR_APP=herdr-app bash "$here/type-check.sh" 2>&1); [ $? = 1 ] || fail "and one that's installed is never let off"
rm bad-with; rm $types; release 00
run; end=$?; [ "$end" = 75 ] && [ ! -e $types ] || fail "but never of a download that isn't what the release says"
HERDR_RELEASES=$net/gone.json
run; end=$?; [ "$end" = 75 ] && tail -n 1 <<<"$out" | grep -q "^type-check: couldn't get Herdr's types" && ! grep -q 'bun check' <<<"$out" ||
  fail "with none to be had it checks nothing and says so, with an end of its own"
printf '#!/bin/bash\necho Darwin\n' >"$tmp/bin/uname"; HERDR_RELEASES=$net/latest.json
run; [ $? = 75 ] || fail "only Linux fetches it"
[ "$failed" = 0 ] && echo "All passed."
exit "$failed"
