#!/usr/bin/env bash
# Tests for start-cloud.sh. Run: bash plugins/tc/skills/hq/start-cloud.test.sh
# hc, gh, claude and what notes a session are stand-ins first on PATH, so no session starts.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
unset CLAUDE_CONFIG_DIR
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
# It only notes: what the cloud is here, and another system's start, are the real one's.
fake cloud-sessions <<'EOF'
#!/usr/bin/env node
const words = process.argv.slice(2);
if (words[0] === "add") require("fs").writeFileSync(require("path").join(__dirname, "../added"), words.join("\n") + "\n");
else process.exitCode = require("child_process").spawnSync(process.execPath, [process.env.REAL, ...words], { stdio: "inherit" }).status;
EOF
export REAL="$here/../../../../bin/cloud-sessions.mjs"
cp "$here/../../../../bin/leak-check.mjs" "$tmp/bin/"
# By its Windows path, since node asks for that one.
export USERPROFILE="$HOME"
if command -v cygpath >/dev/null; then USERPROFILE=$(cygpath -m "$HOME") REAL=$(cygpath -m "$REAL"); fi
setting="$HOME/.config/cloud-sessions.json"
mkdir "$HOME/.config"
# Only hc starts it, never the script by itself.
fake claude <<'EOF'
#!/bin/bash
echo "claude $*" >>"$FAKE/calls"
EOF
git init -q "$tmp/repo"
printf 'Fix the list.\nSee https://claude.ai/code/session_other too.\n' >"$tmp/brief"
seen() {
  printf '%s\n' "  See https://claude.ai/code/session_other too." "Created cloud session: Fix the list" \
    "View: https://claude.ai/code/session_01Abc?from=cli&m=0" "Resume with: claude --teleport session_01Abc" >"$tmp/screen"
}
start() { rm -f "$tmp/run" "$tmp/added" "$tmp/calls"; out=$(bash "$here/start-cloud.sh" --repo "$tmp/repo" "$@" 2>&1); code=$?; }

nothing_ran() { [ ! -f "$tmp/run" ] && [ ! -f "$tmp/added" ] && [ ! -f "$tmp/calls" ] || fail "$1 started one"; }
# The second account's cloud isn't set up.
echo '{"cloud": "claude"}' >"$setting"
CLAUDE_CONFIG_DIR="$HOME/.claude2" start nav "$tmp/brief" "The list"
[ "$code" = 1 ] && case "$out" in *"do this task here"*) true ;; *) false ;; esac || fail "from the second account it says to do it here: $code $out"
nothing_ran "the second account"
rm "$setting"
# Off, with no file at all and by its word, before anything else is looked at.
seen
for off in "" '{"cloud": "off"}' 'claude'; do
  [ -z "$off" ] || printf '%s\n' "$off" >"$setting"
  start lists "$tmp/brief" "Goal"
  [ "$code" = 1 ] && [ "$(wc -l <<<"$out" | tr -d ' ')" = 1 ] && grep -q "^The cloud is off on this computer, .*start the task on this computer" <<<"$out" ||
    fail "with '$off' it says that it's off, got $code: $out"
  nothing_ran "'$off'"
done

echo '{"cloud": "claude"}' >"$setting"
owner=tommyxchow
git -C "$tmp/repo" remote add origin "git@github.com:$owner/imaginary-lilac.git"
echo "See https://github.com/$owner/imaginary-lilac/issues/2" >"$tmp/own"
start lists "$tmp/own" Goal
[ "$code" = 0 ] && grep -q imaginary-lilac "$tmp/run" || fail "a brief can name its own origin"
echo "See https://github.com/$owner/imaginary-lilac-other" >"$tmp/other"
start lists "$tmp/other" Goal
[ "$code" = 1 ] && ! grep -q imaginary-lilac <<<"$out" || fail "another project is still checked"
nothing_ran "a different personal project"
echo "row-120" >"$tmp/counter"
start lists "$tmp/counter" Goal
[ "$code" = 0 ] && grep -q 'stdin:1  lowercase ticket' <<<"$out" && ! grep -q row-120 <<<"$out" || fail "a cloud warning keeps its line but hides its value"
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

