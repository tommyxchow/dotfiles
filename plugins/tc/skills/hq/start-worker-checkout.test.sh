#!/usr/bin/env bash
# Tests for start-worker.sh: the branch and worktree it starts from, hooks, MCP servers (side.mjs, brief-words.md),
# and what a start that fails leaves behind.
# Run: bash plugins/tc/skills/hq/start-worker-checkout.test.sh
# start-worker.fixture.sh has what the suites share.
. "$(dirname "$0")/start-worker.fixture.sh" || exit 1

start --from other --branch ABC-12 --model haiku --chrome --continue search "$tmp/brief.md" medium "g"
[ "$code" = 0 ] && [ "$(git -C "$worktrees/ABC-12" log -1 --format=%s 2>/dev/null)" = "only here" ] || fail "--from and --branch: $said"
printf '%s\n' "$ran" | grep -qx 'tc.plan=~/docs/ABC-12/plan.md' && [ -f "$HOME/docs/ABC-12/plan.md" ] && [ ! -e "$HOME/docs/search" ] || fail "a ticket's doc is in the ticket's folder"
[ "$(word_after --disallowedTools)" = "Artifact,ReportFindings,ScheduleWakeup,Workflow" ] || fail "--chrome leaves Chrome in"
settings_are '{}' && [ "$(word_after --model)" = haiku ] || fail "--continue and --model"
# --cache 1h is for a worker that goes back and forth with Tommy, so it has nothing to check in for.
[[ "$ran" = *"wait-for --job"* ]] || fail "a worker is told to check in while it waits"
start --cache 1h --in "$tmp/app" interview "$tmp/brief.md" high "g"
five='{"promptCacheTtl":"1h"}' settings_are '{"autoContinueAtUsageLimit":false}' || fail "--cache 1h keeps the hour: $code $(word_after --settings) $said"
[[ "$ran" != *"wait-for --job"* ]] || fail "a worker with the hour isn't told to check in"
start --cache 5m --in "$tmp/app" short-cache "$tmp/brief.md" high "g"
[ "$code" = 0 ] && settings_are '{"autoContinueAtUsageLimit":false}' || fail "--cache 5m is the default, named: $code $said"
start --cache 2h --in "$tmp/app" long-cache "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [[ $said = *"5m or 1h"* && ! $ran ]] || fail "another lifetime starts nothing: $code $said"
# --shorten still works for an individual worker, with or without --continue.
start --shorten long "$tmp/brief.md" medium "g"
[ "$code" = 0 ] && settings_are '{"autoContinueAtUsageLimit":false,"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"250000"}}' || fail "--shorten: $(word_after --settings) $said"
start --shorten --continue --in "$tmp/app" long-two "$tmp/brief.md" medium "g"
settings_are '{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"250000"}}' || fail "--shorten with --continue: $(word_after --settings)"
# A branch someone else made can bring hooks, which would run as its session starts, and a git hook as it's checked out.
branch_with() { # <branch> <file>
  git -C "$tmp/app" worktree add -q "$tmp/theirs" -b "$1" origin/trunk
  mkdir -p "$(dirname "$tmp/theirs/$2")" && echo '{}' >"$tmp/theirs/$2"
  git -C "$tmp/theirs" add -Af && git -C "$tmp/theirs" commit -qm "theirs" && git -C "$tmp/app" worktree remove --force "$tmp/theirs"
}
branch_with pr-41 .claude/settings.json
start --from pr-41 review-hooks "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ ! -e "$worktrees/me-review-hooks" ] || fail "a branch that changes hooks isn't started from: $code $said"
case "$said" in *"--hooks"*) ;; *) fail "and it says what to do: $said" ;; esac
start --from pr-41 --hooks review-hooks "$tmp/brief.md" high "g"
[ "$code" = 0 ] || fail "--hooks starts it: $said"
branch_with pr-42 .Claude/settings.json
start --from pr-42 review-settings "$tmp/brief.md" high "g"
[ "$code" = 1 ] || fail "nor under another case, which is the same folder on Windows and a Mac"
branch_with pr-43 .githooks/post-checkout
start --from pr-43 review-checkout "$tmp/brief.md" high "g"
[ "$code" = 0 ] || fail "a folder that holds no hooks here is only files: $said"
git -C "$tmp/app" config core.hooksPath .githooks
start --from pr-43 review-43b "$tmp/brief.md" high "g"
[ "$code" = 1 ] || fail "nor one that changes the repo's git hooks"
git -C "$tmp/app" config --unset core.hooksPath

start --workflow --in "$tmp/app" audit "$tmp/brief.md" high "g"
[ "$code" = 0 ] && settings_are '{"ultracode":true}' && [ ! -e "$worktrees/me-audit" ] || fail "--workflow, and --in makes no worktree: $said"
case "$(word_after --disallowedTools)" in *Workflow*) fail "--workflow lets it run one" ;; esac
printf '%s\n' "$ran" | grep -q "tc.step" && fail "a session in a folder already there says no step"

