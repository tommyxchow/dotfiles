#!/usr/bin/env bash
# Tests for start-worker.sh: the branch and worktree it starts from. start-worker-repo.test.sh has
# what a repo brings with it.
# Run: bash plugins/tc/skills/hq/start-worker-checkout.test.sh
# start-worker.fixture.sh has what the suites share.
# It checks what a worker is told, from brief-words.md.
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

[ "$failed" = 0 ] && echo "start-worker-checkout: all cases pass"
exit "$failed"
