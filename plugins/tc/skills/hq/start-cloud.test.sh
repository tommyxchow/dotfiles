#!/usr/bin/env bash
# Tests for start-cloud.sh. Run: bash plugins/tc/skills/hq/start-cloud.test.sh
# hc, gh and cloud-sessions are stand-ins first on PATH, so no session starts.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
fail() { echo "FAIL  $1"; failed=1; }

mkdir -p "$tmp/bin" "$tmp/home" "$tmp/repo"
export HOME="$tmp/home" FAKE="$tmp" PATH="$tmp/bin:$PATH" START_CLOUD_TRIES=1
fake() { cat >"$tmp/bin/$1" && chmod +x "$tmp/bin/$1"; }
# Each word of a start on a line of its own, with a brief's line ends as |.
fake hc <<'EOF'
#!/bin/bash
echo "$1 $2" >>"$FAKE/calls"
case "$1" in
  run)
    nl=$'\n'
    for word in "$@"; do printf '%s\n' "${word//$nl/|}"; done >"$FAKE/run"
    [ ! -f "$FAKE/run.fails" ] || { echo "no core" >&2; exit 1; }
    echo '{"address": "t9"}' ;;
  read) cat "$FAKE/screen" ;;
esac
EOF
fake gh <<'EOF'
#!/bin/bash
[ -f "$FAKE/gh.out" ] || echo me
EOF
# In node as the real one is, since on Windows only its own kind of program is given rewritten paths.
fake cloud-sessions <<'EOF'
#!/usr/bin/env node
require("fs").writeFileSync(require("path").join(__dirname, "../added"), process.argv.slice(2).join("\n") + "\n");
EOF
git init -q "$tmp/repo"
printf 'Fix the list.\nSee https://claude.ai/code/session_other too.\n' >"$tmp/brief"
seen() {
  printf '%s\n' "  See https://claude.ai/code/session_other too." "Created cloud session: Fix the list" \
    "View: https://claude.ai/code/session_01Abc?from=cli&m=0" "Resume with: claude --teleport session_01Abc" >"$tmp/screen"
}
start() { rm -f "$tmp/run" "$tmp/added" "$tmp/calls"; out=$(bash "$here/start-cloud.sh" --repo "$tmp/repo" "$@" 2>&1); code=$?; }

seen
start lists "$tmp/brief" "The list keeps its place"
[ "$code" = 0 ] && [ "$out" = "session_01Abc
https://claude.ai/code/session_01Abc" ] || fail "a start prints its id and page, got $code: $out"
grep -qx -- "--permission-mode" "$tmp/run" && grep -qx auto "$tmp/run" || fail "it starts in auto mode"
grep -q '^Fix the list.|.*to the branch me/lists and to no other.*Never call list_repos, add_repo' "$tmp/run" ||
  fail "the brief ends with its branch and what never to call: $(cat "$tmp/run")"
[ "$(sed -n '1,4p;6p' "$tmp/added")" = "add
session_01Abc
lists
Fix the list
$(git -C "$tmp/repo" rev-parse --show-toplevel)" ] && [ "$(sed -n 7p "$tmp/added")" = me/lists ] || fail "it's noted, got: $(cat "$tmp/added")"
grep -qx "rm t9" "$tmp/calls" || fail "its launch terminal goes"

start --branch ABC-1 lists "$tmp/brief" "Goal"
grep -q "to the branch ABC-1 and" "$tmp/run" && grep -qx ABC-1 "$tmp/added" || fail "a branch of its own"

printf -- '- fix it\n' >"$tmp/dashes"
start lists "$tmp/dashes" "/model lists every model"
grep -q '^Your task:|- fix it' "$tmp/run" || fail "a brief that starts with a dash isn't a flag"
[ "$(sed -n 5p "$tmp/added")" = "/model lists every model" ] || fail "a goal with a slash stays, got: $(cat "$tmp/added")"

echo "Do you trust the files in this folder?" >"$tmp/screen"
start lists "$tmp/brief" "Goal"
[ "$code" = 4 ] && grep -q "look at t9: Do you trust" <<<"$out" || fail "with no id it says what's on the screen, got $code: $out"
[ ! -f "$tmp/added" ] && ! grep -q "^rm" "$tmp/calls" || fail "and leaves its terminal"

seen
refused() { # <what> <pattern> <words...>
  local what=$1 pattern=$2
  shift 2
  start "$@"
  [ "$code" != 0 ] && [ ! -f "$tmp/added" ] && grep -q "$pattern" <<<"$out" || fail "$what, got $code: $out"
}
nothing_ran() { [ ! -f "$tmp/run" ] || fail "$1 started one"; }
refused "a name that's no slug" "lowercase slug" "My list" "$tmp/brief" Goal; nothing_ran "a bad name"
refused "a brief that isn't there" "empty or can't be read" lists "$tmp/none" Goal; nothing_ran "no brief"
refused "a branch that can't be one" "can't be a branch" --branch "a b" lists "$tmp/brief" Goal; nothing_ran "a bad branch"
: >"$tmp/gh.out"
refused "nobody signed in to GitHub" "name the branch" lists "$tmp/brief" Goal; nothing_ran "no user"
rm "$tmp/gh.out"
: >"$tmp/run.fails"
refused "hc that doesn't start it" "didn't start it: .*no core" lists "$tmp/brief" Goal
rm "$tmp/run.fails"
mkdir "$tmp/repo/bin"
echo 'let text = ""; process.stdin.on("data", (d) => (text += d)).on("end", () => { if (/list\./.test(text)) { console.log("line 1: a name"); process.exit(1); } });' >"$tmp/repo/bin/leak-check.mjs"
refused "a brief with something private in it" "can't go to this repo: line 1: a name" lists "$tmp/brief" Goal; nothing_ran "a leak"

# The real command, linked as install.sh links it, in this test's own home: a stand-in once passed where no real start was noted.
rm -r "$tmp/repo/bin"
rm "$tmp/bin/cloud-sessions"
MSYS=winsymlinks:nativestrict ln -s "$here/../../../../bin/cloud-sessions.mjs" "$tmp/bin/cloud-sessions" || fail "the real command can't be linked"
# By its Windows path, since the script has nothing rewritten for this call.
export USERPROFILE="$HOME"
! command -v cygpath >/dev/null || USERPROFILE=$(cygpath -m "$HOME")
start lists "$tmp/brief" "/model lists every model"
[ "$code" = 0 ] && ! grep -q "won't show it" <<<"$out" || fail "the real command notes it, got $code: $out"
noted="$HOME/.local/state/cloud-sessions/noted/session_01Abc.json"
[ "$(jq -r '.name, .goal, .branch' "$noted" 2>&1 | tr -d '\r')" = "lists
/model lists every model
me/lists" ] || fail "and keeps its words, got: $(cat "$noted" 2>&1)"

[ "$failed" = 0 ] && echo "start-cloud: all passed"
exit "$failed"
