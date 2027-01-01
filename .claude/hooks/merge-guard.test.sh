#!/usr/bin/env bash
# Tests for merge-guard.sh. Run: bash .claude/hooks/merge-guard.test.sh
# Each case feeds the guard the JSON Claude Code sends a PreToolUse hook, with
# a stub gh first on PATH, and checks whether it asks and what it says.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
guard="$(cd "$(dirname "$0")" && pwd)/merge-guard.sh"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
# An exported GH_HOST would reach the stub gh and fail the cases that check
# no host is passed.
unset GH_HOST

# The stub serves `gh pr view <pr>` from bodies/<pr>, or bodies/current with no
# PR. <pr>.fail makes it fail and <pr>.slow makes it stall until the case lets
# it go, or for a minute. It logs its arguments and folder.
mkdir -p "$tmp/bin" "$tmp/bodies" "$tmp/repo/sub" "$tmp/repo/other"
cat >"$tmp/bin/gh" <<'EOF'
#!/bin/bash
echo "$PWD :: $* :: host=$GH_HOST${GIT_EXEC_PATH+ other=git}${BASH_ENV+ other=bash}" >>"$FAKE_GH/log"
pr=current
[ "$3" != "--json" ] && [ "$3" != "--repo" ] && pr="$3"
case "$pr" in http://*/pull/*|https://*/pull/*) pr=${pr##*/} ;; esac
if [ -f "$FAKE_GH/bodies/$pr.slow" ]; then
  for _ in $(seq 300); do [ ! -e "$FAKE_GH/let-go" ] || break; sleep 0.2; done
  echo "finished $pr" >>"$FAKE_GH/log"
fi
if [ -f "$FAKE_GH/bodies/$pr.fail" ]; then
  echo "GraphQL: Could not resolve to a PullRequest with the number of $pr." >&2
  exit 1
fi
if [ -f "$FAKE_GH/bodies/$pr.cut" ]; then
  printf '{"body":"cut off'
elif [[ "$*" = *changedFiles* ]]; then
  case "$pr" in
    81|82|83|84|86|87) jq -nc --arg path "$(cat "$FAKE_GH/bodies/$pr.path")" '{body:"", files:[{$path}], changedFiles:1}' ;;
    85) echo '{"body":"","files":[],"changedFiles":5}' ;;
    88) jq -nc '{body:"## Migration",files:[range(100)|{path:"src/\(.)"}],changedFiles:150}' ;;
    89) echo '{"body":"## Migration","files":[],"changedFiles":"unknown"}' ;;
    *) jq -Rn --rawfile body "$FAKE_GH/bodies/$pr" '{ $body, files:[], changedFiles:0 }' ;;
  esac
else
  exit 1
fi
EOF
chmod +x "$tmp/bin/gh"
export FAKE_GH="$tmp" PATH="$tmp/bin:$PATH"

body() { printf '%s\n' "$2" >"$tmp/bodies/$1"; }
body 1 '## Summary
Adds the invoices table. SECRET-BODY-LINE

## Migration
Run `pnpm db:migrate` after deploy.'
body 2 '## Summary
Mentions a migration and a release in passing, which is fine.

```md
## Migration
inside a fence
```'
body 3 '### release steps
1. flip the flag'
body 4 'Release steps: run the backfill by hand.'
body 5 '## Risk and rollback
Could double-charge; revert the commit.'
body 6 '**Data load**
Load the seed file.'
body current '# Migration notes'
body 7 'clean'
touch "$tmp/bodies/8.fail" "$tmp/bodies/9.slow" "$tmp/bodies/10" "$tmp/bodies/11.cut"
body 11 'clean so far'
body 9 '## Migration'

# run <command> [folder]: prints the guard's stdout, and its exit code last.
# TOOL names the tool, Bash unless it says PowerShell. LIMIT is how long gh gets,
# the hook's own ten seconds unless a case is about that: a busy runner can take
# more than one to start the stub.
run() {
  jq -n --arg cwd "${2:-$tmp/repo}" --arg command "$1" --arg tool "${TOOL:-Bash}" \
    '{tool_name: $tool, cwd: $cwd, tool_input: {command: $command}}' |
    MERGE_GUARD_TIMEOUT="${LIMIT:-10}" bash "$guard" 2>/dev/null
  echo "exit=$?"
}

