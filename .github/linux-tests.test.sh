#!/usr/bin/env bash
# Tests for linux-tests.sh, on a small repo of its own and with a stand-in for WSL. Run: bash .github/linux-tests.test.sh
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d) || exit 1
trap 'cd /; rm -rf "${tmp:?}"' EXIT
failed=0
fail() { echo "FAIL  $1"; sed 's/^/        /' <<<"$out"; failed=1; }
export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
export HOME="$tmp/home" USERPROFILE="$tmp/home" STUB="$tmp" PATH="$tmp/bin:$PATH"
git config --global core.autocrlf input
mkdir -p "$tmp/bin" "$HOME" "$tmp/repo/.github" && cd "$tmp/repo" && git init -q || exit 1
cp "$here/linux-tests.sh" "$here/linux-tests-inside.sh" .github/
echo 'echo "run-tests here: $*"; pwd >"$STUB/where"' >.github/run-tests.sh
# GitHub has no answer, unless a case says what it is.
printf '%s\n' 'import fs from "node:fs";' 'const at = process.env.STUB + "/github";' \
  'fs.existsSync(".bun-version") || console.log("in another folder"); if (fs.existsSync(at)) { console.log("github: " + process.argv.slice(2)); process.exitCode = Number(fs.readFileSync(at)); } else process.exitCode = 75;' \
  >.github/github-tests.mjs
# The random presses say nothing, as for a change to no panel, unless a case says how they end.
mkdir herdr-app
printf '%s\n' 'import fs from "node:fs";' 'const at = process.env.STUB + "/presses";' \
  'if (fs.existsSync(process.env.STUB + "/signal")) { const by = process.env.PRESSES_BESIDE, check = () => { if (fs.existsSync(by + ".stop") || fs.existsSync(by + ".tested")) { console.log(fs.existsSync(by + ".stop") ? "stop" : "tested"); process.exit(); } }; setTimeout(() => process.exit(1), 5000); fs.watch(process.env.STUB, check); check(); }' \
  'if (process.env.PRESSES_BESIDE && fs.existsSync(process.env.STUB + "/hangs")) { fs.writeFileSync(process.env.STUB + "/pressing", ""); const by = process.env.PRESSES_BESIDE, until = Date.now() + 20000; while (Date.now() < until && !fs.existsSync(by + ".stop")); fs.writeFileSync(process.env.STUB + "/stopped", String(fs.existsSync(by + ".stop"))); }' \
  'if (fs.existsSync(at)) { console.log("presses: " + process.argv.slice(2)); process.exitCode = Number(fs.readFileSync(at)); }' >herdr-app/presses.mjs
printf '#!/bin/bash\necho "$*" >>"$STUB/noted"\n' >"$tmp/bin/slow-steps"; chmod +x "$tmp/bin/slow-steps"
echo 1.5.0 >.bun-version; echo one >kept; echo two >gone; echo ignored >.gitignore
git add . && git commit -qm base && git update-ref refs/remotes/origin/main HEAD
git init -q --bare "$tmp/linux.git"

# A WSL whose only Linux is named in $STUB/names. It takes what git sends, and notes what it was asked to run.
cat >"$tmp/bin/wsl.exe" <<'STUB'
#!/bin/bash
case "$*" in
  "-l -q") cat "$STUB/names" 2>/dev/null ;;
  --version) printf 'WSL version: 3.0.5.0\r\n' ;;
  --install*) echo dotfiles-tests >>"$STUB/names" ;;
  "--unregister dotfiles-tests") grep -v dotfiles-tests "$STUB/names" >"$STUB/left"; mv "$STUB/left" "$STUB/names" ;;
  *" git receive-pack "*) cd "$STUB" && git receive-pack linux.git ;;
  *"bash -s") read -r first; cat >/dev/null; echo "$first" >>"$STUB/asked"; exit "$(cat "$STUB/code-${first:7:3}" 2>/dev/null || echo 0)" ;;
esac
STUB
printf '#!/bin/bash\necho "  \\"tag_name\\": \\"$(cat "$STUB/newest")\\","\n' >"$tmp/bin/curl"
chmod +x "$tmp/bin/wsl.exe" "$tmp/bin/curl"
echo 3.0.5 >"$tmp/newest"

out=$(bash .github/linux-tests.sh here changed 2>&1)
[ "$out" = "run-tests here: changed" ] || fail "with no such Linux the tests run here"

