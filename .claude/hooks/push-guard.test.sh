#!/usr/bin/env bash
# Tests for push-guard.sh. Run: bash .claude/hooks/push-guard.test.sh
# Each case feeds the guard the JSON Claude Code sends a PreToolUse hook, from
# a terminal a stub hc describes, against real repos, and checks whether it
# blocks.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
guard="$(cd "$(dirname "$0")" && pwd)/push-guard.sh"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

# The stub answers `hc ls --json [--label tc.agent=<role>]` from <role>.json or
# all.json, made below from terminals.json without the labels, as hc does. It logs any `hc get`, which the guard must never
# call, since that marks a worker's news seen. HC_FAIL makes it fail.
mkdir -p "$tmp/bin"
cat >"$tmp/bin/hc" <<'EOF'
#!/bin/bash
[ -z "$HC_FAIL" ] || exit 1
case "$1" in
  get) echo "get $*" >>"$FAKE_HC.log"; exit 1 ;;
  ls) ;;
  *) exit 1 ;;
esac
role=all
[ "$2" != --label ] || role=${3#tc.agent=}
exec cat "${FAKE_HC%/*}/$role.json"
EOF
chmod +x "$tmp/bin/hc"
export FAKE_HC="$tmp/terminals.json" PATH="$tmp/bin:$PATH"
[ "$(command -v hc)" = "$tmp/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
cat >"$tmp/terminals.json" <<'EOF'
{"terminals": [
  {"address": "t-worker", "agent": "claude", "parent": "t-hq", "labels": {"model": "Opus"}},
  {"address": "t-hq", "agent": "claude", "labels": {"tc.agent": "hq"}},
  {"address": "t-split", "agent": "claude", "parent": "t-mine", "labels": {}},
  {"address": "t-mine", "agent": "claude", "labels": {}},
  {"address": "t-orphan", "agent": "claude", "parent": "t-gone", "labels": {}},
  {"address": "t-child", "agent": "claude", "parent": "t-worker", "labels": {}},
  {"address": "t-retired", "agent": "claude", "labels": {"tc.agent": "hq-retired"}},
  {"address": "t-old-worker", "agent": "claude", "parent": "t-retired", "labels": {}},
  {"address": "t-successor", "agent": "claude", "parent": "t-retired", "labels": {"tc.agent": "hq"}},
  {"address": "t-loop1", "agent": "claude", "parent": "t-loop2", "labels": {}},
  {"address": "t-loop2", "agent": "claude", "parent": "t-loop1", "labels": {}}
]}
EOF
for role in hq hq-retired; do
  jq --arg role "$role" '{terminals: [.terminals[] | select(.labels["tc.agent"] == $role) | del(.labels)]}' "$FAKE_HC" >"$tmp/$role.json"
done
jq '{terminals: [.terminals[] | del(.labels)]}' "$FAKE_HC" >"$tmp/all.json"

# A clone on main with a worktree on a task branch and one detached at a
# commit, plus a clone whose default branch is trunk.
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com
make_origin() {
  git init -q -b "$2" "$tmp/seed-$1"
  git -C "$tmp/seed-$1" commit -q --allow-empty -m first
  git clone -q --bare "$tmp/seed-$1" "$tmp/$1.git"
  git clone -q "$tmp/$1.git" "$tmp/$1"
  # The guard only reads this, since no case here really pushes.
  git -C "$tmp/$1" remote set-url origin "https://github.com/o/$1.git"
}
make_origin repo main
make_origin other trunk
git -C "$tmp/repo" worktree add -q -b task/nav "$tmp/wt" 2>/dev/null
git -C "$tmp/repo" worktree add -q --detach "$tmp/detached" 2>/dev/null
mkdir -p "$tmp/repo/sub" "$tmp/bare-folder"
# A test's throwaway repo, whose remote is a folder.
git clone -q "$tmp/repo.git" "$tmp/scratch"

# run <command> [folder] [terminal]: prints the guard's stderr, and its exit
# code last. TOOL names the tool, Bash unless it says PowerShell.
run() {
  jq -n --arg tool "${TOOL:-Bash}" --arg cwd "${2:-$tmp/repo}" --arg command "$1" \
    '{tool_name: $tool, cwd: $cwd, tool_input: {command: $command}}' |
    HC_TERMINAL_ID="${3-t-worker}" bash "$guard" 2>&1
  echo "exit=$?"
}

# expect_block <command> <what the case shows> [folder] [advice]: blocked,
# and the advice names the right push, `git push origin <sha>:main` unless
# the case says otherwise.
expect_block() {
  local out
  out=$(run "$1" "$3")
  case "$out" in
    *"Blocked: "*"\`${4:-git push origin <sha>:main}\`."*"exit=2") ;;
    *) echo "FAIL  $2: \`$1\` should be blocked with \`${4:-git push origin <sha>:main}\`, got: $out"; failed=1 ;;
  esac
}

