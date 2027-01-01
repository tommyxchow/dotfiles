#!/usr/bin/env bash
# Tests for linux-tests.sh, on a small repo of its own and with a stand-in for WSL. Run: bash .github/linux-tests.test.sh
. "$(dirname "$0")/no-runaway.sh" watch "$@" || exit 1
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

# A name alone doesn't make a directory or branch a leftover. Exercise only
# the housekeeping section with a private home and Git repo.
(
  cd "$tmp" || exit 1
  mkdir -p run-123-456
  echo keep >run-123-456/mine
  git -C "$tmp/repo" push -q "$tmp/linux.git" HEAD:refs/heads/run-123-456 || exit 1
  printf '#!/bin/bash\nshift 3; "$@"\n' >"$tmp/bin/runuser"
  chmod +x "$tmp/bin/runuser"
  if [[ $OSTYPE == darwin* ]]; then
    printf '#!/bin/bash\nexec /usr/bin/stat -f "%%i:%%B" "$3"\n' >"$tmp/bin/stat"
    chmod +x "$tmp/bin/stat"
  fi
  section=$(sed -n '/^    # What a run left/,/^    runuser -u tests -- git gc/{ /git gc/d; p; }' "$tmp/repo/.github/linux-tests-inside.sh")
  [ -n "$section" ] && [ -d "$tmp/linux.git" ] || exit 1
  section=${section//\/home\/tests\/repo.git/.\/linux.git}
  section=${section//\/home\/tests/.}
  mkdir -p records run-222-456-abc123 run-333-456-abc123
  tip=$(git -C linux.git rev-parse run-123-456)
  git -C linux.git update-ref refs/heads/run-222-456 "$tip"
  git -C linux.git update-ref refs/heads/run-222-456-main "$tip"
  identity=$(stat -c '%i:%W' run-222-456-abc123 2>/dev/null || stat -f '%i:%B' run-222-456-abc123) || exit 1
  printf '%s %s %s %s\n' "$tip" "$tip" run-222-456-abc123 "$identity" >records/run-222-456
  echo "$tip $tip run-333-456-abc123 0:0" >records/run-333-456
  recent=run-$(date +%s)-456
  for ref in run-1000000000-456 run-1000000000-456-main "$recent" run-1000000001-456; do
    git -C linux.git update-ref "refs/heads/$ref" "$tip" || exit 1
  done
  echo unknown >records/run-1000000001-456
  section=${section//\/var\/lib\/linux-tests-runs/.\/records}
  bash -c "$section" >"$tmp/housekeeping" 2>&1
  ! git -C linux.git show-ref --verify --quiet refs/heads/run-1000000000-456 &&
    ! git -C linux.git show-ref --verify --quiet refs/heads/run-1000000000-456-main &&
    git -C linux.git show-ref --verify --quiet "refs/heads/$recent" &&
    git -C linux.git show-ref --verify --quiet refs/heads/run-1000000001-456 ||
    fail "only unrecorded run refs over a day old go"
  [ ! -d run-222-456-abc123 ] && [ -d run-333-456-abc123 ] &&
    ! git -C linux.git show-ref --verify --quiet refs/heads/run-222-456 &&
    ! git -C linux.git show-ref --verify --quiet refs/heads/run-222-456-main || fail "only an identified dead run loses its box and refs"
  [ "$failed" = 0 ] || exit 1
  [ -f run-123-456/mine ] && git -C linux.git show-ref --verify --quiet refs/heads/run-123-456
) || fail "a matching directory and ref with no record both stay"

# A WSL whose only Linux is named in $STUB/names. It takes what git sends, and notes what it was asked to run.
cat >"$tmp/bin/wsl.exe" <<'STUB'
#!/bin/bash
case "$*" in
  "-l -q") cat "$STUB/names" 2>/dev/null ;;
  *"ps -eo user=") printf 'root\nsystemd+\n'; [ ! -e "$STUB/active" ] || cat "$STUB/active"; exit 0 ;;
  *"ps -eo"*) printf '1 init(dotfiles-t\n42 Relay(43)\n43 systemd\n' ;;
  --terminate*) echo stopped >>"$STUB/stops" ;;
  --version) printf 'WSL version: 3.0.5.0\r\n' ;;
  --install*)
    if [ -e "$STUB/replaced" ]; then echo other >"$HOME/.local/state/linux-tests/setting-up"; exit 1; fi
    echo "{$RANDOM-$RANDOM}" >"$STUB/id"
    echo dotfiles-tests >>"$STUB/names" ;;
  "--unregister dotfiles-tests") echo removed >>"$STUB/removals"; grep -v dotfiles-tests "$STUB/names" >"$STUB/left"; mv "$STUB/left" "$STUB/names" ;;
  *"bash -c "*"receive-pack "*)
    cd "$STUB" || exit 1
    flock() { [ "$1" != -n ] || [ ! -e "$STUB/updating" ]; }
    git() { command git receive-pack linux.git; }
    export -f flock git
    bash -c "${10//\/opt\/linux-tests/.}" _ receive-pack /home/tests/repo.git ;;
  *"bash -s")
    read -r first
    if [ "$first" = "set -- update" ]; then
      # Only the two lock attempts, with a fake tools directory. No package commands.
      locks=$(sed -n '/^  update)/,/^    export DEBIAN_FRONTEND/{ /^  update)/d; /^    export DEBIAN_FRONTEND/d; p; }')
      [[ -n $locks && $locks != *apt-get* ]] || exit 1
      tools="$STUB/tools" bash -c "$locks" || exit $?
    else cat >/dev/null; fi
    echo "$first" >>"$STUB/asked"; exit "$(cat "$STUB/code-${first:7:3}" 2>/dev/null || echo 0)" ;;