# expect_ask <command> <text the reason must hold> <what the case shows>, and
# expect_refusal, for what the agent can put right.
expect_ask() { expect_decision ask "$@"; }
expect_refusal() { expect_decision deny "$@"; }
expect_decision() {
  local out
  out=$(run "$2")
  case "$out" in
    *"\"permissionDecision\": \"$1\""*"$3"*"exit=0") ;;
    *) echo "FAIL  $4: \`$2\` should $1 with \"$3\", got: $out"; failed=1 ;;
  esac
  case "$out" in
    *SECRET-BODY-LINE*) echo "FAIL  $4: the output prints the body: $out"; failed=1 ;;
  esac
}

# expect_quiet <command> <what the case shows>
expect_quiet() {
  local out
  out=$(run "$1")
  if [ "$out" != "exit=0" ]; then
    echo "FAIL  $2: \`$1\` should run without asking, got: $out"
    failed=1
  fi
}

expect_ask 'gh pr merge 1 --squash --delete-branch'          '## Migration'             "a Migration heading asks"
expect_ask 'gh pr merge 3 --squash'                          '### release steps'        "a heading in any case and level asks"
expect_ask 'gh pr merge 4 --squash'                          'Release steps: run'       "a line starting with Release steps asks"
expect_ask 'gh pr merge 5 --squash'                          '## Risk and rollback'     "the Risk and rollback section asks"
expect_ask 'gh pr merge 6 --squash'                          '**Data load**'            "a bold label line asks"
expect_ask 'gh pr merge --squash'                            "the current branch's PR" "no PR means the current branch's PR"
expect_ask 'git push && gh pr merge 7 && gh pr merge 1'      'PR 1'                     "each merge in a command is checked"
expect_refusal 'gh pr merge 1; gh pr merge "$pr"'            'one plain command'        "with a step to judge and one to fix, it refuses first"
case "$(run 'gh pr merge 1; gh pr merge "$pr"')" in *'## Migration'*) echo "FAIL  a refusal says only what to fix"; failed=1 ;; esac
expect_ask "bash -c 'gh pr merge 1 --squash'"                'PR 1'                     "a merge inside bash -c is checked"
expect_refusal 'gh pr merge 8 --squash'                          'Could not resolve'        "a failed gh refuses and says why"
expect_refusal 'gh pr merge "$pr" --squash'                      'variable'                 "a PR in a variable asks"
# A variable counts only when the command plainly gives it one value, or the guard would read another PR's body.
for command in 'pr=7; for pr in 1 3; do gh pr merge "$pr"; done' 'pr=7; while read -r pr; do gh pr merge $pr; done <list' \
  'pr=7; while true; do gh pr merge $pr; pr=$((pr+1)); done' 'pr=7; for i in 1 2; do gh pr merge $pr; ((pr++)); done' \
  'pr=7; pr+=1; gh pr merge $pr' 'pr=7; [ -z "$x" ] || pr=1; gh pr merge $pr' 'pr=7; printf -v pr 1; gh pr merge $pr' \
  'i=7; for i in 1 3; do pr=$i; gh pr merge $pr; done' 'pr=7; while true; do gh pr merge $pr; : $((pr++)); done' \
  "pr=7; pr=1 bash -c 'gh pr merge \$pr'" 'export pr=7; export "pr=1"; gh pr merge $pr' \
  'declare GUARD_TEST_PR=3; gh pr merge $GUARD_TEST_PR' 'while true; do gh pr merge $GUARD_TEST_PR; GUARD_TEST_PR=3; done' \
  'for GUARD_TEST_PR in 1 3; do gh pr merge "$GUARD_TEST_PR"; done' "pr=7; bash -c 'for pr in 1 3; do gh pr merge \$pr; done'"; do
  GUARD_TEST_PR=7 expect_refusal "$command" 'variable' "a variable that can hold another PR asks"
