#!/usr/bin/env bash
# Tests for merge-guard.sh. Run: bash .claude/hooks/merge-guard.test.sh
# Each case feeds the guard the JSON Claude Code sends a PreToolUse hook, with
# a stub gh first on PATH, and checks whether it asks and what it says.
guard="$(cd "$(dirname "$0")" && pwd)/merge-guard.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failed=0

# The stub serves `gh pr view <pr>` from bodies/<pr>, or bodies/current with no
# PR. <pr>.fail makes it fail and <pr>.slow makes it stall. It logs its
# arguments and folder.
mkdir -p "$tmp/bin" "$tmp/bodies" "$tmp/repo/sub"
cat >"$tmp/bin/gh" <<'EOF'
#!/usr/bin/env bash
echo "$PWD :: $*" >>"$FAKE_GH/log"
pr=current
[ "$3" != "--json" ] && [ "$3" != "--repo" ] && pr="$3"
[ -f "$FAKE_GH/bodies/$pr.slow" ] && sleep 5
if [ -f "$FAKE_GH/bodies/$pr.fail" ]; then
  echo "GraphQL: Could not resolve to a PullRequest with the number of $pr." >&2
  exit 1
fi
cat "$FAKE_GH/bodies/$pr"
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
touch "$tmp/bodies/8.fail" "$tmp/bodies/9.slow"
body 9 '## Migration'

# run <command> [folder]: prints the guard's stdout, and its exit code last.
run() {
  jq -n --arg cwd "${2:-$tmp/repo}" --arg command "$1" \
    '{tool_name: "Bash", cwd: $cwd, tool_input: {command: $command}}' |
    MERGE_GUARD_TIMEOUT=1 bash "$guard" 2>/dev/null
  echo "exit=$?"
}

# expect_ask <command> <text the reason must hold> <what the case shows>
expect_ask() {
  local out
  out=$(run "$1")
  case "$out" in
    *'"permissionDecision": "ask"'*"$2"*"exit=0") ;;
    *) echo "FAIL  $3: \`$1\` should ask with \"$2\", got: $out"; failed=1 ;;
  esac
  case "$out" in
    *deny* | *SECRET-BODY-LINE*) echo "FAIL  $3: the output denies or prints the body: $out"; failed=1 ;;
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
expect_ask "bash -c 'gh pr merge 1 --squash'"                'PR 1'                     "a merge inside bash -c is checked"
expect_ask 'gh pr merge 8 --squash'                          'Could not resolve'        "a failed gh asks and says why"
expect_ask 'gh pr merge "$pr" --squash'                      'variable'                 "a PR in a variable asks"
expect_quiet 'gh pr merge 2 --squash'                        "headings in fences and words in prose don't count"
expect_quiet 'gh pr merge 7 --squash'                        "a clean body runs"
expect_quiet 'gh pr merge 1 --disable-auto'                  "turning auto-merge off isn't a merge"
expect_quiet 'git commit -m "fix: run gh pr merge after checks"' "gh pr merge in a quoted message is not a command"
expect_quiet 'gh pr view 1'                                  "other gh pr commands run"

started=$(date +%s)
expect_ask 'gh pr merge 9 --squash'                          'more than 1 seconds'      "a gh that stalls past the limit asks"
[ $(($(date +%s) - started)) -lt 4 ] || { echo "FAIL  a stalled gh is stopped at the limit"; failed=1; }

: >"$tmp/log"
run 'gh pr merge 7 -R someone/app --squash' >/dev/null
grep -q -- "pr view 7 --repo someone/app" "$tmp/log" || { echo "FAIL  --repo is passed to gh pr view: $(cat "$tmp/log")"; failed=1; }
: >"$tmp/log"
run 'GH_REPO=someone/app; gh pr merge 7' >/dev/null
grep -q -- "--repo" "$tmp/log" && { echo "FAIL  a GH_REPO that isn't exported doesn't reach gh: $(cat "$tmp/log")"; failed=1; }
for command in 'gh pr merge 7 -Rsomeone/app' 'GH_REPO=someone/app gh pr merge 7' 'export GH_REPO=someone/app && gh pr merge 7' 'export GH_REPO=someone/app && bash -c "gh pr merge 7"'; do
  : >"$tmp/log"
  run "$command" >/dev/null
  grep -q -- "pr view 7 --repo someone/app" "$tmp/log" || { echo "FAIL  the repo in \`$command\` is passed to gh pr view: $(cat "$tmp/log")"; failed=1; }
done
: >"$tmp/log"
run 'cd sub && gh pr merge 7' >/dev/null
grep -q "/repo/sub ::" "$tmp/log" || { echo "FAIL  gh runs in the folder a leading cd names: $(cat "$tmp/log")"; failed=1; }
: >"$tmp/log"
run 'echo "gh pr merge 7"' >/dev/null
[ ! -s "$tmp/log" ] || { echo "FAIL  gh isn't called for a command without a merge"; failed=1; }

[ "$failed" = 0 ] && echo "merge-guard: all cases pass"
exit "$failed"