# expect_pass <command> <what the case shows> [folder] [terminal]
expect_pass() {
  local out
  out=$(run "$1" "$3" "${4-t-worker}")
  if [ "$out" != "exit=0" ]; then
    echo "FAIL  $2: \`$1\` should run, got: $out"
    failed=1
  fi
}

expect_block 'git push origin main'                          "main by name from the main checkout"
expect_block 'git push -q origin main 2>&1 | tail -2'        "main by name with flags and a pipe"
expect_block 'git push'                                      "a bare push on main"
expect_block 'git push origin'                               "a push naming only the remote on main"
expect_block 'git push origin HEAD'                          "HEAD on main"
# Run the watcher's real check against the guard above. Only local reads
# reach git. The fake remote has no branches and records a refused send.
watch="${guard%/.claude/hooks/*}/bin/push-watch"
mkdir -p "$tmp/home/.claude/hooks"
watch_guard="$tmp/home/.claude/hooks/push-guard.sh"
printf 'tee "$HOME/asked" | bash "$REAL_GUARD"\n' >"$watch_guard"
watch_main() (
  cd "$tmp/repo" || exit 1
  export HOME="$tmp/home" USERPROFILE="$tmp/home" HC_TERMINAL_ID=t-worker REAL_GUARD="$guard"
  git() {
    case "$1" in
      rev-parse|symbolic-ref|ls-tree|remote) command git "$@" ;;
      ls-remote) return "${remote_status:-2}" ;;
      push) echo "$*" >"$tmp/sent"; return 1 ;;
      *) return 1 ;;
    esac
  }
  . "$watch"
)
sha=$(git -C "$tmp/repo" rev-parse HEAD)
out=$(remote_status=1 watch_main --expect "$sha" main 2>&1)
[[ $? == 3 && ${out##*$'\n'} == "NO RESULT: couldn't reach origin"*'The watch ended. Report NO RESULT and why.'* && ! -e "$tmp/sent" ]] ||
  { echo "FAIL  an unreadable remote should tell the session the watch ended: $out"; failed=1; }
out=$(watch_main main 2>&1)
[[ $out == *"Blocked: "* && ! -e "$tmp/sent" ]] || { echo "FAIL  the watcher let a moving main through: $out"; failed=1; }
out=$(watch_main --expect 1111111111111111111111111111111111111111 main 2>&1)
[[ $out == *"NOT PUSHED: expected "* && ! -e "$tmp/sent" ]] || { echo "FAIL  a stale hash got through: $out"; failed=1; }
out=$(watch_main --expect "$sha" main 2>&1)
jq -e --arg sha "$sha" '.tool_input.command == "git push origin \($sha):refs/heads/main"' "$tmp/home/asked" >/dev/null ||
  { echo "FAIL  the guard didn't see the pinned push"; failed=1; }
[[ -f "$tmp/sent" && $(<"$tmp/sent") == "push origin $sha:refs/heads/main" ]] ||
  { echo "FAIL  the watcher didn't send the checked commit to the fake remote: $out"; failed=1; }
expect_block 'git push origin HEAD:main'                     "HEAD:main on main"
expect_block 'git push origin main:main'                     "main:main"
expect_block 'git push origin +refs/heads/main:main'         "a full ref with a force plus"
expect_block 'git push origin main~1:main'                   "an ancestor of main still carries its commits"
expect_block 'git push --all origin'                         "--all pushes main too"
expect_block 'git push origin main'                          "main by name from a worktree, since the ref is shared" "$tmp/wt"
expect_block "git -C $tmp/repo push -q origin main"          "a -C folder from a worktree" "$tmp/wt"
expect_block "cd $tmp/repo && git push origin main"          "a cd into the main checkout first" "$tmp/wt"
expect_block 'cd sub; git push'                              "a relative cd still lands on main"
expect_block "bash -c 'git push origin main'"                "a push inside bash -c"
expect_block 'git push origin trunk'                         "the default branch comes from origin/HEAD" "$tmp/other" 'git push origin <sha>:trunk'
expect_block 'git push -u origin HEAD:tommyxchow/foo'        "main's tip to a new branch still carries its commits" "" 'git push origin <sha>:tommyxchow/foo'
expect_block 'git push upstream main:task/backup'            "the advice keeps the remote and destination" "" 'git push upstream <sha>:task/backup'
expect_block 'git push origin :'                             "the matching refspec pushes main too"
expect_block "git push origin 'refs/heads/*:refs/heads/*'"   "a glob refspec pushes main too"
expect_block 'git --git-dir .git push origin main'           "a --git-dir with its value apart"
expect_block "(cd $tmp/wt && git status) && git push"        "a cd inside a subshell ends with it"
expect_block "(cd $tmp/repo && git pull -q) && git push"     "a subshell cd back to the start changes nothing"
expect_block "Set-Location $tmp/repo; git push origin HEAD"  "PowerShell's Set-Location" "$tmp/wt"
expect_block "pushd $tmp/repo && git push"                    "a push after pushd runs there" "$tmp/wt"
expect_block "cd $tmp/wt; cd ../repo; git push"               "a relative cd reads on top of the one before it" "$tmp/wt"

# PowerShell writes folders with bare backslashes, since its escape is the
# backtick.
backslashed=$(printf '%s' "$tmp/repo" | tr '/' '\\')
TOOL=PowerShell expect_block "git -C $backslashed push origin main" "PowerShell: a -C folder with backslashes" "$tmp/wt"
TOOL=PowerShell expect_block "Set-Location $backslashed; git push" "PowerShell: Set-Location with backslashes" "$tmp/wt"
expect_block 'git fetch -q && git log -1 && git push origin main' "a push after other git commands"
expect_block 'GIT_TRACE=0 timeout 60 git push origin main'   "a push behind a variable and timeout"


# A folder in a variable: one the command sets, or one from the environment, like HOME.
export GUARD_TEST_HOME="$tmp"
expect_block 'cd "$GUARD_TEST_HOME/repo" && git push origin main' "a cd through an environment variable" "$tmp/bare-folder"
expect_block 'cd ${GUARD_TEST_HOME}/repo && git push'        "a variable in braces" "$tmp/wt"
expect_block 'git -C "$GUARD_TEST_HOME/repo" push origin main' "a -C through a variable" "$tmp/bare-folder"
expect_block "R=$tmp/repo; cd \"\$R\" && git push origin main" "a variable the command set" "$tmp/bare-folder"
expect_block "export T='$tmp'; R=\$T/repo; cd \$R; git push" "a variable set from another" "$tmp/wt"
expect_block "R=$tmp/repo; bash -c 'git push origin main'"   "a script a shell runs still starts in the session's folder"
TOOL=PowerShell expect_block 'Set-Location $env:GUARD_TEST_HOME/repo; git push origin main' "PowerShell: an environment variable" "$tmp/bare-folder"
TOOL=PowerShell expect_block "\$r = \"$backslashed\"; cd \$r; git push origin main" "PowerShell: a variable the command set" "$tmp/bare-folder"

expect_pass 'git push origin 1a2b3c4:main'                   "a short sha to main"
expect_pass 'git push -q origin 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b:main' "a full sha to main"
expect_pass 'git push origin "$sha:main"'                    "a sha in a variable"
expect_pass 'git push -u origin task/nav'                    "a task branch by name" "$tmp/wt"
expect_pass 'git push'                                       "a bare push on a task branch" "$tmp/wt"
expect_pass 'git push origin HEAD:task/nav'                  "HEAD on a task branch" "$tmp/wt"
expect_pass 'git push origin HEAD:main'                      "HEAD detached at a commit" "$tmp/detached"
expect_pass 'git push --force-with-lease=task/nav:abc1234 origin HEAD:task/nav' "a lease with a colon isn't a refspec" "$tmp/wt"
expect_pass 'git push --dry-run origin main'                 "a dry run"
expect_pass 'git push -n origin main'                        "a dry run by its short flag"
expect_pass 'git push origin --delete task/old'              "a delete"
expect_pass 'git push origin :task/old'                      "a delete by empty source"
expect_pass 'git push --tags'                                "tags alone"
expect_pass 'git push origin v1.2.0'                         "a tag by name"
expect_pass 'git push origin refs/tags/v1.2.0'               "a tag by full ref"
expect_pass 'git commit -m "then git push origin main"'      "a commit message that mentions a push"
expect_pass 'echo "run git push origin main when done"'      "an echo that mentions a push"
expect_pass "hc run --bg --name x -- claude 'push it with git push origin main'" "a quoted brief that mentions a push"
expect_pass $'cat >brief.md <<\'EOF\'\nWhen done, git push origin main.\nEOF' "a heredoc body that quotes a push"
expect_pass $'cat >brief.md <<\\EOF\nWhen done, git push origin main.\nEOF' "a heredoc body whose tag is quoted with a backslash"
for tag in '\EOF' "'EOF'" EOF; do
  expect_block "cat <<$tag | bash"$'\ngit push origin main\nEOF' "a heredoc of $tag piped into a shell"
done
expect_pass $'git commit -q -F - <<\'EOF\'\nfix: stop git push origin main\nEOF\ngit push origin 1a2b3c4:main' "a heredoc commit message then a push by sha"
expect_pass 'git log --oneline origin/main..HEAD'            "a git command that isn't a push"
expect_pass 'grep -n "git push" README.md'                   "a search for the words"
expect_pass 'git stash push -m wip'                          "git stash push isn't git push"
expect_pass "(cd $tmp/repo && git pull -q) && git push"      "a subshell cd into the main checkout doesn't leak" "$tmp/wt"
expect_pass 'cd "$NOT_SET_ANYWHERE/repo" && git push origin main' "a folder the guard can't know, like a scratch repo's"
expect_pass 'S=$(mktemp -d); cd "$S" && git push origin main' "a scratch repo made by the command"
expect_pass "GUARD_TEST_HOME=\$(mktemp -d); cd \$GUARD_TEST_HOME/repo; git push origin main" "a variable set again to something unknown" "$tmp/bare-folder"
expect_pass "R=$tmp/wt; cd \$R && git push"                  "a variable that leads to a task branch"
expect_pass "(R=$tmp/repo); cd \"\$R\"; git push"           "a variable set in a subshell ends with it"
expect_pass "pushd $tmp/repo && git pull -q; popd; git push" "popd undoes pushd" "$tmp/wt"
expect_pass "pushd $tmp/repo; git log -1; popd; git push origin HEAD" "popd undoes pushd before a HEAD push" "$tmp/wt"
expect_pass 'popd; git push'                                 "a popd with nothing pushed changes nothing" "$tmp/wt"
TOOL=PowerShell expect_pass "Push-Location $backslashed; git pull; Pop-Location; git push" "PowerShell: Pop-Location undoes Push-Location" "$tmp/wt"
expect_block "cd \"\$(mktemp -d)\" && true; git -C $tmp/repo push origin main" "a full -C counts after a cd the guard can't read" "$tmp/wt"
expect_block "cd -; git -C $tmp/repo push"                    "and after cd -" "$tmp/wt"
expect_pass 'cd "$(mktemp -d)" && git -C sub push origin main' "a relative -C there could be any repo"
expect_pass "(cd $tmp/repo; (cd $tmp/wt; git status); git log -1) && git push" "nested subshells restore in order" "$tmp/wt"
expect_pass 'case x in x) git status ;; esac; git push'       "a case pattern's bracket isn't a subshell" "$tmp/wt"

expect_pass 'git push origin main' "a throwaway repo, whose remote is a folder" "$tmp/scratch"
expect_pass "S=$tmp; cd \$S/scratch && git push origin HEAD:main" "a throwaway repo reached through a variable" "$tmp/wt"
expect_pass "to=$tmp/repo.git; git push \"\$to\" main"     "a folder to push to in a variable"
expect_pass 'to=$(mktemp -d); git push "$to" main'            "a remote the guard can't know"
expect_pass 'git push ~/repo.git main'                        "a push to a folder in the home folder"
# An address can hold a token, and what the guard says lands in the transcript. This one is
# made up, and in parts, since the leak check would take it for an email.
who=x-access-token:FAKE-TOKEN host=github.com
export GUARD_TEST_URL="https://$who@$host/o/repo.git"
for address in '"$GUARD_TEST_URL"' "$GUARD_TEST_URL"; do
  expect_block "git push $address main"                       "a push to an address" "" 'git push <remote> <sha>:main'
  expect_block "git push --all $address"                      "every branch to an address" "" 'git push <remote> <sha>:main'
  case "$(run "git push $address main")$(run "git push --all $address")" in *FAKE-TOKEN*) echo "FAIL  the guard repeats an address with a token in it"; failed=1 ;; esac
done
expect_block 'to=origin; git push $to main'                   "origin named through a variable"
expect_pass "git push $tmp/repo.git main"                    "a push to a folder by its path"
expect_pass 'git push origin main' "the user's own session, whose parent isn't hq" "" t-split
expect_pass 'git push origin main' "HQ itself, which has no parent" "" t-hq
expect_pass 'git push origin main' "a parent that's gone" "" t-orphan
expect_pass 'git push origin main' "a loop of parents with no hq" "" t-loop1
expect_pass 'git push origin main' "a successor HQ started under the HQ it replaced" "" t-successor
out=$(run 'git push origin main' "" t-child)
case "$out" in *"Blocked: "*"exit=2") ;; *) echo "FAIL  a terminal a worker started is under hq too, got: $out"; failed=1 ;; esac
out=$(run 'git push origin main' "" t-old-worker)
case "$out" in *"Blocked: "*"exit=2") ;; *) echo "FAIL  a retired HQ's worker is still guarded, got: $out"; failed=1 ;; esac
# A repo that was never cloned doesn't know origin's default, so main stands for it.
git init -q -b main "$tmp/fresh" && git -C "$tmp/fresh" remote add origin https://github.com/o/fresh.git
expect_pass 'git push origin task/nav'                       "a task branch where origin's default isn't known" "$tmp/fresh"
expect_block 'git push origin main'                          "main where origin's default isn't known" "$tmp/fresh"

out=$(HC_FAIL=1 run 'git push origin main')
case "$out" in *'`git push origin <sha>:main`'*exit=2) ;; *) echo "FAIL  a failing hc blocks the push, with the way that always works, got: $out"; failed=1 ;; esac
out=$(HC_FAIL=1 run 'git push origin task/nav')
[ "$out" = "exit=0" ] || { echo "FAIL  a failing hc leaves other pushes alone, got: $out"; failed=1; }
expect_pass 'git push origin main' "outside the Herdr app" "" ""

[ ! -s "$FAKE_HC.log" ] || { echo "FAIL  the guard called hc get, which marks a worker's news seen: $(cat "$FAKE_HC.log")"; failed=1; }

[ "$failed" = 0 ] && echo "push-guard: all cases pass"
exit "$failed"