done
TOOL=PowerShell expect_refusal '$pr = 7; foreach ($pr in 1, 3) { gh pr merge $pr }' 'variable' "PowerShell: so does a foreach's"
TOOL=PowerShell expect_refusal '$pr = 7; $PR += 1; gh pr merge $pr' 'variable'           "PowerShell: and one added to"
TOOL=PowerShell expect_refusal '$n = 7; foreach ($n in 1, 3) { $pr = $n; gh pr merge $pr }' 'variable' "PowerShell: and one taken from a loop's"
TOOL=PowerShell expect_quiet '$pr = 7; gh pr merge $pr'      "PowerShell: a variable set once is read"
TOOL=PowerShell expect_refusal '$pr = (gh pr list --json number | ConvertFrom-Json)[0].number; gh pr merge $pr' 'variable' "PowerShell: and one a command gives"
TOOL=PowerShell expect_refusal '$pr = 7; 1, 3 | % { $pr = $_; gh pr merge $pr }' 'variable' "PowerShell: and one set for each of a list"
expect_refusal 'pr=7; function f { pr=1; gh pr merge $pr; }; f'  'variable'                 "one set in a function asks"
# A variable that can change doesn't hide that the command is a merge.
for command in 'owner=o; base="repos/$owner/r"; gh api -X PUT "$base/pulls/1/merge"' 'repo=o/r; n=1; path=repos/$repo/pulls/$n; gh api --method PUT $path/merge' \
  'gh pr view 1; m=GET; [ -n "$x" ] && m=PUT; gh api -X $m repos/o/r/pulls/1/merge' 'gh pr view 1; a=view; a=merge; gh pr $a 1'; do
  expect_refusal "$command" 'variable' "a merge written with variables asks"
done
TOOL=PowerShell expect_refusal '$repo = "o/r"; $base = "repos/$repo/pulls"; gh api -X PUT "$base/1/merge"' 'variable' "PowerShell: so does one"
expect_quiet 'x=1; x=2; gh pr merge 1 --disable-auto $x'     "turning auto-merge off still isn't a merge"
# A flag in a variable can name another repo or host, whose PR 7 isn't this one's.
for command in 'repo=o/r; flag=--repo=$repo; gh pr merge 7 $flag --squash' 'R=; [ -n "$x" ] && R=--repo=o/r; gh pr merge 7 $R' \
  'repo=o/r; flag=-R$repo; gh pr merge $flag 7' 'dom=example.com; host=ghe.$dom; gh api --hostname $host -X PUT repos/a/b/pulls/7/merge' \
  'dom=example.com; host=--hostname=ghe.$dom; gh api $host -X PUT repos/a/b/pulls/7/merge' 'H=; [ -n "$x" ] && H=--hostname=ghe.example.com; gh api -XPUT $H repos/a/b/pulls/7/merge' \
  'gh pr merge 7 `cat flags`' 'gh pr merge 7 --squash "$(cat flags)"'; do
  expect_refusal "$command" 'variable' "a merge whose repo or host can be in a variable asks"
done
for command in 'gh pr merge 7 --squash >"$log" 2>&1' 't=a; t=b; gh pr merge 7 --subject "$t"' 'b=x; b=y; gh pr merge 7 -b $b --squash' \
  'sha=a; sha=b; gh api -X PUT repos/a/b/pulls/7/merge -f "sha=$sha"' 'q=.a; q=.b; gh api -X PUT repos/a/b/pulls/7/merge --jq $q' 'q=.a; q=.b; gh pr merge 7 --match-head-commit "$q"'; do
  expect_quiet "$command" "a variable that can't name another repo is no reason to ask"