echo 0 >"$tmp/github"
out=$(bash .github/linux-tests.sh changed 2>&1) && [ "$out" = "github: changed" ] || fail "GitHub's pass is the answer, and nothing runs here"
grep -qE '^note tests [0-9]+$' "$tmp/noted" || fail "and how long it took is noted"
out=$(bash .github/linux-tests.sh here changed 2>&1); [ "$out" = "run-tests here: changed" ] || fail "here sends nothing to GitHub"
out=$(bash .github/linux-tests.sh shell 1/2 2>&1); [ "$out" = "run-tests here: shell 1/2" ] || fail "nor does a part"
echo 1 >"$tmp/github"
out=$(bash .github/linux-tests.sh changed 2>&1) && fail "a test that fails there fails it"
[ "$out" = "github: changed" ] || fail "and isn't run again here"
echo 75 >"$tmp/github"
out=$(bash .github/linux-tests.sh node 2>&1); [ "$?$out" = "75github: node" ] || fail "with no answer from GitHub the runner stops"
touch "$tmp/signal"
TMPDIR="$tmp" TEMP="$tmp" TMP="$tmp" bash .github/linux-tests.sh changed >"$tmp/result" 2>&1
code=$?; out=$(cat "$tmp/result")
[ "$code" = 75 ] && [ "$out" = $'github: changed\nstop' ] || fail "a GitHub refusal stops the presses immediately"
rm "$tmp/signal"
echo 130 >"$tmp/github"
out=$(bash .github/linux-tests.sh changed 2>&1); [ "$?$out" = "130github: changed" ] || fail "one that was stopped doesn't start them here"
echo 75 >"$tmp/github"
rm "$tmp/where"
out=$(cd "$tmp" && bash repo/.github/linux-tests.sh here changed 2>&1); [ "$out" = "run-tests here: changed" ] && [ "$(cat "$tmp/where")" = "$PWD" ] ||
  fail "started from another folder it tests the checkout it's in: $(cat "$tmp/where")"
echo 0 >"$tmp/github"; echo 0 >"$tmp/presses"
out=$(bash .github/linux-tests.sh changed 2>&1) && [ "$out" = $'github: changed\npresses: --push' ] || fail "the random presses run beside GitHub's tests"
out=$(bash .github/linux-tests.sh node 2>&1); [ "$out" = "github: node" ] || fail "and only for what changed"
echo 1 >"$tmp/presses"
out=$(bash .github/linux-tests.sh changed 2>&1) && fail "an error they find fails it"
echo 75 >"$tmp/github"
out=$(bash .github/linux-tests.sh changed 2>&1) && fail "also with no answer from GitHub"
rm "$tmp/github" "$tmp/presses"
# The type check of Herdr's pages is always on this computer, which has Herdr, and says nothing when all is well.
echo '{}' >herdr-app/tsconfig.json; echo 'cat "$STUB/types" 2>/dev/null; exit "$(cat "$STUB/types-end" 2>/dev/null || echo 0)"' >.github/type-check.sh
echo 0 >"$tmp/github"
out=$(bash .github/linux-tests.sh changed 2>&1) && [ "$out" = "github: changed" ] || fail "GitHub's pass with no type error passes"
echo "a.js(1,2): error" >"$tmp/types"; echo 1 >"$tmp/types-end"
out=$(bash .github/linux-tests.sh changed 2>&1) && fail "a type error fails it, whatever GitHub says"
grep -qF "a.js(1,2): error" <<<"$out" || fail "and is shown"
out=$(bash .github/linux-tests.sh node 2>&1) && [ "$out" = "github: node" ] || fail "but only for what changed"
echo "couldn't get them" >"$tmp/types"; echo 75 >"$tmp/types-end"
out=$(bash .github/linux-tests.sh changed 2>&1) && grep -q "couldn't get them" <<<"$out" || fail "with no types to be had it passes and says so"
rm "$tmp/github" "$tmp/types" "$tmp/types-end" herdr-app/tsconfig.json .github/type-check.sh
# Stopped by its own id, as a session's stop does.
echo 0 >"$tmp/github"; : >"$tmp/hangs"
bash .github/linux-tests.sh changed >/dev/null 2>&1 &
stops=$!
for _ in $(seq 200); do [ ! -e "$tmp/pressing" ] || break; sleep 0.1; done; kill -TERM "$stops"; wait "$stops"
out=$(cat "$tmp/stopped" 2>&1); [ "$out" = true ] || fail "a stop has the presses close their window"
rm -f "$tmp/github" "$tmp/hangs" "$tmp/pressing" "$tmp/stopped"