esac
STUB
cat >"$tmp/bin/flock" <<'STUB'
#!/bin/bash
if [ -e "$STUB/held" ] && [ "${!#}" = "$(cat "$STUB/held")" ]; then
  [ "$1" = -n ] || { echo "would block"; exit 1; }
  exit 1
fi
exit 0
STUB
chmod +x "$tmp/bin/flock"
cat >"$tmp/bin/reg.exe" <<'STUB'
#!/bin/bash
printf 'HKEY_CURRENT_USER\\Lxss\\%s\n    DistributionName    REG_SZ    dotfiles-tests\n' "$(cat "$STUB/id")"
STUB
chmod +x "$tmp/bin/reg.exe"
printf '#!/bin/bash\necho "  \\"tag_name\\": \\"$(cat "$STUB/newest")\\","\n' >"$tmp/bin/curl"
chmod +x "$tmp/bin/wsl.exe" "$tmp/bin/curl"
echo 3.0.5 >"$tmp/newest"

out=$(bash .github/linux-tests.sh here changed 2>&1)
[ "$out" = "run-tests here: changed" ] || fail "with no such Linux the tests run here"

export index="$tmp/my-index" pressed="$tmp/my-presses"
touch "$index" "$pressed"
echo 0 >"$tmp/github"
out=$(bash .github/linux-tests.sh changed 2>&1) && [ "$out" = "github: changed" ] || fail "GitHub's pass is the answer, and nothing runs here"
[ -f "$index" ] || fail "a GitHub run leaves an inherited index alone"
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
out=$(bash .github/linux-tests.sh changed 2>&1) && [ "$out" = $'github: changed\npresses: --push\nlinux-tests: '"$(git rev-parse --short HEAD) passed" ] ||
  fail "the random presses run beside GitHub's tests, and the verdict is still the last line: $out"
out=$(bash .github/linux-tests.sh node 2>&1); [ "$out" = "github: node" ] || fail "and only for what changed"
was=$(git rev-parse --short HEAD) before=$(cat .github/github-tests.mjs)
echo 'import { execSync } from "node:child_process"; execSync("git commit -q --allow-empty -m meanwhile");' >>.github/github-tests.mjs
out=$(bash .github/linux-tests.sh changed 2>&1); [ "$(tail -n 1 <<<"$out")" = "linux-tests: $was passed" ] || fail "it names the commit that was tested, not one made meanwhile: $out"
printf '%s\n' "$before" >.github/github-tests.mjs; git reset -q --soft HEAD~1
echo 1 >"$tmp/presses"
out=$(bash .github/linux-tests.sh changed 2>&1) && fail "an error they find fails it"
[[ "$(tail -n 1 <<<"$out")" = *" FAILED, see above" ]] || fail "and the last line says so: $out"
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
touch "$index"
bash .github/linux-tests.sh changed >/dev/null 2>&1 &
stops=$!
for _ in $(seq 200); do [ ! -e "$tmp/pressing" ] || break; sleep 0.1; done; kill -TERM "$stops"; wait "$stops"
out=$(cat "$tmp/stopped" 2>&1); [ "$out" = true ] || fail "a stop has the presses close their window"
[ -f "$index" ] || fail "a stopped run leaves an inherited index alone"
rm -f "$tmp/github" "$tmp/hangs" "$tmp/pressing" "$tmp/stopped"

