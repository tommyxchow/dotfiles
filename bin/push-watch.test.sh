#!/usr/bin/env bash
# Tests for push-watch: CI's own runs and jobs.
# push-watch.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/push-watch.fixture.sh" || exit 1

fresh
look 1 '[]'; look 2 "[$running]"; look 3 "[$passed]"; jobs 1 "$mac,$win"
expect 0 'GREEN: *runs/1' "a push waits for its run to appear and pass"
remote_at main "$sha"; has "check / test (windows): success"
noted "pushed passed --branch main --commit $sha --since [0-9]* --link https://github.com/o/r/runs/1"
expect 0 'GREEN: *' "running it again watches without a push"
has "nothing to push"

fresh
look 1 "[${passed/success/failure}]"; jobs 1 "$mac,${win/success/failure}"
expect 1 'RED: *check failure (test (windows) failure)*runs/1' "a job that failed on one platform is red and named"
has "check / test (macos): success"; has "gh run view 1 -R github.com/o/r --log-failed"
noted "pushed failed --branch main --commit $sha --since [0-9]* --link https://github.com/o/r/runs/1"

fresh; echo "Slower than usual: CI" >"$FAKE/slower"
look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "CI that got slower is told above the verdict"
has "Slower than usual: CI"; rm "$FAKE/slower"

fresh; echo 1 >"$FAKE/note-exit"
look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "an activity log that fails changes nothing"
fresh; : >"$FAKE/note-hang"; look 1 "[$passed]"; jobs 1 "$mac"; start=$SECONDS
expect 0 'GREEN: *' "nor does one that hangs"
((SECONDS - start < 90)) || fail "it held the output open for $((SECONDS - start))s"

fresh
look 1 "[$passed]"; look 2 "[$passed, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"failure\", \"workflowName\": \"deploy\"}]"
jobs 1 "$mac"; jobs 2 ''
expect 1 'RED: *deploy failure*' "a second workflow that shows up late still counts"

# A job that failed while the rest of its run goes on.
going='{"name": "shell 2", "databaseId": 8, "conclusion": "", "steps": [{}]}'
broke='{"name": "shell 1", "databaseId": 7, "conclusion": "failure", "completedAt": "2026-01-01T00:00:00Z", "steps": [{}]}'
fresh; look 1 "[$running]"; jobs 1 "$going,$broke"
echo '[{"annotation_level": "failure", "message": "Process completed with exit code 1."}, {"annotation_level": "warning", "message": "old"}, {"annotation_level": "failure", "message": "a.test.sh failed: FAIL  it broke"}]' >"$FAKE/notes-7.json"
expect 1 'RED: *check / shell 1 failed*so run this again*runs/1' "a job that failed is said while the others run"
has $'\na.test.sh failed: FAIL  it broke\nIts log'; case "$out" in *"exit code 1"* | *old*) fail "says more than the job's own errors" ;; esac
noted "pushed failed *"
look 2 "[${passed/success/failure}]"; jobs 1 "$broke,${going/\"conclusion\": \"\"/\"conclusion\": \"success\"}"; echo 0 >"$FAKE/n"
expect 1 'RED: *check failure (shell 1 failure)*' "and running it again waits for the rest"
has "check / shell 2: success"
fresh; look 1 "[$running]"; jobs 1 "$going,$broke"
expect 1 'RED: *shell 1 failed*' "and when what it said can't be read"
case "$out" in *"Not Found"*) fail "gives GitHub's error as the test's" ;; esac
fresh; look 1 "[$running]"; jobs 1 "$going"
expect 3 "NO RESULT: *hadn't finished*" "jobs that only run say nothing yet" main 1
# One allowed to fail looks failed, in a run that ends green.
for allowed in '    "continue-on-error": true' '    "uses": o/shared/.github/workflows/test.yml@v1'; do
  fresh; printf 'jobs:\n  a:\n%s\n' "$allowed" >>.github/workflows/check.yml; git commit -qam allowed
  look 1 "[$running]"; look 2 "[$passed]"; jobs 1 "$mac,$broke"
  expect 0 'GREEN: *' "one that may be allowed to fail isn't red before its run says so"
done
look 1 "[${passed/success/failure}, ${running/1/2}]"; rm "$FAKE/looks/2.json"; jobs 2 "$going"; echo more >>README.md; git commit -qam again
expect 1 'RED: *check / shell 1 failed*' "but a run that ended red is, while another runs"

# A Mac run no machine has started yet, which calls itself off later, beside one that passed.
macs='{"databaseId": 2, "status": "queued", "conclusion": "", "workflowName": "mac"}'
off='{"name": "call it off when no Mac is free", "status": "in_progress", "conclusion": "", "steps": [{}]}'
queued='{"name": "test (macos)", "status": "queued", "conclusion": "", "steps": []}'
fresh; look 1 "[$running, $macs]"; look 2 "[$passed, $macs]"; jobs 1 "$win"; jobs 2 "$queued,$off"
expect 0 'GREEN: CI passed *(no Mac has started test (macos), so the nightly run covers it)*runs/1' "a Mac that never started isn't waited for"
noted "pushed passed *runs/1"
fresh; look 1 "[$passed, ${macs/queued/in_progress}]"; jobs 1 "$win"; jobs 2 "${queued/queued/in_progress},$off"
expect 3 "NO RESULT: *hadn't finished*" "one that runs is" main 1
jobs 2 "$queued"
expect 3 "NO RESULT: *hadn't finished*" "and so is one whose run is never called off" main 1
fresh; look 1 "[${passed/success/skipped}, $macs]"; jobs 1 "$win"; jobs 2 "$queued,$off"
expect 3 "NO RESULT: *hadn't finished*" "with nothing passed yet the rest is waited for" main 1