# Making it, beside a Linux of the user's own.
state="$HOME/.local/state/linux-tests"
echo Ubuntu >"$tmp/names"
echo 1 >"$tmp/code-set"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "a setup that fails says so"
[ "$(cat "$tmp/names")" = Ubuntu ] && [ ! -e "$HOME/.wslconfig" ] || { out=$(cat "$tmp/names"); fail "and leaves nothing of it, and the user's own"; }
rm "$tmp/code-set"
# One that was cut off: it's listed and not ready.
echo dotfiles-tests >>"$tmp/names"; touch "$state/setting-up"
out=$(bash .github/linux-tests.sh here changed 2>&1); [ "$out" = "run-tests here: changed" ] || fail "while it's being made, the tests run here"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "two setups at once"
touch -t 202601010000 "$state/setting-up"
out=$(bash .github/linux-tests.sh setup 2>&1) || fail "a setup after one that was cut off works"
[ "$(tr '\n' ' ' <"$tmp/names")" = "Ubuntu dotfiles-tests " ] || { out=$(cat "$tmp/names"); fail "and makes it anew, once"; }
grep -qx memory=8GB "$HOME/.wslconfig" || fail "with a limit on what WSL takes"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "a second one is refused"
rm "$state/ready"; echo mine >"$HOME/.wslconfig"; touch -t 202601010000 "$state/setting-up"
out=$(bash .github/linux-tests.sh setup 2>&1); [ "$(cat "$HOME/.wslconfig")" = mine ] || fail "a .wslconfig that's there stays"

printf 'Ubuntu\r\ndotfiles-tests\r\n' >"$tmp/names"; : >"$tmp/asked"
touch "$HOME/.local/state/linux-tests/updated"
echo edited >kept; rm gone; echo new >added; echo secret >ignored; echo staged >staged; git add staged
before=$(git status --porcelain)
out=$(bash .github/linux-tests.sh shell 1/2 2>&1) || fail "passing tests pass"
grep -qE '^set -- run run-[0-9]+-[0-9]+ 1\.5\.0 shell 1/2$' "$tmp/asked" || { out=$(cat "$tmp/asked"); fail "it runs what was asked, and updates nothing within a week"; }
[ "$(wc -l <"$tmp/asked" | tr -d ' ')" = 1 ] || { out=$(cat "$tmp/asked"); fail "and only that"; }
run=$(sed -n 's/^set -- run \(run-[^ ]*\) .*/\1/p' "$tmp/asked")
out=$(git -C "$tmp/linux.git" ls-tree -r --name-only "$run")
[ "$(grep -v '^\.github/' <<<"$out" | tr '\n' ' ')" = ".bun-version .gitignore added herdr-app/presses.mjs kept staged " ] || fail "edits, new files and deletions go in, and what git ignores doesn't"
[ "$(git -C "$tmp/linux.git" show "$run:kept")" = edited ] || fail "as they are now"
[ "$(git -C "$tmp/linux.git" rev-parse "$run-main" "$run^" | sort -u)" = "$(git rev-parse HEAD)" ] || fail "with main and the history"
out=$(git status --porcelain); [ "$out" = "$before" ] || fail "and the checkout is left as it was"

echo 1 >"$tmp/code-run"
out=$(bash .github/linux-tests.sh here node 2>&1) && fail "a failing test fails the run"
rm "$tmp/code-run"

# A week on, and the last try too.
old() { rm -f "$state/tried"; touch -t 202601010000 "$HOME/.local/state/linux-tests/updated"; : >"$tmp/asked"; }
old; out=$(bash .github/linux-tests.sh here node 2>&1)
[ "$(cut -d' ' -f3 "$tmp/asked" | tr '\n' ' ')" = "update run " ] || { out=$(cat "$tmp/asked"); fail "after a week it's updated first"; }
! grep -q WSL <<<"$out" || fail "and nothing is said of a WSL that's current"
: >"$tmp/asked"; out=$(bash .github/linux-tests.sh here node 2>&1); ! grep -q update "$tmp/asked" || fail "then not again"
old; echo 3.1.0 >"$tmp/newest"; out=$(bash .github/linux-tests.sh here node 2>&1)
grep -q 'WSL 3.1.0 is out and this PC has 3.0.5' <<<"$out" || fail "a newer WSL is told of"
old; echo 2.9.0 >"$tmp/newest"; out=$(bash .github/linux-tests.sh here node 2>&1)
! grep -q WSL <<<"$out" || fail "and an older one isn't"
old; echo 1 >"$tmp/code-upd"; out=$(bash .github/linux-tests.sh here node 2>&1) || fail "a failed update doesn't stop the tests"
grep -q 'update failed' <<<"$out" || fail "and says so"
: >"$tmp/asked"; out=$(bash .github/linux-tests.sh here node 2>&1); ! grep -q update "$tmp/asked" || fail "and it isn't tried again the same day"

[ "$failed" = 0 ] && echo "linux-tests: all cases pass"
exit "$failed"