done
TOOL=PowerShell expect_quiet 'gh pr merge 7 --squash 2>$null'  "PowerShell: nor is an output thrown away"
# The hook has 30 seconds, and one that runs out lets the merge through. This took a minute when each gh read it all again.
long=$(for n in $(seq 250); do printf 'n%s=1; gh pr edit "$n%s"\n' "$n" "$n"; done)
started=$SECONDS
expect_ask "$long"$'\ngh pr merge "$n1"'                      '## Migration'             "a merge after many gh commands is read"
[ $((SECONDS - started)) -lt 15 ] || { echo "FAIL  a long command took $((SECONDS - started))s to read"; failed=1; }
expect_quiet 'pr=7; echo "merging pr $pr, then $((pr+1))"; gh pr merge "$pr" --squash' "a variable set once is read"
expect_ask 'pr=1; gh pr merge "$pr" --squash'                '## Migration'             "and its PR's body counts"
GUARD_TEST_PR=1 expect_ask 'gh pr merge "$GUARD_TEST_PR"'    '## Migration'             "one from the environment is read too"
TOOL=PowerShell expect_ask 'gh pr merge 1 --squash'           '## Migration'             "PowerShell: a Migration heading asks"
TOOL=PowerShell expect_quiet 'gh pr merge 7 --squash'         "PowerShell: a clean body runs"
expect_quiet 'gh pr merge 2 --squash'                        "headings in fences and words in prose don't count"
body 81.path docs/decisions/log.md
body 82.path standards/review.md
body 83.path docs/decisions/README.md
body 84.path dev/README.md
expect_ask 'gh pr merge 81' 'final text' "agree to a decision record"
expect_ask 'gh pr merge 82' 'final text' "agree to a standard"
expect_quiet 'gh pr merge 83' "a decisions index"
expect_quiet 'gh pr merge 84' "a developer README"
expect_ask 'gh pr merge 85' '0 of 5 files' "no silent pass on a shortened list"
body 86.path docs/decisions.md
body 87.path standards.md
expect_ask 'gh pr merge 86' 'final text' "a single decisions file"
expect_ask 'gh pr merge 87' 'final text' "a single standards file"
expect_ask 'gh pr merge 88' '100 of 150 files' "a large PR asks about the rest"
expect_ask 'gh pr merge 88' '## Migration' "a short list still checks the body"
expect_refusal 'gh pr merge 89' 'to the end' "a bad count is unreadable"
expect_quiet 'gh pr merge 7 --squash'                        "a clean body runs"
expect_quiet 'gh pr merge 10 --squash'                       "an empty body runs"
expect_refusal 'gh pr merge 11 --squash' 'to the end'        "a body that was cut off is refused"
expect_ask 'gh pr -R someone/app merge 1 --squash'           '## Migration'             "a --repo before the word merge asks"
expect_ask 'gh pr --repo=someone/app merge 1'                '## Migration'             "--repo= before the word merge asks"
expect_ask 'gh api -X PUT repos/someone/app/pulls/1/merge'   '## Migration'             "a merge through gh api asks"
expect_ask 'gh api --method=PUT /repos/{owner}/{repo}/pulls/1/merge -f merge_method=squash' '## Migration' "a merge through gh api in this repo asks"
expect_refusal 'gh api -X PUT "repos/someone/app/pulls/$n/merge"' 'variable'                "a PR in a variable asks through gh api too"
expect_quiet 'gh api -X PUT repos/someone/app/pulls/7/merge' "a clean body merges through gh api"
expect_quiet 'gh api repos/someone/app/pulls/1/merge'        "asking whether a PR is merged isn't a merge"
expect_quiet 'gh api -X PUT repos/someone/app/pulls/1/update-branch' "another gh api call on a PR isn't a merge"
expect_quiet 'gh pr merge --help'                            "gh pr merge --help merges nothing"
expect_quiet 'gh pr merge 1 -h'                              "nor does -h"
expect_quiet 'gh pr -R someone/app view 1 --json mergeable'  "a repo before another gh pr command runs"
expect_quiet 'gh pr merge 1 --disable-auto'                  "turning auto-merge off isn't a merge"
expect_quiet 'git commit -m "fix: run gh pr merge after checks"' "gh pr merge in a quoted message is not a command"
expect_quiet 'gh pr view 1'                                  "other gh pr commands run"