echo "Do you trust the files in this folder? Quuxcorp" >"$tmp/screen"
start lists "$tmp/brief" "Goal"
[ "$code" = 4 ] && grep -q "look at t9" <<<"$out" && ! grep -q Quuxcorp <<<"$out" || fail "with no id it gives only the address"
[ ! -f "$tmp/added" ] && ! grep -q "^rm" "$tmp/calls" || fail "and leaves its terminal"

seen
refused() { # <what> <pattern> <words...>
  local what=$1 pattern=$2
  shift 2
  start "$@"
  [ "$code" != 0 ] && [ ! -f "$tmp/added" ] && grep -q "$pattern" <<<"$out" || fail "$what, got $code: $out"
}
refused "a name that's no slug" "lowercase slug" "My list" "$tmp/brief" Goal; nothing_ran "a bad name"
longest=faster-home-keyboard-presses
refused "a 29-character name" "at most 28" "${longest}x" "$tmp/brief" Goal; nothing_ran "a long name"
refused "a brief that isn't there with a valid 28-character name" "empty or can't be read" "$longest" "$tmp/none" Goal; nothing_ran "no brief"
refused "a branch that can't be one" "can't be a branch" --branch "a b" lists "$tmp/brief" Goal; nothing_ran "a bad branch"
: >"$tmp/gh.out"
refused "nobody signed in to GitHub" "name the branch" lists "$tmp/brief" Goal; nothing_ran "no user"
rm "$tmp/gh.out"
: >"$tmp/run.fails"
refused "hc that doesn't start it" "didn't start it: .*no core" lists "$tmp/brief" Goal
rm "$tmp/run.fails"
export LEAK_CHECK_DENYLIST="$tmp/names"
echo Quuxcorp >"$tmp/names"
echo 'For Quuxcorp' >"$tmp/private"
refused "no repo checker" "denylisted name" lists "$tmp/private" Goal; nothing_ran "a private brief"
refused "a private goal" "denylisted name" lists "$tmp/brief" Quuxcorp; nothing_ran "a private goal"
git init -q "$tmp/Quuxcorp"
refused "a private path" "denylisted name" --repo "$tmp/Quuxcorp" lists "$tmp/brief" Goal; nothing_ran "a private path"
mkdir "$tmp/repo/bin"
echo 'let text = ""; process.stdin.on("data", (d) => (text += d)).on("end", () => { if (/list\./.test(text)) { console.log("line 1: a name"); process.exit(1); } });' >"$tmp/repo/bin/leak-check.mjs"
refused "a brief with something private in it" "its own leak check refused" lists "$tmp/brief" Goal; nothing_ran "a leak"

# How it stands, which only a repo that has the script for it can say.
asks_note() { grep -q "cloud-sessions.mjs note" "$1"; }
start lists "$tmp/dashes" "Goal"
[ "$code" = 0 ] && ! asks_note "$tmp/run" || fail "a repo without the script is asked for no note, got $code: $out"
: >"$tmp/repo/bin/cloud-sessions.mjs"
start lists "$tmp/dashes" "Goal"
grep -qF "node bin/cloud-sessions.mjs note me/lists <plan|build|review|uat|shipped> [--waits] \"" "$tmp/run" ||
  fail "one with it is, by its branch, got: $(cat "$tmp/run")"
grep -q "anyone on the internet may read" "$tmp/run" || fail "and is told who can read it"
start --branch "me/\$(x)" lists "$tmp/dashes" "Goal"
[ "$code" = 0 ] && ! asks_note "$tmp/run" || fail "a branch that can't stand in a command as it is has none"