# Making it, beside a Linux of the user's own.
state="$HOME/.local/state/linux-tests"
echo Ubuntu >"$tmp/names"
mkdir -p "$state"
echo first >"$state/setting-up"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "a second setup during the download is refused"
[ "$(cat "$state/setting-up" 2>/dev/null)" = first ] && [ "$(cat "$tmp/names")" = Ubuntu ] || fail "the download keeps its marker"
rm -f "$state/setting-up"
touch "$tmp/replaced"
out=$(bash .github/linux-tests.sh setup 2>&1)
[ "$(cat "$state/setting-up" 2>/dev/null)" = other ] || fail "a failed setup leaves a replacement marker alone"
rm -f "$state/setting-up" "$tmp/replaced"
echo 1 >"$tmp/code-set"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "a setup that fails says so"
[ "$(cat "$tmp/names")" = $'Ubuntu\ndotfiles-tests' ] && [ ! -e "$HOME/.wslconfig" ] || fail "failed setup cannot prove the name still belongs to it"
echo Ubuntu >"$tmp/names"
rm "$tmp/code-set"
# One that was cut off: it's listed and not ready.
echo dotfiles-tests >>"$tmp/names"; touch "$state/setting-up"
out=$(bash .github/linux-tests.sh here changed 2>&1); [ "$out" = "run-tests here: changed" ] || fail "while it's being made, the tests run here"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "two setups at once"
touch -t 202601010000 "$state/setting-up"
echo tests >"$tmp/active"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "setup leaves a running Linux alone"
grep -qx dotfiles-tests "$tmp/names" && [ ! -s "$tmp/stops" ] || fail "no restart during setup recovery"
echo Ubuntu >"$tmp/names"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "another job joined during setup"
grep -qx dotfiles-tests "$tmp/names" && [ ! -s "$tmp/stops" ] || fail "setup neither stops nor removes a busy Linux"
echo windows >"$tmp/active"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "a private window also blocks a restart"
[ ! -s "$tmp/stops" ] && [ ! -e "$state/setting-up" ] || fail "an interrupted setup can retry as soon as the window closes"
rm "$tmp/active"
echo _chrony >"$tmp/active"
out=$(bash .github/linux-tests.sh setup 2>&1) && [ -f "$state/ready" ] && [ "$(wc -l <"$tmp/stops")" -eq 1 ] ||
  fail "the same interrupted install resumes with Ubuntu's time service"
rm -f "$state/ready" "$tmp/stops"
echo '{9-9}' >"$tmp/id"
rm "$tmp/active"
for user in someone ''; do
  echo "$user" >"$tmp/active"
  out=$(bash .github/linux-tests.sh setup 2>&1) && fail "missing ready marker is not proof of ownership"
  [ ! -s "$tmp/stops" ] && [ ! -s "$tmp/removals" ] || fail "existing Linux stays untouched"
done
rm "$tmp/active"
echo Ubuntu >"$tmp/names"
echo _chrony >"$tmp/active"
out=$(bash .github/linux-tests.sh setup 2>&1) || fail "a setup with a free name works"
rm "$tmp/active"
[ "$(tr '\n' ' ' <"$tmp/names")" = "Ubuntu dotfiles-tests " ] || { out=$(cat "$tmp/names"); fail "and makes it anew, once"; }
grep -qx memory=8GB "$HOME/.wslconfig" || fail "with a limit on what WSL takes"
out=$(bash .github/linux-tests.sh setup 2>&1) && fail "a second one is refused"
rm "$state/ready"; echo mine >"$HOME/.wslconfig"; touch -t 202601010000 "$state/setting-up"; echo Ubuntu >"$tmp/names"
out=$(bash .github/linux-tests.sh setup 2>&1); [ "$(cat "$HOME/.wslconfig")" = mine ] || fail "a .wslconfig that's there stays"