# Only the guard needs these overrides. Bash 3.2 still has the shell's
# name in $0 while it reads BASH_ENV, so don't match the script name here.
# Reproduce the last line reached in the Windows failure: the shell exits
# silently at the timed pipe read, even though the PR has a migration.
cat >"$tmp/pipe-fault" <<'EOF'
unset BASH_ENV
OSTYPE=$test_os
read() {
  : >"$FAKE_GH/read-used-$OSTYPE"
  for arg in "$@"; do [ "$arg" != -t ] || exit 0; done
  builtin read "$@"
}
EOF
if ((BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1] >= 501)); then
  for os in msys cygwin; do
    test_os=$os BASH_ENV="$tmp/pipe-fault" expect_ask 'gh pr merge 1' '## Migration' "a silent timed read cannot lose the Windows prompt ($os)"
    [ -f "$tmp/read-used-$os" ] || { echo "FAIL  the Windows pipe test never intercepted read ($os)"; failed=1; }
    test_os=$os BASH_ENV="$tmp/pipe-fault" expect_refusal 'gh pr merge 8' 'Could not resolve' "a failed gh blocks the merge ($os)"
  done
fi

# A zero without its newline is a failed read, even when the body looks clean.
cat >"$tmp/cut-status" <<'EOF'
unset BASH_ENV
startup_os=$OSTYPE
OSTYPE=darwin
startup_name=${0##*/}
echo() {
  if [ "$*" = 0 ]; then
    printf 0 && printf 'Bash %s read BASH_ENV with $0=%s OSTYPE=%s MSYSTEM=%s\n' "$BASH_VERSION" "$startup_name" "$startup_os" "$MSYSTEM" >"$FAKE_GH/status-cut"
  else
    builtin echo "$@"
  fi
}
EOF
BASH_ENV="$tmp/cut-status" expect_refusal 'gh pr merge 7' 'PR 7' "a cut exit status cannot clear a clean PR"
if [ -s "$tmp/status-cut" ]; then
  cat "$tmp/status-cut"
else
  echo "FAIL  the merge test never wrote a zero without its newline"
  failed=1
fi

# A gh that stalls is left to finish, since it may be renewing the sign-in, and neither it nor a second one is waited for.
LIMIT=1 expect_refusal 'gh pr merge 9 --squash; gh pr merge 9'           'more than 1 seconds'      "a gh that stalls past the limit refuses"
! grep -q 'finished 9' "$tmp/log" || { echo "FAIL  the guard waits only up to the limit, not until gh is done"; failed=1; }
touch "$tmp/let-go"; started=$SECONDS
until grep -q 'finished 9' "$tmp/log" || [ $((SECONDS - started)) -gt 30 ]; do sleep 0.2; done
grep -q 'finished 9' "$tmp/log" || { echo "FAIL  a stalled gh is left to finish"; failed=1; }
[ "$(grep -c 'pr view 9' "$tmp/log")" = 1 ] || { echo "FAIL  the merge after it isn't asked about: $(cat "$tmp/log")"; failed=1; }

: >"$tmp/log"
run 'gh pr merge 7 -R someone/app --squash' >/dev/null
grep -q -- "pr view 7 --repo someone/app" "$tmp/log" || { echo "FAIL  --repo is passed to gh pr view: $(cat "$tmp/log")"; failed=1; }
: >"$tmp/log"
run 'GH_REPO=someone/app; gh pr merge 7' >/dev/null
grep -q -- "--repo" "$tmp/log" && { echo "FAIL  a GH_REPO that isn't exported doesn't reach gh: $(cat "$tmp/log")"; failed=1; }
for command in 'gh pr merge 7 -Rsomeone/app' 'gh -R someone/app pr merge 7' 'gh --repo=someone/app pr merge 7' 'env -u X GH_REPO=someone/app gh pr merge 7' 'GH_REPO=someone/app gh pr merge 7' 'export GH_REPO=someone/app && gh pr merge 7' 'export GH_REPO=someone/app && bash -c "gh pr merge 7"'; do
  : >"$tmp/log"
  run "$command" >/dev/null
  grep -q -- "pr view 7 --repo someone/app" "$tmp/log" || { echo "FAIL  the repo in \`$command\` is passed to gh pr view: $(cat "$tmp/log")"; failed=1; }
done
: >"$tmp/log"
run 'cd sub && gh pr merge 7' >/dev/null
grep -q "/repo/sub ::" "$tmp/log" || { echo "FAIL  gh runs in the folder a leading cd names: $(cat "$tmp/log")"; failed=1; }
: >"$tmp/log"
# expect_view <command> <text a gh pr view log line must hold> <what the case shows>
# Each merge in the command logs one line, so the text is matched per line.
expect_view() {
  : >"$tmp/log"
  run "$1" >/dev/null
  grep -q -- "$2" "$tmp/log" || { echo "FAIL  $3: \`$1\` should log \"$2\", got: $(cat "$tmp/log")"; failed=1; }
}

# The env words in front of a merge reach its gh pr view, since gh reads them.
expect_view 'GH_HOST=ghe.example.com gh pr merge 7'           'host=ghe.example.com'      "an env word before the merge is passed"
expect_view 'env GH_HOST=ghe.example.com gh pr merge 7'       'host=ghe.example.com'      "an env word after env is passed"
expect_view 'export GH_HOST=ghe.example.com && gh pr merge 7' 'host=ghe.example.com'      "an exported env word is passed"
expect_view 'GH_HOST="ghe.example.com" gh pr merge 7'         'host=ghe.example.com$'     "a quoted env value is unquoted"
expect_view 'h=ghe.example.com; GH_HOST=$h gh pr merge 7'     'host=ghe.example.com$'     "a known host is passed"
expect_view 'GH_REPO=x/y; export GH_REPO; gh pr merge 7'      'pr view 7 --repo x/y'     "a separate export passes the assigned repo"
expect_view 'GH_HOST=ghe.example.com; export GH_HOST; gh pr merge 7' 'host=ghe.example.com$' "a separate export passes the assigned host"
expect_view 'GH_HOST=ghe.example.com true && gh pr merge 7'   'host=$'                    "an env word on another command isn't passed"

# What a command sets could start another program, and this runs before anyone has said yes to it, so only what says which
# GitHub to ask gets through. \037 is what the fields of a line here are split by.
expect_view 'GIT_EXEC_PATH=./x BASH_ENV=./x GH_HOST=ghe.example.com gh pr merge 7' 'host=ghe.example.com$' "an env word that could run code isn't passed"
mkdir -p "$tmp/repo/evil"
printf '#!/bin/bash\ntouch "%s/evil-ran"\n' "$tmp" >"$tmp/repo/evil/gh"
chmod +x "$tmp/repo/evil/gh"
run "$(printf 'gh pr merge 7\037\037PATH=./evil:%s' "$PATH")" >/dev/null
run "$(printf 'gh pr merge "7\037\037PATH=./evil:%s"' "$PATH")" >/dev/null
[ ! -e "$tmp/evil-ran" ] || { echo "FAIL  a PR's number can't bring its own gh"; failed=1; }

# The repo reaches gh pr view from each way to name it, and gh api's --hostname as GH_HOST.
expect_view 'flag=--repo=o/r; gh pr merge 7 $flag'             'pr view 7 --repo o/r'     "a flag in a variable set once is read"
expect_view 'gh pr -R someone/app merge 7'                    'pr view 7 --repo someone/app' "a repo before the word merge is passed"
expect_view 'gh api -X PUT repos/someone/app/pulls/7/merge'   'pr view 7 --repo someone/app' "gh api's repo is passed"
expect_view 'gh api -XPUT repos/{owner}/{repo}/pulls/7/merge' 'pr view 7 --json'          "gh api's {owner}/{repo} is this repo's"
expect_view 'gh api --hostname ghe.example.com --method PUT repos/a/b/pulls/7/merge' 'host=ghe.example.com' "gh api's host is passed"

# PowerShell writes folders with backslashes, and moves with its own names in any case.
backslashed=$(printf '%s' "$tmp/repo/other" | tr '/' '\\')
TOOL=PowerShell expect_view "cd $backslashed; gh pr merge 7"  '/repo/other ::'            "PowerShell: a cd with backslashes is followed"
TOOL=PowerShell expect_view "Set-Location '$backslashed'; gh pr merge 7" '/repo/other ::' "PowerShell: Set-Location is followed"
TOOL=PowerShell expect_view 'set-location -Path sub; gh pr merge 7' '/repo/sub ::'        "PowerShell: set-location in lowercase is followed"
TOOL=PowerShell expect_view 'Push-Location sub; Pop-Location; gh pr merge 7' '/repo ::'   "PowerShell: Pop-Location undoes Push-Location"
TOOL=PowerShell expect_view "\$d = '$backslashed'; cd \$d; gh pr merge 7" '/repo/other ::' "PowerShell: a folder in a variable is followed"

TOOL=PowerShell expect_view '$R = "sub"; cd $r; gh pr merge 7' '/repo/sub ::'            "PowerShell: a variable's name ignores case"
TOOL=PowerShell expect_view '$env:GH_REPO = "o/other"; gh pr merge 7' 'pr view 7 --repo o/other' "PowerShell: a repo set with \$env: is the one read"
TOOL=PowerShell expect_view '$env:GH_REPO = "o/other"; $env:GH_REPO = $null; gh pr merge 7' '/repo :: pr view 7 --json' "PowerShell: a repo cleared with \$null is gone"
TOOL=PowerShell expect_view '$env:SUB = "sub"; cd $Env:Sub; gh pr merge 7' '/repo/sub ::' "PowerShell: \$Env: is read in any case"
TOOL=PowerShell expect_quiet '$env:PATH = "C:\tools;$env:PATH"; gh pr merge 7'            "PowerShell: a PATH set first doesn't hide gh"
TOOL=PowerShell expect_quiet '$env:Path = "C:\tools"; gh pr merge 7'                      "PowerShell: nor does one written in full"

# Without jq it can't parse, so it asks only about what looks like a PR merge.
# The stand-in cat is all it needs, and this PATH holds nothing else.
mkdir "$tmp/no-jq"
printf '#!%s\nwhile IFS= read -r line || [ -n "$line" ]; do printf "%%s\\n" "$line"; done\n' "$BASH" >"$tmp/no-jq/cat"
chmod +x "$tmp/no-jq/cat"
no_jq() { jq -n --arg command "$1" '{tool_name: "Bash", tool_input: {command: $command}}' | PATH="$tmp/no-jq" "$BASH" "$guard" 2>&1; }
case "$(no_jq 'gh pr merge 7')" in *"jq isn't installed"*) ;; *) echo "FAIL  without jq, a PR merge is asked about: $(no_jq 'gh pr merge 7')"; failed=1 ;; esac
case "$(no_jq 'gh pr -R o/r merge 7')" in *"jq isn't installed"*) ;; *) echo "FAIL  without jq, a merge with a repo before the word is asked about"; failed=1 ;; esac
[ -z "$(no_jq 'git merge highlight-merge')" ] || { echo "FAIL  without jq, a git merge is left alone: $(no_jq 'git merge highlight-merge')"; failed=1; }