# Another system: its own command has it all, and neither hc nor Claude is asked.
cat >"$tmp/their start.sh" <<'EOF'
#!/bin/bash
cat >"$FAKE/handed"
[ ! -f "$FAKE/theirs.fails" ] || { echo "no room" >&2; exit 1; }
echo box-1
echo https://box.example/s/1
EOF
theirs="$tmp/their start.sh"
! command -v cygpath >/dev/null || theirs=$(cygpath -m "$theirs")
jq -n --arg start "$theirs" '{cloud: {start: ["bash", $start]}}' >"$setting"
refused "another system's goal" "denylisted name" lists "$tmp/dashes" Quuxcorp
refused "another system's model" "denylisted name" --model Quuxcorp lists "$tmp/dashes" Goal
[ ! -f "$tmp/handed" ] || fail "a private field reached the provider"
start lists "$tmp/own" Goal
[ "$code" = 0 ] && grep -q imaginary-lilac "$tmp/handed" || fail "a custom provider can get its own origin"
printf -- '- fix $(touch %s/ran) `it` "now" \\ é\n' "$tmp" >"$tmp/odd"
start --branch ABC-1 --effort low lists "$tmp/odd" '/model lists "every" $HOME'
[ "$code" = 0 ] && [ "$out" = "box-1
https://box.example/s/1" ] || fail "another system's id and page are printed, got $code: $out"
nothing_ran "another system's"
[ "$(jq -r '.name, .goal, .branch, .model, .effort, .repo' "$tmp/handed" | tr -d '\r')" = "lists
/model lists \"every\" \$HOME
ABC-1
opus
low
$(git -C "$tmp/repo" rev-parse --show-toplevel)" ] || fail "and it has the rest, got: $(cat "$tmp/handed")"
said=$(jq -r .brief "$tmp/handed" | tr -d '\r')
[ "$(head -n 1 <<<"$said")" = "$(cat "$tmp/odd")" ] && [ ! -e "$tmp/ran" ] || fail "the brief goes as it is, got: $said"
grep -q "to the branch ABC-1 and to no other. Read another" <<<"$said" && ! grep -q "list_repos\|cloud-sessions.mjs" <<<"$said" ||
  fail "with its branch and none of Claude's tools, got: $said"
rm "$tmp/handed"
refused "a brief with something private in it, for another system" "can't go to this repo" lists "$tmp/brief" Goal
[ ! -f "$tmp/handed" ] || fail "a leak was handed over"
: >"$tmp/theirs.fails"
refused "another system that doesn't start it" "nothing was started.*no room" lists "$tmp/odd" Goal
rm "$tmp/theirs.fails"
# A name of its own is said, and never run.
odd_name='Box "$(touch ran)" `touch ran`'
for kind in '"claude"' "$(jq -n --arg start "$theirs" '{start: ["bash", $start]}')"; do
  jq -n --arg name "$odd_name" --argjson cloud "$kind" '{$name, $cloud}' >"$setting"
  start lists "$tmp/odd" Goal
  [ "$code" = 0 ] && [ "$(sed -n '3,$p' <<<"$out")" = "It runs in $odd_name." ] && [ ! -e ran ] && [ ! -e "$tmp/repo/ran" ] ||
    fail "the cloud's own name is said last, got $code: $out"
done
jq -n --arg name "$odd_name" '{$name, cloud: "off"}' >"$setting"
start lists "$tmp/odd" Goal
[ "$code" = 1 ] && grep -qF "$odd_name is off on this computer" <<<"$out" || fail "and where it's off, got $code: $out"
echo '{"cloud": "claude"}' >"$setting"

# The real command, linked as install.sh links it, in this test's own home: a stand-in once passed where no real start was noted.
rm -r "$tmp/repo/bin"
rm "$tmp/bin/cloud-sessions"
MSYS=winsymlinks:nativestrict ln -s "$here/../../../../bin/cloud-sessions.mjs" "$tmp/bin/cloud-sessions" || fail "the real command can't be linked"
start lists "$tmp/brief" "/model lists every model"
[ "$code" = 0 ] && ! grep -q "won't show it" <<<"$out" || fail "the real command notes it, got $code: $out"
noted="$HOME/.local/state/cloud-sessions/noted/session_01Abc.json"
[ "$(jq -r '.name, .goal, .branch' "$noted" 2>&1 | tr -d '\r')" = "lists
/model lists every model
me/lists" ] || fail "and keeps its words, got: $(cat "$noted" 2>&1)"

[ "$failed" = 0 ] && echo "start-cloud: all passed"
exit "$failed"