for bad in cancelled action_required; do
  fresh; look 1 "[${passed/success/$bad}]"; jobs 1 ''
  expect 1 "RED: *check $bad*" "a run that ended $bad is red"
done

# A job GitHub found no machine for: cancelled with no step run, in a run that says failure, or that
# called itself off first and says cancelled.
lost='{"name": "test (macos)", "conclusion": "cancelled", "steps": []}'
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,$win"
expect 0 'GREEN: *(test (macos) never started)*runs/1' "a job with no machine is named, and the one that ran counts"
has "check / test (macos): never started"; has "check / test (windows): success"
noted "pushed passed *"
mv "$FAKE/jobs-1.json" "$FAKE/jobs-1-once.json"
expect 0 'GREEN: *never started*' "one failed read of its jobs is retried"
fresh; look 1 "[$passed, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"cancelled\", \"workflowName\": \"mac\"}]"
jobs 1 "$win"; jobs 2 "$lost,${win/success/cancelled}"
expect 0 'GREEN: *test (macos) never started*' "nor is a run that called itself off"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost"
expect 3 "NO RESULT: GitHub never started test (macos) on ${sha:0:7} (main)*runs/1" "with no other job there is no result"
case "$out" in *"Failed log"*) fail "points at the log of a job that has none" ;; esac
noted ''
others 1 "$(on "$(posted SUCCESS)")"
expect 3 'NO RESULT: *never started*' "and a deploy that passed doesn't stand in for it"

fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,${win/success/failure}"
expect 1 'RED: *check failure (test (macos) never started, test (windows) failure)*' "a real failure beside it is still red"
noted "pushed failed *"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "${mac/success/cancelled},$win"
expect 1 'RED: *(test (macos) cancelled)*' "a job cancelled once it ran is still red"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,${win/success/cancelled}"
expect 1 'RED: *test (windows) cancelled*' "and one that hit its time limit isn't excused by a job with no machine"
fresh; look 1 "[${passed/success/failure}, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"failure\", \"workflowName\": \"deploy\"}]"
jobs 1 "$lost"; jobs 2 "${win/success/failure}"
expect 1 'RED: CI did not pass on * (main): deploy failure (*' "another workflow that failed is red, and the only one blamed"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,$win"; others 1 "$(on "$(posted FAILURE)")"
expect 1 'RED: *Cloudflare / site failure*' "a failed deploy is red when a job never got a machine"

fresh
look 1 "[${passed/success/skipped}]"; jobs 1 "${mac/success/skipped}"
expect 3 'NO RESULT: *skipped*' "a run that was skipped isn't green"

fresh
look 1 "[$passed]"; jobs 1 "$mac,${win/success/skipped}"
expect 0 'GREEN: *(test (windows) skipped)*' "a green run says which job was skipped"

after='"databaseId": 2, "event": "workflow_run", "workflowName": "deploy"'
fresh; jobs 1 "$mac"
look 1 "[$passed, {$after, \"status\": \"completed\", \"conclusion\": \"failure\"}, {$after, \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 0 'GREEN: *runs/1 - not waited for: deploy failure https://github.com/o/r/runs/2' "a deploy CI started is named with its latest result"
fresh; jobs 1 "$mac"
look 1 "[$passed, {\"databaseId\": 3, \"event\": \"dynamic\", \"workflowName\": \"pages-build-deployment\", \"status\": \"in_progress\", \"conclusion\": \"\"}, {\"databaseId\": 4, \"event\": \"dynamic\", \"workflowName\": \"CodeQL\", \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 0 'GREEN: *runs/1 - not waited for: pages-build-deployment in_progress https://github.com/o/r/runs/3' "a Pages build still going is named, and CodeQL isn't"

for event in schedule dynamic; do
  fresh; look 1 "[${passed/\{/\{\"event\": \"$event\",}]"
  expect 3 'NO RESULT: *no CI run*' "a passing $event run isn't this push's" main 1
done
fresh
look 1 "[{\"databaseId\": 3, \"headSha\": \"0000\", \"status\": \"completed\", \"conclusion\": \"success\"}, {\"databaseId\": 4, \"headBranch\": \"other\", \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 3 'NO RESULT: *no CI run*' "another commit's run and another branch's don't count" main 1

fresh; look 1 '[]'; look 2 hang
expect 3 'NO RESULT: *no CI run*' "a look that stalls at the deadline doesn't replace the last answer" main 6

fresh; look 1 "[$running]"
expect 3 "NO RESULT: *hadn't finished*runs/1*" "a run still going at the deadline isn't green" main 1
noted ''

fresh; look 1 fail; look 2 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "one failed read is retried"
fresh; look 1 fail
expect 3 "NO RESULT: *couldn't read*" "gh failing every time isn't green"
has "HTTP 502"

fresh no-ci
expect 0 'NO CI: *nothing tested it*' "a repo with no workflow says so"
remote_at main "$sha"

fresh; look 1 hang; start=$SECONDS
expect 3 "NO RESULT: *couldn't read*" "a gh that hangs is stopped near the deadline" main 1
((SECONDS - start < 40)) || fail "took $((SECONDS - start))s for a 2-second deadline"
end_hung || fail "a gh that hangs was stopped, which signs you out when it was renewing the sign-in"

fresh; look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "a run already finished at the deadline still gives its result" main 0

fresh; look 1 "[$passed]"; look 2 hang; jobs 1 "$mac"; start=$SECONDS
expect 0 'GREEN: *' "a run seen finished counts when the second look hangs" main 4
((SECONDS - start < 90)) || fail "it held the output open for $((SECONDS - start))s"

finish
