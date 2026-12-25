#!/usr/bin/env bash
# Tests for push-watch: how often it asks GitHub, which answers an account 5,000 times an hour, and what it does past that.
# push-watch.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/push-watch.fixture.sh" || exit 1
counted() { local n; n=$(grep -c "$1" "$FAKE/counted"); [ "$n" = "$2" ] || fail "$n requests for $1 counted, expected $2"; }
asked() { grep -c "actions/runs -" "$FAKE/gh.log"; }

fresh; jobs 1 "$mac"
for n in 1 2 3 4 5; do look "$n" "[$running]"; done; look 6 "[$passed]"
expect 0 'GREEN: *runs/1' "an answer that's still the same doesn't count toward the limit"
[ "$(asked)" = 7 ] || fail "it looked $(asked) times, expected 7"
counted 'actions/runs$' 2; counted '/jobs$' 1; counted . 8 # With the jobs' results and what starts after CI, once at the end.

fresh; jobs 1 "$mac"; jobs 2 "$mac"
deploy=${running/1/2} deploy=${deploy/\{/\{\"workflowName\": \"deploy\", }
look 1 "[$running]"; look 2 "[$running]"; look 3 "[$running, $deploy]"; look 4 "[$running, $deploy]"
look 5 "[$passed, ${deploy/\"in_progress\", \"conclusion\": \"\"/\"completed\", \"conclusion\": \"failure\"}]"
expect 1 'RED: *deploy failure*' "a run that shows up after unchanged answers is seen"
counted 'actions/runs$' 3

going='{"name": "shell 2", "databaseId": 8, "conclusion": "", "steps": [{}]}'
fresh; look 1 "[$running]"; jobs 1 "$going"
printf '{"jobs": [%s, %s]}' "$going" '{"name": "shell 1", "databaseId": 7, "conclusion": "failure", "completedAt": "2026-01-01T00:00:00Z"}' >"$FAKE/jobs-1-next.json"
expect 1 'RED: *check / shell 1 failed*' "and so is a job that fails while its run looks the same"

fresh; look 1 "[$running]"; echo hang >"$FAKE/jobs-1.json"; start=$SECONDS
LEAST='looked ? 1 : 12' expect 3 "NO RESULT: *hadn't finished*" "jobs that never come hold nothing open" main 1
((SECONDS - start < 60)) || fail "it held the output open for $((SECONDS - start))s"

fresh; jobs 1 "$mac"
look 1 "[$running]"; look 2 "spent $(($(date +%s) + 6))"; look 3 "[$passed]"
expect 0 'GREEN: *runs/1' "with the limit used up it waits until GitHub answers again"
[ "$(grep -c '^GitHub takes no more requests from this account until [0-9]*:[0-9][0-9][ap]m, so this waits until then\.$' <<<"$out")" = 1 ] || fail "it doesn't say once until when"
[ "$(asked)" -le 4 ] || fail "it asked $(asked) times, also while GitHub refused"

fresh; look 1 "[$running]"; jobs 1 "$mac"; look 2 "spent $(($(date +%s) + 3000))"; start=$SECONDS
expect 3 "NO RESULT: *couldn't read its CI runs*" "with the limit used up past the deadline there's no result"
has "GitHub takes no more requests from this account until "
((SECONDS - start < 30)) || fail "it took $((SECONDS - start))s to say so"

fresh; look 1 "[$passed]"; jobs 1 "$mac"; look 2 "spent $(($(date +%s) + 3000))"
expect 0 'GREEN: *runs/1' "a run already seen finished counts when the second look is refused"

finish