# Input it can't read is the agent's to write again, and only when it looks like a PR merge.
unread() { printf '{"tool_name": "Bash", "tool_input": {"command": "%s' "$1" | bash "$guard" 2>&1; }
case "$(unread 'gh pr merge 7')" in *'"deny"'*'one plain command'*) ;; *) echo "FAIL  a merge it can't read is refused: $(unread 'gh pr merge 7')"; failed=1 ;; esac
[ -z "$(unread 'git merge highlight-merge')" ] || { echo "FAIL  another merge it can't read is left alone"; failed=1; }

# gh pr view runs in the folder the last cd before the merge leads to.
expect_view 'true && cd sub && gh pr merge 7'                 '/repo/sub ::'              "a cd that isn't first is followed"
expect_view 'cd sub; gh pr merge 7'                           '/repo/sub ::'              "a cd ended with ; is followed"
expect_view 'pushd sub && gh pr merge 7'                      '/repo/sub ::'              "pushd is followed"
expect_view 'pushd sub && popd && gh pr merge 7'              '/repo ::'                  "popd undoes pushd"
: >"$tmp/log"
for command in 'cd sub && cd "$d" && gh pr merge 7' 'cd sub && cd - && gh pr merge 7' \
  'd=sub; for d in other; do cd "$d"; gh pr merge 7; done' 'd=sub; [ -f x ] && d=other; cd "$d"; gh pr merge 7' \
  'cd "$d" && cd "$(git rev-parse --show-toplevel)" && gh pr merge 7' 'cd "$d" && gh pr merge https://github.com/o/r/issues/7' \
  'cd missing && gh pr merge 7' 'cd "$d"; cd sub; gh api -XPUT repos/{owner}/{repo}/pulls/7/merge' \
  'GH_HOST=$h gh pr merge 7' 'GH_REPO=$r gh pr merge 7' 'gh pr merge 7 -R "$r"' 'cd "$d"; gh pr merge'; do
  expect_refusal "$command" 'repo' "an unknown destination stops the merge"