printf 'Ubuntu\r\ndotfiles-tests\r\n' >"$tmp/names"; : >"$tmp/asked"
touch "$HOME/.local/state/linux-tests/updated"
echo edited >kept; rm gone; echo new >added; echo secret >ignored; echo staged >staged; git add staged
before=$(git status --porcelain)
touch "$tmp/updating"
out=$(bash .github/linux-tests.sh shell 1/2 2>&1) || fail "passing tests pass"
[[ $out = *waiting*update* && $out != *$'\n'* ]] || fail "a transfer waiting on an update says so once"
rm "$tmp/updating"
grep -qE '^set -- run run-[0-9]+-[0-9]+ 1\.5\.0 [a-f0-9]{40} [a-f0-9]{40} shell 1/2$' "$tmp/asked" || { out=$(cat "$tmp/asked"); fail "it runs what was asked, and updates nothing within a week"; }
[ "$(wc -l <"$tmp/asked" | tr -d ' ')" = 1 ] || { out=$(cat "$tmp/asked"); fail "and only that"; }
run=$(sed -n 's/^set -- run \(run-[^ ]*\) .*/\1/p' "$tmp/asked")
out=$(git -C "$tmp/linux.git" ls-tree -r --name-only "$run")
[ "$(grep -v '^\.github/' <<<"$out" | tr '\n' ' ')" = ".bun-version .gitignore added herdr-app/presses.mjs kept staged " ] || fail "edits, new files and deletions go in, and what git ignores doesn't"
[ "$(git -C "$tmp/linux.git" show "$run:kept")" = edited ] || fail "as they are now"
[ "$(git -C "$tmp/linux.git" rev-parse "$run-main" "$run^" | sort -u)" = "$(git rev-parse HEAD)" ] || fail "with main and the history"
out=$(git status --porcelain); [ "$out" = "$before" ] || fail "and the checkout is left as it was"

echo 1 >"$tmp/code-run"
out=$(bash .github/linux-tests.sh here node 2>&1) && fail "a failing test fails the run"
[ -f "$pressed" ] || fail "local tests leave an inherited presses file alone"
rm "$tmp/code-run"

# A week on, and the last try too.
old() { rm -f "$state/tried"; touch -t 202601010000 "$HOME/.local/state/linux-tests/updated"; : >"$tmp/asked"; }
old; echo 8 >"$tmp/held"
out=$(bash .github/linux-tests.sh update 2>&1) && fail "a skipped manual update returns failure"
[[ $out = *busy* && $out != *"would block"* && $out != *$'\n'* ]] && [ ! -s "$tmp/asked" ] || fail "a manual update skips a busy Linux"
echo 5 >"$tmp/held"
out=$(bash .github/linux-tests.sh here node 2>&1) || fail "the weekly check lets tests continue"
[[ $out = *busy* && $out != *$'\n'* ]] && [ "$(cut -d' ' -f3 "$tmp/asked")" = run ] && [ ! -e "$state/tried" ] || fail "busy skips the weekly update until next time"
rm "$tmp/held"; : >"$tmp/asked"
out=$(bash .github/linux-tests.sh here node 2>&1)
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

# Exercise just the installer in the Linux half, with no network, package manager or system folders.
(
  tools="$tmp/downloads"
  export TMPDIR="$tools"
  mkdir -p "$tools/previous"
  echo kept >"$tools/previous/bin"
  eval "$(sed -n '/^tool() (/,/^)/p' .github/linux-tests-inside.sh)"
  fetch() {
    if [ "$1" = -O ]; then echo archive >tool.tar; [ "$step" != fetch ]
    else echo "checksum  tool.tar"; fi
  }
  sha256sum() { [ "$step" != checksum ]; }
  tar() {
    mkdir "$4/tool" && echo unpacked >"$4/tool/bin" || return 1
    [ "$step" != extract ] || return 1
    # A second installer reaches the same destination before the first publishes.
    if [ "$step" = race ]; then step=winner tool current host tool.tar sums || return 1; fi
  }
  # The Linux mv -T refuses to move inside a nonempty destination, also on a Mac without -T.
  mv() { [ "$1" = -T ] && [ ! -d "$3" ] && command mv "$2" "$3"; }
  for step in fetch checksum extract race; do
    tool current host tool.tar sums && exit 1
    [ "$(cat "$tools/previous/bin")" = kept ] || exit 1
    [ -z "$(find "$tools" -mindepth 1 -maxdepth 1 ! -name previous ! -name current)" ] || { echo "$step left files"; exit 1; }
  done
  [ "$(cat "$tools/current/bin")" = unpacked ]
) || fail "a failed tool install removes just its own download and staging folder"

[ "$failed" = 0 ] && echo "linux-tests: all cases pass"
exit "$failed"