# The repo's own servers, which Claude Code asks about in every new checkout.
echo '{"mcpServers": {"docs": {}, "browser": {}}}' >"$tmp/app/.mcp.json"
start --in "$tmp/app" servers "$tmp/brief.md" high "g"
case "$said" in *"(browser, docs)"*) ;; *) fail "it says which servers wait for a yes: $said" ;; esac
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t9 ] || fail "it still starts, and prints the address last: $code $said"
case "$said" in *"It couldn't be opened"*"so tell them to open servers"*) ;; *) fail "with no window to open it in, HQ says where it is: $said" ;; esac
mkdir "$tmp/hq" && cp "$script" "$here/brief-words.md" "$tmp/hq/" && echo 'console.log("Open at the right of HQ:", ...process.argv.slice(2))' >"$tmp/hq/side.mjs"
real_script=$script script="$tmp/hq/start-worker.sh"
start --in "$tmp/app" servers "$tmp/brief.md" high "g"
case "$said" in *"only Tommy can answer. Open at the right of HQ: open t9"*) ;; *) fail "it opens beside HQ: $said" ;; esac
script=$real_script
mkdir -p "$tmp/app/.claude"
echo '{"enabledMcpjsonServers": ["docs"], "disabledMcpjsonServers": ["browser"]}' >"$tmp/app/.claude/settings.local.json"
start --in "$tmp/app" servers "$tmp/brief.md" high "g"
case "$said" in *"own servers"*) fail "servers answered here wait for nothing: $said" ;; esac
echo '{"enableAllProjectMcpServers": true}' >"$tmp/app/.claude/settings.local.json"
start --in "$tmp/app" servers "$tmp/brief.md" high "g"
case "$said" in *"own servers"*) fail "nor where all are allowed: $said" ;; esac
rm -rf "$tmp/app/.mcp.json" "$tmp/app/.claude"

# A required filter can fail before Git has finished making the worktree.
echo contents >"$tmp/app/filtered"
git -C "$tmp/app" add filtered && git -C "$tmp/app" commit -q -m filtered || exit 1
mkdir -p "$tmp/app/.git/info"
echo "filtered filter=broken" >"$tmp/app/.git/info/attributes"
GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=filter.broken.smudge GIT_CONFIG_VALUE_0=false \
  GIT_CONFIG_KEY_1=filter.broken.required GIT_CONFIG_VALUE_1=true \
  start --from HEAD filtered "$tmp/brief.md" high g
[[ $code = 1 && $said = *smudge* && ! $ran ]] || fail "a broken smudge filter stops the checkout: $said"
[ ! -e "$worktrees/me-filtered" ] && ! git -C "$tmp/app" show-ref -q --verify refs/heads/me/filtered || fail "a failed filter leaves no branch or folder: $said"
rm "$tmp/app/.git/info/attributes"
start --from HEAD filtered "$tmp/brief.md" high g
[[ $code = 0 && -f "$worktrees/me-filtered/filtered" ]] || fail "the same start works once the filter is fixed: $said"

# A checkout hook can fail once the worktree is there, or leave a file in it.
hook="$tmp/app/.git/hooks/post-checkout"
mkdir -p "${hook%/*}" && printf '#!/bin/sh\nexit 1\n' >"$hook" && chmod +x "$hook"
refused 1 "post-checkout hook" "a failing checkout hook" new "$tmp/brief.md" high g
[ ! -e "$worktrees/me-new" ] || fail "a failing checkout hook leaves no folder"
printf '#!/bin/sh\necho x >made-by-hook\n' >"$hook"
touch "$tmp/run.fails"
start new "$tmp/brief.md" high g
[ "$code" = 1 ] && [ -f "$worktrees/me-new/made-by-hook" ] && git -C "$tmp/app" show-ref -q --verify refs/heads/me/new || fail "refusal keeps work added during checkout: $said"
rm "$hook"
touch "$tmp/run.edited"
start edited "$tmp/brief.md" high g
[ "$code" = 1 ] && [ ! -e "$worktrees/me-edited" ] && ! git -C "$tmp/app" show-ref -q --verify refs/heads/me/edited && grep -qx new "$HOME/docs/edited/plan.md" || fail "a definite refusal undoes only the unchanged checkout: $said"
rm "$tmp/run.edited"
touch "$tmp/run.committed"
start ahead "$tmp/brief.md" high g
[ "$code" = 1 ] && [ "$(git -C "$worktrees/me-ahead" log -1 --format=%s)" = saved ] || fail "a clean checkout with a new commit stays: $said"
rm "$tmp/run.committed" "$tmp/run.fails"
touch "$tmp/run.lost"
start missing "$tmp/brief.md" high g
[ "$code" = 4 ] && [ -d "$worktrees/me-missing" ] && [ -f "$HOME/docs/missing/plan.md" ] || fail "an empty list after a disconnect proves nothing: $code $said"
[[ $said = *"connection reset"* && $said != *end-of-error* ]] || fail "a launch failure shows only the start of the error: $said"
rm "$tmp/run.lost"
mkdir "$worktrees/me-empty"
start empty "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -f "$worktrees/me-empty/.git" ] || fail "an existing empty worktree folder is usable: $said"
mkdir "$worktrees/me-borrowed"
touch "$tmp/run.fails"
start borrowed "$tmp/brief.md" high g
[ "$code" = 1 ] && [ -n "$ran" ] && [ -d "$worktrees/me-borrowed" ] && [ ! -e "$HOME/docs/borrowed/plan.md" ] || fail "a refusal leaves a pre-existing folder in place: $said"
rm "$tmp/run.fails"

touch "$tmp/run.odd"
start odd "$tmp/brief.md" high g
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t8 ] && [ -d "$worktrees/me-odd" ] || fail "a worker that runs is found by name when hc's answer can't be read: $said"

[ "$failed" = 0 ] && echo "start-worker-checkout: all cases pass"
exit "$failed"