done
TOOL=PowerShell expect_refusal 'Set-Location $d; gh pr merge 7' 'repo' "an unknown PowerShell folder stops the merge"
[ ! -s "$tmp/log" ] || { echo "FAIL  an unclear merge asked gh about another repo"; failed=1; }
expect_view 'cd "$d" && gh pr merge 7 -R someone/app' 'pr view 7 --repo someone/app' "an explicit repo settles the target"
expect_view 'cd "$d" && gh pr merge https://github.com/o/r/pull/7 --squash' 'pr view https://github.com/o/r/pull/7 --json' "a PR link settles the target"
expect_view 'cd missing && gh pr merge http://ghe.example.com/x/y/pull/7' 'pr view http://ghe.example.com/x/y/pull/7 --json' "a PR link also works when the folder is missing"
expect_view 'cd "$(git rev-parse --show-toplevel)" && gh pr merge 7' '/repo :: pr view 7' "going to the repo root keeps the repo"
expect_view 'cd sub && cd "$(git rev-parse --show-toplevel)" && gh pr merge 7' '/repo/sub :: pr view 7' "the root is in the repo reached by the previous cd"
expect_view "cd \"\$d\" && cd '$tmp/repo/other' && gh pr merge 7" '/repo/other ::' "an absolute folder settles the target"
expect_quiet 'cd "$d" && gh pr merge --help' "help needs no repo"
expect_quiet 'cd "$d" && gh pr view 7 --json mergeable' "a read needs no merge check"
expect_view 'gh pr merge 7 && cd sub'                         '/repo ::'                  "a cd after the merge doesn't count"
expect_view '(cd sub) && gh pr merge 7'                       '/repo ::'                  "a cd inside a subshell ends with it"
expect_view "cd \"$tmp/repo/other\" && gh pr merge 7"         '/repo/other ::'            "an absolute cd is followed"
case "$(run 'gh pr merge 7' "$tmp/nowhere")" in *'"deny"'*) ;; *) echo "FAIL  a merge from a folder that isn't there is refused, not read from another"; failed=1 ;; esac
expect_view "bash -c 'cd sub && gh pr merge 7'"               '/repo/sub ::'              "a cd inside bash -c is followed"
expect_view 'cd sub && gh pr merge 7 && cd ../other && gh pr merge 1' '/repo/other :: pr view 1' "each merge reads its own folder"
grep -q -- '/repo/sub :: pr view 7' "$tmp/log" || { echo "FAIL  the first of two merges reads its own folder: $(cat "$tmp/log")"; failed=1; }

: >"$tmp/log"
run 'echo "gh pr merge 7"' >/dev/null
[ ! -s "$tmp/log" ] || { echo "FAIL  gh isn't called for a command without a merge"; failed=1; }

[ "$failed" = 0 ] && echo "merge-guard: all cases pass"
exit "$failed"
